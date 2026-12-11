import { describe, expect, it } from 'vite-plus/test';
import { canForwardFromConversation, forwardTargetsFrom } from './forwardRules';

const internalChat = (id: number, roomId: string, topic = `Team ${id}`) => ({
	chat: {
		id,
		topic,
		matrixRoomId: roomId,
		conversationType: 'INTERNAL_GROUP'
	}
});

describe('canForwardFromConversation (P1 v2.0.21, Frank: a seeker message never leaves the case)', () => {
	it('offers forwarding to a counsellor in an internal group chat', () => {
		expect(
			canForwardFromConversation(
				{ isGroup: true, item: { conversationType: 'INTERNAL_GROUP' } },
				{ isConsultant: true }
			)
		).toBe(true);
	});

	it.each([
		[
			'agency counselling',
			{ item: { conversationType: 'AGENCY_COUNSELLING' } }
		],
		['live chat', { item: { conversationType: 'LIVE_CHAT' } }],
		[
			'self-help / event group',
			{ isGroup: true, item: { conversationType: 'SELF_HELP' } }
		],
		[
			'a legacy team session that still has an advice seeker',
			{
				item: { teamSession: true, askerMatrixUserId: '@seeker:x' }
			}
		],
		[
			'an internal type that still names an advice seeker',
			{
				isGroup: true,
				item: { conversationType: 'INTERNAL_GROUP' },
				user: { username: 'robbe_aven_9676' }
			}
		],
		[
			'an unknown future type',
			{ isGroup: true, item: { conversationType: 'NEW' } }
		],
		['nothing at all', undefined]
	])('never offers it in %s', (_label, session) => {
		expect(
			canForwardFromConversation(session as any, { isConsultant: true })
		).toBe(false);
	});

	it('never offers it to an advice seeker, even in an internal room', () => {
		expect(
			canForwardFromConversation(
				{ isGroup: true, item: { conversationType: 'INTERNAL_GROUP' } },
				{ isConsultant: false }
			)
		).toBe(false);
	});

	it('never offers it in a side room of a case (team or supervision channel)', () => {
		expect(
			canForwardFromConversation(
				{ isGroup: true, item: { conversationType: 'INTERNAL_GROUP' } },
				{ isConsultant: true, isCaseSideRoom: true }
			)
		).toBe(false);
	});
});

describe('forwardTargetsFrom', () => {
	it('lists only internal group chats with a room, without the source room, by name', () => {
		const targets = forwardTargetsFrom(
			[
				internalChat(2, '!b:x', 'Zeta Team'),
				internalChat(1, '!a:x', 'Alpha Team'),
				internalChat(3, '!source:x'),
				{
					chat: {
						id: 4,
						topic: 'Gesprächskreis',
						matrixRoomId: '!c:x',
						conversationType: 'SELF_HELP'
					}
				},
				{
					session: {
						id: 5,
						matrixRoomId: '!d:x',
						conversationType: 'AGENCY_COUNSELLING'
					},
					user: { username: 'robbe' }
				},
				{
					session: {
						id: 6,
						matrixRoomId: '!e:x',
						teamSession: true
					}
				},
				{
					chat: {
						id: 7,
						topic: 'No room',
						conversationType: 'INTERNAL_GROUP'
					}
				}
			] as any,
			'!source:x'
		);
		expect(targets).toEqual([
			{ roomId: '!a:x', name: 'Alpha Team' },
			{ roomId: '!b:x', name: 'Zeta Team' }
		]);
	});

	it('lists a room once even when the list carries it twice', () => {
		expect(
			forwardTargetsFrom(
				[internalChat(1, '!a:x'), internalChat(1, '!a:x')] as any,
				'!z:x'
			)
		).toHaveLength(1);
	});
});
