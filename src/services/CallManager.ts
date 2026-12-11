/**
 * CallManager - Centralized Call State Management
 *
 * This is a singleton service that manages all Matrix call state.
 * It prevents multiple initializations, race conditions, and ensures
 * clean state transitions.
 */

import i18n from 'i18next';
import { MatrixCall } from 'matrix-js-sdk/lib/webrtc/call';
import {
	EventStatus,
	MatrixError,
	safeGetRetryAfterMs,
	type MatrixClient
} from 'matrix-js-sdk';
import { getMatrixClientService } from './matrixClientRegistry';
import {
	assertMatrixRoomEncrypted,
	isMatrixRoomEncrypted,
	buildMatrixRoomEncryptionInitialState
} from '../utils/matrixRoomEncryption';
import { releaseAllCallWarmupStreams } from '../utils/callMediaStreamCleanup';
import { getMatrixRtcMembershipReaderUserId } from '../resources/scripts/runtimeConfig';
import { callLifecycleTracker } from './callLifecycleTracker';
import { TimelineClientUnavailableError } from './callTimelineMessageService';
import { rememberSettledCall } from './settledCalls';
import { callRoomName } from '../components/call/callRoomName';
import type { SharedCallSeat } from '../api/apiJoinSharedCall';
import type { CallLifecycleMessage } from '../utils/callLifecycleMessage';
import { matrixRtcMembership } from './matrixRtcActiveMembership';
import { CALL_BINDING_STATE_EVENT } from './callRoom';

export type CallState =
	| 'idle'
	| 'ringing'
	| 'connecting'
	| 'connected'
	| 'left'
	| 'ended';

export interface CallData {
	callId: string;
	/**
	 * Matrix room that the call itself uses.
	 *  - For 1:1 Matrix WebRTC calls, this is the chat room.
	 *  - For Element Call group calls, this is the dedicated Element Call room.
	 */
	roomId: string;
	isVideo: boolean;
	isIncoming: boolean;
	isGroup?: boolean; // Flag to determine if this is a group call
	usesElementCall?: boolean; // Use Element Call / MatrixRTC / LiveKit media path
	callerUserId?: string;
	matrixCall?: MatrixCall;
	state: CallState;
	/**
	 * Optional dedicated Element Call room for group calls. It stays separate
	 * so signalling events can remain in the original session room while
	 * Element Call uses its own room.
	 */
	elementCallRoomId?: string;
	/**
	 * Whether THIS client has already written this call's card as finished.
	 *
	 * Set when leaving closes an unattended group call. It is the difference
	 * between the two reasons a retained `left` call may have no tracker: we
	 * finalised it ourselves (so its card is terminal and reopening it under
	 * the same id would publish nothing), or we never tracked it at all
	 * because somebody else started it — an incoming call, whose card belongs
	 * to the caller and whose room others may still be in.
	 *
	 * The first must start fresh; the second must be rejoined. Asking the
	 * tracker "do you know this call" cannot tell them apart, which is how
	 * the first version of this gate broke rejoining an incoming group call.
	 */
	lifecycleFinalised?: boolean;
	/**
	 * Optional: original signalling/session room where `m.call.invite` was sent.
	 * For 1:1 calls this is identical to `roomId`.
	 */
	signalRoomId?: string;
	/**
	 * An outgoing call whose call card and invitation are still being written
	 * (#2882). The call is published as soon as its room exists, so the call
	 * box can show "Verbindet…" at once, and the box starts Element Call only
	 * once this is false: booting it while the invitation is encrypted made
	 * the other side ring up to 12 s later on a slow computer. Incoming calls,
	 * answers, guests and joins never set it.
	 */
	invitationPending?: boolean;
	/** A guest has membership only in the dedicated media room. */
	sharedCallGuest?: string;
}

type CallStateChangeListener = (callData: CallData | null) => void;

const CALL_INVITE_EVENT = 'org.oriso.call.invite';
const CALL_INVITE_LIFETIME_MS = 60_000;
const CALL_INVITE_RETRY_WINDOW_MS = 10_000;
const CALL_INVITE_FALLBACK_DELAYS_MS = [2_000, 4_000];
/**
 * How long the card and the invitation of an outgoing call may take before
 * its start counts as failed (#2882). On dev.oriso.org they took up to 13 s
 * at 4x CPU, and the invitation's own retries end after
 * CALL_INVITE_RETRY_WINDOW_MS, so this leaves room for a slow device without
 * outliving the invitation (CALL_INVITE_LIFETIME_MS).
 *
 * It counts from a client that can write the card, not from the box opening
 * with "Verbindet…": right after a page load the wait for that client alone
 * took 35 s on Dev (10 Dec 2026), and it has its own cap,
 * TIMELINE_CLIENT_WAIT_MS. Counting the wait as well ended such a start
 * before its card was written, so nobody rang. The worst case is therefore
 * the warm-up cap plus this limit: "Verbindet…" for up to about 75 s.
 */
const UNANNOUNCED_START_LIMIT_MS = 30_000;
/**
 * How long a start waits for a client that can write the call card. Together
 * with UNANNOUNCED_START_LIMIT_MS, "Verbindet…" stays up for at most this
 * plus that, about 75 s, when the warm-up only ends at its cap.
 */
const TIMELINE_CLIENT_WAIT_MS = 45_000;
const TIMELINE_CLIENT_POLL_MS = 250;
/** How long a fresh call-room join waits for sync to bring its state. */
const JOIN_HYDRATION_TIMEOUT_MS = 12_000;
const JOIN_HYDRATION_POLL_MS = 250;

// #2166: retries of a failed observation registration, well inside the ~45 s
// after which a call card the server does not know settles as ended.
const REGISTRATION_RETRY_DELAYS_MS: readonly number[] = [5000, 15000];

class CallManager {
	private static instance: CallManager;
	private currentCall: CallData | null = null;
	/** A second call ringing while `currentCall` runs (FE#1904). */
	private waitingCall: CallData | null = null;
	private pendingJoin: object | null = null;
	private pendingStart: {
		callId: string;
		roomId: string;
		isVideo: boolean;
		forceIsGroup?: boolean;
		/**
		 * The account that asked for this call.
		 *
		 * Startup spans awaits, and `teardownLocalSession` nulls the Matrix
		 * registry WITHOUT clearing `pendingStart`, so identity alone said
		 * "still ours" after a sign-out. If another account was installed
		 * before the await returned, the invitation and the lifecycle card
		 * were published by that account for a room the previous one created
		 * — on a shared browser where both counsellors belong to the session
		 * room, the second could publish the first one's pending call.
		 */
		startedBy?: string;
		/** Whether this start got the call going; a repeated press shares it. */
		done?: Promise<boolean>;
		/**
		 * The start was given up while its card and invitation were still
		 * being written (#2882): the person closed the call box, or it took
		 * longer than UNANNOUNCED_START_LIMIT_MS. An invitation that lands
		 * afterwards is ended, and the start is not reported (again).
		 */
		abandoned?: boolean;
	} | null = null;
	private listeners: Set<CallStateChangeListener> = new Set();

	private constructor() {
		// Sign-out must not leave a renewal running for the next account's session.
		void import('../utils/eventHandler').then(
			({ addEventListener, EVENT_SESSION_TEARDOWN }) =>
				addEventListener(EVENT_SESSION_TEARDOWN, async (args) => {
					this.sessionGeneration += 1;
					this.stopObservation(false);
					return args;
				})
		);
		// console.log("═══════════════════════════════════════════════");
		// console.log("📞 CallManager initialized (singleton)");
		// console.log("═══════════════════════════════════════════════");
	}

	public static getInstance(): CallManager {
		if (!CallManager.instance) {
			CallManager.instance = new CallManager();
		}
		return CallManager.instance;
	}

	/**
	 * Subscribe to call state changes
	 */
	public subscribe(listener: CallStateChangeListener): () => void {
		this.listeners.add(listener);
		// console.log(`📡 CallManager: Added listener (total: ${this.listeners.size})`);

		// Return unsubscribe function
		return () => {
			this.listeners.delete(listener);
			// console.log(`📡 CallManager: Removed listener (total: ${this.listeners.size})`);
		};
	}

	/**
	 * Notify all listeners of state change
	 */
	private notifyListeners(): void {
		// console.log(`🔔 CallManager: Notifying ${this.listeners.size} listener(s)`);
		// console.log(`   Current call state:`, this.currentCall);

		this.listeners.forEach((listener) => {
			try {
				listener(this.currentCall);
			} catch (error) {
				// console.error('❌ Error in call state listener:', error);
			}
		});
	}

	/** Use a seat issued by the call-share join endpoint, never a timeline target. */
	public async joinSharedCall(
		seat: SharedCallSeat,
		signal?: AbortSignal
	): Promise<'joined' | 'busy' | 'unavailable'> {
		const { callId, callRoomId, sourceRoomId, guestMatrixUserId, medium } =
			seat;
		const getOwnClient = () => {
			const client = getMatrixClientService()?.getClient?.();
			return client?.getUserId() === guestMatrixUserId ? client : null;
		};
		const initialClient = getOwnClient();
		if (signal?.aborted || !initialClient || callRoomId === sourceRoomId)
			return 'unavailable';
		if (this.hasActiveCall() || this.pendingStart || this.pendingJoin)
			return 'busy';

		const join = {};
		this.pendingJoin = join;
		let joinedHere = false;
		let installed = false;
		try {
			if (
				initialClient.getRoom(callRoomId)?.getMyMembership() !== 'join'
			) {
				await initialClient.joinRoom(callRoomId);
				joinedHere = true;
			}
			// joinRoom can return before sync has hydrated the encryption and RTC state.
			const deadline = Date.now() + 12_000;
			while (this.pendingJoin === join && !signal?.aborted) {
				const client = getOwnClient();
				if (!client) break;
				const room = client.getRoom(callRoomId);
				if (
					room?.getMyMembership() === 'join' &&
					isMatrixRoomEncrypted(client, callRoomId) &&
					// Unknown (null) is not yet live: keep polling.
					matrixRtcMembership.callRoomLiveness(client, room) === true
				) {
					this.currentCall = {
						callId,
						roomId: callRoomId,
						elementCallRoomId: callRoomId,
						sharedCallGuest: guestMatrixUserId,
						isVideo: medium === 'VIDEO',
						isIncoming: false,
						isGroup: true,
						usesElementCall: true,
						state: 'connecting'
					};
					installed = true;
					this.settle(this.currentCall);
					this.notifyListeners();
					return 'joined';
				}
				if (Date.now() >= deadline) break;
				await new Promise((resolve) => setTimeout(resolve, 250));
			}
			return 'unavailable';
		} catch {
			return 'unavailable';
		} finally {
			if (this.pendingJoin === join) this.pendingJoin = null;
			if (joinedHere && !installed)
				void this.leaveCallRoomAfterRefusedJoin(
					getOwnClient() ?? initialClient,
					callRoomId
				);
		}
	}

	/** Reopen the room named by a durable call, without producing another invite. */
	public async joinExistingCall(
		call: CallLifecycleMessage,
		isGroup: boolean
	): Promise<'joined' | 'busy' | 'ended' | 'unavailable'> {
		if (call.state !== 'running') return 'ended';
		if (this.hasActiveCall()) {
			const current = this.currentCall;
			const sameCall =
				current?.callId === call.callId &&
				current.signalRoomId === call.roomRef &&
				current.roomId === call.callRoomId;
			if (!sameCall) return 'busy';
			/*
			 * "Beitreten" while this very call still rings here (dev.oriso.org,
			 * 17 Nov 2026): reporting 'joined' without answering left the
			 * advice seeker outside the call, with the ringing card on screen
			 * and the button doing nothing. Joining a ringing call is
			 * answering it.
			 */
			if (current.isIncoming && current.state === 'ringing')
				this.answerCall();
			return 'joined';
		}
		if (this.pendingStart || this.pendingJoin) return 'busy';
		let client = getMatrixClientService()?.getClient?.();
		if (
			!client ||
			client.getRoom(call.roomRef)?.getMyMembership() !== 'join'
		)
			return 'unavailable';
		const ownUserId = client.getUserId?.() ?? undefined;
		/*
		 * The client this ACCOUNT is signed in with right now, or null.
		 *
		 * A token refresh builds a new client for the same account, and the
		 * joins below straddle two awaits. Comparing objects failed the Join
		 * action for an ordinary refresh — the call was still valid, the
		 * person was still themselves, and the button said no. Same shape as
		 * the lifecycle tracker's guard, including its fallback: a client
		 * that cannot say who it is leaves object identity as the only
		 * signal there is.
		 */
		const liveClient = (): MatrixClient | null => {
			const now = getMatrixClientService()?.getClient?.();
			if (!now) return null;
			if (ownUserId === undefined) return now === client ? now : null;
			return (now.getUserId?.() ?? undefined) === ownUserId ? now : null;
		};
		const join = {};
		this.pendingJoin = join;
		/*
		 * Whether THIS attempt put us in the call room, and whether it got
		 * all the way to a call. Every refusal after the join has to give the
		 * membership back: the checks below include losing access to the
		 * SOURCE room, and a person who is no longer in the counselling
		 * session must not be left holding a seat in its call room, where the
		 * encrypted timeline and the RTC state keep arriving.
		 */
		let joinedHere = false;
		let joined = false;
		try {
			const { apiCallState } = await import('../api/apiCallState');
			const confirmed = await apiCallState(call);
			const afterLookup = liveClient();
			if (!afterLookup) return 'unavailable';
			client = afterLookup;
			if (
				this.pendingJoin !== join ||
				client.getRoom(call.roomRef)?.getMyMembership() !== 'join' ||
				!confirmed ||
				confirmed.callId !== call.callId ||
				confirmed.roomRef !== call.roomRef ||
				confirmed.callRoomId !== call.callRoomId ||
				confirmed.callType !== call.callType
			)
				return 'unavailable';
			if (confirmed.state !== 'running') return 'ended';
			let room = client.getRoom(call.callRoomId);
			if (room?.getMyMembership() !== 'join') {
				room = await client.joinRoom(call.callRoomId);
				joinedHere = true;
			}
			const afterJoin = liveClient();
			if (!afterJoin) return 'unavailable';
			/*
			 * The client that joined and the client that will be used have
			 * to be the same one.
			 *
			 * A refresh landing inside `joinRoom` leaves the membership on
			 * the server — that part is the account's, not the object's — but
			 * the replacement has its own room cache, and it has not synced
			 * the room this join just entered. Adopting it without
			 * re-resolving had the encryption assertion below ask the new
			 * cache about a room it has never heard of, which reads exactly
			 * like an unencrypted room and refused a join that had in fact
			 * succeeded; and it then handed the RTC lookup the OLD client's
			 * `room` object, which is the half of this that an earlier round
			 * caught.
			 *
			 * So the room is resolved again on the adopted client, and joined
			 * again if its cache does not have it. The server treats a join
			 * of a room one is already in as a no-op and returns it, so this
			 * costs a round trip and nothing else.
			 *
			 * `joinedHere` is deliberately not set here: it records whether
			 * THIS attempt took a seat the person did not already have, and
			 * re-confirming an existing membership takes nothing.
			 */
			if (afterJoin !== client) {
				client = afterJoin;
				room = client.getRoom(call.callRoomId);
				if (room?.getMyMembership() !== 'join') {
					room = await client.joinRoom(call.callRoomId);
					/*
					 * And the second join has to be asked the same question.
					 *
					 * This await is one more window, and the checks that
					 * follow cannot see through it: `pendingJoin` is cleared
					 * by starting or receiving a call, not by signing in as
					 * somebody else, and the source-room membership below is
					 * asked of the client captured HERE — account A's — which
					 * still answers `join` long after the browser has moved
					 * on to account B. The call would then be installed from
					 * A's cached membership and RTC state and opened by the
					 * widget on B's live client: B carried into A's call,
					 * wherever both accounts can reach the source room.
					 *
					 * One adoption is enough, and a second swap inside one
					 * attempt is not worth chasing: the person can press Join
					 * again, and the seat this attempt may have taken is
					 * given back by the cleanup like any other refusal.
					 */
					if (liveClient() !== client) return 'unavailable';
				}
			}
			if (this.pendingJoin !== join) return 'unavailable';
			/*
			 * A room this attempt has just entered is not synced yet:
			 * `joinRoom` returns before the encryption state and the RTC
			 * memberships arrive, so checking at once refused a first-time
			 * joiner and gave the seat back — and every new press repeated
			 * the race. Wait for the sync, as the call-link guest path does.
			 */
			if (joinedHere) {
				const joinedClient = client;
				const deadline = Date.now() + JOIN_HYDRATION_TIMEOUT_MS;
				const hydrated = () => {
					const synced = joinedClient.getRoom(call.callRoomId);
					return Boolean(
						synced?.getMyMembership() === 'join' &&
							isMatrixRoomEncrypted(
								joinedClient,
								call.callRoomId
							) &&
							// Unknown (null) is not hydrated yet: keep polling.
							matrixRtcMembership.callRoomLiveness(
								joinedClient,
								synced
							) === true
					);
				};
				while (!hydrated() && Date.now() < deadline) {
					await new Promise((resolve) =>
						setTimeout(resolve, JOIN_HYDRATION_POLL_MS)
					);
					if (
						this.pendingJoin !== join ||
						liveClient() !== joinedClient
					)
						return 'unavailable';
				}
				room = joinedClient.getRoom(call.callRoomId) ?? room;
			}
			// Membership may have changed while the server processed the room join.
			if (client.getRoom(call.roomRef)?.getMyMembership() !== 'join')
				return 'unavailable';
			assertMatrixRoomEncrypted(client, call.callRoomId);
			// A historical room message is not evidence that media is still active.
			// Joining refuses unless the call is positively live: unknown (null)
			// refuses, like an empty call.
			if (
				!room ||
				matrixRtcMembership.callRoomLiveness(client, room) !== true
			)
				return 'unavailable';
			this.currentCall = {
				callId: call.callId,
				roomId: call.callRoomId,
				elementCallRoomId: call.callRoomId,
				signalRoomId: call.roomRef,
				isVideo: call.callType === 'video',
				isIncoming: false,
				isGroup,
				usesElementCall: true,
				state: 'connecting'
			};
			this.settle(this.currentCall);
			this.notifyListeners();
			joined = true;
			return 'joined';
		} catch {
			return 'unavailable';
		} finally {
			if (this.pendingJoin === join) this.pendingJoin = null;
			// Best effort, and deliberately not awaited: the answer this
			// method gives must not wait on tidying up after a refusal.
			if (joinedHere && !joined)
				void this.leaveCallRoomAfterRefusedJoin(
					client,
					call.callRoomId
				);
		}
	}

	/**
	 * Give back a call-room membership this attempt took and then refused.
	 *
	 * Not `discardElementCallRoom`: that one is for a room this client
	 * created and never told anybody about. This is somebody else's room,
	 * which other people are in — so it leaves, and forgets so the room does
	 * not sit in this account's list, and touches nothing else.
	 */
	private async leaveCallRoomAfterRefusedJoin(
		client: MatrixClient | undefined,
		roomId: string
	): Promise<void> {
		if (!client || !roomId) return;
		try {
			await client.leave(roomId);
		} catch {
			// The server may be gone, or the membership may already be lost.
		}
		try {
			await client.forget(roomId);
		} catch {
			// Forgetting is tidiness, not correctness.
		}
	}

	/**
	 * Dev, 4 Dec 2026: right after the page loads or the token refreshes, the
	 * Matrix client cannot write the call card yet — its crypto and the
	 * room's encryption state come with the first sync, 20 s and more for an
	 * account in ~270 rooms. The start was then dropped, its new room left
	 * and forgotten, and only a later press of "Start video call" worked.
	 *
	 * Waits until the tracker's own check passes, polling it the way
	 * `waitForJoinedRoom` does; neither half has an event of its own.
	 * `false` once the start is cancelled; today's error after the cap.
	 */
	private async clientCanWriteCard(
		roomRef: string,
		start: NonNullable<CallManager['pendingStart']>
	): Promise<boolean> {
		const deadline = Date.now() + TIMELINE_CLIENT_WAIT_MS;
		while (callLifecycleTracker.isWarmingUp(roomRef)) {
			if (Date.now() >= deadline)
				throw new TimelineClientUnavailableError();
			await new Promise((resolve) =>
				setTimeout(resolve, TIMELINE_CLIENT_POLL_MS)
			);
			if (!this.stillOwnsStart(start)) return false;
		}
		return true;
	}

	/**
	 * Start an outgoing call
	 * @param roomId - Matrix room ID
	 * @param isVideo - Whether to enable video
	 * @param forceIsGroup - Force this to be treated as a group call (for group chats)
	 * @param options.roomName - What the call room is called, which is the
	 *   call's title (#2170): the direct link it came through. "Anruf" without it.
	 * @param options.notify - Tells the person why the call did not start, also
	 *   when it was cancelled on the way. Without it a failure is an `alert`
	 *   and a cancelled start stays silent.
	 * @returns `true` once the call is started (its invitation is out), `false`
	 *   when the start fails, is cancelled or is replaced by a newer one.
	 */
	public startCall(
		roomId: string,
		isVideo: boolean,
		forceIsGroup?: boolean,
		options?: { roomName?: string; notify?: (message: string) => void }
	): Promise<boolean> {
		// The room name is not part of this comparison: every caller derives it
		// from the same session, so a repeat start for one room carries the same
		// name. Add it here if a caller can ever pass two names for one room.
		if (
			this.pendingStart?.roomId === roomId &&
			this.pendingStart.isVideo === isVideo &&
			this.pendingStart.forceIsGroup === forceIsGroup &&
			// A pending start belonging to a DIFFERENT account must not
			// swallow this one's click; it can no longer publish anything.
			this.pendingStart.startedBy === this.currentAccount()
		) {
			return this.pendingStart.done ?? Promise.resolve(false);
		}
		// console.log("═══════════════════════════════════════════════");
		// console.log("🚀 CallManager.startCall()");
		this.pendingJoin = null;
		// console.log("═══════════════════════════════════════════════");
		// console.log("   Room ID:", roomId);
		// console.log("   Is Video:", isVideo);
		// console.log("   Force Group:", forceIsGroup);

		if (
			this.currentCall?.usesElementCall &&
			this.currentCall.isGroup &&
			this.currentCall.state === 'left' &&
			forceIsGroup === true &&
			(this.currentCall.signalRoomId || this.currentCall.roomId) ===
				roomId &&
			/*
			 * ...and we have not already closed its card.
			 *
			 * Reuse exists for the call OTHERS are still in: creating another
			 * dedicated room would strand them. It must not apply to a call
			 * nobody ever joined, because `leaveCall` has already written that
			 * one as `missed` — reusing the id then reopened a call with a
			 * TERMINAL card, no tracker and no fresh invitation, and once the
			 * original invite expired nothing could bring anybody in. A
			 * counsellor retrying an unanswered call got a surface that could
			 * never ring.
			 *
			 * This is the other half of moving `finishIfUnattended` onto the
			 * leave path: before that the card stayed `running`, so reuse
			 * happened to work. The reuse branch predates this epic; the
			 * interaction is new, and therefore ours.
			 *
			 * The first version asked the tracker whether it still knew the
			 * call, and that was wrong: an INCOMING group call was never
			 * tracked here at all — its card belongs to the caller — so the
			 * gate refused the very rejoin the branch exists for. The full
			 * suite caught it.
			 *
			 * Two gates, because neither answers for the other. The flag
			 * records whether WE closed this card, which is the only thing
			 * that can be known about a call nobody ever joined. Live
			 * MatrixRTC membership answers the question the branch is really
			 * asking — is anybody still in there — and catches the case the
			 * flag cannot see: somebody joined, so `finishIfUnattended`
			 * declined to finish and left no flag, and then THEY left and the
			 * tracker ended the card. Reuse would reopen a terminal call into
			 * an empty room, with no invitation and nothing to ring.
			 */
			!this.currentCall.lifecycleFinalised &&
			this.retainedCallMayStillBeLive(this.currentCall)
		) {
			// Reopen the existing MatrixRTC room. Creating another dedicated room
			// here would strand the participants who stayed in the active call.
			this.currentCall = {
				...this.currentCall,
				isVideo,
				isIncoming: false,
				state: 'connecting'
			};
			this.notifyListeners();
			return Promise.resolve(true);
		}

		if (this.currentCall) {
			// console.warn("⚠️  Already have an active call, cleaning up first...");
			// A start whose invitation is not out yet sends no hangup here: its
			// own path ends the invitation once it lands (#2882).
			this.endCall(!this.isUnannouncedStart());
		}

		// Detect if this is a group call.
		// `forceIsGroup === false` must force 1:1 (anonymous chats can have extra
		// room members but are still 1:1 sessions). Only `undefined` auto-detects.
		let isGroup = false;

		if (forceIsGroup === true) {
			isGroup = true;
		} else if (forceIsGroup === false) {
			isGroup = false;
		} else {
			// Auto-detect based on room member count
			try {
				const matrixClientService = getMatrixClientService();
				const client = matrixClientService?.getClient?.();
				// console.log(`   Matrix client available: ${!!client}`);

				if (client) {
					const room = client.getRoom(roomId);
					// console.log(`   Room found: ${!!room}`);

					if (room) {
						const allMembers = room.getJoinedMembers();
						const memberCount = allMembers.length;

						// Filter supervisors from member count (supervisors have power level 10)
						// Get supervisors from API to filter them out
						let activeMemberCount = memberCount;
						try {
							// Get session ID from room name or other source if available
							// For now, we'll filter by power level
							const activeMembers = allMembers.filter(
								(m: any) => {
									const powerLevel =
										room.getMember(m.userId)?.powerLevel ||
										0;
									return powerLevel !== 10; // Exclude supervisors (power level 10)
								}
							);
							activeMemberCount = activeMembers.length;
						} catch (err) {
							// console.warn('Could not filter supervisors from member count:', err);
						}

						// 1-on-1 = 2 members (consultant + asker), group = more than 2
						isGroup = activeMemberCount > 2;

						// console.log(`   ✅ Room member count: ${memberCount} (active: ${activeMemberCount})`);
						// console.log(`   ✅ Joined members:`, allMembers.map(m => m.userId));
						// console.log(`   ✅ Is group call (auto-detected): ${isGroup}`);
					} else {
						// console.warn(`   ⚠️  Room not found in Matrix client! RoomId: ${roomId}`);
					}
				} else {
					// console.warn(`   ⚠️  Matrix client not available!`);
				}
			} catch (err) {
				// console.error('❌ Error detecting group call:', err);
			}
		}

		const callId = `call_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
		const generation = this.sessionGeneration;
		const start: NonNullable<CallManager['pendingStart']> = {
			callId,
			roomId,
			isVideo,
			forceIsGroup,
			startedBy: this.currentAccount()
		};
		this.pendingStart = start;
		// Set when the user was already told why the start failed.
		let told = false;
		let unannouncedLimit: ReturnType<typeof setTimeout> | undefined;

		// Run the heavy work asynchronously so callers don't have to `await`
		// but we can still create a dedicated Element Call room before
		// notifying listeners.
		/*
		 * Hoisted out of the block below so the failure path can reach it.
		 *
		 * Everything between creating the room and the invitation landing can
		 * throw — the lifecycle root write, the invitation itself — and the
		 * catch then finished the card and cleared the surface while leaving
		 * the room behind: joined, carrying the plaintext call/source binding
		 * and the membership-reader invitation, one more for every retry.
		 */
		let created: { roomId: string; createdBy: MatrixClient } | undefined;

		const done = (async (): Promise<boolean> => {
			let elementCallRoomId: string | undefined = undefined;

			// Wait BEFORE the room exists: nothing to throw away meanwhile.
			if (!(await this.clientCanWriteCard(roomId, start))) return false;

			// For group calls, create a fresh dedicated Element Call room rather
			// than re-using the session room. This matches the "direct" usage of
			// a standalone Element Call deployment, where each call lives in its
			// own Matrix room with appropriate power levels.
			created = await this.createElementCallRoom(
				roomId,
				callId,
				options?.roomName
			);
			elementCallRoomId = created.roomId;
			// Room creation may finish after cancellation or a different call.
			// Only the request that still owns startup can publish its invite.
			if (!this.stillOwnsStart(start)) {
				/*
				 * ...and it takes its room with it.
				 *
				 * The room exists by now, with the membership-reader account
				 * invited and the call/source binding written into it.
				 * Returning without cleaning up left one behind for every
				 * superseded start — a persistent room naming a counselling
				 * session, never joined by anybody, never found again. A
				 * second start in another room, or a cancellation during
				 * creation, is enough to make one.
				 *
				 * Best effort: leave so the room is not ours any more, then
				 * forget it so it leaves this account's room list. Neither can
				 * be waited on by anything, and a failure here must not break
				 * the newer call that superseded this one, so both are
				 * swallowed.
				 */
				void this.discardElementCallRoom(
					created.roomId,
					created.createdBy
				);
				return false;
			}

			this.currentCall = {
				callId,
				// For group calls this will be the dedicated Element Call room;
				// for 1:1 calls it's the session/chat room.
				roomId: elementCallRoomId || roomId,
				isVideo,
				isIncoming: false,
				isGroup,
				usesElementCall: true,
				state: 'connecting',
				elementCallRoomId: elementCallRoomId || roomId,
				signalRoomId: isGroup ? roomId : roomId,
				invitationPending: true
			};

			// console.log("✅ Outgoing call created:", this.currentCall);
			// console.log("═══════════════════════════════════════════════");

			// Make sure the Element Call room allows membership events from
			// regular users (matches Element Call's own room creation).
			this.ensureGroupCallPermissions(this.currentCall.roomId).catch(
				(err) => {
					// console.error("❌ Failed to ensure group call room permissions:", err);
				}
			);

			// The call box opens now with "Verbindet…" (#2882); it starts
			// Element Call once `invitationPending` clears below.
			this.notifyListeners();
			// Send Matrix call invite event to the original session room so
			// the other participant sees the incoming call notification.
			const outgoingCall = this.currentCall;
			// Again: a token refresh during `createRoom` brings a new client.
			if (await this.clientCanWriteCard(roomId, start)) {
				// A card or an invitation that never settles must not keep the
				// box on "Verbindet…" for good. Armed only now: the wait for a
				// client that can write the card has its own cap (#2882).
				unannouncedLimit = setTimeout(() => {
					if (
						this.pendingStart !== start ||
						!this.isUnannouncedStart()
					)
						return;
					const sameAccount =
						this.currentAccount() === start.startedBy;
					start.abandoned = true;
					this.endCall(false);
					if (sameAccount) {
						(options?.notify ?? alert)(
							i18n.t('calls.error.startFailed', {
								message: i18n.t('calls.error.unknown')
							})
						);
						told = true;
					}
				}, UNANNOUNCED_START_LIMIT_MS);
				await callLifecycleTracker.begin(outgoingCall);
			}
			if (!this.stillOwnsStart(start)) {
				callLifecycleTracker.finish(outgoingCall.callId);
				/*
				 * ...and this room goes too.
				 *
				 * The lifecycle root write is another await, and a
				 * cancellation or a second start can land inside it. Nothing
				 * has been published that anybody could act on — the
				 * invitation is still two lines below — so the room is as
				 * strandable as the one the check before this discards, and
				 * leaving it behind leaves the same thing behind: a joined
				 * room naming a counselling session, with the call/source
				 * binding and the membership reader in it.
				 */
				if (created)
					void this.discardElementCallRoom(
						created.roomId,
						created.createdBy
					);
				// The box is still ours when the account changed while it
				// waited (#2882): close it. A newer start or × already did.
				if (this.currentCall?.callId === start.callId)
					this.endCall(false);
				return false;
			}
			const invitingClient = await this.sendGroupCallInvite(
				start,
				outgoingCall
			);
			/*
			 * Every call, not only groups (#2237). A 1:1 session's invite is
			 * encrypted as well, so without this registration the server
			 * never learns the call exists and answers the call card's
			 * "Beitreten" with a 404 — for everybody, the caller included.
			 */
			if (
				this.stillOwnsStart(start) &&
				generation === this.sessionGeneration &&
				this.currentCall?.callId === callId &&
				this.currentCall.state !== 'left'
			) {
				this.startObservation(
					roomId,
					callId,
					isVideo,
					outgoingCall.roomId
				);
			}
			if (!this.stillOwnsStart(start)) {
				if (outgoingCall.isGroup) {
					/*
					 * The room's call, not ours to end.
					 *
					 * The invitation reached the server, so somebody may have
					 * answered it in the time the acknowledgement took — and
					 * the hangup is already skipped for a group so the people
					 * who joined can carry on. Finishing the card
					 * unconditionally undid that from the other side: it
					 * wrote a terminal card and dropped the tracker while the
					 * MatrixRTC call was still live, so the Join button went
					 * away from a call that was running.
					 *
					 * `finishIfUnattended` asks the only question that
					 * separates the two: did anybody ever join. A card nobody
					 * answered is still closed, which is what this check was
					 * added for.
					 */
					const finalised = callLifecycleTracker.finishIfUnattended(
						outgoingCall.callId
					);
					// Nobody joined: the invited members would ring until the
					// invitation's lifetime ran out (#2882). A call nobody is
					// in is ours to end. An abandoned start's card was already
					// ended by `endCall`, so ask whether anybody is in it.
					if (
						finalised ||
						(start.abandoned &&
							!callLifecycleTracker.isAttendedAndRunning(
								outgoingCall.callId
							))
					) {
						this.sendElementCallHangup(
							outgoingCall,
							'user_hangup',
							this.currentAccount() === start.startedBy
								? undefined
								: invitingClient
						);
					}
					// An attended call carries on without us. Keep it observable
					// only when it is provably still running, the same account
					// is signed in, no sign-out happened, and no newer call
					// already owns the observation.
					if (
						!finalised &&
						callLifecycleTracker.isAttendedAndRunning(callId) &&
						this.currentAccount() === start.startedBy &&
						generation === this.sessionGeneration &&
						this.observation === null
					) {
						this.startObservation(
							roomId,
							callId,
							isVideo,
							outgoingCall.roomId
						);
					}
				} else {
					// The invite can reach the server after local cancellation.
					// End that same invite without borrowing a replacement account.
					this.sendElementCallHangup(
						outgoingCall,
						'user_hangup',
						this.currentAccount() === start.startedBy
							? undefined
							: invitingClient
					);
					callLifecycleTracker.finish(outgoingCall.callId);
				}
				if (this.pendingStart === start) this.endCall(false);
				return false;
			}

			// The invitation is out, so the call box may start Element Call.
			// A new object: a listener that kept the old one sees the change.
			if (this.currentCall?.callId === callId) {
				this.currentCall = {
					...this.currentCall,
					invitationPending: false
				};
			}
			this.notifyListeners();
			return true;
		})()
			.catch((err: any): boolean => {
				callLifecycleTracker.finish(start.callId);
				/*
				 * Two different questions here, and `stillOwnsStart` answers
				 * only one of them.
				 *
				 * A NEWER start owns the surface, so leave it alone — that is
				 * what this guard has always been for.
				 *
				 * A changed ACCOUNT is not that. The surface still belongs to
				 * this request, and it is now the previous account's dead call
				 * sitting on screen; it has to be cleared. Using
				 * `stillOwnsStart` here returned before the teardown and left
				 * it there, which a pre-existing test caught by name — "does
				 * not send an old invitation through a replacement account".
				 * `stillOwnsStart` is for "may I still publish", not for
				 * "should I clean up after myself".
				 *
				 * What the new account does not get is an alert about the old
				 * one's failure.
				 */
				/*
				 * The room goes with the failure, whoever owns the surface
				 * now. Nothing was published that anybody could act on: a
				 * failed invite write means nobody was told about this room,
				 * and if the write did land despite rejecting, the caller is
				 * not in the call either — the invitation is already broken,
				 * and a persistent orphan is the worse of the two.
				 */
				if (created) {
					void this.discardElementCallRoom(
						created.roomId,
						created.createdBy
					);
				}
				if (this.pendingStart !== start) return false;
				const sameAccount = this.currentAccount() === start.startedBy;
				if (sameAccount) {
					// console.error("❌ Error while starting call:", err);
					// A client that never got ready has no words of its own for
					// the person; its message is English for the log.
					(options?.notify ?? alert)(
						i18n.t('calls.error.startFailed', {
							message:
								err instanceof TimelineClientUnavailableError
									? i18n.t('calls.error.unknown')
									: (err as Error).message
						})
					);
					told = true;
				}
				this.endCall(false);
				return false;
			})
			.finally(() => {
				clearTimeout(unannouncedLimit);
				if (this.pendingStart === start) this.pendingStart = null;
			})
			.then((started) => {
				/*
				 * A start cancelled on the way used to vanish without a word:
				 * its room was discarded and the button seemed to do nothing
				 * (dev.oriso.org, 4 Dec 2026). Say so, unless something newer
				 * (another start, a call) took over, the account changed, or
				 * the failure was already reported above.
				 */
				if (
					options?.notify &&
					!started &&
					!told &&
					!start.abandoned &&
					!this.pendingStart &&
					!this.currentCall &&
					this.currentAccount() === start.startedBy
				) {
					options.notify(
						i18n.t('calls.error.startFailed', {
							message: i18n.t('calls.error.unknown')
						})
					);
				}
				return started;
			});
		start.done = done;
		return done;
	}

	/**
	 * Whether a call we left might still have somebody in it.
	 *
	 * "Might": a client that cannot answer — no room, or no session members
	 * and room state it cannot read — gets a yes. Refusing reuse on a shrug
	 * would strand the participants who stayed, which is the failure this
	 * branch exists to prevent; the room is only given up when
	 * `callRoomLiveness` answers `false`: the session lists nobody and the
	 * readable `call.member` state shows nobody either.
	 */
	private retainedCallMayStillBeLive(call: CallData): boolean {
		const client = getMatrixClientService()?.getClient?.();
		const room = client?.getRoom?.(call.roomId);
		if (!room) return true;
		// Only a positive "empty" gives the room up: unknown (null) is maybe live.
		return matrixRtcMembership.callRoomLiveness(client, room) !== false;
	}

	/** Whoever is signed in right now, or `undefined` after a sign-out. */
	private currentAccount(): string | undefined {
		return (
			getMatrixClientService()?.getClient?.()?.getUserId?.() ?? undefined
		);
	}

	/**
	 * This account has dealt with the call: answered, joined, declined or
	 * left it. Its invitation must not ring here again after the Matrix
	 * client is replaced or the page reloads, although others may still be
	 * in the call (dev.oriso.org, 4 Dec 2026). See `settledCalls`.
	 */
	private settle(call: CallData | null): void {
		if (call) rememberSettledCall(this.currentAccount(), call.callId);
	}

	/**
	 * Whether this startup request may still publish.
	 *
	 * Two conditions, and the second is the one identity alone missed: the
	 * request must still be the current one AND the account must still be the
	 * one that asked for it. A replacement client for the SAME account is a
	 * token refresh and keeps going, which matches how `callLifecycleTracker`
	 * follows the account rather than the client object.
	 */
	/**
	 * Whether the current call is the pending start's own, published while
	 * its card and invitation are still being written (#2882): nobody has
	 * been invited to it yet, or the invitation is on its way.
	 */
	private isUnannouncedStart(): boolean {
		return Boolean(
			this.pendingStart &&
				this.currentCall?.invitationPending &&
				this.currentCall.callId === this.pendingStart.callId
		);
	}

	private stillOwnsStart(
		start: NonNullable<CallManager['pendingStart']>
	): boolean {
		return (
			this.pendingStart === start &&
			this.currentAccount() === start.startedBy
		);
	}

	/**
	 * Drop a dedicated call room this client created and then did not use.
	 *
	 * Only for a room that was never published in an invitation: leaving a
	 * room somebody may have been invited into would tear down their call.
	 *
	 * The CREATING client is passed in rather than resolved from the
	 * registry. One of the two callers runs precisely because the account
	 * changed while `createRoom` was in flight, and by then the registry
	 * holds the replacement account — which is not joined to this room, so
	 * its `leave` and `forget` do nothing and the orphan stays on the
	 * account that made it.
	 */
	private async discardElementCallRoom(
		roomId: string,
		client: MatrixClient | undefined
	): Promise<void> {
		if (!roomId || !client) return;
		try {
			await client.leave(roomId);
		} catch {
			// The room may never have been joined, or the server may be gone.
		}
		try {
			await client.forget(roomId);
		} catch {
			// Forgetting is tidiness, not correctness.
		}
	}

	/**
	 * Create a dedicated Matrix room for an Element Call group call. This
	 * mirrors Element Call's own `createRoom` behaviour closely enough for our
	 * use-case (notably the power levels for `org.matrix.msc3401.call.member`).
	 */
	private async createElementCallRoom(
		sourceRoomId: string,
		callId: string,
		roomName?: string
	): Promise<{ roomId: string; createdBy: MatrixClient }> {
		const matrixClientService = getMatrixClientService();
		const client = matrixClientService?.getClient?.();

		if (!client) {
			throw new Error(
				'Matrix client not available to create Element Call room'
			);
		}

		const membershipReaderUserId = getMatrixRtcMembershipReaderUserId();
		if (
			!membershipReaderUserId ||
			!membershipReaderUserId.startsWith('@') ||
			!membershipReaderUserId.includes(':')
		) {
			throw new Error(
				'MatrixRTC membership reader user is not configured'
			);
		}

		// #2170: the room name is the call's title, and it used to be
		// `Group call for <session room id>`, a cryptic code on both screens.
		const name = callRoomName({ directLinkName: roomName });

		// console.log("🔧 Creating dedicated Element Call room for group call, source room:", sourceRoomId);

		// The call room used to be created with `preset: 'public_chat'`, which
		// sets `join_rule: public` — anyone who learned the room id could join a
		// counselling call. Room ids are not secrets: they travel in the call
		// invite event, in logs and in support tickets.
		//
		// `restricted` lets members of the counselling session join its call.
		// A known standard room version of 9 or newer supports that policy.
		// Older or unknown versions use the private invite-only policy.
		const restrictedJoinRule = {
			type: 'm.room.join_rules',
			state_key: '',
			content: {
				join_rule: 'restricted',
				allow: [
					{
						type: 'm.room_membership',
						room_id: sourceRoomId
					}
				]
			}
		};

		const baseOptions = {
			// Not publicly listed.
			visibility: 'private',
			// Private preset: invite-only by default, then relaxed to
			// "members of the session room" by the join rule below.
			preset: 'private_chat',
			name,
			// A standalone invite shares the reader's recipient rate limit
			// across all calls. Synapse accounts for initial invites per room.
			invite: [membershipReaderUserId],
			initial_state: [
				buildMatrixRoomEncryptionInitialState(),
				{
					type: CALL_BINDING_STATE_EVENT,
					state_key: '',
					content: { call_id: callId, source_room_id: sourceRoomId }
				},
				{
					type: 'm.room.history_visibility',
					state_key: '',
					content: { history_visibility: 'joined' }
				},
				{
					type: 'm.room.guest_access',
					state_key: '',
					content: { guest_access: 'forbidden' }
				}
			],
			power_level_content_override: {
				invite: 100,
				kick: 100,
				ban: 100,
				redact: 50,
				// `state_default: 0` used to let ANY joined participant rewrite
				// `m.room.join_rules` back to `public` — which would have undone
				// the restricted rule set above from inside the call. State
				// changes now need the creator's level; the single exception is
				// the call membership event, granted explicitly below.
				state_default: 100,
				events_default: 0,
				users_default: 0,
				events: {
					'm.room.power_levels': 100,
					'm.room.join_rules': 100,
					'm.room.guest_access': 100,
					'm.room.history_visibility': 100,
					'm.room.canonical_alias': 100,
					'm.room.server_acl': 100,
					'm.room.tombstone': 100,
					'm.room.encryption': 100,
					'm.room.name': 100,
					'm.room.message': 0,
					/*
					 * Every participant may send an encrypted event.
					 *
					 * In an encrypted room the power-level check sees the
					 * OUTER type, `m.room.encrypted`, whatever is sealed
					 * inside it. At level 50 only the person who created the
					 * call could send one, so the identity record — which
					 * each client sends about itself, and which is a timeline
					 * event precisely so that the room's encryption covers
					 * it — was refused for everybody else and they all
					 * appeared as initials.
					 *
					 * The room is restricted to members of the counselling
					 * session and has no chat surface, so this grants them
					 * nothing they do not already have in the session room.
					 */
					'm.room.encrypted': 0,
					'm.sticker': 50,
					// IMPORTANT: allow everyone to send group call membership
					// events so Element Call can join from any participant.
					'org.matrix.msc3401.call.member': 0
				}
				/*
				 * The creator is deliberately NOT named here.
				 *
				 * `power_level_content_override` updates the default power
				 * level content key by key, and the default already gives the
				 * room's creator 100 — so omitting `users` leaves them in
				 * charge, which was measured on room versions 10, 11 and 12.
				 *
				 * Naming them is not merely redundant: from room version 12
				 * the creator holds power implicitly and must NOT appear in
				 * `content.users`. Synapse rejects the whole `createRoom`
				 * call — `M_UNKNOWN`, "Creator user ... must not appear in
				 * content.users" — and room version 12 is the default on a
				 * current Synapse, so with the entry present the call room
				 * could not be created at all and every group call fell back
				 * into the counselling session room. The fallback below did
				 * not help: it retried with the same power levels.
				 *
				 * `scripts/verifyCallRoomMatrixRules.mjs` holds all of this
				 * against a real homeserver.
				 */
			}
		};

		const capabilities = await client
			.getCapabilities()
			.catch(() => undefined);
		const roomVersion = capabilities?.['m.room_versions']?.default;
		const supportsRestrictedJoin = /^(9|[1-9][0-9]+)$/.test(
			roomVersion ?? ''
		);
		const inviteOnly = !supportsRestrictedJoin;
		// Select the join policy before creation. An error can arrive after
		// Synapse stored a room but before it returned the room ID.
		const result = await client.createRoom({
			...baseOptions,
			initial_state: inviteOnly
				? baseOptions.initial_state
				: [...baseOptions.initial_state, restrictedJoinRule]
		} as any);

		/*
		 * Everything past creation takes the room with it when it fails.
		 *
		 * `inviteSessionMembers` throws if any invite failed, the membership
		 * reader may be unconfigured, and its invite can reject. In each case
		 * this method threw before returning the id — so the caller's
		 * `elementCallRoomId` stayed undefined and its own cleanup could not
		 * run. Every retry then left another JOINED room behind, carrying the
		 * plaintext call/source binding. The caller's cleanup only covers a
		 * start that was superseded; this covers one that failed.
		 */
		try {
			// A successful createRoom response alone does not establish the
			// reader's membership. Verify it before the caller can ring.
			const { membership } = await client.getStateEvent(
				result.room_id,
				'm.room.member',
				membershipReaderUserId
			);
			if (membership !== 'invite' && membership !== 'join') {
				throw new Error('MatrixRTC membership reader was not invited');
			}
			if (inviteOnly) {
				await this.inviteSessionMembers(
					client,
					sourceRoomId,
					result.room_id,
					membershipReaderUserId
				);
			}
		} catch (err) {
			await this.discardElementCallRoom(result.room_id, client);
			throw err;
		}

		return { roomId: result.room_id, createdBy: client };
	}

	/**
	 * Invite everyone who is joined to the counselling session into the call
	 * room. Only used on the invite-only fallback path — with a restricted join
	 * rule the membership check happens server-side and no invites are needed.
	 */
	private async inviteSessionMembers(
		client: MatrixClient,
		sourceRoomId: string,
		callRoomId: string,
		membershipReaderUserId: string
	): Promise<void> {
		let failedInvites = 0;
		const ownUserId = client.getUserId();
		const { joined } = await client.getJoinedRoomMembers(sourceRoomId);
		const members = Object.keys(joined).filter(
			(userId) =>
				userId !== ownUserId && userId !== membershipReaderUserId
		);

		await Promise.all(
			members.map((userId) =>
				client.invite(callRoomId, userId).catch(() => {
					// One failed invite must not sink the whole call. The user id
					// and the raw error are deliberately not logged: this runs in
					// production browsers and a Matrix id identifies a person in a
					// counselling context.
					failedInvites += 1;
				})
			)
		);

		if (failedInvites > 0) {
			throw new Error(
				`Could not invite ${failedInvites} of ${members.length} participants to the call room`
			);
		}
	}

	/**
	 * Ensure the Matrix room's power levels allow Element Call to send
	 * `org.matrix.msc3401.call.member` state events from normal participants.
	 *
	 * Direct Element Call rooms are created with:
	 *   power_level_content_override.events["org.matrix.msc3401.call.member"] = 0
	 * so that any user (power level 0) can join the MatrixRTC session.
	 *
	 * Our session rooms currently require level 50 for that event which causes
	 * M_FORBIDDEN for users like `ali_user` and leads to "Connection lost".
	 */
	private async ensureGroupCallPermissions(roomId: string): Promise<void> {
		try {
			const matrixClientService = getMatrixClientService();
			const client = matrixClientService?.getClient?.();

			if (!client) {
				// console.warn("⚠️  Matrix client not available, cannot adjust power levels for group call");
				return;
			}
			assertMatrixRoomEncrypted(client, roomId);

			const room = client.getRoom(roomId);
			if (!room) {
				// console.warn("⚠️  Room not found when trying to adjust power levels for group call:", roomId);
				return;
			}

			const plEvent = room.currentState.getStateEvents(
				'm.room.power_levels',
				''
			) as any;
			const currentContent = plEvent?.getContent?.() || {};
			const events = currentContent.events || {};

			const currentLevelForCallMember =
				events['org.matrix.msc3401.call.member'] ??
				currentContent.state_default ??
				currentContent.events_default ??
				50;

			// If it's already open enough, nothing to do.
			if (currentLevelForCallMember === 0) {
				// console.log("✅ Group call permissions already allow org.matrix.msc3401.call.member at level 0");
				return;
			}

			const updatedContent = {
				...currentContent,
				events: {
					...events,
					// Match Element Call's own room creation logic: allow everyone
					// to send call membership events so they can join the MatrixRTC session.
					'org.matrix.msc3401.call.member': 0
				}
			};

			// console.log(
			// "🔧 Updating m.room.power_levels to allow org.matrix.msc3401.call.member at level 0 for room:",
			// roomId,
			// );

			// matrix-js-sdk signature: sendStateEvent(roomId, eventType, content, stateKey?)
			// We must NOT pass the content as the stateKey (it becomes "[object Object]" in the URL).
			// Custom ORISO event type — not in matrix-js-sdk typings
			await client.sendStateEvent(
				roomId,
				'm.room.power_levels' as any,
				updatedContent,
				''
			);
			// console.log("✅ Updated power levels for group call room:", roomId);
		} catch (error) {
			// console.error("❌ Error while updating group call room power levels:", error);
		}
	}

	// Bumped on session teardown: a start begun before it must not register after it.
	private sessionGeneration = 0;

	private observation: {
		sourceRoomId: string;
		callId: string;
		timer: ReturnType<typeof setInterval>;
		retry?: ReturnType<typeof setTimeout>;
		/** Settles when the latest registration request has finished. */
		registering: () => Promise<unknown>;
	} | null = null;

	/**
	 * The creator registers an encrypted internal-group call for observation
	 * only (#2166) and renews it while this browser is in the call. Failures
	 * are deliberately ignored: the call must not depend on the registration.
	 */
	private startObservation(
		sourceRoomId: string,
		callId: string,
		video: boolean,
		callRoomId: string
	): void {
		this.stopObservation(false);
		// Loaded on demand: this module stays free of browser-only API imports.
		const account = this.currentAccount();
		const stillObserving = () =>
			this.observation?.callId === callId &&
			this.currentAccount() === account;
		let inFlight: Promise<unknown> = Promise.resolve();
		const register = (attempt = 0) => {
			// Another account is signed in now: never register this call as them.
			if (this.currentAccount() !== account) {
				this.stopObservation(false, callId);
				return;
			}
			// The tracked call reached its end: stop renewing it.
			if (callLifecycleTracker.hasEnded(callId)) {
				this.stopObservation(false, callId);
				return;
			}
			const request = import('../api/apiCallObservation').then(
				({ apiRegisterCallObservation }) =>
					// A delayed import must not register a call that was already left.
					!stillObserving()
						? undefined
						: apiRegisterCallObservation({
								sourceRoomId,
								callId,
								callRoomId,
								video
							})
			);
			inFlight = request.catch(() => undefined);
			void request.catch(() => {
				/*
				 * A failed registration is retried soon rather than at the
				 * next renewal: until it lands the server answers 404, and
				 * the call card settles as ended after a few of those
				 * (UNKNOWN_STATE_LIMIT, about 45 s). Bounded, and never for
				 * a call that is no longer observed.
				 */
				const delay = REGISTRATION_RETRY_DELAYS_MS[attempt];
				const current = this.observation;
				if (delay === undefined || !current || !stillObserving())
					return;
				clearTimeout(current.retry);
				current.retry = setTimeout(() => {
					if (this.observation === current) current.retry = undefined;
					if (stillObserving()) register(attempt + 1);
				}, delay);
			});
		};
		register();
		this.observation = {
			sourceRoomId,
			callId,
			timer: setInterval(() => register(), 4 * 60 * 1000),
			registering: () => inFlight
		};
	}

	private stopObservation(end: boolean, onlyCallId?: string): void {
		const current = this.observation;
		if (!current || (onlyCallId && current.callId !== onlyCallId)) return;
		clearInterval(current.timer);
		clearTimeout(current.retry);
		this.observation = null;
		// After any registration still in flight: an end that reached the
		// server first would find no row, and the late registration would
		// then leave a live observation of a call that is over.
		if (end)
			void current
				.registering()
				.then(() => import('../api/apiCallObservation'))
				.then(({ apiEndCallObservation }) =>
					apiEndCallObservation({
						sourceRoomId: current.sourceRoomId,
						callId: current.callId
					})
				)
				.catch(() => undefined);
	}

	/** Send the Element Call invite in the original conversation room. */
	private async sendGroupCallInvite(
		start: NonNullable<CallManager['pendingStart']>,
		call: CallData
	): Promise<MatrixClient> {
		const client = getMatrixClientService()?.getClient?.();
		if (!client) {
			throw new Error('Matrix client not available to send call invite');
		}
		const retryUntil = Date.now() + CALL_INVITE_RETRY_WINDOW_MS;
		try {
			await client.sendEvent(start.roomId, CALL_INVITE_EVENT as any, {
				call_id: start.callId,
				version: '1',
				lifetime: CALL_INVITE_LIFETIME_MS,
				invitee: undefined,
				party_id: client.getDeviceId?.() || 'unknown',
				is_group_call: call.isGroup,
				is_element_call: true,
				is_video: start.isVideo,
				call_room_id: call.roomId
			});
		} catch (error) {
			if (!(error instanceof MatrixError) || !error.isRateLimitError()) {
				throw error;
			}
			await this.retryThrottledCallInvite(
				client,
				start,
				call,
				error,
				retryUntil
			);
		}
		return client;
	}

	private async retryThrottledCallInvite(
		client: MatrixClient,
		start: NonNullable<CallManager['pendingStart']>,
		call: CallData,
		error: MatrixError,
		retryUntil: number
	): Promise<void> {
		const event = error.event;
		if (
			event?.status !== EventStatus.NOT_SENT ||
			event.getType() !== CALL_INVITE_EVENT ||
			event.getRoomId() !== start.roomId ||
			event.getContent().call_id !== start.callId ||
			event.getContent().call_room_id !== call.roomId
		) {
			throw error;
		}

		// The SDK retains the encrypted local echo, including its transaction
		// ID. A second sendEvent would enqueue a different ring.
		const room = client.getRoom(start.roomId);
		const canRetry = () =>
			this.stillOwnsStart(start) &&
			getMatrixClientService()?.getClient?.() === client &&
			event.status === EventStatus.NOT_SENT;
		let failure: unknown = error;
		try {
			if (!room || !event.isEncrypted() || !event.getTxnId())
				throw failure;
			for (const fallback of CALL_INVITE_FALLBACK_DELAYS_MS) {
				if (
					!(failure instanceof MatrixError) ||
					!failure.isRateLimitError()
				)
					break;
				const delay = Math.max(
					1_000,
					safeGetRetryAfterMs(failure, fallback)
				);
				if (Date.now() + delay >= retryUntil || !canRetry()) break;
				await new Promise((resolve) => setTimeout(resolve, delay));
				if (Date.now() >= retryUntil || !canRetry()) break;
				try {
					await client.resendEvent(event, room);
					return;
				} catch (retryError) {
					failure = retryError;
				}
			}
			throw failure;
		} catch (terminalError) {
			if (event.status === EventStatus.NOT_SENT) {
				try {
					client.cancelPendingEvent(event);
				} catch {
					// Preserve the send error if the SDK already removed the echo.
				}
			}
			throw terminalError;
		}
	}

	/**
	 * Receive an incoming call
	 *
	 * @param callRoomId - Matrix room used by the call itself (Element Call room for group calls)
	 * @param isVideo - Whether this is a video call
	 * @param callId - Logical call identifier
	 * @param callerUserId - Matrix user id of the caller
	 * @param isGroup - Whether this is a group call (Element Call)
	 * @param signallingRoomId - Optional original session/chat room where the invite was sent
	 */
	public receiveCall(
		callRoomId: string,
		isVideo: boolean,
		callId: string,
		callerUserId: string,
		isGroup: boolean,
		signallingRoomId?: string,
		usesElementCall: boolean = false
	): void {
		// console.log("═══════════════════════════════════════════════");
		// console.log("📞 CallManager.receiveCall()");
		// console.log("═══════════════════════════════════════════════");
		// console.log("   Call ID:", callId);
		// console.log("   Call Room ID:", callRoomId);
		if (signallingRoomId && signallingRoomId !== callRoomId) {
			// console.log("   Signalling Room ID:", signallingRoomId);
		}
		// console.log("   Is Video:", isVideo);
		// console.log("   Caller:", callerUserId);

		// A left group call is retained only so the same room can be reopened from
		// its own conversation. It must not make the client busy for a different
		// incoming call.
		if (this.currentCall?.state === 'left') {
			this.currentCall = null;
		}

		if (this.currentCall) {
			/*
			 * Busy: a second call rings beside the running one instead of
			 * being dropped (Frank, 28 Oct). One waits at most; the running
			 * call's own invite never rings twice.
			 */
			if (this.currentCall.callId === callId || this.waitingCall) return;
			this.expireRingingAfterLifetime(callId);
			this.waitingCall = {
				callId,
				roomId: callRoomId,
				isVideo,
				isIncoming: true,
				isGroup,
				usesElementCall,
				callerUserId,
				state: 'ringing',
				elementCallRoomId: callRoomId,
				signalRoomId: signallingRoomId || callRoomId
			};
			this.notifyListeners();
			return;
		}

		this.pendingStart = null;
		this.pendingJoin = null;
		this.expireRingingAfterLifetime(callId);
		this.currentCall = {
			callId,
			roomId: callRoomId,
			isVideo,
			isIncoming: true,
			isGroup, // Set isGroup for incoming calls
			usesElementCall,
			callerUserId,
			state: 'ringing',
			elementCallRoomId: callRoomId,
			signalRoomId: signallingRoomId || callRoomId
		};

		// console.log("✅ Incoming call created:", this.currentCall);
		// console.log("═══════════════════════════════════════════════");

		this.notifyListeners();
	}

	/**
	 * Stop ringing once the invite's lifetime has run out.
	 *
	 * An unanswered ring used to stay for good (dev.oriso.org, 17 Nov 2026:
	 * the card still rang after 65 s). A hangup the caller sends more than
	 * ten seconds before this browser reads it is ignored as stale, so a
	 * missed one left a ringing call behind that made this person "busy":
	 * the next call's card waited behind it and never showed. The caller's
	 * side settles its own unanswered call; here only the ring goes.
	 */
	private expireRingingAfterLifetime(callId: string): void {
		setTimeout(() => {
			if (
				this.waitingCall?.callId === callId &&
				this.waitingCall.state === 'ringing'
			) {
				this.waitingCall = null;
				this.notifyListeners();
				return;
			}
			const current = this.currentCall;
			if (
				current?.callId !== callId ||
				!current.isIncoming ||
				current.state !== 'ringing'
			)
				return;
			this.currentCall = null;
			this.promoteWaitingCall();
			this.notifyListeners();
		}, CALL_INVITE_LIFETIME_MS);
	}

	/**
	 * Answer the current incoming call
	 */
	public answerCall(): void {
		// console.log("═══════════════════════════════════════════════");
		// console.log("✅ CallManager.answerCall()");
		// console.log("═══════════════════════════════════════════════");

		if (!this.currentCall) {
			// console.error("❌ No call to answer!");
			return;
		}

		if (!this.currentCall.isIncoming) {
			// console.error("❌ Cannot answer outgoing call!");
			return;
		}

		this.currentCall.state = 'connecting';
		this.settle(this.currentCall);

		// console.log("✅ Call state changed to connecting");
		// console.log("═══════════════════════════════════════════════");

		this.notifyListeners();
	}

	/**
	 * Answer the waiting second call: the running call ends first, then the
	 * waiting one connects in its place. If the running call already ended
	 * on its own (its hangup closes the surface), the call was promoted and
	 * rings as the current one; it is answered as such.
	 */
	public answerWaitingCall(callId: string): void {
		const next = this.waitingCall;
		if (next?.callId !== callId) {
			if (
				this.currentCall?.callId === callId &&
				this.currentCall.state === 'ringing'
			)
				this.answerCall();
			return;
		}
		this.waitingCall = null;
		this.leaveCall();
		this.pendingStart = null;
		this.pendingJoin = null;
		this.currentCall = { ...next, state: 'connecting' };
		this.settle(this.currentCall);
		this.notifyListeners();
	}

	/** Decline the waiting second call; the running call goes on. */
	public rejectWaitingCall(): void {
		const rejected = this.waitingCall;
		if (!rejected) return;
		this.waitingCall = null;
		this.settle(rejected);
		if (rejected.usesElementCall && !rejected.isGroup) {
			this.sendElementCallHangup(rejected, 'user_rejected');
		}
		this.notifyListeners();
	}

	/** The running call is gone: a waiting call becomes the one that rings. */
	private promoteWaitingCall(): void {
		if (!this.waitingCall) return;
		this.currentCall = this.waitingCall;
		this.waitingCall = null;
	}

	/**
	 * Reject the current incoming call
	 */
	public rejectCall(): void {
		// console.log("═══════════════════════════════════════════════");
		// console.log("❌ CallManager.rejectCall()");
		// console.log("═══════════════════════════════════════════════");

		if (!this.currentCall) {
			// console.error("❌ No call to reject!");
			return;
		}

		const rejectedCall = this.currentCall;
		this.currentCall = null;
		this.settle(rejectedCall);
		this.pendingStart = null;
		this.pendingJoin = null;
		if (rejectedCall.usesElementCall && !rejectedCall.isGroup) {
			this.sendElementCallHangup(rejectedCall, 'user_rejected');
		}

		if (rejectedCall.matrixCall) {
			// console.log("📞 Rejecting Matrix call object...");
			try {
				(rejectedCall.matrixCall as any).reject();
			} catch (err) {
				// console.error("❌ Error rejecting Matrix call:", err);
			}
		}

		// Warm-up / orphaned capture from the session click handler
		releaseAllCallWarmupStreams();
		this.promoteWaitingCall();

		// console.log("✅ Call rejected and cleared");
		// console.log("═══════════════════════════════════════════════");

		this.notifyListeners();
	}

	/**
	 * End the current call
	 */
	public endCall(notifyRemote: boolean = true): void {
		this.pendingStart = null;
		this.pendingJoin = null;
		// Snapshot + clear first so nested hangup → state:ended → endCall()
		// callbacks cannot read null.matrixCall.
		const call = this.currentCall;
		if (!call) {
			return;
		}
		this.currentCall = null;
		this.settle(call);

		// A MatrixRTC group call belongs to the room, not to the participant who
		// originally invited everyone. Leaving it must clear only this browser's
		// local call surface. Broadcasting the legacy ORISO hangup event here
		// used to make every other participant tear down the same active call.
		// One-to-one Element Call still needs the remote hangup notification.
		if (call.sharedCallGuest) {
			const client = getMatrixClientService()?.getClient?.();
			if (client?.getUserId() === call.sharedCallGuest)
				void this.leaveCallRoomAfterRefusedJoin(client, call.roomId);
		} else if (!call.isGroup) {
			callLifecycleTracker.finish(call.callId);
			// A 1:1 call ends with either side hanging up: close the
			// server's observation now instead of letting its lease
			// report "running" for another ten minutes (#2237).
			this.stopObservation(true, call.callId);
		}
		// A group call outlives the person who started it — but only once
		// somebody has actually arrived. Leaving one nobody ever joined ends
		// it, rather than leaving a card that says "running" for good.
		else {
			// Announce an end only when nobody ever joined. An attended call
			// runs on without us, so keep renewing its observation until the
			// tracker sees its last participant go (renewal checks hasEnded).
			const finalised = callLifecycleTracker.finishIfUnattended(
				call.callId
			);
			if (finalised) this.stopObservation(true, call.callId);
		}
		if (notifyRemote && call.usesElementCall && !call.isGroup) {
			this.sendElementCallHangup(call);
		}

		// Hangup Matrix call (this will send m.call.hangup event to other side)
		if (call.matrixCall) {
			try {
				(call.matrixCall as any).hangup();
			} catch {
				// Hangup can throw if the call is already tearing down
			}
		}

		// Stop warm-up + active parent-page streams. Element Call owns its own
		// media inside the iframe; this covers SessionMenu's getUserMedia
		// warm-up which previously leaked on the Element Call path.
		releaseAllCallWarmupStreams();
		this.promoteWaitingCall();

		this.notifyListeners();
	}

	/**
	 * Leave this browser's media session without destroying a MatrixRTC group
	 * call that other room members are still using. The retained call metadata
	 * lets the normal room call button rejoin the exact same call room.
	 */
	/**
	 * Dev, 4 Dec 2026: another tab of this browser is in the call as the same
	 * Matrix device, so this tab was refused. Close this tab's call only: no
	 * hangup, no end of the call card or of the server's observation. A 1:1
	 * `leaveCall` would end the call for everybody, the other tab included.
	 */
	public leaveThisTabOnly(): void {
		this.pendingStart = null;
		this.pendingJoin = null;
		const call = this.currentCall;
		if (!call) return;
		this.currentCall = null;
		this.settle(call);
		releaseAllCallWarmupStreams();
		this.promoteWaitingCall();
		this.notifyListeners();
	}

	public leaveCall(): void {
		/*
		 * #2882: the call box is open while the card and the invitation are
		 * written, with its own ×. Closing it then cancels the start, for a
		 * group too: nobody has been invited to this call yet, so the group
		 * branch below, which keeps a call running for the room, does not
		 * apply. The start's own checks discard the room, or end the card
		 * and the invitation if they already went out.
		 */
		const start = this.pendingStart;
		if (start && this.isUnannouncedStart()) {
			start.abandoned = true;
			this.endCall(false);
			return;
		}
		if (this.currentCall?.sharedCallGuest) {
			this.endCall(false);
			return;
		}
		if (this.currentCall?.usesElementCall && this.currentCall.isGroup) {
			/*
			 * This — not `endCall` — is the group leave path.
			 *
			 * `GroupCallWidget.closeCallSurface` calls `leaveCall`, and this
			 * branch returns before `endCall` is ever reached, so the
			 * unattended-call fix sitting there did nothing for the case it
			 * was written for: a group call nobody joined, left by the person
			 * who started it, kept a "running" card for good with a Join
			 * button that could only answer `unavailable`. A call somebody IS
			 * in is untouched, because it belongs to the room rather than to
			 * whoever invited everybody.
			 */
			const leftCall = this.currentCall;
			const leftCallId = leftCall.callId;
			this.settle(leftCall);
			const finalised =
				callLifecycleTracker.finishIfUnattended(leftCallId);
			this.currentCall = {
				...this.currentCall,
				state: 'left',
				// Only when it actually wrote the ending. `finishIfUnattended`
				// leaves an attended call alone, and that one may be rejoined.
				...(finalised ? { lifecycleFinalised: true } : {})
			};
			// Only the creator may renew (UserService), so an attended call
			// stays observed after the creator leaves, until the tracker sees
			// the last participant go. Nobody joined: end it now, and stop the
			// invited members ringing for the invitation's lifetime (#2882).
			if (finalised) {
				this.stopObservation(true, leftCallId);
				this.sendElementCallHangup(leftCall, 'user_hangup');
			}
			releaseAllCallWarmupStreams();
			this.promoteWaitingCall();
			this.notifyListeners();
			return;
		}

		this.endCall();
	}

	/**
	 * End a remotely-hung-up call only when the signalling event belongs to
	 * the call that is still active. A delayed hangup from a previous call must
	 * never tear down a newer call in the same conversation room.
	 */
	public endCallIfMatching(
		callId: string | undefined,
		signalRoomId: string
	): boolean {
		const waiting = this.waitingCall;
		if (
			callId &&
			waiting?.callId === callId &&
			(waiting.signalRoomId || waiting.roomId) === signalRoomId
		) {
			this.waitingCall = null;
			this.notifyListeners();
			return true;
		}
		if (
			!callId ||
			!this.currentCall ||
			this.currentCall.callId !== callId ||
			(this.currentCall.signalRoomId || this.currentCall.roomId) !==
				signalRoomId
		) {
			return false;
		}

		this.endCall(false);
		return true;
	}

	private sendElementCallHangup(
		callData: CallData,
		reason: 'user_hangup' | 'user_rejected' = 'user_hangup',
		sendingClient?: MatrixClient
	): void {
		try {
			const client =
				sendingClient ?? getMatrixClientService()?.getClient?.();
			if (!client) return;

			// Custom ORISO event type — not in matrix-js-sdk typings
			client
				.sendEvent(
					callData.signalRoomId || callData.roomId,
					'org.oriso.call.hangup' as any,
					{
						call_id: callData.callId,
						version: '1',
						reason,
						call_room_id:
							callData.elementCallRoomId || callData.roomId
					}
				)
				.catch((err: Error) => {
					// console.error('❌ Failed to send Element Call hangup:', err);
				});
		} catch (error) {
			// console.error('❌ Error sending Element Call hangup:', error);
		}
	}

	/**
	 * Attach Matrix call object to current call
	 */
	public setMatrixCall(matrixCall: MatrixCall): void {
		// console.log("═══════════════════════════════════════════════");
		// console.log("🔗 CallManager.setMatrixCall()");
		// console.log("═══════════════════════════════════════════════");

		if (!this.currentCall) {
			// console.error("❌ No current call to attach Matrix call to!");
			return;
		}

		this.currentCall.matrixCall = matrixCall;
		this.currentCall.state = 'connected';

		// console.log("✅ Matrix call object attached");
		// console.log("✅ Call state changed to connected");
		// console.log("═══════════════════════════════════════════════");

		// Set up state change listener on Matrix call
		(matrixCall as any).on('state', (newState: string) => {
			// console.log(`📞 Matrix call state changed: ${newState}`);

			if (
				newState === 'ended' &&
				this.currentCall?.matrixCall === matrixCall
			) {
				// console.log("📴 Matrix call ended, cleaning up...");
				this.endCall();
			}
		});

		this.notifyListeners();
	}

	/**
	 * Get current call data
	 */
	public getCurrentCall(): CallData | null {
		return this.currentCall;
	}

	/** The second call ringing beside the running one, if any. */
	public getWaitingCall(): CallData | null {
		return this.waitingCall;
	}

	/**
	 * Check if there's an active call
	 */
	public hasActiveCall(): boolean {
		return this.currentCall !== null && this.currentCall.state !== 'left';
	}
}

// Export singleton instance
export const callManager = CallManager.getInstance();
