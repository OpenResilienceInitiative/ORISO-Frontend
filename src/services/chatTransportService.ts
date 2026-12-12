import { feedbackMailIntentQueue } from './feedbackMailIntentQueue';
import { awaitsDecryption } from '../utils/matrixReadReceipts';
import { ClientEvent, Direction, MatrixEvent, Room } from 'matrix-js-sdk';
import {
	loadEarlierMatrixRoomHistory,
	MATRIX_INITIAL_SYNC_LIMIT,
	wasMatrixTimelineBackPaginated
} from './matrixRoomHistory';
import {
	apiPostMessageEventNotification,
	MessageEventNotificationInput
} from '../api/apiPostMessageEventNotification';
import { apiGetSessionRoomBySessionId } from '../api/apiGetSessionRooms';
import {
	isMatrixRoom,
	resolveSessionRoomRouteId
} from '../utils/matrixRoomUtils';
import { getMatrixClientService } from './matrixClientRegistry';
import { waitForJoinedRoom } from './matrixSendRoomGuard';
import { assertMatrixRoomEncrypted } from '../utils/matrixRoomEncryption';
import type {
	MatrixClientService,
	MatrixFileMessageOptions,
	OutgoingPassageReply
} from './matrixClientService';
import type { PassageRepliesFallbackLabels } from '../components/selectionReply/passageReplyContent';

// A failed decrypt has synthetic clear type m.room.message, while its wire
// event remains encrypted. It still needs a refresh after a later key restore.

export interface ChatTransportSession {
	rid?: string | null;
	item?: {
		id?: string | number | null;
		matrixRoomId?: string | null;
	};
}

export interface ResolvedChatTransportSession {
	isMatrixSession: boolean;
	matrixRoomId?: string | null;
	sessionId?: string | number | null;
}

export interface SendTextMessageOptions {
	/** @deprecated unused by the Matrix transport; callers may omit it. */
	roomIdOrSessionId?: string | number;
	message: string;
	/** @deprecated unused by the Matrix transport; callers may omit it. */
	sendMailNotification?: boolean;
	/** @deprecated unused by the Matrix transport; callers may omit it. */
	isEncrypted?: boolean;
	sessionId?: number;
	matrixRoomId?: string;
	threadRootId?: string | null;
	/**
	 * Relations foundation (#435): event id of the message being replied to.
	 * Sent as `m.relates_to`/`m.in_reply_to` on the Matrix event content —
	 * never forwarded to the metadata notification (FE-H01 boundary).
	 */
	replyToEventId?: string | null;
	/** Intentional mentions (#435): resolved Matrix user ids, sent as m.mentions. */
	mentionedUserIds?: string[];
	supervisorMessage?: boolean;
	senderDisplayName?: string | null;
	teamDiscussion?: boolean;
	feedbackMailIntent?: boolean;
	/**
	 * Refuse unless the target room is a synced room with
	 * `m.room.encryption` (a group appointment's notice, UserService#1845):
	 * never sent in the clear, never into a room only assumed encrypted.
	 */
	requireEncryptedRoom?: boolean;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface SendPassageRepliesOptions {
	matrixRoomId: string;
	replies: OutgoingPassageReply[];
	/** Composer text sent beside the answers (markdown, '' when none). */
	typedText: string;
	labels: PassageRepliesFallbackLabels;
	supervisorMessage?: boolean;
	senderDisplayName?: string | null;
	teamDiscussion?: boolean;
	/** Supervision side room: same protected-feedback mail path as its composer. */
	feedbackMailIntent?: boolean;
	/** Marked in a thread: the answers go into that thread (m.thread). */
	threadRootId?: string | null;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface EditTextMessageOptions {
	matrixRoomId: string;
	targetEventId: string;
	message: string;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface SendReactionOptions {
	matrixRoomId: string;
	targetEventId: string;
	key: string;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface RemoveReactionOptions {
	matrixRoomId: string;
	reactionEventId: string;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface SendPassageBlurOptions {
	matrixRoomId: string;
	targetEventId: string;
	start: number;
	length: number;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface RedactMessageOptions {
	matrixRoomId: string;
	targetEventId: string;
	/** Matrix redaction `reason` (#2494 *9: marks a lifted blur). */
	reason?: string;
	matrixClientServiceOverride?: MatrixClientService | null;
}

export interface SendFileMessageOptions extends MatrixFileMessageOptions {
	supervisorMessage?: boolean;
	senderDisplayName?: string | null;
	teamDiscussion?: boolean;
	feedbackMailIntent?: boolean;
	postMessageEventNotification?: (
		input: MessageEventNotificationInput
	) => Promise<any>;
}

type TimelineListener = (
	event: MatrixEvent,
	room: Room,
	toStartOfTimeline: boolean
) => void;
type DecryptionListener = (event: MatrixEvent, error?: Error) => void;
type PendingDecryption = {
	listener: DecryptionListener;
	timeout: ReturnType<typeof setTimeout>;
};

export type MatrixRoomLifecycleChange =
	| {
			type: 'myMembership';
			membership: string;
			prevMembership?: string;
	  }
	| { type: 'tombstoned' };

class ChatTransportService {
	public resolveSession(
		session?: ChatTransportSession | null
	): ResolvedChatTransportSession {
		const rid = session?.rid || null;
		const matrixRoomId = isMatrixRoom(rid)
			? rid
			: session?.item?.matrixRoomId || null;
		const sessionId = session?.item?.id ?? null;

		return {
			isMatrixSession: Boolean(
				matrixRoomId || ((!rid || isMatrixRoom(rid)) && sessionId)
			),
			matrixRoomId,
			sessionId
		};
	}

	public async sendTextMessage({
		message,
		matrixRoomId,
		sessionId,
		threadRootId,
		replyToEventId,
		mentionedUserIds,
		supervisorMessage,
		senderDisplayName,
		teamDiscussion,
		feedbackMailIntent,
		requireEncryptedRoom,
		matrixClientServiceOverride
	}: SendTextMessageOptions): Promise<any> {
		let resolvedMatrixRoomId = matrixRoomId;
		if (!resolvedMatrixRoomId && sessionId) {
			const { sessions } = await apiGetSessionRoomBySessionId(sessionId);
			resolvedMatrixRoomId = resolveSessionRoomRouteId(
				sessions?.[0]?.session
			);
		}

		// Matrix is the only chat transport. Sessions without a Matrix room
		// (stale pre-migration data) fail gracefully instead of falling back
		// to the removed REST path.
		if (!resolvedMatrixRoomId) {
			return Promise.reject(
				new Error('Cannot send message: session has no Matrix room')
			);
		}

		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}
		if (requireEncryptedRoom) {
			const client = matrixClientService.getClient()!;
			// Only a synced room tells its encryption state.
			await waitForJoinedRoom(client, resolvedMatrixRoomId);
			assertMatrixRoomEncrypted(client, resolvedMatrixRoomId);
		}

		const matrixSenderUserId =
			feedbackMailIntent && !teamDiscussion
				? matrixClientService.getClient()?.getUserId() || null
				: null;
		const response = await matrixClientService.sendMessage(
			resolvedMatrixRoomId,
			message,
			{
				replyToEventId: replyToEventId || null,
				threadRootId: threadRootId || null,
				mentionedUserIds
			}
		);

		// SECURITY (FE-H01): never forward plaintext message content
		// (messagePreview / threadParentPreview) across the Matrix privacy
		// boundary. Only non-content metadata is sent.
		if (feedbackMailIntent && !teamDiscussion) {
			// Matrix succeeded. Only its immutable IDs are retried; never the message.
			void feedbackMailIntentQueue.enqueue(matrixSenderUserId, {
				roomId: resolvedMatrixRoomId,
				matrixEventId: response?.event_id || '',
				threadRootId
			});
		} else
			apiPostMessageEventNotification({
				roomId: resolvedMatrixRoomId,
				matrixRoom: true,
				threadRootId: threadRootId || null,
				supervisorMessage: !!supervisorMessage,
				senderDisplayName: senderDisplayName || null,
				teamDiscussion: !!teamDiscussion,
				mentionedUserIds: mentionedUserIds || null,
				// #942: the event id keys backend deduplication against the
				// server-side Matrix listener announcing the same message.
				matrixEventId: response?.event_id || null
			}).catch(() => undefined);

		return { success: true, event_id: response.event_id };
	}

	/**
	 * Answers to several marked passages as one message (ADR-022). Announced
	 * like any other message: metadata only, never the content (FE-H01).
	 */
	public async sendPassageReplies({
		matrixRoomId,
		replies,
		typedText,
		labels,
		supervisorMessage,
		senderDisplayName,
		teamDiscussion,
		feedbackMailIntent,
		threadRootId,
		matrixClientServiceOverride
	}: SendPassageRepliesOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const withFeedbackMail = !!feedbackMailIntent && !teamDiscussion;
		const matrixSenderUserId = withFeedbackMail
			? matrixClientService.getClient()?.getUserId() || null
			: null;
		const response = await matrixClientService.sendPassageReplies(
			matrixRoomId,
			replies,
			typedText,
			labels,
			{ threadRootId: threadRootId || null }
		);

		if (withFeedbackMail) {
			// Same as a typed supervision message: only immutable IDs are
			// queued, never the content (FE-H01).
			void feedbackMailIntentQueue.enqueue(matrixSenderUserId, {
				roomId: matrixRoomId,
				matrixEventId: response?.event_id || '',
				threadRootId: threadRootId || null
			});
			return { success: true, event_id: response?.event_id };
		}

		apiPostMessageEventNotification({
			roomId: matrixRoomId,
			matrixRoom: true,
			threadRootId: threadRootId || null,
			supervisorMessage: !!supervisorMessage,
			senderDisplayName: senderDisplayName || null,
			teamDiscussion: !!teamDiscussion,
			mentionedUserIds: null,
			matrixEventId: response?.event_id || null
		}).catch(() => undefined);

		return { success: true, event_id: response?.event_id };
	}

	/** Edit a previously sent message (m.replace), same relations mechanic as reply/thread. */
	public async editTextMessage({
		matrixRoomId,
		targetEventId,
		message,
		matrixClientServiceOverride
	}: EditTextMessageOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const response = await matrixClientService.editMessage(
			matrixRoomId,
			targetEventId,
			message
		);

		return { success: true, event_id: response.event_id };
	}

	/** React to a message (m.annotation). */
	public async sendReaction({
		matrixRoomId,
		targetEventId,
		key,
		matrixClientServiceOverride
	}: SendReactionOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const response = await matrixClientService.sendReaction(
			matrixRoomId,
			targetEventId,
			key
		);

		return { success: true, event_id: response.event_id };
	}

	/** Remove a reaction by redacting the reaction event (un-react). */
	public async removeReaction({
		matrixRoomId,
		reactionEventId,
		matrixClientServiceOverride
	}: RemoveReactionOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const response = await matrixClientService.redactEvent(
			matrixRoomId,
			reactionEventId
		);

		return { success: true, event_id: response.event_id };
	}

	/** Blur a passage of a message (#2229); lift it with redactMessage. */
	public async sendPassageBlur({
		matrixRoomId,
		targetEventId,
		start,
		length,
		matrixClientServiceOverride
	}: SendPassageBlurOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const response = await matrixClientService.sendPassageBlur(
			matrixRoomId,
			targetEventId,
			{ start, length }
		);

		return { success: true, event_id: response?.event_id };
	}

	/** Delete a message by redacting the Matrix event (#827). */
	public async redactMessage({
		matrixRoomId,
		targetEventId,
		reason,
		matrixClientServiceOverride
	}: RedactMessageOptions): Promise<any> {
		const matrixClientService =
			matrixClientServiceOverride || getMatrixClientService();
		if (!matrixClientService?.getClient()) {
			return Promise.reject(new Error('Matrix client not initialized'));
		}

		const response = reason
			? await matrixClientService.redactEvent(
					matrixRoomId,
					targetEventId,
					{ reason }
				)
			: await matrixClientService.redactEvent(
					matrixRoomId,
					targetEventId
				);

		return { success: true, event_id: response.event_id };
	}

	public async sendFileMessage(
		matrixRoomId: string,
		file: File,
		options: SendFileMessageOptions = {}
	): Promise<any> {
		const matrixClientService = getMatrixClientService();
		if (!matrixClientService) {
			throw new Error('Matrix client not initialized');
		}
		const matrixSenderUserId =
			options.feedbackMailIntent && !options.teamDiscussion
				? matrixClientService.getClient()?.getUserId() || null
				: null;
		const response = await matrixClientService.sendFileMessage(
			matrixRoomId,
			file,
			{
				abortController: options.abortController,
				uploadProgress: options.uploadProgress,
				threadRootId: options.threadRootId,
				replyToEventId: options.replyToEventId,
				caption: options.caption,
				mentionedUserIds: options.mentionedUserIds
			}
		);

		const postMessageEventNotification =
			options.postMessageEventNotification ||
			apiPostMessageEventNotification;

		if (options.feedbackMailIntent && !options.teamDiscussion) {
			void feedbackMailIntentQueue.enqueue(matrixSenderUserId, {
				roomId: matrixRoomId,
				matrixEventId: response?.event_id || '',
				threadRootId: options.threadRootId
			});
		} else
			postMessageEventNotification({
				roomId: matrixRoomId,
				matrixRoom: true,
				threadRootId: options.threadRootId || null,
				supervisorMessage: !!options.supervisorMessage,
				teamDiscussion: !!options.teamDiscussion,
				senderDisplayName: options.senderDisplayName || null,
				mentionedUserIds: options.mentionedUserIds?.length
					? options.mentionedUserIds
					: null,
				matrixEventId: response?.event_id || null
			}).catch(() => undefined);

		return response;
	}

	public getMatrixRoom(matrixRoomId: string): Room | null {
		return (
			getMatrixClientService()?.getClient?.()?.getRoom?.(matrixRoomId) ||
			null
		);
	}

	public hasMatrixRoom(matrixRoomId: string): boolean {
		return Boolean(this.getMatrixRoom(matrixRoomId));
	}

	public getMatrixRoomMessages(
		matrixRoomId: string,
		limit: number
	): MatrixEvent[] {
		return (
			getMatrixClientService()?.getRoomMessages?.(matrixRoomId, limit) ||
			[]
		);
	}

	/**
	 * What the client holds for one room, without loading anything: how many
	 * live-timeline events are cached and whether the server has older ones.
	 */
	public getMatrixRoomHistoryState(matrixRoomId: string): {
		cachedCount: number;
		hasMoreOnServer: boolean;
	} {
		const room = this.getMatrixRoom(matrixRoomId);
		return {
			cachedCount: room?.timeline?.length ?? 0,
			hasMoreOnServer:
				room
					?.getLiveTimeline?.()
					?.getPaginationToken?.(Direction.Backward) != null
		};
	}

	/**
	 * The synced window is a number of events, not of messages. When room
	 * state (membership and power-level changes, e.g. a case handover) took
	 * message slots of a full window and the server has older events, the
	 * window may end just short of a message. Judged on the sync window only:
	 * once older pages were loaded the live timeline holds them too, and a
	 * young room whose whole history fits the window is not short.
	 */
	public matrixRoomWindowHoldsStateBeforeMoreHistory(
		matrixRoomId: string
	): boolean {
		const timeline = this.getMatrixRoom(matrixRoomId)?.getLiveTimeline?.();
		if (
			!timeline ||
			timeline.getPaginationToken?.(Direction.Backward) == null ||
			wasMatrixTimelineBackPaginated(timeline)
		)
			return false;
		// Without back-pagination the live timeline is the sync window plus
		// what arrived since.
		const window = timeline.getEvents?.() ?? [];
		if (window.length < MATRIX_INITIAL_SYNC_LIMIT) return false;
		const stateEvents = window.filter((event) => event?.isState?.()).length;
		return (
			stateEvents > 0 &&
			window.length - stateEvents < MATRIX_INITIAL_SYNC_LIMIT
		);
	}

	public async loadEarlierMatrixRoomMessages(
		matrixRoomId: string
	): Promise<boolean> {
		const service = getMatrixClientService();
		const client = service?.getClient();
		if (!client) throw new Error('Matrix client is unavailable');
		await service.waitUntilReady();
		await loadEarlierMatrixRoomHistory(client, matrixRoomId);
		return (
			client
				.getRoom(matrixRoomId)
				?.getLiveTimeline()
				.getPaginationToken(Direction.Backward) != null
		);
	}

	/**
	 * Subscribe to newly cached events in one room without adding decryption,
	 * active-view or read-receipt behavior. Exact-event consumers own the
	 * decryption lifecycle so many activity cards can share one room listener.
	 */
	public onMatrixTimelineRaw(
		matrixRoomId: string,
		listener: TimelineListener
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) return null;

		const handleTimeline: TimelineListener = (
			event,
			room,
			toStartOfTimeline
		) => {
			if (room?.roomId !== matrixRoomId || toStartOfTimeline) return;
			listener(event, room, false);
		};

		(matrixClient as any).on('Room.timeline', handleTimeline);
		return () => (matrixClient as any).off('Room.timeline', handleTimeline);
	}

	/**
	 * A message of `matrixRoomId` has just been redacted (`Room.redaction`).
	 * That is the moment the SDK flips the target event to "redacted" — also
	 * when the redaction is our OWN, whose remote echo never emits a second
	 * `Room.timeline` event, so a timeline listener alone shows the deletion
	 * only after some unrelated event triggers the next refresh.
	 */
	public onMatrixRedaction(
		matrixRoomId: string,
		listener: () => void
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) {
			return null;
		}
		const handleRedaction = (_event: MatrixEvent, room?: Room) => {
			if (room?.roomId === matrixRoomId) {
				listener();
			}
		};
		(matrixClient as any).on('Room.redaction', handleRedaction);
		return () =>
			(matrixClient as any).off('Room.redaction', handleRedaction);
	}

	/**
	 * Read receipts of OTHER members in one room (FE#1802): they flip own
	 * messages from "sent" to "read". Our own receipts are skipped — marking
	 * the room read must not trigger the refresh that marks it read again.
	 */
	public onMatrixReadReceipt(
		matrixRoomId: string,
		listener: () => void
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) return null;

		const isObject = (value: unknown): value is Record<string, unknown> =>
			typeof value === 'object' && value !== null;
		const handleReceipt = (event: MatrixEvent, room: Room) => {
			// Only a real m.receipt counts: the practice fake emits the message
			// itself here, and reading its body as receipts looped the refresh.
			if (room?.roomId !== matrixRoomId) return;
			if (event?.getType?.() !== 'm.receipt') return;
			const me = (matrixClient as any).getUserId?.();
			const readers = Object.values(event.getContent?.() || {})
				.filter(isObject)
				.flatMap((byType) =>
					Object.values(byType)
						.filter(isObject)
						.flatMap((byUser) => Object.keys(byUser))
				);
			if (readers.some((userId) => userId !== me)) listener();
		};

		(matrixClient as any).on('Room.receipt', handleReceipt);
		return () => (matrixClient as any).off('Room.receipt', handleReceipt);
	}

	public onMatrixTimeline(
		matrixRoomId: string,
		listener: TimelineListener
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) {
			return null;
		}
		const pendingDecryptions = new Map<MatrixEvent, PendingDecryption>();
		let detached = false;
		const clearPendingDecryption = (event: MatrixEvent) => {
			const pending = pendingDecryptions.get(event);
			if (!pending) return;
			clearTimeout(pending.timeout);
			event.off('Event.decrypted' as any, pending.listener as any);
			pendingDecryptions.delete(event);
		};

		const handleTimeline = (
			event: MatrixEvent,
			room: Room,
			toStartOfTimeline: boolean
		) => {
			if (detached || room?.roomId !== matrixRoomId) {
				return;
			}
			listener(event, room, toStartOfTimeline);

			if (
				detached ||
				!awaitsDecryption(event) ||
				pendingDecryptions.has(event)
			) {
				return;
			}

			const handleDecrypted = (
				decryptedEvent: MatrixEvent,
				error?: Error
			) => {
				if (error || awaitsDecryption(decryptedEvent)) {
					return;
				}
				clearPendingDecryption(event);
				listener(decryptedEvent, room, false);
			};

			const timeout = setTimeout(
				() => clearPendingDecryption(event),
				5 * 60 * 1000
			);
			pendingDecryptions.set(event, {
				listener: handleDecrypted,
				timeout
			});
			event.on('Event.decrypted' as any, handleDecrypted as any);
			if (!awaitsDecryption(event)) {
				handleDecrypted(event);
			}
		};

		// A late success for an event without a per-event watch: the watch
		// expired, or the event never passed through this view's timeline
		// listener (scrollback, a re-attached view). Retries after a key import,
		// a backup restore or a sender-device update land here (#69). The SDK
		// re-emits on the client before the event's own listeners run, so a
		// watched event is left to its watch and notified once.
		const handleClientDecrypted = (
			decryptedEvent: MatrixEvent,
			error?: Error
		) => {
			if (
				detached ||
				error ||
				pendingDecryptions.has(decryptedEvent) ||
				decryptedEvent?.getRoomId?.() !== matrixRoomId ||
				awaitsDecryption(decryptedEvent)
			) {
				return;
			}
			const room = matrixClient.getRoom?.(matrixRoomId);
			if (room) listener(decryptedEvent, room, false);
		};

		(matrixClient as any).on('Room.timeline', handleTimeline);
		(matrixClient as any).on('Event.decrypted', handleClientDecrypted);
		// Reload hydration may precede this view subscription. Historical events
		// still need a clear-content refresh when their asynchronous decrypt ends.
		const cachedRoom = matrixClient.getRoom?.(matrixRoomId);
		for (const event of cachedRoom?.timeline ?? []) {
			if (awaitsDecryption(event)) {
				handleTimeline(event, cachedRoom, true);
			}
		}

		return () => {
			detached = true;
			(matrixClient as any).off('Room.timeline', handleTimeline);
			(matrixClient as any).off('Event.decrypted', handleClientDecrypted);
			Array.from(pendingDecryptions.keys()).forEach(
				clearPendingDecryption
			);
		};
	}

	/**
	 * This user's current membership in a Matrix room on the current client
	 * (`join`, `leave`, `ban`, ...). Complements onMatrixRoomLifecycle, which
	 * reports changes only.
	 *
	 * A room absent after the client's first sync counts as `leave`: the sync
	 * filter does not include left rooms, so a room the user was banned from
	 * before a client refresh never appears on the new client. Before that
	 * first sync the answer is unknown (null); see onMatrixInitialSync.
	 */
	public getMyMatrixRoomMembership(matrixRoomId: string): string | null {
		const client = getMatrixClientService()?.getClient?.();
		if (!client) return null;
		const room = client.getRoom?.(matrixRoomId);
		if (room) return room.getMyMembership?.() ?? null;
		return client.isInitialSyncComplete?.() ? 'leave' : null;
	}

	/**
	 * True only while the first sync is still running and has not stored this
	 * room yet (FE#2694): a list card then says "loading" instead of calling
	 * an unread message encrypted. Without a client, or once the first sync is
	 * through, nothing is pending.
	 */
	public isMatrixRoomPending(
		matrixRoomId: string | null | undefined
	): boolean {
		if (!matrixRoomId) return false;
		const client = getMatrixClientService()?.getClient?.();
		if (!client || client.getRoom?.(matrixRoomId)) return false;
		return client.isInitialSyncComplete?.() === false;
	}

	/**
	 * Calls back when the current Matrix client has a usable sync: PREPARED
	 * after the first sync, or SYNCING (also what the SDK emits when it
	 * recovers from ERROR). Keeps calling back on later syncs while the
	 * callback returns false; stops once it returns anything else. Returns a
	 * function that stops waiting.
	 */
	public onMatrixInitialSync(callback: () => boolean | void): () => void {
		const client = getMatrixClientService()?.getClient?.();
		if (!client) return () => {};
		const handleSync = (state: string): void => {
			if (state !== 'PREPARED' && state !== 'SYNCING') return;
			if (callback() === false) return;
			client.off(ClientEvent.Sync, handleSync);
		};
		client.on(ClientEvent.Sync, handleSync);
		return () => client.off(ClientEvent.Sync, handleSync);
	}

	/**
	 * Watch room-lifecycle signals that end the user's participation in a
	 * room: own-membership changes to leave/ban (kick, ban or a room purge
	 * via the Synapse admin API) and m.room.tombstone state events (room
	 * shut down / replaced). This replaces the legacy
	 * `subscriptions-changed` "removed" notify stream.
	 */
	public onMatrixRoomLifecycle(
		matrixRoomId: string,
		listener: (change: MatrixRoomLifecycleChange) => void
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) {
			return null;
		}

		const handleMyMembership = (
			room: Room,
			membership: string,
			prevMembership?: string
		) => {
			if (room?.roomId !== matrixRoomId) {
				return;
			}
			if (membership !== 'leave' && membership !== 'ban') {
				return;
			}
			listener({ type: 'myMembership', membership, prevMembership });
		};

		const handleTimeline = (event: MatrixEvent, room: Room) => {
			if (room?.roomId !== matrixRoomId) {
				return;
			}
			if (event?.getType?.() !== 'm.room.tombstone') {
				return;
			}
			listener({ type: 'tombstoned' });
		};

		(matrixClient as any).on('Room.myMembership', handleMyMembership);
		(matrixClient as any).on('Room.timeline', handleTimeline);

		return () => {
			(matrixClient as any).off('Room.myMembership', handleMyMembership);
			(matrixClient as any).off('Room.timeline', handleTimeline);
		};
	}

	/**
	 * Members of a Matrix room. The client syncs with lazyLoadMembers, so
	 * the cached member list can be partial until loadMembersIfNeeded()
	 * fetched the full membership state from the homeserver.
	 */
	public async loadMatrixRoomMembers(matrixRoomId: string): Promise<any[]> {
		const room = this.getMatrixRoom(matrixRoomId);
		if (!room) {
			return [];
		}
		try {
			await (room as any).loadMembersIfNeeded?.();
		} catch {
			// fall back to the (possibly partial) cached member list
		}
		return room.getMembers?.() || [];
	}

	/**
	 * Watch membership updates of a room (join/leave/ban/invite and lazy-load
	 * completion) so member-driven UI can re-read the member list.
	 */
	public onMatrixRoomMembers(
		matrixRoomId: string,
		listener: () => void
	): (() => void) | null {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient) {
			return null;
		}

		const handleRoomStateMembers = (_event: any, state: any) => {
			if (state?.roomId && state.roomId !== matrixRoomId) {
				return;
			}
			listener();
		};
		const handleMembership = (_event: any, member: any) => {
			if (member?.roomId && member.roomId !== matrixRoomId) {
				return;
			}
			listener();
		};

		(matrixClient as any).on('RoomState.members', handleRoomStateMembers);
		(matrixClient as any).on('RoomMember.membership', handleMembership);

		return () => {
			(matrixClient as any).off(
				'RoomState.members',
				handleRoomStateMembers
			);
			(matrixClient as any).off(
				'RoomMember.membership',
				handleMembership
			);
		};
	}

	public sendTyping(roomId: string, typing: boolean): Promise<void> {
		return (
			getMatrixClientService()?.sendTyping(roomId, typing) ||
			Promise.resolve()
		);
	}

	/**
	 * Send a Matrix read receipt for the latest event of the room.
	 * Safe no-op when the Matrix client or room is not available —
	 * there is no legacy fallback transport.
	 */
	public async markRoomAsRead(matrixRoomId: string): Promise<boolean> {
		const matrixClient = getMatrixClientService()?.getClient?.();
		if (!matrixClient || !matrixRoomId) {
			return false;
		}

		const room = matrixClient.getRoom?.(matrixRoomId);
		const events = room?.getLiveTimeline?.()?.getEvents?.() || [];
		// FE#1802: a receipt covers everything up to its event, so it targets
		// the newest event the person can read — never one still encrypted or
		// failed to decrypt, which the person only sees as a placeholder.
		const receiptEvent = [...events]
			.reverse()
			.find((event: any) => !awaitsDecryption(event));
		if (!receiptEvent) {
			return false;
		}

		// FE#1802: live events replayed on opening a room ask again for the
		// same latest event; one receipt per event is enough. A caller that
		// joins an in-flight send gets that send's real result.
		// Only the event id is kept, per Matrix client: no decrypted event
		// outlives its client (sign-out, token refresh).
		const receiptEventId: string | undefined = receiptEvent.getId?.();
		const rooms =
			this.receiptsByClient.get(matrixClient as object) ?? new Map();
		this.receiptsByClient.set(matrixClient as object, rooms);
		const known = rooms.get(matrixRoomId);
		if (receiptEventId && known?.eventId === receiptEventId) {
			return known.result;
		}

		const result = (async () => {
			try {
				await (matrixClient as any).sendReadReceipt(receiptEvent);
				return true;
			} catch {
				// keep UI responsive; the receipt is retried on the next read
				if (rooms.get(matrixRoomId)?.eventId === receiptEventId) {
					rooms.delete(matrixRoomId);
				}
				return false;
			}
		})();
		if (receiptEventId) {
			rooms.set(matrixRoomId, { eventId: receiptEventId, result });
		}
		return result;
	}

	/** Event id a read receipt was sent (or is being sent) for, per client and room. */
	private readonly receiptsByClient = new WeakMap<
		object,
		Map<string, { eventId: string; result: Promise<boolean> }>
	>();
}

export const chatTransportService = new ChatTransportService();
