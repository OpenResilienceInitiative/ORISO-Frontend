// @vitest-environment oriso-jsdom
import { DELETED_ASKER_ARCHIVED_EVENT } from './deletedAskerPath';
import React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
	act
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
	E2EEContext,
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { ListItemInterface, STATUS_ACTIVE } from '../../globalState/interfaces';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { SessionsList } from './SessionsList';

const getList = vi.hoisted(() => vi.fn());
const getDeletedAskers = vi.hoisted(() => vi.fn(async () => []));
vi.mock('../../api/apiGetDeletedAskerSessions', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiGetDeletedAskerSessions')
	>()),
	apiGetDeletedAskerSessions: getDeletedAskers
}));
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api')>()),
	apiGetConsultantSessionList: getList,
	apiGetCaseHandoverCandidates: async () => ({ sessions: [], total: 0 })
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: async () => ({ sessions: [] })
}));
vi.mock('../../api/apiUserDrafts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiUserDrafts')>()),
	apiGetUserDrafts: async () => ({ items: [], page: 0, perPage: 200 })
}));
vi.mock('../../api/apiSetLiveChatAvailability', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiSetLiveChatAvailability')
	>()),
	apiGetLiveChatAvailability: async () => false
}));
vi.mock('../../globalState', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../globalState')>()),
	useTenant: () => ({}),
	useConsultingType: () => ({ registration: { autoSelectPostcode: false } }),
	useTopic: () => null
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ key: null, keyID: null, encrypted: false, ready: true })
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

const consultant = {
	id: 'counsellor-1',
	consultantId: 'counsellor-1',
	username: 'counsellor',
	displayName: 'Counsellor',
	absent: false,
	absenceMessage: ''
};
const makeCase = (
	id: number,
	username: string,
	messageDate: number
): ListItemInterface => ({
	consultant,
	user: { username, displayName: username, sessionData: {} },
	agency: { id: 9, name: 'Test agency' } as any,
	session: {
		id,
		conversationType: 'AGENCY_COUNSELLING',
		agencyId: 9,
		askerMatrixUserId: `@${username}:example.test`,
		consultingType: 1,
		matrixRoomId: `!case${id}:example.test`,
		status: STATUS_ACTIVE,
		messageDate,
		createDate: '2026-10-08T10:00:00Z',
		messagesRead: true,
		registrationType: 'REGISTERED',
		postcode: 12345,
		lastMessage: 'Test message',
		e2eLastMessage: null,
		attachment: null,
		videoCallMessageDTO: null,
		topic: { id: 3, name: 'Test topic', description: '' }
	}
});
const internalGroup: ListItemInterface = {
	consultant,
	agency: { id: 9, name: 'Test agency' } as any,
	chat: {
		id: 41,
		conversationType: 'INTERNAL_GROUP',
		matrixRoomId: '!internal41:example.test',
		topic: 'QA internal group',
		messageDate: 3,
		createdAt: '2026-10-08T10:00:00Z',
		active: true,
		subscribed: true,
		assignedAgencies: [],
		attachment: null,
		consultingType: 1,
		duration: 60,
		hintMessage: '',
		lastMessage: 'Test message',
		e2eLastMessage: null,
		messagesRead: true,
		moderators: [],
		repetitive: false,
		startDate: '2026-10-08',
		startTime: '10:00'
	}
};

const renderList = (
	sessions: ListItemInterface[],
	route: string,
	type: string = SESSION_LIST_TYPES.MY_SESSION
) =>
	render(
		<MemoryRouter initialEntries={[route]}>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'counsellor-1',
							userName: 'counsellor',
							userRoles: ['consultant'],
							grantedAuthorities: [
								'AUTHORIZATION_CONSULTANT_DEFAULT'
							],
							agencies: []
						}
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{
						type,
						path: route
					}}
				>
					<SessionsDataContext.Provider
						value={{ sessions, dispatch: vi.fn(), ready: true }}
					>
						<E2EEContext.Provider
							value={{
								key: null,
								reloadPrivateKey: () => {},
								isE2eeEnabled: false,
								e2EEReady: true
							}}
						>
							<LegalLinksContext.Provider value={[]}>
								<SessionsList
									defaultLanguage="de"
									sessionTypes={[] as any}
								/>
							</LegalLinksContext.Provider>
						</E2EEContext.Provider>
					</SessionsDataContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);

it('removes an internal group when search has no results after filtering colliding case and chat IDs', async () => {
	// A numeric case ID and a numeric group-chat ID belong to different namespaces.
	const sessions = [
		internalGroup,
		makeCase(41, 'First client', 2),
		makeCase(42, 'Second client', 1)
	];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(sessions, '/sessions/consultant/sessionView');
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	expect(screen.getByText('QA internal group')).toBeTruthy();
	expect(screen.getByText('First client')).toBeTruthy();
	expect(screen.getByText('Second client')).toBeTruthy();
	const search = screen.getByRole('searchbox');
	const list = view.container.querySelector<HTMLDivElement>(
		'.sessionsList__scrollContainer'
	)!;
	fireEvent.change(search, { target: { value: 'Second client' } });
	await waitFor(() => expect(screen.queryByText('First client')).toBeNull());
	expect(within(list).getByText('Second client')).toBeTruthy();
	expect(
		screen.queryByText('sessionList.toolbar.emptyFilterResult')
	).toBeNull();
	expect(list.querySelectorAll('.sessionsListItem')).toHaveLength(1);
	fireEvent.change(search, {
		target: { value: 'does not match any conversation' }
	});
	await screen.findByText('sessionList.toolbar.emptyFilterResult');
	expect(screen.queryByText('QA internal group')).toBeNull();
	expect(view.container.querySelectorAll('.sessionsListItem')).toHaveLength(
		0
	);
	fireEvent.change(search, { target: { value: '' } });
	expect(within(list).getByText('QA internal group')).toBeTruthy();
	expect(within(list).getByText('First client')).toBeTruthy();
	expect(within(list).getByText('Second client')).toBeTruthy();
	expect(list.querySelectorAll('.sessionsListItem')).toHaveLength(3);
	expect(
		screen.queryByText('sessionList.toolbar.emptyFilterResult')
	).toBeNull();
});

it('parts a deleted card from its active neighbouring group chat', async () => {
	// A placeholder the backend keeps after the hard deletion (FE#1159).
	getDeletedAskers.mockImplementation(async (_signal, options) =>
		options?.archived
			? []
			: [{ formerSessionId: 52, deletedAt: '2026-10-09T12:00:00Z' }]
	);
	const sessions = [internalGroup];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(
		sessions,
		'/sessions/consultant/sessionView/chat/41'
	);
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	await waitFor(() =>
		expect(
			view.container.querySelector(
				'[data-cy="sessions-list-deleted-asker-item"]'
			)
		).toBeTruthy()
	);
	const deletedCard = view.container.querySelector(
		'[data-cy="sessions-list-deleted-asker-item"]'
	);
	expect(deletedCard).toBeTruthy();
	expect(
		deletedCard?.classList.contains('sessionsListItem--beforeActive')
	).toBe(true);
	expect(deletedCard?.classList.contains('sessionsListItem--groupEnd')).toBe(
		true
	);
});

it('keeps a chat whose advice seeker deleted the account in the list while it waits for its deletion (FE#2974)', async () => {
	getDeletedAskers.mockImplementation(async () => []);
	const deleted = makeCase(53, 'Mia K.', Date.parse('2026-12-10T12:00:00Z'));
	deleted.user = { ...deleted.user, deleted: true };
	const sessions = [deleted];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(sessions, '/sessions/consultant/sessionView');
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	expect(await screen.findByText('Mia K.')).toBeTruthy();
	expect(
		view.container.querySelector(
			'[data-cy="sessions-list-deleted-asker-item"]'
		)
	).toBeNull();
});

it('takes a chat of a deleted account off the active list once the counsellor archived it (FE#2974)', async () => {
	// Archiving keeps a placeholder; the server still sends the chat until it
	// is purged.
	getDeletedAskers.mockImplementation(async (_signal, options) =>
		options?.archived
			? [{ formerSessionId: 53, deletedAt: '2026-12-10T12:00:00Z' }]
			: []
	);
	const archived = makeCase(53, 'Mia K.', Date.parse('2026-12-10T12:00:00Z'));
	archived.user = { ...archived.user, deleted: true };
	const waiting = makeCase(54, 'Ben T.', Date.parse('2026-12-10T11:00:00Z'));
	waiting.user = { ...waiting.user, deleted: true };
	const sessions = [archived, waiting];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(sessions, '/sessions/consultant/sessionView');
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	expect(await screen.findByText('Ben T.')).toBeTruthy();
	await waitFor(() => expect(screen.queryByText('Mia K.')).toBeNull());
});

it('keeps an archived chat off the active list when reloading the archive fails (FE#2974)', async () => {
	let fails = false;
	// Like the real call: a failure reads as "none" unless asked to throw.
	getDeletedAskers.mockImplementation(async (_signal, options) => {
		if (!options?.archived) return [];
		if (!fails) {
			return [{ formerSessionId: 53, deletedAt: '2026-12-10T12:00:00Z' }];
		}
		if (options.throwOnError) throw new Error('503');
		return [];
	});
	const archived = makeCase(53, 'Mia K.', Date.parse('2026-12-10T12:00:00Z'));
	archived.user = { ...archived.user, deleted: true };
	const other = makeCase(54, 'Ben T.', Date.parse('2026-12-10T11:00:00Z'));
	const sessions = [archived, other];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(sessions, '/sessions/consultant/sessionView');
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	await waitFor(() => expect(screen.queryByText('Mia K.')).toBeNull());

	fails = true;
	const calls = getDeletedAskers.mock.calls.length;
	await act(async () => {
		window.dispatchEvent(new Event(DELETED_ASKER_ARCHIVED_EVENT));
	});
	expect(getDeletedAskers.mock.calls.length).toBeGreaterThan(calls);

	expect(screen.getByText('Ben T.')).toBeTruthy();
	expect(screen.queryByText('Mia K.')).toBeNull();
});

it('keeps an unanswered enquiry of a deleted account out of "Anfragen" (FE#2974)', async () => {
	getDeletedAskers.mockImplementation(async () => []);
	const open = makeCase(54, 'Ben A.', Date.parse('2026-12-10T12:00:00Z'));
	const deleted = makeCase(55, 'Mia K.', Date.parse('2026-12-10T13:00:00Z'));
	open.consultant = undefined;
	deleted.consultant = undefined;
	deleted.user = { ...deleted.user, deleted: true };
	const sessions = [open, deleted];
	getList.mockResolvedValue({ sessions, total: sessions.length });
	const view = renderList(
		sessions,
		'/sessions/consultant/sessionPreview',
		SESSION_LIST_TYPES.ENQUIRY
	);
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	expect(await screen.findByText('Ben A.')).toBeTruthy();
	expect(screen.queryByText('Mia K.')).toBeNull();
});
