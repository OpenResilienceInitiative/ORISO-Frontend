// @vitest-environment oriso-jsdom
/**
 * Frank, 11 Dec 2026: an ended (status 3) or archived (status 4) live chat is
 * read-only. The thread panel's timeline must not offer reactions there
 * either: a reaction is a send into the client room, like a reply.
 * Frank, 23 Dec 2026: the same for the chat of a direct-link guest whose
 * access expired, while its supervision and team rooms stay writable.
 */
import React from 'react';
import { render, act, cleanup, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { SessionItemComponent } from './SessionItemComponent';
import {
	ActiveSessionContext,
	NotificationsContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import { apiGetSessionSupervisors } from '../../api/apiGetSessionSupervisors';

const SESSION_ID = 4711;
const ROOM_ID = '!live-chat:matrix.oriso.org';

/* Every rendered MessageTimeline, keyed by its prefix ('' main, 'thread-'). */
const timelines = vi.hoisted(() => new Map<string, any>());
vi.mock('./MessageTimeline', () => ({
	MessageTimeline: (props: any) => {
		timelines.set(props.keyPrefix ?? '', props);
		return null;
	}
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, fallback?: unknown) =>
			typeof fallback === 'string' ? fallback : _key
	})
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT',
			CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			Boolean(userData?.grantedAuthorities?.includes(authority)),
		getContact: () => ({ username: 'Beraterin' }),
		useTenant: () => ({}),
		// Added when the side room's call controls landed: `SessionItemComponent`
		// asks the consulting type whether calls are allowed at all. This test
		// and that import came from two different branches and only met in the
		// merge, which is why it was green on either side alone.
		useConsultingType: () => null,
		NOTIFICATION_TYPE_INFO: 'INFO',
		NotificationsContext: ReactModule.createContext({
			addEventNotification: () => {}
		}),
		UserDataContext: ReactModule.createContext(null),
		SessionTypeContext: ReactModule.createContext(null),
		ActiveSessionContext: ReactModule.createContext(null),
		LocaleContext: ReactModule.createContext({ locale: 'de' })
	};
});

vi.mock('../../hooks/useMatrixRoomVersion', () => ({
	useMatrixRoomVersion: () => 0
}));
vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: undefined })
}));

vi.mock('../../globalState/provider/LegalLinksProvider', async () => {
	const ReactModule = await import('react');
	return { LegalLinksContext: ReactModule.createContext([]) };
});

/* Children that would drag in TipTap, MUI dialogs, Tone.js or the Matrix SDK.
   The companion host is the subject of the assertions, so it gets a testid. */
vi.mock('../pseudonym/breathingCompanion/BreathingCompanionHost', () => ({
	BreathingCompanionHost: () => <div data-testid="breathing-companion" />
}));

vi.mock('../pseudonym/WaitingQueueActionBar', () => ({
	WaitingQueueActionBar: ({ onOpenCalmCompanion }: any) => (
		<button type="button" onClick={onOpenCalmCompanion}>
			open-companion
		</button>
	)
}));

vi.mock('../pseudonym/PseudonymCard', () => ({
	PseudonymCard: () => <div data-testid="pseudonym-card" />
}));
vi.mock('../pseudonym/PrivacyMessageCard', () => ({
	PrivacyMessageCard: () => <div data-testid="privacy-card" />
}));
vi.mock('../pseudonym/PseudonymActionBar', () => ({
	PseudonymActionBar: () => <div data-testid="pseudonym-action-bar" />
}));
vi.mock('../pseudonym/AnonymousConsentGate', () => ({
	AnonymousConsentGate: () => <div data-testid="consent-gate" />
}));
vi.mock('../pseudonym/LeaveQueueDialog', () => ({
	LeaveQueueDialog: () => null
}));
vi.mock('../pseudonym/ConsultantAcceptedActionBar', () => ({
	ConsultantAcceptedActionBar: () => (
		<div data-testid="consultant-accepted-bar" />
	)
}));
vi.mock('../sessionHeader/SessionHeaderComponent', () => ({
	SessionHeaderComponent: () => <div data-testid="session-header" />
}));
vi.mock('./EncryptionBanner', () => ({
	EncryptionBanner: () => null
}));
vi.mock('./ThreadListPanel', () => ({
	ThreadListPanel: () => <div data-testid="thread-list" />
}));
vi.mock('./AcceptAssign', () => ({ AcceptAssign: () => null }));
vi.mock('../message/MessageItemComponent', () => ({
	MessageItemComponent: () => null
}));
vi.mock('../dragAndDropArea/DragAndDropArea', () => ({
	DragAndDropArea: ({ children }: any) => <div>{children}</div>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceComponent', () => ({
	MessageSubmitInterfaceComponent: ({ targetRoomId, threadRootId }: any) => (
		<div data-testid="composer">
			{targetRoomId ?? threadRootId ?? 'main'}
		</div>
	)
}));

vi.mock('../messageSubmitInterface/MessageSubmitErrorBoundary', () => ({
	MessageSubmitErrorBoundary: ({ children }: any) => <>{children}</>
}));
vi.mock('../messageSubmitInterface/messageSubmitInterfaceSkeleton', () => ({
	MessageSubmitInterfaceSkeleton: () => null
}));

vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({
		key: null,
		keyID: null,
		encrypted: false,
		subscriptionKeyLost: false,
		ready: true
	})
}));
vi.mock('../../hooks/useMatrixDecryptionFailures', () => ({
	useMatrixDecryptionFailures: () => new Set()
}));

vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		sendReaction: vi.fn(() => Promise.resolve()),
		removeReaction: vi.fn(() => Promise.resolve()),
		markRoomAsRead: vi.fn(() => Promise.resolve()),
		loadMatrixRoomMembers: vi.fn(() => Promise.resolve([])),
		onMatrixRoomMembers: vi.fn(() => () => undefined)
	}
}));

vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: vi.fn(() => Promise.resolve([]))
}));
vi.mock('../../api/apiGetAnonymousEnquiryDetails', () => ({
	apiGetAnonymousEnquiryDetails: vi.fn(() => new Promise(() => {}))
}));
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiMatrixSyncRegister', () => ({
	apiRegisterMatrixRoomForSync: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiPutSessionData', () => ({
	apiPutSessionData: vi.fn(() => Promise.resolve())
}));
vi.mock('../../api/apiGetUserData', () => ({
	apiGetUserData: vi.fn(() => Promise.resolve({}))
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: vi.fn(() => Promise.resolve()),
	TError: {}
}));

const counsellor = {
	userId: 'consultant-1',
	userName: 'beraterin',
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
	userRoles: ['CONSULTANT'],
	dataPrivacyConfirmation: null
} as any;

const liveChat = (status: number) =>
	({
		rid: ROOM_ID,
		isGroup: false,
		isSession: true,
		item: {
			id: SESSION_ID,
			matrixRoomId: ROOM_ID,
			status,
			registrationType: 'ANONYMOUS',
			active: true,
			subscribed: true
		},
		consultant: { id: 'consultant-1', username: 'beraterin' }
	}) as any;

/* A thread in the chat: its root, one reply. */
const threadMessages = [
	{
		_id: '$root',
		message: 'Ich weiss nicht weiter.',
		messageTime: '2026-12-11T09:00:00Z',
		userId: '@anon_7:matrix.oriso.org'
	},
	{
		_id: '$reply',
		message: 'Erzaehlen Sie gern mehr.',
		messageTime: '2026-12-11T09:05:00Z',
		threadRootEventId: '$root',
		userId: '@beraterin:matrix.oriso.org'
	}
] as any[];

const renderChat = (
	session: any,
	channel: string,
	itemProps: Record<string, any> = {}
) =>
	render(
		<MemoryRouter initialEntries={[`/?channel=${channel}`]}>
			<NotificationsContext.Provider
				value={{ addEventNotification: vi.fn() } as any}
			>
				<UserDataContext.Provider
					value={
						{ userData: counsellor, setUserData: vi.fn() } as any
					}
				>
					<SessionTypeContext.Provider
						value={{ type: SESSION_LIST_TYPES.MY_SESSION } as any}
					>
						<ActiveSessionContext.Provider
							value={
								{
									activeSession: session,
									reloadActiveSession: vi.fn()
								} as any
							}
						>
							<SessionItemComponent
								typingUsers={[]}
								bannedUsers={[]}
								messages={threadMessages}
								hasUserInitiatedStopOrLeaveRequest={{
									current: false
								}}
								{...itemProps}
							/>
						</ActiveSessionContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		</MemoryRouter>
	);

const renderThread = (status: number) =>
	renderChat(liveChat(status), 'thread:%24root');

describe('SessionItemComponent — reactions in a live chat thread', () => {
	beforeEach(() => {
		sessionStorage.clear();
		timelines.clear();
		// jsdom has no scrolling; the thread timeline scrolls on open.
		Element.prototype.scrollTo = () => undefined;
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('offers reactions in the thread of a running live chat', async () => {
		renderThread(2);
		await act(async () => undefined);

		const thread = timelines.get('thread-');
		expect(thread).toBeDefined();
		expect(thread.onReact).toBeTypeOf('function');
		expect(thread.onUnreact).toBeTypeOf('function');
	});

	it.each([
		['ended', 3],
		['archived', 4]
	])(
		'offers no reaction in the thread of an %s live chat (status %i)',
		async (_label, status) => {
			renderThread(status);
			await act(async () => undefined);

			const thread = timelines.get('thread-');
			expect(thread).toBeDefined();
			expect(thread.onReact).toBeUndefined();
			expect(thread.onUnreact).toBeUndefined();
			// Same rule as the main timeline.
			expect(timelines.get('')?.onReact).toBeUndefined();
		}
	);
});

describe('SessionItemComponent — writing to a direct-link guest', () => {
	const SUPERVISION_ROOM = '!supervision:matrix.oriso.org';
	const TEAM_ROOM = '!team:matrix.oriso.org';
	const guestChat = (expired: boolean) => {
		const chat = liveChat(2);
		return {
			...chat,
			item: { ...chat.item, registrationType: 'REGISTERED' },
			user: { deleted: expired, temporaryAccount: { deleted: expired } }
		};
	};
	const composers = () =>
		screen.queryAllByTestId('composer').map((node) => node.textContent);
	const MAIN_ACTIONS = [
		'onReplyDirect',
		'onEditDirect',
		'onDeleteDirect',
		'onReact',
		'onUnreact'
	] as const;

	beforeEach(() => {
		sessionStorage.clear();
		timelines.clear();
		Element.prototype.scrollTo = () => undefined;
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	// On this narrow screen a thread covers the conversation, so each is
	// opened on its own.
	it('offers every message action while the guest has access', async () => {
		renderChat(guestChat(false), '');
		await screen.findByTestId('composer');

		const main = timelines.get('');
		MAIN_ACTIONS.forEach((action) =>
			expect(main[action], action).toBeTypeOf('function')
		);
		expect(main.canReplyInThread).toBe(true);
		expect(composers()).toEqual(['main']);
	});

	it('offers no reply, edit, delete, reaction or thread answer once the access expired', async () => {
		renderChat(guestChat(true), '');
		await act(async () => undefined);

		const main = timelines.get('');
		expect(main.messages).toHaveLength(2);
		MAIN_ACTIONS.forEach((action) =>
			expect(main[action], action).toBeUndefined()
		);
		expect(main.canReplyInThread).toBe(false);
		expect(composers()).toEqual([]);
	});

	it('takes answers and reactions in a thread while the guest has access', async () => {
		renderChat(guestChat(false), 'thread:%24root');
		await waitFor(() => expect(composers()).toContain('$root'));

		expect(timelines.get('thread-').onReact).toBeTypeOf('function');
	});

	it('keeps an open thread readable, without composer or reactions, once the access expired', async () => {
		renderChat(guestChat(true), 'thread:%24root');
		await act(async () => undefined);

		const thread = timelines.get('thread-');
		expect(thread.messages).toHaveLength(2);
		expect(thread.onReact).toBeUndefined();
		expect(thread.onUnreact).toBeUndefined();
		expect(composers()).toEqual([]);
	});

	it('keeps the supervision room writable', async () => {
		vi.mocked(apiGetSessionSupervisors).mockResolvedValueOnce([
			{
				supervisorConsultantId: 'supervisor-1',
				supervisorUsername: 'supervisor',
				matrixRoomId: SUPERVISION_ROOM
			}
		] as any);
		renderChat(guestChat(true), 'supervision', { supervisionMessages: [] });

		await screen.findByTestId('composer');
		expect(composers()).toEqual([SUPERVISION_ROOM]);
	});

	it('keeps the team room writable, deleting included', async () => {
		renderChat(guestChat(true), 'team', {
			teamRoomId: TEAM_ROOM,
			teamMessages: [],
			teamDiscussionStatus: 'OPEN',
			teamDiscussionResolved: true
		});

		await screen.findByTestId('composer');
		expect(composers()).toEqual([TEAM_ROOM]);
		expect(timelines.get('team-').onDeleteDirect).toBeTypeOf('function');
	});
});
