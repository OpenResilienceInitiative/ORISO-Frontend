// @vitest-environment oriso-jsdom
/**
 * The REAL wired containers (SessionsZone → SessionsList,
 * SessionView → SessionStream → SessionItemComponent → AcceptAssign, the
 * team side panel and the supervisor flow) run on the practice world. Only
 * browser gaps (canvas, lottie, layout APIs) are substituted; no component
 * and no API module is mocked. A tripwire stands in for the real Matrix
 * service that keeps living in the page.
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
import {
	MemoryRouter,
	Route,
	Routes,
	useLocation,
	useNavigate,
	type NavigateFunction
} from 'react-router-dom';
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
// Preload the lazy composer and session view during collection.
import '../components/messageSubmitInterface/messageSubmitInterfaceComponent';
import '../components/session/SessionView';
import { SessionsZone } from '../components/app/SessionsZone';
import { RouterConfigConsultant } from '../components/app/RouterConfig';
import {
	AppConfigContext,
	ConsultantListContext,
	ConsultingTypesContext,
	ModalProvider,
	NotificationsContext,
	ServerSettingsContext,
	TopicsContext,
	UserDataContext
} from '../globalState';
import { LocaleContext } from '../globalState/context/LocaleContext';
import { LanguagesContext } from '../globalState/provider/LanguagesProvider';
import { MatrixClientContext } from '../globalState/context/MatrixClientContext';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../services/matrixClientRegistry';
import { setTenantSettings } from '../utils/tenantSettingsHelper';
import { config } from '../resources/scripts/config';
import { PracticeSandbox, usePracticeSandbox } from './PracticeSandbox';
import { practiceCounsellorFixture } from './fixtures/practiceCounsellorFixture';
import { PRACTICE_CAST } from './fixtures/practiceCast';
import {
	createTestScript,
	practiceScriptBlock
} from './script/scriptTestSupport';
import { subscribeToTourEvent } from '../components/productTour/tourEvents';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import {
	isPracticeRoomId,
	PRACTICE_ENQUIRY_SESSION_ID,
	PRACTICE_MAIN_ROOM_ID,
	PRACTICE_SUPERVISION_ROOM_ID,
	PRACTICE_TEAM_ROOM_ID
} from './practiceIds';
import { PRACTICE_COUNSELLOR_MATRIX_USER_ID } from './fixtures/practiceCast';
import { SYSTEM_NOTIFICATION_PREFIX } from '../components/message/messageConstants';
import type { PracticeWorld } from './practiceWorld';
import { matrixRoomHistoryKeyTransfer } from '../services/matrixRoomHistoryKeyTransfer';
import {
	enterPracticeMode,
	exitPracticeMode,
	getPracticeNetworkGuard
} from './practiceMode';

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
// Browser-only animation renderers have no canvas in jsdom.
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

interface NetworkCall {
	method: string;
	url: string;
}

const network: NetworkCall[] = [];
const networkFetch = vi.fn(
	async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = input instanceof Request ? input : null;
		network.push({
			method: (init?.method || request?.method || 'GET').toUpperCase(),
			url: request ? request.url : String(input)
		});
		throw new Error('network is not reachable in the practice proof');
	}
);

/** Fails loudly when anything reaches the real Matrix service. */
const realMatrixTouches: string[] = [];
const realMatrixTouchStacks: string[] = [];
const realMatrixService = new Proxy(
	{},
	{
		get: (_target, key) => {
			if (typeof key === 'string' && key !== 'then') {
				realMatrixTouches.push(key);
				realMatrixTouchStacks.push(
					new Error(String(key)).stack ?? String(key)
				);
			}
			return (...args: unknown[]) => {
				realMatrixTouchStacks.push(
					`call ${String(key)} ${JSON.stringify(args)}`
				);
				return null;
			};
		}
	}
);

/** The app-level notification centre the practice view sits inside. */
const appNotifications = {
	notifications: [],
	addNotification: vi.fn(),
	addEventNotification: vi.fn()
};

/** How often each practice tour event fired while the journey ran. */
const tourEvents: Record<string, number> = {};
const stopWatchingEvents: Array<() => void> = [];
const expectTourEvents = (expected: Partial<Record<string, number>>) =>
	expect(tourEvents).toEqual({
		[PRACTICE_TOUR_EVENTS.stepSkipped]: 0,
		[PRACTICE_TOUR_EVENTS.enquiryAccepted]: 0,
		[PRACTICE_TOUR_EVENTS.messageSent]: 0,
		[PRACTICE_TOUR_EVENTS.teamMessageSent]: 0,
		[PRACTICE_TOUR_EVENTS.supervisorAdded]: 0,
		[PRACTICE_TOUR_EVENTS.circleCreated]: 0,
		[PRACTICE_TOUR_EVENTS.circleStarted]: 0,
		[PRACTICE_TOUR_EVENTS.circleCallStarted]: 0,
		[PRACTICE_TOUR_EVENTS.circleUpdated]: 0,
		[PRACTICE_TOUR_EVENTS.circleStopped]: 0,
		[PRACTICE_TOUR_EVENTS.liveChatAvailable]: 0,
		[PRACTICE_TOUR_EVENTS.liveChatSidebarEnabled]: 0,
		[PRACTICE_TOUR_EVENTS.liveChatEnded]: 0,
		[PRACTICE_TOUR_EVENTS.calendarAppointmentCreated]: 0,
		[PRACTICE_TOUR_EVENTS.calendarInvitationCreated]: 0,
		[PRACTICE_TOUR_EVENTS.calendarAppointmentCancelled]: 0,
		[PRACTICE_TOUR_EVENTS.calendarBlockerCreated]: 0,
		[PRACTICE_TOUR_EVENTS.calendarAutoAcceptOn]: 0,
		[PRACTICE_TOUR_EVENTS.calendarPauseSaved]: 0,
		[PRACTICE_TOUR_EVENTS.calendarAbsenceSaved]: 0,
		[PRACTICE_TOUR_EVENTS.supervisionMessageSent]: 0,
		[PRACTICE_TOUR_EVENTS.supervisorReplaced]: 0,
		[PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked]: 0,
		[PRACTICE_TOUR_EVENTS.teamChatSwitchedOn]: 0,
		[PRACTICE_TOUR_EVENTS.teamChatSwitchedOff]: 0,
		[PRACTICE_TOUR_EVENTS.caseHandoverOffered]: 0,
		[PRACTICE_TOUR_EVENTS.colleagueCaseListed]: 0,
		[PRACTICE_TOUR_EVENTS.colleagueCaseSelected]: 0,
		[PRACTICE_TOUR_EVENTS.caseHandoverRequested]: 0,
		...expected
	});

/** Every browser-storage write while the practice view runs. */
const storageWrites: string[] = [];
const indexedDbOpens = vi.fn();

const translations = createInstance().use(initReactI18next);
const counsellor = practiceCounsellorFixture();
let world: PracticeWorld | null = null;

function WorldProbe() {
	world = usePracticeSandbox().world;
	return null;
}
let navigateInTest: NavigateFunction | null = null;
function RouteProbe() {
	const { pathname, search } = useLocation();
	navigateInTest = useNavigate();
	return <output data-testid="route">{`${pathname}${search}`}</output>;
}

const LIST_ROUTE = {
	enquiry: '/sessions/consultant/sessionPreview',
	acceptedCase: '/sessions/consultant/sessionView',
	teamDiscussion: '/sessions/consultant/sessionPreview'
} as const;

const renderPractice = (
	start: keyof typeof LIST_ROUTE = 'enquiry',
	{ underGuard = false } = {}
) => {
	const providers: [React.Context<any>, any][] = [
		[AppConfigContext, config],
		[ResponsiveContext, { width: 1440 }],
		[UserDataContext, { userData: counsellor, setUserData: vi.fn() }],
		[
			ConsultantListContext,
			{ consultantList: [], setConsultantList: vi.fn() }
		],
		[ServerSettingsContext, { getSetting: () => undefined }],
		[TopicsContext, { topics: [], setTopics: vi.fn() }],
		[
			ConsultingTypesContext,
			{
				consultingTypes: [{ id: 0, isVideoCallAllowed: false }],
				setConsultingTypes: vi.fn()
			}
		],
		[NotificationsContext, appNotifications],
		[LocaleContext, { locale: 'de' }],
		[LanguagesContext, { fixed: ['de'], spoken: [] }],
		// The real app-level provider: the sandbox must shadow it.
		[
			MatrixClientContext,
			{
				matrixClientService: realMatrixService,
				setMatrixClientService: vi.fn()
			}
		]
	];
	return render(
		<I18nextProvider i18n={translations}>
			{/* The app shell's overlay host (e.g. "Team-Chat ausschalten?"). */}
			<ModalProvider>
				<MemoryRouter initialEntries={[LIST_ROUTE[start]]}>
					{providers.reduceRight(
						(child, [Context, value]) => (
							<Context.Provider value={value}>
								{child}
							</Context.Provider>
						),
						<PracticeSandbox
							counsellor={counsellor}
							start={start}
							// Under the guard the sandbox falls back to the page fetch.
							baseFetch={
								underGuard ? undefined : (networkFetch as any)
							}
						>
							<WorldProbe />
							<RouteProbe />
							<Routes>
								<Route
									path="sessions/*"
									element={
										<SessionsZone
											routerConfig={RouterConfigConsultant(
												config
											)}
										/>
									}
								/>
							</Routes>
						</PracticeSandbox>
					)}
				</MemoryRouter>
			</ModalProvider>
		</I18nextProvider>
	);
};

beforeEach(async () => {
	Object.values(PRACTICE_TOUR_EVENTS).forEach((name) => {
		tourEvents[name] = 0;
		stopWatchingEvents.push(
			subscribeToTourEvent(name, () => {
				tourEvents[name] += 1;
			})
		);
	});
	network.length = 0;
	realMatrixTouches.length = 0;
	realMatrixTouchStacks.length = 0;
	storageWrites.length = 0;
	networkFetch.mockClear();
	indexedDbOpens.mockClear();
	appNotifications.addNotification.mockClear();
	appNotifications.addEventNotification.mockClear();
	vi.stubGlobal('fetch', networkFetch);
	vi.stubGlobal('indexedDB', { open: indexedDbOpens });
	// Product keys render as themselves; only the practice script has texts.
	await translations.init({
		lng: 'de',
		fallbackLng: 'de',
		resources: {
			de: { translation: { practiceScript: practiceScriptBlock('de') } },
			en: { translation: { practiceScript: practiceScriptBlock('en') } }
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
	setTenantSettings({
		featureTeamDiscussionEnabled: true,
		featureSupervisionEnabled: true
	} as any);
	setMatrixClientServiceRef(realMatrixService as any);
	const setItem = Storage.prototype.setItem;
	const removeItem = Storage.prototype.removeItem;
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
		this: Storage,
		key: string,
		value: string
	) {
		storageWrites.push(`set ${key}`);
		setItem.call(this, key, value);
	});
	vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (
		this: Storage,
		key: string
	) {
		storageWrites.push(`remove ${key}`);
		removeItem.call(this, key);
	});
});

afterEach(async () => {
	stopWatchingEvents.splice(0).forEach((stop) => stop());
	cleanup();
	await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
	expect(getMatrixClientService()).toBe(realMatrixService);
	setMatrixClientServiceRef(null);
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const listItems = (container: HTMLElement) =>
	container.querySelectorAll<HTMLElement>('[data-cy="session-list-item"]');

/** The list holds the practice case and nothing else; opens it by click. */
const openThePracticeCase = async (container: HTMLElement) => {
	const row = await waitFor(
		() => {
			const items = listItems(container);
			expect(items).toHaveLength(1);
			expect(items[0].textContent).toContain(
				world!.script.cast.asker.displayName
			);
			return items[0];
		},
		{ timeout: 15000 }
	);
	fireEvent.click(row);
};

const textOf = (container: HTMLElement, selector: string) =>
	container.querySelector(selector)?.textContent ?? '';

const liveEditor = (scope: () => HTMLElement | null) => {
	const editor = scope()?.querySelector<any>(
		'.ProseMirror[contenteditable="true"]'
	)?.editor;
	return editor && !editor.isDestroyed ? editor : null;
};

/** Types through the real TipTap editor and presses the real send button. */
const typeAndSend = async (scope: () => HTMLElement | null, text: string) => {
	// The composer may remount while the case reloads after acceptance.
	await waitFor(
		() => {
			const editor = liveEditor(scope);
			expect(editor).toBeTruthy();
			if (!editor.getText().includes(text)) {
				act(() => {
					editor.chain().focus().insertContent(text).run();
				});
			}
			expect(liveEditor(scope)?.getText()).toContain(text);
		},
		{ timeout: 15000 }
	);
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

const bodiesIn = (roomId: string) =>
	world!.matrix
		.getRoomMessages(roomId)
		.map((event) => `${event.getSender()}: ${event.getContent().body}`);

/** The page-level safety net every practice journey must leave intact. */
const expectNothingLeftThePracticeWorld = () => {
	const practiceOnNetwork = network.filter(
		({ url }) =>
			/\/(-\d+)(\/|$|\?)/.test(
				new URL(url, window.location.href).pathname
			) || decodeURIComponent(url).includes('practice')
	);
	expect(practiceOnNetwork).toEqual([]);
	expect(network.filter(({ method }) => method !== 'GET')).toEqual([]);
	expect(realMatrixTouches, realMatrixTouchStacks.join('\n')).toEqual([]);
	expect(storageWrites).toEqual([]);
	expect(indexedDbOpens).not.toHaveBeenCalled();
	expect(appNotifications.addEventNotification).not.toHaveBeenCalled();
	expect(
		world!.matrix.getRooms().every((room) => isPracticeRoomId(room.roomId))
	).toBe(true);
	// The real key-transfer singleton would retry these rooms on the real client.
	expect([
		...(
			matrixRoomHistoryKeyTransfer as unknown as {
				pendingRooms: Set<string>;
			}
		).pendingRooms
	]).toEqual([]);
};

/** F1 up to the scripted answer: open, accept, reply through the composer. */
const acceptAndReply = async (
	view: { container: HTMLElement },
	reply = 'Hallo Sam, schön, dass du dich meldest.'
) => {
	await openThePracticeCase(view.container);
	const accept = await screen.findByRole(
		'button',
		{ name: 'enquiry.acceptButton.known' },
		{ timeout: 15000 }
	);
	expect(textOf(view.container, '.chatStage__mainPane')).toContain(
		world!.script.texts.askerFirstMessage
	);

	fireEvent.click(accept);

	await waitFor(() => expect(world!.rest.getCase().session.status).toBe(2), {
		timeout: 15000
	});
	expect(
		world!.rest.served.some(
			({ method, url }) =>
				method === 'PUT' &&
				url.endsWith(
					`/service/users/sessions/new/${PRACTICE_ENQUIRY_SESSION_ID}`
				)
		)
	).toBe(true);
	await waitFor(
		() =>
			expect(screen.getByTestId('route').textContent).toMatch(
				/\/sessions\/consultant\/sessionView\/!practice-1/
			),
		{ timeout: 15000 }
	);
	await waitFor(
		() =>
			expect(textOf(view.container, '.chatStage__mainPane')).toContain(
				world!.script.texts.askerFirstMessage
			),
		{ timeout: 15000 }
	);

	await typeAndSend(
		() => view.container.querySelector('.chatStage__mainPane'),
		reply
	);

	await waitFor(
		() => {
			const main = textOf(view.container, '.chatStage__mainPane');
			expect(main).toContain(reply);
			expect(main).toContain(world!.script.texts.askerReply);
		},
		{ timeout: 15000 }
	);
	return reply;
};

/** F2 up to the confirmed add: open the accepted case, pick Robin, confirm. */
const addRobinThroughThePicker = async (view: { container: HTMLElement }) => {
	await openThePracticeCase(view.container);
	// Opening the conversation focuses its composer after the draft loads.
	// Let that hand-off finish before opening a menu that closes on blur.
	await waitFor(
		() =>
			expect(document.activeElement).toBe(
				view.container.querySelector(
					'.chatStage__mainPane .ProseMirror[contenteditable="true"]'
				)
			),
		{ timeout: 15000 }
	);
	const add = await screen.findByRole(
		'button',
		{
			name: /sessionHeader\.supervisor\.(?:modal\.title|plusMenu\.menuLabel)/
		},
		{ timeout: 15000 }
	);
	const opensMenu =
		add.getAttribute('aria-label') ===
		'sessionHeader.supervisor.plusMenu.menuLabel';
	fireEvent.click(add);
	if (opensMenu) {
		// The positioned portal starts hidden before its menu can be used.
		const supervision = await waitFor(
			() => {
				const row = document.querySelector<HTMLButtonElement>(
					'[data-cy="session-header-plus-supervision"]'
				);
				expect(row).not.toBeNull();
				expect(getComputedStyle(row!).visibility).toBe('visible');
				expect(row!.disabled).toBe(false);
				return row!;
			},
			{ timeout: 15000 }
		);
		fireEvent.click(supervision);
	}

	// The picker offers Robin, and not the colleague who is no supervisor.
	const dialog = await screen.findByTestId(
		'manage-people-dialog',
		{},
		{ timeout: 15000 }
	);
	const robin = await within(dialog).findByText(
		world!.script.cast.supervisor.displayName,
		{},
		{ timeout: 15000 }
	);
	expect(
		within(dialog).queryByText(world!.script.cast.colleague.displayName)
	).toBeNull();
	fireEvent.click(robin.closest('button')!);
	fireEvent.change(
		await screen.findByPlaceholderText(
			'managePeople.supervision.reasonPlaceholder'
		),
		{ target: { value: 'Ich möchte mich zum Vorgehen absichern.' } }
	);
	await act(async () => {
		fireEvent.click(
			screen.getByRole('button', { name: 'managePeople.add.confirm' })
		);
	});

	await waitFor(
		() => expect(world!.rest.getCase().supervisors).toHaveLength(1),
		{ timeout: 15000 }
	);
	expect(world!.rest.getCase().supervisors[0]).toMatchObject({
		supervisorConsultantId: PRACTICE_CAST.supervisor.id
	});
	// The success toast stays; the feed entry is swallowed (see below).
	await waitFor(() =>
		expect(appNotifications.addNotification).toHaveBeenCalledWith(
			expect.objectContaining({
				title: 'sessionHeader.supervisor.success.add.title'
			})
		)
	);
	await waitFor(() =>
		expect(
			bodiesIn(PRACTICE_MAIN_ROOM_ID).some((line) =>
				line.startsWith(
					`${PRACTICE_COUNSELLOR_MATRIX_USER_ID}: ${SYSTEM_NOTIFICATION_PREFIX}`
				)
			)
		).toBe(true)
	);
	expect(bodiesIn(PRACTICE_SUPERVISION_ROOM_ID)).toEqual([
		`${PRACTICE_CAST.supervisor.matrixUserId}: ${world!.script.texts.supervisorReply}`
	]);
};

describe('practice sandbox on the real session containers', () => {
	it('F1: lists only the practice enquiry, accepts it with the real button and answers through the real composer', async () => {
		const view = renderPractice();

		const reply = await acceptAndReply(view);

		// The fake room carries the Erstantwort, but it greets the advice
		// seeker: the practising counsellor sees none of it, as in a real
		// chat (C-W3).
		expect(textOf(view.container, '.chatStage__mainPane')).not.toContain(
			world!.script.texts.erstantwortGreeting
		);
		const [sent, answer] = bodiesIn(PRACTICE_MAIN_ROOM_ID).slice(-2);
		expect(sent).toMatch(
			new RegExp(`^${PRACTICE_COUNSELLOR_MATRIX_USER_ID}: .*${reply}`)
		);
		expect(answer).toBe(
			`${PRACTICE_CAST.asker.matrixUserId}: ${world!.script.texts.askerReply}`
		);
		// The tour waits for these: one accept, one first reply, nothing scripted.
		expectTourEvents({
			[PRACTICE_TOUR_EVENTS.enquiryAccepted]: 1,
			[PRACTICE_TOUR_EVENTS.messageSent]: 1
		});
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('F1 in English: the page language at the start gives the whole script in English and keeps it', async () => {
		await translations.changeLanguage('en');
		const english = createTestScript('en');
		const view = renderPractice();

		const reply = await acceptAndReply(view, 'Hello Sam, glad you wrote.');

		const main = textOf(view.container, '.chatStage__mainPane');
		expect(world!.script.locale).toBe('en');
		expect(main).toContain(english.texts.askerFirstMessage);
		expect(main).not.toContain(english.texts.erstantwortGreeting);
		expect(main).toContain(english.texts.askerReply);
		expect(main).toContain(reply);
		expect(world!.rest.getCase().user.displayName).toBe(
			'Sam Muster (practice)'
		);
		expect(bodiesIn(PRACTICE_MAIN_ROOM_ID).join('\n')).not.toContain(
			createTestScript('de').texts.askerFirstMessage
		);

		// A language switch in the page does not change a run that has begun.
		await act(async () => {
			await translations.changeLanguage('de');
		});
		expect(world!.script.locale).toBe('en');
		expectTourEvents({
			[PRACTICE_TOUR_EVENTS.enquiryAccepted]: 1,
			[PRACTICE_TOUR_EVENTS.messageSent]: 1
		});
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('F1 under the real network guard: nothing needs blocking and the layers unwind in order', async () => {
		enterPracticeMode({ tourId: 'consultant-walkthrough' });
		const guardedFetch = window.fetch;
		try {
			const view = renderPractice('enquiry', { underGuard: true });

			await acceptAndReply(view);

			expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
			expect(window.fetch).not.toBe(guardedFetch);
			cleanup();
			// A successful send schedules hydration500ms later. Wait past it:
			// practice room callbacks must not use the restored real client.
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 600))
			);
			expect(window.fetch).toBe(guardedFetch);
		} finally {
			exitPracticeMode();
		}
		expect(window.fetch).toBe(networkFetch);
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('team discussion: the enquiry opens with the colleague in the side panel and a reply stays in the team room', async () => {
		const view = renderPractice();
		const panel = () =>
			view.container.querySelector<HTMLElement>(
				'.chatStage__panel .sidePanel'
			);

		await openThePracticeCase(view.container);
		// The enquiry has no team room yet; "Weitere Funktionen" → Team-Chat
		// einschalten creates it (FE#2491: no button beside "Annehmen").
		const [trigger] = await screen.findAllByRole(
			'button',
			{ name: /app\.menu/ },
			{ timeout: 15000 }
		);
		fireEvent.click(trigger);
		fireEvent.click(
			await waitFor(
				() => {
					const item = document.querySelector<HTMLButtonElement>(
						'[data-cy="session-menu-team-chat-on"]'
					);
					expect(item).not.toBeNull();
					return item!;
				},
				{ timeout: 15000 }
			)
		);
		await waitFor(
			() =>
				expect(panel()?.textContent).toContain(
					world!.script.texts.teamColleagueMessage
				),
			{ timeout: 15000 }
		);

		const note = 'Ich übernehme das gern, wenn niemand widerspricht.';
		await typeAndSend(panel, note);

		await waitFor(() => expect(panel()?.textContent).toContain(note), {
			timeout: 15000
		});
		// Bodies carry the composer's transport markup around the text.
		expect(bodiesIn(PRACTICE_TEAM_ROOM_ID).at(-1)).toMatch(
			new RegExp(`^${PRACTICE_COUNSELLOR_MATRIX_USER_ID}: .*${note}`)
		);
		expect(bodiesIn(PRACTICE_MAIN_ROOM_ID).join('\n')).not.toContain(note);
		expect(textOf(view.container, '.chatStage__mainPane')).not.toContain(
			world!.script.texts.teamColleagueMessage
		);
		// "Team-Chat einschalten" created the room in memory: once.
		expectTourEvents({
			[PRACTICE_TOUR_EVENTS.teamMessageSent]: 1,
			[PRACTICE_TOUR_EVENTS.teamChatSwitchedOn]: 1
		});
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('Teamberatung: switches the team chat on, asks Alex, tries a call and switches it off, all in memory', async () => {
		enterPracticeMode({ tourId: 'consultant-team-discussion' });
		const overlayHost = document.createElement('div');
		overlayHost.id = 'overlay';
		document.body.appendChild(overlayHost);
		// jsdom lays nothing out: the confirmation's focus trap needs a
		// tabbable button, which tabbable finds through getClientRects.
		vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
			() => [{ width: 100, height: 40 }] as unknown as DOMRectList
		);
		try {
			const view = renderPractice('teamDiscussion', { underGuard: true });
			const panel = () =>
				view.container.querySelector<HTMLElement>(
					'[data-tour-target="team-discussion-panel"]'
				);
			const openMenu = async () => {
				const trigger = await waitFor(
					() => {
						const button = document.querySelector<HTMLElement>(
							'[data-tour-target="session-menu-button"]'
						);
						expect(button).not.toBeNull();
						return button!;
					},
					{ timeout: 15000 }
				);
				fireEvent.click(trigger);
			};
			const menuRow = (dataCy: string) =>
				waitFor(
					() => {
						const item = document.querySelector<HTMLButtonElement>(
							`[data-cy="${dataCy}"]`
						);
						expect(item).not.toBeNull();
						return item!;
					},
					{ timeout: 15000 }
				);

			await openThePracticeCase(view.container);
			// The tour's switch-on step: ⋮ → "Team-Chat einschalten".
			await openMenu();
			fireEvent.click(await menuRow('session-menu-team-chat-on'));
			await waitFor(
				() => {
					expect(panel()).not.toBeNull();
					expect(
						tourEvents[PRACTICE_TOUR_EVENTS.teamChatSwitchedOn]
					).toBe(1);
				},
				{ timeout: 15000 }
			);
			// A new team chat: nobody has written yet.
			expect(panel()!.textContent).not.toContain(
				world!.script.texts.teamColleagueMessage
			);
			expect(world!.rest.getCase().teamDiscussion?.status).toBe('OPEN');

			const question = 'Wer kann die Anfrage übernehmen?';
			await typeAndSend(panel, question);
			await waitFor(
				() =>
					expect(panel()?.textContent).toContain(
						world!.script.texts.teamColleagueMessage
					),
				{ timeout: 15000 }
			);
			expect(bodiesIn(PRACTICE_MAIN_ROOM_ID).join('\n')).not.toContain(
				question
			);
			// The tour's participants and calls steps have their anchors.
			await waitFor(() => {
				expect(
					view.container.querySelector(
						'[data-tour-target="team-panel-participants"]'
					)
				).not.toBeNull();
				expect(
					view.container.querySelector(
						'[data-tour-target="team-panel-calls"]'
					)
				).not.toBeNull();
			});
			// P0 Übungen: a team call opens the practice dialog, nobody is
			// called (no request, no media).
			fireEvent.click(
				view.container.querySelector<HTMLElement>(
					'[data-tour-target="team-panel-calls"] [data-cy="panel-call-video"]'
				)!
			);
			await waitFor(() =>
				expect(
					screen.getByText('practice.callStart.kind.video.title')
				).toBeTruthy()
			);
			fireEvent.click(screen.getByTestId('practice-call-start-close'));

			// The tour's switch-off step: ⋮ → "Team-Chat ausschalten" → confirm.
			await openMenu();
			fireEvent.click(await menuRow('session-menu-team-chat-off'));
			fireEvent.click(
				await screen.findByText(
					'teamDiscussion.switchOff.confirm.confirm',
					{},
					{ timeout: 15000 }
				)
			);
			await waitFor(
				() =>
					expect(
						view.container.querySelector(
							'[data-cy="team-chat-closed-banner"]'
						)
					).not.toBeNull(),
				{ timeout: 15000 }
			);
			expect(world!.rest.getCase().teamDiscussion?.status).toBe('CLOSED');
			// Never accepted: the team chat is for before the accept.
			expect(world!.rest.getCase().session.status).toBe(1);
			expectTourEvents({
				[PRACTICE_TOUR_EVENTS.teamChatSwitchedOn]: 1,
				[PRACTICE_TOUR_EVENTS.teamMessageSent]: 1,
				[PRACTICE_TOUR_EVENTS.teamChatSwitchedOff]: 1
			});
			expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
			cleanup();
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 600))
			);
		} finally {
			exitPracticeMode();
			overlayHost.remove();
		}
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('supervision in practice mode: the reply shows in the side thread without reopening the case, the side room shows simulated calls next to the practice booking and nothing needs blocking', async () => {
		// An accepted case under another practice tour (Kalender): the
		// Supervision tour itself keeps the side room closed until the row
		// icon opens it (FE#2545), so the auto-open is proven here.
		enterPracticeMode({ tourId: 'consultant-calendar' });
		try {
			const view = renderPractice('acceptedCase', { underGuard: true });

			await addRobinThroughThePicker(view);

			// The side room is resolved again after the add: no reopening.
			await waitFor(
				() =>
					expect(
						textOf(view.container, '.chatStage__panel')
					).toContain(world!.script.texts.supervisorReply),
				{ timeout: 15000 }
			);
			expect(
				textOf(view.container, '.chatStage__mainPane')
			).not.toContain(world!.script.texts.supervisorReply);
			// The F2 tour points its reply step at this anchor.
			expect(
				view.container.querySelector(
					'[data-tour-target="supervision-panel"]'
				)
			).not.toBeNull();
			// P0 Übungen: both call buttons show; a click opens the practice
			// dialog and starts no call (no request, no media).
			const video = view.container.querySelector<HTMLElement>(
				'[data-cy="panel-call-video"]'
			);
			expect(video).not.toBeNull();
			expect(
				view.container.querySelector('[data-cy="panel-call-audio"]')
			).not.toBeNull();
			fireEvent.click(video!);
			await waitFor(() =>
				expect(
					screen.getByText('practice.callStart.kind.video.title')
				).toBeTruthy()
			);
			fireEvent.click(screen.getByTestId('practice-call-start-close'));
			expect(
				view.container.querySelector(
					'[data-tour-target="supervision-panel-menu"]'
				)
			).not.toBeNull();
			expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
			cleanup();
			await act(
				() => new Promise<void>((resolve) => setTimeout(resolve, 0))
			);
		} finally {
			exitPracticeMode();
		}
		expectNothingLeftThePracticeWorld();
	}, 60000);

	it('supervision outside practice mode keeps the product behaviour: the side room appears after reopening, with its call actions', async () => {
		const view = renderPractice('acceptedCase');

		await addRobinThroughThePicker(view);
		await act(
			() => new Promise<void>((resolve) => setTimeout(resolve, 100))
		);
		expect(textOf(view.container, '.chatStage__panel')).not.toContain(
			world!.script.texts.supervisorReply
		);

		act(() => navigateInTest!(LIST_ROUTE.acceptedCase));
		await openThePracticeCase(view.container);

		await waitFor(
			() =>
				expect(textOf(view.container, '.chatStage__panel')).toContain(
					world!.script.texts.supervisorReply
				),
			{ timeout: 15000 }
		);
		expect(textOf(view.container, '.chatStage__mainPane')).not.toContain(
			world!.script.texts.supervisorReply
		);
		expectTourEvents({ [PRACTICE_TOUR_EVENTS.supervisorAdded]: 1 });
		expect(
			view.container.querySelector('[data-cy="panel-call-actions"]')
		).not.toBeNull();
		expectNothingLeftThePracticeWorld();
	}, 60000);
});
