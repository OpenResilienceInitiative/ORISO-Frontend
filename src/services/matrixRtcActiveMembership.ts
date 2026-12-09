import {
	EventTimeline,
	KnownMembership,
	type MatrixClient,
	type MatrixEvent,
	type Room
} from 'matrix-js-sdk';
// Deep imports: neither is exported from `matrix-js-sdk` or its matrixrtc
// index in 45.2.0. Re-check both on the next major version.
import { DEFAULT_EXPIRE_DURATION } from 'matrix-js-sdk/lib/matrixrtc/CallMembership';
import {
	checkSessionsMembershipData,
	type SessionMembershipData
} from 'matrix-js-sdk/lib/matrixrtc/membershipData';

/**
 * Synchronous "is somebody in this call room's call right now" check.
 *
 * matrix-js-sdk 38 had `MatrixRTCSession.sessionMembershipsForRoom()`, which
 * answered this synchronously from room state. From 45 on, its replacement
 * `sessionMembershipsForSlot()` is async (it verifies each member's backend
 * identity), and the session manager's cached list starts empty until its
 * first async pass. The call-invite logic in `matrixLiveEventBridge` decides
 * synchronously whether an old invite may still ring, so it keeps the old
 * rule here: a valid MSC4143 `call.member` state event for the room call
 * (`application` `m.call`, `call_id` "" or its newer spelling "ROOM"), not
 * expired, from a joined user.
 *
 * The person's own memberships count too, as in matrix-js-sdk 38: their
 * other device in the call is a live call.
 *
 * Sticky `org.matrix.msc4143.rtc.member` events are NOT read. That is correct
 * only while the call widget is denied MSC4407 sticky events
 * (`isAllowedWidgetCapability`); grant them, and this must read them too.
 */

const CALL_MEMBER_EVENT = 'org.matrix.msc3401.call.member';

export interface ActiveCallMembership {
	sender: string;
}

type MembershipRoom = Pick<Room, 'getLiveTimeline' | 'hasMembershipState'>;

/** The SDK's own parser; left, legacy and malformed contents are skipped. */
const parseMembership = (event: MatrixEvent): SessionMembershipData | null => {
	const content = event.getContent();
	if (!('focus_active' in content)) return null;
	try {
		return checkSessionsMembershipData(content) ? content : null;
	} catch {
		return null;
	}
};

/** The room's own call: `call_id` "" (MSC4143) or "ROOM" (newer spec). */
const isRoomCall = (membership: SessionMembershipData): boolean =>
	membership.application === 'm.call' &&
	(membership.call_id === '' || membership.call_id === 'ROOM');

const activeCallMemberships = (
	room: MembershipRoom,
	now: number = Date.now()
): ActiveCallMembership[] => {
	const state = room.getLiveTimeline().getState(EventTimeline.FORWARDS);
	if (!state) throw new Error('No live state for the call room');
	const result: ActiveCallMembership[] = [];
	for (const event of state.getStateEvents(CALL_MEMBER_EVENT)) {
		const membership = parseMembership(event);
		const sender = event.getSender();
		if (!membership || !sender) continue;
		if (!isRoomCall(membership)) continue;
		const created = membership.created_ts ?? event.getTs();
		const expires = membership.expires ?? DEFAULT_EXPIRE_DURATION;
		if (created + expires <= now) continue;
		if (!room.hasMembershipState(sender, KnownMembership.Join)) continue;
		result.push({ sender });
	}
	return result;
};

/**
 * The count, or `null` when the room has no readable state (a partly synced
 * room, or a test double). `null` is "unknown", never "empty": each caller
 * decides what unknown means for it.
 */
const activeCallMembershipCount = (room: MembershipRoom): number | null => {
	try {
		return activeCallMemberships(room).length;
	} catch {
		return null;
	}
};

type LivenessClient = Pick<MatrixClient, 'matrixRTC'> | undefined | null;

/**
 * Is the call in this room live? One answer for every caller.
 *
 * - `true`: the SDK's session lists a member, or the room state does.
 * - `false`: the session lists nobody AND the readable room state shows nobody.
 * - `null`: unknown. The session lists nobody yet (matrix-js-sdk 45 fills a
 *   new session's list asynchronously) and the room state cannot be read.
 *
 * Each caller states what unknown means for it.
 */
const callRoomLiveness = (
	client: LivenessClient,
	room: MembershipRoom & Room
): boolean | null => {
	try {
		if (client?.matrixRTC?.getRoomSession(room).memberships.length)
			return true;
	} catch {
		// An unreadable session is the same unknown as unreadable state.
	}
	const count = activeCallMembershipCount(room);
	return count === null ? null : count > 0;
};

/** Object export so tests can stub the checks with `vi.spyOn`. */
export const matrixRtcMembership = {
	activeCallMemberships,
	activeCallMembershipCount,
	callRoomLiveness
};
