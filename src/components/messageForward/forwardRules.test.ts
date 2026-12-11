import { describe, expect, it } from 'vite-plus/test';
import { canForwardFromConversation, forwardTargetsFrom } from './forwardRules';

const internalChat = (
	id: number,
	roomId: string,
	topic = `Team ${id}`,
	extra: Record<string, unknown> = {}
) => ({
	chat: {
		id,
		topic,
		matrixRoomId: roomId,
		conversationType: 'INTERNAL_GROUP',
		subscribed: true,
		active: true,
		...extra
	}
});

const counsellor = { isConsultant: true };

describe('canForwardFromConversation (P1 v2.0.21, Frank: a seeker message never leaves the case)', () => {
	it('offers forwarding to a counsellor in a chat stamped INTERNAL_GROUP', () => {
		expect(
			canForwardFromConversation(
				{ isGroup: true, item: { conversationType: 'INTERNAL_GROUP' } },
				counsellor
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
			'a group chat without a stamped type (the heuristic would say internal)',
			{ isGroup: true, item: { repetitive: false } }
		],
		[
			'a legacy team session',
			{ item: { teamSession: true, askerMatrixUserId: '@seeker:x' } }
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
			'an internal type with an asker id',
			{
				isGroup: true,
				item: {
					conversationType: 'INTERNAL_GROUP',
					askerMatrixUserId: '@seeker:x'
				}
			}
		],
		[
			'an unknown future type',
			{ isGroup: true, item: { conversationType: 'NEW' } }
		],
		['nothing at all', undefined]
	])('never offers it in %s', (_label, session) => {
		expect(canForwardFromConversation(session as any, counsellor)).toBe(
			false
		);
	});

	it('never offers it to an advice seeker, even in an internal room', () => {
		expect(
			canForwardFromConversation(
				{ isGroup: true, item: { conversationType: 'INTERNAL_GROUP' } },
				{ isConsultant: false }
			)
		).toBe(false);
	});
});

describe('forwardTargetsFrom', () => {
	it('lists only joined, active internal group chats, without the source room, by name', () => {
		const targets = forwardTargetsFrom(
			[
				internalChat(2, '!b:x', 'Zeta Team'),
				internalChat(1, '!a:x', 'Alpha Team'),
				internalChat(3, '!source:x'),
				internalChat(8, '!notjoined:x', 'Fremdes Team', {
					subscribed: false
				}),
				internalChat(9, '!inactive:x', 'Altes Team', { active: false }),
				internalChat(10, '!untyped:x', 'Ohne Typ', {
					conversationType: undefined
				}),
				{
					...internalChat(11, '!withsession:x', 'Mit Fall'),
					session: { id: 11, matrixRoomId: '!withsession:x' }
				},
				{
					chat: {
						id: 4,
						topic: 'Gesprächskreis',
						matrixRoomId: '!c:x',
						conversationType: 'SELF_HELP',
						subscribed: true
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
					chat: {
						id: 7,
						topic: 'No room',
						conversationType: 'INTERNAL_GROUP',
						subscribed: true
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
