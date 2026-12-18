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
	SessionsDataContext,
	SessionsDataProvider,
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
