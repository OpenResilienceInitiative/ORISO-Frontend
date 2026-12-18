// @vitest-environment oriso-jsdom
/**
 * The REAL practice tours walk through the REAL app shell pieces
 * (tour host, navigation bar, practice surface + sandbox, session
 * containers) exactly as `Routing` wires them. Only Joyride's overlay is
 * captured (as in `ProductTourAdapter.component.test.tsx`) and browser gaps
 * are filled; anchors, routes, advance conditions and events are real.
 */
import React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { Context as ResponsiveContext } from 'react-responsive';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createInstance } from 'i18next';
import { createStore, Provider as JotaiProvider } from 'jotai';
// Preload the lazy composer and session view during collection.
import '../components/messageSubmitInterface/messageSubmitInterfaceComponent';
import '../components/session/SessionView';
import { SessionsZone } from '../components/app/SessionsZone';
import { NavigationBar } from '../components/app/NavigationBar';
import { LiveChatAvailability } from '../components/profile/LiveChatAvailability';
import { Header } from '../components/header/Header';
import { RouterConfigConsultant } from '../components/app/RouterConfig';
import { CalendarPageWired } from '../components/calendar/CalendarPageWired';
import {
	readNewEntryWithDate,
	writeNewEntryWithDate
} from '../components/calendar/calendarPreferences';
import { NotificationsCenter } from '../components/notificationsCenter/NotificationsCenter';
import { Walkthrough } from '../components/walkthrough/Walkthrough';
import { tourLaunchRequestAtom } from '../components/productTour/tourLaunchState';
import { subscribeToTourEvent } from '../components/productTour/tourEvents';
import {
	AppConfigContext,
	ConsultantListContext,
	ConsultingTypesContext,
	NotificationsContext,
	ServerSettingsContext,
	TenantContext,
	TopicsContext,
	UserDataContext
} from '../globalState';
import { LocaleContext } from '../globalState/context/LocaleContext';
import { LanguagesContext } from '../globalState/provider/LanguagesProvider';
import { MatrixClientContext } from '../globalState/context/MatrixClientContext';
import { SessionsDataContext } from '../globalState/provider/SessionsDataProvider';
import { ModalProvider } from '../globalState/provider/ModalProvider';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../services/matrixClientRegistry';
import { replaceTenantSettings } from '../utils/tenantSettingsHelper';
import { config } from '../resources/scripts/config';
import { teardownLocalSession } from '../components/logout/logout';
import { MatrixClientService } from '../services/matrixClientService';
import { PracticeLayer } from './PracticeLayer';
import { PracticeSurface } from './PracticeSurface';
import { TourOverviewSection } from '../components/productTour/TourOverviewSection';
import {
	consultantWalkthroughTour,
	frontendTours
} from '../components/productTour/tourDefinitions';
import { practiceCalendarTour, practiceHostedTours } from './practiceTours';
import { COMPACT_MAX_WIDTH } from '../components/calendar/calendarViews';
import { practiceCounsellorFixture } from './fixtures/practiceCounsellorFixture';
import { getPracticeNetworkGuard, getPracticeSnapshot } from './practiceMode';
import {
	PRACTICE_TOUR_EVENTS,
	type PracticeTourEventName
} from './practiceTourEvents';
import {
	createTestScript,
	practiceScriptBlock
} from './script/scriptTestSupport';
import { PRACTICE_ENQUIRIES_ROUTE } from './practiceRoutes';
import { isPracticeId } from './practiceIds';
import { PRACTICE_CALL_TARGETS } from './practiceCallTargets';
import {
	CHROME_LIKE_VOICES,
	installFakeMedia,
	installFakeSpeech
} from './practiceCallMedia.testkit';
import { callManager } from '../services/CallManager';
import {
	LIVE_CHAT_AVAILABILITY_ACK_STORAGE_KEY,
	LIVE_CHAT_AVAILABILITY_LOSS_STORAGE_KEY,
	LIVE_CHAT_AVAILABILITY_STORAGE_KEY
} from '../utils/liveChatAvailabilityStorage';

vi.hoisted(() => {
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
});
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
vi.mock('lottie-react', () => ({ default: () => null }));
// The legacy overlays ("Chat beenden") trap the focus; jsdom has no layout
// for focus-trap's tabbable check.
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));

/** Joyride draws the overlay only; the adapter drives it through these props. */
let joyride: {
	run: boolean;
	stepIndex: number;
	steps: Array<{ target: string }>;
	onEvent: (data: any) => void;
} | null = null;
vi.mock('react-joyride', async () => {
	const actual: any = await vi.importActual('react-joyride');
	const { useEffect } = await vi.importActual<typeof React>('react');
	return {
		...actual,
		Joyride: (props: any) => {
			// A render can be discarded. Publish steps in the same effect phase
			// as the adapter’s click listener.
			useEffect(() => {
				joyride = props;
				return () => {
					joyride = null;
				};
			}, [props]);
			return null;
		}
	};
});

/** The Einführung: practice where it can run, watch-only elsewhere (FE#2545). */
const INTRO = 'consultant-walkthrough';
const SUPERVISION = 'consultant-practice-supervision';
const LIVE_CHAT = 'consultant-live-chat';
const GROUP_CIRCLE = 'consultant-group-circle';
const CALENDAR = 'consultant-calendar';
const CALENDAR_ROUTE = '/booking/events';
const TIMELINE = 'consultant-timeline';
const TIMELINE_ROUTE = '/notifications';
/** The counsellor's real Beratungsstelle (the fixture's), read by the shell. */
/** The counsellor's own Beratungsstellen, as the create entry reads them. */
const REAL_AGENCIES_URL = /^\/service\/agencies\/(\d+(?:,\d+)*)$/;
const SECOND_AGENCY = { id: 4712, name: 'Zweite echte Beratungsstelle' };
const HELP_ROUTE = '/profile/hilfe/rundgaenge';
/** The texts the page's German script shows; the catalogue is the source. */
const SCRIPT = createTestScript('de');
const TUTORIAL_PROGRESS = '/service/users/tutorials/progress';
/** The real availability (GET/PUT) and its heartbeat (POST) share this path. */
const LIVE_CHAT_AVAILABILITY =
	'/service/conversations/consultants/availability';
const SETTINGS_ROUTE = '/profile/aktivitaeten/abwesenheit';
const LIVE_CHAT_STORAGE_KEYS = [
	LIVE_CHAT_AVAILABILITY_STORAGE_KEY,
	LIVE_CHAT_AVAILABILITY_LOSS_STORAGE_KEY,
	LIVE_CHAT_AVAILABILITY_ACK_STORAGE_KEY
];

interface NetworkCall {
	method: string;
	url: string;
	/** The tutorial progress status a PUT writes. */
	status?: string;
	/** Sent while practice mode was on (the guard and the fake were in place). */
	practising?: boolean;
}
const network: NetworkCall[] = [];
/** The Beratungsstelle's own settings in its real read; none by default. */
let realAgencySettings: Record<string, unknown> | undefined;
const networkFetch = vi.fn(
	async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = input instanceof Request ? input : null;
		const method = (init?.method || request?.method || 'GET').toUpperCase();
		const url = request ? request.url : String(input);
		const body = init?.body ?? (await request?.clone().text());
		const status =
			typeof body === 'string' && body
				? JSON.parse(body).status
				: undefined;
		network.push({
			method,
			url,
			status,
			practising: getPracticeSnapshot().status !== 'inactive'
		});
		// A real read the create entry needs: the Beratungsstelle's own
		// settings, without policies, so the Träger's flags decide.
		const agencyIds =
			method === 'GET' && REAL_AGENCIES_URL.exec(new URL(url).pathname);
		if (agencyIds) {
			const ids = agencyIds[1].split(',').map(Number);
			return new Response(
				JSON.stringify(
					ids.map((id) => ({
						id,
						...(realAgencySettings && {
							settings: realAgencySettings
						})
					}))
				),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				}
			);
		}
		if (url.includes(TUTORIAL_PROGRESS)) {
			return method === 'GET'
				? new Response('[]', {
						status: 200,
						headers: { 'Content-Type': 'application/json' }
					})
				: new Response(null, { status: 204 });
		}
		// The counsellor is really NOT available; only the read is answered.
		if (method === 'GET' && url.endsWith(LIVE_CHAT_AVAILABILITY)) {
			return new Response(JSON.stringify({ available: false }), {
				status: 200,
				headers: { 'Content-Type': 'application/json' }
			});
		}
		throw new Error('network is not reachable in the practice flow proof');
	}
);

/** The real Matrix service keeps living in the page; practice must never write to it. */
const realMatrixWrites: string[] = [];
const realMatrixService = new Proxy(
	{},
	{
		get: (_target, key) => {
			if (
				typeof key === 'string' &&
				/^(send|set|join|invite|leave|redact|create)/.test(key)
			) {
				realMatrixWrites.push(key);
			}
			// A subscription (`onClientChange`, …) hands back its unsubscribe,
			// as the real service does; effects return it.
			if (typeof key === 'string' && /^on[A-Z]/.test(key)) {
				return () => () => undefined;
			}
			return () => null;
		}
	}
);

const appNotifications = {
	notifications: [],
	notificationFeed: [],
	visibleUnreadCount: 0,
	hiddenUnreadInLoadedPages: 0,
	addNotification: vi.fn(),
	addEventNotification: vi.fn()
};
const storageWrites: string[] = [];
const appSessionsDispatch = vi.fn();
const translations = createInstance().use(initReactI18next);
const counsellor = practiceCounsellorFixture({ isWalkThroughEnabled: false });
const appConfig = {
	...config,
	enableWalkthrough: true,
	releaseToggles: { ...config.releaseToggles, enablePracticeArea: true }
};

function RouteProbe() {
	const { pathname, search } = useLocation();
	return <output data-testid="route">{`${pathname}${search}`}</output>;
}
const route = () => screen.getByTestId('route').textContent;
/** The header's switch to the Element client (all real rooms). */
const uiVersionSwitch = () => screen.queryByLabelText('app.ui.classic');

const renderApp = ({
	teamDiscussion = true,
	practiceArea = true,
	width = 1440,
	strictMode = false,
	/** Gesprächskreise on, and the counsellor may create and start one. */
	groupCircle = false,
	/** Only the circle format: the create flow skips its format picker. */
	circleOnly = false,
	/** A second Beratungsstelle: the circle settings preselect none. */
	twoAgencies = false,
	liveChatViaSidebar = false,
	/** More tenant flags, e.g. calls switched off. */
	tenantFlags = {} as Record<string, boolean>,
	/** The counsellor's own auto-start switch for the Einführung. */
	walkThroughEnabled = false
} = {}) => {
	const settings = {
		...appConfig,
		releaseToggles: {
			...appConfig.releaseToggles,
			enablePracticeArea: practiceArea
		}
	};
	const flags = {
		featureTeamDiscussionEnabled: teamDiscussion,
		featureSupervisionEnabled: true,
		...(groupCircle && { featureGroupChatV2Enabled: true }),
		...(circleOnly && {
			featureInternalGroupChatEnabled: false,
			featureDirectInviteChatEnabled: false,
			featureDirectInviteAudioEnabled: false,
			featureDirectInviteVideoEnabled: false
		}),
		...tenantFlags
	};
	const baseUser = {
		...counsellor,
		isWalkThroughEnabled: walkThroughEnabled
	};
	const userData = groupCircle
		? {
				...baseUser,
				grantedAuthorities: [
					...baseUser.grantedAuthorities,
					'AUTHORIZATION_CREATE_NEW_CHAT'
				],
				agencies: twoAgencies
					? [
							...counsellor.agencies,
							{ ...counsellor.agencies[0], ...SECOND_AGENCY }
						]
					: counsellor.agencies
			}
		: baseUser;
	// Replace, not merge: one test's flags must not leak into the next.
	replaceTenantSettings(flags as any);
	const store = createStore();
	const routerConfig = RouterConfigConsultant(settings);
	const providers: [React.Context<any>, any][] = [
		[AppConfigContext, settings],
		[ResponsiveContext, { width }],
		[
			UserDataContext,
			{
				userData: { ...userData, liveChatViaSidebar },
				setUserData: vi.fn()
			}
		],
		[TenantContext, { tenant: { id: 1, settings: flags }, setTenant() {} }],
		[
			ConsultantListContext,
			{ consultantList: [], setConsultantList: vi.fn() }
		],
		[ServerSettingsContext, { getSetting: () => undefined }],
		[TopicsContext, { topics: [], setTopics: vi.fn() }],
		[
			ConsultingTypesContext,
			{
				consultingTypes: [
					{
						id: 0,
						isVideoCallAllowed: false,
						// Every real consulting type carries it; the circle's
						// waiting room reads it.
						groupChat: { isGroupChat: false }
					}
				],
				setConsultingTypes: vi.fn()
			}
		],
		[NotificationsContext, appNotifications],
		[
			LocaleContext,
			{
				locale: 'de',
				locales: ['de'],
				selectableLocales: ['de'],
				setLocale: vi.fn(),
				initLocale: 'de'
			}
		],
		[LanguagesContext, { fixed: ['de'], spoken: [] }],
		// The app-level store the navigation bar reads: practice must not fill it.
		[SessionsDataContext, { sessions: [], dispatch: appSessionsDispatch }],
		[
			MatrixClientContext,
			{
				matrixClientService: realMatrixService,
				setMatrixClientService: vi.fn()
			}
		]
	];
	const app = (viewportWidth = width) => (
		<I18nextProvider i18n={translations}>
			<JotaiProvider store={store}>
				<MemoryRouter initialEntries={[HELP_ROUTE]}>
					{providers.reduceRight(
						(child, [Context, value]) => (
							<Context.Provider
								value={
									Context === ResponsiveContext
										? { width: viewportWidth }
										: value
								}
							>
								{child}
							</Context.Provider>
						),
						// The shell as `Routing` wires it, below `PracticeLayer`.
						// The app's modal stack (`ModalProvider` in the global
						// state) carries the legacy confirmations, e.g. "Chat
						// beenden".
						<ModalProvider>
							<PracticeLayer>
								<Walkthrough />
								<NavigationBar
									routerConfig={routerConfig}
									onLogout={() => undefined}
								/>
								<Header />
								<RouteProbe />
								<PracticeSurface>
									<Routes>
										<Route
											path="sessions/*"
											element={
												<SessionsZone
													routerConfig={routerConfig}
												/>
											}
										/>
										<Route
											path={CALENDAR_ROUTE.slice(1)}
											element={<CalendarPageWired />}
										/>
										<Route
											path={SETTINGS_ROUTE.slice(1)}
											element={<LiveChatAvailability />}
										/>
										<Route
											path={TIMELINE_ROUTE.slice(1)}
											element={<NotificationsCenter />}
										/>
										<Route
											path="*"
											element={
												<div data-testid="help-page">
													<TourOverviewSection />
												</div>
											}
										/>
									</Routes>
								</PracticeSurface>
							</PracticeLayer>
						</ModalProvider>
					)}
				</MemoryRouter>
			</JotaiProvider>
		</I18nextProvider>
	);
	const view = render(app(), {
		wrapper: strictMode ? React.StrictMode : undefined
	});
	const resize = (viewportWidth: number) => view.rerender(app(viewportWidth));
	/** Starts a tour from its real card in Help → Rundgänge. */
	const start = async (tourId: string) => {
		const title = [...frontendTours, ...practiceHostedTours].find(
			(tour) => tour.id === tourId
		)!.titleKey;
		const card = (
			await screen.findByRole('heading', { name: title }, SLOW)
		).closest('li')!;
		fireEvent.click(
			within(card).getByRole('button', {
				name: 'walkthrough.overview.action.start'
			})
		);
	};
	/** A launch request that did not come from a card (e.g. a stale one). */
	const request = (tourId: string, mode: 'start' | 'restart' = 'start') =>
		act(() =>
			store.set(tourLaunchRequestAtom, {
				tourId,
				mode,
				requestedAt: Date.now()
			})
		);
	return { ...view, store, start, request, resize };
};

beforeEach(async () => {
	joyride = null;
	network.length = 0;
	realAgencySettings = undefined;
	realMatrixWrites.length = 0;
	storageWrites.length = 0;
	networkFetch.mockClear();
	appNotifications.addEventNotification.mockClear();
	appSessionsDispatch.mockClear();
	vi.stubGlobal('fetch', networkFetch);
	vi.stubGlobal('indexedDB', { open: vi.fn() });
	await translations.init({
		lng: 'de',
		fallbackLng: 'de',
		// Product keys render as themselves; only the practice script has texts.
		resources: {
			de: { translation: { practiceScript: practiceScriptBlock('de') } }
		},
		interpolation: { escapeValue: false }
	});
	localStorage.clear();
	sessionStorage.clear();
	// The portal root of the legacy overlays, as in `public/index.html`.
	if (!document.getElementById('overlay')) {
		const overlayRoot = document.createElement('div');
		overlayRoot.id = 'overlay';
		document.body.appendChild(overlayRoot);
	}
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
	setMatrixClientServiceRef(realMatrixService as any);
	const setItem = Storage.prototype.setItem;
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
		this: Storage,
		key: string,
		value: string
	) {
		// The shell's own writes before practice starts are not practice state.
		if (getPracticeSnapshot().status !== 'inactive')
			storageWrites.push(key);
		setItem.call(this, key, value);
	});
});

afterEach(async () => {
	cleanup();
	await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	expect(getPracticeSnapshot().status).toBe('inactive');
	expect(getMatrixClientService()).toBe(realMatrixService);
	setMatrixClientServiceRef(null);
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const SLOW = { timeout: 15000 };

/** The step the tour shows now: its index, and its anchor live in the page. */
const expectStep = async (index: number) => {
	await waitFor(() => {
		expect(
			joyride?.run,
			`Expected active step ${index}; current index ${joyride?.stepIndex}; route ${route()}`
		).toBe(true);
		expect(joyride?.stepIndex).toBe(index);
	}, SLOW);
	const { target } = joyride!.steps[index];
	if (target !== 'body') {
		expect(document.querySelector(target), target).toBeTruthy();
	}
	return target === 'body'
		? null
		: document.querySelector<HTMLElement>(target)!;
};

/** The step that points at this tour target, in the resolved run. */
const stepIndexOf = (name: string) => {
	const index =
		joyride?.steps.findIndex(
			({ target }) => target === `[data-tour-target="${name}"]`
		) ?? -1;
	expect(index, name).toBeGreaterThanOrEqual(0);
	return index;
};

const pressNext = (index: number) =>
	act(() => {
		joyride!.onEvent({
			action: 'next',
			index,
			status: 'running',
			type: 'step:after'
		});
	});

/** The real action makes the world emit the step's event, exactly once. */
const afterWorldEvent = async (
	name: PracticeTourEventName,
	action: () => Promise<void>
) => {
	const seen = vi.fn();
	const off = subscribeToTourEvent(name, seen);
	try {
		await action();
		await waitFor(() => expect(seen).toHaveBeenCalled(), SLOW);
		expect(seen).toHaveBeenCalledTimes(1);
	} finally {
		off();
	}
};

const liveEditor = (scope: () => HTMLElement | null) => {
	const editor = scope()?.querySelector<any>(
		'.ProseMirror[contenteditable="true"]'
	)?.editor;
	return editor && !editor.isDestroyed ? editor : null;
};

/** Types through the real TipTap editor and presses the real send button. */
const typeAndSend = async (scope: () => HTMLElement | null, text: string) => {
	await waitFor(() => {
		const editor = liveEditor(scope);
		expect(editor).toBeTruthy();
		if (!editor.getText().includes(text)) {
			act(() => {
				editor.chain().focus().insertContent(text).run();
			});
		}
		expect(liveEditor(scope)?.getText()).toContain(text);
	}, SLOW);
	const send = await waitFor(() => {
		const button = within(scope()!).getByRole('button', {
			name: 'enquiry.write.input.button.title'
		});
		expect(button.hasAttribute('disabled')).toBe(false);
		return button;
	});
	await act(async () => {
		fireEvent.click(send);
	});
};

const textOf = (selector: string) =>
	document.querySelector(selector)?.textContent ?? '';

/** A practice id anywhere in the path or the query, e.g. a search for "-1". */
const addressesPractice = (href: string) => {
	const url = new URL(href, 'http://localhost');
	return [
		...url.pathname.split('/').map(decodeURIComponent),
		...url.searchParams.values()
	].some((part) => isPracticeId(part) || part.includes('practice'));
};

/** The page-level safety net: nothing of the practice world left the page. */
const expectNothingLeftThePracticeWorld = () => {
	const writes = network.filter(({ method }) => method !== 'GET');
	expect(
		writes.filter(({ url }) => !url.includes(TUTORIAL_PROGRESS))
	).toEqual([]);
	expect(network.filter(({ url }) => addressesPractice(url))).toEqual([]);
	expect(realMatrixWrites).toEqual([]);
	expect(storageWrites).toEqual([]);
	expect(appNotifications.addEventNotification).not.toHaveBeenCalled();
	expect(appSessionsDispatch).not.toHaveBeenCalled();
	expect(getPracticeNetworkGuard()?.blockedRequests ?? []).toEqual([]);
};

/** The availability keys the real toggle shares between tabs. */
const liveChatStorage = () =>
	LIVE_CHAT_STORAGE_KEYS.map((key) => [key, localStorage.getItem(key)]);
const settingsSwitch = () =>
	screen.getByRole<HTMLInputElement>('switch', {
		name: 'profile.functions.liveChat.toggleLabel'
	});
const railToggle = () =>
	document.querySelector<HTMLElement>(
		'[data-tour-target="livechat-availability-toggle"]'
	)!;
const sidebarPreference = () =>
	screen.getByRole<HTMLInputElement>('checkbox', {
		name: 'profile.functions.liveChat.viaSidebar.label'
	});

/**
 * The availability step uses the profile switch before trying the rail.
 */
const switchPracticeAvailabilityOn = async (control: () => HTMLElement) => {
	const step = stepIndexOf('livechat-availability-control');
	const target = await expectStep(step);
	expect(route()).toBe(SETTINGS_ROUTE);
	// The anchor is the control, or sits inside it (the rail button).
	expect(target!.contains(control()) || control().contains(target)).toBe(
		true
	);
	// Practice starts "off", whatever the real state.
	expect(
		control().getAttribute('aria-checked') ??
			String((control() as HTMLInputElement).checked)
	).toBe('false');
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.liveChatAvailable, async () => {
		fireEvent.click(control());
	});
};

/**
 * Nothing reached the real availability: no PUT, no heartbeat POST, no
 * shared preference, lease or loss record in localStorage.
 */
const expectRealAvailabilityUntouched = (before: unknown) => {
	expect(
		network.filter(
			({ method, url }) =>
				url.includes(LIVE_CHAT_AVAILABILITY) && method !== 'GET'
		)
	).toEqual([]);
	expect(
		storageWrites.filter((key) => key.startsWith('oriso_liveChat'))
	).toEqual([]);
	expect(liveChatStorage()).toEqual(before);
};

/**
 * The Einführung (FE#2545) up to the open practice enquiry: the intro, the
 * Anfragen list, then a click on the practice enquiry.
 */
const openThePracticeEnquiry = async () => {
	// 1: welcome, in practice; Next.
	await expectStep(0);
	expect(getPracticeSnapshot().status).toBe('active');
	expect(uiVersionSwitch()).toBeNull();
	pressNext(0);

	// 2: the real Anfragen list holds the practice enquiry only; Next.
	await expectStep(1);
	expect(route()).toBe(PRACTICE_ENQUIRIES_ROUTE);
	await waitFor(
		() =>
			expect(
				document.querySelectorAll('[data-cy="session-list-item"]')
			).toHaveLength(1),
		SLOW
	);
	pressNext(1);

	// 3: the practice enquiry, the only row of the real list; click it.
	await expectStep(2);
	expect(route()).toBe(PRACTICE_ENQUIRIES_ROUTE);
	const listItemSelector = joyride!.steps[2].target;
	// Restart remounts the sandbox list. A row captured before that swap is
	// detached, and fireEvent on it never reaches the tour's document listener.
	await waitFor(() => {
		const row = document.querySelector<HTMLElement>(listItemSelector);
		expect(row?.isConnected).toBe(true);
		expect(row?.textContent).toContain(SCRIPT.cast.asker.displayName);
	}, SLOW);
	await act(async () => {
		fireEvent.click(document.querySelector<HTMLElement>(listItemSelector)!);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
	});
};

/** The Einführung from the accept (step 4) to the archive (step 8). */
const acceptAnswerAndLookAround = async () => {
	// 4: the real accept button; click it.
	const accept = await expectStep(3);
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.enquiryAccepted, async () => {
		fireEvent.click(accept!);
	});
	await waitFor(
		() => expect(route()).toMatch(/sessionView\/!practice-1/),
		SLOW
	);

	// 5: the Erstantwort and the asker's message above the composer; the
	// reply is answered by the script.
	await expectStep(4);
	await waitFor(
		() =>
			expect(textOf('.chatStage__mainPane')).toContain(
				SCRIPT.texts.askerFirstMessage
			),
		SLOW
	);
	// No attachments while practising, not even by drag and drop.
	expect(document.querySelector('.dragAndDropArea')).toBeNull();
	const reply = 'Hallo Sam, schön, dass Sie sich melden.';
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.messageSent, () =>
		typeAndSend(() => document.querySelector('.chatStage__mainPane'), reply)
	);

	// 6: the answer is there, in the conversation; Next.
	await expectStep(5);
	await waitFor(
		() =>
			expect(textOf('.chatStage__mainPane')).toContain(
				SCRIPT.texts.askerReply
			),
		SLOW
	);
	pressNext(5);

	// 7: "Meine Beratungen" now holds the accepted practice case; Next.
	const sessions = await expectStep(6);
	expect(route()).toBe('/sessions/consultant/sessionView');
	await waitFor(
		() =>
			expect(sessions!.textContent).toContain(
				SCRIPT.cast.asker.displayName
			),
		SLOW
	);
	pressNext(6);

	// 8: the real "Archiv" chip, on the practice archive (empty); Next.
	await expectStep(7);
	expect(route()).toBe(
		'/sessions/consultant/sessionView?sessionListTab=archive'
	);
	pressNext(7);
};

/** The last step: completion is written, practice ends, back to Help. */
const finish = async (at: number) => {
	await expectStep(at);
	pressNext(at);
	await waitFor(
		() => expect(getPracticeSnapshot().status).toBe('inactive'),
		SLOW
	);
	expect(route()).toBe(HELP_ROUTE);
	expect(screen.getByTestId('help-page')).toBeTruthy();
	expect(uiVersionSwitch()).not.toBeNull();
	expect(window.fetch).toBe(networkFetch);
	expect(progressWrites()).toContain('completed');
	expectNothingLeftThePracticeWorld();
};

const progressWrites = () =>
	network
		.filter(
			({ method, url }) =>
				method === 'PUT' && url.includes(TUTORIAL_PROGRESS)
		)
		.map(({ status }) => status);

/**
 * The tour step's X: the only exit from practice (P0 Übungen). The X calls
 * `controls.skip('button_close')`, which Joyride reports as a skipped tour
 * end; this sends that same event shape.
 */
const closeTour = () =>
	act(() => {
		joyride!.onEvent({
			action: 'skip',
			index: joyride!.stepIndex,
			status: 'skipped',
			type: 'tour:end'
		});
	});

/**
 * The Gesprächskreis flow from the settings on (FE#2545): "Erstellen" makes
 * the circle in memory, the list opens it, the Chat-Info shows participants
 * and the invite actions, "Bearbeiten" saves in memory and the list opens it
 * again; the waiting room's start opens the practice call (D3, revised), the
 * counsellor mutes, turns the camera off, minimises into the dock, expands
 * and leaves, ends the circle with "Chat beenden", and the tour completes.
 * `cameraAllowed: false` refuses camera and microphone like a browser and
 * offers only network speech voices, so Carimat murmurs instead of speaking;
 * `endInCall` closes the tour (its X) while the call is on screen.
 */
const createOpenStartAndCall = async (
	configureIndex: number,
	{
		agency,
		cameraAllowed = true,
		endInCall = false
	}: {
		agency?: string;
		cameraAllowed?: boolean;
		endInCall?: boolean;
	} = {}
) => {
	// The settings card: what "Erstellen" needs is filled in there, inside
	// the spotlight; then Next.
	const card = await expectStep(configureIndex);
	// What Joyride reports when it shows the tooltip (the mock does not):
	// the run's progress then names this step.
	act(() => {
		joyride!.onEvent({
			action: 'update',
			index: configureIndex,
			lifecycle: 'tooltip',
			status: 'running',
			type: 'tooltip'
		});
	});
	expect(joyride!.steps[configureIndex]).toMatchObject({
		disableFocusTrap: true
	});
	expect(joyride!.steps[configureIndex]).not.toHaveProperty(
		'blockTargetInteraction'
	);
	if (agency) {
		fireEvent.mouseDown(within(card!).getByRole('combobox'));
		fireEvent.click(await screen.findByRole('option', { name: agency }));
	}
	// "Erstellen" sits in the card, but waits for its own step: a create
	// here would leave the settings and stop the run at the next step.
	const createInCard = document.querySelector<HTMLButtonElement>(
		'[data-tour-target="groupchat-circle-create"]'
	)!;
	await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	expect(createInCard.disabled).toBe(true);
	fireEvent.click(createInCard);
	await expectStep(configureIndex);
	pressNext(configureIndex);

	// The real "Erstellen" of the settings; the circle is made in memory.
	const settingsIndex = configureIndex + 1;
	const settings = await expectStep(settingsIndex);
	await waitFor(() => expect(settings!.hasAttribute('disabled')).toBe(false));
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.circleCreated, async () => {
		fireEvent.click(settings!);
	});

	// Back in the list (no share dialog): the new circle; click it.
	const open = settingsIndex + 1;
	await expectStep(open);
	await waitFor(
		() => expect(route()).toBe('/sessions/consultant/sessionView'),
		SLOW
	);
	expect(screen.queryByRole('dialog')).toBeNull();
	const rowSelector = joyride!.steps[open].target;
	await waitFor(() => {
		const row = document.querySelector<HTMLElement>(rowSelector);
		expect(row?.isConnected).toBe(true);
		expect(row?.textContent).toContain(SCRIPT.names.topic);
	}, SLOW);
	await act(async () => {
		fireEvent.click(document.querySelector<HTMLElement>(rowSelector)!);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
	});
	await waitFor(
		() => expect(route()).toMatch(/sessionView\/!practice-4[^/]*\/-2/),
		SLOW
	);

	// Before the start: "Weitere Funktionen" → "Informationen & Einstellungen",
	// the Chat-Info dialog route.
	const info = await expectStep(open + 1);
	expect(info!.getAttribute('aria-label')).toBe('app.menu');
	await act(async () => {
		fireEvent.click(info!);
	});
	await act(async () => {
		fireEvent.click(await screen.findByText('chatFlyout.groupChatInfo'));
	});
	await waitFor(() => expect(route()).toMatch(/\/groupChatInfo$/), SLOW);

	// Participants and roles: an explanation; Next.
	await expectStep(open + 2);
	pressNext(open + 2);

	// The invite actions are there and off: the practice circle has no
	// invite token, so no link leads to the real login.
	const invite = await expectStep(open + 3);
	const inviteButtons = within(invite!).getAllByRole('button');
	expect(inviteButtons.map((button) => button.textContent)).toEqual([
		'qrCode.link.text',
		'groupChat.copy.link.text'
	]);
	inviteButtons.forEach((button) =>
		expect(button.hasAttribute('disabled')).toBe(true)
	);
	expect(within(invite!).getByText('groupChat.copy.link.unavailable'));
	pressNext(open + 3);

	// "Bearbeiten" opens "Chat-Einstellungen": the card first (Next), then
	// "Speichern" on its own step; the save is answered in memory and leads
	// back to the list.
	const editOpen = await expectStep(open + 4);
	await act(async () => {
		fireEvent.click(editOpen!);
	});
	await waitFor(() => expect(route()).toMatch(/\/editGroupChat$/), SLOW);
	const editIndex = open + 5;
	await expectStep(editIndex);
	act(() => {
		joyride!.onEvent({
			action: 'update',
			index: editIndex,
			lifecycle: 'tooltip',
			status: 'running',
			type: 'tooltip'
		});
	});
	const save = document.querySelector<HTMLButtonElement>(
		'[data-tour-target="groupchat-circle-create"]'
	)!;
	expect(save.textContent).toContain('groupChat.circle.saveLabel');
	// Outside the spotlit card and held until its own step, like "Erstellen".
	await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	expect(save.disabled).toBe(true);
	pressNext(editIndex);

	const saveStep = await expectStep(editIndex + 1);
	await waitFor(
		() => expect(saveStep!.hasAttribute('disabled')).toBe(false),
		SLOW
	);
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.circleUpdated, async () => {
		await act(async () => {
			fireEvent.click(saveStep!);
		});
	});

	// Saved: back in the list; the circle is opened again.
	const reopen = editIndex + 2;
	await expectStep(reopen);
	await waitFor(
		() => expect(route()).toBe('/sessions/consultant/sessionView'),
		SLOW
	);
	await waitFor(() => {
		const row = document.querySelector<HTMLElement>(rowSelector);
		expect(row?.isConnected).toBe(true);
	}, SLOW);
	await act(async () => {
		fireEvent.click(document.querySelector<HTMLElement>(rowSelector)!);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
	});
	await waitFor(
		() => expect(route()).toMatch(/sessionView\/!practice-4[^/]*\/-2/),
		SLOW
	);

	// The real call path is watched: the manager, the socket, the media.
	const media = installFakeMedia({ granted: cameraAllowed });
	// Chrome lists network voices too; only a local one may ever speak.
	const speech = installFakeSpeech({
		voices: cameraAllowed
			? CHROME_LIKE_VOICES
			: CHROME_LIKE_VOICES.filter((voice) => !voice.localService)
	});
	const expectOnlyLocalSpeech = () => {
		expect(
			speech.spoken.filter((u) => u.voice?.localService !== true)
		).toEqual([]);
	};
	const startCall = vi.spyOn(callManager, 'startCall');
	const sockets = vi.fn();
	vi.stubGlobal(
		'WebSocket',
		class {
			constructor(url: string) {
				sockets(url);
			}
		}
	);
	const confirm = vi.spyOn(window, 'confirm');
	const alert = vi.spyOn(window, 'alert');
	const callAnchor = (name: string) =>
		document.querySelector<HTMLElement>(`[data-tour-target="${name}"]`);
	const clickAndWait = (element: HTMLElement) =>
		act(async () => {
			fireEvent.click(element);
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
		});

	// The waiting room's real "Video-Call starten": it starts the circle in
	// memory and opens the practice call at once, no second click.
	const start = await expectStep(reopen + 1);
	const startButton = within(start!).getByRole('button', {
		name: 'videoCall.button.startVideoCall'
	});
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.circleStarted, async () => {
		await act(async () => {
			fireEvent.click(startButton);
		});
	});
	// The audio started inside that click.
	expect(media.contexts).toHaveLength(1);

	// The stage: the own tile and Carimat; Next.
	const stage = await expectStep(reopen + 2);
	expect(stage!.dataset.tourTarget).toBe(PRACTICE_CALL_TARGETS.stage);
	expect(route()).toMatch(/sessionView\/!practice-4/);
	await waitFor(() => expect(media.getUserMedia).toHaveBeenCalledTimes(1));
	if (cameraAllowed) {
		await waitFor(() =>
			expect(
				within(stage!).getByTestId('practice-call-own-video')
			).toBeTruthy()
		);
	} else {
		await waitFor(() =>
			expect(
				within(stage!).getByTestId('practice-call-no-media')
			).toBeTruthy()
		);
		expect(
			within(stage!).queryByTestId('practice-call-own-video')
		).toBeNull();
	}
	expect(
		within(stage!).getByTestId('practice-call-robot-tile').textContent
	).toContain('practice.callStage.robotName');
	// Carimat speaks with the local voice, or murmurs without one.
	if (cameraAllowed) {
		await waitFor(() => expect(speech.speak).toHaveBeenCalled(), SLOW);
		expect(stage!.dataset.voice).toBe('speech');
	} else {
		await waitFor(() => expect(stage!.dataset.voice).toBe('murmur'), SLOW);
		expect(speech.speak).not.toHaveBeenCalled();
	}
	expectOnlyLocalSpeech();
	if (endInCall) {
		closeTour();
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		expect(callAnchor(PRACTICE_CALL_TARGETS.stage)).toBeNull();
		expect(media.allTracksEnded()).toBe(true);
		expect(media.allAudioClosed()).toBe(true);
		if (cameraAllowed) expect(speech.cancel).toHaveBeenCalled();
		expect(startCall).not.toHaveBeenCalled();
		expect(sockets).not.toHaveBeenCalled();
		expect(progressWrites()).not.toContain('completed');
		expectNothingLeftThePracticeWorld();
		return;
	}
	pressNext(reopen + 2);

	// Mute, camera, minimise: each a click on the real control.
	const mute = await expectStep(reopen + 3);
	await clickAndWait(mute!);
	expect(mute!.getAttribute('aria-pressed')).toBe('true');
	const camera = await expectStep(reopen + 4);
	await clickAndWait(camera!);
	expect(camera!.getAttribute('aria-pressed')).toBe('true');
	if (cameraAllowed) {
		const [mic, video] = media.tracks;
		expect([mic.enabled, video.enabled]).toEqual([false, false]);
	}
	const minimise = await expectStep(reopen + 5);
	await clickAndWait(minimise!);

	// The real dock with Carimat; its way back.
	const expand = await expectStep(reopen + 6);
	expect(callAnchor(PRACTICE_CALL_TARGETS.stage)).toBeNull();
	expect(
		callAnchor(PRACTICE_CALL_TARGETS.dock)!.classList.contains(
			'minimized-call-dock'
		)
	).toBe(true);
	await clickAndWait(expand!);

	// Leave: back in the circle, every track stopped, the audio closed.
	const leave = await expectStep(reopen + 7);
	expect(callAnchor(PRACTICE_CALL_TARGETS.dock)).toBeNull();
	await clickAndWait(leave!);
	await expectStep(reopen + 8);
	expect(callAnchor(PRACTICE_CALL_TARGETS.stage)).toBeNull();
	expect(route()).toMatch(/sessionView\/!practice-4/);
	expect(media.tracks).toHaveLength(cameraAllowed ? 2 : 0);
	expect(media.allTracksEnded()).toBe(true);
	expect(media.allAudioClosed()).toBe(true);
	if (cameraAllowed) expect(speech.cancel).toHaveBeenCalled();
	expectOnlyLocalSpeech();

	// Nothing of the real call path was touched.
	expect(media.getUserMedia).toHaveBeenCalledTimes(1);
	expect(startCall).not.toHaveBeenCalled();
	expect(callManager.hasActiveCall()).toBe(false);
	expect(document.querySelector('.element-call-iframe')).toBeNull();
	expect(sockets).not.toHaveBeenCalled();
	expect(confirm).not.toHaveBeenCalled();
	expect(alert).not.toHaveBeenCalled();
	expect(
		network.filter(
			({ url }) =>
				url.includes('/_matrix') ||
				url.includes('/service/matrix/calls')
		)
	).toEqual([]);

	// The real "Chat beenden": "Weitere Funktionen", the moderator row, the
	// confirmation; the stop is answered in memory.
	const stop = await expectStep(reopen + 8);
	expect(stop!.getAttribute('aria-label')).toBe('app.menu');
	await act(async () => {
		fireEvent.click(stop!);
	});
	await act(async () => {
		fireEvent.click(await screen.findByText('chatFlyout.stopGroupChat'));
	});
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.circleStopped, async () => {
		await act(async () => {
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'groupChat.stopChat.securityOverlay.button1Label'
				})
			);
		});
	});
	// The stop step waits until the success dialog is left: still shown.
	await expectStep(reopen + 8);
	await act(async () => {
		fireEvent.click(
			await screen.findByRole('button', {
				name: 'groupChat.stopChat.successOverlay.button1Label'
			})
		);
	});
	await waitFor(
		() => expect(route()).toBe('/sessions/consultant/sessionView'),
		SLOW
	);

	// Done: completion is written for the circle tour itself, and the
	// circle never left the page.
	await finish(reopen + 9);
	expect(
		network.filter(({ url }) => url.includes('/service/users/chat'))
	).toEqual([]);
};

/** The open "Neuer Eintrag" dialog (or another calendar dialog) by test id. */
const calendarDialog = async (testId: string): Promise<HTMLElement> => {
	let dialog: HTMLElement | null = null;
	await waitFor(() => {
		dialog = document.querySelector<HTMLElement>(
			`[data-testid="${testId}"]`
		);
		expect(dialog, testId).not.toBeNull();
	}, SLOW);
	return dialog!;
};

/**
 * "Neuer Eintrag" on the real calendar: the practice advice seeker is the
 * one conversation to choose; optionally with "Weitere Personen per Link
 * einladen" on. Saved with the dialog's own button.
 */
const selectPracticeCalendarPerson = async (dialog: HTMLElement) => {
	const picker = within(dialog).getByRole('combobox');
	if (picker.getAttribute('aria-expanded') !== 'true')
		fireEvent.mouseDown(picker);
	fireEvent.click(
		await screen.findByRole('option', {
			// The row also carries its second line (topic · postcode).
			name: new RegExp(`^${SCRIPT.cast.asker.username}`)
		})
	);
};

const createPracticeAppointment = async ({
	inviteOthers = false,
	selectPerson = true
} = {}) => {
	const dialog = await calendarDialog('calendar-appointment-dialog');
	expect(
		within(dialog).getByTestId('calendar-appointment-save').textContent
	).toBe(
		inviteOthers
			? 'calendar.dialog.saveAnyway'
			: 'sessionList.timeline.appointment.dialog.createAction'
	);
	expect(
		within(dialog).getByRole('switch', {
			name: 'directInvitation.dialog.withAppointment',
			checked: true
		})
	).toBeTruthy();
	if (selectPerson) await selectPracticeCalendarPerson(dialog);
	if (inviteOthers) {
		fireEvent.click(
			within(dialog).getByRole('switch', {
				name: 'directInvitation.dialog.inviteOthers'
			})
		);
	}
	await act(async () => {
		fireEvent.click(
			within(dialog).getByTestId('calendar-appointment-save')
		);
	});
};

/**
 * Nothing of the calendar exercise reached the real calendar or links, from
 * the practice start (`from`, an index into `network`) on. The navigation's
 * own real proposal count before the start is not practice.
 */
const expectCalendarStayedInPractice = (from: number) =>
	expect(
		network
			.slice(from)
			.filter(({ url }) =>
				/\/calendar\b|\/appointments\b|\/absences\b|direct-invitations|directlinks/.test(
					url
				)
			)
	).toEqual([]);

/** Supervision (FE#2545) up to the accepted case: steps 1 to 3. */
const toTheAcceptedSupervisionCase = async () => {
	// 1: what the administration sets up beforehand; Next.
	await expectStep(0);
	expect(getPracticeSnapshot().status).toBe('active');
	pressNext(0);

	// 2: the practice enquiry, the only row of the real list; click it.
	await expectStep(1);
	expect(route()).toBe(PRACTICE_ENQUIRIES_ROUTE);
	const rowSelector = joyride!.steps[1].target;
	await waitFor(() => {
		const row = document.querySelector<HTMLElement>(rowSelector);
		expect(row?.isConnected).toBe(true);
		expect(row?.textContent).toContain(SCRIPT.cast.asker.displayName);
	}, SLOW);
	await act(async () => {
		fireEvent.click(document.querySelector<HTMLElement>(rowSelector)!);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
	});

	// 3: the real accept button; the standing supervisor comes with it.
	const accept = await expectStep(2);
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.enquiryAccepted, async () => {
		fireEvent.click(accept!);
	});
	await waitFor(
		() =>
			expect(route(), `route ${route()}`).toMatch(
				/sessionView\/!practice-1/
			),
		SLOW
	);
};

const supervisionPanelText = () =>
	textOf('[data-tour-target="supervision-panel"]');

/** Steps 4 to 8: assigned, chip, row icon, write, same access. */
const findAndWriteToTheSupervisor = async () => {
	// 4: assigned automatically, explained; Next (no Back).
	await expectStep(3);
	pressNext(3);

	// 5: the real "Supervision" chip of the conversations list; Next.
	const chip = await expectStep(4);
	expect(chip!.getAttribute('data-cy')).toBe(
		'sessions-list-chip-supervision'
	);
	pressNext(4);

	// 6: the round icon in the row opens the Supervision panel; click it.
	const icon = await expectStep(5);
	expect(icon!.getAttribute('data-testid')).toBe('supervision-indicator');
	await act(async () => {
		fireEvent.click(icon!);
	});

	// 7: write in the Supervision chat; Robin answers from the script.
	await expectStep(6);
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.supervisionMessageSent, () =>
		typeAndSend(
			() =>
				document.querySelector<HTMLElement>(
					'[data-tour-target="supervision-panel"]'
				),
			'Kurze Frage zum Vorgehen.'
		)
	);
	await waitFor(
		() =>
			expect(supervisionPanelText()).toContain(
				SCRIPT.texts.supervisorReply
			),
		SLOW
	);
	expect(textOf('.chatStage__mainPane')).not.toContain(
		SCRIPT.texts.supervisorReply
	);

	// 8: the same view through the supervised cases; Next.
	await expectStep(7);
	pressNext(7);
};

/** Step 9 up to the open dialog: "+" ("Supervisor verwalten"). */
const openManageSupervisors = async () => {
	const add = await expectStep(8);
	const addLabel = add!.getAttribute('aria-label');
	expect([
		'sessionHeader.supervisor.modal.title',
		'sessionHeader.supervisor.plusMenu.menuLabel'
	]).toContain(addLabel);
	fireEvent.click(add!);
	if (addLabel === 'sessionHeader.supervisor.plusMenu.menuLabel') {
		fireEvent.click(
			await screen.findByRole(
				'menuitem',
				{ name: /sessionHeader\.supervisor\.modal\.title/ },
				SLOW
			)
		);
	}
	return screen.findByRole(
		'button',
		{ name: 'managePeople.replace.labelFor' },
		SLOW
	);
};

/** Step 9: "Wechseln" at Robin, Kim, a reason, confirm. */
const replaceRobinWithKim = async () => {
	const replace = await openManageSupervisors();
	await afterWorldEvent(PRACTICE_TOUR_EVENTS.supervisorReplaced, async () => {
		fireEvent.click(replace);
		fireEvent.click(
			await screen.findByRole(
				'button',
				{ name: 'managePeople.replace.pickLabelFor' },
				SLOW
			)
		);
		fireEvent.change(
			await screen.findByPlaceholderText(
				'managePeople.supervision.reasonPlaceholder'
			),
			{ target: { value: 'Robin ist im Urlaub.' } }
		);
		await act(async () => {
			fireEvent.click(
				screen.getByRole('button', {
					name: 'managePeople.replace.confirm'
				})
			);
		});
	});
	// The dialog closes in practice, so the next steps can be seen.
	await waitFor(
		() =>
			expect(
				screen.queryByRole('dialog', {
					name: 'managePeople.supervision.title'
				})
			).toBeNull(),
		SLOW
	);
};

/** Step 11: ⋮ → "Termin mit Supervisor:in vereinbaren", Telefon, save. */
const bookAPhoneAppointmentWithTheSupervisor = async (at: number) => {
	const menu = await expectStep(at);
	expect(menu!.getAttribute('data-cy')).toBe('panel-call-menu-trigger');
	fireEvent.click(menu!);
	const book = await waitFor(() => {
		const item = document.querySelector<HTMLElement>(
			'[data-tour-target="supervision-book-appointment"]'
		);
		expect(item?.getAttribute('data-cy')).toBe(
			'panel-menu-book-appointment'
		);
		return item!;
	}, SLOW);
	fireEvent.click(book);
	const dialog = await screen.findByTestId(
		'supervision-appointment-dialog',
		{},
		SLOW
	);
	expect(dialog.getAttribute('data-tour-target')).toBe(
		'supervision-appointment-dialog'
	);
	// Kim is the case's supervisor now, and inside the practice reach.
	expect(
		within(dialog).queryByTestId('supervision-appointment-unreachable')
	).toBeNull();
	fireEvent.click(
		dialog.querySelector<HTMLElement>(
			'[data-cy="calendar-dialog-kind-phone"]'
		)!
	);
	await afterWorldEvent(
		PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked,
		async () => {
			const save = await waitFor(() => {
				const button = within(dialog).getByTestId<HTMLButtonElement>(
					'calendar-appointment-save'
				);
				expect(button.disabled).toBe(false);
				return button;
			}, SLOW);
			await act(async () => {
				fireEvent.click(save);
			});
		}
	);
	await waitFor(
		() =>
			expect(
				screen.queryByTestId('supervision-appointment-dialog')
			).toBeNull(),
		SLOW
	);
};

/** The whole Supervision topic tour (FE#2545) with the real controls. */
const walkTheSupervisionTour = async ({
	appointment
}: {
	appointment: boolean;
}) => {
	await expectStep(0);
	expect(joyride!.steps).toHaveLength(appointment ? 13 : 10);
	await toTheAcceptedSupervisionCase();
	await findAndWriteToTheSupervisor();
	await replaceRobinWithKim();
	// The server's swap notice, drawn by the real message chrome (#2494 *6).
	await waitFor(() => {
		const panel = document.querySelector<HTMLElement>(
			'[data-tour-target="supervision-panel"]'
		);
		expect(panel).not.toBeNull();
		within(panel!).getByText('message.supervisionChangedTitle');
	}, SLOW);

	if (appointment) {
		await expectStep(9);
		pressNext(9);
		expect(stepIndexOf('supervision-panel-menu')).toBe(10);
		await bookAPhoneAppointmentWithTheSupervisor(10);
		const exportButton = await expectStep(11);
		expect(exportButton).toBe(
			screen.getByRole('button', { name: 'groupChat.calendar.add' })
		);
		pressNext(11);
	} else {
		expect(
			joyride!.steps.some(
				({ target }) =>
					target === '[data-tour-target="supervision-panel-menu"]'
			)
		).toBe(false);
	}

	// Done: only the completion is written.
	await finish(appointment ? 12 : 9);
	expect(
		network.filter(({ method }) => method !== 'GET').map(({ url }) => url)
	).toEqual(
		expect.arrayContaining([expect.stringContaining(TUTORIAL_PROGRESS)])
	);
	expect(
		network
			.filter(({ method }) => method !== 'GET')
			.every(({ url }) => url.includes(TUTORIAL_PROGRESS))
	).toBe(true);
};

describe('practice flows on the real app shell', () => {
	it('keeps the real practice sandbox active during StrictMode replay and restores the real service after unmount', async () => {
		const app = renderApp({ strictMode: true });
		await app.request(SUPERVISION);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		expect(getPracticeNetworkGuard()?.isInstalled).toBe(true);
		expect(getMatrixClientService()).not.toBe(realMatrixService);

		app.unmount();
		await waitFor(() =>
			expect(getPracticeSnapshot().status).toBe('inactive')
		);
		expect(getMatrixClientService()).toBe(realMatrixService);
	});

	it.each([true, false])(
		'Einführung (FE#2545, team chat %s): from its Help card, the lists, the practice enquiry opened, accepted and answered, the answer, Meine Beratungen and Archiv, then only the completion was written',
		async (teamDiscussion) => {
			const app = renderApp({ teamDiscussion });
			await app.start(INTRO);
			await openThePracticeEnquiry();
			expect(joyride!.steps).toHaveLength(9);
			expect(getPracticeSnapshot().session?.tourId).toBe(INTRO);
			// The team chat lives in "Weitere Funktionen" (FE#2491): no team
			// button beside "Annehmen".
			await expectStep(3);
			expect(
				document.querySelector('[data-cy="enquiry-open-team"]')
			).toBeNull();
			await acceptAnswerAndLookAround();

			// 9: done; the completion is the one write.
			await finish(8);
			expect(
				network
					.filter(({ method }) => method === 'PUT')
					.every(({ url }) => url.includes(TUTORIAL_PROGRESS))
			).toBe(true);
			// No real list read reached the network while practising.
			expect(
				network.filter(
					({ url, practising }) =>
						practising &&
						/\/users\/sessions\/consultants|\/conversations\/consultants\/(enquiries|mymessages)\//.test(
							url
						)
				)
			).toEqual([]);
		},
		120000
	);

	it.each([
		{ name: 'without the practice area', practiceArea: false, width: 1440 },
		{ name: 'in a narrow window (899px)', practiceArea: true, width: 899 },
		{ name: 'on a phone (390px)', practiceArea: true, width: 390 }
	])(
		'Einführung $name: the watch-only Einführung runs on the real page instead, never practice',
		async ({ practiceArea, width }) => {
			const app = renderApp({ practiceArea, width });
			await app.request(INTRO);
			await expectStep(0);
			expect(joyride!.steps).toHaveLength(
				consultantWalkthroughTour.steps.length
			);
			expect(joyride!.steps.map(({ target }) => target)).not.toContain(
				'[data-tour-target="enquiry-accept-button"]'
			);
			expect(getPracticeSnapshot().status).toBe('inactive');
			expect(getPracticeNetworkGuard()).toBeFalsy();
			expect(
				document.querySelector('[data-practice-controls]')
			).toBeNull();
			// The request is kept: it is a run, not a cleared practice launch.
			expect(app.store.get(tourLaunchRequestAtom)?.tourId).toBe(INTRO);

			// Its second step shows the real Anfragen list.
			pressNext(0);
			await expectStep(1);
			expect(route()).toBe('/sessions/consultant/sessionPreview');
			expect(getPracticeSnapshot().status).toBe('inactive');

			// Widening the window does not swap in the practice mid-run.
			app.resize(1440);
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 0))
			);
			await expectStep(1);
			expect(getPracticeSnapshot().status).toBe('inactive');
			expect(progressWrites()).not.toContain('completed');
		},
		120000
	);

	it('Einführung at 1199px (below the Supervision width) still runs as practice: its controls need fromL only', async () => {
		const app = renderApp({ width: 1199 });
		await app.start(INTRO);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		expect(joyride!.steps).toHaveLength(9);
		closeTour();
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
	});

	it.each([
		{ width: 1440, device: 'desktop' },
		{ width: 390, device: 'phone' }
	])(
		'auto-start after login ($device): the watch-only Einführung, never practice mode, also where practice could run',
		async ({ width }) => {
			renderApp({ width, walkThroughEnabled: true });
			await expectStep(0);
			expect(joyride!.steps).toHaveLength(
				consultantWalkthroughTour.steps.length
			);
			expect(getPracticeSnapshot().status).toBe('inactive');
			expect(getPracticeNetworkGuard()).toBeFalsy();
			expect(
				document.querySelector('[data-practice-controls]')
			).toBeNull();
		}
	);

	it('no auto-start with the switch off; Help starts the practice Einführung by hand', async () => {
		const app = renderApp({ walkThroughEnabled: false });
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(joyride).toBeNull();
		await app.start(INTRO);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		closeTour();
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
	});

	it('Einführung: narrowing the window below fromL ends the practice run, and widening does not restart it', async () => {
		const app = renderApp({ width: 1440 });
		await app.start(INTRO);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');

		app.resize(899);
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		app.resize(1440);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(document.querySelector('[data-practice-controls]')).toBeNull();
		expect(progressWrites()).not.toContain('completed');
	}, 120000);

	it('a stale launch of the retired card "Übung: Anfrage annehmen" reaches nothing', async () => {
		const app = renderApp();
		await app.request('consultant-practice-accept');
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(joyride).toBeNull();
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
		expectNothingLeftThePracticeWorld();
	});

	it('Mail counselling: opens the incoming practice enquiry, accepts, replies and sees the answer', async () => {
		const app = renderApp();
		await app.start('consultant-mail-counselling');
		const incoming = await expectStep(0);
		expect(getPracticeSnapshot().session?.tourId).toBe(
			'consultant-mail-counselling'
		);
		expect(incoming?.textContent).toContain(SCRIPT.cast.asker.displayName);
		fireEvent.click(incoming!);

		const accept = await expectStep(1);
		await waitFor(() =>
			expect(textOf('.chatStage__mainPane')).toContain(
				SCRIPT.texts.askerFirstMessage
			)
		);
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.enquiryAccepted,
			async () => {
				fireEvent.click(accept!);
			}
		);

		await expectStep(2);
		const reply = 'Hallo Sam, danke für Ihre Nachricht.';
		const conversation = () =>
			document.querySelector<HTMLElement>('.chatStage__mainPane');
		await typeAndSend(conversation, reply);

		await expectStep(3);
		await waitFor(() => {
			expect(conversation()?.textContent).toContain(reply);
			expect(conversation()?.textContent).toContain(
				SCRIPT.texts.askerReply
			);
		});
		await finish(3);
	}, 120000);

	it('Mail counselling on a narrow screen stays an explanation without a live action target', async () => {
		const app = renderApp({ width: 390 });
		await app.start('consultant-mail-counselling');
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(joyride!.steps.map(({ target }) => target)).not.toContain(
			'[data-tour-target="session-composer"]'
		);
		expect(joyride!.steps.every(({ data }) => !data?.advanceOn)).toBe(true);
		expectNothingLeftThePracticeWorld();
	});

	it('Live chat (FE#2545): availability is switched on in practice only, then a practice live chat waits, is started with the real button, answered and ended', async () => {
		const app = renderApp();
		const storageBefore = liveChatStorage();
		// The Help list starts topic tours by request; there is no card.
		await app.request(LIVE_CHAT);

		// 1: what is different about live chat; Next.
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		pressNext(0);

		// 2: "Bin verfügbar" on the real settings page; switch it on.
		await switchPracticeAvailabilityOn(settingsSwitch);

		// 3: switching on landed on the shared queue, the live-chat filter
		// already on (as in real life); Next.
		const queue = stepIndexOf('livechat-queue');
		await expectStep(queue);
		expect(route()).toBe(`${PRACTICE_ENQUIRIES_ROUTE}?chip=liveChat`);
		pressNext(queue);

		// 4: the waiting live chat, the only row of the queue; click it.
		const open = stepIndexOf('enquiry-list-item');
		await expectStep(open);
		// The queue filter stays on: only live chats are listed.
		expect(route()).toBe(`${PRACTICE_ENQUIRIES_ROUTE}?chip=liveChat`);
		const rowSelector = joyride!.steps[open].target;
		await waitFor(() => {
			const row = document.querySelector<HTMLElement>(rowSelector);
			expect(row?.isConnected).toBe(true);
			expect(row?.textContent).toContain(SCRIPT.cast.asker.displayName);
		}, SLOW);
		await act(async () => {
			fireEvent.click(document.querySelector<HTMLElement>(rowSelector)!);
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
		});

		// The real "Chat starten"; it takes the live-chat accept path.
		const accept = await expectStep(open + 1);
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.enquiryAccepted,
			async () => {
				fireEvent.click(accept!);
			}
		);
		expect(
			network.some(({ url }) =>
				url.includes('/conversations/askers/anonymous/')
			)
		).toBe(false);
		await waitFor(
			() => expect(route()).toMatch(/sessionView\/!practice-1/),
			SLOW
		);

		// The composer; the scripted asker answers the first reply.
		await expectStep(open + 2);
		await waitFor(
			() =>
				expect(textOf('.chatStage__mainPane')).toContain(
					SCRIPT.texts.askerFirstMessage
				),
			SLOW
		);
		await afterWorldEvent(PRACTICE_TOUR_EVENTS.messageSent, () =>
			typeAndSend(
				() => document.querySelector('.chatStage__mainPane'),
				'Hallo, schön, dass Sie schreiben. Was beschäftigt Sie?'
			)
		);
		await waitFor(
			() =>
				expect(textOf('.chatStage__mainPane')).toContain(
					SCRIPT.texts.askerReply
				),
			SLOW
		);

		// The real "Chat beenden": "Weitere Funktionen", the flyout row,
		// the confirmation; the end is answered in memory.
		const end = await expectStep(open + 3);
		expect(end!.getAttribute('aria-label')).toBe('app.menu');
		await act(async () => {
			fireEvent.click(end!);
		});
		const endRow = await waitFor(() => {
			const row = document.querySelector<HTMLElement>(
				'[data-cy="session-menu-end-anonymous-chat"]'
			);
			expect(row).toBeTruthy();
			return row!;
		}, SLOW);
		await act(async () => {
			fireEvent.click(endRow);
		});
		await afterWorldEvent(PRACTICE_TOUR_EVENTS.liveChatEnded, async () => {
			await act(async () => {
				fireEvent.click(
					await screen.findByRole('button', {
						name: 'sessionHeader.anonymous.endChat.consultant.confirm.buttonConfirm'
					})
				);
			});
		});
		// The end step waits until the "Chat beendet" dialog is left.
		await expectStep(open + 3);
		await act(async () => {
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'sessionHeader.anonymous.endChat.consultant.success.buttonClose'
				})
			);
		});
		await waitFor(() => expect(route()).not.toMatch(/!practice-1/), SLOW);
		expect(network.some(({ url }) => url.includes('/finish'))).toBe(false);

		const preference = stepIndexOf('livechat-sidebar-preference');
		await expectStep(preference);
		expect(route()).toBe(SETTINGS_ROUTE);
		expect(sidebarPreference().checked).toBe(false);
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.liveChatSidebarEnabled,
			async () => {
				fireEvent.click(sidebarPreference());
			}
		);
		const rail = stepIndexOf('livechat-availability-toggle');
		await expectStep(rail);
		expect(railToggle().getAttribute('aria-checked')).toBe('true');
		expect(sidebarPreference().checked).toBe(true);
		expect(settingsSwitch().disabled).toBe(true);
		pressNext(rail);

		await finish(rail + 1);
		expect(railToggle()).toBeNull();
		expectRealAvailabilityUntouched(storageBefore);

		// A second run starts with both practice settings off again.
		await app.request(LIVE_CHAT);
		await expectStep(0);
		pressNext(0);
		await expectStep(stepIndexOf('livechat-availability-control'));
		expect(settingsSwitch().checked).toBe(false);
		expect(sidebarPreference().checked).toBe(false);
		expect(railToggle()).toBeNull();
		await switchPracticeAvailabilityOn(settingsSwitch);
		await expectStep(stepIndexOf('livechat-queue'));
		expect(railToggle()).toBeNull();
	}, 120000);

	it('Live chat starts at the profile switch even with the rail saved, and restores the saved placement after exit', async () => {
		const app = renderApp({ liveChatViaSidebar: true });
		const storageBefore = liveChatStorage();
		await app.request(LIVE_CHAT);
		await expectStep(0);
		pressNext(0);

		await switchPracticeAvailabilityOn(settingsSwitch);
		expect(railToggle()).toBeNull();
		await expectStep(stepIndexOf('livechat-queue'));

		closeTour();
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		// The real state, off, shows again.
		await waitFor(() =>
			expect(railToggle().getAttribute('aria-checked')).toBe('false')
		);
		expectNothingLeftThePracticeWorld();
		expectRealAvailabilityUntouched(storageBefore);
	}, 120000);

	it('Live chat: narrowing the window ends the practice run instead of swapping in the explanation tour, and widening does not restart it', async () => {
		const app = renderApp({ width: 1440 });
		await app.request(LIVE_CHAT);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');

		app.resize(899);
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

		app.resize(1440);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(progressWrites()).not.toContain('completed');
	}, 120000);

	it('Live chat launched on a small screen keeps its explanation tour, also after widening', async () => {
		const app = renderApp({ width: 899 });
		const storageBefore = liveChatStorage();
		await app.request(LIVE_CHAT);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('inactive');

		pressNext(0);
		await expectStep(stepIndexOf('livechat-availability-settings'));
		expect(route()).toBe(SETTINGS_ROUTE);
		expect(settingsSwitch().disabled).toBe(true);
		expect(sidebarPreference().disabled).toBe(true);

		app.resize(1440);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();

		const sidebar = stepIndexOf('livechat-sidebar-preference');
		const waitForLaterStep = (index: number) =>
			waitFor(
				() => expect(joyride!.stepIndex).toBeGreaterThan(index),
				SLOW
			);
		while (joyride!.stepIndex < sidebar) {
			const index = joyride!.stepIndex;
			pressNext(index);
			await waitForLaterStep(index);
		}
		await expectStep(sidebar);
		expect(route()).toBe(SETTINGS_ROUTE);
		expect(sidebarPreference().disabled).toBe(true);
		fireEvent.click(sidebarPreference());
		expect(
			network.filter(
				({ method, url }) =>
					method === 'PATCH' && url.endsWith('/users/data')
			)
		).toEqual([]);
		expectRealAvailabilityUntouched(storageBefore);
	});

	it('Live chat without the practice area: the explanation tour runs on the real page', async () => {
		const app = renderApp({ practiceArea: false });
		await app.request(LIVE_CHAT);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
	});

	it('the Live Chat explanation leaves the saved rail control disabled while it is showing', async () => {
		const app = renderApp({
			practiceArea: false,
			liveChatViaSidebar: true
		});
		const storageBefore = liveChatStorage();
		await app.request(LIVE_CHAT);
		await expectStep(0);
		pressNext(0);
		await expectStep(stepIndexOf('livechat-availability-settings'));

		const control = railToggle() as HTMLButtonElement;
		expect(control.disabled).toBe(true);
		fireEvent.click(control);
		expect(control.getAttribute('aria-checked')).toBe('false');
		expectRealAvailabilityUntouched(storageBefore);

		closeTour();
		await waitFor(() => expect(control.disabled).toBe(false), SLOW);
	});

	it.each([
		{ twoAgencies: false, agency: undefined, cameraAllowed: true },
		// Dev: a counsellor of several Beratungsstellen gets none preselected,
		// and "Erstellen" waits for her choice in the settings card.
		{ twoAgencies: true, agency: SECOND_AGENCY.name, cameraAllowed: false }
	])(
		'Gesprächskreis (FE#2545, two agencies: $twoAgencies, camera allowed: $cameraAllowed): the real create flow makes a practice circle, which is opened, prepared in the Chat-Info, edited, started into the practice call, and ended',
		async ({ twoAgencies, agency, cameraAllowed }) => {
			const app = renderApp({ groupCircle: true, twoAgencies });
			// The Help list starts topic tours by request; there is no card.
			await app.request(GROUP_CIRCLE);

			// 1: an exercise, nothing is real; Next.
			await expectStep(0);
			expect(getPracticeSnapshot().status).toBe('active');
			pressNext(0);

			// 2: the real "Erstellen" of the counsellor's own list; click it.
			const create = stepIndexOf('groupchat-create-button');
			const createButton = await expectStep(create);
			expect(route()).toBe('/sessions/consultant/sessionView');
			await act(async () => {
				fireEvent.click(createButton!);
				await new Promise<void>((resolve) => setTimeout(resolve, 0));
			});

			// 3: the circle card among the formats; Next.
			const format = await expectStep(create + 1);
			expect(format!.dataset.tourTarget).toBe('groupchat-format-circle');
			pressNext(create + 1);

			// 4: the topic: open the list, pick the practice topic, continue.
			const picker = await expectStep(create + 2);
			fireEvent.click(
				within(picker!).getByRole('button', {
					name: 'groupChat.circle.topicLabel'
				})
			);
			fireEvent.click(
				await screen.findByRole('option', { name: SCRIPT.names.topic })
			);
			await act(async () => {
				fireEvent.click(
					within(picker!).getByRole('button', {
						name: SCRIPT.names.topic
					})
				);
			});

			if (twoAgencies) {
				await expectStep(create + 3);
				expect(
					document
						.querySelector(
							'[data-tour-target="groupchat-circle-create"]'
						)!
						.hasAttribute('disabled')
				).toBe(true);
			}
			await createOpenStartAndCall(create + 3, { agency, cameraAllowed });
		},
		120000
	);

	it('Gesprächskreis with only the circle format: the picker steps are skipped and the flow still ends at done', async () => {
		const app = renderApp({ groupCircle: true, circleOnly: true });
		await app.request(GROUP_CIRCLE);
		await expectStep(0);
		pressNext(0);

		const create = stepIndexOf('groupchat-create-button');
		const createButton = await expectStep(create);
		await act(async () => {
			fireEvent.click(createButton!);
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
		});

		// No format picker, no topic card: the settings open directly, and
		// the tour goes on at their card. The practice world's only topic is
		// already chosen there (Dev, 2026-12-03: one topic is preselected).
		const card = await expectStep(create + 3);
		expect(
			document.querySelector(
				'[data-tour-target="groupchat-format-circle"]'
			)
		).toBeNull();
		expect(
			within(card!).getByRole('button', { name: SCRIPT.names.topic })
		).toBeTruthy();

		await createOpenStartAndCall(create + 3);
	}, 120000);

	it('Gesprächskreis: the tour X during the practice call stops every track and closes the audio', async () => {
		const app = renderApp({ groupCircle: true, circleOnly: true });
		await app.request(GROUP_CIRCLE);
		await expectStep(0);
		pressNext(0);
		const create = stepIndexOf('groupchat-create-button');
		const createButton = await expectStep(create);
		await act(async () => {
			fireEvent.click(createButton!);
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
		});
		await createOpenStartAndCall(create + 3, { endInCall: true });
	}, 120000);

	it('Gesprächskreis without the practice area: the explanation tour runs on the real page', async () => {
		const app = renderApp({ practiceArea: false, groupCircle: true });
		await app.request(GROUP_CIRCLE);
		await expectStep(0);
		expect(joyride!.steps).toHaveLength(6);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
	});

	it('does not start a stale circle request when the fetched agency disables circles', async () => {
		realAgencySettings = { featureSelfHelpGroupsEnabled: false };
		const app = renderApp({ groupCircle: true });
		await app.request(GROUP_CIRCLE);
		await waitFor(() =>
			expect(app.store.get(tourLaunchRequestAtom)).toBeNull()
		);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(joyride).toBeNull();
	});

	it('Kalender (FE#2545): the panel, a practice appointment and its call, a Terminlink, a cancel, a Sperrzeit, a lunch break, an absence, the week view and automatic confirmation, all through the real calendar', async () => {
		writeNewEntryWithDate(counsellor.userId, false);
		const at = (id: string) =>
			practiceCalendarTour.steps.findIndex((s) => s.id === id);
		const app = renderApp();
		// Joyride is mocked; supply the accessible control that its real
		// tooltip shares with a practice dialog.
		render(<div data-practice-controls="" />);
		const shown = async (id: string) => {
			const index = at(id);
			const anchor = await expectStep(index);
			act(() =>
				joyride!.onEvent({ index, status: 'running', type: 'tooltip' })
			);
			return anchor;
		};
		// The Help list starts topic tours by request; there is no card.
		await app.request(CALENDAR);

		// 1: an exercise, nothing is real; Next.
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		const practiceStart = network.length;
		pressNext(0);

		// "Meine Termine" in the navigation comes before any edit.
		const nav = await expectStep(at('nav'));
		expect(route()).toBe(HELP_ROUTE);
		fireEvent.click(nav!);
		await expectStep(at('overview'));
		expect(route()).toBe(CALENDAR_ROUTE);
		expect(joyride!.steps[at('overview')].target).toBe(
			'[data-tour-target="calendar-view-switch"]'
		);

		// If New was already opened, Next should address the existing form.
		fireEvent.click(
			document.querySelector<HTMLElement>(
				'[data-tour-target="calendar-create"]'
			)!
		);
		pressNext(at('overview'));
		await shown('appointment-conversation');
		act(() => {
			joyride!.onEvent({
				action: 'prev',
				index: at('appointment-conversation'),
				status: 'running',
				type: 'step:after'
			});
		});
		const create = await expectStep(at('appointment-open'));
		expect(screen.queryByTestId('calendar-appointment-dialog')).toBeNull();
		fireEvent.click(create!);
		await shown('appointment-conversation');
		const form = await calendarDialog('calendar-appointment-dialog');
		await selectPracticeCalendarPerson(form);
		expect(
			within(form).getByTestId<HTMLButtonElement>(
				'calendar-appointment-save'
			).disabled
		).toBe(true);
		pressNext(at('appointment-conversation'));
		await shown('appointment-time');
		pressNext(at('appointment-time'));
		const kinds = await shown('appointment-kind');
		fireEvent.click(
			within(kinds!).getByRole('button', { name: 'calendar.kinds.video' })
		);
		pressNext(at('appointment-kind'));
		await shown('appointment');
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarAppointmentCreated,
			() => createPracticeAppointment({ selectPerson: false })
		);
		await waitFor(() =>
			expect(
				screen.queryByTestId('calendar-appointment-dialog')
			).toBeNull()
		);

		// 4: its call, shown from the advice seeker's side; Next.
		await expectStep(at('call'));
		pressNext(at('call'));

		// 5: again, now with "Weitere Personen per Link einladen": the
		// Terminlink is made in memory and its share dialog opens.
		const invitation = await expectStep(at('invitation-open'));
		fireEvent.click(invitation!);
		await shown('invitation');
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarInvitationCreated,
			() => createPracticeAppointment({ inviteOthers: true })
		);
		const share = await calendarDialog('direct-link-share-dialog');
		// The practice link points at a reserved host: it leads nowhere.
		expect(
			within(share).getByDisplayValue(/^https:\/\/practice\.invalid\//)
		).toBeTruthy();
		fireEvent.click(
			within(share).getByRole('button', { name: 'app.close' })
		);

		// 4: "Als Nächstes" lists both; one is cancelled from its menu.
		const cancel = at('cancel');
		const upcoming = await expectStep(cancel);
		const row = await waitFor(() => {
			const found = upcoming!.querySelector<HTMLElement>(
				'[data-cy^="calendar-upcoming-practice-appointment-"]'
			);
			expect(found).not.toBeNull();
			return found!;
		}, SLOW);
		expect(row.textContent).toContain(SCRIPT.cast.asker.username);
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarAppointmentCancelled,
			async () => {
				fireEvent.click(row);
				fireEvent.click(
					await waitFor(() => {
						const item = document.querySelector<HTMLElement>(
							'[data-cy="calendar-entry-cancel"]'
						);
						expect(item).not.toBeNull();
						return item!;
					})
				);
				await act(async () => {
					fireEvent.click(
						await screen.findByTestId('calendar-cancel-confirm')
					);
				});
			}
		);

		// 5: "Neuer Eintrag" again, tab "Sperrzeit".
		const blocker = await expectStep(at('blocker'));
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarBlockerCreated,
			async () => {
				await act(async () => {
					fireEvent.click(blocker!);
				});
				fireEvent.click(
					await screen.findByRole('tab', {
						name: 'calendar.dialog.tabs.blocker'
					})
				);
				const dialog = await calendarDialog('calendar-blocker-dialog');
				await act(async () => {
					fireEvent.click(
						within(dialog).getByTestId('calendar-blocker-save')
					);
				});
			}
		);

		// ⋮ → "Arbeitszeit festlegen": Monday gets a pause, saved.
		const hours = await expectStep(at('pause'));
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarPauseSaved,
			async () => {
				fireEvent.click(hours!);
				fireEvent.click(
					await screen.findByText('calendar.workingHours.title')
				);
				const dialog = await calendarDialog(
					'calendar-working-hours-dialog'
				);
				fireEvent.click(
					dialog.querySelector<HTMLElement>(
						'[data-cy="calendar-hours-pause-1"] input'
					)!
				);
				await act(async () => {
					fireEvent.click(
						within(dialog).getByTestId(
							'calendar-working-hours-save'
						)
					);
				});
			}
		);

		// "Neuer Eintrag", tab "Abwesenheit": kept in memory only.
		const absence = await expectStep(at('absence'));
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarAbsenceSaved,
			async () => {
				await act(async () => {
					fireEvent.click(absence!);
				});
				fireEvent.click(
					await screen.findByRole('tab', {
						name: 'calendar.dialog.tabs.absence'
					})
				);
				const dialog = await calendarDialog('calendar-absence-dialog');
				await act(async () => {
					fireEvent.click(
						within(dialog).getByTestId('calendar-absence-save')
					);
				});
			}
		);

		// The week view: everything at a glance; Next.
		await expectStep(at('week'));
		pressNext(at('week'));

		// ⋮ → Sprechstunden: "Buchungen automatisch bestätigen" on, saved.
		const settings = await expectStep(at('auto-accept'));
		await afterWorldEvent(
			PRACTICE_TOUR_EVENTS.calendarAutoAcceptOn,
			async () => {
				fireEvent.click(settings!);
				fireEvent.click(
					await screen.findByText('calendar.consultationHours.title')
				);
				const dialog = await calendarDialog(
					'calendar-consultation-hours-dialog'
				);
				const autoAccept = within(dialog).getByTestId(
					'consultation-hours-auto-accept'
				);
				fireEvent.click(
					autoAccept.querySelector('input') ?? autoAccept
				);
				await act(async () => {
					fireEvent.click(
						within(dialog).getByTestId('consultation-hours-save')
					);
				});
			}
		);

		// Done: completion is written for the calendar tour itself, and
		// nothing of the exercise reached the real calendar.
		await finish(at('done'));
		expectCalendarStayedInPractice(practiceStart);
		expect(readNewEntryWithDate(counsellor.userId)).toBe(false);
		await waitFor(() => expect(route()).toBe(HELP_ROUTE));

		// Replaying a completed exercise at a narrower width must not open
		// another tour on a real calendar or leave a stale launch to replay.
		app.resize(900);
		await app.request(CALENDAR, 'restart');
		await waitFor(() =>
			expect(app.store.get(tourLaunchRequestAtom)).toBeNull()
		);
		expect(route()).toBe(HELP_ROUTE);
		expect(joyride).toBeNull();
		app.resize(1440);
		await app.request(CALENDAR, 'restart');
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		expect(joyride!.steps).toHaveLength(practiceCalendarTour.steps.length);
		expectCalendarStayedInPractice(practiceStart);
	}, 120000);

	it('Kalender where the Beratungsstelle allows no video invitation: the Terminlink step is left out, as the calendar offers none', async () => {
		// The Träger allows it (unset); the agency's own setting does not.
		realAgencySettings = { featureDirectInviteVideoEnabled: false };
		const app = renderApp();
		await app.request(CALENDAR);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');

		const call = practiceCalendarTour.steps.findIndex(
			(s) => s.id === 'call'
		);
		expect(joyride!.steps[call].target).toBe(
			'[data-tour-target="calendar-upcoming"]'
		);
		expect(
			joyride!.steps[call + 1].target,
			'no invitation step after the call'
		).toBe('[data-tour-target="calendar-upcoming"]');
		expect(joyride!.steps).toHaveLength(
			practiceCalendarTour.steps.length - 2
		);
	});

	it.each([900, COMPACT_MAX_WIDTH])(
		'Kalender at %i px shows a width hint and never opens the live calendar',
		async (width) => {
			const app = renderApp({ width });
			const card = (
				await screen.findByRole('heading', {
					name: 'tour.calendar.title'
				})
			).closest('li')!;
			expect(
				within(card).getByText('practice.cards.windowHint')
			).toBeTruthy();
			await app.request(CALENDAR);
			await waitFor(() =>
				expect(app.store.get(tourLaunchRequestAtom)).toBeNull()
			);
			expect(route()).toBe(HELP_ROUTE);
			expect(getPracticeSnapshot().status).toBe('inactive');
			expect(getPracticeNetworkGuard()).toBeFalsy();
			expect(joyride).toBeNull();
		}
	);

	it('Kalender without practice clears a stale request and leaves the ordinary nav usable', async () => {
		const app = renderApp({ practiceArea: false });
		await app.request(CALENDAR);
		await waitFor(() =>
			expect(app.store.get(tourLaunchRequestAtom)).toBeNull()
		);
		expect(route()).toBe(HELP_ROUTE);
		expect(joyride).toBeNull();
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
		fireEvent.click(
			document.querySelector<HTMLElement>(
				'[data-tour-target="nav-calendar"]'
			)!
		);
		await waitFor(() => expect(route()).toBe(CALENDAR_ROUTE));
		expect(getPracticeSnapshot().status).toBe('inactive');
	});

	it('Zeitstrahl (FE#2545): the newest entry opens and is read, the rest is marked read, another entry opens its conversation, and the practice draft is found, continued and sent', async () => {
		const app = renderApp();
		await app.request(TIMELINE);

		// 1: an exercise, nothing is real; Next.
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
		const practiceStart = network.length;
		pressNext(0);

		// 2: the Zeitstrahl with the practice entries and the draft. The
		// newest entry, the advice seeker's reply, is open and read; Next.
		await expectStep(1);
		expect(route()).toBe(TIMELINE_ROUTE);
		const cards = () =>
			[
				...document.querySelectorAll<HTMLElement>(
					'.notificationsCenter__card'
				)
			].map((card) => ({
				target: card.getAttribute('data-tour-target'),
				unread: !!card.querySelector('.notificationsCenter__cardUnread')
			}));
		await waitFor(
			() =>
				expect(
					cards(),
					document.querySelector('.notificationsCenter__list')
						?.textContent ?? ''
				).toEqual([
					{ target: 'timeline-draft-entry', unread: false },
					{ target: null, unread: false },
					{ target: 'timeline-entry', unread: false },
					{ target: null, unread: true }
				]),
			SLOW
		);
		await waitFor(
			() =>
				expect(textOf('.notificationsCenter__detail')).toContain(
					SCRIPT.texts.askerReply
				),
			SLOW
		);
		pressNext(1);

		// 3: "Alle als gelesen markieren" reads the team-chat entry too.
		const markAll = await expectStep(2);
		await act(async () => {
			fireEvent.click(markAll!);
		});
		await waitFor(() =>
			expect(cards().every(({ unread }) => !unread)).toBe(true)
		);

		// 4: the accept entry: its conversation shows beside the list,
		// under a bar with "Chat öffnen".
		const entry = await expectStep(3);
		await act(async () => {
			fireEvent.click(entry!);
		});
		await waitFor(() => {
			expect(entry!.className).toContain(
				'notificationsCenter__card--active'
			);
			expect(textOf('.notificationsCenter__detail')).toContain(
				SCRIPT.texts.acceptedCaseCounsellorMessage
			);
		}, SLOW);

		// 5: the "Entwürfe" chip: only the draft is left.
		const chip = await expectStep(4);
		await act(async () => {
			fireEvent.click(chip!);
		});
		await waitFor(() =>
			expect(cards()).toEqual([
				{ target: 'timeline-draft-entry', unread: false }
			])
		);

		// 6: the draft entry; its detail names "Chat öffnen".
		const draft = await expectStep(5);
		await act(async () => {
			fireEvent.click(draft!);
		});

		// 7: "Chat öffnen" opens the practice conversation with the draft.
		const open = await expectStep(6);
		expect(open!.textContent).toContain('notifications.center.open');
		await act(async () => {
			fireEvent.click(open!);
		});
		await waitFor(
			() =>
				expect(route()).toMatch(
					/sessionView\/(!|%21)practice-1[^?]*\?draftScopeKey=/
				),
			SLOW
		);

		// 8: the composer holds the draft; it is continued and sent.
		await expectStep(7);
		const composer = () => document.querySelector('.chatStage__mainPane');
		await waitFor(
			() =>
				expect(liveEditor(composer)?.getText()).toContain(
					SCRIPT.texts.counsellorDraft
				),
			SLOW
		);
		const addition = 'Melden Sie sich gern wieder.';
		await afterWorldEvent(PRACTICE_TOUR_EVENTS.messageSent, () =>
			typeAndSend(composer, addition)
		);
		await waitFor(
			() => expect(textOf('.chatStage__mainPane')).toContain(addition),
			SLOW
		);

		// 9: done. Completion is the one write, and nothing of the exercise
		// (entries, read states, the draft) reached the real feed or drafts.
		await finish(8);
		expect(
			network
				.slice(practiceStart)
				.filter(({ url }) =>
					/\/service\/users\/drafts|notifications/.test(url)
				)
		).toEqual([]);
	}, 120000);

	it('Zeitstrahl without the practice area: the explanation tour runs on the real page', async () => {
		const app = renderApp({ practiceArea: false });
		await app.request(TIMELINE);
		await expectStep(0);
		expect(joyride!.steps.map(({ target }) => target)).toContain(
			'[data-tour-target="timeline-page"]'
		);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
	});

	it('Supervision (FE#2545): accept brings Robin, chip and row icon, a reply in the side room, Robin swapped for Kim, a phone appointment, all in memory', async () => {
		const app = renderApp();
		// A topic tour in Help → Rundgänge: started by request, no card.
		await app.request(SUPERVISION);
		await walkTheSupervisionTour({ appointment: true });
	}, 120000);

	it('Supervision without calls still runs through the chat and skips the media steps', async () => {
		const app = renderApp({ tenantFlags: { featureCallsEnabled: false } });
		await app.request(SUPERVISION);
		await walkTheSupervisionTour({ appointment: false });
	}, 120000);

	it('Supervision below its practice width (1199px): no tour runs and the request is cleared, also after widening', async () => {
		const app = renderApp({ width: 1199 });
		await app.request(SUPERVISION);
		await waitFor(
			() => expect(app.store.get(tourLaunchRequestAtom)).toBeNull(),
			SLOW
		);
		expect(joyride).toBeNull();
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();

		app.resize(1200);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(joyride).toBeNull();
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(progressWrites()).toEqual([]);
	});

	it('Supervision without one-on-one supervision: no tour runs, never an empty practice', async () => {
		const app = renderApp({
			tenantFlags: { featureSupervisionOneOnOneChatsEnabled: false }
		});
		await app.request(SUPERVISION);
		await waitFor(
			() => expect(app.store.get(tourLaunchRequestAtom)).toBeNull(),
			SLOW
		);
		expect(joyride).toBeNull();
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeFalsy();
		expect(progressWrites()).toEqual([]);
	});

	it('Supervision launches as practice at its real breakpoint (1200px)', async () => {
		const app = renderApp({ width: 1200 });
		await app.request(SUPERVISION);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');
	}, 120000);

	it('Supervision: narrowing below 1200px ends the practice run, and widening does not restart it', async () => {
		const app = renderApp({ width: 1200 });
		await app.request(SUPERVISION);
		await expectStep(0);
		expect(getPracticeSnapshot().status).toBe('active');

		app.resize(1199);
		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		app.resize(1200);
		await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(progressWrites()).not.toContain('completed');
	}, 120000);

	it('keeps an unsent real composer draft and its shared index off the network during immediate auth teardown', async () => {
		const service = new MatrixClientService();
		setMatrixClientServiceRef(service);
		const app = renderApp();
		try {
			await app.request(SUPERVISION);
			await toTheAcceptedSupervisionCase();
			await expectStep(3);
			const scope = () =>
				document.querySelector<HTMLElement>('.chatStage__mainPane');
			await waitFor(() => expect(liveEditor(scope)).toBeTruthy(), SLOW);
			const unsent = 'This fictional draft must stay in practice.';
			act(() =>
				liveEditor(scope).chain().focus().insertContent(unsent).run()
			);
			expect(liveEditor(scope).getText()).toContain(unsent);

			act(() => teardownLocalSession());
			app.unmount();
			// Include the asynchronous shared-index continuation of composer cleanup.
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 50))
			);
			expect(
				network.filter(
					({ method, url }) =>
						url.includes('/drafts') &&
						(method !== 'GET' ||
							new URL(url).searchParams.has('scopeKey'))
				)
			).toEqual([]);
			expect(progressWrites()).not.toContain('completed');
			expect(getPracticeSnapshot().status).toBe('inactive');
			expect(getMatrixClientService()).toBeNull();
		} finally {
			app.unmount();
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 0))
			);
			setMatrixClientServiceRef(realMatrixService as any);
		}
	}, 120000);

	it('the tour X ends practice while "Supervisor verwalten" is open', async () => {
		const app = renderApp();
		await app.request(SUPERVISION);
		await toTheAcceptedSupervisionCase();
		await findAndWriteToTheSupervisor();
		await openManageSupervisors();
		const dialog = screen.getByRole('dialog', {
			name: 'managePeople.supervision.title'
		});

		closeTour();

		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		expect(document.body.contains(dialog)).toBe(false);
		expect(route()).toBe(HELP_ROUTE);
		expect(progressWrites()).not.toContain('completed');
		expectNothingLeftThePracticeWorld();
	}, 120000);

	it('tour X mid-flow: the real page comes back where practice started, and the run is not marked done', async () => {
		const app = renderApp();
		await app.start(INTRO);
		await openThePracticeEnquiry();
		await expectStep(3);

		closeTour();

		await waitFor(
			() => expect(getPracticeSnapshot().status).toBe('inactive'),
			SLOW
		);
		expect(route()).toBe(HELP_ROUTE);
		expect(screen.getByTestId('help-page')).toBeTruthy();
		expect(joyride).toBeNull();
		expect(progressWrites()).not.toContain('completed');
		// Closing a tour with its X marks it skipped, as for every tour.
		expect(progressWrites().at(-1)).toBe('skipped');
		expect(window.fetch).toBe(networkFetch);
		expectNothingLeftThePracticeWorld();
	}, 120000);
	it('release flag off: no practice registry lookup, no sandbox; the Einführung started from Help runs watch-only', async () => {
		const lookup = vi.spyOn(practiceHostedTours, 'find');
		const app = renderApp({ practiceArea: false });
		await app.start(INTRO);
		await expectStep(0);

		expect(lookup).not.toHaveBeenCalled();
		expect(joyride!.steps).toHaveLength(
			consultantWalkthroughTour.steps.length
		);
		expect(getPracticeSnapshot().status).toBe('inactive');
		expect(getPracticeNetworkGuard()).toBeNull();
		expect(window.fetch).toBe(networkFetch);
		expect(getMatrixClientService()).toBe(realMatrixService);
		expect(route()).toBe(HELP_ROUTE);
		expectNothingLeftThePracticeWorld();
	});
});
