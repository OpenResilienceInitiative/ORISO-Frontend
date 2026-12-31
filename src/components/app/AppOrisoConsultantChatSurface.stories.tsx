import * as React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { expectTimelineTopFade } from '../../../.storybook/timelineFadeAssertions';
import { SessionsListToolbar } from '../sessionsList/SessionsListToolbar';
import { ResizableHandle } from '../sessionsList/ResizableHandle';
import type { SessionToolbarChipFilter } from '../sessionsList/sessionToolbarFilters';
import { SessionListItemComponent } from '../sessionsListItem/SessionListItemComponent';
import { SessionHeaderComponent } from '../sessionHeader/SessionHeaderComponent';
import { MessageTimeline } from '../session/MessageTimeline';
import { EncryptionBanner } from '../session/EncryptionBanner';
import { productionToolbarProps } from '../sessionsList/__storybook__/productionToolbarProps';
import type { MessageItem } from '../message/MessageItemComponent';
import { mockE2eeParams } from '../message/MessageItemComponent.mocks';
import { ComposerStoryDecorator } from '../messageSubmitInterface/__storybook__/composerStoryDecorator';
import { buildStageMatrixClientService } from '../chatStage/__storybook__/ChatStageProviders';
import { ServerSettingsContext } from '../../globalState/provider/ServerSettingsProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import { MessageSubmitInterfaceComponent } from '../messageSubmitInterface/messageSubmitInterfaceComponent';
import {
	ActiveSessionContext,
	AppConfigContext,
	AUTHORITIES,
	buildExtendedSession,
	ConsultantListContext,
	ConsultingTypesContext,
	E2EEContext,
	LocaleContext,
	NotificationsContext,
	REMOVE_SESSIONS,
	SessionTypeContext,
	SessionsDataContext,
	SET_SESSIONS,
	TopicsContext,
	UPDATE_SESSIONS,
	UserDataContext
} from '../../globalState';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import {
	ListItemInterface,
	REGISTRATION_TYPE_REGISTERED,
	STATUS_ACTIVE,
	STATUS_ENQUIRY
} from '../../globalState/interfaces/SessionsDataInterface';
import type {
	ConsultingTypeInterface,
	TopicsDataInterface
} from '../../globalState/interfaces';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { LanguagesContext } from '../../globalState/provider/LanguagesProvider';
import { Routing } from './Routing';
import { config } from '../../resources/scripts/config';
import { NavigationStoryShell } from './NavigationStoryShell';
import './consultantChatStory.styles.scss';
import './authenticatedApp.styles.scss';
import './navigation.styles.scss';
import '../sessionsList/sessionsList.styles.scss';
import '../sessionsListItem/sessionsListItem.styles.scss';
import '../message/message.styles.scss';
import '../messageSubmitInterface/messageSubmitInterface.styles';
import '../session/session.styles.scss';
import '../chatStage/chatStage.styles.scss';
import '../sessionMenu/sessionMenu.styles.scss';
import '../chatMenuDropdown/chatMenuDropdown.styles.scss';
import { focusSessionChromeOnPointerDown } from '../session/focusSessionChrome';
import {
	collapseWithGrip,
	expectNoResizeRing,
	expectPillCentred,
	expectRailSpacing,
	expectResizeRing,
	expectRestingPillNeutral,
	holdGrip,
	leftOf,
	rightmost
} from '../../../.storybook/resizeGripAssertions';

const APP_ORISO_CHAT_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=1320-38278&m=dev';
const ORISO_M3_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=60853-24182&p=f&t=ieIskw4Lz5hlc7iM-0';

const searchPeopleResults = [
	{
		id: 'active-chat',
		name: 'Sanftes Alpaka Kala',
		subtitle: 'Suchtprobleme'
	},
	{
		id: 'direct-chat',
		name: 'ruhiges Yak Kim',
		subtitle: 'Familienberatung'
	},
	{ id: 'admins', name: 'Träger Admins Caritas', subtitle: 'Interna' }
];

const labelFallbacks: Record<string, string> = {
	'sessionList.toolbar.search.toggle': 'Suche öffnen oder schließen',
	'sessionList.toolbar.search.placeholder': 'Suche',
	'sessionList.toolbar.search.label': 'Suche',
	'sessionList.toolbar.search.clear': 'Suche löschen',
	'sessionList.toolbar.search.removeSelectedPerson': 'Person entfernen',
	'sessionList.toolbar.chips.unread': 'Ungelesen',
	'sessionList.toolbar.chips.drafts': 'Entwürfe',
	'sessionList.toolbar.chips.nearby': 'Mail',
	'sessionList.toolbar.chips.liveChat': 'Live Chat',
	'sessionList.toolbar.chips.internalGroup': 'Interner Gruppenchat',
	'sessionList.toolbar.chips.supervision': 'Supervision',
	'sessionList.toolbar.chips.groups': 'Gesprächskreis',
	'sessionList.toolbar.chips.other': 'Weitere'
};

const translate = (key: string) => labelFallbacks[key] || key;

const storybookConsultant = {
	consultantId: 'consultant-storybook',
	id: 'consultant-storybook',
	username: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	absent: false,
	absenceMessage: ''
};

const mockUserData = {
	userId: 'consultant-storybook',
	userName: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	agencies: [],
	emailToggles: [],
	e2eEncryptionEnabled: false,
	formalLanguage: false,
	hasArchive: true,
	isDisplayNameEditable: true,
	preferredLanguage: 'de',
	userRoles: [],
	termsAndConditionsConfirmation: '',
	dataPrivacyConfirmation: '',
	isWalkThroughEnabled: false,
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

/** The advice seeker of the open conversation (FE#2287 page stories). */
const mockAskerUserData = {
	...mockUserData,
	userId: 'asker-storybook',
	userName: 'sanftes.alpaka.kala@oriso.invalid',
	displayName: 'Sanftes Alpaka Kala',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
} as any;

/**
 * FE#2287 page stories: who looks at the conversation, and what its
 * appointment API answers (`null`: no answer mocked, as before). Set in a
 * story's `beforeEach`; every other story keeps the counsellor without them.
 */
let surfaceRole: 'consultant' | 'asker' = 'consultant';
let surfaceAppointments: unknown[] | null = null;
let surfaceSlots: unknown[] | null = null;
const surfaceUserData = () =>
	surfaceRole === 'asker' ? mockAskerUserData : mockUserData;

const appOrisoRouterSettings = {
	...config,
	useOverviewPage: false
} as any;

const runtimeTopics: TopicsDataInterface[] = [
	{
		id: 1,
		name: 'Familienberatung',
		slug: 'familienberatung',
		description: 'Beratung für Familien, Eltern und junge Menschen.',
		internalIdentifier: 'familienberatung',
		status: 'active',
		createDate: '2026-03-01T00:00:00.000Z',
		updateDate: '2026-03-01T00:00:00.000Z',
		fallbackUrl: '',
		titles: {
			short: 'Familie',
			long: 'Familienberatung',
			registrationDropdown: 'Familienberatung',
			welcome: 'Familienberatung'
		}
	},
	{
		id: 2,
		name: 'Suchtprobleme',
		slug: 'suchtprobleme',
		description: 'Beratung zu Sucht, Rückfall und Stabilisierung.',
		internalIdentifier: 'suchtprobleme',
		status: 'active',
		createDate: '2026-03-01T00:00:00.000Z',
		updateDate: '2026-03-01T00:00:00.000Z',
		fallbackUrl: '',
		titles: {
			short: 'Sucht',
			long: 'Suchtprobleme',
			registrationDropdown: 'Suchtprobleme',
			welcome: 'Suchtprobleme'
		}
	}
];

const runtimeConsultingTypes: ConsultingTypeInterface[] = [
	{
		id: 1,
		showAskerProfile: true,
		titles: {
			default: '1-1 Beratung',
			short: '1-1',
			long: '1-1 Beratung',
			welcome: 'Willkommen',
			registrationDropdown: '1-1 Beratung'
		},
		isVideoCallAllowed: true,
		isSubsequentRegistrationAllowed: true,
		urls: {
			registrationPostcodeFallbackUrl: '',
			requiredAidMissingRedirectUrl: ''
		},
		registration: {
			autoSelectAgency: false,
			autoSelectPostcode: false,
			notes: {}
		},
		groupChat: {
			isGroupChat: false,
			groupChatRules: ['']
		},
		description: 'Storybook runtime fixture for consultant session rows.',
		slug: 'one-on-one',
		languageFormal: true,
		welcomeScreen: {
			anonymous: {
				title: 'Willkommen',
				text: ''
			}
		}
	},
	{
		id: 2,
		showAskerProfile: false,
		titles: {
			default: 'Interner Gruppenchat',
			short: 'Gruppe',
			long: 'Interner Gruppenchat',
			welcome: 'Willkommen',
			registrationDropdown: 'Interner Gruppenchat'
		},
		isVideoCallAllowed: false,
		isSubsequentRegistrationAllowed: false,
		urls: {
			registrationPostcodeFallbackUrl: '',
			requiredAidMissingRedirectUrl: ''
		},
		registration: {
			autoSelectAgency: true,
			autoSelectPostcode: true,
			notes: {}
		},
		groupChat: {
			isGroupChat: true,
			groupChatRules: ['']
		},
		description: 'Storybook runtime fixture for internal group rows.',
		slug: 'internal-group',
		languageFormal: true,
		welcomeScreen: {
			anonymous: {
				title: 'Willkommen',
				text: ''
			}
		}
	}
];

const runtimeSessions: ListItemInterface[] = [
	{
		user: {
			username: 'ratsuchende@example.invalid',
			displayName: 'Ratsuchende...',
			sessionData: {}
		},
		consultant: storybookConsultant,
		language: 'de',
		session: {
			id: 3361,
			agencyId: 101,
			askerMatrixUserId: 'asker-3361',
			attachment: null,
			consultingType: 1,
			matrixRoomId: 'storybook-room-3361',
			e2eLastMessage: null,
			lastMessage: 'Das soll aber einzigartig',
			messageDate: 1773830100,
			createDate: '2026-03-18T08:15:00.000Z',
			messagesRead: false,
			postcode: 10115,
			registrationType: REGISTRATION_TYPE_REGISTERED,
			status: STATUS_ENQUIRY,
			videoCallMessageDTO: null,
			topic: runtimeTopics[0]
		}
	},
	{
		user: {
			username: 'ratsuchender-r3@example.invalid',
			displayName: 'Ratsuchender R3',
			sessionData: {}
		},
		consultant: storybookConsultant,
		language: 'de',
		session: {
			id: 3362,
			agencyId: 101,
			askerMatrixUserId: 'asker-3362',
			attachment: null,
			consultingType: 1,
			matrixRoomId: 'storybook-room-3362',
			e2eLastMessage: null,
			lastMessage: 'Ja das ist schön das sie das...',
			messageDate: 1773826500,
			createDate: '2026-03-18T07:15:00.000Z',
			messagesRead: true,
			postcode: 99322,
			registrationType: REGISTRATION_TYPE_REGISTERED,
			status: STATUS_ACTIVE,
			videoCallMessageDTO: null,
			topic: runtimeTopics[1]
		}
	},
	{
		user: {
			username: 'ruhiges-yak-kim@example.invalid',
			displayName: 'ruhiges Yak Kim',
			sessionData: {}
		},
		consultant: storybookConsultant,
		language: 'de',
		session: {
			id: 3363,
			agencyId: 101,
			askerMatrixUserId: 'asker-3363',
			attachment: null,
			consultingType: 1,
			matrixRoomId: 'storybook-room-3363',
			e2eLastMessage: null,
			lastMessage: 'Anfrage gesendet',
			messageDate: 1773822900,
			createDate: '2026-03-18T06:15:00.000Z',
			messagesRead: false,
			postcode: 12345,
			registrationType: REGISTRATION_TYPE_REGISTERED,
			status: STATUS_ACTIVE,
			videoCallMessageDTO: null,
			topic: runtimeTopics[0]
		}
	},
	{
		user: {
			username: 'mario-k@example.invalid',
			displayName: 'Mario K',
			sessionData: {}
		},
		consultant: storybookConsultant,
		language: 'de',
		chat: {
			id: 9001,
			active: true,
			assignedAgencies: [],
			attachment: null,
			consultingType: 2,
			duration: 60,
			matrixRoomId: 'storybook-group-caritas',
			hintMessage: '',
			lastMessage: 'Mario K: Das ist schon komisch mit d...',
			messageDate: 1773740100,
			messagesRead: false,
			moderators: ['consultant-storybook'],
			repetitive: false,
			startDate: '2026-03-17',
			startTime: '10:00',
			subscribed: true,
			topic: 'Träger Admins Caritas',
			createdAt: '2026-03-17T10:00:00.000Z',
			e2eLastMessage: null
		}
	}
];

const runtimeAgency = {
	id: 101,
	name: 'Caritas Beratungszentrum Mitte',
	description: 'Storybook agency fixture for the App.Oriso consultant shell.',
	city: 'Berlin',
	postcode: '10115',
	consultingType: 1,
	offline: false,
	external: false,
	tenantId: 1,
	topicIds: [1, 2],
	agencyLogo: ''
};

const runtimeDrafts = [
	{
		id: 1,
		scopeKey: 'session:3363',
		text: 'Ich melde mich gleich mit einem konkreten Vorschlag.',
		title: 'Sanftes Alpaka Kala',
		sourceSessionId: 3363,
		actionPath: '/sessions/consultant/sessionView/session/3363',
		updatedAt: '2026-03-18T08:22:00.000Z'
	},
	{
		id: 2,
		scopeKey: 'session:3362',
		text: 'Danke für die Nachricht, ich prüfe das.',
		title: 'Ratsuchender R3',
		sourceSessionId: 3362,
		actionPath: '/sessions/consultant/sessionView/session/3362',
		updatedAt: '2026-03-18T07:32:00.000Z'
	}
];

const storybookJsonResponse = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});

const requestUrl = (input: RequestInfo | URL): string => {
	if (typeof input === 'string') {
		return input;
	}
	if (input instanceof URL) {
		return input.toString();
	}
	return input.url;
};

const findRuntimeSession = (id: number) =>
	runtimeListSessions().find(
		(session) => session.session?.id === id || session.chat?.id === id
	);

/**
 * ADR-021 future zone: the group becomes a series with two dates and the
 * counsellor has one 1:1 booking. Off for every other story.
 */
let runtimeTimelineFixtures = false;
/** Both sessions and enquiries are empty in the collapsed-list story. */
let runtimeEmptyLists = false;
const inDays = (days: number, hour: number) => {
	const date = new Date();
	date.setDate(date.getDate() + days);
	date.setHours(hour, 0, 0, 0);
	return date.toISOString();
};
const runtimeListSessions = () =>
	runtimeEmptyLists
		? []
		: runtimeTimelineFixtures
			? runtimeSessions.map((session) =>
					session.chat
						? {
								...session,
								chat: { ...session.chat, repeatCount: 8 }
							}
						: session
				)
			: runtimeSessions;
const runtimeEnquiries = () =>
	runtimeListSessions().filter(
		({ session }) => session?.status === STATUS_ENQUIRY
	);

let appOrisoRoutingFetchMockDepth = 0;
let appOrisoRoutingOriginalFetch: typeof globalThis.fetch | null = null;

const installAppOrisoRoutingFetchMocks = () => {
	appOrisoRoutingFetchMockDepth += 1;

	const restoreFetchMock = () => {
		appOrisoRoutingFetchMockDepth = Math.max(
			0,
			appOrisoRoutingFetchMockDepth - 1
		);
		if (
			appOrisoRoutingFetchMockDepth === 0 &&
			appOrisoRoutingOriginalFetch
		) {
			globalThis.fetch = appOrisoRoutingOriginalFetch;
			appOrisoRoutingOriginalFetch = null;
		}
	};

	if (appOrisoRoutingOriginalFetch) {
		return restoreFetchMock;
	}

	const originalFetch = globalThis.fetch.bind(globalThis);
	appOrisoRoutingOriginalFetch = originalFetch;

	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = requestUrl(input);
		// The dev Storybook resolves the service origins to its own host
		// (local .env); the test runner uses the fixed test API host.
		const sameOriginService = url.startsWith(
			`${window.location.origin}/service/`
		);
		if (!url.includes('api.storybook.test') && !sameOriginService) {
			return originalFetch(input, init);
		}

		const parsed = new URL(url);
		const { pathname } = parsed;

		if (runtimeEmptyLists && pathname === '/service/users/directlinks') {
			return storybookJsonResponse([]);
		}

		if (
			pathname === '/service/conversations/consultants/enquiries/counts'
		) {
			const total = runtimeEnquiries().length;
			return storybookJsonResponse({
				registered: { available: true, count: total },
				anonymous: { available: true, count: 0 },
				uniqueCount: total
			});
		}

		// The Anfragen list also asks for anonymous live-chat enquiries; none
		// here, answered like the backend answers an empty feed (204). Unanswered
		// it logged a console error, which fails the Storybook verification.
		if (
			pathname ===
			'/service/conversations/consultants/enquiries/anonymous'
		) {
			return new Response(null, { status: 204 });
		}

		if (
			pathname === '/service/users/sessions/consultants' ||
			pathname ===
				'/service/conversations/consultants/enquiries/registered'
		) {
			const sessions = pathname.endsWith('/registered')
				? runtimeEnquiries()
				: runtimeListSessions();
			return storybookJsonResponse({ sessions, total: sessions.length });
		}

		if (
			runtimeTimelineFixtures &&
			pathname === '/service/users/chat-series/9001/occurrences'
		) {
			return storybookJsonResponse(
				[2, 9].map((days, occurrenceIndex) => ({
					seriesId: 9001,
					occurrenceIndex,
					originalStart: inDays(days, 18),
					start: inDays(days, 18),
					duration: 60,
					modality: 'VIDEO'
				}))
			);
		}

		if (
			runtimeTimelineFixtures &&
			pathname === '/service/users/appointments/upcoming'
		) {
			return storybookJsonResponse([
				{
					id: 'storybook-appointment-77',
					// A conversation the list has not loaded: no room of its own.
					sessionId: 7777,
					startTime: inDays(4, 10),
					endTime: inDays(4, 11),
					status: 'SCHEDULED',
					counterpart: { displayName: 'Ratsuchende Lena' }
				}
			]);
		}

		if (pathname === '/service/users/sessions/room') {
			const ids = (parsed.searchParams.get('roomIds[]') || '')
				.split(',')
				.filter(Boolean);
			const sessions = ids.length
				? runtimeListSessions().filter((session) =>
						ids.includes(
							session.session?.matrixRoomId ||
								session.chat?.matrixRoomId ||
								''
						)
					)
				: runtimeListSessions();
			return storybookJsonResponse({ sessions });
		}

		const sessionRoomMatch = pathname.match(
			/^\/service\/users\/sessions\/room\/(\d+)$/
		);
		if (sessionRoomMatch) {
			const session = findRuntimeSession(Number(sessionRoomMatch[1]));
			return storybookJsonResponse({
				sessions: session ? [session] : []
			});
		}

		const chatRoomMatch = pathname.match(
			/^\/service\/users\/chat\/room\/(\d+)$/
		);
		if (chatRoomMatch) {
			const session = findRuntimeSession(Number(chatRoomMatch[1]));
			return storybookJsonResponse({
				sessions: session ? [session] : []
			});
		}

		if (pathname === '/service/users/drafts') {
			return storybookJsonResponse({
				items: runtimeDrafts,
				page: Number(parsed.searchParams.get('page') || 0),
				perPage: Number(parsed.searchParams.get('perPage') || 200)
			});
		}

		if (pathname === '/service/messages') {
			return storybookJsonResponse({ messages: [] });
		}

		if (pathname === '/service/agencies/101') {
			return storybookJsonResponse([runtimeAgency]);
		}

		if (pathname === '/service/users/chat/3363') {
			return storybookJsonResponse({
				active: true,
				matrixRoomId: 'storybook-room-3363',
				id: 3363,
				bannedUsers: []
			});
		}

		if (pathname === '/api/v1/subscriptions.read') {
			return storybookJsonResponse({ success: true });
		}

		return storybookJsonResponse(
			{ error: `Unhandled App.Oriso Storybook mock path: ${pathname}` },
			404
		);
	};

	return restoreFetchMock;
};

function RuntimeSessionsDataProvider({
	children
}: {
	children: React.ReactNode;
}) {
	const [state, setState] = useState({
		ready: true,
		sessions: runtimeListSessions()
	});

	const dispatch = React.useCallback((action: any) => {
		switch (action.type) {
			case SET_SESSIONS:
				setState({
					ready: action.ready ?? true,
					sessions: action.sessions || []
				});
				break;
			case UPDATE_SESSIONS:
				setState((previous) => {
					const sessions = [...previous.sessions];
					(action.sessions || []).forEach((nextSession) => {
						const nextId =
							nextSession.session?.id ??
							nextSession.chat?.id ??
							nextSession.session?.matrixRoomId ??
							nextSession.chat?.matrixRoomId;
						const index = sessions.findIndex(
							(session) =>
								(session.session?.id ??
									session.chat?.id ??
									session.session?.matrixRoomId ??
									session.chat?.matrixRoomId) === nextId
						);
						if (index >= 0) {
							sessions.splice(index, 1, nextSession);
						} else {
							sessions.push(nextSession);
						}
					});
					return {
						ready: action.ready ?? previous.ready,
						sessions
					};
				});
				break;
			case REMOVE_SESSIONS:
				setState((previous) => ({
					ready: action.ready ?? previous.ready,
					sessions: previous.sessions.filter((session) => {
						const ids = [
							session.session?.id,
							session.chat?.id,
							session.session?.matrixRoomId,
							session.chat?.matrixRoomId
						].filter(Boolean);
						return !ids.some((id) => action.ids?.includes(id));
					})
				}));
				break;
			default:
				break;
		}
	}, []);

	return (
		<SessionsDataContext.Provider
			value={{
				ready: state.ready,
				sessions: state.sessions,
				dispatch
			}}
		>
			{children}
		</SessionsDataContext.Provider>
	);
}

const STORY_LEGAL_LINKS = [
	{
		label: 'login.legal.infoText.dataprotection',
		getUrl: () => `${window.location.origin}/datenschutz`
	},
	{
		label: 'login.legal.infoText.impressum',
		getUrl: () => `${window.location.origin}/impressum`
	}
];

function AppOrisoRoutingRuntimeProviders({
	children
}: {
	children: React.ReactNode;
}) {
	const notificationNoop = () => {};

	return (
		<AppConfigContext.Provider value={appOrisoRouterSettings}>
			<LocaleContext.Provider
				value={{
					locale: 'de',
					initLocale: 'de',
					locales: ['de', 'en'],
					selectableLocales: ['de', 'en'],
					setLocale: () => {}
				}}
			>
				<UserDataContext.Provider
					value={{
						userData: mockUserData,
						reloadUserData: async () => mockUserData,
						setUserData: () => {}
					}}
				>
					<ConsultingTypesContext.Provider
						value={{
							consultingTypes: runtimeConsultingTypes,
							setConsultingTypes: () => {}
						}}
					>
						<TopicsContext.Provider
							value={{
								topics: runtimeTopics,
								refreshTopics: () => {}
							}}
						>
							<LanguagesContext.Provider
								value={{
									fixed: ['de'],
									spoken: ['de', 'en']
								}}
							>
								<RuntimeSessionsDataProvider>
									<ConsultantListContext.Provider
										value={{
											consultantList: [],
											setConsultantList: () => {}
										}}
									>
										<NotificationsContext.Provider
											value={{
												notifications: [],
												notificationFeed: [],
												unreadNotificationCount: 0,
												serverUnreadTotal: 0,
												serverUnreadTotalExcludesHidden: false,
												hasUnreadNotifications: false,
												timelineDisplayFilter: {
													kinds: {},
													autoReadHidden: false
												},
												visibleUnreadCount: 0,
												hiddenUnreadInLoadedPages: 0,
												markNotificationsReadConfirmed:
													async () => {},
												setNotifications:
													notificationNoop,
												hasNotification: () => false,
												addNotification:
													notificationNoop,
												addEventNotification:
													notificationNoop,
												refreshNotificationFeed:
													notificationNoop,
												loadOlderNotifications:
													async () => {},
												hasOlderNotifications: false,
												isLoadingOlderNotifications: false,
												olderNotificationsError: false,
												removeNotification:
													notificationNoop,
												markNotificationAsRead:
													notificationNoop,
												markAllNotificationsAsRead:
													notificationNoop,
												clearNotificationFeed:
													notificationNoop
											}}
										>
											<MatrixClientContext.Provider
												value={{
													matrixClientService: null,
													setMatrixClientService:
														() => {}
												}}
											>
												<LegalLinksContext.Provider
													value={STORY_LEGAL_LINKS}
												>
													{children}
												</LegalLinksContext.Provider>
											</MatrixClientContext.Provider>
										</NotificationsContext.Provider>
									</ConsultantListContext.Provider>
								</RuntimeSessionsDataProvider>
							</LanguagesContext.Provider>
						</TopicsContext.Provider>
					</ConsultingTypesContext.Provider>
				</UserDataContext.Provider>
			</LocaleContext.Provider>
		</AppConfigContext.Provider>
	);
}

function AppOrisoRoutingRuntimeShell({
	naturalListColumn = false
}: {
	/**
	 * Let the list column follow its own width (the production layout)
	 * instead of the story's fixed 397 px column — the grip stories measure
	 * the real gap (FE#1134).
	 */
	naturalListColumn?: boolean;
} = {}) {
	useEffect(() => {
		let previousListWidth: string | null = null;
		let previousLiveChatAvailability: string | null = null;
		try {
			previousListWidth = localStorage.getItem('sessionsList_width');
			previousLiveChatAvailability = localStorage.getItem(
				'oriso_liveChatAvailability'
			);
			localStorage.setItem('sessionsList_width', '397');
			localStorage.removeItem('oriso_liveChatAvailability');
		} catch {
			/* Storybook determinism only. */
		}
		return () => {
			try {
				if (previousListWidth == null) {
					localStorage.removeItem('sessionsList_width');
				} else {
					localStorage.setItem(
						'sessionsList_width',
						previousListWidth
					);
				}
				if (previousLiveChatAvailability == null) {
					localStorage.removeItem('oriso_liveChatAvailability');
				} else {
					localStorage.setItem(
						'oriso_liveChatAvailability',
						previousLiveChatAvailability
					);
				}
			} catch {
				/* Storybook cleanup only. */
			}
		};
	}, []);

	return (
		<div className="appOrisoRoutingRuntime">
			<style>
				{`
					.appOrisoRoutingRuntime {
						height: 860px;
						min-height: 720px;
						background: #eae7e8;
						overflow: hidden;
					}

					.appOrisoRoutingRuntime .app__wrapper {
						height: 860px;
						min-height: 720px;
						background: #eae7e8;
					}

					.appOrisoRoutingRuntime .contentWrapper {
						min-width: 0;
						background: #eae7e8;
					}

					.appOrisoRoutingRuntime .contentWrapper__content {
						min-width: 0;
					}

					${
						naturalListColumn
							? ''
							: `.appOrisoRoutingRuntime .contentWrapper__list {
						flex: 0 0 397px;
						width: 397px;
						max-width: 397px;
					}`
					}

					.appOrisoRoutingRuntime .contentWrapper__detail {
						min-width: 0;
					}
				`}
			</style>
			<AppOrisoRoutingRuntimeProviders>
				<Routing logout={() => {}} />
			</AppOrisoRoutingRuntimeProviders>
		</div>
	);
}

function RuntimeSidebar() {
	return (
		<NavigationStoryShell
			role={surfaceRole}
			className="appOrisoRuntimeRail"
			onLogout={() => {}}
		/>
	);
}

function AppOrisoRuntimeProviders({
	children,
	sessions = runtimeSessions
}: {
	children: React.ReactNode;
	sessions?: ListItemInterface[];
}) {
	return (
		<UserDataContext.Provider
			value={{
				userData: surfaceUserData(),
				reloadUserData: async () => surfaceUserData(),
				setUserData: () => {}
			}}
		>
			<SessionTypeContext.Provider
				value={{
					type: SESSION_LIST_TYPES.MY_SESSION,
					path:
						surfaceRole === 'asker'
							? '/sessions/user/view'
							: '/sessions/consultant/sessionView'
				}}
			>
				<ConsultingTypesContext.Provider
					value={{
						consultingTypes: runtimeConsultingTypes,
						setConsultingTypes: () => {}
					}}
				>
					<TopicsContext.Provider
						value={{
							topics: runtimeTopics,
							refreshTopics: () => {}
						}}
					>
						<SessionsDataContext.Provider
							value={{
								ready: true,
								sessions,
								dispatch: () => {}
							}}
						>
							<E2EEContext.Provider
								value={{
									key: '',
									reloadPrivateKey: () => {},
									isE2eeEnabled: false,
									e2EEReady: true
								}}
							>
								<LegalLinksContext.Provider value={[]}>
									{children}
								</LegalLinksContext.Provider>
							</E2EEContext.Provider>
						</SessionsDataContext.Provider>
					</TopicsContext.Provider>
				</ConsultingTypesContext.Provider>
			</SessionTypeContext.Provider>
		</UserDataContext.Provider>
	);
}

/** Matches SessionsList neighbour-corner wiring for the stacked card group. */
const STORY_ACTIVE_SESSION_ID = 3363;

function isRuntimeSessionActive(session: ListItemInterface) {
	return (
		session.session?.id === STORY_ACTIVE_SESSION_ID ||
		session.chat?.id === STORY_ACTIVE_SESSION_ID
	);
}

function RealSessionListItem({
	session,
	index,
	isBeforeActive = false,
	isAfterActive = false,
	isGroupStart = true,
	isGroupEnd = true
}: {
	session: ListItemInterface;
	index: number;
	isBeforeActive?: boolean;
	isAfterActive?: boolean;
	isGroupStart?: boolean;
	isGroupEnd?: boolean;
}) {
	const activeSession = buildExtendedSession(session, '');

	return (
		<ActiveSessionContext.Provider
			value={{
				activeSession,
				reloadActiveSession: () => {},
				readActiveSession: () => {}
			}}
		>
			<SessionListItemComponent
				defaultLanguage="de"
				handleKeyDownLisItemContent={() => {}}
				index={index}
				isBeforeActive={isBeforeActive}
				isAfterActive={isAfterActive}
				// Same grouping `SessionsList` applies outside the rail:
				// inactive rows join into one block, the active row stands out.
				grouped
				isGroupStart={isGroupStart}
				isGroupEnd={isGroupEnd}
			/>
		</ActiveSessionContext.Provider>
	);
}

function SessionListPanel({
	width,
	onResize
}: {
	width: number;
	onResize: (width: number) => void;
}) {
	const [search, setSearch] = useState('');
	const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
	const [chip, setChip] = useState<SessionToolbarChipFilter | null>('drafts');
	const listScrollRef = useRef<HTMLDivElement | null>(null);
	// An advice seeker lists only their own conversation.
	const consultant = surfaceRole === 'consultant';
	const listSessions = consultant
		? consultantChatSessions
		: [consultantChatListItem];

	return (
		<aside style={styles.listPanel}>
			<AppOrisoRuntimeProviders sessions={listSessions}>
				<div className="sessionsList__innerWrapper">
					<SessionsListToolbar
						translate={translate}
						searchValue={search}
						onSearchChange={setSearch}
						searchPeopleResults={searchPeopleResults}
						selectedPersonIds={selectedPeople}
						onSelectedPersonIdsChange={setSelectedPeople}
						activeChip={chip}
						onChipToggle={(nextChip) =>
							setChip((previousChip) =>
								previousChip === nextChip ? null : nextChip
							)
						}
						{...productionToolbarProps}
						showConsultantActions={consultant}
						showCreateGroupChatAction={consultant}
						showSupervisionChip={consultant}
						showLiveChatChip={consultant}
						showGroupChip={consultant}
						showInternalGroupChip={consultant}
						createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
						archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
						archiveTabActive={false}
						createGroupChatActive={false}
						chipCounts={{
							unread: 4,
							drafts: 2,
							groups: 3,
							liveChat: 1,
							supervision: 1
						}}
					/>
					<div className="sessionsList__scrollArea">
						<div
							ref={listScrollRef}
							className="sessionsList__scrollContainer sessionsList__scrollContainer--hasToolbar"
							style={styles.listScroll}
							role="list"
							aria-label="Conversations"
						>
							{listSessions.map((session, index) => (
								<RealSessionListItem
									key={
										session.session?.id ??
										session.chat?.id ??
										index
									}
									session={session}
									index={index}
									isBeforeActive={
										!!listSessions[index + 1] &&
										isRuntimeSessionActive(
											listSessions[index + 1]
										)
									}
									isAfterActive={
										!!listSessions[index - 1] &&
										isRuntimeSessionActive(
											listSessions[index - 1]
										)
									}
									isGroupStart={
										index === 0 ||
										isRuntimeSessionActive(
											listSessions[index - 1]
										)
									}
									isGroupEnd={
										index === listSessions.length - 1 ||
										isRuntimeSessionActive(
											listSessions[index + 1]
										)
									}
								/>
							))}
						</div>
					</div>
				</div>
				<ResizableHandle
					currentWidth={width}
					onResize={onResize}
					scrollTargetRef={listScrollRef}
					maxWidth={500}
				/>
			</AppOrisoRuntimeProviders>
		</aside>
	);
}

const consultantMatrixId = '@consultant-storybook:oriso.invalid';
const runtimeChatListItem = runtimeSessions.find(
	(item) => item.session?.id === STORY_ACTIVE_SESSION_ID
)!;
const consultantChatListItem: ListItemInterface = {
	...runtimeChatListItem,
	user: {
		...runtimeChatListItem.user,
		username: 'sanftes.alpaka.kala@oriso.invalid',
		displayName: 'Sanftes Alpaka Kala'
	},
	session: {
		...runtimeChatListItem.session,
		askerMatrixUserId: '@sanftes.alpaka:oriso.invalid',
		consultantMatrixUserId: consultantMatrixId,
		matrixRoomId: '!storybook-room-3363:oriso.invalid',
		topic: runtimeTopics[1]
	}
};
const consultantChatSessions = runtimeSessions.map((item) =>
	item.session?.id === STORY_ACTIVE_SESSION_ID ? consultantChatListItem : item
);
const consultantChatSession = buildExtendedSession(consultantChatListItem);
const chatRoomMembers = [
	{
		userId: consultantChatSession.item.askerMatrixUserId,
		name: 'Sanftes Alpaka Kala'
	},
	{ userId: consultantMatrixId, name: storybookConsultant.displayName }
];
const chatMatrixService = buildStageMatrixClientService({}, chatRoomMembers);
chatMatrixService.getClient().getUserId = () =>
	surfaceRole === 'asker'
		? consultantChatSession.item.askerMatrixUserId
		: consultantMatrixId;
const chatEmptyDraftScopes = [
	`scope:${consultantChatSession.item.id}|thread:main`,
	`scope:${consultantChatSession.rid}|thread:main`
];
const chatMessages: MessageItem[] = [
	{
		_id: '$consultant-chat-1',
		message:
			'Ich habe heute wieder starkes Verlangen und brauche kurz Orientierung.',
		messageDate: { str: 'Heute', date: null },
		messageTime: String(new Date('2026-03-18T09:18:00+01:00').getTime()),
		displayName: 'Sanftes Alpaka Kala',
		username: 'sanftes.alpaka.kala@oriso.invalid',
		askerMatrixUserId: consultantChatSession.item.askerMatrixUserId,
		userId: consultantChatSession.item.askerMatrixUserId,
		isNotRead: false,
		t: null,
		rid: consultantChatSession.rid
	},
	{
		_id: '$consultant-chat-2',
		message:
			'Danke, dass du dich meldest. Lass uns zuerst die nächsten 10 Minuten strukturieren.',
		messageDate: { str: '', date: null },
		messageTime: String(new Date('2026-03-18T09:21:00+01:00').getTime()),
		displayName: storybookConsultant.displayName,
		username: storybookConsultant.username,
		askerMatrixUserId: consultantChatSession.item.askerMatrixUserId,
		userId: consultantMatrixId,
		isNotRead: false,
		t: null,
		rid: consultantChatSession.rid
	},
	{
		_id: '$consultant-chat-3',
		message: 'Okay. Ich bin gerade zuhause und kann schreiben.',
		messageDate: { str: '', date: null },
		messageTime: String(new Date('2026-03-18T09:24:00+01:00').getTime()),
		displayName: 'Sanftes Alpaka Kala',
		username: 'sanftes.alpaka.kala@oriso.invalid',
		askerMatrixUserId: consultantChatSession.item.askerMatrixUserId,
		userId: consultantChatSession.item.askerMatrixUserId,
		isNotRead: false,
		t: null,
		rid: consultantChatSession.rid
	}
];
const noop = () => {};

/** One identity/provider scope for the production header, timeline and composer. */
function ConsultantChatProviders({ children }: { children: React.ReactNode }) {
	return (
		<AppOrisoRuntimeProviders
			sessions={
				surfaceRole === 'asker'
					? [consultantChatListItem]
					: consultantChatSessions
			}
		>
			<ServerSettingsContext.Provider
				value={{
					settings: [],
					settingsReady: true,
					getSetting: () => null
				}}
			>
				<ConsultantListContext.Provider
					value={{ consultantList: [], setConsultantList: noop }}
				>
					<ComposerStoryDecorator
						activeSession={consultantChatSession}
						userData={surfaceUserData()}
						roomMembers={chatRoomMembers}
						emptyDraftScopes={chatEmptyDraftScopes}
						emptyDraftIndex
					>
						<MatrixClientContext.Provider
							value={{
								matrixClientService: chatMatrixService,
								setMatrixClientService: noop
							}}
						>
							{children}
						</MatrixClientContext.Provider>
					</ComposerStoryDecorator>
				</ConsultantListContext.Provider>
			</ServerSettingsContext.Provider>
		</AppOrisoRuntimeProviders>
	);
}

function ChatPanel() {
	const { fromL } = useResponsive();
	return (
		<ConsultantChatProviders>
			<section
				className="session chatStage__card"
				tabIndex={-1}
				onMouseDown={focusSessionChromeOnPointerDown}
				aria-label="Chatraum"
			>
				<div className="chatStage__mainPane">
					<div>
						<SessionHeaderComponent
							bannedUsers={[]}
							hideBackButton={!fromL}
							callsInMenu={!fromL}
						/>
					</div>
					<div className="session__content" aria-label="Chatverlauf">
						{/* Same frame as `SessionItemComponent`: E2EE banner first,
						    then the timeline inside `.message-holder`. */}
						<div className="session__gameChromeFadeTarget">
							<EncryptionBanner />
						</div>
						<div className="message-holder">
							<MessageTimeline
								messages={chatMessages}
								clientName="Sanftes Alpaka Kala"
								isMyMessage={(userId) =>
									userId ===
									chatMatrixService.getClient().getUserId()
								}
								handleDecryptionErrors={noop}
								handleDecryptionSuccess={noop}
								e2eeParams={mockE2eeParams()}
							/>
						</div>
					</div>
					<MessageSubmitInterfaceComponent
						className="session__submit-interface"
						placeholder={
							surfaceRole === 'asker'
								? 'Nachricht schreiben'
								: 'Nachricht an ratsuchende Person'
						}
						onSendButton={noop}
						isTyping={noop}
						language="de"
					/>
				</div>
			</section>
		</ConsultantChatProviders>
	);
}

function AppOrisoConsultantChatSurface() {
	const [listWidth, setListWidth] = useState(400);

	return (
		<div
			className="appOrisoConsultantChatStory"
			style={
				{
					'--storybook-session-list-width': `${listWidth}px`
				} as React.CSSProperties
			}
		>
			<RuntimeSidebar />
			<SessionListPanel width={listWidth} onResize={setListWidth} />
			<div aria-hidden="true" />
			<ChatPanel />
		</div>
	);
}

function AppOrisoRoutingFetchMockDecorator({
	children
}: {
	children: React.ReactNode;
}) {
	// A layout effect, so the mocks are in place before the list's first
	// passive-effect fetch (drafts) (#1338).
	useLayoutEffect(() => installAppOrisoRoutingFetchMocks(), []);
	return <>{children}</>;
}

/**
 * FE#2287: the open conversation's appointment API (GET appointments, free
 * times, answers). Installed outermost, so it wraps the composer's mocks.
 */
function SurfaceAppointmentsFetchMock({
	children
}: {
	children: React.ReactNode;
}) {
	useLayoutEffect(() => {
		const previous = globalThis.fetch;
		globalThis.fetch = async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = requestUrl(input);
			const method = (
				init?.method ??
				(input instanceof Request ? input.method : 'GET')
			).toUpperCase();
			const path = url.split('?')[0];
			if (/\/sessions\/3363\/appointment-slots$/.test(path))
				return storybookJsonResponse(surfaceSlots ?? []);
			if (
				/\/sessions\/3363\/appointments$/.test(path) &&
				method === 'GET'
			)
				return storybookJsonResponse(surfaceAppointments ?? []);
			if (/\/sessions\/3363\/appointment/.test(path))
				return storybookJsonResponse(
					(surfaceAppointments ?? [])[0] ?? {}
				);
			return previous(input, init);
		};
		return () => {
			globalThis.fetch = previous;
		};
	}, []);
	return <>{children}</>;
}

const surfaceInDays = (days: number, hour: number) => {
	const date = new Date();
	date.setDate(date.getDate() + days);
	date.setHours(hour, 0, 0, 0);
	return date.toISOString();
};
/** Requested by the advice seeker in three days, waiting for the counsellor. */
const surfaceRequest = {
	id: 'storybook-request-3363',
	sessionId: 3363,
	startTime: surfaceInDays(3, 10),
	endTime: surfaceInDays(3, 11),
	status: 'REQUESTED',
	kind: 'VIDEO',
	counterpart: { displayName: 'Sanftes Alpaka Kala' }
};
/** Free times two to five days ahead; the first morning only on request. */
const surfaceFreeTimes = [2, 3, 5].flatMap((days, dayIndex) =>
	[9, 10, 14].map((hour) => ({
		startTime: surfaceInDays(days, hour),
		endTime: surfaceInDays(days, hour + 1),
		bookingMode: dayIndex === 0 && hour < 12 ? 'REQUEST' : 'INSTANT'
	}))
);

const surfaceStory = (
	role: 'consultant' | 'asker',
	appointments: unknown[],
	slots: unknown[] = []
) => ({
	decorators: [
		(Story: React.ComponentType) => (
			<SurfaceAppointmentsFetchMock>
				<Story />
			</SurfaceAppointmentsFetchMock>
		)
	],
	beforeEach: () => {
		surfaceRole = role;
		surfaceAppointments = appointments;
		surfaceSlots = slots;
		return () => {
			surfaceRole = 'consultant';
			surfaceAppointments = null;
			surfaceSlots = null;
		};
	},
	render: () => <AppOrisoConsultantChatSurface />
});

/** The split button below the header, once the appointments are read. */
const SPLIT_BUTTON =
	'[data-cy="room-next-appointment"] [data-cy="room-appointment-pennant"]';
const splitButtonShown = (canvasElement: HTMLElement) => () => {
	const found = canvasElement.querySelector<HTMLElement>(SPLIT_BUTTON);
	if (!found) throw new Error('appointment not shown yet');
	return found;
};

/** The visible ⋮ of the conversation header (desktop or phone button). */
const openHeaderMenu = async (canvasElement: HTMLElement) => {
	const trigger = await waitFor(
		() => {
			const found = Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					'.sessionMenu__icon'
				)
			).find((button) => button.getBoundingClientRect().width > 0);
			if (!found) throw new Error('header menu not shown yet');
			return found;
		},
		{ timeout: 5000 }
	);
	await userEvent.click(trigger);
};

/** The video button: in the header on desktop, a row of ⋮ on phones. */
const pressVideoButton = async (canvasElement: HTMLElement) => {
	const inHeader = await waitFor(
		() => {
			const header = canvasElement.querySelector('.sessionMenu__icon');
			if (!header) throw new Error('header not shown yet');
			return canvasElement.querySelector<HTMLElement>(
				'[data-cy="session-header-start-video-call"]'
			);
		},
		{ timeout: 5000 }
	);
	if (inHeader) {
		await userEvent.click(inHeader);
		return;
	}
	await openHeaderMenu(canvasElement);
	await userEvent.click(
		await waitFor(() => {
			const row = document.querySelector<HTMLElement>(
				'[data-cy="session-menu-start-video-call"]'
			);
			if (!row) throw new Error('video row not shown yet');
			return row;
		})
	);
};

const meta = {
	title: 'App.Oriso/Consultant chat surface',
	tags: ['autodocs'],
	globals: { backgrounds: { value: 'gray' } },
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: '/sessions/consultant/sessionView/session/3363'
		},
		design: [
			{
				type: 'figma',
				name: 'App.Oriso consultant chat',
				url: APP_ORISO_CHAT_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Design System M3 ORISO',
				url: ORISO_M3_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'Storybook MCP target for the App.Oriso consultant chat frame. ' +
					'Uses production SCSS for #597 focus rings: session list selected (`2px --m3-primary`), ' +
					'chat panel `.session` active border on chrome focus (not composer selected), ' +
					'session menu trigger shape on `aria-expanded`, and composer/send styles from ' +
					'`messageSubmitInterface` / `sendButton`. Consultant Chat uses the production ' +
					'`SessionHeaderComponent`, `MessageTimeline` and composer with one synthetic identity. ' +
					'The separate runtime shell mounts Routing/SessionsZone ' +
					'with deterministic fixtures so product-code drift stays visible. ' +
					'Below 900px the active chat sits above the full-width production mobile menu. ' +
					'Canonical menu variants: ' +
					'[All menu variants](?path=/docs/components-layout-navigationsidebar--docs), ' +
					'[Consultant desktop](?path=/story/components-layout-navigationsidebar--runtime-consultant-rail), ' +
					'[Consultant short rail](?path=/story/components-layout-navigationsidebar--runtime-consultant-rail-short), ' +
					'[Asker desktop](?path=/story/components-layout-navigationsidebar--runtime-asker-rail), ' +
					'[Consultant mobile](?path=/story/components-layout-navigationsidebar--runtime-consultant-mobile-375-shell), ' +
					'[Asker mobile](?path=/story/components-layout-navigationsidebar--runtime-asker-mobile). ' +
					'For the session list use [Session list column](?path=/story/components-session-list-session-list-column--toolbar-create-chat-and-cards).'
			}
		}
	}
} satisfies Meta<typeof AppOrisoConsultantChatSurface>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ConsultantChat: Story = {
	render: () => <AppOrisoConsultantChatSurface />,
	play: async ({ canvasElement }) => {
		const headerTitle = canvasElement.querySelector('.sessionInfo h3');
		await expect(headerTitle).not.toBeNull();
		await expect(headerTitle).toHaveTextContent('Sanftes Alpaka Kala');
		const header = canvasElement.querySelector('.sessionInfo')!;
		const mainPane = canvasElement.querySelector('.chatStage__mainPane')!;
		await expectTimelineTopFade(canvasElement);
		const topicTags = header.querySelectorAll(
			'.sessionInfo__metaInfo__content'
		);
		await expect(topicTags).toHaveLength(1);
		await expect(topicTags[0]).toHaveAttribute('title', 'Suchtprobleme');
		await expect(
			topicTags[0].querySelector('[aria-hidden]')
		).toHaveTextContent(/^Sucht$/);
		const topicBounds = topicTags[0].getBoundingClientRect();
		const headerBounds = header.getBoundingClientRect();
		await expect(topicBounds.left).toBeGreaterThanOrEqual(
			headerBounds.left
		);
		await expect(topicBounds.right).toBeLessThanOrEqual(headerBounds.right);
		await expect(topicBounds.bottom).toBeLessThanOrEqual(
			headerBounds.bottom + 1
		);
		const headerAvatars = header.querySelectorAll(
			'[data-cy="session-header-participants"] [data-testid="user-avatar"]'
		);
		await expect(headerAvatars.length).toBeGreaterThan(0);
		for (const avatar of headerAvatars) {
			await expect(Math.round(avatar.getBoundingClientRect().width)).toBe(
				48
			);
		}
		await expect(
			Math.abs(
				header.getBoundingClientRect().width - mainPane.clientWidth
			)
		).toBeLessThanOrEqual(1);
		await expect(header.getBoundingClientRect().right).toBeLessThanOrEqual(
			mainPane.getBoundingClientRect().right + 1
		);
		const titleStyle = getComputedStyle(headerTitle!);
		await expect(titleStyle.whiteSpace).toBe('nowrap');
		await expect(titleStyle.textOverflow).toBe('ellipsis');
		await expect(headerTitle!).toHaveAttribute(
			'title',
			'Sanftes Alpaka Kala'
		);
		await expect(
			headerTitle!.getBoundingClientRect().height
		).toBeLessThanOrEqual(Number.parseFloat(titleStyle.lineHeight) + 1);
		await expect(
			canvasElement.querySelector('.messageDateDivider__pill')
		).toHaveTextContent('Heute');
		await waitFor(() => {
			expect(
				canvasElement.querySelectorAll('.messageItem__timeRail')
			).toHaveLength(3);
		});
		await expect(
			Array.from(
				canvasElement.querySelectorAll('.messageItem__messageTime')
			).map((time) => time.textContent?.trim())
		).toEqual(['09:18', '09:21', '09:24']);
		await expect(
			canvasElement.querySelectorAll(
				'.messageItem__avatar [data-testid="user-avatar"]'
			)
		).toHaveLength(3);
		await waitFor(() => {
			for (const avatar of canvasElement.querySelectorAll(
				'.messageItem__avatar [data-testid="user-avatar"]'
			)) {
				expect(Math.round(avatar.getBoundingClientRect().width)).toBe(
					AVATAR_SIZES.message
				);
			}
		});
		const timeline =
			canvasElement.querySelector<HTMLElement>('.session__content')!;
		timeline.scrollTop = timeline.scrollHeight;
		await waitFor(() => {
			const lastTime = canvasElement
				.querySelectorAll('.messageItem__timeRail')[2]
				.getBoundingClientRect();
			const composer = canvasElement
				.querySelector('.messageSubmit__wrapper')!
				.getBoundingClientRect();
			expect(lastTime.bottom).toBeLessThanOrEqual(composer.top);
			expect(lastTime.top).toBeGreaterThanOrEqual(
				timeline.getBoundingClientRect().top
			);
		});
		const rail = canvasElement.querySelector('.appOrisoRuntimeRail');
		const navigation = rail?.querySelector('.navigation__wrapper');
		const routes = rail?.querySelectorAll('.navigation__item__top a');
		await expect(rail).not.toBeNull();
		await expect(navigation).not.toBeNull();
		await expect(routes?.length).toBeGreaterThan(1);
		const first = routes![0].getBoundingClientRect();
		const second = routes![1].getBoundingClientRect();
		const bounds = navigation!.getBoundingClientRect();
		if (window.innerWidth >= 900) {
			await expect(second.top).toBeGreaterThan(first.top);
			await expect(Math.abs(second.left - first.left)).toBeLessThan(1);
			await expect(first.right).toBeLessThanOrEqual(bounds.right + 1);
		} else {
			await expect(second.left).toBeGreaterThan(first.left);
			await expect(Math.abs(second.top - first.top)).toBeLessThan(1);
			await expect(bounds.width).toBeGreaterThanOrEqual(
				canvasElement.getBoundingClientRect().width - 1
			);
			await expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight);
			const chat = canvasElement.querySelector(
				'.appOrisoConsultantChatStory > .session'
			);
			await expect(chat).toBeVisible();
			await expect(
				chat!.getBoundingClientRect().bottom
			).toBeLessThanOrEqual(bounds.top);
		}
	}
};

/**
 * FE#2287, whole page: the advice seeker's request sits in the split button
 * below the header, marked "angefragt"; its menu answers it.
 */
export const CounsellorAppointmentRequest: Story = {
	name: 'Appointment request — counsellor answers from the split button',
	...surfaceStory('consultant', [surfaceRequest]),
	play: async ({ canvasElement }) => {
		const button = await waitFor(splitButtonShown(canvasElement), {
			timeout: 5000
		});
		await expect(button).toHaveTextContent(/^Angefragt · /);
		await userEvent.click(button);
		const body = within(document.body);
		await expect(
			await body.findByRole('menuitem', { name: /Termin bestätigen/ })
		).toBeVisible();
		await expect(
			body.getByRole('menuitem', { name: /Termin ablehnen/ })
		).toBeVisible();
	}
};

/** FE#2287, whole page: the advice seeker withdraws through the same menu. */
export const AskerAppointmentRequest: Story = {
	name: 'Appointment request — advice seeker sees it in the split button',
	...surfaceStory('asker', [surfaceRequest]),
	play: async ({ canvasElement }) => {
		const button = await waitFor(splitButtonShown(canvasElement), {
			timeout: 5000
		});
		await expect(button).toHaveTextContent(/^Angefragt · /);
		await userEvent.click(button);
		await expect(
			await within(document.body).findByRole('menuitem', {
				name: /Anfrage zurückziehen/
			})
		).toBeVisible();
	}
};

/** "Termin anlegen" stays a row of the header's ⋮ menu. */
export const CounsellorCreateAppointmentInMenu: Story = {
	name: 'Appointment — "Termin anlegen" in the header menu',
	...surfaceStory('consultant', []),
	play: async ({ canvasElement }) => {
		await openHeaderMenu(canvasElement);
		// The menu fades in: wait until the row is visible, not only mounted.
		await waitFor(() =>
			expect(
				document.querySelector(
					'[data-cy="session-menu-create-appointment"]'
				)
			).toBeVisible()
		);
	}
};

/** The advice seeker's video button shows the request instead of calling. */
export const AskerCallInfoOverConversation: Story = {
	name: 'Advice seeker — call information over the conversation',
	...surfaceStory('asker', [surfaceRequest]),
	play: async ({ canvasElement }) => {
		await waitFor(splitButtonShown(canvasElement), {
			timeout: 5000
		});
		await pressVideoButton(canvasElement);
		const dialog = await within(document.body).findByTestId(
			'asker-call-info'
		);
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(dialog).toHaveTextContent(/Angefragt · /);
	}
};

/** Without an appointment, "Termin anfragen" opens the free times. */
export const AskerSelfBookingOverConversation: Story = {
	name: 'Advice seeker — free times over the conversation',
	...surfaceStory('asker', [], surfaceFreeTimes),
	play: async ({ canvasElement }) => {
		await pressVideoButton(canvasElement);
		const body = within(document.body);
		await userEvent.click(
			await body.findByTestId('asker-call-info-request')
		);
		const dialog = await body.findByRole('dialog', { name: /Termin/ });
		await waitFor(() => expect(dialog).toBeVisible());
	}
};

export const RuntimeRoutingShellFutureZone: Story = {
	name: 'Runtime Routing Shell — future zone (ADR-021)',
	decorators: [
		(Story) => (
			<AppOrisoRoutingFetchMockDecorator>
				<Story />
			</AppOrisoRoutingFetchMockDecorator>
		)
	],
	beforeEach: () => {
		runtimeTimelineFixtures = true;
		return () => {
			runtimeTimelineFixtures = false;
		};
	},
	render: () => <AppOrisoRoutingRuntimeShell />,
	play: async ({ canvasElement }) => {
		const zone = await waitFor(
			() => {
				const found = canvasElement.querySelector<HTMLElement>(
					'[data-cy="sessions-list-timeline"]'
				);
				if (!found) throw new Error('future zone not mounted yet');
				return found;
			},
			{ timeout: 8000 }
		);
		// Two group dates (real room card) and the 1:1 appointment.
		await waitFor(() =>
			expect(
				zone.querySelectorAll('[data-cy="timeline-future"] .tlp__row')
			).toHaveLength(3)
		);
		// The 1:1 appointment of a conversation the list has not loaded yet.
		expect(
			Array.from(
				zone.querySelectorAll('[data-cy="timeline-entry"]'),
				(entry) => entry.textContent
			).join('\n')
		).toContain('Ratsuchende Lena');
		expect(zone.querySelector('[data-cy="timeline-now"]')).not.toBeNull();
		// The group's past card carries the clock circle.
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'.sessionsList__scrollContainer .upcomingAppointmentClock'
				)
			).not.toBeNull()
		);
	}
};

export const ConsultantChatOnPhone: Story = {
	...ConsultantChat,
	globals: { viewport: { value: 'phone375', isRotated: false } }
};

// FE#1134 contrast layer (Frank, 4 Dec 2026): Medium and High change how the
// whole screen is drawn. Every card and bubble gets a visible edge; High also
// flattens the surfaces (white / near black) and outlines the selected card in
// the brand ink.
const layerEdge = (element: Element) =>
	getComputedStyle(element).boxShadow.includes('inset');
const rootToken = (name: string) =>
	getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const expectContrastLayer = async (
	canvasElement: HTMLElement,
	surface: string | null
) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelectorAll('.sessionsListItem__content').length
		).toBeGreaterThan(1)
	);
	const bubble = canvasElement.querySelector('.messageItem__message')!;
	const card = canvasElement.querySelector(
		'.sessionsListItem:not(.sessionsListItem--active) .sessionsListItem__content'
	)!;
	await expect(layerEdge(bubble)).toBe(true);
	await expect(layerEdge(card)).toBe(true);
	await expect(rootToken('--oriso-layer-edge-width')).toBe('1px');
	if (surface) await expect(rootToken('--m3-surface')).toBe(surface);
	const selected = canvasElement.querySelector(
		'.sessionsListItem--active .sessionsListItem__content'
	)!;
	// The selected card is outlined in the brand ink, not in the neutral edge.
	const probe = document.createElement('span');
	probe.style.color = rootToken('--oriso-outline-rest');
	document.body.append(probe);
	const brandInk = getComputedStyle(probe).color;
	probe.remove();
	// The card animates its border colour (160ms): wait for it to settle.
	await waitFor(() =>
		expect(getComputedStyle(selected).borderTopColor).toBe(brandInk)
	);
};

export const ContrastLayerLightMedium: Story = {
	name: 'Contrast layer: light, medium',
	render: () => <AppOrisoConsultantChatSurface />,
	globals: { scheme: 'light', contrast: 'medium' },
	play: async ({ canvasElement }) => expectContrastLayer(canvasElement, null)
};

export const ContrastLayerLightHigh: Story = {
	name: 'Contrast layer: light, high',
	render: () => <AppOrisoConsultantChatSurface />,
	globals: { scheme: 'light', contrast: 'high' },
	play: async ({ canvasElement }) => {
		await expectContrastLayer(canvasElement, '#ffffff');
		await expect(rootToken('--oriso-layer-control-edge-width')).toBe('2px');
	}
};

export const ContrastLayerDarkMedium: Story = {
	name: 'Contrast layer: dark, medium (calm grey)',
	render: () => <AppOrisoConsultantChatSurface />,
	globals: { scheme: 'dark', contrast: 'medium' },
	play: async ({ canvasElement }) =>
		expectContrastLayer(canvasElement, '#1f1f20')
};

export const ContrastLayerDarkHigh: Story = {
	name: 'Contrast layer: dark, high',
	render: () => <AppOrisoConsultantChatSurface />,
	globals: { scheme: 'dark', contrast: 'high' },
	play: async ({ canvasElement }) => {
		await expectContrastLayer(canvasElement, '#131314');
		await expect(rootToken('--oriso-layer-control-edge-width')).toBe('2px');
	}
};

export const RuntimeRoutingShell: Story = {
	name: 'Runtime Routing Shell',
	decorators: [
		(Story) => (
			<AppOrisoRoutingFetchMockDecorator>
				<Story />
			</AppOrisoRoutingFetchMockDecorator>
		)
	],
	render: () => <AppOrisoRoutingRuntimeShell />
};

/** `toBeVisible` also passes for an element pushed below the window. */
const expectOnScreen = (element: HTMLElement) =>
	waitFor(() => {
		const { top, bottom, height } = element.getBoundingClientRect();
		expect(height).toBeGreaterThan(0);
		expect(top).toBeGreaterThanOrEqual(0);
		expect(bottom).toBeLessThanOrEqual(window.innerHeight);
	});

const expectLegalDialog = async (link: HTMLElement, title: string) => {
	await expectOnScreen(link);
	await userEvent.click(link);
	const dialog = await within(document.body).findByRole('dialog', {
		name: title
	});
	await userEvent.click(within(dialog).getByTestId('legal-modal-confirm'));
	await waitFor(() => expect(dialog).not.toBeInTheDocument());
};

/** #3117: privacy and imprint at the foot of the chat view, in a dialog. */
export const RuntimeRoutingShellPlatformLegal: Story = {
	...RuntimeRoutingShell,
	name: 'Runtime Routing Shell — privacy and imprint in the chat view',
	globals: { viewport: { value: 'desktop1024', isRotated: false } },
	play: async ({ canvasElement }) => {
		const footer = await waitFor(() => {
			const element =
				canvasElement.querySelector<HTMLElement>('.appLegalFooter');
			expect(element).not.toBeNull();
			return element!;
		});
		await expect(footer).toBeVisible();
		await expectLegalDialog(
			within(footer).getByRole('button', {
				name: 'Datenschutzerklärung'
			}),
			'Datenschutzerklärung'
		);
		await expectOnScreen(
			within(footer).getByRole('button', { name: 'Impressum' })
		);
	}
};

/** #3117: on a phone the two entries sit in "Mehr". */
export const RuntimeRoutingShellPlatformLegalOnPhone: Story = {
	...RuntimeRoutingShell,
	name: 'Runtime Routing Shell — privacy and imprint on a phone',
	globals: { viewport: { value: 'phone375', isRotated: false } },
	parameters: {
		router: { initialPath: '/sessions/consultant/sessionView' }
	},
	play: async ({ canvasElement }) => {
		const more = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.navigation__mobileMore'
			);
			expect(element).not.toBeNull();
			return element!;
		});
		await userEvent.click(more);
		const body = within(document.body);
		await expectLegalDialog(
			await body.findByRole('button', { name: 'Impressum' }),
			'Impressum'
		);
		await expectOnScreen(
			body.getByRole('button', { name: 'Datenschutzerklärung' })
		);
	}
};

/**
 * Frank, 2026-11-17: the collapsed list of "Anfragen" set "Aktuell liegen
 * keine Erstanfragen vor" one letter per line. The rail now keeps the search
 * (as the rail of "Meine Termine" does): one press opens the column with the
 * cursor in the search field. Gespräche shows the same button.
 */
export const RailKeepsTheSearch: Story = {
	name: 'Runtime Routing Shell — rail keeps the search, no empty text',
	globals: { viewport: { value: 'desktop1024', isRotated: false } },
	decorators: [
		(Story) => (
			<AppOrisoRoutingFetchMockDecorator>
				<Story />
			</AppOrisoRoutingFetchMockDecorator>
		)
	],
	beforeEach: () => {
		runtimeEmptyLists = true;
		return () => {
			runtimeEmptyLists = false;
		};
	},
	render: () => <AppOrisoRoutingRuntimeShell />,
	play: async ({ canvasElement }) => {
		const wrapper = () =>
			canvasElement.querySelector<HTMLElement>('.sessionsList__wrapper');
		const handle = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.sessionsList__wrapper .sessionsList__resizeHandle'
			);
			if (!found) throw new Error('list not mounted yet');
			return found;
		});
		const expectDivider = async () => {
			await waitFor(() => {
				const endHandle = wrapper()?.querySelector(
					'.sessionsList__resizeHandle--end'
				);
				expect(endHandle).not.toBeNull();
				const line = getComputedStyle(endHandle!, '::before');
				expect(line.width).toBe('1px');
				expect(line.backgroundColor).toBe('rgb(255, 255, 255)');
			});
		};
		await expectDivider();
		handle.focus();
		handle.dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Home', bubbles: true })
		);
		await waitFor(() =>
			expect(wrapper()!.getBoundingClientRect().width).toBe(80)
		);
		await expectDivider();
		// Gespräche: the rail starts with the search button.
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="session-list-rail-search"]'
				)
			).not.toBeNull()
		);

		canvasElement
			.querySelector<HTMLAnchorElement>(
				'a[href="/sessions/consultant/sessionPreview"]'
			)!
			.click();
		// Anfragen, empty: the search button, never the sentence.
		const railSearch = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLButtonElement>(
				'[data-cy="session-list-rail-search"]'
			);
			if (!found) throw new Error('enquiry rail not mounted yet');
			return found;
		});
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-tour-target="consultant-enquiries-list"]'
				)
			).not.toBeNull()
		);
		await expectDivider();
		await expect(
			canvasElement.querySelector('.sessionsList__emptyState')
		).toBeNull();

		railSearch.click();
		await waitFor(() =>
			expect(wrapper()!.getBoundingClientRect().width).toBe(420)
		);
		await waitFor(
			() =>
				expect(document.activeElement?.className).toContain(
					'sessionsListToolbar__searchInput'
				),
			{ timeout: 3000 }
		);
	}
};

/**
 * FE#1134 (Frank, 2026-11-30): one logic for every grip, in the production
 * routing shell ("Gespräche", 1440 px). The resting pill is grey; held, the
 * chat card to its right wears the 2 px active ring and the list none; the
 * pill sits in the middle of the visible gap, expanded and as a rail; the
 * rail keeps its conversations at most 12 px apart.
 */
export const RuntimeRoutingShellGrip: Story = {
	name: 'Runtime Routing Shell — grip: ring on the card, pill centred',
	globals: { viewport: { value: 'desktop1440', isRotated: false } },
	decorators: [
		(Story) => (
			<AppOrisoRoutingFetchMockDecorator>
				<Story />
			</AppOrisoRoutingFetchMockDecorator>
		)
	],
	render: () => <AppOrisoRoutingRuntimeShell naturalListColumn />,
	play: async ({ canvasElement }) => {
		const handle = await waitFor(
			() => {
				const found = canvasElement.querySelector<HTMLElement>(
					'.contentWrapper__list .sessionsList__resizeHandle--end'
				);
				if (!found) throw new Error('list not mounted yet');
				return found;
			},
			{ timeout: 10000 }
		);
		const card = await waitFor(
			() => {
				const found = canvasElement.querySelector<HTMLElement>(
					'.contentWrapper__detail .session.chatStage__card'
				);
				if (!found) throw new Error('chat card not mounted yet');
				return found;
			},
			{ timeout: 10000 }
		);
		const list = canvasElement.querySelector<HTMLElement>(
			'.contentWrapper__list .sessionsList__wrapper'
		)!;
		const listCards = rightmost(
			canvasElement,
			'.contentWrapper__list .sessionsListItem'
		);
		const cardLeft = leftOf(
			canvasElement,
			'.contentWrapper__detail .session.chatStage__card'
		);

		await expectRestingPillNeutral(handle);
		await expectPillCentred(handle, listCards, cardLeft);

		// Held: the card wears the ring, the list does not, nothing moves.
		const before = card.getBoundingClientRect();
		const release = await holdGrip(handle);
		await expectResizeRing(card);
		await expectNoResizeRing(list);
		await expect(card.getBoundingClientRect().toJSON()).toEqual(
			before.toJSON()
		);
		await release();
		await waitFor(() =>
			expect(getComputedStyle(card, '::after').content).toBe('none')
		);

		// The rail: pill still centred, conversations close together.
		await collapseWithGrip(handle);
		await waitFor(() =>
			expect(list.getBoundingClientRect().width).toBe(80)
		);
		await expectPillCentred(handle, listCards, cardLeft);
		await expectRailSpacing(
			Array.from(
				canvasElement.querySelectorAll(
					'.sessionRailList .sessionRailPill'
				)
			)
		);
		const railRelease = await holdGrip(handle);
		await expectResizeRing(card);
		await expectNoResizeRing(list);
		await railRelease();
	}
};

const styles = {
	listPanel: {
		position: 'relative',
		background: 'var(--m3-surface-container-high, #eae7e8)',
		// Keep the real handle visible in the gutter.
		overflow: 'visible',
		minHeight: 0,
		display: 'flex',
		flexDirection: 'column'
	} satisfies React.CSSProperties,
	listScroll: {
		height: 'calc(100% - 118px)',
		minHeight: 0
	} satisfies React.CSSProperties
};
