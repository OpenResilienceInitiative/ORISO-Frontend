// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import type { NotificationFeedItem } from '../../../globalState/provider/NotificationsProvider';
import {
	forgetKnockBlocks,
	rememberKnockBlock
} from '../knockFallback/knockFallback';
import {
	isQuietRepeatKnock,
	waitingConversations,
	WAITING_GUEST_WINDOW_MS
} from './waitingGuests';

const NOW = Date.parse('2026-11-25T13:00:00Z');

const entry = (
	sessionId: number,
	minutesAgo: number,
	overrides: Partial<NotificationFeedItem> = {}
): NotificationFeedItem =>
	({
		id: `${sessionId}-${minutesAgo}`,
		type: 'info',
		title: '',
		text: '',
		eventType: 'call.knock.requested',
		createdAt: new Date(NOW - minutesAgo * 60_000).toISOString(),
		category: 'system',
		actionPath: `/sessions/consultant/sessionView/!room${sessionId}:oriso/${sessionId}`,
		params: {
			sessionId,
			roomRef: `!room${sessionId}:oriso`,
			medium: 'VIDEO'
		},
		...overrides
	}) as unknown as NotificationFeedItem;

describe('waitingConversations', () => {
	it('names the conversation, its room, the medium and where it opens', () => {
		expect(waitingConversations([entry(294, 1)], NOW)).toEqual([
			{
				sessionId: 294,
				roomId: '!room294:oriso',
				isVideo: true,
				path: '/sessions/consultant/sessionView/!room294:oriso/294'
			}
		]);
	});

	it('counts an entry the counsellor already read: reading lets nobody in', () => {
		const read = entry(294, 1, { readAt: '2026-11-25T12:59:30Z' });
		expect(waitingConversations([read], NOW)).toHaveLength(1);
	});

	it('lists the conversation waiting longest first, each once', () => {
		const list = waitingConversations(
			[entry(2, 3), entry(1, 30), entry(1, 50), entry(3, 10)],
			NOW
		);
		// Conversation 1 knocked again 30 minutes ago: that entry counts.
		expect(list.map((c) => c.sessionId)).toEqual([1, 3, 2]);
	});

	it('leaves out other events, old entries and entries without a room', () => {
		const old = entry(5, WAITING_GUEST_WINDOW_MS / 60_000 + 1);
		const other = entry(6, 1, { eventType: 'call.ended' });
		const roomless = entry(7, 1, {
			params: { sessionId: 7, medium: 'AUDIO' }
		} as Partial<NotificationFeedItem>);
		expect(waitingConversations([old, other, roomless], NOW)).toEqual([]);
	});

	it('reads an audio knock as an audio call', () => {
		const audio = entry(8, 1, {
			params: { sessionId: 8, roomRef: '!a:oriso', medium: 'AUDIO' }
		} as Partial<NotificationFeedItem>);
		expect(waitingConversations([audio], NOW)[0].isVideo).toBe(false);
	});

	it("keeps every conversation: who waits is the server's answer", () => {
		// Six conversations knocked today. Five may be long answered, which
		// the entries cannot tell — so none is cut off, old or new.
		const six = Array.from({ length: 6 }, (_, index) =>
			entry(index + 1, 110 - index * 10)
		);
		expect(
			waitingConversations(six, NOW).map(({ sessionId }) => sessionId)
		).toEqual([1, 2, 3, 4, 5, 6]);
	});
});

describe('isQuietRepeatKnock: the feed does not ring while the counsellor blocks a conversation (B14)', () => {
	const COUNSELLOR = '@berater:oriso';
	const UNTIL = NOW + 30 * 60_000;
	beforeEach(() => forgetKnockBlocks());

	it('stays silent for the conversation this counsellor blocked', () => {
		rememberKnockBlock(COUNSELLOR, 294, UNTIL, NOW - 60_000);
		expect(isQuietRepeatKnock(entry(294, 0), COUNSELLOR, NOW)).toBe(true);
	});

	it('also when the entry names the conversation only at the top level (sourceSessionId)', () => {
		rememberKnockBlock(COUNSELLOR, 294, UNTIL, NOW - 60_000);
		const topLevel = entry(294, 0, {
			sourceSessionId: 294,
			params: { roomRef: '!room294:oriso' }
		});
		expect(isQuietRepeatKnock(topLevel, COUNSELLOR, NOW)).toBe(true);
	});

	it('also when the entry names the conversation only as params.sourceSessionId (normalised feed, CodeRabbit review)', () => {
		rememberKnockBlock(COUNSELLOR, 294, UNTIL, NOW - 60_000);
		const nested = entry(294, 0, {
			sourceSessionId: undefined,
			params: { sourceSessionId: 294, roomRef: '!room294:oriso' }
		});
		expect(isQuietRepeatKnock(nested, COUNSELLOR, NOW)).toBe(true);
	});

	it('rings for other conversations, other events and once the block ends', () => {
		rememberKnockBlock(COUNSELLOR, 294, UNTIL, NOW - 60_000);
		expect(isQuietRepeatKnock(entry(295, 0), COUNSELLOR, NOW)).toBe(false);
		expect(
			isQuietRepeatKnock(
				entry(294, 0, { eventType: 'call.invited' }),
				COUNSELLOR,
				NOW
			)
		).toBe(false);
		expect(isQuietRepeatKnock(entry(294, 0), COUNSELLOR, UNTIL + 1)).toBe(
			false
		);
	});
});
