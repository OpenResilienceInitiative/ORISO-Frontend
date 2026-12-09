import {
	EventTimeline,
	KnownMembership,
	type MatrixEvent,
	type Room
} from 'matrix-js-sdk';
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
 * (`application` `m.call`, empty `call_id`), not expired, from a joined user.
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
		if (membership.application !== 'm.call' || membership.call_id !== '')
			continue;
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

/** Object export so tests can stub the check with `vi.spyOn`. */
export const matrixRtcMembership = {
	activeCallMemberships,
	activeCallMembershipCount
};
