import { describe, expect, it } from 'vite-plus/test';
import {
	bumpLastActivity,
	isEventForRoom,
	seedLastActivity,
	toStackParticipants
} from './headerParticipants';
import { filterVisibleParticipants } from '../message/visibleParticipants';
import { resolvePanelCallActions } from '../chatStage/panelCallActionsState';
import { isTechnicalMatrixUser } from '../../utils/systemMatrixUsers';
import { askerAvatarOf } from '../../utils/askerName';

const event = (sender: string, ts: number) => ({
	getSender: () => sender,
	getTs: () => ts
});

/**
 * T4 follow-up (stage v3 review): the header's participant stack must only
 * react to its own room and keep "last activity" incrementally instead of
 * rescanning the whole timeline per event.
 */
describe('header participants (T4)', () => {
	it('seeds last activity once from the live timeline', () => {
		const map = seedLastActivity([
			event('@a:x', 10),
			event('@b:x', 20),
			event('@a:x', 30),
			{ getSender: () => undefined, getTs: () => 40 }
		]);
		expect(map.get('@a:x')).toBe(30);
		expect(map.get('@b:x')).toBe(20);
		expect(map.size).toBe(2);
	});

	it('bumps a sender only when the event is newer', () => {
		const map = seedLastActivity([event('@a:x', 30)]);
		expect(bumpLastActivity(map, event('@a:x', 20))).toBe(false);
		expect(map.get('@a:x')).toBe(30);
		expect(bumpLastActivity(map, event('@a:x', 31))).toBe(true);
		expect(map.get('@a:x')).toBe(31);
		expect(bumpLastActivity(map, event('@c:x', 5))).toBe(true);
		expect(bumpLastActivity(map, { getSender: () => undefined })).toBe(
			false
		);
	});

	it('only accepts events of the active room', () => {
		expect(isEventForRoom('!room:x', { roomId: '!room:x' })).toBe(true);
		expect(isEventForRoom('!room:x', { roomId: '!other:x' })).toBe(false);
		// No room on the event → cannot be attributed → ignored.
		expect(isEventForRoom('!room:x', undefined)).toBe(false);
	});

	it('maps joined members to stack participants, asker named by the header', () => {
		const participants = toStackParticipants(
			[
				{ userId: '@asker:x', name: 'asker' },
				{ userId: '@mona:x', name: 'Mona S.' },
				{ userId: '@system:x', name: 'system' }
			],
			seedLastActivity([event('@mona:x', 7)]),
			{
				askerMatrixUserId: '@asker:x',
				askerDisplayName: 'Sonnenblume_47',
				isSystemUser: (id) => id === '@system:x'
			}
		);
		expect(participants).toEqual([
			{
				userId: '@asker:x',
				username: '@asker:x',
				displayName: 'Sonnenblume_47',
				isAsker: true,
				isCounsellor: false,
				lastActivity: undefined
			},
			{
				userId: '@mona:x',
				username: '@mona:x',
				displayName: 'Mona S.',
				isAsker: false,
				isCounsellor: true,
				lastActivity: 7
			}
		]);
	});

	it('marks only moderators as counsellors in a group chat (Frank, 2026-12-01)', () => {
		const participants = toStackParticipants(
			[
				{ userId: '@mod:x', name: 'Bart Simpson' },
				{ userId: '@member:x', name: 'Fuchs_12' }
			],
			new Map(),
			{
				isSystemUser: () => false,
				isGroup: true,
				moderatorIds: ['@mod:x']
			}
		);
		expect(
			participants.map(({ userId, isCounsellor }) => [
				userId,
				isCounsellor
			])
		).toEqual([
			['@mod:x', true],
			['@member:x', false]
		]);
	});

	it('leaves the role open in a room without a known asker', () => {
		const [member] = toStackParticipants(
			[{ userId: '@someone:x', name: 'Someone' }],
			new Map(),
			{ isSystemUser: () => false }
		);
		expect(member.isCounsellor).toBe(false);
	});

	/**
	 * FE#2346 follow-up: in the enquiry stage the header drew another animal
	 * than the list card. The Matrix id (`@swallow_charlie_6032:server`) is a
	 * handle, not a name, so no animal was read from it; the session's
	 * username names the swallow, as on the card.
	 */
	it("draws the animal the asker's username names, as the list card does", () => {
		const [asker] = toStackParticipants(
			[{ userId: '@swallow_charlie_6032:dev.oriso.org', name: '' }],
			new Map(),
			{
				askerMatrixUserId: '@swallow_charlie_6032:dev.oriso.org',
				askerUsername: 'swallow_charlie_6032',
				isSystemUser: () => false
			}
		);
		expect(asker.username).toBe('swallow_charlie_6032');
		expect(
			askerAvatarOf({ seed: asker.userId, username: asker.username }).file
		).toBe('swallow.svg');
	});

	it('gives only the asker the session username; others and a missing one keep the Matrix id', () => {
		const members = [
			{ userId: '@swallow_charlie_6032:dev.oriso.org', name: '' },
			{ userId: '@beraterin:dev.oriso.org', name: 'Beraterin' }
		];
		const options = {
			askerMatrixUserId: '@swallow_charlie_6032:dev.oriso.org',
			isSystemUser: () => false
		};
		const named = toStackParticipants(members, new Map(), {
			...options,
			askerUsername: 'swallow_charlie_6032'
		});
		expect(
			named.find((p) => p.userId === '@beraterin:dev.oriso.org')?.username
		).toBe('@beraterin:dev.oriso.org');
		for (const askerUsername of [null, undefined, '']) {
			const [asker] = toStackParticipants(members, new Map(), {
				...options,
				askerUsername
			});
			expect(asker.username).toBe(asker.userId);
		}
	});
});

/**
 * #2830: Staging's Matrix server is still named `caritas.local`. The header
 * filter dropped every ID on that server as a system user, so a supervision
 * room counted 0 people and its audio and video buttons stayed disabled.
 */
describe('supervision room on a caritas.local server (#2830)', () => {
	const MONA = '@mona.simpson:caritas.local';
	const BETTINA = '@bettina.berg:caritas.local';

	it('counts counsellor and supervisor, so the call buttons are enabled', () => {
		const stack = toStackParticipants(
			[
				{ userId: MONA, name: 'Mona S.' },
				{ userId: BETTINA, name: 'Bettina B.' },
				{ userId: '@notification:caritas.local', name: 'notification' },
				{ userId: '@system:caritas.local', name: 'system' },
				{ userId: '@agency-7-service:caritas.local', name: 'agency' }
			],
			new Map(),
			{ isSystemUser: isTechnicalMatrixUser }
		);
		expect(stack.map((p) => p.userId)).toEqual([MONA, BETTINA]);

		const visible = filterVisibleParticipants(stack, {
			mode: 'supervision',
			self: { ids: [MONA] },
			consultant: { ids: [MONA] },
			supervisors: [{ ids: [BETTINA] }]
		});
		expect(visible).toHaveLength(2);
		expect(
			resolvePanelCallActions({
				width: 600,
				participantCount: visible.length,
				audioEnabled: true,
				videoEnabled: true
			}).disabled
		).toBe(false);
	});
});
