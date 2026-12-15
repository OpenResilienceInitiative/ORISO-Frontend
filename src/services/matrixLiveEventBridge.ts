import { MatrixClient, Room, MatrixEvent, RoomEvent } from 'matrix-js-sdk';
import { MatrixRTCSession } from 'matrix-js-sdk/lib/matrixrtc/MatrixRTCSession';
import {
	parseMessagePrefixes,
	SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED,
	SYSTEM_NOTIFICATION_PREFIX
} from '../components/message/messageConstants';
import { isSettledCall } from './settledCalls';
import { isCallRoom } from './callRoom';

/**
 * P2 feed-update signal (ADR-020). UserService emits this content-free Matrix
 * event to a recipient whenever a row is persisted into the Activity-Timeline
 * feed. It carries no notification content — it only says "your feed changed",
 * so the client refreshes now instead of on the next 15 s poll. The feed
 * contents keep coming exclusively from the authenticated REST feed endpoint.
 */
export const FEED_UPDATE_EVENT_TYPE = 'org.oriso.feed.updated';

/** Bridge-level event name consumers subscribe to via `bridge.on(...)`. */
export const FEED_UPDATE_BRIDGE_EVENT = 'feedUpdated';

const CALL_INVITE_FRESHNESS_SECONDS = 10;

const MAX_LIVE_CALL_INVITE_LIFETIME_MS = 60_000;

type CallManagerModule = typeof import('./CallManager');

const getCallManager = (): CallManagerModule['callManager'] => {
	// Lazy load to avoid circular import with matrixClientService at module init.
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	return require('./CallManager').callManager;
};

const isVideoCallInvite = (content: Record<string, unknown>): boolean => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { isVideoCallFromMatrixInviteContent } =
		require('../utils/videoCallHelpers') as typeof import('../utils/videoCallHelpers');
	return isVideoCallFromMatrixInviteContent(content);
};

/**
 * FE#1435: UserService posts this plain-text notice as the accepting
 * counsellor into the enquiry room (InquiryAcceptanceNoticeDelivery). The
 * agency's other counsellors sit in that room as silent members (ADR-002),
 * so it is their "a colleague took this enquiry" signal. Only the type is
 * read; the body never leaves the bridge.
 */
const isEnquiryAcceptedNotice = (body: unknown): boolean =>
	typeof body === 'string' &&
	body.startsWith(SYSTEM_NOTIFICATION_PREFIX) &&
	parseMessagePrefixes(body).systemNotificationType ===
		SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED;

const isElementOrGroupCallInvite = (
	content: Record<string, unknown>
): boolean =>
	content.is_element_call === true || content.is_group_call === true;

const orisoCallKey = (
	event: MatrixEvent,
	includeSender = true
): string | undefined => {
	const { call_id: callId, call_room_id: callRoomId } = event.getContent();
	const sender = event.getSender();
	if (
		(includeSender && !sender) ||
		typeof callId !== 'string' ||
		typeof callRoomId !== 'string'
	)
		return;
	return JSON.stringify(
		includeSender ? [sender, callId, callRoomId] : [callId, callRoomId]
	);
};

const laterRelevantEvents = (
	invite: MatrixEvent,
	timeline: MatrixEvent[],
	ownUserId?: string | null
): MatrixEvent[] => {
	const sender = invite.getSender();
	if (!sender) return [];
	const sentAt = invite.getTs();
	const inviteIndex = timeline.indexOf(invite);
	return timeline.filter(
		(event, index) =>
			(event.getSender() === sender ||
				(invite.getContent().is_group_call !== true &&
					!!ownUserId &&
					event.getSender() === ownUserId &&
					(event.getType() === 'm.room.encrypted' ||
						(event.getType() === 'org.oriso.call.hangup' &&
							event.getContent().reason === 'user_rejected')))) &&
			(event.getTs() > sentAt ||
				(event.getTs() === sentAt && index > inviteIndex))
	);
};

const hasMatchingOrisoHangup = (
	invite: MatrixEvent,
	later: MatrixEvent[]
): boolean => {
	const { call_id: callId, call_room_id: callRoomId } = invite.getContent();
	return (
		typeof callId === 'string' &&
		typeof callRoomId === 'string' &&
		later.some((event) => {
			if (event.getType() !== 'org.oriso.call.hangup') return false;
			const content = event.getContent();
			return (
				content.call_id === callId &&
				content.call_room_id === callRoomId
			);
		})
	);
};

/**
 * Bridge between Matrix events and the existing LiveService WebSocket system.
 * This service listens to Matrix Room.timeline events and triggers appropriate
 * actions in the frontend (simulating what LiveService would do).
 */
export class MatrixLiveEventBridge {
	private client: MatrixClient | null = null;
	private eventCallbacks: Map<string, Set<(event: any) => void>> = new Map();
	private initialized: boolean = false;
	private processedCallInvites: Set<string> = new Set(); // Track processed call IDs
	private activeCallRecoveryScans = 0;
	// One incoming to-device message can reach us twice: matrix-js-sdk v38 emits
	// the deprecated `toDeviceEvent` AND `receivedToDeviceMessage` for the same
	// message, synchronously. We listen to both so an older SDK still works, and
	// collapse the pair with a per-tick guard.
	private feedSignalHandledInTick = false;
	private readonly onFeedDeviceMessage = (payload: {
		message?: { type?: string };
	}): void => {
		if (payload?.message?.type === FEED_UPDATE_EVENT_TYPE) {
			this.handleFeedUpdateSignal();
		}
	};
	private readonly onLegacyFeedDeviceEvent = (event: MatrixEvent): void => {
		if (event?.getType?.() === FEED_UPDATE_EVENT_TYPE) {
			this.handleFeedUpdateSignal();
		}
	};
	private pendingEncryptedEvents = new Map<
		MatrixEvent,
		{
			listener: (event: MatrixEvent, error?: Error) => void;
			timeout: ReturnType<typeof setTimeout>;
		}
	>();
	private deferredCallInvites = new Map<
		MatrixEvent,
		{ room: Room; timeout: ReturnType<typeof setTimeout> }
	>();

	/**
	 * Initialize the bridge with a Matrix client.
	 * This sets up event listeners for real-time Matrix events.
	 */
	public initialize(client: MatrixClient): void {
		this.reinitialize(client);
	}

	/** Detach from the previous client and bind listeners to the active client. */
	public reinitialize(client: MatrixClient): void {
		if (this.client === client && this.initialized) {
			return;
		}

		if (this.client && this.client !== client) {
			this.client.removeAllListeners('Room.timeline' as any);
			this.client.removeAllListeners('sync' as any);
			this.client.removeListener(
				'receivedToDeviceMessage' as any,
				this.onFeedDeviceMessage
			);
			this.client.removeListener(
				'toDeviceEvent' as any,
				this.onLegacyFeedDeviceEvent
			);
			this.clearPendingEncryptedEvents();
		}

		this.client = client;
		this.processedCallInvites.clear();
		this.activeCallRecoveryScans = 0;
		this.setupEventListeners();
		this.initialized = true;

		// console.log("✅ MatrixLiveEventBridge initialized - listening to Matrix events");
	}

	/**
	 * Set up listeners for Matrix events.
	 */
	private setupEventListeners(): void {
		if (!this.client) {
			return;
		}

		// Listen to Room.timeline events (new messages, state changes)
		this.client.on(
			RoomEvent.Timeline,
			(event, room, toStartOfTimeline, removed, data) => {
				// Ignore historical events (when scrolling back)
				if (!room || toStartOfTimeline || removed) {
					return;
				}

				const isLive =
					data?.liveEvent === true &&
					this.client?.isInitialSyncComplete?.() === true;
				this.dispatchTimelineEvent(event, room, false, isLive);
			}
		);

		// Listen to to-device messages. The P2 feed-update signal travels as a
		// to-device message: it needs no room, is never written to any room
		// timeline, and reaches every logged-in device of the recipient.
		this.client.on(
			'receivedToDeviceMessage' as any,
			this.onFeedDeviceMessage
		);

		// Deprecated in matrix-js-sdk v38 but the only to-device channel in older
		// versions. Guarded against double-handling by handleFeedUpdateSignal.
		this.client.on('toDeviceEvent' as any, this.onLegacyFeedDeviceEvent);

		// Listen to sync state changes
		this.client.on(
			'sync' as any,
			(state: string, prevState: string | null) => {
				// console.log("🔄 Matrix sync state:", state, "(previous:", prevState, ")");
				if (
					(state === 'PREPARED' || state === 'SYNCING') &&
					this.activeCallRecoveryScans < 2
				) {
					this.activeCallRecoveryScans += 1;
					if (this.recoverActiveElementCallFromTimeline()) {
						this.activeCallRecoveryScans = 2;
					}
				}
			}
		);
	}

	private recoverActiveElementCallFromTimeline(): boolean {
		if (!this.client) return false;

		const candidates = this.client
			.getRooms()
			.flatMap((room) => {
				const events = room.getLiveTimeline().getEvents();
				const hangups = new Map<string, number>();
				const orisoHangups = new Map<
					string,
					{ timestamp: number; index: number }
				>();
				const ownRejections = new Map<
					string,
					{ timestamp: number; index: number }
				>();
				events.forEach((event, index) => {
					if (event.getType() === 'org.oriso.call.hangup') {
						const timestamp = event.getTs();
						const key = orisoCallKey(event);
						if (
							key &&
							(orisoHangups.get(key)?.timestamp ?? -Infinity) <=
								timestamp
						)
							orisoHangups.set(key, { timestamp, index });
						if (
							this.client?.getUserId() &&
							event.getSender() === this.client.getUserId() &&
							event.getContent().reason === 'user_rejected'
						) {
							const ownKey = orisoCallKey(event, false);
							if (
								ownKey &&
								(ownRejections.get(ownKey)?.timestamp ??
									-Infinity) <= timestamp
							)
								ownRejections.set(ownKey, { timestamp, index });
						}
					}
					if (
						event.getType() === 'm.call.hangup' ||
						event.getType() === 'org.oriso.call.hangup'
					) {
						const callId = event.getContent().call_id;
						if (callId) {
							hangups.set(
								callId,
								Math.max(
									hangups.get(callId) ?? 0,
									event.getTs()
								)
							);
						}
					}
				});

				return events.reduce<{ event: MatrixEvent; room: Room }[]>(
					(candidatesForRoom, event, index) => {
						if (
							event.getType() !== 'm.call.invite' &&
							event.getType() !== 'org.oriso.call.invite'
						) {
							return candidatesForRoom;
						}
						const content = event.getContent();
						const callId = content.call_id;
						const endedAt = callId
							? hangups.get(callId)
							: undefined;
						const callerKey = orisoCallKey(event);
						const ownKey = orisoCallKey(event, false);
						const callerEnd = callerKey
							? orisoHangups.get(callerKey)
							: undefined;
						const ownEnd =
							content.is_group_call !== true && ownKey
								? ownRejections.get(ownKey)
								: undefined;
						const isLater = (
							end:
								| { timestamp: number; index: number }
								| false
								| undefined
						) =>
							!!end &&
							(end.timestamp > event.getTs() ||
								(end.timestamp === event.getTs() &&
									end.index > index));
						const ended =
							event.getType() === 'org.oriso.call.invite'
								? isLater(callerEnd) || isLater(ownEnd)
								: endedAt !== undefined &&
									endedAt >= event.getTs();
						if (isElementOrGroupCallInvite(content) && !ended) {
							candidatesForRoom.push({ event, room });
						}
						return candidatesForRoom;
					},
					[]
				);
			})
			.sort((a, b) => b.event.getTs() - a.event.getTs());

		for (const { event, room } of candidates) {
			const content = event.getContent();
			const callRoomId = content.call_room_id || room.roomId;
			if (
				event.getSender() !== this.client.getUserId() &&
				!this.processedCallInvites.has(content.call_id) &&
				!this.deferredCallInvites.has(event) &&
				this.hasActiveMatrixRtcMembership(callRoomId) &&
				this.handleCallInvite(event, room)
			) {
				return true;
			}
		}

		return false;
	}

	private dispatchTimelineEvent(
		event: MatrixEvent,
		room: Room,
		fromDecryptionRetry = false,
		isLive = false
	): void {
		switch (event.getType()) {
			case 'm.room.message':
				if (!fromDecryptionRetry && !isCallRoom(room)) {
					this.handleRoomMessage(event, room);
				}
				break;

			case 'm.room.encrypted':
				// Room.timeline can fire before Rust-Crypto has the Megolm key.
				// Keep the existing metadata refresh, but also redispatch the clear
				// event when a later decryption retry succeeds. A call room's
				// events are never messages; only their clear form is dispatched.
				if (!isCallRoom(room)) this.handleRoomMessage(event, room);
				const ageSeconds = Math.floor(event.getLocalAge() / 1000);
				this.waitForSuccessfulDecryption(
					event,
					room,
					isLive && ageSeconds <= CALL_INVITE_FRESHNESS_SECONDS
				);
				break;

			case 'm.call.invite':
			case 'org.oriso.call.invite':
				this.handleCallInvite(
					event,
					room,
					fromDecryptionRetry && isLive
				);
				break;

			case 'm.call.hangup':
			case 'org.oriso.call.hangup':
				this.handleCallHangup(event, room);
				break;

			case FEED_UPDATE_EVENT_TYPE:
				// Accepted from the timeline too, so a future room-based sender
				// needs no frontend change. Content is ignored either way.
				this.handleFeedUpdateSignal();
				break;

			default:
				break;
		}
	}

	private waitForSuccessfulDecryption(
		event: MatrixEvent,
		room: Room,
		wasFreshAndLive: boolean
	): void {
		if (this.pendingEncryptedEvents.has(event)) return;

		let completed = false;
		let timeout: ReturnType<typeof setTimeout>;
		const cleanup = () => {
			event.off('Event.decrypted' as any, listener as any);
			clearTimeout(timeout);
			this.pendingEncryptedEvents.delete(event);
		};
		const listener = (decryptedEvent: MatrixEvent, error?: Error) => {
			// Rust-Crypto emits Event.decrypted for a failed attempt too. Keep
			// listening so receipt of a delayed room key can retry successfully.
			if (
				completed ||
				error ||
				decryptedEvent.getType() === 'm.room.encrypted'
			) {
				return;
			}

			completed = true;
			cleanup();
			this.dispatchTimelineEvent(
				decryptedEvent,
				room,
				true,
				wasFreshAndLive
			);
			this.retryDeferredCallInvites(decryptedEvent, room);
		};

		event.on('Event.decrypted' as any, listener as any);
		timeout = setTimeout(
			() => {
				completed = true;
				cleanup();
			},
			5 * 60 * 1000
		);
		this.pendingEncryptedEvents.set(event, { listener, timeout });

		// Close the small race where decryption finishes between the initial
		// type check and listener registration.
		if (event.getType() !== 'm.room.encrypted') {
			listener(event);
		}
	}

	private clearPendingEncryptedEvents(): void {
		this.pendingEncryptedEvents.forEach(({ listener, timeout }, event) => {
			event.off('Event.decrypted' as any, listener as any);
			clearTimeout(timeout);
		});
		this.pendingEncryptedEvents.clear();
		this.deferredCallInvites.forEach(({ timeout }) =>
			clearTimeout(timeout)
		);
		this.deferredCallInvites.clear();
	}

	/**
	 * Handle the content-free feed-update signal.
	 *
	 * Deliberately carries nothing but a local timestamp: the recipient is
	 * implicit (the signal was addressed to this account), and the notification
	 * itself is read from the persisted feed over the authenticated REST API.
	 */
	private handleFeedUpdateSignal(): void {
		if (this.feedSignalHandledInTick) {
			return;
		}
		this.feedSignalHandledInTick = true;
		// Released on the next microtask: the duplicate pair arrives in the same
		// synchronous stack, a genuinely later signal does not.
		queueMicrotask(() => {
			this.feedSignalHandledInTick = false;
		});

		// Breadcrumb so "did this refresh come from the signal or from the 15 s
		// poll?" is answerable in a browser console. Deliberately carries no
		// sender, no room and no content.
		// eslint-disable-next-line no-console
		console.debug('[oriso] feed signal received');

		this.triggerEvent(FEED_UPDATE_BRIDGE_EVENT, { timestamp: Date.now() });
	}

	/**
	 * Handle m.room.message events (new messages).
	 */
	private handleRoomMessage(event: MatrixEvent, room: Room): void {
		const sender = event.getSender();
		const { msgtype, body } = event.getContent();

		const myUserId = this.client?.getUserId();
		const isOwnMessage = sender === myUserId;

		// console.log("📬 New message from", sender, "in room", room.roomId);

		// Trigger only metadata needed to refresh/touch lists. Matrix message
		// bodies stay inside the Matrix session renderer and are never bridged
		// into legacy LiveService-style events.
		this.triggerEvent('directMessage', {
			roomId: room.roomId,
			sender: sender,
			isOwnMessage: isOwnMessage,
			msgtype: msgtype,
			eventId: event.getId(),
			timestamp: event.getTs(),
			enquiryAccepted: isEnquiryAcceptedNotice(body)
		});
	}

	/**
	 * Dispatch an incoming call and report whether it was delivered.
	 */
	private handleCallInvite(
		event: MatrixEvent,
		room: Room,
		wasFreshAndLive = false
	): boolean {
		const sender = event.getSender();
		const content = event.getContent();
		const callId = content.call_id;
		const ageMs = event.getLocalAge();
		const ageSeconds = Math.floor(ageMs / 1000);
		const isOld = ageSeconds > CALL_INVITE_FRESHNESS_SECONDS;
		const callRoomId = content.call_room_id || room.roomId;
		const isGroupCall = content.is_group_call === true;
		const isElementCall = isElementOrGroupCallInvite(content);
		const isOrisoInvite = event.getType() === 'org.oriso.call.invite';
		const { lifetime } = content;
		// MatrixRTC membership can outlive the ringing window of an offer, for
		// one-to-one and group calls alike (#2481). A running group call is
		// joined from its conversation, not by ringing again after a reload.
		if (
			isOrisoInvite &&
			isElementCall &&
			typeof lifetime === 'number' &&
			Number.isFinite(lifetime) &&
			ageMs >= lifetime
		) {
			return false;
		}
		const hasActiveMatrixRtcMembership =
			isElementCall && this.hasActiveMatrixRtcMembership(callRoomId);
		const timeline =
			isOrisoInvite &&
			isOld &&
			(wasFreshAndLive || hasActiveMatrixRtcMembership)
				? (room.getLiveTimeline?.().getEvents() ?? [])
				: [];
		const later = laterRelevantEvents(
			event,
			timeline,
			this.client?.getUserId()
		);
		if (isOrisoInvite && hasMatchingOrisoHangup(event, later)) return false;
		if (this.deferredCallInvites.has(event)) return false;

		const delayedTimeRemaining =
			isOld && wasFreshAndLive
				? this.remainingDelayedInviteMs(event, timeline, ageMs)
				: undefined;
		// A later encrypted event from the caller or this account may be a hangup. Wait
		// for its decryption rather than presenting an already ended call.
		if (
			delayedTimeRemaining &&
			later.some((item) => item.getType() === 'm.room.encrypted')
		) {
			this.deferCallInvite(event, room, delayedTimeRemaining);
			return false;
		}
		const isVideo = isElementCall
			? content.is_video !== false
			: isVideoCallInvite(content);

		// console.log("═══════════════════════════════════════════════");
		// console.log("🔔 CALL INVITE EVENT RECEIVED");
		// console.log("═══════════════════════════════════════════════");
		// console.log("📞 Call ID:", callId);
		// console.log("👤 Sender:", sender);
		// console.log("🏠 Room:", room.roomId);
		// console.log("⏱️  Age:", ageSeconds, "seconds old");
		// console.log("═══════════════════════════════════════════════");

		// Active MatrixRTC membership can recover a historical invite that is
		// still eligible to ring, even after the browser reloads.
		if (isOld && !hasActiveMatrixRtcMembership && !delayedTimeRemaining) {
			// console.log("🚫 IGNORING OLD CALL INVITE (from history, not a new call!)");
			// console.log("═══════════════════════════════════════════════");
			// A partially synced Element Call room can gain active MatrixRTC
			// membership on the next sync. Keep that invite recoverable. Legacy
			// Matrix WebRTC invites have no equivalent active-membership signal and
			// remain permanently stale once rejected.
			if (!isElementCall) {
				this.processedCallInvites.add(callId);
			}
			return false;
		}

		// CRITICAL: Check if we've already processed this call invite (prevent duplicate!)
		if (this.processedCallInvites.has(callId)) {
			// console.log("🚫 DUPLICATE CALL INVITE (already processed)");
			// console.log("═══════════════════════════════════════════════");
			return false;
		}

		// Don't notify for our own call initiations
		const myUserId = this.client?.getUserId();
		// console.log("🔍 Checking sender - My ID:", myUserId);

		if (sender === myUserId) {
			// console.log("🚫 OWN CALL INVITE (not showing notification to myself)");
			// console.log("═══════════════════════════════════════════════");
			this.processedCallInvites.add(callId);
			return false;
		}

		// Answered, declined or left on this device already: a replaced client
		// or a reload must not ring it again while others are still in it.
		if (isSettledCall(myUserId, callId)) {
			this.processedCallInvites.add(callId);
			return false;
		}

		if (isElementCall) {
			// console.log("✅ LIVEKIT GROUP CALL DETECTED!");
			// console.log("📞 From:", sender);
			// console.log("📞 To me:", myUserId);
			// console.log("🎥 Is Video:", isVideo);
			// console.log("🏠 Element Call room:", callRoomId);

			// Mark as processed BEFORE triggering event
			this.processedCallInvites.add(callId);
			// console.log("✅ Marked as processed (won't process again)");

			// Use CallManager directly (clean architecture!)
			// console.log("🔔 CALLING CallManager.receiveCall()");
			// console.log("═══════════════════════════════════════════════");

			getCallManager().receiveCall(
				callRoomId,
				isVideo,
				callId,
				sender,
				isGroupCall,
				room.roomId,
				true
			);
			return true;
		}

		// console.log("✅ VALID NEW INCOMING CALL (Matrix WebRTC)!");
		// console.log("📞 From:", sender);
		// console.log("📞 To me:", myUserId);

		// Mark as processed BEFORE triggering event
		this.processedCallInvites.add(callId);
		// console.log("✅ Marked as processed (won't process again)");

		// Use CallManager directly (clean architecture!)
		// console.log("🔔 CALLING CallManager.receiveCall()");
		// console.log("═══════════════════════════════════════════════");

		getCallManager().receiveCall(
			room.roomId,
			isVideo,
			callId,
			sender,
			false,
			room.roomId
		);
		return true;
	}

	private remainingDelayedInviteMs(
		event: MatrixEvent,
		timeline: MatrixEvent[],
		ageMs: number
	): number | undefined {
		const { call_id: callId, lifetime } = event.getContent();
		// The normal freshness filter still applies to history, including initial
		// sync. Only an invite seen live while fresh gets time to decrypt.
		if (
			event.getType() !== 'org.oriso.call.invite' ||
			typeof callId !== 'string' ||
			typeof lifetime !== 'number' ||
			!Number.isFinite(lifetime) ||
			!timeline.includes(event)
		) {
			return;
		}
		const remaining =
			Math.min(lifetime, MAX_LIVE_CALL_INVITE_LIFETIME_MS) - ageMs;
		return remaining > 0 ? remaining : undefined;
	}

	private deferCallInvite(
		invite: MatrixEvent,
		room: Room,
		remaining: number
	): void {
		if (this.deferredCallInvites.has(invite)) return;
		const timeout = setTimeout(
			() => this.deferredCallInvites.delete(invite),
			remaining
		);
		this.deferredCallInvites.set(invite, { room, timeout });
	}

	private retryDeferredCallInvites(decoded: MatrixEvent, room: Room): void {
		for (const [invite, pending] of [...this.deferredCallInvites]) {
			if (
				pending.room !== room ||
				(invite.getSender() !== decoded.getSender() &&
					(invite.getContent().is_group_call === true ||
						!this.client?.getUserId() ||
						decoded.getSender() !== this.client.getUserId()))
			)
				continue;
			clearTimeout(pending.timeout);
			this.deferredCallInvites.delete(invite);
			this.handleCallInvite(invite, room, true);
		}
	}

	private hasActiveMatrixRtcMembership(callRoomId: string): boolean {
		try {
			const callRoom = this.client?.getRoom(callRoomId);
			if (!callRoom) return false;

			return (
				MatrixRTCSession.sessionMembershipsForRoom(callRoom, {
					id: '',
					application: 'm.call'
				}).length > 0
			);
		} catch {
			// A partially synced call room is not evidence that a historical invite
			// is still active. Fail closed and wait for a new live invite instead.
			return false;
		}
	}

	/**
	 * Handle m.call.hangup events.
	 */
	private handleCallHangup(event: MatrixEvent, room: Room): void {
		const ageSeconds = Math.floor(event.getLocalAge() / 1000);

		// console.log("═══════════════════════════════════════════════");
		// console.log("📴 CALL HANGUP EVENT RECEIVED");
		// console.log("═══════════════════════════════════════════════");
		// console.log("📞 Call ID:", event.getContent().call_id);
		// console.log("👤 Sender:", event.getSender());
		// console.log("🏠 Room:", room.roomId);
		// console.log("⏱️  Age:", ageSeconds, "seconds old");
		// console.log("═══════════════════════════════════════════════");

		// CRITICAL: Ignore old hangup events (> 10 seconds = from history!)
		if (ageSeconds > 10) {
			// console.log("🚫 IGNORING OLD HANGUP EVENT (from history, not a new hangup!)");
			// console.log("═══════════════════════════════════════════════");
			return;
		}

		// console.log("✅ VALID NEW HANGUP EVENT!");
		// console.log("📴 Call ended by", sender);
		// console.log("═══════════════════════════════════════════════");

		// A fresh hangup can still belong to a call that ended moments before a
		// replacement call started. Match the Matrix call_id before mutating the
		// singleton so delayed teardown cannot kill the new call.
		getCallManager().endCallIfMatching(
			event.getContent().call_id,
			room.roomId
		);
	}

	/**
	 * Register a callback for a specific event type.
	 * This allows components to listen to Matrix events.
	 */
	public on(eventType: string, callback: (event: any) => void): void {
		if (!this.eventCallbacks.has(eventType)) {
			this.eventCallbacks.set(eventType, new Set());
		}
		this.eventCallbacks.get(eventType)!.add(callback);

		// console.log(`📡 Registered callback for event type: ${eventType}`);
	}

	/**
	 * Unregister a callback for a specific event type.
	 */
	public off(eventType: string, callback: (event: any) => void): void {
		const callbacks = this.eventCallbacks.get(eventType);
		if (callbacks) {
			callbacks.delete(callback);
		}
	}

	/**
	 * Trigger an event to all registered callbacks.
	 */
	private triggerEvent(eventType: string, eventData: any): void {
		const callbacks = this.eventCallbacks.get(eventType);
		if (callbacks && callbacks.size > 0) {
			// console.log(`🔔 Triggering ${callbacks.size} callback(s) for event: ${eventType}`);
			callbacks.forEach((callback) => {
				try {
					callback(eventData);
				} catch (error) {
					// console.error(`❌ Error in event callback for ${eventType}:`, error);
				}
			});
		} else {
			// console.log(`📭 No callbacks registered for event: ${eventType}`);
		}
	}

	/**
	 * Get the Matrix client instance.
	 */
	public getClient(): MatrixClient | null {
		return this.client;
	}

	/**
	 * Check if the bridge is initialized.
	 */
	public isInitialized(): boolean {
		return this.initialized;
	}

	/**
	 * Remove listeners and detach from the current client without dropping subscribers.
	 */
	public detach(): void {
		if (this.client) {
			this.client.removeAllListeners('Room.timeline' as any);
			this.client.removeAllListeners('sync' as any);
			this.client.removeListener(
				'receivedToDeviceMessage' as any,
				this.onFeedDeviceMessage
			);
			this.client.removeListener(
				'toDeviceEvent' as any,
				this.onLegacyFeedDeviceEvent
			);
		}
		this.clearPendingEncryptedEvents();
		this.processedCallInvites.clear();
		this.initialized = false;
		this.client = null;
	}

	/**
	 * Clean up and remove all listeners.
	 */
	public destroy(): void {
		this.detach();
		this.eventCallbacks.clear();

		// console.log("🧹 MatrixLiveEventBridge destroyed");
	}
}

// Singleton instance
export const matrixLiveEventBridge = new MatrixLiveEventBridge();
