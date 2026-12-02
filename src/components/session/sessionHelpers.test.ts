// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	appendTeamArchivedNotice,
	buildSupervisionTimeline,
	CHAT_TYPE_GROUP_CHAT,
	CHAT_TYPE_SINGLE_CHAT,
	getChatItemForSession,
	getChatTypeForListItem,
	getSessionType,
	getViewPathForType,
	isGroupChat,
	isMyMessage,
	isSessionChat,
	isUserModerator,
	prepareMessages,
	SESSION_LIST_TYPES,
	SESSION_TYPE_ARCHIVED,
	SESSION_TYPE_ENQUIRY,
	SESSION_TYPE_GROUP,
	SESSION_TYPE_SESSION
} from './sessionHelpers';
import { parseMessagePrefixes } from '../message/messageConstants';
import {
	STATUS_EMPTY,
	STATUS_ARCHIVED,
	STATUS_ENQUIRY
} from '../../globalState/interfaces';
vi.mock('../../utils/encryptionHelpers', () => ({
	decodeUsername: vi.fn((name: string) => `decoded:${name}`)
}));

describe('sessionHelpers', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		localStorage.clear();
	});

	it('classifies enquiry, archived, normal, and group sessions', () => {
		expect(
			getSessionType({ session: { status: STATUS_EMPTY } } as any, 'me')
		).toBe(SESSION_TYPE_ENQUIRY);
		expect(
			getSessionType({ session: { status: STATUS_ENQUIRY } } as any, 'me')
		).toBe(SESSION_TYPE_ENQUIRY);
		expect(
			getSessionType(
				{ session: { status: STATUS_ARCHIVED } } as any,
				'me'
			)
		).toBe(SESSION_TYPE_ARCHIVED);
		expect(getSessionType({ session: { status: 2 } } as any, 'me')).toBe(
			SESSION_TYPE_SESSION
		);
		expect(
			getSessionType({ chat: { moderators: ['me'] } } as any, 'me')
		).toBe(SESSION_TYPE_GROUP);
	});

	it('resolves chat item and chat type from list items', () => {
		const sessionItem = { session: { id: 1, askerMatrixUserId: 'user-1' } };
		const groupItem = { chat: { id: 2, moderators: ['mod-1'] } };

		expect(getChatTypeForListItem(sessionItem as any)).toBe(
			CHAT_TYPE_SINGLE_CHAT
		);
		expect(getChatTypeForListItem(groupItem as any)).toBe(
			CHAT_TYPE_GROUP_CHAT
		);
		expect(getChatItemForSession(sessionItem as any)).toBe(
			sessionItem.session
		);
		expect(getChatItemForSession(groupItem as any)).toBe(groupItem.chat);
		expect(isSessionChat(sessionItem.session as any)).toBe(true);
		expect(isGroupChat(groupItem.chat as any)).toBe(true);
	});

	it('maps session list types to their route view names', () => {
		expect(getViewPathForType(SESSION_LIST_TYPES.ENQUIRY)).toBe(
			'sessionPreview'
		);
		expect(getViewPathForType(SESSION_LIST_TYPES.MY_SESSION)).toBe(
			'sessionView'
		);
	});

	it('marks the logged-in user message and group moderator', () => {
		localStorage.setItem(
			'matrix_user_id',
			'@matrix-user:matrix.example.test'
		);

		expect(isMyMessage('@matrix-user:matrix.example.test')).toBe(true);
		expect(isMyMessage('another-user')).toBe(false);
		expect(
			isUserModerator({
				chatItem: { moderators: ['@moderator:matrix.example.test'] },
				matrixUserId: '@moderator:matrix.example.test'
			})
		).toBe(true);
	});

	it('preserves the durable call identity and lifecycle for the message renderer', () => {
		const callLifecycle = {
			callId: 'call-one',
			roomRef: '!conversation:example',
			callRoomId: '!media:example',
			state: 'ended' as const,
			callType: 'video' as const,
			participants: [],
			durationSeconds: 42
		};
		const prepared = prepareMessages([
			{
				_id: '$call-root',
				msg: 'video call ended',
				ts: '2026-09-11T09:00:00.000Z',
				u: { _id: '@caller:example', username: 'Caller', name: null },
				rid: '!conversation:example',
				callLifecycle
			}
		]);
		expect(prepared[0]).toMatchObject({ _id: '$call-root', callLifecycle });
	});

	it('prepares messages and keeps only one user-left system notification', () => {
		const messages = [
			{
				_id: 'message-1',
				msg: 'Hello',
				ts: '2026-06-29T09:00:00.000Z',
				u: { _id: 'user-1', username: 'user-one', name: 'User One' },
				unread: true
			},
			{
				_id: 'message-2',
				msg:
					'[SYSTEM_NOTIFICATION] ' +
					JSON.stringify({ type: 'USER_LEFT_CHAT' }),
				ts: '2026-06-29T09:01:00.000Z',
				u: { _id: 'system', username: 'system', name: null }
			},
			{
				_id: 'message-3',
				msg:
					'[SYSTEM_NOTIFICATION] ' +
					JSON.stringify({ type: 'USER_LEFT_CHAT' }),
				ts: '2026-06-29T09:02:00.000Z',
				u: { _id: 'system', username: 'system', name: null }
			},
			{
				_id: 'message-4',
				msg: 'Video started',
				ts: '2026-06-29T09:03:00.000Z',
				u: { _id: 'user-2', username: 'user-two', name: null },
				alias: { messageType: 'VIDEOCALL' }
			}
		];

		const prepared = prepareMessages(messages);

		expect(prepared.map((message) => message._id)).toEqual([
			'message-1',
			'message-2',
			'message-4'
		]);
		expect(prepared[0].displayName).toBe('decoded:User One');
		expect(prepared[2].isVideoActive).toBe(true);
		// Explicit chat date only (#564), localized to the default (de) locale —
		// relative days still use message.today etc.
		expect(prepared[0].messageDate).toEqual({
			str: null,
			date: '29. Juni 2026'
		});
		expect(prepared[1].messageDate).toEqual({ str: '', date: null });
	});

	it('carries the isEdited flag through to the prepared MessageItem (#435)', () => {
		const messages = [
			{
				_id: 'message-1',
				msg: 'korrigierte Nachricht',
				ts: '2026-06-29T09:00:00.000Z',
				u: { _id: 'user-1', username: 'user-one', name: 'User One' },
				isEdited: true
			},
			{
				_id: 'message-2',
				msg: 'unveränderte Nachricht',
				ts: '2026-06-29T09:01:00.000Z',
				u: { _id: 'user-1', username: 'user-one', name: 'User One' }
			}
		];

		const prepared = prepareMessages(messages);

		expect(prepared[0].isEdited).toBe(true);
		expect(prepared[1].isEdited).toBeFalsy();
	});

	describe('buildSupervisionTimeline (T7 system notice)', () => {
		const notice = {
			roomId: '!supervision:oriso.invalid',
			title: 'Supervision',
			description: 'Supervision durch Bettina B. ist aktiv.',
			askerMatrixUserId: '@asker:oriso.invalid'
		};
		const sideRoomMessage = (id: string, dateStr: string) => ({
			_id: id,
			message: 'Hallo',
			messageDate: { str: dateStr, date: null },
			messageTime: '1757100000000',
			displayName: 'Mona S.',
			username: 'mona.s@oriso.invalid',
			userId: '@mona:oriso.invalid',
			isNotRead: true,
			t: null,
			rid: notice.roomId
		});

		it('N-2: an empty side room still yields one fully shaped notice (no messageDate crash)', () => {
			const timeline = buildSupervisionTimeline([], notice);

			expect(timeline).toHaveLength(1);
			const [item] = timeline;
			expect(item._id).toBe('$supervision-system-notice');
			// `MessageItemComponent` reads `messageDate.str` unguarded —
			// an undefined date sent both roles to the error page (N-2).
			expect(item.messageDate).toEqual({ str: '', date: null });
			expect(item.rid).toBe(notice.roomId);
			expect(item.userId).toBe('@system:oriso');
			expect(item.isNotRead).toBe(false);
			expect(item.askerMatrixUserId).toBe(notice.askerMatrixUserId);
			// T49: the `type` routes the notice onto the Carimat organism in
			// `MessageItemComponent` (same card as the main chat's
			// Erstantwort), never onto the generic system-notification chrome.
			expect(item.message).toBe(
				`[SYSTEM_NOTIFICATION]${JSON.stringify({
					type: 'SUPERVISION_NOTICE',
					title: notice.title,
					description: notice.description
				})}`
			);
		});

		it('carries the side-chat kind so the notice can offer "Nicht mehr einblenden"', () => {
			const [item] = buildSupervisionTimeline([], {
				...notice,
				dismissKind: 'team'
			});
			const parsed = parseMessagePrefixes(item.message);

			expect(parsed.systemNotificationDismissKind).toBe('team');
			expect(parsed.systemNotificationType).toBe('SUPERVISION_NOTICE');
		});

		it('drops the notice once dismissed, and the first message keeps its day pill', () => {
			const first = sideRoomMessage('$s1', 'message.today');
			const timeline = buildSupervisionTimeline([first], {
				...notice,
				dismissKind: 'supervision',
				dismissed: true
			});

			expect(timeline.map((m) => m._id)).toEqual(['$s1']);
			expect(timeline[0].messageDate.str).toBe('message.today');
			expect(
				buildSupervisionTimeline([], { ...notice, dismissed: true })
			).toEqual([]);
		});

		it('treats a missing list like an empty one', () => {
			expect(buildSupervisionTimeline(undefined, notice)).toHaveLength(1);
			expect(buildSupervisionTimeline(null, notice)).toHaveLength(1);
		});

		it('moves the day pill onto the notice instead of drawing it twice', () => {
			const first = sideRoomMessage('$s1', 'message.today');
			const second = sideRoomMessage('$s2', '');
			const timeline = buildSupervisionTimeline([first, second], notice);

			expect(timeline.map((m) => m._id)).toEqual([
				'$supervision-system-notice',
				'$s1',
				'$s2'
			]);
			expect(timeline[0].messageDate).toEqual({
				str: 'message.today',
				date: null
			});
			expect(timeline[0].messageTime).toBe(first.messageTime);
			expect(timeline[1].messageDate).toEqual({ str: '', date: null });
			expect(timeline[1].message).toBe('Hallo');
			expect(timeline[2]).toBe(second);
			// The notice never inherits the first message's unread flag.
			expect(timeline[0].isNotRead).toBe(false);
		});
	});
	describe('appendTeamArchivedNotice (Frank, 01.12.)', () => {
		const roomId = '!team:oriso.invalid';
		const teamMessage = {
			_id: '$t1',
			message: 'Hallo Team',
			messageDate: { str: 'message.today', date: null },
			messageTime: '1795000000000',
			displayName: 'Herb P.',
			username: 'herb@oriso.invalid',
			userId: '@herb:oriso.invalid',
			isNotRead: false,
			t: null,
			rid: roomId
		};

		it('ends the room with the platform info card at the archive time', () => {
			const timeline = appendTeamArchivedNotice([teamMessage as any], {
				roomId,
				archiveDate: '2026-11-24T07:49:25'
			});

			expect(timeline).toHaveLength(2);
			const notice = timeline[1];
			expect(notice._id).toBe('$team-archived-notice');
			expect(notice.t).toBe('team-archived');
			expect(notice.rid).toBe(roomId);
			expect(notice.isNotRead).toBe(false);
			expect(notice.messageTime).toBe(
				String(new Date('2026-11-24T07:49:25').getTime())
			);
			expect(notice.teamArchiveDate).toBe('2026-11-24T07:49:25');
		});

		it('falls back to just after the last message without a date', () => {
			const [, notice] = appendTeamArchivedNotice([teamMessage as any], {
				roomId
			});
			expect(notice.messageTime).toBe('1795000000001');
			// The ordering time is never passed off as the acceptance date.
			expect(notice.teamArchiveDate).toBeNull();
		});
	});
});
