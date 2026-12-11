import { ClientEvent, MatrixClient, MatrixEvent } from 'matrix-js-sdk';
import type { IMegolmSessionData } from 'matrix-js-sdk/lib/@types/crypto';
import { CryptoEvent, type CryptoApi } from 'matrix-js-sdk/lib/crypto-api';
import type {
	KeysQueryRequest,
	OlmMachine,
	UserId as RustUserId
} from '@matrix-org/matrix-sdk-crypto-wasm';
import { isInvisibleCryptoEnabledForClient } from './matrixDeviceIsolation';
import {
	canSubmitRustKeysQuery,
	RustKeysQueryCrypto,
	submitRustKeysQuery
} from './matrixRustKeysQuery';
import {
	collectLoadedRoomEvents,
	retryRoomDecryptionFailures
} from './matrixDecryptionRetry';
import {
	ANY_FAILED_SESSION,
	failedSessionKeys,
	isDecryptionPending,
	isSettledDecryptionFailure,
	isUndecryptedRoomEvent
} from '../utils/matrixDecryptionFailure';

/**
 * A user whose identity changed since first seen and was not verified again —
 * possibly someone who reset cross-signing with a stolen password. Errors
 * count as changed: nothing goes to a user we cannot judge.
 */
const identityChangedUnverified = async (
	crypto: {
		getUserVerificationStatus: (userId: string) => Promise<{
			needsUserApproval: boolean;
			wasCrossSigningVerified: () => boolean;
			isCrossSigningVerified: () => boolean;
		}>;
	},
	userId: string
): Promise<boolean> => {
	try {
		const identity = await crypto.getUserVerificationStatus(userId);
		return (
			identity.needsUserApproval ||
			(identity.wasCrossSigningVerified() &&
				!identity.isCrossSigningVerified())
		);
	} catch {
		return true;
	}
};

export {
	failedSessionKeys,
	isUndecryptedRoomEvent
} from '../utils/matrixDecryptionFailure';

const KEY_REQUEST_EVENT = 'org.oriso.room_history_key_request';
const KEY_BUNDLE_EVENT = 'org.oriso.room_history_key_bundle';
const REQUEST_DECIDED_EVENT = 'org.oriso.room_history_request_decided';
const REQUEST_THROTTLE_MS = 30_000;
const MAX_KEY_BUNDLE_COUNT = 5_000;
const MAX_PENDING_APPROVALS = 20;
const MAX_PENDING_PER_ROOM = 5;
const PENDING_APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_REASON_LENGTH = 500;
const MAX_DECIDED_REQUESTS = 100;
/**
 * B10: automatic requests leave one room at a time, this far apart. A login
 * with several unreadable conversations then does not burst to-device
 * messages, and a call's media key never waits behind more than one room.
 */
const AUTOMATIC_REQUEST_GAP_MS = 2_000;
/** Stands for "some event in this room" when the caller names no session. */
const ANY_FAILURE = ANY_FAILED_SESSION;
/**
 * A room that was already asked waits this long before it asks every device
 * again, and then asks only about sessions that are still unreadable (#2858).
 * While the other side writes, a new Megolm session's first event is
 * unreadable until its key arrives on the normal room-key path, usually
 * within a sync or two.
 */
const FOLLOW_UP_SETTLE_MS = 10_000;

export const MATRIX_HISTORY_KEYS_IMPORTED_EVENT =
	'oriso:matrix-history-keys-imported';
export const MATRIX_HISTORY_KEYS_REQUESTED_EVENT =
	'oriso:matrix-history-keys-requested';
export const MATRIX_HISTORY_KEYS_SENT_EVENT = 'oriso:matrix-history-keys-sent';
export const MATRIX_HISTORY_KEYS_DIAGNOSTIC_EVENT =
	'oriso:matrix-history-keys-diagnostic';
/** A request from an unverified device now waits for a person to approve it. */
export const MATRIX_HISTORY_REQUEST_PENDING_EVENT =
	'oriso:matrix-history-request-pending';
/** A waiting request was approved, declined or dropped. */
export const MATRIX_HISTORY_REQUEST_RESOLVED_EVENT =
	'oriso:matrix-history-request-resolved';

export type PendingHistoryRequest = {
	requestId: string;
	roomId: string;
	requesterUserId: string;
	requesterDeviceId: string;
	/** What the person wrote about the conversation, at most 500 characters. */
	reason: string;
	receivedAt: number;
};

const normalizeReason = (value: unknown): string =>
	typeof value === 'string' ? value.trim().slice(0, MAX_REASON_LENGTH) : '';

const emitDiagnostic = (stage: string, detail: Record<string, unknown> = {}) =>
	window.dispatchEvent(
		new CustomEvent(MATRIX_HISTORY_KEYS_DIAGNOSTIC_EVENT, {
			detail: { stage, ...detail }
		})
	);

type KeyRequest = {
	room_id: string;
	request_id: string;
	requester_user_id: string;
	requester_device_id: string;
	reason?: string;
};

/** Tells a person's other devices that a waiting request was decided here. */
type RequestDecided = {
	room_id: string;
	request_id: string;
	outcome: 'approved' | 'declined';
};

type Target = { userId: string; deviceId: string };

const targetKey = ({ userId, deviceId }: Target) => `${userId}|${deviceId}`;

/** What this device already asked about in a room during this session. */
type AskedRoom = {
	/** Failed Megolm sessions (see failedSessionKeys) a request covered. */
	sessions: Set<string>;
	/** Devices a request was queued for. Synapse keeps it until they sync. */
	devices: Set<string>;
	/**
	 * Devices the last request tried but could not reach (no Olm session
	 * yet, a failed queue write). Unlike the others they never got it, so
	 * they are tried again; `retriedAt` paces that to every 30 seconds.
	 */
	unreached: Set<string>;
	retriedAt: number;
	/**
	 * When a request last reached every member's devices (not only new ones).
	 * It is room-wide and responders send every key of the room they hold, so
	 * a session that fails within the next 30 seconds is covered by it (#2858).
	 */
	fullRequestAt: number;
};

type AutomaticRequest = {
	roomId: string;
	sessions: Set<string>;
	/** Only devices that appeared after the room was asked (#2769 recovery). */
	onlyNewDevices: boolean;
	/**
	 * Set for a full request in a room that already had one (#2858): it
	 * waits until then and asks only about sessions still unreadable. 0 for
	 * a first request and for new-device asks.
	 */
	notBefore: number;
	/** The check found only events still being decrypted, and waited again. */
	postponed: boolean;
	settle: (sent: boolean) => void;
};

type KeyBundle = {
	room_id: string;
	request_id: string;
	keys: IMegolmSessionData[];
};

const isNonEmptyString = (value: unknown): value is string =>
	typeof value === 'string' && value.length > 0;

/**
 * Downloading untracked devices with getUserDeviceInfo does not populate the
 * Rust crypto store used to encrypt to-device messages. Use the SDK's key
 * request processor so its response also reaches the Olm machine.
 */
async function refreshHistoryDeviceKeys(crypto: CryptoApi, userIds: string[]) {
	const rust = crypto as unknown as RustKeysQueryCrypto<
		RustUserId,
		KeysQueryRequest
	> & {
		olmMachine?: Pick<OlmMachine, 'updateTrackedUsers'>;
	};
	if (
		typeof rust.olmMachine?.updateTrackedUsers !== 'function' ||
		!canSubmitRustKeysQuery(rust)
	) {
		emitDiagnostic('device-refresh-skipped');
		return;
	}

	const { UserId } = await import('@matrix-org/matrix-sdk-crypto-wasm');
	await rust.olmMachine.updateTrackedUsers(
		userIds.map((userId) => new UserId(userId))
	);
	await submitRustKeysQuery(
		rust,
		userIds.map((userId) => new UserId(userId))
	);
}

// A failed refresh must not stop the transfer: known devices can still be used.
const refreshHistoryDeviceKeysBestEffort = (
	crypto: CryptoApi,
	userIds: string[]
) =>
	refreshHistoryDeviceKeys(crypto, userIds).catch(() =>
		emitDiagnostic('device-refresh-failed', {
			reason: 'key-query-rejected'
		})
	);

/**
 * Transfers only the Megolm sessions for one room, device-to-device over Olm.
 *
 * A late-joining counsellor cannot decrypt messages sent before they joined:
 * that is an intentional Megolm property. For an authorised case handover the
 * new device asks the other joined room members for the already-held sessions.
 * The keys never pass through ORISO services or plaintext Matrix events.
 */
export class MatrixRoomHistoryKeyTransfer {
	public constructor(
		private readonly options: { automaticGapMs?: number } = {}
	) {}

	private client: MatrixClient | null = null;
	private clientAttachment: {
		keyExport: Promise<IMegolmSessionData[]> | null;
	} = { keyExport: null };
	private readonly lastRequestAt = new Map<string, number>();
	private readonly lastReasonedRequestAt = new Map<string, number>();
	private readonly outgoingRequestsInFlight = new Map<string, symbol>();
	private readonly lastHandledRequestAt = new Map<string, number>();
	private readonly pendingRooms = new Set<string>();
	/** Failed sessions of automatic requests parked before the client was ready. */
	private readonly pendingSessions = new Map<string, Set<string>>();
	/**
	 * B10: each room is asked once per sign-in. A repeat needs a new failed
	 * session or a device that was not there before. Kept across a client swap
	 * for the same account and device (token refresh), dropped for another.
	 */
	private readonly askedRooms = new Map<string, AskedRoom>();
	private askedRoomsOwner: string | null = null;
	private readonly automaticQueue: AutomaticRequest[] = [];
	private readonly automaticInFlight = new Map<string, AutomaticRequest>();
	private lastAutomaticRunAt = 0;
	/** Written reasons of requests queued before the client was ready. */
	private readonly pendingReasons = new Map<string, string>();
	private readonly lastReasonRequestAt = new Map<string, number>();
	private readonly approvalsInFlight = new Set<string>();
	/**
	 * Decisions another device of this person announced, kept briefly: the
	 * announcement can arrive while the request itself is still being checked,
	 * and that request must not appear afterwards.
	 */
	private readonly decidedElsewhere = new Map<
		string,
		{ roomId: string; at: number }
	>();
	private readonly pendingApprovals = new Map<
		string,
		PendingHistoryRequest
	>();

	public initialize(client: MatrixClient): void {
		if (this.client === client) return;
		// Reasons queued before any client existed belong to the sign-in that
		// is starting now; a client being replaced takes its reasons with it.
		const queued = this.client ? null : new Map(this.pendingReasons);
		this.detach();
		queued?.forEach((reason, roomId) =>
			this.pendingReasons.set(roomId, reason)
		);
		this.client = client;
		// A token refresh keeps the account and device, and with them what was
		// already asked; another sign-in starts over. Runs during startup, so
		// it must not throw for a client that cannot say who it is yet.
		const owner = `${client.getUserId?.() ?? ''}|${client.getDeviceId?.() ?? ''}`;
		if (this.askedRoomsOwner !== owner) {
			this.askedRooms.clear();
			// Another account's 30-second windows do not hold this one back.
			this.lastRequestAt.clear();
			this.lastReasonedRequestAt.clear();
			this.askedRoomsOwner = owner;
		}
		client.on(
			ClientEvent.ReceivedToDeviceMessage,
			this.onReceivedToDeviceMessage
		);
		client.on(CryptoEvent.DevicesUpdated, this.onDevicesUpdated);
		for (const roomId of Array.from(this.pendingRooms)) {
			const reason = this.pendingReasons.get(roomId);
			const sessions = this.pendingSessions.get(roomId);
			void this.requestKeys(
				roomId,
				reason
					? { reason }
					: { failedSessions: sessions ? Array.from(sessions) : [] }
			).catch(() => undefined);
		}
	}

	public detach(): void {
		// A reason belongs to the account that wrote it: a teardown always
		// drops them, so the next sign-in cannot send them.
		this.pendingReasons.clear();
		this.client?.off(
			ClientEvent.ReceivedToDeviceMessage,
			this.onReceivedToDeviceMessage
		);
		this.client?.off(CryptoEvent.DevicesUpdated, this.onDevicesUpdated);
		this.client = null;
		this.clientAttachment = { keyExport: null };
		this.outgoingRequestsInFlight.clear();
		// Queued automatic requests belong to the client that is going away;
		// the conversation asks again on the next client if it is still
		// unreadable.
		this.automaticQueue.splice(0).forEach((entry) => entry.settle(false));
		this.automaticInFlight.clear();
		this.wakeAutomaticWorker?.();
		// Tell open cards that these requests are gone, so none stays on screen.
		const dropped = Array.from(this.pendingApprovals.values());
		this.pendingApprovals.clear();
		this.scheduleExpiry();
		this.approvalsInFlight.clear();
		this.decidedElsewhere.clear();
		this.lastReasonRequestAt.clear();
		dropped.forEach((request) => this.announceResolved(request, 'dropped'));
	}

	/** Requests from unverified devices that wait for a person's decision. */
	public getPendingApprovals(roomId?: string): PendingHistoryRequest[] {
		this.expirePendingApprovals();
		return Array.from(this.pendingApprovals.values()).filter(
			(request) => !roomId || request.roomId === roomId
		);
	}

	/**
	 * Why this device may not release keys right now, or null when it may:
	 * releasing needs the device itself to be cross-signed.
	 */
	public async getReleaseBlock(): Promise<'needs-cross-signing' | null> {
		const client = this.client;
		const userId = client?.getUserId();
		const deviceId = client?.getDeviceId();
		const crypto = client?.getCrypto();
		if (!crypto || !userId || !deviceId) return 'needs-cross-signing';
		try {
			const status = await crypto.getDeviceVerificationStatus(
				userId,
				deviceId
			);
			return status?.crossSigningVerified ? null : 'needs-cross-signing';
		} catch {
			return 'needs-cross-signing';
		}
	}

	/**
	 * A person has read the reason and agrees: send that one room's keys to
	 * that one device. The device stays unverified; the approval is the check.
	 */
	public async approveRequest(requestId: string): Promise<boolean> {
		this.expirePendingApprovals();
		const request = this.pendingApprovals.get(requestId);
		const client = this.client;
		if (!request || !client || this.approvalsInFlight.has(requestId))
			return false;
		this.approvalsInFlight.add(requestId);
		try {
			// Only a cross-signed device of this person may hand out keys.
			if ((await this.getReleaseBlock()) || this.client !== client)
				return false;
			const room = client.getRoom(request.roomId);
			await (room as any)?.loadMembersIfNeeded?.();
			if (this.client !== client) return false;
			if (
				room?.getMember(request.requesterUserId)?.membership !== 'join'
			) {
				emitDiagnostic('approval-membership-rejected');
				this.pendingApprovals.delete(requestId);
				this.announceResolved(request, 'dropped');
				return false;
			}
			const sent = await this.sendBundle(
				client,
				request.roomId,
				request.requesterUserId,
				request.requesterDeviceId,
				request.requestId,
				// The person may have left while the keys were being exported, and a
				// newer request from the device, or a decision on it, takes this
				// approval back: only the card the counsellor clicked may release.
				() =>
					this.pendingApprovals.get(requestId) === request &&
					room?.getMember(request.requesterUserId)?.membership ===
						'join'
			);
			if (!sent && this.pendingApprovals.get(requestId) === request) {
				if (
					room?.getMember(request.requesterUserId)?.membership !==
					'join'
				) {
					emitDiagnostic('approval-membership-rejected');
					this.pendingApprovals.delete(requestId);
					this.announceResolved(request, 'dropped');
				}
			}
			// A failed send keeps the request, so the person can try again.
			if (sent) {
				// A newer request from the same device may have replaced this one
				// while the keys were sent: it stays, but the keys did go out for
				// this one, so the other devices are told either way.
				if (this.pendingApprovals.get(requestId) === request) {
					this.pendingApprovals.delete(requestId);
					this.announceResolved(request, 'approved');
				}
				void this.tellOwnDevices(client, request, 'approved');
			}
			return sent;
		} catch (error) {
			emitDiagnostic('approval-failed');
			return false;
		} finally {
			// A replaced client has its own in-flight set.
			if (this.client === client) {
				this.approvalsInFlight.delete(requestId);
				// Another device decided while this attempt ran and it did not
				// end in a release: the card must not wait for a retry.
				const decided = this.decidedElsewhere.get(requestId);
				const left = this.pendingApprovals.get(requestId);
				if (decided && left && decided.roomId === left.roomId) {
					this.pendingApprovals.delete(requestId);
					this.scheduleExpiry();
					this.announceResolved(left, 'dropped');
				}
			}
		}
	}

	public declineRequest(requestId: string): void {
		const request = this.pendingApprovals.get(requestId);
		// A release that is already sending cannot be taken back.
		if (!request || this.approvalsInFlight.has(requestId)) return;
		// A card left open past its deadline is dropped, not declined.
		this.expirePendingApprovals();
		if (!this.pendingApprovals.delete(requestId)) return;
		this.announceResolved(request, 'declined');
		if (this.client)
			void this.tellOwnDevices(this.client, request, 'declined');
	}

	/**
	 * A person with several devices sees the same waiting request on each. After
	 * a decision here, the other devices drop their copy. The message carries
	 * neither keys nor the written reason, and only devices signed by the owner
	 * receive it.
	 */
	private async tellOwnDevices(
		client: MatrixClient,
		request: PendingHistoryRequest,
		outcome: RequestDecided['outcome']
	): Promise<void> {
		try {
			const crypto = client.getCrypto();
			const userId = client.getUserId();
			const deviceId = client.getDeviceId();
			if (!crypto || !userId || !deviceId) return;
			const own = await crypto.getUserDeviceInfo([userId], true);
			const others = Array.from(own.get(userId)?.keys() || []).filter(
				(id) => id !== deviceId
			);
			const targets = (
				await Promise.all(
					others.map(async (id) => {
						try {
							const status =
								await crypto.getDeviceVerificationStatus(
									userId,
									id
								);
							return status?.signedByOwner === true
								? { userId, deviceId: id }
								: null;
						} catch {
							return null;
						}
					})
				)
			).filter((target): target is { userId: string; deviceId: string } =>
				Boolean(target)
			);
			if (this.client !== client || targets.length === 0) return;
			await client.encryptAndSendToDevice(
				REQUEST_DECIDED_EVENT,
				targets,
				{
					room_id: request.roomId,
					request_id: request.requestId,
					outcome
				}
			);
		} catch {
			// The other devices still drop the card when it expires.
			emitDiagnostic('decision-broadcast-failed');
		}
	}

	private rememberDecidedElsewhere(requestId: string, roomId: string): void {
		const now = Date.now();
		for (const [id, entry] of this.decidedElsewhere)
			if (now - entry.at > PENDING_APPROVAL_TTL_MS)
				this.decidedElsewhere.delete(id);
		while (this.decidedElsewhere.size >= MAX_DECIDED_REQUESTS) {
			const oldest = this.decidedElsewhere.keys().next().value;
			if (oldest === undefined) break;
			this.decidedElsewhere.delete(oldest);
		}
		this.decidedElsewhere.set(requestId, { roomId, at: now });
	}

	private async handleRequestDecided(
		event: MatrixEvent,
		encryptionInfo?: {
			sender?: string;
			senderDevice?: string;
		} | null
	): Promise<void> {
		const client = this.client;
		const crypto = client?.getCrypto();
		const userId = client?.getUserId();
		const deviceId = client?.getDeviceId();
		const content = event.getContent() as Partial<RequestDecided>;
		const senderDevice = encryptionInfo?.senderDevice;
		if (
			!client ||
			!crypto ||
			!userId ||
			!deviceId ||
			// Only an encrypted message from one of this person's own devices.
			event.getSender() !== userId ||
			encryptionInfo?.sender !== userId ||
			!isNonEmptyString(senderDevice) ||
			senderDevice === deviceId ||
			!isNonEmptyString(content.room_id) ||
			!isNonEmptyString(content.request_id) ||
			(content.outcome !== 'approved' && content.outcome !== 'declined')
		) {
			emitDiagnostic('decision-invalid');
			return;
		}
		const status = await crypto
			.getDeviceVerificationStatus(userId, senderDevice)
			.catch(() => null);
		if (this.client !== client || status?.signedByOwner !== true) {
			emitDiagnostic('decision-sender-untrusted');
			return;
		}
		const request = this.pendingApprovals.get(content.request_id);
		if (!request) {
			// Not here yet: remember it, so the request cannot show up after.
			this.rememberDecidedElsewhere(content.request_id, content.room_id);
			return;
		}
		if (request.roomId !== content.room_id) return;
		// A release already sending here is left to finish. If it fails, the
		// card would stay for a retry, so the decision is kept for that moment.
		if (this.approvalsInFlight.has(content.request_id)) {
			this.rememberDecidedElsewhere(content.request_id, content.room_id);
			return;
		}
		this.pendingApprovals.delete(content.request_id);
		this.scheduleExpiry();
		this.announceResolved(request, 'dropped');
	}

	private expiryTimer: ReturnType<typeof setTimeout> | null = null;

	/** Wakes up at the earliest deadline, so a mounted card goes away by itself. */
	private scheduleExpiry(): void {
		if (this.expiryTimer) clearTimeout(this.expiryTimer);
		this.expiryTimer = null;
		const deadlines = Array.from(this.pendingApprovals.values()).map(
			(request) => request.receivedAt + PENDING_APPROVAL_TTL_MS
		);
		if (deadlines.length === 0) return;
		const delay = Math.max(0, Math.min(...deadlines) - Date.now()) + 1000;
		this.expiryTimer = setTimeout(() => {
			this.expiryTimer = null;
			this.expirePendingApprovals();
		}, delay);
	}

	/** Requests nobody decided on for a day are dropped, so the queue cannot stay full. */
	private expirePendingApprovals(): void {
		const limit = Date.now() - PENDING_APPROVAL_TTL_MS;
		for (const [id, request] of this.pendingApprovals) {
			if (request.receivedAt < limit && !this.approvalsInFlight.has(id)) {
				this.pendingApprovals.delete(id);
				// Reads happen during render: announce after it, not inside it.
				queueMicrotask(() => this.announceResolved(request, 'dropped'));
			}
		}
		this.scheduleExpiry();
	}

	private announceResolved(
		request: PendingHistoryRequest,
		outcome: 'approved' | 'declined' | 'dropped'
	): void {
		window.dispatchEvent(
			new CustomEvent(MATRIX_HISTORY_REQUEST_RESOLVED_EVENT, {
				detail: {
					roomId: request.roomId,
					requestId: request.requestId,
					outcome
				}
			})
		);
	}

	private rememberReason(roomId: string, reason?: string): void {
		const normalized = normalizeReason(reason);
		if (normalized) this.pendingReasons.set(roomId, normalized);
	}

	/**
	 * Asks the other joined members' devices for this room's history keys.
	 *
	 * With a written reason (the history ask card) the request leaves at once,
	 * only to devices signed by their owner. Without one it is automatic: it
	 * names the failed Megolm sessions behind the unreadable events
	 * (failedSessionKeys), is sent once per room and session, and waits its
	 * turn behind other rooms (B10).
	 */
	public async requestKeys(
		roomId: string,
		options: { reason?: string; failedSessions?: readonly string[] } = {}
	): Promise<boolean> {
		if (normalizeReason(options.reason)) {
			return this.sendRequest(roomId, { reason: options.reason });
		}
		return this.requestAutomatically(roomId, options.failedSessions);
	}

	private requestAutomatically(
		roomId: string,
		failedSessions?: readonly string[]
	): Promise<boolean> {
		const sessions = (failedSessions || []).filter(isNonEmptyString);
		if (sessions.length === 0) sessions.push(ANY_FAILURE);
		if (!this.client) {
			emitDiagnostic('request-prerequisite-missing');
			this.park(roomId, undefined, sessions);
			return Promise.resolve(false);
		}
		const covered = this.coveredSessions(roomId);
		const fresh = sessions.filter((session) => !covered.has(session));
		if (fresh.length > 0) {
			const covering = this.roomRequestCovering(roomId);
			if (!covering)
				return this.enqueueAutomatic(roomId, fresh, false, {
					followUp: this.hadFullRequest(roomId)
				});
			fresh.forEach((session) => covering.sessions.add(session));
			emitDiagnostic(
				covering.inFlight
					? 'request-coalesced'
					: 'request-already-asked'
			);
			return Promise.resolve(false);
		}
		// Synapse keeps an undelivered request until the device syncs, so
		// asking the same devices again adds load and no keys.
		// A device the last request could not reach never got it: try that
		// one again, alone, at most every 30 seconds while the room stays
		// unreadable (Codex review on #2859).
		const asked = this.askedRooms.get(roomId);
		const lastTry = Math.max(
			asked?.retriedAt || 0,
			this.lastRequestAt.get(roomId) || 0
		);
		if (
			asked &&
			asked.unreached.size > 0 &&
			Date.now() - lastTry >= REQUEST_THROTTLE_MS
		) {
			asked.retriedAt = Date.now();
			return this.enqueueAutomatic(roomId, [], true);
		}
		emitDiagnostic('request-already-asked');
		if (!this.pendingReasons.has(roomId)) {
			this.pendingRooms.delete(roomId);
			this.pendingSessions.delete(roomId);
		}
		return Promise.resolve(false);
	}

	/**
	 * The request is room-wide: responders send every key of the room they
	 * hold, not only the sessions it was made for. A session that fails while
	 * a request to every member's devices is in flight, or within 30 seconds
	 * of one, gets nothing from another full round (#2858): it joins the
	 * request in flight, or counts as asked. If the request in flight then
	 * reaches nobody, the session is not recorded and the next refresh of the
	 * conversation asks about it again.
	 */
	private roomRequestCovering(
		roomId: string
	): { sessions: Set<string>; inFlight: boolean } | null {
		const inFlight = this.automaticInFlight.get(roomId);
		if (inFlight && !inFlight.onlyNewDevices)
			return { sessions: inFlight.sessions, inFlight: true };
		const asked = this.askedRooms.get(roomId);
		if (asked && Date.now() - asked.fullRequestAt < REQUEST_THROTTLE_MS)
			return { sessions: asked.sessions, inFlight: false };
		return null;
	}

	/** Parks a request until the next client is ready. */
	private park(
		roomId: string,
		reason?: string,
		sessions?: Iterable<string>
	): void {
		this.pendingRooms.add(roomId);
		this.rememberReason(roomId, reason);
		if (!sessions) return;
		const parked = this.pendingSessions.get(roomId) || new Set<string>();
		for (const session of sessions) parked.add(session);
		this.pendingSessions.set(roomId, parked);
	}

	private askedRoom(roomId: string): AskedRoom {
		let asked = this.askedRooms.get(roomId);
		if (!asked) {
			asked = {
				sessions: new Set(),
				devices: new Set(),
				unreached: new Set(),
				retriedAt: 0,
				fullRequestAt: 0
			};
			this.askedRooms.set(roomId, asked);
		}
		return asked;
	}

	/** Sessions already asked about, being asked about, or waiting to be. */
	private coveredSessions(roomId: string): Set<string> {
		const covered = new Set(this.askedRooms.get(roomId)?.sessions || []);
		this.automaticInFlight
			.get(roomId)
			?.sessions.forEach((s) => covered.add(s));
		this.automaticQueue
			.filter((entry) => entry.roomId === roomId && !entry.onlyNewDevices)
			.forEach((entry) => entry.sessions.forEach((s) => covered.add(s)));
		return covered;
	}

	private automaticWorkerClient: MatrixClient | null = null;
	private wakeAutomaticWorker: (() => void) | null = null;

	private enqueueAutomatic(
		roomId: string,
		sessions: Iterable<string>,
		onlyNewDevices: boolean,
		{ followUp = false }: { followUp?: boolean } = {}
	): Promise<boolean> {
		// A new-device ask (#2769) does not join a follow-up that waits for
		// late keys: the follow-up may end without sending, and the new
		// device would never be asked.
		const waiting = this.automaticQueue.find(
			(entry) =>
				entry.roomId === roomId &&
				(entry.onlyNewDevices === onlyNewDevices ||
					(!entry.onlyNewDevices && entry.notBefore === 0))
		);
		if (waiting) {
			// One queued request per room: it takes the new sessions along, and a
			// full request also reaches devices that appeared meanwhile.
			for (const session of sessions) waiting.sessions.add(session);
			emitDiagnostic('request-coalesced');
			return Promise.resolve(false);
		}
		return new Promise<boolean>((settle) => {
			this.automaticQueue.push({
				roomId,
				sessions: new Set(sessions),
				onlyNewDevices,
				notBefore: followUp ? Date.now() + FOLLOW_UP_SETTLE_MS : 0,
				postponed: false,
				settle
			});
			this.wakeAutomaticWorker?.();
			const client = this.client;
			if (client && this.automaticWorkerClient !== client) {
				this.automaticWorkerClient = client;
				void this.drainAutomaticQueue(client);
			}
		});
	}

	/** Whether a request already reached every member's devices in this room. */
	private hadFullRequest(roomId: string): boolean {
		return (this.askedRooms.get(roomId)?.fullRequestAt || 0) > 0;
	}

	/**
	 * Which of `sessions` the room's loaded events still fail to decrypt
	 * (`failing`), and which only have events the SDK is still decrypting
	 * (`pending`). `null` when the room is not loaded, so nothing can be
	 * checked (#2858).
	 */
	private unreadableNow(
		client: MatrixClient,
		roomId: string,
		sessions: Set<string>
	): { failing: Set<string>; pending: Set<string> } | null {
		const room = client.getRoom?.(roomId);
		if (!room) return null;
		const events = collectLoadedRoomEvents(room);
		const pick = (keys: string[]) => {
			const present = new Set(keys);
			return new Set(
				Array.from(sessions).filter((session) =>
					session === ANY_FAILURE
						? present.size > 0
						: present.has(session)
				)
			);
		};
		return {
			failing: pick(
				failedSessionKeys(events.filter(isSettledDecryptionFailure))
			),
			pending: pick(
				failedSessionKeys(
					events.filter(
						(event) =>
							isUndecryptedRoomEvent(event) &&
							isDecryptionPending(event)
					)
				)
			)
		};
	}

	/** Sends queued automatic requests one room at a time. */
	private async drainAutomaticQueue(client: MatrixClient): Promise<void> {
		const gapMs = this.options.automaticGapMs ?? AUTOMATIC_REQUEST_GAP_MS;
		// Responders drop an automatic request that follows the last one from
		// this device within 30 seconds, so a room's repeat waits that long.
		const readyAt = (entry: AutomaticRequest) =>
			Math.max(
				this.lastAutomaticRunAt + gapMs,
				entry.notBefore,
				entry.onlyNewDevices
					? 0
					: (this.lastRequestAt.get(entry.roomId) || 0) +
							REQUEST_THROTTLE_MS
			);
		try {
			while (this.client === client && this.automaticQueue.length > 0) {
				const next = this.automaticQueue.reduce((first, entry) =>
					readyAt(entry) < readyAt(first) ? entry : first
				);
				const wait = readyAt(next) - Date.now();
				if (wait > 0) {
					await new Promise<void>((resume) => {
						const timer = setTimeout(resume, wait);
						this.wakeAutomaticWorker = () => {
							clearTimeout(timer);
							resume();
						};
					});
					this.wakeAutomaticWorker = null;
					continue;
				}
				this.automaticQueue.splice(
					this.automaticQueue.indexOf(next),
					1
				);
				const now =
					next.notBefore > 0
						? this.unreadableNow(client, next.roomId, next.sessions)
						: null;
				if (now) {
					if (
						now.failing.size === 0 &&
						now.pending.size > 0 &&
						!next.postponed
					) {
						// Still decrypting: decide once it is done.
						next.postponed = true;
						next.notBefore = Date.now() + FOLLOW_UP_SETTLE_MS;
						this.automaticQueue.push(next);
						continue;
					}
					// After one more wait, an event still being decrypted
					// counts: the view does not refresh on a failure, so a
					// dropped session might never be asked about.
					const unreadable = next.postponed
						? new Set([...now.failing, ...now.pending])
						: now.failing;
					if (unreadable.size === 0) {
						// Every key arrived meanwhile. Nothing is recorded, so
						// a session that fails for good is asked about later.
						emitDiagnostic('request-settled');
						next.settle(false);
						continue;
					}
					next.sessions = unreadable;
				}
				this.automaticInFlight.set(next.roomId, next);
				this.lastAutomaticRunAt = Date.now();
				let sent = false;
				try {
					sent = await this.sendRequest(next.roomId, {
						sessions: next.sessions,
						onlyNewDevices: next.onlyNewDevices
					});
				} catch {
					sent = false;
				} finally {
					if (this.automaticInFlight.get(next.roomId) === next)
						this.automaticInFlight.delete(next.roomId);
				}
				// The request recorded its sessions when it was queued for the
				// devices; sessions that joined it after that moment were
				// asked about too.
				if (sent && this.client === client) {
					const asked = this.askedRoom(next.roomId);
					next.sessions.forEach((session) =>
						asked.sessions.add(session)
					);
				}
				next.settle(sent);
			}
		} finally {
			// Cleared synchronously, so an enqueue right after starts a worker.
			if (this.automaticWorkerClient === client)
				this.automaticWorkerClient = null;
		}
	}

	/**
	 * A member's device list changed. A device that was not there when the
	 * room was asked has never seen the request: ask it, and only it, while
	 * the room is still unreadable. This is how an open conversation recovers
	 * when the advice seeker or a colleague signs in on a new device (#2769).
	 */
	private onDevicesUpdated = (userIds: string[]): void => {
		const client = this.client;
		if (!client || !Array.isArray(userIds)) return;
		const own = client.getUserId();
		const changed = new Set(userIds.filter((userId) => userId !== own));
		if (changed.size === 0) return;
		for (const roomId of this.askedRooms.keys()) {
			const room = client.getRoom(roomId);
			if (
				!room ||
				!room
					.getJoinedMembers()
					.some((member) => changed.has(member.userId)) ||
				!room
					.getLiveTimeline?.()
					.getEvents()
					.some(isUndecryptedRoomEvent)
			)
				continue;
			void this.enqueueAutomatic(roomId, [], true).catch(() => undefined);
		}
	};

	/**
	 * Encrypts one request for a user's devices in one call and queues it as
	 * one batch. Per device (as before B10) every call ran the SDK's Olm
	 * session check for all of that user's devices, one call at a time.
	 */
	private async encryptAndQueue(
		client: MatrixClient,
		crypto: CryptoApi,
		devices: Target[],
		content: KeyRequest
	): Promise<Target[]> {
		let batch: Awaited<ReturnType<CryptoApi['encryptToDeviceMessages']>>;
		try {
			batch = await crypto.encryptToDeviceMessages(
				KEY_REQUEST_EVENT,
				devices,
				content
			);
		} catch (error) {
			// The SDK fails the whole call when one device has no Olm session.
			// The others still get the request, one by one.
			if (devices.length === 1) throw error;
			const parts = await Promise.allSettled(
				devices.map((device) =>
					crypto.encryptToDeviceMessages(
						KEY_REQUEST_EVENT,
						[device],
						content
					)
				)
			);
			const done = parts.flatMap((part) =>
				part.status === 'fulfilled' ? [part.value] : []
			);
			if (done.length === 0) throw error;
			batch = {
				eventType: done[0].eventType,
				batch: done.flatMap((part) => part.batch)
			};
		}
		const wanted = new Set(devices.map(targetKey));
		const messages = batch.batch.filter((message) =>
			wanted.has(targetKey(message))
		);
		if (messages.length === 0) return [];
		await client.queueToDevice({
			eventType: batch.eventType,
			batch: messages
		});
		return messages.map(({ userId, deviceId }) => ({ userId, deviceId }));
	}

	private async sendRequest(
		roomId: string,
		options: {
			reason?: string;
			sessions?: Set<string>;
			onlyNewDevices?: boolean;
		}
	): Promise<boolean> {
		const client = this.client;
		const crypto = client?.getCrypto();
		const userId = client?.getUserId();
		const deviceId = client?.getDeviceId();
		const room = client?.getRoom(roomId);
		if (!client || !crypto || !userId || !deviceId || !room) {
			emitDiagnostic('request-prerequisite-missing');
			this.park(roomId, options.reason, options.sessions);
			return false;
		}
		const reason = normalizeReason(options.reason);
		const reasoned = Boolean(reason);
		const onlyNewDevices = !reasoned && options.onlyNewDevices === true;
		const reservationKey = `${reasoned ? 'reasoned' : 'automatic'}:${roomId}`;
		if (this.outgoingRequestsInFlight.has(reservationKey)) {
			emitDiagnostic('request-throttled');
			return false;
		}

		// Reserve before membership or device lookups can yield to another request.
		const reservation = Symbol();
		this.outgoingRequestsInFlight.set(reservationKey, reservation);
		const ownsReservation = () =>
			this.outgoingRequestsInFlight.get(reservationKey) === reservation;
		const isCurrentRequest = () =>
			this.client === client && ownsReservation();
		try {
			// Lazy sync can omit joined peers that have not sent a recent event.
			// Keep the cached members usable if the membership lookup fails.
			await room.loadMembersIfNeeded().catch(() => undefined);
			if (!isCurrentRequest()) return false;
			if (room.getMember(userId)?.membership !== 'join') {
				emitDiagnostic('request-membership-rejected');
				this.park(roomId, options.reason, options.sessions);
				return false;
			}

			const now = Date.now();
			// A request with a written reason has its own window, so it replaces the
			// automatic one that ran when the unreadable events were found. The
			// counsellor's side uses the same 30 seconds: a person must not be
			// prompted more often than that, and a retry is never accepted here
			// only to be dropped there. A device that appeared later never saw
			// the earlier request, so it is not held back.
			const throttleMs = REQUEST_THROTTLE_MS;
			const lastAt = reasoned
				? this.lastReasonedRequestAt.get(roomId) || 0
				: this.lastRequestAt.get(roomId) || 0;
			if (!onlyNewDevices && now - lastAt < throttleMs) {
				emitDiagnostic('request-throttled');
				return false;
			}

			// Recorded once nobody can be asked, so a refresh does not repeat
			// the lookups; a device that turns up later is asked by itself.
			const markAsked = (
				targets: Target[],
				attempted: Target[] = targets
			) => {
				if (reasoned) return;
				const asked = this.askedRoom(roomId);
				// The window starts when the request has left, not when it
				// began: the device lookups can take seconds.
				if (!onlyNewDevices && targets.length > 0)
					asked.fullRequestAt = Date.now();
				options.sessions?.forEach((session) =>
					asked.sessions.add(session)
				);
				targets.forEach((target) =>
					asked.devices.add(targetKey(target))
				);
				asked.unreached = new Set(
					attempted.flatMap((target) => {
						const key = targetKey(target);
						return asked.devices.has(key) ? [] : [key];
					})
				);
				this.pendingSessions.delete(roomId);
			};

			const otherUsers = room
				.getJoinedMembers()
				.map((member) => member.userId)
				.filter((memberUserId) => memberUserId !== userId);
			if (otherUsers.length === 0) {
				emitDiagnostic('request-no-peer');
				markAsked([]);
				return false;
			}

			// The SDK has just refreshed these lists when new devices are the
			// reason for this request; querying again would only repeat that.
			if (!onlyNewDevices)
				await refreshHistoryDeviceKeysBestEffort(crypto, otherUsers);
			const deviceMap = await crypto.getUserDeviceInfo(otherUsers, true);
			if (!isCurrentRequest()) return false;
			const alreadyAsked = onlyNewDevices
				? this.askedRooms.get(roomId)?.devices || new Set<string>()
				: new Set<string>();
			const candidates = otherUsers
				.flatMap((memberUserId) =>
					Array.from(deviceMap.get(memberUserId)?.values() || []).map(
						(device) => ({
							userId: memberUserId,
							deviceId: device.deviceId
						})
					)
				)
				.filter((target) => !alreadyAsked.has(targetKey(target)));
			// The written reason describes the conversation. A device without the
			// owner's cross-signing signature, such as a password-only sign-in, must
			// not receive it: it cannot read the chat and cannot approve anything.
			// `signedByOwner` is the right test here: `crossSigningVerified` would
			// also need this device to have verified the counsellor's identity,
			// which a freshly signed-in asker has not.
			// A user whose identity changed since we first saw it, and was not
			// verified again, may be someone who reset their cross-signing with a
			// stolen password; nothing about the conversation goes to them.
			const changedUsers = new Set<string>();
			if (reasoned) {
				await Promise.all(
					otherUsers.map(async (memberUserId) => {
						try {
							const identity =
								await crypto.getUserVerificationStatus(
									memberUserId
								);
							if (
								identity.needsUserApproval ||
								(identity.wasCrossSigningVerified() &&
									!identity.isCrossSigningVerified())
							)
								changedUsers.add(memberUserId);
						} catch {
							changedUsers.add(memberUserId);
						}
					})
				);
			}
			const targets = reasoned
				? (
						await Promise.all(
							candidates.map(async (target) => {
								if (changedUsers.has(target.userId))
									return null;
								try {
									const status =
										await crypto.getDeviceVerificationStatus(
											target.userId,
											target.deviceId
										);
									return status?.signedByOwner === true
										? target
										: null;
								} catch {
									return null;
								}
							})
						)
					).filter(
						(target): target is (typeof candidates)[number] =>
							target !== null
					)
				: candidates;
			if (!isCurrentRequest()) return false;
			// The lookups above are asynchronous. The written reason describes the
			// conversation, so re-check who is still in the room right before it
			// leaves: someone removed in the meantime must not receive it.
			const stillJoined = new Set(
				room.getJoinedMembers().map((member) => member.userId)
			);
			const deliverable = reasoned
				? targets.filter((target) => stillJoined.has(target.userId))
				: targets;
			if (deliverable.length === 0) {
				if (!onlyNewDevices) emitDiagnostic('request-no-target-device');
				markAsked([]);
				return false;
			}

			const requestId =
				typeof globalThis.crypto?.randomUUID === 'function'
					? globalThis.crypto.randomUUID()
					: `${deviceId}-${now}`;
			// Every send starts the room's 30-second window, a new device's too:
			// a device drops a second request that arrives sooner (Codex review
			// on #2859).
			const previousRequestAt = this.lastRequestAt.get(roomId);
			this.lastRequestAt.set(roomId, now);
			if (reasoned) this.lastReasonedRequestAt.set(roomId, now);
			const requestContent: KeyRequest = {
				room_id: roomId,
				request_id: requestId,
				requester_user_id: userId,
				requester_device_id: deviceId,
				...(reason ? { reason } : {})
			};
			// One batch per member, one member after another: a call's media
			// key waits for at most one member's Olm session check (FE#1828).
			const byUser = new Map<string, Target[]>();
			deliverable.forEach((target) =>
				byUser.set(target.userId, [
					...(byUser.get(target.userId) || []),
					target
				])
			);
			const delivered: Target[] = [];
			for (const devices of byUser.values()) {
				if (!isCurrentRequest()) return false;
				try {
					delivered.push(
						...(await this.encryptAndQueue(
							client,
							crypto,
							devices,
							requestContent
						))
					);
				} catch {
					// This member's devices did not get it; the others still may.
				}
			}
			if (!isCurrentRequest()) return false;
			if (delivered.length === 0) {
				// Nothing arrived, so the person may retry at once. The room's
				// window goes back to the last request that did arrive.
				if (reasoned && this.lastReasonedRequestAt.get(roomId) === now)
					this.lastReasonedRequestAt.delete(roomId);
				if (this.lastRequestAt.get(roomId) === now) {
					if (previousRequestAt === undefined)
						this.lastRequestAt.delete(roomId);
					else this.lastRequestAt.set(roomId, previousRequestAt);
				}
				emitDiagnostic('request-delivery-failed');
				return false;
			}
			markAsked(delivered, deliverable);
			window.dispatchEvent(
				new CustomEvent(MATRIX_HISTORY_KEYS_REQUESTED_EVENT, {
					detail: {
						roomId,
						targetCount: delivered.length,
						attemptedTargetCount: deliverable.length
					}
				})
			);
			this.pendingRooms.delete(roomId);
			this.pendingReasons.delete(roomId);
			return true;
		} finally {
			if (ownsReservation()) {
				this.outgoingRequestsInFlight.delete(reservationKey);
			}
		}
	}

	private onReceivedToDeviceMessage = (payload: any): void => {
		const message = payload?.message;
		if (!message) return;
		const event = {
			getType: () => message.type,
			getSender: () => message.sender,
			getContent: () => message.content
		} as MatrixEvent;
		if (event.getType() === KEY_REQUEST_EVENT) {
			emitDiagnostic('received', { eventType: KEY_REQUEST_EVENT });
			void this.handleKeyRequest(event).catch(() =>
				emitDiagnostic('request-handler-failed')
			);
		} else if (event.getType() === REQUEST_DECIDED_EVENT) {
			void this.handleRequestDecided(
				event,
				payload?.encryptionInfo
			).catch(() => emitDiagnostic('decision-handler-failed'));
		} else if (event.getType() === KEY_BUNDLE_EVENT) {
			emitDiagnostic('received', { eventType: KEY_BUNDLE_EVENT });
			void this.handleKeyBundle(event).catch(() =>
				emitDiagnostic('bundle-handler-failed')
			);
		}
	};

	private async handleKeyRequest(event: MatrixEvent): Promise<void> {
		const client = this.client;
		const crypto = client?.getCrypto();
		const sender = event.getSender();
		const content = event.getContent() as Partial<KeyRequest>;
		if (
			!client ||
			!crypto ||
			!sender ||
			!isNonEmptyString(content.room_id) ||
			!isNonEmptyString(content.request_id) ||
			!isNonEmptyString(content.requester_user_id) ||
			!isNonEmptyString(content.requester_device_id) ||
			sender !== content.requester_user_id
		) {
			emitDiagnostic('request-invalid');
			return;
		}

		const room = client.getRoom(content.room_id);
		await (room as any)?.loadMembersIfNeeded?.();
		if (
			!room ||
			room.getMember(sender)?.membership !== 'join' ||
			!['join', 'leave'].includes(
				room.getMember(client.getUserId() || '')?.membership || ''
			)
		) {
			emitDiagnostic('request-membership-rejected', {
				roomFound: Boolean(room)
			});
			return;
		}

		if (this.client !== client) return;
		// A request that carries a reason waits for a person, so a device may
		// send one only every 30 seconds, as the requester does; this runs
		// before any lookup.
		if (normalizeReason(content.reason)) {
			const reasonKey = `${content.room_id}:${sender}`;
			const at = Date.now();
			if (
				at - (this.lastReasonRequestAt.get(reasonKey) || 0) <
				REQUEST_THROTTLE_MS
			) {
				emitDiagnostic('request-handler-throttled');
				return;
			}
			if (this.lastReasonRequestAt.size >= 500) {
				for (const [key, time] of this.lastReasonRequestAt)
					if (at - time >= REQUEST_THROTTLE_MS)
						this.lastReasonRequestAt.delete(key);
			}
			this.lastReasonRequestAt.set(reasonKey, at);
		}
		// A request with a reason is already throttled above, per sender. Counting
		// a request without one must not block the reasoned retry that follows it.
		if (!normalizeReason(content.reason)) {
			const handledRequestKey = `${content.room_id}:${content.requester_user_id}:${content.requester_device_id}`;
			const now = Date.now();
			if (
				now - (this.lastHandledRequestAt.get(handledRequestKey) || 0) <
				REQUEST_THROTTLE_MS
			) {
				emitDiagnostic('request-handler-throttled');
				return;
			}
			// Set before the first await, so failing and concurrent requests count too.
			this.lastHandledRequestAt.set(handledRequestKey, now);
		}

		// The requester may have logged in only seconds ago. Refresh its device
		// list before Olm encryption; otherwise Rust Crypto can silently build an
		// empty to-device batch for the not-yet-cached device.
		await refreshHistoryDeviceKeysBestEffort(crypto, [sender]);
		if (
			this.client !== client ||
			room.getMember(sender)?.membership !== 'join'
		)
			return;
		const requesterDevices = await crypto.getUserDeviceInfo(
			[content.requester_user_id],
			true
		);
		if (
			!requesterDevices
				.get(content.requester_user_id)
				?.has(content.requester_device_id)
		) {
			emitDiagnostic('requester-device-missing');
			return;
		}
		if (isInvisibleCryptoEnabledForClient(client)) {
			const verification = await crypto.getDeviceVerificationStatus(
				content.requester_user_id,
				content.requester_device_id
			);
			// #2783: a joined colleague's device its owner has cross-signed is
			// trusted for history, as the SDK already trusts it for every new
			// message (OnlySignedDevicesIsolationMode). Without this a late
			// joiner of a team or supervision room never read the first
			// message: counsellors have no way to write a reason. An owner
			// whose identity changed unverified stays excluded, as below.
			const signedByTrustedOwner =
				verification?.signedByOwner === true &&
				!(await identityChangedUnverified(
					crypto,
					content.requester_user_id
				));
			if (!verification?.isVerified() && !signedByTrustedOwner) {
				// A device that logged in without keys (for example after a
				// password reset) may still get them, but only when the person
				// wrote why and a human on this side approves. Without a reason
				// nothing is kept and nothing is sent, as before.
				const reason = normalizeReason(content.reason);
				if (reason && this.client === client) {
					const pending: PendingHistoryRequest = {
						requestId: content.request_id,
						roomId: content.room_id,
						requesterUserId: content.requester_user_id,
						requesterDeviceId: content.requester_device_id,
						reason,
						receivedAt: Date.now()
					};
					const sameId = this.pendingApprovals.get(pending.requestId);
					if (
						sameId &&
						(sameId.roomId !== pending.roomId ||
							sameId.requesterUserId !==
								pending.requesterUserId ||
							sameId.requesterDeviceId !==
								pending.requesterDeviceId)
					) {
						// Another device must not overwrite this request.
						emitDiagnostic('request-id-collision');
						return;
					}
					const decided = this.decidedElsewhere.get(
						pending.requestId
					);
					if (decided && decided.roomId === pending.roomId) {
						emitDiagnostic('request-decided-elsewhere');
						return;
					}
					// One waiting request per requesting device: a newer one replaces
					// the older, so a single device cannot fill the list.
					for (const [id, other] of this.pendingApprovals) {
						if (
							other.roomId === pending.roomId &&
							other.requesterUserId === pending.requesterUserId &&
							other.requesterDeviceId ===
								pending.requesterDeviceId
						)
							this.pendingApprovals.delete(id);
					}
					this.expirePendingApprovals();
					const inRoom = Array.from(
						this.pendingApprovals.values()
					).filter((other) => other.roomId === pending.roomId).length;
					if (
						this.pendingApprovals.size >= MAX_PENDING_APPROVALS ||
						inRoom >= MAX_PENDING_PER_ROOM
					) {
						emitDiagnostic('approval-queue-full');
						return;
					}
					this.pendingApprovals.set(pending.requestId, pending);
					this.scheduleExpiry();
					window.dispatchEvent(
						new CustomEvent(MATRIX_HISTORY_REQUEST_PENDING_EVENT, {
							detail: {
								roomId: pending.roomId,
								requestId: pending.requestId
							}
						})
					);
				} else {
					emitDiagnostic('requester-device-unverified');
				}
				return;
			}
		}

		await this.sendBundle(
			client,
			content.room_id,
			content.requester_user_id,
			content.requester_device_id,
			content.request_id
		);
	}

	/** Exports the keys of exactly one room and sends them to exactly one device. */
	private async sendBundle(
		client: MatrixClient,
		roomId: string,
		userId: string,
		deviceId: string,
		requestId: string,
		stillAllowed?: () => boolean
	): Promise<boolean> {
		const crypto = client.getCrypto();
		const attachment = this.clientAttachment;
		const isCurrent = () =>
			this.client === client && this.clientAttachment === attachment;
		if (!crypto || !isCurrent()) return false;

		// Share the SDK's full export while it is pending. Each request checks
		// its own permission and room, and the next request can read new keys.
		attachment.keyExport ??= crypto.exportRoomKeys().finally(() => {
			attachment.keyExport = null;
		});
		const exportedKeys = await attachment.keyExport;
		if (!isCurrent()) return false;
		if (stillAllowed && !stillAllowed()) return false;
		const keys = exportedKeys.filter((key) => key.room_id === roomId);
		if (keys.length === 0 || keys.length > MAX_KEY_BUNDLE_COUNT) {
			emitDiagnostic('request-key-count-rejected', {
				keyCount: keys.length
			});
			return false;
		}

		// encryptAndSendToDevice resolves even when the SDK left the device out
		// (it skips a device it does not know), so a lost hand-over would look
		// like a sent one. Encrypt and queue separately and check the batch.
		const batch = await crypto.encryptToDeviceMessages(
			KEY_BUNDLE_EVENT,
			[{ userId, deviceId }],
			{ room_id: roomId, request_id: requestId, keys }
		);
		if (!isCurrent()) return false;
		if (stillAllowed && !stillAllowed()) return false;
		const queuedForDevice = batch.batch.some(
			(message) =>
				message.userId === userId && message.deviceId === deviceId
		);
		if (!queuedForDevice) {
			emitDiagnostic('bundle-not-queued');
			return false;
		}
		// Resolves once the batch is stored in the SDK's to-device queue,
		// which keeps retrying the send; a rejection reaches the caller.
		await client.queueToDevice(batch);
		window.dispatchEvent(
			new CustomEvent(MATRIX_HISTORY_KEYS_SENT_EVENT, {
				detail: { roomId, keyCount: keys.length }
			})
		);
		return true;
	}

	private async handleKeyBundle(event: MatrixEvent): Promise<void> {
		const client = this.client;
		const crypto = client?.getCrypto();
		const sender = event.getSender();
		const content = event.getContent() as Partial<KeyBundle>;
		if (
			!client ||
			!crypto ||
			!sender ||
			!isNonEmptyString(content.room_id) ||
			!isNonEmptyString(content.request_id) ||
			!Array.isArray(content.keys) ||
			content.keys.length === 0 ||
			content.keys.length > MAX_KEY_BUNDLE_COUNT
		) {
			emitDiagnostic('bundle-invalid');
			return;
		}

		const room = client.getRoom(content.room_id);
		await (room as any)?.loadMembersIfNeeded?.();
		if (
			!room ||
			room.getMember(client.getUserId() || '')?.membership !== 'join' ||
			!['join', 'leave'].includes(
				room.getMember(sender)?.membership || ''
			)
		) {
			emitDiagnostic('bundle-membership-rejected');
			return;
		}

		const roomKeys = content.keys.filter(
			(key) => key && key.room_id === content.room_id
		);
		if (roomKeys.length === 0) {
			emitDiagnostic('bundle-room-mismatch');
			return;
		}
		await crypto.importRoomKeys(roomKeys);
		// FE#811: importRoomKeys only fills the key store — it never re-decrypts
		// events that already failed. (The SDK's automatic retry hooks onto keys
		// arriving via sync `m.room_key`, not onto manual imports; and
		// `decryptEventIfNeeded` is a no-op for failed events because their
		// clearEvent is set to the m.bad.encrypted placeholder.) Without this
		// retry the counsellor keeps staring at "Unable to decrypt" although the
		// key is already on their device — so retry first, then announce.
		await this.retryFailedDecryptions(content.room_id);
		window.dispatchEvent(
			new CustomEvent(MATRIX_HISTORY_KEYS_IMPORTED_EVENT, {
				detail: { roomId: content.room_id, imported: roomKeys.length }
			})
		);
	}

	private async retryFailedDecryptions(roomId: string): Promise<void> {
		const client = this.client;
		if (!client) return;
		// The SDK's own retry (onRoomKeysUpdated) only reaches events still on
		// its pending list; walk every loaded timeline so backfilled scrollback
		// retries too, or a key import fills the store while old history stays
		// "Unable to decrypt".
		const { attempted, rejected } = await retryRoomDecryptionFailures(
			client,
			roomId
		);
		if (attempted === 0) return;
		emitDiagnostic('retry-decryption', { roomId, attempted, rejected });
	}
}

export const matrixRoomHistoryKeyTransfer = new MatrixRoomHistoryKeyTransfer();
