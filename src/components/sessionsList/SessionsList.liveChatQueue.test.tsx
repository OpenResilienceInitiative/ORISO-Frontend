// @vitest-environment oriso-jsdom
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { SessionsList } from './SessionsList';
import {
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SessionsDataProvider } from '../../globalState/provider/SessionsDataProvider';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { messageEventEmitter } from '../../services/messageEventEmitter';

const getList = vi.hoisted(() => vi.fn());
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api')>()),
	apiGetConsultantSessionList: getList
}));
// Unmocked, these hit the network and settle after jsdom teardown
// (CI: unhandled "window is not defined" from requestCollector).
vi.mock('../../api/apiUserDrafts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiUserDrafts')>()),
	apiGetUserDrafts: () =>
		Promise.resolve({ items: [], page: 0, perPage: 200 })
}));
vi.mock('../../api/apiSetLiveChatAvailability', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiSetLiveChatAvailability')
	>()),
	apiGetLiveChatAvailability: () => Promise.resolve(false)
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../sessionsListItem/SessionListItemComponent', async () => {
	const { ActiveSessionContext } = await import('../../globalState');
	return {
		SessionListItemComponent: () => {
			const { activeSession } = React.useContext(ActiveSessionContext);
			return <span>{`row${activeSession?.item?.id}`}</span>;
		}
	};
});
vi.mock('../../globalState', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../globalState')>()),
	useTenant: () => ({})
}));
vi.mock('./SessionsListToolbar', async (importOriginal) => ({
	...(await importOriginal<typeof import('./SessionsListToolbar')>()),
	SessionsListToolbar: ({ onChipToggle }) => (
		<button onClick={() => onChipToggle('liveChat')}>Live chat</button>
	)
}));
vi.mock('../displayFilter', async (importOriginal) => ({
	...(await importOriginal<typeof import('../displayFilter')>()),
	DisplayFilterDialog: () => null
}));
afterEach(() => cleanup());

/*
 * Staging demo, Dec 2026: with several guests in the live chat, the
 * counsellor could not get rid of a finished chat, and running live chats
 * vanished when the next guest came in. The UserService keeps finished
 * sessions (DONE) in "Meine Gespräche", newest first, and a live refresh
 * replaced every loaded page with page one.
 */
const liveChat = (id: number, status: number) => ({
	session: {
		id,
		matrixRoomId: `!live${id}:x`,
		status,
		registrationType: 'ANONYMOUS',
		createDate: '2026-12-03T10:00:00Z'
	},
	user: { username: `guest${id}` },
	consultant: { id: 'c1' }
});

let latestSessions: any[] = [];
const SessionsProbe = () => {
	const { sessions } = React.useContext(SessionsDataContext);
	latestSessions = sessions;
	return null;
};

function renderOwnConversations(path = '/sessions/consultant/sessionView') {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<UserDataContext.Provider
				value={
					{
						userData: { userId: 'c1', userRoles: ['consultant'] },
						setUserData: vi.fn()
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={
						{
							type: SESSION_LIST_TYPES.MY_SESSION,
							path: '/sessions/consultant/sessionView'
						} as any
					}
				>
					<SessionsDataProvider>
						<SessionsProbe />
						<SessionsList
							defaultLanguage="de"
							sessionTypes={[] as any}
						/>
					</SessionsDataProvider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
}

it('loads past finished live chats and keeps every loaded page on a live refresh', async () => {
	getList.mockReset();
	latestSessions = [];
	const finished = Array.from({ length: 15 }, (_, i) => liveChat(100 + i, 3));
	const running = [liveChat(201, 2), liveChat(202, 2)];
	getList.mockImplementation(({ offset = 0, count = 15 }) =>
		Promise.resolve({
			sessions: [...finished, ...running].slice(offset, offset + count),
			total: finished.length + running.length
		})
	);

	renderOwnConversations();

	// Page one holds only finished live chats: the list pages on by itself
	// to the running ones instead of showing nothing.
	await waitFor(() =>
		expect(getList.mock.calls.some(([args]) => args.offset === 15)).toBe(
			true
		)
	);
	await waitFor(() =>
		expect(latestSessions.map((s) => s.session.id)).toEqual(
			expect.arrayContaining([201, 202])
		)
	);

	// The next guest arrives / a chat is ended: the refresh reloads both
	// pages, so the running live chats on page two stay.
	getList.mockClear();
	act(() => messageEventEmitter.emit({ refreshSessionList: true }));
	await waitFor(() => expect(getList).toHaveBeenCalled());
	expect(getList.mock.calls[0][0]).toMatchObject({ offset: 0, count: 30 });
	await waitFor(() =>
		expect(latestSessions.map((s) => s.session.id)).toEqual(
			expect.arrayContaining([201, 202])
		)
	);
});

it('puts finished live chats in the archive tab, not in the own conversations', async () => {
	getList.mockReset();
	latestSessions = [];
	getList.mockResolvedValue({
		sessions: [liveChat(301, 3), liveChat(401, 2)],
		total: 2
	});

	const own = renderOwnConversations();
	await waitFor(() => expect(own.container.textContent).toContain('row401'));
	expect(own.container.textContent).not.toContain('row301');
	cleanup();

	getList.mockResolvedValue({ sessions: [liveChat(301, 3)], total: 1 });
	const archive = renderOwnConversations(
		'/sessions/consultant/sessionView?sessionListTab=archive'
	);
	await waitFor(() =>
		expect(archive.container.textContent).toContain('row301')
	);
});
