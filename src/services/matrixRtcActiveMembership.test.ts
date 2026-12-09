import { describe, expect, it } from 'vite-plus/test';
import { matrixRtcMembership } from './matrixRtcActiveMembership';

const NOW = 1_800_000_000_000;

const memberEvent = (
	sender: string,
	content: Record<string, unknown>,
	ts = NOW - 1000
) => ({
	getContent: () => content,
	getSender: () => sender,
	getTs: () => ts
});

const roomWith = (
	events: ReturnType<typeof memberEvent>[],
	joined: string[] = ['@a:x', '@b:x']
) =>
	({
		getLiveTimeline: () => ({
			getState: () => ({
				getStateEvents: (type: string) =>
					type === 'org.matrix.msc3401.call.member' ? events : []
			})
		}),
		hasMembershipState: (userId: string, membership: string) =>
			membership === 'join' && joined.includes(userId)
	}) as any;

const live = {
	application: 'm.call',
	call_id: '',
	device_id: 'D',
	focus_active: { type: 'livekit' },
	foci_preferred: []
};

describe('activeCallMemberships', () => {
	it('counts a live room-call membership of a joined user', () => {
		const room = roomWith([memberEvent('@a:x', live)]);
		expect(matrixRtcMembership.activeCallMemberships(room, NOW)).toEqual([
			{ sender: '@a:x' }
		]);
	});

	it('ignores left (empty), legacy, other-session and non-joined memberships', () => {
		const room = roomWith([
			memberEvent('@a:x', {}),
			memberEvent('@a:x', { memberships: [] }),
			memberEvent('@a:x', { ...live, call_id: 'other' }),
			memberEvent('@a:x', { ...live, application: 'io.element.other' }),
			memberEvent('@c:x', live)
		]);
		expect(matrixRtcMembership.activeCallMemberships(room, NOW)).toEqual(
			[]
		);
	});

	it('ignores a membership older than its expiry (default 4 h)', () => {
		const room = roomWith([
			memberEvent('@a:x', live, NOW - 4 * 60 * 60 * 1000 - 1),
			memberEvent('@b:x', {
				...live,
				created_ts: NOW - 10_000,
				expires: 5_000
			})
		]);
		expect(matrixRtcMembership.activeCallMemberships(room, NOW)).toEqual(
			[]
		);
	});
});

describe('the newer "ROOM" call id', () => {
	it('counts call_id "ROOM" as the room call, like ""', () => {
		const room = roomWith([
			memberEvent('@a:x', { ...live, call_id: 'ROOM' })
		]);
		expect(matrixRtcMembership.activeCallMemberships(room, NOW)).toEqual([
			{ sender: '@a:x' }
		]);
	});
});

describe('activeCallMembershipCount', () => {
	it('is null, not 0, when the room has no live state', () => {
		const room = {
			getLiveTimeline: () => ({ getState: () => undefined }),
			hasMembershipState: () => true
		} as any;
		expect(matrixRtcMembership.activeCallMembershipCount(room)).toBeNull();
	});

	it('is null, not 0, when reading the state throws', () => {
		const room = {
			getLiveTimeline: () => {
				throw new Error('partly synced');
			},
			hasMembershipState: () => true
		} as any;
		expect(matrixRtcMembership.activeCallMembershipCount(room)).toBeNull();
	});
});

describe('callRoomLiveness', () => {
	const unreadable = {
		getLiveTimeline: () => ({ getState: () => undefined }),
		hasMembershipState: () => true
	} as any;
	const clientWith = (memberships: unknown[]) =>
		({
			matrixRTC: { getRoomSession: () => ({ memberships }) }
		}) as any;

	it('is true when the session lists somebody, whatever the state', () => {
		expect(
			matrixRtcMembership.callRoomLiveness(clientWith([{}]), unreadable)
		).toBe(true);
	});

	it('is true when the session is still empty but the state shows a member', () => {
		const room = roomWith([memberEvent('@a:x', live)]);
		expect(matrixRtcMembership.callRoomLiveness(clientWith([]), room)).toBe(
			true
		);
	});

	it('is false only when the session is empty AND readable state shows nobody', () => {
		const room = roomWith([memberEvent('@a:x', {})]);
		expect(matrixRtcMembership.callRoomLiveness(clientWith([]), room)).toBe(
			false
		);
	});

	it('is null when the session is empty and the state cannot be read', () => {
		expect(
			matrixRtcMembership.callRoomLiveness(clientWith([]), unreadable)
		).toBeNull();
		expect(
			matrixRtcMembership.callRoomLiveness(undefined, unreadable)
		).toBeNull();
	});
});
