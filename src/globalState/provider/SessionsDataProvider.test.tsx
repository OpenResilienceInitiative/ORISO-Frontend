// @vitest-environment oriso-jsdom
import { useContext } from 'react';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { conversationSessionListItem } from '../../test/fixtures/conversationPolicyFixtures';
import {
	type ListItemInterface,
	STATUS_ACTIVE,
	STATUS_ENQUIRY,
	STATUS_FINISHED
} from '../interfaces/SessionsDataInterface';
import {
	APPEND_ENQUIRY_PAGE,
	REMOVE_SESSIONS,
	SessionsDataContext,
	SessionsDataProvider,
	SET_SESSIONS,
	TOUCH_SESSION_ROOM,
	UPDATE_SESSIONS
} from './SessionsDataProvider';

afterEach(cleanup);

describe('room updates for a waiting live-chat guest', () => {
	const session = {
		...conversationSessionListItem('!guest:test').session,
		id: 7,
		status: STATUS_ENQUIRY,
		conversationType: 'LIVE_CHAT'
	} as const;
	const consultant = {
		consultantId: 'owner',
		username: 'owner',
		absent: false,
		absenceMessage: ''
	};
	const queuePresence = { asleep: true, secondsUntilRemoved: 700 };
	const update = (incoming: ListItemInterface, latePage = false) => {
		const { result } = renderHook(() => useContext(SessionsDataContext), {
			wrapper: SessionsDataProvider
		});
		act(() => {
			const appendPage = () =>
				result.current.dispatch({
					type: APPEND_ENQUIRY_PAGE,
					sessions: [{ session, queuePresence }]
				});
			appendPage();
			result.current.dispatch({
				type: UPDATE_SESSIONS,
				sessions: [incoming]
			});
			if (latePage) appendPage();
		});
		return result.current.sessions.find(
			(row) => row.session.id === incoming.session.id
		);
	};

	it('updates a group chat without replacing the session with the same ID', () => {
		const { result } = renderHook(() => useContext(SessionsDataContext), {
			wrapper: SessionsDataProvider
		});
		const chat = {
			chat: { id: session.id, matrixRoomId: '!group:test' }
		} as ListItemInterface;
		const changed = { ...chat, language: 'de' };
		act(() => {
			for (const row of [{ session, queuePresence }, chat, changed]) {
				result.current.dispatch({
					type: UPDATE_SESSIONS,
					sessions: [row]
				});
			}
		});
		expect(result.current.sessions).toEqual([
			{ session, queuePresence },
			changed
		]);
	});

	it.each([
		['session', false],
		['group chat', true]
	] as const)(
		'removes only the %s when both IDs are equal',
		(_label, isGroup) => {
			const { result } = renderHook(
				() => useContext(SessionsDataContext),
				{
					wrapper: SessionsDataProvider
				}
			);
			const group = {
				chat: { id: session.id, matrixRoomId: '!group:test' }
			} as ListItemInterface;
			const direct = { session, queuePresence };
			const [keep, remove] = isGroup ? [direct, group] : [group, direct];
			act(() => {
				result.current.dispatch({
					type: UPDATE_SESSIONS,
					sessions: [keep, remove]
				});
				result.current.dispatch({
					type: REMOVE_SESSIONS,
					ids: [session.id],
					isGroup
				});
			});
			expect(result.current.sessions).toEqual([keep]);
			act(() => {
				result.current.dispatch({
					type: REMOVE_SESSIONS,
					ids: [
						isGroup ? session.matrixRoomId : group.chat.matrixRoomId
					]
				});
			});
			expect(result.current.sessions).toEqual([]);
		}
	);

	it('changes only the message date in the current room, even when IDs overlap', () => {
		const { result } = renderHook(() => useContext(SessionsDataContext), {
			wrapper: SessionsDataProvider
		});
		const group = {
			chat: { id: session.id, matrixRoomId: '!group:test' },
			language: 'de'
		} as ListItemInterface;
		const direct = { session, queuePresence };
		act(() => {
			result.current.dispatch({
				type: SET_SESSIONS,
				ready: true,
				sessions: [group, direct]
			});
			result.current.dispatch({
				type: TOUCH_SESSION_ROOM,
				roomId: group.chat.matrixRoomId,
				messageDate: 321
			});
		});
		expect(result.current.sessions[0]).toEqual({
			...group,
			chat: { ...group.chat, messageDate: 321 }
		});
		expect(result.current.sessions[1]).toBe(direct);
		expect(result.current.ready).toBe(true);
		const unchanged = result.current.sessions;
		act(() =>
			result.current.dispatch({
				type: TOUCH_SESSION_ROOM,
				roomId: '!gone:test',
				messageDate: 333
			})
		);
		expect(result.current.sessions).toBe(unchanged);
		act(() =>
			result.current.dispatch({
				type: TOUCH_SESSION_ROOM,
				roomId: session.matrixRoomId,
				messageDate: 345
			})
		);
		expect(result.current.sessions[0]).toBe(unchanged[0]);
		expect(result.current.sessions[1]).toEqual({
			session: { ...session, messageDate: 345 },
			queuePresence
		});
	});

	it('keeps the presence that room lookups omit and updates the room fields', () => {
		const incoming = { session: { ...session, lastMessage: 'fixture' } };
		expect(update(incoming)).toEqual({
			...incoming,
			queuePresence
		});
	});

	it('ignores a late queue page after the room confirms assignment', () => {
		const incoming = { session, consultant };
		expect(update(incoming, true)).toEqual(incoming);
	});

	it.each([
		['another ID', { session: { ...session, id: 8 } }],
		[
			'assignment',
			{
				session,
				consultant: {
					...consultant,
					id: 'consultant',
					consultantId: ''
				}
			}
		],
		[
			'Matrix assignment',
			{ session: { ...session, consultantMatrixUserId: '@c:test' } }
		],
		['acceptance', { session: { ...session, status: STATUS_ACTIVE } }],
		['closure', { session: { ...session, status: STATUS_FINISHED } }],
		[
			'a different modality',
			{ session: { ...session, conversationType: 'AGENCY_COUNSELLING' } }
		],
		[
			'fresh presence',
			{
				session,
				queuePresence: { asleep: false, secondsUntilRemoved: 900 }
			}
		]
	] as const)(
		'does not reapply the previous presence after %s',
		(_label, incoming) => {
			expect(update(incoming)).toEqual(incoming);
		}
	);
});
