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
