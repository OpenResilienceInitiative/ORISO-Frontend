// @vitest-environment oriso-jsdom
/**
 * Frank, 11 Dec 2026: an ended (status 3) or archived (status 4) live chat is
 * read-only. The thread panel's timeline must not offer reactions there
 * either: a reaction is a send into the client room, like a reply. Nor does
 * it offer a passage blur or its lifting, for the same reason.
 */
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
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

/* The thread's passage layer; it shares the main timeline's blur handlers. */
const passageLayers = vi.hoisted(() => new Map<string, any>());
vi.mock('../selectionReply/PanelSelectionReply', () => ({
	PanelSelectionReply: ({ children, ...props }: any) => {
		passageLayers.set('thread', props);
		return <>{children}</>;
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
	MessageSubmitInterfaceComponent: () => <div data-testid="composer" />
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
		markRoomAsRead: vi.fn(() => Promise.resolve())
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

const renderThread = (status: number) =>
	render(
		<MemoryRouter initialEntries={['/?channel=thread:%24root']}>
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
									activeSession: liveChat(status),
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
							/>
						</ActiveSessionContext.Provider>
					</SessionTypeContext.Provider>
				</UserDataContext.Provider>
			</NotificationsContext.Provider>
		</MemoryRouter>
	);

describe('SessionItemComponent — reactions in a live chat thread', () => {
	beforeEach(() => {
		sessionStorage.clear();
		timelines.clear();
		passageLayers.clear();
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

// A blur and its lifting are events in the client room, like a reply: an
// ended or archived live chat takes neither (also when the "chat ended"
// notice made it read-only while open).
describe('SessionItemComponent — passage blur in a live chat', () => {
	beforeEach(() => {
		sessionStorage.clear();
		timelines.clear();
		passageLayers.clear();
		Element.prototype.scrollTo = () => undefined;
	});

	afterEach(() => {
		cleanup();
		vi.clearAllMocks();
	});

	it('lets the counsellor blur and lift a blur in a running live chat', async () => {
		renderThread(2);
		await act(async () => undefined);

		const thread = passageLayers.get('thread');
		expect(thread?.onBlurPassage).toBeTypeOf('function');
		expect(thread?.onRemoveBlur).toBeTypeOf('function');
	});

	it.each([
		['ended', 3],
		['archived', 4]
	])(
		'offers no blur and no lifting in an %s live chat (status %i)',
		async (_label, status) => {
			renderThread(status);
			await act(async () => undefined);

			const thread = passageLayers.get('thread');
			expect(thread).toBeDefined();
			expect(thread.onBlurPassage).toBeUndefined();
			expect(thread.onRemoveBlur).toBeUndefined();
		}
	);
});
