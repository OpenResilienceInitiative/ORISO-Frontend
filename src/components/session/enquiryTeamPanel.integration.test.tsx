// @vitest-environment oriso-jsdom
/**
 * Public enquiry UI boundary: real session, timeline, side panel and composer.
 * Only network APIs, the Matrix SDK client and browser rendering are substituted.
 * This proves composition and interaction, not pixel layout or encrypted access.
 */
import React from 'react';
import {
	render,
	screen,
	waitFor,
	cleanup,
	fireEvent,
	act
} from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { Context as ResponsiveContext } from 'react-responsive';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';
import { MatrixEvent } from 'matrix-js-sdk';
import { Editor } from '@tiptap/core';
import { SessionStream } from './SessionStream';
// Preload the real lazy composer during collection; interaction timers must not
// measure Vite's first compilation of this large module.
import '../messageSubmitInterface/messageSubmitInterfaceComponent';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import { getShownChannel } from './notificationActiveView';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import {
	ActiveSessionContext,
	UserDataContext,
	SessionTypeContext,
	ConsultantListContext,
	ConsultingTypesContext,
	TopicsContext,
	SessionsDataContext,
	ServerSettingsContext
} from '../../globalState';
import { NotificationsContext } from '../../globalState/provider/NotificationsProvider';
import { LocaleContext } from '../../globalState/context/LocaleContext';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { MatrixClientService } from '../../services/matrixClientService';
import { setMatrixClientServiceRef } from '../../services/matrixClientRegistry';
import { enterPracticeMode, exitPracticeMode } from '../../practice';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { chatTransportService } from '../../services/chatTransportService';
import { MATRIX_HISTORY_KEYS_IMPORTED_EVENT } from '../../services/matrixRoomHistoryKeyTransfer';
import { FETCH_ERRORS } from '../../api/fetchData';
import {
	setValueInCookie,
	deleteCookieByName
} from '../sessionCookie/accessSessionCookie';
import { setTenantSettings } from '../../utils/tenantSettingsHelper';

const activeViewPatch = vi.hoisted(() => vi.fn(async () => undefined));
const boundary = vi.hoisted(() => {
	Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
		configurable: true,
		value: () =>
			new Proxy(
				{},
				{
					get: (_target, key) =>
						key === 'measureText' ? () => ({ width: 0 }) : () => {}
				}
			)
	});
	process.env.REACT_APP_API_URL = 'http://localhost:9001';
	process.env.REACT_APP_KEYCLOAK_REALM = 'oriso';
	return {
		rooms: new Map<string, any>(),
		open: vi.fn(),
		close: vi.fn(),
		join: vi.fn(),
		getTeam: vi.fn(),
		getSupervisors: vi.fn(),
		sessionRoom: vi.fn(),
		fetch: vi.fn(),
		rejectEnquiry: vi.fn(),
		reload: vi.fn(),
		changeCase: null as ((id: number) => void) | null,
		changeRoom: null as ((matrixRoomId: string) => void) | null,
		client: null as any
	};
});
// jsdom has no layout, so the overlay's focus trap finds nothing tabbable.
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
vi.mock('../../api', async (original) => ({
	...(await original<any>()),
	apiRejectEnquiry: (...args: any[]) => boundary.rejectEnquiry(...args)
}));
vi.mock('../../services/browserMatrixSdkClient', () => ({
	createBrowserMatrixSdkClient: () => boundary.client
}));
// jsdom gives every node zero layout, so focus-trap sees no tabbable element
// and throws on activate (the delete confirmation is the first overlay here).
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
// Browser-only animation implementation has no canvas renderer in jsdom.
vi.mock('lottie-web', () => ({
	default: {
		loadAnimation: () => ({
			destroy() {},
			play() {},
			stop() {},
			addEventListener() {}
		})
	}
}));
vi.mock('../../api/apiTeamDiscussion', () => ({
	apiGetTeamDiscussion: (...args: any[]) => boundary.getTeam(...args),
	apiOpenTeamDiscussion: (...args: any[]) => boundary.open(...args),
	apiJoinTeamDiscussion: (...args: any[]) => boundary.join(...args),
	apiCloseTeamDiscussion: (...args: any[]) => boundary.close(...args)
}));
// The seeker is a normal account, not a temporary guest (404).
vi.mock('../../api/apiTemporaryAccount', () => ({
	apiGetTemporaryAccount: async () => null,
	apiPutMessageRetention: async () => 'saved'
}));
vi.mock('../../api/apiGetSessionSupervisors', () => ({
	apiGetSessionSupervisors: (...args: any[]) =>
		boundary.getSupervisors(...args)
}));
vi.mock('../../api/apiGetSupervisionHistory', () => ({
	apiGetSupervisionHistory: vi.fn(async () => [])
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomBySessionId: (...args: any[]) =>
		boundary.sessionRoom(...args),
	apiGetSessionRoomsByRoomIds: async () => ({ sessions: [] })
}));
vi.mock('../../api/apiSessionAppointments', () => ({
	apiGetSessionAppointments: async () => [],
	// ADR-042 §5: no history summary in these conversations.
	apiGetSessionAppointmentSummary: async () => ({
		lastAppointmentDate: null,
		appointmentCount: 0
	})
}));
// FE#2494: the supervisor's appointment pennant reads the own calendar.
vi.mock('../../api/apiCalendar', async (original) => ({
	...(await original<typeof import('../../api/apiCalendar')>()),
	apiGetCalendarEntries: async () => []
}));
vi.mock('../../api/apiDirectLinks', async (original) => ({
	...(await original<typeof import('../../api/apiDirectLinks')>()),
	apiGetOwnDirectLinks: async () => []
}));
// FE#2676: the header reads the owner's open handover offer.
vi.mock('../../api/apiCaseHandover', async (original) => ({
	...(await original<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverStatus: async () => null
}));
vi.mock('../../api/apiGetAgencyConsultantList', () => ({
	apiGetAgencyConsultantList: async () => [],
	fetchAgencyConsultantList: async () => [],
	apiGetTenantConsultantList: async () => []
}));
vi.mock('../../api/apiPatchNotificationActiveView', () => ({
	apiPatchNotificationActiveView: activeViewPatch
}));
vi.mock('../../api/apiMatrixSyncRegister', () => ({
	apiRegisterMatrixRoomForSync: async () => undefined
}));
vi.mock('../../api/apiPostError', () => ({
	apiPostError: async () => undefined,
	TError: {},
	ERROR_LEVEL_WARN: 'WARN'
}));
vi.mock('../../api/apiGetTenantTheming', () => ({
	apiGetTenantTheming: async () => ({
		settings: { featureTeamDiscussionEnabled: true }
	})
}));
vi.mock('../../api/apiUserDrafts', () => ({
	apiGetUserDraft: async () => null,
	apiUpsertUserDraft: async () => undefined,
	apiDeleteUserDraft: async () => undefined
}));
// FE#2974: the advice seeker's chat menu reads the deletion windows.
vi.mock('../../api/apiGetDeletionWindows', () => ({
	apiGetDeletionWindows: async () => ({
		sessionReadWindow: 'P14D',
		groupChatReadWindow: 'P14D'
	})
}));
vi.mock('../../utils/pseudonymGenerator', async (original) => ({
	...(await original<any>()),
	renderAvatarSvg: async () => '<svg xmlns="http://www.w3.org/2000/svg" />'
}));

const MAIN = '!enquiry:test';
const TEAM = '!team:test';
const SUPERVISION = '!supervision:test';
/** The case the open chat shows. */
const OPEN_SESSION_ID = 4711;
/** The case the open chat switches to (#2862 room-switch test). */
const NEXT_SESSION_ID = 4712;
const TEXT =
	'Meine vollständige Anfrage: ' +
	'Dieser Absatz erklärt meine Situation ausführlich. '.repeat(24) +
	'ENDE DER ORIGINALANFRAGE';
let service: MatrixClientService;
const translations = createInstance().use(initReactI18next);
const room = (roomId: string, timeline: MatrixEvent[]) => ({
	roomId,
	timeline,
	getMyMembership: () => 'join',
	getMembers: () => [],
	getJoinedMembers: () => [],
	getMember: () => null,
	getLiveTimeline: () => ({ getEvents: () => timeline }),
	currentState: { getStateEvents: () => null, maySendEvent: () => true },
	getUnreadNotificationCount: () => 0
});

beforeEach(async () => {
	vi.stubGlobal(
		'fetch',
		boundary.fetch.mockRejectedValue(
			new Error('Unexpected enquiry integration-test network request')
		)
	);
	await translations.init({
		lng: 'de',
		fallbackLng: 'de',
		resources: {
			de: {
				translation: {
					enquiry: {
						rejection: {
							action: 'Anfrage ablehnen',
							confirmTitle: 'Diese Anfrage ablehnen?',
							confirm: 'Anfrage ablehnen',
							cancel: 'Abbrechen',
							inProgress: 'Die Ablehnung wird abgeschlossen…',
							error: 'Die Ablehnung konnte noch nicht vollständig abgeschlossen werden. Bitte versuchen Sie es erneut.',
							conflict:
								'Die Anfrage hat sich geändert. Bitte laden Sie die aktuelle Ansicht.',
							closed: 'Diese Anfrage wurde abgelehnt.'
						}
					}
				}
			}
		},
		interpolation: { escapeValue: false }
	});
	localStorage.clear();
	sessionStorage.clear();
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		value: (query: string) => ({
			matches: query.includes('min-width'),
			media: query,
			addListener() {},
			removeListener() {},
			addEventListener() {},
			removeEventListener() {}
		})
	});
	window.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as any;
	HTMLElement.prototype.scrollIntoView = vi.fn();
	HTMLElement.prototype.scrollTo = vi.fn();
	// The delete confirmation is an Overlay: it needs the #overlay mount point
	// the app shell provides.
	if (!document.getElementById('overlay')) {
		const mount = document.createElement('div');
		mount.id = 'overlay';
		document.body.appendChild(mount);
	}
	boundary.rooms.clear();
	boundary.rooms.set(
		MAIN,
		room(MAIN, [
			new MatrixEvent({
				event_id: '$original',
				room_id: MAIN,
				sender: '@asker:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: { msgtype: 'm.text', body: TEXT }
			})
		])
	);
	boundary.rooms.set(TEAM, room(TEAM, []));
	boundary.client = {
		getAccountData: () => null,
		setAccountData: async () => {},
		getRoom: (id: string) => boundary.rooms.get(id),
		getRooms: () => [...boundary.rooms.values()],
		getUserId: () => '@consultant:test',
		getDeviceId: () => 'TEST',
		initRustCrypto: async () => {},
		startClient() {},
		stopClient() {},
		on() {},
		off() {},
		removeListener() {},
		removeAllListeners() {},
		getCrypto: () => undefined,
		getSyncState: () => 'PREPARED',
		sendReadReceipt: async () => {},
		setRoomReadMarkers: async () => {},
		isRoomEncrypted: () => false
	};
	boundary.open
		.mockReset()
		.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	boundary.getTeam.mockReset().mockResolvedValue(null);
	boundary.close.mockReset().mockResolvedValue(undefined);
	// The read-only join answers with what GET answered (US#1778).
	boundary.join
		.mockReset()
		.mockImplementation((id: number) => boundary.getTeam(id));
	boundary.getSupervisors.mockReset().mockResolvedValue([]);
	boundary.sessionRoom.mockReset().mockResolvedValue({ sessions: [] });
	boundary.fetch.mockClear();
	boundary.reload.mockReset();
	boundary.rejectEnquiry.mockReset().mockResolvedValue(undefined);
	setTenantSettings({
		featureTeamDiscussionEnabled: true,
		featureTeamDiscussionAfterAcceptEnabled: false
	} as any);
	service = new MatrixClientService();
	await service.initializeClient({
		userId: '@consultant:test',
		deviceId: 'TEST',
		accessToken: 'test',
		homeserverUrl: 'https://matrix.test'
	} as any);
	setMatrixClientServiceRef(service);
});
afterEach(() => {
	exitPracticeMode();
	cleanup();
	document.getElementById('overlay')?.remove();
	service?.stopAndCleanup();
	setMatrixClientServiceRef(null);
	expect(boundary.fetch).not.toHaveBeenCalled();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function RouteProbe() {
	return (
		<output data-testid="route">
			{useLocation().pathname + useLocation().search}
		</output>
	);
}
function openEnquiry(
	type: SESSION_LIST_TYPES = SESSION_LIST_TYPES.ENQUIRY,
	options: {
		status?: number;
		seeker?: boolean;
		reloadedStatus?: number;
		teamChannel?: boolean;
		threadChannel?: boolean;
		askerAlias?: string;
		consultantUsername?: string;
		threadRootId?: string;
		width?: number;
		supervisionChannel?: boolean;
		id?: number;
		registrationType?: string;
		conversationType?: string | null;
		agencyId?: number;
		assigned?: boolean;
		allowDeleting?: boolean;
		/** Owner the reload reports once the case has left the enquiry state. */
		reloadedConsultant?: string;
	} = {}
) {
	const status = options.status ?? 1;
	const activeSession = {
		isGroup: false,
		isSession: true,
		isEnquiry: status === 0 || status === 1,
		isEmptyEnquiry: status === 0,
		isNonEmptyEnquiry: status === 1,
		isRejected: status === 5,
		user: {
			username: 'Ratsuchende',
			userId: 'asker',
			displayName: options.askerAlias
		},
		...(options.assigned || options.consultantUsername
			? {
					consultant: {
						id: options.consultantUsername ?? 'colleague',
						consultantId: options.consultantUsername ?? 'colleague',
						username: options.consultantUsername ?? 'colleague'
					}
				}
			: {}),
		item: {
			id: options.id ?? OPEN_SESSION_ID,
			topic: {},
			matrixRoomId: MAIN,
			status,
			registrationType: options.registrationType ?? 'REGISTERED',
			active: true,
			agencyId: options.agencyId ?? 1,
			consultingType: 0,
			conversationType:
				'conversationType' in options
					? options.conversationType
					: 'AGENCY_COUNSELLING',
			askerMatrixUserId: '@asker:test'
		}
	};
	function LiveSession({ children }: { children: React.ReactNode }) {
		const [current, setCurrent] = React.useState(activeSession);
		boundary.changeCase = (id) =>
			setCurrent({
				...activeSession,
				item: { ...activeSession.item, id }
			});
		boundary.changeRoom = (matrixRoomId) =>
			setCurrent({
				...activeSession,
				item: {
					...activeSession.item,
					id: NEXT_SESSION_ID,
					matrixRoomId
				}
			});
		return (
			<ActiveSessionContext.Provider
				value={{
					activeSession: current as any,
					reloadActiveSession: () => {
						boundary.reload();
						const reloaded = options.reloadedStatus ?? 2;
						setCurrent({
							...activeSession,
							...(options.reloadedConsultant
								? {
										consultant: {
											id: options.reloadedConsultant,
											consultantId:
												options.reloadedConsultant,
											username: options.reloadedConsultant
										}
									}
								: {}),
							isEnquiry: false,
							isRejected: reloaded === 5,
							item: { ...activeSession.item, status: reloaded }
						});
					},
					readActiveSession: vi.fn()
				}}
			>
				{children}
			</ActiveSessionContext.Provider>
		);
	}
	const providers: [React.Context<any>, any][] = [
		[ResponsiveContext, { width: options.width ?? 1440 }],
		[
			UserDataContext,
			{
				userData: {
					userId: options.seeker ? 'asker' : 'consultant',
					userName: 'Beraterin',
					grantedAuthorities: [
						options.seeker
							? 'AUTHORIZATION_USER_DEFAULT'
							: 'AUTHORIZATION_CONSULTANT_DEFAULT'
					],
					agencies: [{ id: 1 }]
				},
				setUserData: vi.fn()
			}
		],
		[
			ActiveSessionContext,
			{
				activeSession,
				reloadActiveSession: vi.fn(),
				readActiveSession: vi.fn()
			}
		],
		[
			SessionTypeContext,
			{
				type,
				path: '/sessions/consultant/sessionPreview'
			}
		],
		[
			ConsultantListContext,
			{ consultantList: [], setConsultantList: vi.fn() }
		],
		[
			ServerSettingsContext,
			{
				getSetting: () =>
					options.allowDeleting ? { value: true } : undefined
			}
		],
		[SessionsDataContext, { sessionsData: {}, dispatch: vi.fn() }],
		[TopicsContext, { topics: [], setTopics: vi.fn() }],
		[
			ConsultingTypesContext,
			{
				consultingTypes: [{ id: 0, isVideoCallAllowed: false }],
				setConsultingTypes: vi.fn()
			}
		],
		[
			NotificationsContext,
			{
				notifications: [],
				notificationFeed: [],
				addEventNotification: vi.fn()
			}
		],
		[LocaleContext, { locale: 'de' }],
		[
			MatrixClientContext,
			{ matrixClientService: service, setMatrixClientService: vi.fn() }
		]
	];
	// Overlays portal into the app's #overlay host.
	if (!document.getElementById('overlay')) {
		const overlayHost = document.createElement('div');
		overlayHost.id = 'overlay';
		document.body.appendChild(overlayHost);
	}
	return render(
		<I18nextProvider i18n={translations}>
			<MemoryRouter
				initialEntries={[
					'/sessions/consultant/sessionPreview/4711' +
						(options.teamChannel
							? '?channel=team'
							: options.supervisionChannel
								? '?channel=supervision'
								: options.threadChannel
									? `?channel=thread:${encodeURIComponent(options.threadRootId ?? '$original')}`
									: '')
				]}
			>
				{providers.reduceRight(
					(child, [Context, value]) => (
						<Context.Provider value={value}>
							{child}
						</Context.Provider>
					),
					<ModalProvider>
						<LiveSession>
							<RouteProbe />
							<SessionStream
								readonly={false}
								bannedUsers={[]}
								checkMutedUserForThisSession={() => {}}
							/>
						</LiveSession>
					</ModalProvider>
				)}
			</MemoryRouter>
		</I18nextProvider>
	);
}

it('opens the enquiry with its complete original text and the shared team panel without accepting', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry();
	await waitFor(() => expect(boundary.open).toHaveBeenCalledWith(4711));
	await waitFor(
		() => expect(view.container.querySelector('.sidePanel')).not.toBeNull(),
		{ timeout: 15000 }
	);
	expect(
		view.container.querySelector('.chatStage__panel .sidePanel')
	).not.toBeNull();
	expect(
		view.container.querySelector('.chatStage__mainPane')?.textContent
	).toContain(TEXT);
	expect(
		screen.getByRole('button', { name: 'enquiry.acceptButton.known' })
	).toBeTruthy();
	expect(view.container.querySelector('.sidePanel')?.textContent).toContain(
		'chatStage.panel.team.empty.text'
	);
	expect(
		view.container.querySelector('.sidePanel')?.textContent
	).not.toContain('notifications.center.preview.empty');
}, 20000);

it.each([
	['a phone', 390, true],
	['a desktop', 1440, undefined]
])(
	'tells the server whether the panel hides the main chat on %s',
	async (_label, width, mainChatHidden) => {
		vi.spyOn(document, 'hasFocus').mockReturnValue(true);
		openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true, width });
		await waitFor(
			() =>
				expect(activeViewPatch).toHaveBeenLastCalledWith(
					expect.objectContaining({ active: true, mainChatHidden })
				),
			{ timeout: 15000 }
		);
	}
);

it('keeps typing announcements independent in the client and supervision composers', async () => {
	boundary.rooms.set(SUPERVISION, room(SUPERVISION, []));
	boundary.getSupervisors.mockResolvedValue([
		{
			supervisorConsultantId: 'supervisor',
			matrixRoomId: SUPERVISION
		}
	]);
	const sendTyping = vi
		.spyOn(chatTransportService, 'sendTyping')
		.mockResolvedValue(undefined);
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
		status: 2,
		consultantUsername: 'consultant',
		supervisionChannel: true
	});
	const getEditor = (pane: string) => {
		const textbox = view.container.querySelector(
			`${pane} [contenteditable="true"]`
		);
		if (
			!textbox ||
			!('editor' in textbox) ||
			!(textbox.editor instanceof Editor)
		) {
			throw new Error(`No shared editor in ${pane}`);
		}
		return textbox.editor;
	};
	const main = await waitFor(() => getEditor('.chatStage__mainPane'));
	const supervision = await waitFor(() => getEditor('.chatStage__panel'));

	act(() => supervision.commands.insertContent('Interner Entwurf'));
	expect(sendTyping.mock.calls).toEqual([[SUPERVISION, true]]);
	act(() => main.commands.insertContent('Nachricht an die Ratsuchende'));
	expect(sendTyping.mock.calls).toEqual([
		[SUPERVISION, true],
		[MAIN, true]
	]);
	act(() => supervision.commands.clearContent());
	await waitFor(() =>
		expect(sendTyping.mock.calls).toEqual([
			[SUPERVISION, true],
			[MAIN, true],
			[SUPERVISION, false]
		])
	);
	expect(main.getText()).toBe('Nachricht an die Ratsuchende');
	view.unmount();
	expect(sendTyping).toHaveBeenLastCalledWith(MAIN, false);
}, 20000);

it('reports a thread the card really shows, and not one only the URL asks for', async () => {
	vi.spyOn(document, 'hasFocus').mockReturnValue(true);
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		threadChannel: true
	});
	await waitFor(
		() =>
			expect(getShownChannel()).toEqual({
				kind: 'thread',
				rootId: '$original'
			}),
		{ timeout: 15000 }
	);
	expect(activeViewPatch).toHaveBeenLastCalledWith(
		expect.objectContaining({ active: true, threadRootId: '$original' })
	);
	view.unmount();
	expect(getShownChannel()).toBeNull();

	activeViewPatch.mockClear();
	openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		threadChannel: true,
		threadRootId: '$not-loaded'
	});
	await waitFor(
		() =>
			expect(activeViewPatch).toHaveBeenLastCalledWith(
				expect.objectContaining({ active: true, threadRootId: null })
			),
		{ timeout: 15000 }
	);
	expect(getShownChannel()).toBeNull();
}, 30000);

it('shows the complete enquiry text when opened outside the enquiry list', async () => {
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION);
	await waitFor(
		() => {
			expect(
				view.container.querySelector('.chatStage__mainPane')
					?.textContent
			).toContain(TEXT);
		},
		{ timeout: 15000 }
	);
}, 20000);

it('keeps an explicit close when the same enquiry is opened again', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry();
	const panel = await waitFor(
		() => {
			const node =
				view.container.querySelector<HTMLElement>('.sidePanel');
			expect(node).not.toBeNull();
			return node!;
		},
		{ timeout: 15000 }
	);
	const close = panel.querySelector<HTMLButtonElement>(
		'[data-cy="panel-header-close"]'
	);
	expect(close).not.toBeNull();
	fireEvent.click(close!);
	await waitFor(() =>
		expect(view.container.querySelector('.sidePanel')).toBeNull()
	);
	expect(view.container.textContent).toContain(TEXT);
	const calls = boundary.open.mock.calls.length;
	view.unmount();
	const reopened = openEnquiry();
	await waitFor(() => expect(reopened.container.textContent).toContain(TEXT));
	expect(reopened.container.querySelector('.sidePanel')).toBeNull();
	expect(boundary.open).toHaveBeenCalledTimes(calls);
	// FE#2491: no button beside "Annehmen"; the header chip reopens it.
	const teamChip = await waitFor(() => {
		const node = reopened.container.querySelector<HTMLButtonElement>(
			'[data-cy="session-header-team-chat"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	expect(
		reopened.container.querySelector('[data-cy="enquiry-open-team"]')
	).toBeNull();
	expect(
		reopened.container.querySelector('[data-cy="channel-switcher-fab"]')
	).toBeNull();
	fireEvent.click(teamChip);
	await waitFor(() =>
		expect(reopened.container.querySelector('.sidePanel')).not.toBeNull()
	);
}, 20000);

it('keeps the original enquiry available after an opening error and retries into the same side panel', async () => {
	boundary.open.mockRejectedValueOnce(
		new Error('Temporary room service failure')
	);
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await screen.findByRole('alert');
	expect(view.container.textContent).toContain(TEXT);
	fireEvent.click(
		screen.getByRole('button', { name: 'sessionList.reloadButton.label' })
	);
	await waitFor(
		() => expect(view.container.querySelector('.sidePanel')).not.toBeNull(),
		{ timeout: 15000 }
	);
	expect(view.container.textContent).toContain(TEXT);
	expect(screen.queryByRole('alert')).toBeNull();
}, 20000);

it('says an empty archived team discussion is archived, without inviting the counsellor to write', async () => {
	boundary.open.mockResolvedValue({ matrixRoomId: TEAM, status: 'ARCHIVED' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await waitFor(
		() => {
			const panel = view.container.querySelector(
				'.chatStage__panel .sidePanel'
			);
			// Frank (01.12.): archived must not look merely empty.
			expect(
				panel?.querySelector('[data-cy="team-chat-archived-banner"]')
					?.textContent
			).toContain('teamDiscussion.archivedBanner');
			expect(
				panel?.querySelector('[data-cy="panel-header-status"]')
					?.textContent
			).toBe('teamDiscussion.archivedChip');
			expect(panel?.textContent).not.toContain(
				'notifications.center.preview.empty'
			);
			expect(panel?.textContent).not.toContain(
				'chatStage.panel.team.empty.title'
			);
			expect(panel?.textContent).not.toContain(
				'chatStage.panel.team.empty.text'
			);
			expect(
				panel?.querySelector(
					'[contenteditable="true"], textarea, [role="textbox"]'
				)
			).toBeNull();
		},
		{ timeout: 15000 }
	);
}, 20000);

it('keeps archived team history readable without a composer when the server reports acceptance', async () => {
	const history = 'Wir haben die Anfrage gemeinsam besprochen.';
	boundary.rooms.set(
		TEAM,
		room(TEAM, [
			new MatrixEvent({
				event_id: '$team-history',
				room_id: TEAM,
				sender: '@colleague:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: { msgtype: 'm.text', body: history }
			})
		])
	);
	boundary.open.mockResolvedValue({ matrixRoomId: TEAM, status: 'ARCHIVED' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await waitFor(
		() => {
			const panel = view.container.querySelector(
				'.chatStage__panel .sidePanel'
			);
			expect(panel?.textContent).toContain(history);
			// Archived with history (Frank, 01.12.): the header says
			// "Archiviert" and the room ends with a closing system message.
			expect(
				panel?.querySelector('[data-cy="panel-header-status"]')
					?.textContent
			).toBe('teamDiscussion.archivedChip');
			expect(panel?.textContent).toContain(
				'chatStage.panel.team.archivedNotice.title'
			);
			expect(
				panel?.querySelector(
					'[contenteditable="true"], textarea, [role="textbox"]'
				)
			).toBeNull();
		},
		{ timeout: 15000 }
	);
	expect(
		view.container.querySelector('.chatStage__mainPane')?.textContent
	).toContain(TEXT);
}, 20000);

it('lets the author delete their own team message through the same Matrix redaction as the main chat, and nobody else', async () => {
	const mine = 'Meine Einschätzung zur Anfrage.';
	const theirs = 'Die Einschätzung der Kollegin.';
	const event = (id: string, sender: string, body: string) =>
		new MatrixEvent({
			event_id: id,
			room_id: TEAM,
			sender,
			type: 'm.room.message',
			origin_server_ts: Date.now(),
			content: { msgtype: 'm.text', body }
		});
	boundary.rooms.set(
		TEAM,
		room(TEAM, [
			event('$team-mine', '@consultant:test', mine),
			event('$team-theirs', '@colleague:test', theirs)
		])
	);
	boundary.client.redactEvent = vi
		.fn()
		.mockResolvedValue({ event_id: '$redaction' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		allowDeleting: true,
		teamChannel: true
	});
	const panelText = () =>
		view.container.querySelector('.chatStage__panel .sidePanel')
			?.textContent ?? '';
	await waitFor(() => expect(panelText()).toContain(theirs), {
		timeout: 15000
	});
	const menuItems = async (message: string) => {
		const item = Array.from(
			view.container.querySelectorAll('.chatStage__panel .messageItem')
		).find((candidate) => candidate.textContent?.includes(message));
		fireEvent.click(
			item!.querySelector('button[aria-label="message.menu.open"]')!
		);
		return screen.findAllByRole('menuitem');
	};

	// A colleague's message offers no delete.
	const foreign = await menuItems(theirs);
	expect(foreign.map((el) => el.textContent)).not.toContain(
		'message.menu.delete'
	);
	fireEvent.keyDown(document.body, { key: 'Escape' });

	// Own message: delete → confirm → redaction in the TEAM room.
	const own = await menuItems(mine);
	fireEvent.click(
		own.find((el) => el.textContent?.includes('message.menu.delete'))!
	);
	fireEvent.click(await screen.findByText('message.delete.overlay.confirm'));
	await waitFor(() =>
		expect(boundary.client.redactEvent).toHaveBeenCalledWith(
			TEAM,
			'$team-mine'
		)
	);
}, 30000);

it('offers no delete in an archived, read-only team discussion', async () => {
	const mine = 'Meine Einschätzung vor der Annahme.';
	boundary.rooms.set(
		TEAM,
		room(TEAM, [
			new MatrixEvent({
				event_id: '$team-archived-mine',
				room_id: TEAM,
				sender: '@consultant:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: { msgtype: 'm.text', body: mine }
			})
		])
	);
	boundary.open.mockResolvedValue({ matrixRoomId: TEAM, status: 'ARCHIVED' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		allowDeleting: true,
		teamChannel: true
	});
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__panel .sidePanel')
					?.textContent
			).toContain(mine),
		{ timeout: 15000 }
	);
	const item = Array.from(
		view.container.querySelectorAll('.chatStage__panel .messageItem')
	).find((candidate) => candidate.textContent?.includes(mine));
	const menuButton = item?.querySelector(
		'button[aria-label="message.menu.open"]'
	);
	if (menuButton) {
		fireEvent.click(menuButton);
		const entries = await screen.findAllByRole('menuitem');
		expect(entries.map((el) => el.textContent)).not.toContain(
			'message.menu.delete'
		);
	}
}, 30000);

it('keeps the consultant enquiry one-way and hides system notices while retaining asker messages', async () => {
	const timeline = boundary.rooms.get(MAIN).timeline;
	for (const [id, body] of [
		['$system-mail', '[SYSTEM_NOTIFICATION] E-Mail wurde versendet'],
		['$system-carimat', '[SYSTEM_NOTIFICATION] Carimat Systemhinweis'],
		[
			'$asker-followup',
			'Meine weitere Nachricht zur E-Mail bleibt sichtbar'
		]
	]) {
		timeline.push(
			new MatrixEvent({
				event_id: id,
				room_id: MAIN,
				sender:
					id === '$asker-followup' ? '@asker:test' : '@system:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: { msgtype: 'm.text', body }
			})
		);
	}
	const view = openEnquiry();
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__mainPane')
					?.textContent
			).toContain(TEXT),
		{ timeout: 15000 }
	);
	const main = view.container.querySelector('.chatStage__mainPane');
	expect(main?.textContent).toContain(
		'Meine weitere Nachricht zur E-Mail bleibt sichtbar'
	);
	expect(main?.textContent).not.toContain('E-Mail wurde versendet');
	expect(main?.textContent).not.toContain('Carimat Systemhinweis');
	expect(main?.querySelector('[contenteditable="true"]')).toBeNull();
	expect(
		screen.getByRole('button', { name: 'enquiry.acceptButton.known' })
	).toBeTruthy();
}, 20000);

it('updates an already open enquiry when another colleague accepts it', async () => {
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await waitFor(() =>
		expect(
			view.container.querySelector(
				'.chatStage__panel [contenteditable="true"]'
			)
		).not.toBeNull()
	);
	boundary.getTeam.mockResolvedValue({
		matrixRoomId: TEAM,
		status: 'ARCHIVED'
	});
	boundary.open.mockResolvedValue({ matrixRoomId: TEAM, status: 'ARCHIVED' });
	boundary.sessionRoom.mockResolvedValue({
		sessions: [{ session: { id: 4711, status: 2, matrixRoomId: MAIN } }]
	});
	await waitFor(
		() => {
			expect(
				screen.queryByRole('button', {
					name: 'enquiry.acceptButton.known'
				})
			).toBeNull();
			expect(
				view.container.querySelector(
					'.chatStage__panel [contenteditable="true"]'
				)
			).toBeNull();
		},
		{ timeout: 10000 }
	);
}, 20000);

// This fixture's i18n only carries the rejection copy; other keys render as-is.
const TAKEN_HEADLINE =
	'session.anonymous.takenByOtherConsultant.overlay.headline';

// #1472: the case used to turn into a colleague's read-only case without a word.
it('tells the counsellor when a colleague took the enquiry they have open', async () => {
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		reloadedConsultant: 'colleague'
	});
	const acceptButton = { name: 'enquiry.acceptButton.known' };
	await screen.findByRole('button', acceptButton);
	expect(screen.queryByText(TAKEN_HEADLINE)).toBeNull();
	const taken = {
		sessions: [{ session: { id: 4711, status: 2, matrixRoomId: MAIN } }]
	};
	const { promise, resolve } = Promise.withResolvers<typeof taken>();
	const nextStatus = vi.fn(() => promise);
	boundary.sessionRoom.mockImplementation(nextStatus);
	await waitFor(
		() =>
			expect(nextStatus).toHaveBeenCalledWith(
				4711,
				expect.objectContaining({ aborted: false })
			),
		{ timeout: 10000 }
	);
	await act(async () => resolve(taken));
	expect(boundary.reload).toHaveBeenCalledTimes(1);
	expect(screen.queryByRole('button', acceptButton)).toBeNull();
	expect(screen.getByText(TAKEN_HEADLINE)).toBeTruthy();
	fireEvent.click(
		screen.getByRole('button', {
			name: 'session.anonymous.takenByOtherConsultant.button.label'
		})
	);
	await waitFor(
		() =>
			expect(view.getByTestId('route').textContent).toBe(
				'/sessions/consultant/sessionPreview'
			),
		{ timeout: 10000 }
	);
}, 20000);

it('tells the counsellor when an enquiry link opens a case a colleague already took', async () => {
	openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { status: 2, assigned: true });
	await waitFor(() => expect(screen.getByText(TAKEN_HEADLINE)).toBeTruthy());
});

it.each([
	['team', TEAM],
	['supervision', SUPERVISION]
] as const)(
	'tells the counsellor on a phone even when the %s panel fills the screen',
	async (channel, sideRoom) => {
		// Phone width: the side panel replaces the case card.
		if (channel === 'team') {
			boundary.getTeam.mockResolvedValue({
				matrixRoomId: TEAM,
				status: 'OPEN'
			});
		} else {
			boundary.rooms.set(SUPERVISION, room(SUPERVISION, []));
			boundary.getSupervisors.mockResolvedValue([
				{
					supervisorConsultantId: 'supervisor',
					matrixRoomId: SUPERVISION
				}
			]);
		}
		const markRead = vi
			.spyOn(chatTransportService, 'markRoomAsRead')
			.mockResolvedValue(undefined);
		const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
			status: 2,
			assigned: true,
			teamChannel: channel === 'team',
			supervisionChannel: channel === 'supervision',
			width: 390
		});
		await waitFor(
			() =>
				expect(
					view.container.querySelector('.sidePanel')
				).not.toBeNull(),
			{ timeout: 15000 }
		);
		expect(view.container.querySelector('.chatStage__card')).toBeNull();
		expect(screen.getByText(TAKEN_HEADLINE)).toBeTruthy();
		// The notice covers the panel: its messages were not seen.
		expect(markRead).not.toHaveBeenCalledWith(sideRoom);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'session.anonymous.takenByOtherConsultant.button.label'
			})
		);
		await waitFor(() =>
			expect(view.getByTestId('route').textContent).toBe(
				'/sessions/consultant/sessionPreview'
			)
		);
	},
	20000
);

it.each([
	['team', TEAM],
	['supervision', SUPERVISION]
] as const)(
	'keeps unseen %s messages unread while the taken notice shows',
	async (channel, sideRoom) => {
		// No panel open: only the mount-time guard keeps them unread.
		boundary.rooms.set(
			sideRoom,
			room(sideRoom, [
				new MatrixEvent({
					event_id: `$${channel}-unseen`,
					room_id: sideRoom,
					sender: '@colleague:test',
					type: 'm.room.message',
					origin_server_ts: Date.now() - 60000,
					content: { msgtype: 'm.text', body: 'Noch nicht gelesen.' }
				})
			])
		);
		if (channel === 'team') {
			boundary.getTeam.mockResolvedValue({
				matrixRoomId: TEAM,
				status: 'OPEN'
			});
		} else {
			boundary.getSupervisors.mockResolvedValue([
				{
					supervisorConsultantId: 'supervisor',
					matrixRoomId: SUPERVISION
				}
			]);
		}
		const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
			status: 2,
			assigned: true
		});
		await waitFor(() =>
			expect(screen.getByText(TAKEN_HEADLINE)).toBeTruthy()
		);
		await waitFor(
			() =>
				expect(
					view.container.querySelector(
						channel === 'team'
							? '.sessionMenu__teamUnread'
							: '.channelSwitcher__badge'
					)?.textContent
				).toBe('1'),
			{ timeout: 10000 }
		);
	},
	20000
);

it('stays silent when the counsellor accepted the enquiry themself', async () => {
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		reloadedConsultant: 'consultant'
	});
	await waitFor(() =>
		expect(
			screen.getByRole('button', { name: 'enquiry.acceptButton.known' })
		).toBeTruthy()
	);
	boundary.sessionRoom.mockResolvedValue({
		sessions: [{ session: { id: 4711, status: 2, matrixRoomId: MAIN } }]
	});
	await waitFor(
		() =>
			expect(
				screen.queryByRole('button', {
					name: 'enquiry.acceptButton.known'
				})
			).toBeNull(),
		{ timeout: 10000 }
	);
	expect(screen.queryByText(TAKEN_HEADLINE)).toBeNull();
	expect(view.getByTestId('route').textContent).toMatch(
		/^\/sessions\/consultant\/sessionPreview\/4711/
	);
}, 20000);

it('keeps focus the reader moved away right after the panel composer focused itself', async () => {
	// The desktop autofocus must not leave a focus behind for a later frame
	// (#1443): TipTap's chain().focus() lands one frame after the call.
	const frames: FrameRequestCallback[] = [];
	vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
		frames.push(callback);
		return frames.length;
	});
	vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
	const flushFrames = () =>
		frames.splice(0).forEach((callback) => callback(0));
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await waitFor(
		() => {
			const card = view.container.querySelector<HTMLElement>(
				'.chatStage__panel .textarea__wrapper-send-message'
			);
			// Earlier frames may carry the mount; the autofocus's own frame
			// must stay queued until the reader has moved away.
			if (!card?.hasAttribute('data-auto-focused')) flushFrames();
			expect(card?.hasAttribute('data-auto-focused')).toBe(true);
		},
		{ timeout: 15000 }
	);
	const elsewhere = screen.getByRole('button', {
		name: 'enquiry.acceptButton.known'
	});
	elsewhere.focus();

	flushFrames();
	flushFrames();

	expect(document.activeElement).toBe(elsewhere);
}, 20000);

it('declines an ordinary incoming enquiry only after explicit confirmation and refreshes its preview', async () => {
	const view = openEnquiry();
	await waitFor(() =>
		expect(view.container.textContent).toContain('ENDE DER ORIGINALANFRAGE')
	);
	fireEvent.click(screen.getByRole('button', { name: 'Anfrage ablehnen' }));
	const dialog = screen.getByRole('dialog', {
		name: 'Diese Anfrage ablehnen?'
	});
	expect(dialog.querySelector('textarea')).toBeNull();
	expect(boundary.rejectEnquiry).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(boundary.rejectEnquiry).not.toHaveBeenCalled();
	fireEvent.click(screen.getByRole('button', { name: 'Anfrage ablehnen' }));
	fireEvent.click(
		screen.getAllByRole('button', { name: 'Anfrage ablehnen' }).at(-1)!
	);
	await waitFor(() =>
		expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(1)
	);
	expect(boundary.rejectEnquiry.mock.calls[0][0]).toBe(4711);
	await waitFor(() =>
		expect(
			screen.queryByRole('button', { name: 'enquiry.acceptButton.known' })
		).toBeNull()
	);
}, 20000);

it.each([2, 5])(
	'retains the seeker history at status %s and permits writing only in the active state',
	async (status) => {
		const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
			status,
			seeker: true
		});
		await waitFor(
			() =>
				expect(view.container.textContent).toContain(
					'Meine vollständige Anfrage:'
				),
			{ timeout: 15000 }
		);
		if (status === 2) {
			await waitFor(() =>
				expect(
					view.container.querySelector('[contenteditable="true"]')
				).not.toBeNull()
			);
		} else {
			expect(
				view.container.querySelector('[contenteditable="true"]')
			).toBeNull();
			expect(view.container.textContent).toContain(
				'Diese Anfrage wurde abgelehnt.'
			);
			expect(
				screen.queryByRole('button', { name: 'Anfrage ablehnen' })
			).toBeNull();
		}
	},
	20000
);

it('blocks writing in retained team history immediately when its enquiry is rejected even before room lookup reconciles', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
		status: 5,
		teamChannel: true
	});
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__panel .sidePanel')
			).not.toBeNull(),
		{ timeout: 15000 }
	);
	expect(
		view.container.querySelector(
			'.chatStage__panel [contenteditable="true"]'
		)
	).toBeNull();
	expect(
		screen.queryByRole('button', { name: 'enquiry.acceptButton.known' })
	).toBeNull();
}, 20000);

const deferredRejection = () => {
	let resolve!: () => void;
	let reject!: (error: Error) => void;
	const promise = new Promise<void>((yes, no) => {
		resolve = yes;
		reject = no;
	});
	boundary.rejectEnquiry.mockReturnValueOnce(promise);
	return { resolve, reject };
};
const confirmRejection = async () => {
	fireEvent.click(
		await screen.findByRole('button', { name: 'Anfrage ablehnen' })
	);
	fireEvent.click(
		screen.getAllByRole('button', { name: 'Anfrage ablehnen' }).at(-1)!
	);
};
it('keeps a pending decision single and blocks simultaneous acceptance until confirmed', async () => {
	const pending = deferredRejection();
	openEnquiry();
	await confirmRejection();
	const confirm = screen
		.getAllByRole('button', { name: 'Anfrage ablehnen' })
		.at(-1)!;
	expect((confirm as HTMLButtonElement).disabled).toBe(true);
	expect(
		(
			screen.getByRole('button', {
				name: 'enquiry.acceptButton.known',
				hidden: true
			}) as HTMLButtonElement
		).disabled
	).toBe(true);
	fireEvent.click(confirm);
	expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(1);
	expect(boundary.reload).not.toHaveBeenCalled();
	expect(screen.getByTestId('route').textContent).toContain('/4711');
	await act(async () => pending.resolve());
	expect(boundary.reload).toHaveBeenCalledTimes(1);
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(screen.getByTestId('route').textContent).toBe(
		'/sessions/consultant/sessionPreview'
	);
}, 20000);
it.each([FETCH_ERRORS.CATCH_ALL])(
	'resyncs durable rejection after incomplete closure, retains honest retry and confirms only a successful retry',
	async (error) => {
		boundary.rejectEnquiry.mockRejectedValueOnce(new Error(error));
		const events = vi.spyOn(messageEventEmitter, 'emit');
		const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
			reloadedStatus: 5
		});
		await confirmRejection();
		await screen.findByRole('alert');
		expect(screen.getByRole('alert').textContent).toContain(
			'noch nicht vollständig'
		);
		expect(screen.getByRole('dialog')).toBeTruthy();
		expect(screen.getByTestId('route').textContent).toContain('/4711');
		expect(boundary.reload).toHaveBeenCalledTimes(1);
		expect(events).toHaveBeenCalledWith(
			expect.objectContaining({
				changedSessionId: 4711,
				refreshEnquiryList: true,
				refreshSessionList: true
			})
		);
		expect(
			view.container.querySelector('[contenteditable="true"]')
		).toBeNull();
		expect(
			screen.queryByRole('button', { name: 'enquiry.acceptButton.known' })
		).toBeNull();
		fireEvent.click(
			screen.getByRole('button', { name: 'Anfrage ablehnen' })
		);
		await waitFor(() =>
			expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(2)
		);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(boundary.reload).toHaveBeenCalledTimes(2);
	},
	20000
);
it('keeps the retry reachable after an incomplete rejection dialog is dismissed', async () => {
	boundary.rejectEnquiry.mockRejectedValueOnce(
		new Error(FETCH_ERRORS.CATCH_ALL)
	);
	openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { reloadedStatus: 5 });
	await confirmRejection();
	await screen.findByRole('alert');
	fireEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
	await confirmRejection();
	await waitFor(() =>
		expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(2)
	);
	await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}, 20000);
it('does not offer retry after a conflicting rejection by another counsellor', async () => {
	boundary.rejectEnquiry.mockRejectedValueOnce(
		new Error(FETCH_ERRORS.CONFLICT)
	);
	openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { reloadedStatus: 5 });
	await confirmRejection();
	await screen.findByRole('alert');
	expect(boundary.reload).toHaveBeenCalledTimes(1);
	expect(screen.getByRole('alert').textContent).toContain(
		'hat sich geändert'
	);
	expect(
		(
			screen.getByRole('button', {
				name: 'Anfrage ablehnen'
			}) as HTMLButtonElement
		).disabled
	).toBe(true);
	fireEvent.click(screen.getByRole('button', { name: 'Anfrage ablehnen' }));
	expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(1);
}, 20000);
it.each(['case change', 'case round trip', 'account change', 'unmount'])(
	'discards an old completion after %s',
	async (change) => {
		const pending = deferredRejection();
		const view = openEnquiry();
		await confirmRejection();
		if (change === 'case change') act(() => boundary.changeCase!(4712));
		if (change === 'case round trip') {
			act(() => boundary.changeCase!(4712));
			act(() => boundary.changeCase!(4711));
		}
		if (change === 'account change')
			act(() => setValueInCookie('keycloak', 'new-account'));
		if (change === 'unmount') view.unmount();
		await act(async () => pending.resolve());
		expect(boundary.reload).not.toHaveBeenCalled();
		if (change !== 'unmount')
			expect(screen.getByTestId('route').textContent).toContain('/4711');
		deleteCookieByName('keycloak');
	},
	20000
);
it('keeps practice enquiries free of the new real rejection command', async () => {
	enterPracticeMode({ tourId: 'consultant-walkthrough' });
	openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { id: -4711 });
	await screen.findByRole('button', { name: 'enquiry.acceptButton.known' });
	expect(
		screen.queryByRole('button', { name: 'Anfrage ablehnen' })
	).toBeNull();
	expect(boundary.rejectEnquiry).not.toHaveBeenCalled();
}, 20000);

it('preserves a pending confirmation through a token refresh for the same principal and auth session', async () => {
	const token = (iat: number) =>
		'e30.' +
		btoa(
			JSON.stringify({
				sub: 'consultant',
				sid: 'sessionA',
				tenantId: 1,
				iat
			})
		) +
		'.signature';
	setValueInCookie('keycloak', token(1));
	const pending = deferredRejection();
	openEnquiry();
	await confirmRejection();
	act(() => setValueInCookie('keycloak', token(2)));
	await act(async () => pending.resolve());
	expect(boundary.reload).toHaveBeenCalledTimes(1);
	expect(screen.queryByRole('dialog')).toBeNull();
	deleteCookieByName('keycloak');
}, 20000);

it.each([2, 5])(
	'retains the header supervision button but permits management only for active cases (status%s)',
	async (status) => {
		const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status });
		await waitFor(() =>
			expect(view.container.textContent).toContain(
				'Meine vollständige Anfrage:'
			)
		);
		const name =
			status === 2
				? 'sessionHeader.supervisor.modal.title'
				: 'sessionHeader.supervisor.add.disabledUnavailable';
		const button = await screen.findByRole('button', { name });
		expect((button as HTMLButtonElement).disabled).toBe(status === 5);
	},
	20000
);

it.each([2, 5])(
	'permits reply and reactions only in active cases (status%s)',
	async (status) => {
		openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status, seeker: true });
		if (status === 5) {
			// P1 v2.0.21: the rejected history had only the dead "Text
			// markieren" and "Weiterleiten" entries; a row with nothing to
			// do shows no menu button.
			await screen.findByText(/Meine vollständige Anfrage/);
			await waitFor(() =>
				expect(
					screen.queryByRole('button', { name: 'message.menu.open' })
				).toBeNull()
			);
			return;
		}
		fireEvent.click(
			await screen.findByRole('button', { name: 'message.menu.open' })
		);
		if (status === 2) {
			expect(
				screen.getByRole('menuitem', {
					name: 'message.menu.replyDirect'
				})
			).toBeTruthy();
			expect(
				screen.getByRole('group', { name: 'message.reaction.add' })
			).toBeTruthy();
		} else {
			expect(
				screen.queryByRole('menuitem', {
					name: 'message.menu.replyDirect'
				})
			).toBeNull();
			expect(
				screen.queryByRole('group', { name: 'message.reaction.add' })
			).toBeNull();
		}
		// P1 v2.0.21 (Frank): marking text starts from the selection bar,
		// so the menu no longer offers a "Text markieren" entry.
		expect(
			screen.queryByRole('menuitem', { name: 'message.menu.markText' })
		).toBeNull();
	},
	20000
);
it('keeps a rejected thread history readable without a thread composer even through its direct URL', async () => {
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
		status: 5,
		seeker: true,
		threadChannel: true
	});
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__panel .sidePanel')
			).not.toBeNull(),
		{ timeout: 15000 }
	);
	expect(
		view.container.querySelector('.chatStage__panel .sidePanel')
			?.textContent
	).toContain('Meine vollständige Anfrage:');
	expect(
		view.container.querySelector(
			'.chatStage__panel [contenteditable="true"]'
		)
	).toBeNull();
}, 20000);

it.each([
	['unsubmitted draft', { status: 0 }],
	['unsupported modality', { conversationType: 'FUTURE_UNKNOWN' }],
	['anonymous', { registrationType: 'ANONYMOUS' }],
	['another agency', { agencyId: 2 }],
	['already assigned', { assigned: true }]
])(
	'does not offer ordinary rejection for a %s enquiry',
	async (_name, options) => {
		const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, options);
		await waitFor(() =>
			expect(view.container.textContent).toContain(
				'Meine vollständige Anfrage:'
			)
		);
		expect(
			screen.queryByRole('button', { name: 'Anfrage ablehnen' })
		).toBeNull();
		expect(boundary.rejectEnquiry).not.toHaveBeenCalled();
	},
	20000
);

it.each([
	['absent', undefined],
	['public legacy null', null]
])(
	'retains ordinary rejection for a legacy submitted enquiry with %s modality',
	async (_name, conversationType) => {
		const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, {
			conversationType,
			reloadedStatus: 5
		});
		await waitFor(() =>
			expect(view.container.textContent).toContain(
				'Meine vollständige Anfrage:'
			)
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'Anfrage ablehnen' })
		);
		expect(boundary.rejectEnquiry).not.toHaveBeenCalled();
		fireEvent.click(
			screen.getAllByRole('button', { name: 'Anfrage ablehnen' }).at(-1)!
		);
		await waitFor(() =>
			expect(boundary.rejectEnquiry).toHaveBeenCalledTimes(1)
		);
		expect(boundary.rejectEnquiry.mock.calls[0][0]).toBe(4711);
		await waitFor(() => expect(boundary.reload).toHaveBeenCalledTimes(1));
	}
);

it.each([false, true])(
	'keeps a former consultant distinct from the session asker in the actual %s thread timeline',
	async (threadChannel) => {
		boundary.rooms.set(
			MAIN,
			room(MAIN, [
				new MatrixEvent({
					event_id: '$original',
					room_id: MAIN,
					sender: '@asker:test',
					type: 'm.room.message',
					origin_server_ts: 1000,
					content: { msgtype: 'm.text', body: TEXT }
				}),
				new MatrixEvent({
					event_id: '$former',
					room_id: MAIN,
					sender: '@former:test',
					type: 'm.room.message',
					origin_server_ts: 2000,
					content: {
						msgtype: 'm.text',
						body: 'Former consultant advice',
						...(threadChannel
							? {
									'm.relates_to': {
										rel_type: 'm.thread',
										event_id: '$original'
									}
								}
							: {})
					}
				})
			])
		);
		const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
			status: 2,
			threadChannel,
			askerAlias: 'Chosen session alias',
			consultantUsername: 'consultant'
		});
		const pane = threadChannel
			? '.chatStage__panel'
			: '.chatStage__mainPane';
		await waitFor(() => {
			const surface = view.container.querySelector(pane);
			expect(surface).not.toBeNull();
			const former = Array.from(
				surface!.querySelectorAll('.messageItem')
			).find((row) =>
				row.textContent?.includes('Former consultant advice')
			);
			expect(former).toBeTruthy();
			expect(former!.textContent).not.toContain('Chosen session alias');
			expect(surface!.textContent).toContain('Chosen session alias');
		});
	},
	20000
);

it('offers "Team-Chat einschalten" in "Weitere Funktionen" when lookup confirms there is no team room, and the click creates it', async () => {
	let resolveLookup!: (result: null) => void;
	boundary.getTeam.mockReturnValue(
		new Promise((resolve) => {
			resolveLookup = resolve;
		})
	);
	const view = openEnquiry();
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	await waitFor(() => expect(view.container.textContent).toContain(TEXT));
	await act(async () => {
		resolveLookup(null);
	});
	// FE#2491: no button beside "Annehmen"; the switch is in the menu.
	expect(
		view.container.querySelector('[data-cy="enquiry-open-team"]')
	).toBeNull();
	const [trigger] = await screen.findAllByRole('button', {
		name: 'app.menu'
	});
	fireEvent.click(trigger);
	const action = await waitFor(() => {
		const node = document.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat-on"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	// Seeing the enquiry creates nothing by itself.
	expect(boundary.open).not.toHaveBeenCalled();
	fireEvent.click(action);
	await waitFor(() => expect(boundary.open).toHaveBeenCalled());
}, 20000);

it('opens an existing team conversation through More without a team-only floating switcher', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 2 });
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	// Desktop and phone render the same trigger (CSS shows one); both open
	// the same menu.
	const [trigger] = await screen.findAllByRole('button', {
		name: 'app.menu'
	});
	await waitFor(() =>
		expect(
			view.container.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull()
	);
	fireEvent.click(trigger);
	const teamAction = await screen.findByRole('button', {
		name: 'enquiry.teamDiscussion.open'
	});
	fireEvent.click(teamAction);
	await waitFor(() =>
		expect(
			view.container.querySelector('.chatStage__panel .sidePanel')
		).not.toBeNull()
	);
	expect(boundary.open).toHaveBeenCalledWith(4711);
}, 20000);

it('keeps the existing team chat reachable when an open enquiry is shown outside the enquiry list', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 1 });
	const panel = await waitFor(() => {
		const node = view.container.querySelector<HTMLElement>('.sidePanel');
		expect(node).not.toBeNull();
		return node!;
	});
	fireEvent.click(
		panel.querySelector<HTMLButtonElement>(
			'[data-cy="panel-header-close"]'
		)!
	);
	await waitFor(() =>
		expect(view.container.querySelector('.sidePanel')).toBeNull()
	);
	const switcher = await waitFor(() => {
		const button = view.container.querySelector<HTMLButtonElement>(
			'[data-cy="channel-switcher-fab"]'
		);
		expect(button).not.toBeNull();
		return button!;
	});
	fireEvent.click(switcher);
	await waitFor(() =>
		expect(view.container.querySelector('.sidePanel')).not.toBeNull()
	);
}, 20000);

it('waits for a pending team lookup before choosing between team and supervision', async () => {
	let resolveLookup!: (result: {
		matrixRoomId: string;
		status: string;
	}) => void;
	boundary.getTeam.mockReturnValue(
		new Promise((resolve) => {
			resolveLookup = resolve;
		})
	);
	boundary.rooms.set(SUPERVISION, room(SUPERVISION, []));
	boundary.getSupervisors.mockResolvedValue([
		{ supervisorConsultantId: 'supervisor', matrixRoomId: SUPERVISION }
	]);
	const view = openEnquiry();
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	await waitFor(() => expect(boundary.getSupervisors).toHaveBeenCalled());
	await act(async () => {
		await Promise.resolve();
	});
	expect(view.getByTestId('route').textContent).not.toContain(
		'channel=supervision'
	);
	await act(async () => {
		resolveLookup({ matrixRoomId: TEAM, status: 'OPEN' });
	});
	await waitFor(() =>
		expect(view.getByTestId('route').textContent).toContain('channel=team')
	);
}, 20000);

it('keeps a retry path for a team lookup error outside the enquiry list', async () => {
	let rejectLookup!: (error: Error) => void;
	boundary.getTeam
		.mockReturnValueOnce(
			new Promise((_resolve, reject) => {
				rejectLookup = reject;
			})
		)
		// The next lookup succeeds: only a conclusive "no room" may create.
		.mockResolvedValue(null);
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 1 });
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	await act(async () => {
		rejectLookup(new Error('Temporary lookup failure'));
	});
	const switcher = await waitFor(() => {
		const button = view.container.querySelector<HTMLButtonElement>(
			'[data-cy="channel-switcher-fab"]'
		);
		expect(button).not.toBeNull();
		return button!;
	});
	expect(boundary.open).not.toHaveBeenCalled();
	fireEvent.click(switcher);
	await waitFor(() => expect(boundary.open).toHaveBeenCalledWith(4711));
}, 20000);

it('does not reuse a previous enquiry team room after changing cases', async () => {
	boundary.getTeam.mockImplementation(async (id: number) =>
		id === 4711 ? { matrixRoomId: TEAM, status: 'OPEN' } : null
	);
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 1 });
	await waitFor(() =>
		expect(view.container.querySelector('.sidePanel')).not.toBeNull()
	);
	fireEvent.click(
		view.container.querySelector<HTMLButtonElement>(
			'[data-cy="panel-header-close"]'
		)!
	);
	await waitFor(() =>
		expect(view.container.querySelector('.sidePanel')).toBeNull()
	);
	await act(async () => {
		boundary.changeCase?.(4712);
	});
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalledWith(4712));
	await waitFor(() => {
		expect(
			view.container.querySelector('[data-cy="channel-switcher-fab"]')
		).toBeNull();
		expect(
			document.querySelector('[data-cy="session-menu-team-chat"]')
		).toBeNull();
	});
}, 20000);

it('keeps an accessible unread indicator on "Weitere Funktionen" for the team chat', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	window.localStorage.setItem('chatStage.lastChannel.4711', 'none');
	try {
		const view = openEnquiry();
		await waitFor(() =>
			expect(
				view.container.querySelector(
					'[data-cy="session-header-team-chat"]'
				)
			).not.toBeNull()
		);
		boundary.rooms.get(TEAM).timeline.push(
			new MatrixEvent({
				event_id: '$new-team-message',
				room_id: TEAM,
				sender: '@colleague:test',
				type: 'm.room.message',
				origin_server_ts: Date.now() + 1000,
				content: { msgtype: 'm.text', body: 'Neue Nachricht' }
			})
		);
		await act(async () => {
			window.dispatchEvent(
				new CustomEvent(MATRIX_HISTORY_KEYS_IMPORTED_EVENT, {
					detail: { roomId: TEAM }
				})
			);
		});
		await waitFor(() =>
			expect(
				view.container.querySelector('.sessionMenu__teamUnread')
					?.textContent
			).toBe('1')
		);
		// The "Weitere Funktionen" trigger names the unread team messages.
		expect(
			screen.getAllByRole('button', {
				name: /app\.menu.*enquiry.teamDiscussion.open.*supervision.panel.unread/
			}).length
		).toBeGreaterThanOrEqual(1);
	} finally {
		window.localStorage.removeItem('chatStage.lastChannel.4711');
	}
}, 20000);

it('shows a switched-off team chat read-only without reopening it, and reopens it only on the explicit switch (FE#2491)', async () => {
	boundary.getTeam.mockResolvedValue({
		matrixRoomId: TEAM,
		status: 'CLOSED'
	});
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	const panel = await waitFor(
		() => {
			const node = view.container.querySelector<HTMLElement>(
				'.chatStage__panel .sidePanel'
			);
			expect(node).not.toBeNull();
			return node!;
		},
		{ timeout: 15000 }
	);
	expect(panel.textContent).toContain('teamDiscussion.closed.title');
	// Read-only: no composer, and looking never POSTs (POST would reopen);
	// a colleague who never joined reads it through the read-only join.
	expect(panel.querySelector('.messageSubmit__wrapper, textarea')).toBeNull();
	expect(boundary.join).toHaveBeenCalledWith(4711);
	expect(boundary.open).not.toHaveBeenCalled();
	// No header chip while switched off.
	expect(
		view.container.querySelector('[data-cy="session-header-team-chat"]')
	).toBeNull();

	fireEvent.click(
		panel.querySelector<HTMLButtonElement>(
			'[data-cy="team-chat-switch-on-again"]'
		)!
	);
	await waitFor(() => expect(boundary.open).toHaveBeenCalledWith(4711));
	await waitFor(() =>
		expect(
			view.container.querySelector('[data-cy="session-header-team-chat"]')
		).not.toBeNull()
	);
	expect(boundary.close).not.toHaveBeenCalled();
}, 20000);

it('switches an open team chat off from "Weitere Funktionen" after the confirmation (FE#2491)', async () => {
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	boundary.close.mockImplementation(async () => {
		boundary.getTeam.mockResolvedValue({
			matrixRoomId: TEAM,
			status: 'CLOSED'
		});
	});
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	await waitFor(
		() =>
			expect(
				view.container.querySelector(
					'[data-cy="session-header-team-chat"]'
				)
			).not.toBeNull(),
		{ timeout: 15000 }
	);
	const [trigger] = await screen.findAllByRole('button', {
		name: 'app.menu'
	});
	fireEvent.click(trigger);
	const off = await waitFor(() => {
		const node = document.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat-off"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	fireEvent.click(off);
	expect(boundary.close).not.toHaveBeenCalled();
	fireEvent.click(
		await screen.findByText('teamDiscussion.switchOff.confirm.confirm')
	);
	await waitFor(() => expect(boundary.close).toHaveBeenCalledWith(4711));
	await waitFor(() =>
		expect(
			view.container.querySelector('[data-cy="session-header-team-chat"]')
		).toBeNull()
	);
	expect(
		view.container.querySelector('.chatStage__panel .sidePanel')
			?.textContent
	).toContain('teamDiscussion.closed.title');
}, 20000);

const teamHistory = () =>
	boundary.rooms.set(
		TEAM,
		room(TEAM, [
			new MatrixEvent({
				event_id: '$team-before-accept',
				room_id: TEAM,
				sender: '@colleague:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: {
					msgtype: 'm.text',
					body: 'Vor der Annahme besprochen.'
				}
			})
		])
	);

it('after accept: an archived team chat nobody ever wrote in is not offered at all (Frank, 01.12.)', async () => {
	boundary.getTeam.mockResolvedValue({
		matrixRoomId: TEAM,
		status: 'ARCHIVED'
	});
	boundary.rooms.set(TEAM, room(TEAM, []));
	openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 2 });
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	const [trigger] = await screen.findAllByRole('button', {
		name: /app\.menu/
	});
	fireEvent.click(trigger);
	// The menu is open (its other entries render) but has no team chat.
	await waitFor(() =>
		expect(
			document.querySelector('[data-cy^="session-menu-"]')
		).not.toBeNull()
	);
	await waitFor(() =>
		expect(
			document.querySelector('[data-cy="session-menu-team-chat"]')
		).toBeNull()
	);
	// Nor anywhere else: no header entry, no channel card row.
	expect(
		document.querySelector('[data-cy="session-header-team-chat"]')
	).toBeNull();
	expect(
		document.querySelector('[data-cy="channel-switcher-item-team"]')
	).toBeNull();
}, 20000);

it('after accept with "Team-Chat nach Annahme" off: "Weitere Funktionen" opens the archived team chat read-only, without chip or switch (FE#2491)', async () => {
	teamHistory();
	boundary.getTeam.mockResolvedValue({
		matrixRoomId: TEAM,
		status: 'ARCHIVED'
	});
	boundary.open.mockResolvedValue({ matrixRoomId: TEAM, status: 'ARCHIVED' });
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, { status: 2 });
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	const [trigger] = await screen.findAllByRole('button', {
		name: /app\.menu/
	});
	fireEvent.click(trigger);
	const open = await waitFor(() => {
		const node = document.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	expect(
		document.querySelector('[data-cy="session-menu-team-chat-on"]')
	).toBeNull();
	expect(
		document.querySelector('[data-cy="session-menu-team-chat-off"]')
	).toBeNull();
	fireEvent.click(open);
	const panel = await waitFor(() => {
		const node = view.container.querySelector<HTMLElement>(
			'.chatStage__panel .sidePanel'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	// It is the team chat with its history, not an empty panel.
	expect(
		panel
			.querySelector('[data-cy="panel-header"]')
			?.getAttribute('data-kind')
	).toBe('team');
	expect(
		panel.querySelector('[data-cy="side-panel-timeline"]')
	).not.toBeNull();
	// Read through the read-only join, never the POST (US#1778).
	expect(boundary.join).toHaveBeenCalledWith(4711);
	expect(boundary.open).not.toHaveBeenCalled();
	// Read-only: no composer, no switch back on, no chip; nothing reopens it.
	expect(panel.querySelector('.textarea__wrapper-send-message')).toBeNull();
	expect(
		panel.querySelector('[data-cy="team-chat-switch-on-again"]')
	).toBeNull();
	expect(
		view.container.querySelector('[data-cy="session-header-team-chat"]')
	).toBeNull();
	expect(
		view.container.querySelector('[data-cy="enquiry-open-team"]')
	).toBeNull();
	expect(boundary.close).not.toHaveBeenCalled();
}, 20000);

it('after accept with "Team-Chat nach Annahme" on: the accepted case switches the team chat like the enquiry — chip, writable, switch off (FE#2491)', async () => {
	setTenantSettings({
		featureTeamDiscussionEnabled: true,
		featureTeamDiscussionAfterAcceptEnabled: true
	} as any);
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
		status: 2,
		teamChannel: true
	});
	const panel = await waitFor(
		() => {
			const node = view.container.querySelector<HTMLElement>(
				'.chatStage__panel .sidePanel'
			);
			expect(node).not.toBeNull();
			return node!;
		},
		{ timeout: 15000 }
	);
	await waitFor(() =>
		expect(
			view.container.querySelector('[data-cy="session-header-team-chat"]')
		).not.toBeNull()
	);
	expect(panel.textContent).not.toContain('teamDiscussion.closed.title');
	const [trigger] = await screen.findAllByRole('button', {
		name: /app\.menu/
	});
	fireEvent.click(trigger);
	const off = await waitFor(() => {
		const node = document.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat-off"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	fireEvent.click(off);
	fireEvent.click(
		await screen.findByText('teamDiscussion.switchOff.confirm.confirm')
	);
	await waitFor(() => expect(boundary.close).toHaveBeenCalledWith(4711));
	await waitFor(() =>
		expect(
			view.container.querySelector('[data-cy="session-header-team-chat"]')
		).toBeNull()
	);
}, 20000);

it('says clearly when the case may not start a team chat (400), e.g. after a move to another Beratungsstelle (FE#2491)', async () => {
	boundary.open.mockRejectedValue(new Error('BAD_REQUEST'));
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY);
	await waitFor(() => expect(boundary.getTeam).toHaveBeenCalled());
	const [trigger] = await screen.findAllByRole('button', {
		name: 'app.menu'
	});
	fireEvent.click(trigger);
	const on = await waitFor(() => {
		const node = document.querySelector<HTMLButtonElement>(
			'[data-cy="session-menu-team-chat-on"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	fireEvent.click(on);
	await waitFor(() => expect(boundary.open).toHaveBeenCalledWith(4711));
	const alert = await waitFor(() => {
		const node = view.container.querySelector(
			'[data-cy="team-discussion-not-allowed"]'
		);
		expect(node).not.toBeNull();
		return node!;
	});
	expect(alert.textContent).toContain(
		'teamDiscussion.error.switchOnNotAllowed'
	);
	expect(
		view.container.querySelector('[data-cy="team-discussion-open-error"]')
	).toBeNull();
	expect(
		view.container.querySelector('[data-cy="session-header-team-chat"]')
	).toBeNull();
}, 20000);

it('keeps the "could not open" retry while a CLOSED room is not yet confirmed read-only (503) (FE#2491)', async () => {
	boundary.getTeam.mockResolvedValue({
		matrixRoomId: TEAM,
		status: 'CLOSED'
	});
	boundary.join
		.mockReset()
		.mockRejectedValueOnce(new Error('CATCH_ALL'))
		.mockResolvedValue({ matrixRoomId: TEAM, status: 'CLOSED' });
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, { teamChannel: true });
	const retry = await waitFor(
		() => {
			const node = view.container.querySelector<HTMLElement>(
				'[data-cy="team-discussion-open-error"] button'
			);
			expect(node).not.toBeNull();
			return node!;
		},
		{ timeout: 15000 }
	);
	expect(boundary.open).not.toHaveBeenCalled();
	fireEvent.click(retry);
	await waitFor(() => expect(boundary.join).toHaveBeenCalledTimes(2));
	await waitFor(() =>
		expect(
			view.container.querySelector('.chatStage__panel .sidePanel')
				?.textContent
		).toContain('teamDiscussion.closed.title')
	);
	expect(boundary.open).not.toHaveBeenCalled();
}, 20000);

it('never offers the team chat to the advice seeker (FE#2491)', async () => {
	setTenantSettings({
		featureTeamDiscussionEnabled: true,
		featureTeamDiscussionAfterAcceptEnabled: true
	} as any);
	boundary.getTeam.mockResolvedValue({ matrixRoomId: TEAM, status: 'OPEN' });
	const view = openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
		status: 2,
		seeker: true
	});
	await waitFor(
		() =>
			expect(view.container.textContent).toContain(
				'Meine vollständige Anfrage:'
			),
		{ timeout: 15000 }
	);
	expect(boundary.getTeam).not.toHaveBeenCalled();
	expect(
		view.container.querySelector('[data-cy="session-header-team-chat"]')
	).toBeNull();
	expect(
		document.querySelector('[data-cy="session-menu-team-chat"]')
	).toBeNull();
	expect(
		document.querySelector('[data-cy="session-menu-team-chat-on"]')
	).toBeNull();
}, 20000);

// #2862 (option B): the deferred refresh names the Matrix rooms that received
// messages; the open chat reloads only when it reads one of them.
const fullReadsOf = (reads: { mock: { calls: unknown[][] } }, roomId: string) =>
	reads.mock.calls.filter(
		([id, limit]) => id === roomId && limit === Infinity
	).length;
const settle = () =>
	act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 300));
	});
const showsInMainPane = async (
	view: ReturnType<typeof openEnquiry>,
	text: string
) => {
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__mainPane')
					?.textContent
			).toContain(text),
		{ timeout: 15000 }
	);
	// Let the first load and its follow-up reads finish before counting.
	await settle();
};
const openLoadedEnquiry = async (
	options: Parameters<typeof openEnquiry>[1] = {}
) => {
	const view = openEnquiry(SESSION_LIST_TYPES.ENQUIRY, options);
	await showsInMainPane(view, TEXT);
	return view;
};
const emitAndSettle = async (
	...events: Parameters<typeof messageEventEmitter.emit>[0][]
) => {
	await act(async () => {
		events.forEach((event) => messageEventEmitter.emit(event));
		await new Promise((resolve) => setTimeout(resolve, 100));
	});
};
const withSideRoom = (channel: 'team' | 'supervision') => {
	if (channel === 'team') {
		boundary.getTeam.mockResolvedValue({
			matrixRoomId: TEAM,
			status: 'OPEN'
		});
		return { teamChannel: true };
	}
	boundary.rooms.set(SUPERVISION, room(SUPERVISION, []));
	boundary.getSupervisors.mockResolvedValue([
		{ supervisorConsultantId: 'supervisor', matrixRoomId: SUPERVISION }
	]);
	return { supervisionChannel: true };
};
const openWithSidePanel = async (channel: 'team' | 'supervision') => {
	const view = await openLoadedEnquiry(withSideRoom(channel));
	await waitFor(
		() =>
			expect(
				view.container.querySelector('.chatStage__panel .sidePanel')
			).not.toBeNull(),
		{ timeout: 15000 }
	);
	return view;
};
const CALL_ROOM = '!call:test';

it.each([
	['another conversation', '!other:test'],
	// A call room is a room the open chat does not read (with #2863 the
	// bridge does not even report its events).
	['a call room', CALL_ROOM],
	['a room the client has not mapped yet', '!new-invite:test']
])(
	'does not reload the open chat for a refresh of %s',
	async (_label, roomId) => {
		boundary.rooms.set(CALL_ROOM, {
			...room(CALL_ROOM, []),
			currentState: {
				getStateEvents: (type: string) =>
					type === 'org.oriso.call.binding'
						? { call_id: 'call' }
						: null,
				maySendEvent: () => true
			}
		});
		await openLoadedEnquiry();
		const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

		await emitAndSettle({ refreshMatrixRoomIds: [roomId] });

		expect(fullReadsOf(reads, MAIN)).toBe(0);
	},
	20000
);

it('reloads the open chat once for a refresh of its own room', async () => {
	await openLoadedEnquiry();
	const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

	await emitAndSettle({ refreshMatrixRoomIds: [MAIN] });

	expect(fullReadsOf(reads, MAIN)).toBe(1);
}, 20000);

// The stream renders its supervision and team rooms too.
it.each([
	['team', TEAM],
	['supervision', SUPERVISION]
] as const)(
	'reloads the open chat for a refresh of its %s room',
	async (channel, sideRoom) => {
		await openWithSidePanel(channel);
		const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

		await emitAndSettle({ refreshMatrixRoomIds: [sideRoom] });

		expect(fullReadsOf(reads, MAIN)).toBe(1);
		expect(reads).toHaveBeenCalledWith(sideRoom, expect.any(Number));
	},
	20000
);

// A message reaches the open chat as its room event, then as part of the
// render's one deferred refresh: two reads, also when the same render
// brought a message in its team room.
it.each([
	['its room', [MAIN]],
	['its room and its team room', [MAIN, TEAM]]
] as const)(
	're-reads the open chat at most twice for messages in %s',
	async (_label, refreshed) => {
		await openWithSidePanel('team');
		const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

		await emitAndSettle(
			{
				roomId: MAIN,
				matrixEventId: '$incoming',
				isOwnMessage: false,
				timestamp: Date.now()
			},
			{ refreshMatrixRoomIds: [...refreshed] }
		);

		expect(fullReadsOf(reads, MAIN)).toBeGreaterThan(0);
		expect(fullReadsOf(reads, MAIN)).toBeLessThanOrEqual(2);
	},
	20000
);

// After a room switch the open chat answers for the room it shows now.
it('applies a refresh to the room the open chat shows after a room switch', async () => {
	const NEXT = '!next:test';
	const NEXT_TEXT = 'Nachricht im nächsten Gespräch';
	boundary.rooms.set(
		NEXT,
		room(NEXT, [
			new MatrixEvent({
				event_id: '$next',
				room_id: NEXT,
				sender: '@asker:test',
				type: 'm.room.message',
				origin_server_ts: Date.now(),
				content: { msgtype: 'm.text', body: NEXT_TEXT }
			})
		])
	);
	const view = await openLoadedEnquiry();
	act(() => boundary.changeRoom?.(NEXT));
	await showsInMainPane(view, NEXT_TEXT);
	const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

	await emitAndSettle({ refreshMatrixRoomIds: [MAIN] });
	expect(fullReadsOf(reads, NEXT)).toBe(0);

	await emitAndSettle({ refreshMatrixRoomIds: [NEXT] });
	expect(fullReadsOf(reads, NEXT)).toBe(1);
}, 30000);

// #2916: events from the feed reload the open chat only when they name its
// session; the other room-less refreshes keep reloading it.

it.each([
	['the feed-update signal', { source: 'feed-update' }],
	[
		'a new enquiry elsewhere',
		{ refreshEnquiryList: true, source: 'notification-feed' }
	],
	[
		'a conversation finished elsewhere',
		{
			refreshEnquiryList: true,
			refreshSessionList: true,
			source: 'notification-feed'
		}
	],
	[
		'a colleague accepting another enquiry',
		{ changedSessionId: NEXT_SESSION_ID, source: 'notification-feed' }
	]
] as const)(
	'does not reload the open chat for %s',
	async (_label, event) => {
		await openLoadedEnquiry();
		const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

		await emitAndSettle(event);

		expect(fullReadsOf(reads, MAIN)).toBe(0);
	},
	20000
);

it('reloads the open chat when the feed reports a change of its own session', async () => {
	await openLoadedEnquiry();
	const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

	await emitAndSettle({
		changedSessionId: OPEN_SESSION_ID,
		source: 'notification-feed'
	});

	expect(fullReadsOf(reads, MAIN)).toBe(1);
}, 20000);

const roomLessRefreshes = [
	[
		'a rejection (AcceptAssign)',
		{
			refreshEnquiryList: true,
			refreshSessionList: true,
			changedSessionId: OPEN_SESSION_ID
		}
	],
	[
		'an acceptance (AcceptAssign)',
		{ refreshEnquiryList: true, refreshSessionList: true }
	],
	['a case handover change', { changedSessionId: OPEN_SESSION_ID }]
] as const;
const sideRooms = [
	['team', TEAM],
	['supervision', SUPERVISION]
] as const;

it.each(
	roomLessRefreshes.flatMap(([label, event]) =>
		sideRooms.map(
			([channel, sideRoom]) => [label, channel, sideRoom, event] as const
		)
	)
)(
	'still reloads the open chat and its side room after %s (%s room)',
	async (_label, channel, sideRoom, event) => {
		await openWithSidePanel(channel);
		const reads = vi.spyOn(chatTransportService, 'getMatrixRoomMessages');

		await emitAndSettle(event);

		expect(fullReadsOf(reads, MAIN)).toBe(1);
		expect(reads).toHaveBeenCalledWith(sideRoom, expect.any(Number));
	},
	20000
);

// FE#3187: the composer always names the room it sent to, the client room
// included. From the input field to the card and its retry, nothing mocked in
// between: only the transport refuses the message.
const FAILED_CARD = '.messageItem--sendFailed';
const MAIN_PANE = '.chatStage__mainPane';
const SIDE_PANE = '.chatStage__panel';
const REFUSED_TEXT = 'Bis Dienstag um 10 Uhr';
const refusedSends = [
	['main chat', undefined, MAIN_PANE, SIDE_PANE, MAIN, null],
	['thread', 'thread', SIDE_PANE, MAIN_PANE, MAIN, '$original'],
	[
		'supervision side chat',
		'supervision',
		SIDE_PANE,
		MAIN_PANE,
		SUPERVISION,
		null
	]
] as const;
const openAcceptedCase = (channel?: 'thread' | 'supervision') =>
	openEnquiry(SESSION_LIST_TYPES.MY_SESSION, {
		status: 2,
		consultantUsername: 'consultant',
		...(channel === 'supervision' ? withSideRoom('supervision') : {}),
		threadChannel: channel === 'thread'
	});
const writeAndSend = async (
	view: ReturnType<typeof openEnquiry>,
	pane: string
) => {
	const editor = await waitFor(
		() => {
			const textbox = view.container.querySelector(
				`${pane} [contenteditable="true"]`
			);
			if (
				!textbox ||
				!('editor' in textbox) ||
				!(textbox.editor instanceof Editor)
			) {
				throw new Error(`No editor in ${pane}`);
			}
			return textbox.editor;
		},
		{ timeout: 15000 }
	);
	act(() => {
		editor.commands.insertContent(REFUSED_TEXT);
	});
	const sendButton = await waitFor(() => {
		const button = view.container.querySelector<HTMLButtonElement>(
			`${pane} button[aria-label="enquiry.write.input.button.title"]`
		);
		expect(button?.disabled).toBe(false);
		return button!;
	});
	fireEvent.click(sendButton);
};
const refuseOnce = () =>
	vi
		.spyOn(chatTransportService, 'sendTextMessage')
		.mockRejectedValueOnce(
			Object.assign(new Error('Forbidden'), {
				errcode: 'M_FORBIDDEN',
				httpStatus: 403
			})
		)
		.mockResolvedValue({ success: true, event_id: '$sent' });

it.each(refusedSends)(
	'shows a refused text in the %s only there, and its retry sends to the same place',
	async (_place, channel, pane, otherPane, roomId, threadRootId) => {
		const send = refuseOnce();
		const view = openAcceptedCase(channel);
		await writeAndSend(view, pane);

		const card = await waitFor(() => {
			const node = view.container.querySelector(`${pane} ${FAILED_CARD}`);
			expect(node).not.toBeNull();
			return node!;
		});
		expect(view.container.querySelectorAll(FAILED_CARD)).toHaveLength(1);
		expect(
			view.container.querySelector(`${otherPane} ${FAILED_CARD}`)
		).toBeNull();
		expect(card.textContent).toContain('message.sendFailed.title');

		fireEvent.click(
			card.querySelector('.messageItem__sendFailedRetry') as Element
		);
		await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
		send.mock.calls.forEach(([sent]) =>
			expect(sent).toMatchObject({
				message: expect.stringContaining(REFUSED_TEXT),
				matrixRoomId: roomId,
				threadRootId
			})
		);
		await waitFor(() =>
			expect(view.container.querySelector(FAILED_CARD)).toBeNull()
		);
	},
	30000
);

it('scrolls the main chat to the card of a refused text', async () => {
	refuseOnce();
	const view = openAcceptedCase();
	await showsInMainPane(view, 'Meine vollständige Anfrage:');
	const timeline = view.container.querySelector('#session-scroll-container')!;
	// Its own mock: the shared prototype one already saw the first scroll.
	const scrollTo = vi.fn();
	timeline.scrollTo = scrollTo;

	await writeAndSend(view, MAIN_PANE);

	await waitFor(() =>
		expect(
			view.container.querySelector(`${MAIN_PANE} ${FAILED_CARD}`)
		).not.toBeNull()
	);
	await waitFor(() => expect(scrollTo).toHaveBeenCalled());
}, 30000);
