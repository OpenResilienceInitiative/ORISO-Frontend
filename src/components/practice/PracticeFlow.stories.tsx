import * as React from 'react';
import { useLayoutEffect, useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { createStore, Provider as JotaiProvider } from 'jotai';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { expectOrdinarySessionCard } from '../../../.storybook/sessionCardContract';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';
// Resolve the lazy session view and composer before the timed interaction.
// A cold CI shard otherwise compiles both while the exercise is running.
import '../session/SessionView';
import '../messageSubmitInterface/messageSubmitInterfaceComponent';
import { NavigationBar } from '../app/NavigationBar';
import { RouterConfigConsultant } from '../app/RouterConfig';
import { SessionsZone } from '../app/SessionsZone';
import { CalendarPageWired } from '../calendar/CalendarPageWired';
import { NotificationsCenter } from '../notificationsCenter/NotificationsCenter';
import { Header } from '../header/Header';
import { Profile } from '../profile/Profile';
import { Walkthrough } from '../walkthrough/Walkthrough';
import '../app/authenticatedApp.styles.scss';
import '../app/navigation.styles.scss';
import {
	AppConfigContext,
	ConsultantListContext,
	ConsultingTypesContext,
	ModalProvider,
	ServerSettingsContext,
	SessionsDataContext,
	TenantContext,
	TopicsContext,
	UserDataContext
} from '../../globalState';
import { LanguagesContext } from '../../globalState/provider/LanguagesProvider';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import { config } from '../../resources/scripts/config';
import { replaceTenantSettings } from '../../utils/tenantSettingsHelper';
import { PracticeLayer } from '../../practice/PracticeLayer';
import { PracticeSurface } from '../../practice/PracticeSurface';
import type { ITutorialProgressItem } from '../../api/apiTutorialProgress';
import { practiceCounsellorFixture } from '../../practice/fixtures/practiceCounsellorFixture';
import {
	getPracticeNetworkGuard,
	getPracticeSnapshot
} from '../../practice/practiceMode';
import { consultantWalkthroughTour } from '../productTour/tourDefinitions';

const TUTORIAL_PROGRESS = '/service/users/tutorials/progress';
const HELP_ROUTE = '/profile/hilfe/rundgaenge';
const TENANT_FLAGS = {
	featureTeamDiscussionEnabled: false,
	featureSupervisionEnabled: true,
	featureAnonymousChatEnabled: false
};
/** The real availability (GET/PUT) and its heartbeat (POST) share this path. */
const LIVE_CHAT_AVAILABILITY =
	'/service/conversations/consultants/availability';

interface StageArgs {
	savedUnreadFilter?: boolean;
	teamDiscussion?: boolean;
	oneOnOneSupervision?: boolean;
	supervisionMedia?: 'all' | 'audio' | 'text';
	/** The Träger offers live chat: the Live-Chat tour is on the Help page. */
	liveChat?: boolean;
	/** The counsellor moved the availability switch into the menu bar. */
	liveChatViaSidebar?: boolean;
	/** Reproduces the explanation rendering where practice is unavailable. */
	liveChatExplanationOnly?: boolean;
}

const tenantFlagsFor = ({
	teamDiscussion = false,
	liveChat = false,
	oneOnOneSupervision = true,
	supervisionMedia = 'all'
}: StageArgs) => ({
	...TENANT_FLAGS,
	featureTeamDiscussionEnabled: teamDiscussion,
	featureSupervisionOneOnOneChatsEnabled: oneOnOneSupervision,
	featureCallsEnabled: supervisionMedia !== 'text',
	featureVideoCallsSupervisionChatsEnabled: supervisionMedia === 'all',
	featureVoiceMessagesSupervisionChatsEnabled: supervisionMedia === 'all',
	featureAnonymousChatEnabled: liveChat
});

interface RecordedRequest {
	method: string;
	url: string;
	status?: string;
	stepId?: string;
}

/** Every request that reached the page's network, in order. */
const requestLog: RecordedRequest[] = [];
/** Write-like calls on the real Matrix client, which practice must not use. */
const realMatrixWrites: string[] = [];
/**
 * Set by a story that walks the watch-only Einführung on the real page: its
 * reads then answer like an empty account (204) instead of failing, so the
 * real lists show their empty state. Writes still fail.
 */
let realReadsAnswerEmpty = false;

/** Empty calendar reads, by path ending, in the service's own shape. */
const CALENDAR_EMPTY: [string, string][] = [
	['/calendar/entries', '[]'],
	['/calendar/consultation-hours/once', '[]'],
	[
		'/calendar/colleagues',
		'{"visibilityScope":"AGENCY","showAskerUsernames":false,"colleagues":[]}'
	]
];

const realMatrixStandIn = new Proxy(
	{},
	{
		get: (_target, key) => {
			if (
				typeof key === 'string' &&
				/^(send|set|join|invite|leave|redact|create)/.test(key)
			) {
				realMatrixWrites.push(key);
			}
			return () => null;
		}
	}
);

/**
 * The page's network: records every request and answers only the tutorial
 * progress (read: nothing done yet; write: accepted). Everything else fails
 * like an unreachable backend, so no story ever talks to a real one.
 * Installed in a layout effect, before the shell's first fetch and before the
 * practice guard wraps it.
 */
const RecordedNetwork = ({ children }: { children: React.ReactNode }) => {
	useLayoutEffect(() => {
		const pageFetch = window.fetch;
		requestLog.length = 0;
		realMatrixWrites.length = 0;
		const progress = new Map<string, ITutorialProgressItem>();
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const request = new Request(input, init);
			const progressWrite =
				request.method === 'PUT' &&
				request.url.includes(TUTORIAL_PROGRESS);
			const saved = progressWrite
				? ((await request.clone().json()) as ITutorialProgressItem)
				: undefined;
			if (saved)
				progress.set(`${saved.tourId}:${saved.tourVersion}`, saved);
			requestLog.push({
				method: request.method,
				url: request.url,
				status: saved?.status,
				stepId: saved?.currentStepId
			});
			// The counsellor is really NOT available; only the read is answered.
			if (
				request.method === 'GET' &&
				new URL(request.url).pathname.endsWith(LIVE_CHAT_AVAILABILITY)
			) {
				return new Response(JSON.stringify({ available: false }), {
					status: 200,
					headers: { 'content-type': 'application/json' }
				});
			}
			if (request.url.includes(TUTORIAL_PROGRESS)) {
				return request.method === 'GET'
					? new Response(JSON.stringify([...progress.values()]), {
							status: 200,
							headers: { 'content-type': 'application/json' }
						})
					: new Response(null, { status: 204 });
			}
			if (realReadsAnswerEmpty && request.method === 'GET') {
				// The Einführung passes the calendar page (FE#2703): its lists
				// answer empty, in the shape the real service sends.
				const calendarBody = CALENDAR_EMPTY.find(([path]) =>
					new URL(request.url).pathname.endsWith(path)
				)?.[1];
				return calendarBody
					? new Response(calendarBody, {
							status: 200,
							headers: { 'content-type': 'application/json' }
						})
					: new Response(null, { status: 204 });
			}
			throw new TypeError('Failed to fetch');
		}) as typeof window.fetch;
		return () => {
			window.fetch = pageFetch;
		};
	}, []);
	return <>{children}</>;
};

/** App-level stores the session views read; practice brings its own data. */
const SessionSupport = ({ children }: { children: React.ReactNode }) => (
	<ConsultantListContext.Provider
		value={{ consultantList: [], setConsultantList: () => {} } as never}
	>
		<ServerSettingsContext.Provider
			value={{ getSetting: () => undefined } as never}
		>
			<TopicsContext.Provider
				value={{ topics: [], setTopics: () => {} } as never}
			>
				<LanguagesContext.Provider
					value={{ fixed: ['de'], spoken: [] } as never}
				>
					{children}
				</LanguagesContext.Provider>
			</TopicsContext.Provider>
		</ServerSettingsContext.Provider>
	</ConsultantListContext.Provider>
);

/**
 * The authenticated shell as `Routing.tsx` builds it, below `PracticeLayer`:
 * tour host, navigation, header, and the routed content in
 * `PracticeSurface`. Profile and sessions are the real pages.
 */
const PracticeFlowStage = ({
	teamDiscussion = false,
	liveChat = false,
	liveChatViaSidebar = false,
	liveChatExplanationOnly = false,
	savedUnreadFilter = false,
	oneOnOneSupervision = true,
	supervisionMedia = 'all'
}: StageArgs) => {
	const store = useMemo(() => createStore(), []);
	const tenantFlags = useMemo(
		() =>
			tenantFlagsFor({
				teamDiscussion,
				liveChat,
				oneOnOneSupervision,
				supervisionMedia
			}),
		[teamDiscussion, liveChat, oneOnOneSupervision, supervisionMedia]
	);
	const settings = useMemo(
		() => ({
			...config,
			enableWalkthrough: true,
			useOverviewPage: false,
			releaseToggles: {
				...config.releaseToggles,
				enablePracticeArea: !liveChatExplanationOnly
			}
		}),
		[liveChatExplanationOnly]
	);
	const routerConfig = useMemo(
		() => RouterConfigConsultant(settings),
		[settings]
	);
	const userData = useMemo(
		() => ({
			...practiceCounsellorFixture({ isWalkThroughEnabled: false }),
			liveChatViaSidebar,
			uiPreferences: savedUnreadFilter
				? { listFilter: 'unread' }
				: undefined
		}),
		[liveChatViaSidebar, savedUnreadFilter]
	);

	return (
		<RecordedNetwork>
			{/* The app shell's overlay host for the legacy confirmations,
			    e.g. "Team-Chat ausschalten?" and "Chat beenden". */}
			<ModalProvider>
				<JotaiProvider store={store}>
					<AppConfigContext.Provider value={settings}>
						<UserDataContext.Provider
							value={{
								userData,
								setUserData: () => undefined,
								reloadUserData: async () => userData
							}}
						>
							<TenantContext.Provider
								value={{
									tenant: {
										id: 1,
										name: 'ORISO Storybook',
										settings: tenantFlags
									} as never,
									setTenant: () => {},
									updateTenantSettings: () => {}
								}}
							>
								<ConsultingTypesContext.Provider
									value={{
										consultingTypes: [
											{ id: 0, isVideoCallAllowed: false }
										] as never,
										setConsultingTypes: () => {}
									}}
								>
									<SessionsDataContext.Provider
										value={{
											ready: true,
											sessions: [],
											dispatch: () => {}
										}}
									>
										<MatrixClientContext.Provider
											value={
												{
													matrixClientService:
														realMatrixStandIn,
													setMatrixClientService:
														() => {}
												} as never
											}
										>
											<SessionSupport>
												<PracticeLayer>
													<Walkthrough />
													<div
														className="app__wrapper"
														style={{
															height: '100vh'
														}}
													>
														<NavigationBar
															routerConfig={
																routerConfig
															}
															onLogout={() => {}}
														/>
														<section className="contentWrapper">
															<Header />
															<div className="contentWrapper__content">
																<PracticeSurface>
																	<Routes>
																		<Route
																			path="/sessions/*"
																			element={
																				<SessionsZone
																					routerConfig={
																						routerConfig
																					}
																				/>
																			}
																		/>
																		<Route
																			path="/booking/events"
																			element={
																				<CalendarPageWired />
																			}
																		/>
																		<Route
																			path="/notifications"
																			element={
																				<NotificationsCenter />
																			}
																		/>
																		<Route
																			path="/profile/*"
																			element={
																				<div className="contentWrapper__profile">
																					<Profile />
																				</div>
																			}
																		/>
																	</Routes>
																</PracticeSurface>
															</div>
														</section>
													</div>
												</PracticeLayer>
											</SessionSupport>
										</MatrixClientContext.Provider>
									</SessionsDataContext.Provider>
								</ConsultingTypesContext.Provider>
							</TenantContext.Provider>
						</UserDataContext.Provider>
					</AppConfigContext.Provider>
				</JotaiProvider>
				<div id="overlay" />
			</ModalProvider>
		</RecordedNetwork>
	);
};

const storageSnapshot = () =>
	[localStorage, sessionStorage].map((storage) =>
		Array.from({ length: storage.length }, (_, index) => {
			const key = storage.key(index) as string;
			return `${key}=${storage.getItem(key)}`;
		}).sort()
	);

// Give stalled UI actions a shorter wait than the full walkthrough.
const SLOW = { timeout: 5000 };

/** The tour tooltip of the step on screen. */
const tooltip = () => screen.findByRole('alertdialog', {}, SLOW);

const progressText = () =>
	document.querySelector('.productTourTooltip__progress')?.textContent ?? '';

const expectStep = (step: number, of: number) =>
	waitFor(
		() =>
			expect(
				progressText(),
				`Practice step ${step} of ${of}; observed: ${progressText()}`
			).toMatch(new RegExp(`${step}\\D+${of}`)),
		SLOW
	);

const target = (name: string) =>
	waitFor(() => {
		const element = document.querySelector<HTMLElement>(
			`[data-tour-target="${name}"]`
		);
		expect(element).not.toBeNull();
		return element!;
	}, SLOW);

const meta = {
	title: 'Organisms/PracticeFlow',
	component: PracticeFlowStage,
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: HELP_ROUTE },
		design: { type: 'figma', url: APP_ORISO_FIGMA_URL },
		docs: {
			description: {
				component:
					'The practice area end to end (#1622): the real Help page and its tour cards, tour host, banner, navigation, header, session views and calendar, wired as in `Routing.tsx`. Practice runs on the in-memory world. Every request that reaches the page is recorded; only the tutorial progress is answered, everything else fails like an unreachable backend.'
			}
		}
	},
	globals: { viewport: { value: 'desktop1440', isRotated: false } },
	args: { teamDiscussion: false, liveChat: false, liveChatViaSidebar: false },
	beforeEach: ({ args }) => {
		replaceTenantSettings(tenantFlagsFor(args));
		// #1338: the tour (react-joyride and its floating-ui positioning)
		// re-measures inside ResizeObserver callbacks, and Chrome reports the
		// harmless "loop completed with undelivered notifications", once or twice
		// per run. While these stories run, callbacks arrive on the next frame, as
		// the browser would deliver them anyway; observers created meanwhile keep
		// that through the story's unmount.
		const NativeResizeObserver = window.ResizeObserver;
		window.ResizeObserver = class extends NativeResizeObserver {
			constructor(callback: ResizeObserverCallback) {
				super((entries, observer) =>
					requestAnimationFrame(() => callback(entries, observer))
				);
			}
		};
		return () => {
			window.ResizeObserver = NativeResizeObserver;
			replaceTenantSettings({});
		};
	}
} satisfies Meta<typeof PracticeFlowStage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sends through the visible composer, without calling the editor's internals. */
const sendReply = async (scope: HTMLElement, text: string) => {
	const editor = await waitFor(() => {
		const field = scope.querySelector<HTMLElement>(
			'.ProseMirror[contenteditable="true"]'
		);
		expect(field).not.toBeNull();
		return field!;
	}, SLOW);
	await userEvent.click(editor);
	await userEvent.keyboard(text);
	const send = await waitFor(() => {
		const button = within(scope).getByRole('button', {
			name: 'Nachricht senden'
		});
		expect(button).toBeEnabled();
		return button;
	}, SLOW);
	await userEvent.click(send);
	await waitFor(() => {
		expect(editor.textContent?.trim()).toBe('');
		expect(send).toBeDisabled();
	}, SLOW);
};

const next = async (label = 'Weiter') =>
	userEvent.click(
		within(await tooltip()).getByRole('button', { name: label })
	);

/** No practice data or action may reach the real page's network or storage. */
const expectIsolated = async (
	storageBefore: ReturnType<typeof storageSnapshot>,
	terminalStatus = 'completed'
) => {
	await expect(
		requestLog.filter(
			({ method, url }) =>
				method !== 'GET' &&
				!(method === 'PUT' && url.includes(TUTORIAL_PROGRESS))
		)
	).toEqual([]);
	await expect(
		requestLog.some(
			({ method, url, status }) =>
				method === 'PUT' &&
				url.includes(TUTORIAL_PROGRESS) &&
				status === terminalStatus
		)
	).toBe(true);
	await expect(
		requestLog.filter(({ url }) =>
			/(\/|=)-\d+(\/|&|$)|practice/.test(decodeURIComponent(url))
		)
	).toEqual([]);
	await expect(realMatrixWrites).toEqual([]);
	const storageAfter = storageSnapshot();
	await expect(
		storageAfter,
		`Unexpected storage keys: ${storageAfter
			.flatMap((entries, i) =>
				entries
					.filter((entry) => !storageBefore[i].includes(entry))
					.map((entry) => entry.split('=')[0])
			)
			.join(', ')}`
	).toEqual(storageBefore);
};

const expectExited = async (
	canvas: ReturnType<typeof within>,
	storageBefore: ReturnType<typeof storageSnapshot>,
	terminalStatus = 'completed'
) => {
	await waitFor(
		() => expect(getPracticeSnapshot().status).toBe('inactive'),
		SLOW
	);
	await expect(
		await canvas.findByRole('heading', { name: 'Einführung' }, SLOW)
	).toBeVisible();
	await expect(
		screen.queryByRole('status', { name: 'Übungsmodus' })
	).toBeNull();
	await expectIsolated(storageBefore, terminalStatus);
};

/** The control's centre must be on screen and outside the tour overlay. */
const expectHitTarget = async (control: HTMLElement, name: string) => {
	await waitFor(() => {
		const box = control.getBoundingClientRect();
		const hit = document.elementFromPoint(
			box.left + box.width / 2,
			box.top + box.height / 2
		);
		expect(
			!!hit && (hit === control || control.contains(hit)),
			`${name} is covered by ${hit?.outerHTML.slice(0, 120)}`
		).toBe(true);
	}, SLOW);
};

const clickWhereVisible = async (control: HTMLElement, name: string) => {
	control.scrollIntoView({ block: 'center', inline: 'center' });
	await expectHitTarget(control, name);
	await userEvent.click(control);
};

/** The tooltip's own button, hit-tested like every other control. */
const nextWhereVisible = async (label = 'Weiter') =>
	clickWhereVisible(
		within(await tooltip()).getByRole('button', { name: label }),
		`tooltip · ${label}`
	);

/** Help → Rundgänge → "Einführung": its tour card, no practice card. */
const startIntroductionFromHelp = async (canvas: ReturnType<typeof within>) => {
	const card = (
		await canvas.findByRole('heading', { name: 'Einführung' }, SLOW)
	).closest('li')!;
	await clickWhereVisible(
		within(card).getByRole('button', { name: 'Starten' }),
		'Einführung · Starten'
	);
};

/** Types into the visible composer and sends, both hit-tested first. */
const sendReplyWhereVisible = async (scope: HTMLElement, text: string) => {
	const editor = await waitFor(() => {
		const field = scope.querySelector<HTMLElement>(
			'.ProseMirror[contenteditable="true"]'
		);
		expect(field).not.toBeNull();
		return field!;
	}, SLOW);
	await clickWhereVisible(editor, 'composer');
	await userEvent.keyboard(text);
	const send = await waitFor(() => {
		const button = within(scope).getByRole('button', {
			name: 'Nachricht senden'
		});
		expect(button).toBeEnabled();
		return button;
	}, SLOW);
	await clickWhereVisible(send, 'Nachricht senden');
	await waitFor(() => expect(editor.textContent?.trim()).toBe(''), SLOW);
};

const introduction: NonNullable<Story['play']> = async ({ canvas, step }) => {
	// FE#2545: the Einführung absorbed "Übung: Anfrage annehmen"; the team
	// chat lives in "Weitere Funktionen" (FE#2491), so no team steps.
	const of = 9;
	const storageBefore = storageSnapshot();
	await step('Start the Einführung from its Help card', async () => {
		await startIntroductionFromHelp(canvas);
	});

	await step('1: Welcome, in practice', async () => {
		await expectStep(1, of);
		await expect(getPracticeSnapshot().status).toBe('active');
		await expect(canvas.queryByLabelText('Klassisches Design')).toBeNull();
		await nextWhereVisible();
	});
	await step(
		'2: The real Anfragen list holds the practice enquiry only',
		async () => {
			await expectStep(2, of);
			await target('consultant-enquiries-list');
			await waitFor(
				() =>
					expect(
						document.querySelectorAll(
							'[data-cy="session-list-item"]'
						)
					).toHaveLength(1),
				SLOW
			);
			await nextWhereVisible();
		}
	);
	await step('3: Open the practice enquiry and read it', async () => {
		await expectStep(3, of);
		await clickWhereVisible(
			await target('enquiry-list-item'),
			'practice enquiry'
		);
	});
	await step('4: Accept it with the real "Anfrage annehmen"', async () => {
		await expectStep(4, of);
		await expect(
			document.querySelector('[data-cy="enquiry-open-team"]')
		).toBeNull();
		await clickWhereVisible(
			await target('enquiry-accept-button'),
			'Anfrage annehmen'
		);
	});
	await step('5: Write and send a first reply', async () => {
		await expectStep(5, of);
		await expect(within(await tooltip()).queryByText('Zurück')).toBeNull();
		await target('session-composer');
		await sendReplyWhereVisible(
			document.querySelector<HTMLElement>('.chatStage__mainPane')!,
			'Hallo Sam, schön, dass Sie sich melden.'
		);
	});
	await step("6: Sam's answer is in the conversation", async () => {
		await expectStep(6, of);
		await waitFor(
			() =>
				expect(
					document.querySelector('.chatStage__mainPane')?.textContent
				).toContain('Vielen Dank für Ihre Antwort'),
			SLOW
		);
		await nextWhereVisible();
	});
	await step(
		'7: "Meine Beratungen" holds the accepted practice case',
		async () => {
			await expectStep(7, of);
			await waitFor(
				async () =>
					expect(
						await target('consultant-sessions-list')
					).toHaveTextContent('Sam Muster (Übung)'),
				SLOW
			);
			await nextWhereVisible();
		}
	);
	await step(
		'8: The real "Archiv" chip, on the practice archive',
		async () => {
			await expectStep(8, of);
			await expect(await target('sessions-archive-tab')).toBeVisible();
			await nextWhereVisible();
		}
	);
	await step(
		`${of}: Finish and return to Help without outbound writes`,
		async () => {
			await expectStep(of, of);
			await expect(getPracticeNetworkGuard()?.blockedRequests).toEqual(
				[]
			);
			await nextWhereVisible('Fertig');
			await expectExited(canvas, storageBefore);
		}
	);
};

export const Introduction: Story = {
	name: 'Einführung with a practice enquiry · desktop',
	parameters: {
		docs: {
			description: {
				story: 'FE#2545: the Einführung, started from its card in Help → Rundgänge, as a first look around while a practice enquiry is handled: the Anfragen list, the enquiry opened and accepted with the real controls, a first reply (Sam answers from the script), "Meine Beratungen" and "Archiv". Every control is hit-tested before its click; only the completed progress is written, the browser storage is unchanged, and the page returns to Help. It replaces the card "Übung: Anfrage annehmen".'
			}
		}
	},
	play: introduction
};

const startMailCounsellingFromHelp = async (
	canvas: ReturnType<typeof within>
) => {
	const card = (
		await canvas.findByRole('heading', { name: 'Mail-Beratung' }, SLOW)
	).closest('li')!;
	await clickWhereVisible(
		within(card).getByRole('button', { name: 'Starten' }),
		'Mail-Beratung · Starten'
	);
	await expectStep(1, 4);
	await expect(getPracticeSnapshot().status).toBe('active');
};

const openMailEnquiry = async () => {
	await clickWhereVisible(await target('enquiry-list-item'), 'Übungsanfrage');
	await expectStep(2, 4);
};

const acceptMailEnquiry = async () => {
	await clickWhereVisible(
		await target('enquiry-accept-button'),
		'Anfrage annehmen'
	);
	await expectStep(3, 4);
};

export const MailCounsellingIncoming: Story = {
	name: 'Mail-Beratung · incoming enquiry',
	play: async ({ canvas }) => {
		await startMailCounsellingFromHelp(canvas);
		await expect(await target('enquiry-list-item')).toHaveTextContent(
			'Sam Muster (Übung)'
		);
	}
};

export const MailCounsellingAccept: Story = {
	name: 'Mail-Beratung · read and accept',
	play: async ({ canvas }) => {
		await startMailCounsellingFromHelp(canvas);
		await openMailEnquiry();
		await expectHitTarget(
			await target('enquiry-accept-button'),
			'Anfrage annehmen'
		);
	}
};

export const MailCounsellingReply: Story = {
	name: 'Mail-Beratung · write a reply',
	play: async ({ canvas }) => {
		await startMailCounsellingFromHelp(canvas);
		await openMailEnquiry();
		await acceptMailEnquiry();
		await expect(
			within(await tooltip()).queryByRole('button', { name: 'Zurück' })
		).toBeNull();
		await expect(await target('session-composer')).toBeVisible();
	}
};

export const MailCounselling: Story = {
	name: 'Mail-Beratung · sent message and answer',
	play: async ({ canvas }) => {
		await startMailCounsellingFromHelp(canvas);
		await openMailEnquiry();
		await acceptMailEnquiry();
		const mainPane = () =>
			document.querySelector<HTMLElement>('.chatStage__mainPane')!;
		const reply = 'Hallo Sam, danke für Ihre Nachricht.';
		await sendReplyWhereVisible(mainPane(), reply);
		await expectStep(4, 4);
		await waitFor(() => {
			// The timeline only: the hidden arrival announcement above it
			// repeats the answer's text for screen readers (#2871).
			const conversation = within(
				mainPane().querySelector<HTMLElement>(
					'#session-scroll-container'
				)!
			);
			expect(conversation.getByText(reply)).toBeVisible();
			expect(
				conversation.getByText(/Vielen Dank für Ihre Antwort/)
			).toBeVisible();
		}, SLOW);
		await expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
	}
};

export const MailCounsellingSkip: Story = {
	name: 'Mail-Beratung · back to the list and skip',
	play: async ({ canvas }) => {
		const storageBefore = storageSnapshot();
		await startMailCounsellingFromHelp(canvas);
		await openMailEnquiry();
		await nextWhereVisible('Zurück');
		await expectStep(1, 4);
		await nextWhereVisible('Schritt überspringen');
		await waitFor(async () => {
			expect(
				within(await tooltip()).getByText(/jederzeit erneut starten/)
			).toBeVisible();
		}, SLOW);
		await expect(
			screen.queryByText(/Vielen Dank für Ihre Antwort/)
		).toBeNull();
		await nextWhereVisible('Fertig');
		await expectExited(canvas, storageBefore);
	}
};

export const IntroductionWithTeamDiscussion: Story = {
	name: 'Einführung with team discussion · desktop',
	args: { teamDiscussion: true },
	parameters: {
		docs: {
			description: {
				story: 'With the team chat enabled the Einführung walks the same nine steps (FE#2491: the team chat is switched on in "Weitere Funktionen"; there is no team button beside "Annehmen" for the tour to point at).'
			}
		}
	},
	play: introduction
};

export const IntroductionEnded: Story = {
	name: 'The step X ends an interrupted Einführung · desktop',
	play: async ({ canvas }) => {
		const storageBefore = storageSnapshot();
		await startIntroductionFromHelp(canvas);
		await expectStep(1, 9);
		await nextWhereVisible();
		await expectStep(2, 9);
		// P0 Übungen: the floating card is gone; the step's X ends practice.
		await clickWhereVisible(
			screen.getByRole('button', { name: 'Rundgang schließen' }),
			'Rundgang schließen'
		);
		await expectExited(canvas, storageBefore, 'skipped');
		const restored = canvas
			.getByRole('heading', { name: 'Einführung' })
			.closest('li')!;
		await expect(within(restored).getByText('Übersprungen')).toBeVisible();
		await expect(
			requestLog.filter(({ method }) => method === 'PUT').at(-1)?.status
		).toBe('skipped');
	}
};

export const IntroductionOnPhone: Story = {
	name: 'Einführung on a phone: the watch-only fallback · phone 390',
	globals: { viewport: { value: 'phone390', isRotated: false } },
	beforeEach: () => {
		realReadsAnswerEmpty = true;
		return () => {
			realReadsAnswerEmpty = false;
		};
	},
	parameters: {
		docs: {
			description: {
				story: 'FE#2545: where the practice cannot run (here a phone; also a window below 900 px or the practice area off) the Einführung card still starts, and the watch-only Einführung runs on the real page: no practice mode, no banner. Its last step points to the practice on a computer (Help → Rundgänge).'
			}
		}
	},
	play: async ({ canvas }) => {
		const card = (
			await canvas.findByRole('heading', { name: 'Einführung' }, SLOW)
		).closest('li')!;
		const start = within(card).getByRole('button', { name: 'Starten' });
		await expect(start).toBeEnabled();
		await clickWhereVisible(start, 'Einführung · Starten');
		const total = consultantWalkthroughTour.steps.length;
		await expectStep(1, total);
		await expect(getPracticeSnapshot().status).toBe('inactive');
		await expect(
			screen.queryByRole('status', { name: 'Übungsmodus' })
		).toBeNull();
		// FE#2545 (PO): the last step points to the practice on a computer,
		// because the practice area is open here. Optional steps whose
		// target a phone does not show (Meine Termine) are skipped, so the
		// count shrinks on the way (7 of 9 -> 8 of 8): walk until "Fertig".
		const finish = () => {
			const tip = document.querySelector<HTMLElement>(
				'.productTourTooltip'
			);
			return tip
				? within(tip).queryByRole('button', { name: 'Fertig' })
				: null;
		};
		for (let guard = 1; guard < total && !finish(); guard += 1) {
			const before = progressText();
			await nextWhereVisible();
			// While the tour waits for the next target (and skips one a phone
			// lacks) no tooltip shows: wait for the next one to appear.
			await waitFor(() => {
				const now = progressText();
				expect(now).not.toBe('');
				expect(now).not.toBe(before);
			}, SLOW);
		}
		const [, at, of] = progressText().match(/(\d+)\D+(\d+)/) ?? [];
		await expect(at && at === of, progressText()).toBe(true);
		const pointer = within(await tooltip()).getByText(
			/Am Computer können Sie das unter Hilfe → Rundgänge auch üben\./
		);
		// The tooltip fades in; wait for it to show, not just to exist.
		await waitFor(() => expect(pointer).toBeVisible(), SLOW);
	}
};

const supervisionPanel = () =>
	document.querySelector<HTMLElement>(
		'[data-tour-target="supervision-panel"]'
	);

/** Help → Rundgänge → "Supervision" (a topic tour, no practice card). */
const startSupervisionFromHelp = async (canvas: ReturnType<typeof within>) => {
	const card = (
		await canvas.findByRole('heading', { name: 'Supervision' }, SLOW)
	).closest('li')!;
	await clickWhereVisible(
		within(card).getByRole('button', { name: 'Starten' }),
		'Supervision · Starten'
	);
};

/** Open the real practice chat, ready to write to Robin. */
const supervisionUpToChat = async (
	step: (label: string, play: () => Promise<void>) => Promise<void> | void,
	of: number
) => {
	await step(
		'1: Read what the administration sets up beforehand',
		async () => {
			await expectStep(1, of);
			await expect(getPracticeSnapshot().status).toBe('active');
			await next();
		}
	);
	await step('2: Open the practice enquiry', async () => {
		await expectStep(2, of);
		await clickWhereVisible(
			await target('enquiry-list-item'),
			'practice enquiry'
		);
	});
	await step(
		'3: Accept it; the standing supervisor comes along',
		async () => {
			await expectStep(3, of);
			await clickWhereVisible(
				await target('enquiry-accept-button'),
				'Anfrage annehmen'
			);
		}
	);
	await step('4: Read that Robin was assigned automatically', async () => {
		await expectStep(4, of);
		await expect(within(await tooltip()).queryByText('Zurück')).toBeNull();
		await next();
	});
	await step('5: See the "Supervision" chip of the list', async () => {
		await expectStep(5, of);
		await expect(await target('sessions-supervision-chip')).toHaveAttribute(
			'data-cy',
			'sessions-list-chip-supervision'
		);
		await next();
	});
	await step('6: Open the Supervision panel from the row icon', async () => {
		await expectStep(6, of);
		await clickWhereVisible(
			await target('session-supervision-indicator'),
			'Supervision icon'
		);
	});
};

const openSupervisorManagement = async () => {
	await target('session-supervisor-add');
	const manageButton = screen.getByRole('button', {
		name: 'Hinzufügen oder übergeben'
	});
	await clickWhereVisible(manageButton, '+ Hinzufügen oder übergeben');
	await clickWhereVisible(
		await screen.findByRole(
			'menuitem',
			{ name: /Supervisor verwalten/ },
			SLOW
		),
		'Supervisor verwalten'
	);
	const changeButton = await screen.findByRole(
		'button',
		{ name: 'Robin (Übung) wechseln' },
		SLOW
	);
	return changeButton;
};

const supervisionUpToManage = async (
	step: (label: string, play: () => Promise<void>) => Promise<void> | void,
	of: number
) => {
	await supervisionUpToChat(step, of);
	await step('7: Write to Robin; the reply arrives', async () => {
		await expectStep(7, of);
		await target('supervision-panel');
		await sendReply(supervisionPanel()!, 'Kurze Frage zum Vorgehen.');
		await waitFor(
			() =>
				expect(supervisionPanel()?.textContent).toContain(
					'Das klingt gut so.'
				),
			SLOW
		);
		await expect(
			document.querySelector('.chatStage__mainPane')?.textContent
		).not.toContain('Das klingt gut so.');
	});
	await step('8: Read that the supervisor sees the case too', async () => {
		await expectStep(8, of);
		await next();
	});
	await step('9: Open "Supervisor verwalten"', async () => {
		await expectStep(9, of);
		await openSupervisorManagement();
	});
};

export const Supervision: Story = {
	name: 'Supervision · desktop',
	parameters: {
		docs: {
			description: {
				story: 'The Supervision topic tour (FE#2545), started from Help → Rundgänge. A practice enquiry is accepted and the standing supervisor Robin (Übung) comes with it, as an Admin-side automatic assignment would. The counsellor finds the case by the "Supervision" chip and the row icon, writes in the Supervision chat (Robin answers), swaps Robin for Kim (Übung) through "Supervisor verwalten" and books a phone appointment with the supervisor from the panel ⋮. Every control is hit-tested before its click; only the completed progress is written.'
			}
		}
	},
	play: async ({ canvas, step, parameters }) => {
		const of = 13;
		const storageBefore = storageSnapshot();
		await step('Start Supervision from Help → Rundgänge', async () => {
			await startSupervisionFromHelp(canvas);
		});
		await supervisionUpToManage(step, of);
		await step('9: Swap Robin for Kim with a reason', async () => {
			await clickWhereVisible(
				screen.getByRole('button', { name: 'Robin (Übung) wechseln' }),
				'Robin wechseln'
			);
			await clickWhereVisible(
				await screen.findByRole(
					'button',
					{ name: 'Kim (Übung) auswählen' },
					SLOW
				),
				'Kim auswählen'
			);
			await userEvent.type(
				await screen.findByPlaceholderText(
					'Warum soll diese Person den Fall supervidieren?'
				),
				'Robin ist im Urlaub.'
			);
			await clickWhereVisible(
				screen.getByRole('button', { name: 'Zu Kim (Übung) wechseln' }),
				'Zu Kim wechseln'
			);
			await waitFor(
				() =>
					expect(
						screen.queryByTestId('manage-people-dialog')
					).toBeNull(),
				SLOW
			);
		});
		await step('The side chat shows the swap notice', async () => {
			// The same system line the server posts after a replace
			// (#2494 *6), built locally in the practice room.
			const panel = within(await target('supervision-panel'));
			// The message fades in after it mounts. Wait for the complete
			// notice to be visible before advancing the tour.
			await waitFor(() => {
				expect(panel.getByText('Supervision gewechselt')).toBeVisible();
				expect(
					panel.getByText(
						/Kim \(Übung\) supervidiert diesen Chat jetzt anstelle von Robin \(Übung\)\./
					)
				).toBeVisible();
				expect(
					panel.getByText(/Grund: Robin ist im Urlaub\./)
				).toBeVisible();
			}, SLOW);
		});
		await step('10: Read that calls can be allowed here', async () => {
			await expectStep(10, of);
			await next();
		});
		await step('11: Book a phone appointment with Kim', async () => {
			await expectStep(11, of);
			await clickWhereVisible(
				await target('supervision-panel-menu'),
				'Supervision ⋮'
			);
			await clickWhereVisible(
				await target('supervision-book-appointment'),
				'Termin mit Supervisor:in vereinbaren'
			);
			await target('supervision-appointment-dialog');
			const bookingDialog = document.querySelector<HTMLElement>(
				'[data-tour-target="supervision-appointment-dialog"]'
			)!;
			await expect(
				within(bookingDialog).queryByTestId(
					'supervision-appointment-unreachable'
				)
			).toBeNull();
			await clickWhereVisible(
				bookingDialog.querySelector<HTMLElement>(
					'[data-cy="calendar-dialog-kind-phone"]'
				)!,
				'Telefon'
			);
			const save = await waitFor(() => {
				const button = within(bookingDialog).getByTestId(
					'calendar-appointment-save'
				);
				expect(button).toBeEnabled();
				return button;
			}, SLOW);
			await clickWhereVisible(save, 'Anlegen');
			await waitFor(
				() =>
					expect(
						screen.queryByTestId('supervision-appointment-dialog')
					).toBeNull(),
				SLOW
			);
		});
		await step(
			'12: Find the calendar options in the appointment card',
			async () => {
				await expectStep(12, of);
				const addToCalendar = await within(
					await target('supervision-panel')
				).findByRole(
					'button',
					{ name: 'Zum Kalender hinzufügen' },
					SLOW
				);
				await expectHitTarget(addToCalendar, 'Zum Kalender hinzufügen');
				if (parameters.showSupervisionCalendar) return;

				await userEvent.click(addToCalendar);
				const popover = await screen.findByRole(
					'dialog',
					{ name: 'Zum Kalender hinzufügen' },
					SLOW
				);
				// The dialog is in the accessibility tree from the first frame of
				// its reveal animation, which starts at opacity 0.
				await waitFor(
					() =>
						expect(
							within(popover).getByRole('link', {
								name: 'Google Kalender'
							})
						).toBeVisible(),
					SLOW
				);
				await waitFor(
					() =>
						expect(
							within(popover).getByRole('link', {
								name: 'Outlook Kalender'
							})
						).toBeVisible(),
					SLOW
				);
				await userEvent.keyboard('{Escape}');
				await waitFor(() => expect(popover).not.toBeVisible(), SLOW);
				await nextWhereVisible();
			}
		);
		if (parameters.showSupervisionCalendar) return;
		await step(
			'13: Finish and return to Help without outbound writes',
			async () => {
				await expectStep(of, of);
				await expect(
					getPracticeNetworkGuard()?.blockedRequests
				).toEqual([]);
				await next('Fertig');
				await expectExited(canvas, storageBefore);
			}
		);
	}
};

export const SupervisionCalendarOptions: Story = {
	...Supervision,
	name: 'Supervision · optional appointment export in the chat',
	parameters: {
		...Supervision.parameters,
		showSupervisionCalendar: true
	}
};

/** Bounded native Tab navigation: never moves focus through a test-only API. */
const tabTo = async (control: HTMLElement) => {
	for (
		let count = 0;
		document.activeElement !== control && count < 40;
		count += 1
	) {
		// eslint-disable-next-line no-await-in-loop -- exercise real sequential Tab navigation
		await userEvent.tab();
	}
	await expect(control).toHaveFocus();
};

export const SupervisionOptionalMessage: Story = {
	name: 'Supervision · optional message',
	play: async ({ canvas, step }) => {
		await startSupervisionFromHelp(canvas);
		await supervisionUpToChat(step, 13);
		await expectStep(7, 13);
		const card = within(await tooltip());
		await waitFor(
			() =>
				expect(
					card.getByRole('button', { name: 'Schritt überspringen' })
				).toBeVisible(),
			SLOW
		);
		await expect(
			supervisionPanel()?.querySelector('[contenteditable="true"]')
		).toBeVisible();
	}
};

export const SupervisionAudioOnly: Story = {
	name: 'Supervision · audio calls only',
	args: { supervisionMedia: 'audio' },
	play: async ({ canvas, step }) => {
		await startSupervisionFromHelp(canvas);
		await supervisionUpToChat(step, 13);
		await expectStep(7, 13);
		await waitFor(() => {
			const panel = supervisionPanel();
			expect(
				panel?.querySelector('[data-cy="panel-call-audio"]')
			).toBeVisible();
			expect(
				panel?.querySelector('[data-cy="panel-call-video"]')
			).toBeNull();
			expect(
				panel?.querySelector('[contenteditable="true"]')
			).toBeVisible();
		}, SLOW);
		await clickWhereVisible(
			within(supervisionPanel()!).getByRole('button', {
				name: 'Audio-Call starten'
			}),
			'Audioanruf ausprobieren'
		);
		const feedback = await screen.findByTestId(
			'practice-call-start-dialog',
			{},
			SLOW
		);
		await waitFor(
			() =>
				expect(
					within(feedback).getByText('Anruf (Übung)')
				).toBeVisible(),
			SLOW
		);
		await expect(
			within(feedback).queryByRole('button', { name: /Perspektive/ })
		).toBeNull();
		await expect(
			screen.queryByTestId('perspective-preview-dialog')
		).toBeNull();
		await clickWhereVisible(
			within(feedback).getByRole('button', { name: 'Verstanden' }),
			'Verstanden'
		);
		await expectStep(7, 13);
	}
};

export const SupervisionTextOnly: Story = {
	name: 'Supervision · optional message and supervisor change without calls',
	args: { supervisionMedia: 'text' },
	play: async ({ canvas, step }) => {
		const storageBefore = storageSnapshot();
		await startSupervisionFromHelp(canvas);
		await supervisionUpToChat(step, 10);
		await expectStep(7, 10);
		const panel = within(await target('supervision-panel'));
		await expect(
			panel.queryByRole('button', { name: 'Sprachaufnahme' })
		).toBeNull();
		await expect(
			panel.queryByRole('button', {
				name: /(?:Audio|Video)-Call starten/
			})
		).toBeNull();

		await nextWhereVisible('Schritt überspringen');
		await expectStep(8, 10);
		await expect(supervisionPanel()?.textContent).not.toContain(
			'Das klingt gut so.'
		);
		await expect(
			within(await tooltip()).queryByRole('button', {
				name: /Perspektive/
			})
		).toBeNull();
		await nextWhereVisible();

		await expectStep(9, 10);
		const change = await openSupervisorManagement();
		const skip = within(await tooltip()).getByRole('button', {
			name: 'Schritt überspringen'
		});
		await expectHitTarget(skip, 'Schritt überspringen');
		await tabTo(skip);
		await userEvent.keyboard('{Enter}');
		await waitFor(() => expect(change).not.toBeInTheDocument(), SLOW);
		await expectStep(10, 10);
		await nextWhereVisible('Fertig');
		await expectExited(canvas, storageBefore);
	}
};

export const ManageSupervisorsWithKeyboard: Story = {
	name: 'Supervisor verwalten and the step X with keyboard · desktop',
	parameters: {
		docs: {
			description: {
				story: 'The Supervision tour up to "Supervisor verwalten"; from there only Tab, Enter and typing: "Wechseln" at Robin, Kim, the reason, then the tour step\'s X while the dialog stays open. No practice data leaves the page and the run is not marked done.'
			}
		}
	},
	play: async ({ canvas, step }) => {
		const storageBefore = storageSnapshot();
		await step('Start Supervision from Help → Rundgänge', async () => {
			await startSupervisionFromHelp(canvas);
		});
		await supervisionUpToManage(step, 13);
		await step(
			'Choose Kim and type the reason with the keyboard',
			async () => {
				await tabTo(
					screen.getByRole('button', {
						name: 'Robin (Übung) wechseln'
					})
				);
				await userEvent.keyboard('{Enter}');
				const kim = await screen.findByRole(
					'button',
					{ name: 'Kim (Übung) auswählen' },
					SLOW
				);
				await tabTo(kim);
				await userEvent.keyboard('{Enter}');
				const reason = await screen.findByPlaceholderText(
					'Warum soll diese Person den Fall supervidieren?',
					{},
					SLOW
				);
				await tabTo(reason);
				await userEvent.keyboard('Robin ist im Urlaub.');
				await expect(reason).toHaveValue('Robin ist im Urlaub.');
			}
		);
		await step(
			"Reach the tour step's X and end while the dialog remains open",
			async () => {
				const close = screen.getByRole('button', {
					name: 'Rundgang schließen'
				});
				await expect(close.closest('[aria-hidden="true"]')).toBeNull();
				await expect(screen.getByRole('dialog')).toBeVisible();
				await tabTo(close);
				await userEvent.keyboard('{Enter}');
				await waitFor(
					() => expect(getPracticeSnapshot().status).toBe('inactive'),
					SLOW
				);
				await expect(screen.queryByRole('dialog')).toBeNull();
				await expectIsolated(storageBefore, 'skipped');
				await expect(
					requestLog.some(({ status }) => status === 'completed')
				).toBe(false);
			}
		);
	}
};

/** The keys the real availability shares between tabs, and their values. */
const liveChatStorage = () =>
	Array.from({ length: localStorage.length }, (_, index) => {
		const key = localStorage.key(index) as string;
		return key.startsWith('oriso_liveChat')
			? `${key}=${localStorage.getItem(key)}`
			: null;
	})
		.filter(Boolean)
		.sort();

/**
 * The Live-Chat tour starts at the profile switch and lets the counsellor
 * try placing it in the rail after the chat.
 */
const practiseLiveChat =
	({
		skipEndConfirmation = false,
		skipSidebar = false,
		stopAtSidebar = false
	} = {}): NonNullable<Story['play']> =>
	async ({ canvas, step }) => {
		const of = 10;
		const storageBefore = storageSnapshot();
		const liveChatBefore = liveChatStorage();
		await step('Start the Live-Chat tour from its Help card', async () => {
			const card = (
				await canvas.findByRole('heading', { name: 'Live-Chat' }, SLOW)
			).closest('li')!;
			await userEvent.click(
				within(card).getByRole('button', { name: 'Starten' })
			);
		});
		await step('1: Read what is different about live chat', async () => {
			await expectStep(1, of);
			await expect(getPracticeSnapshot().status).toBe('active');
			await next();
		});
		await step(
			'2: Switch "Bin verfügbar" on, in practice only',
			async () => {
				await expectStep(2, of);
				await target('livechat-availability-control');
				const tourAnchor = document.querySelector<HTMLElement>(
					'[data-tour-target="livechat-availability-control"]'
				)!;
				const control = await screen.findByRole(
					'switch',
					{ name: 'Bin verfügbar' },
					SLOW
				);
				await expect(tourAnchor.contains(control)).toBe(true);
				await expect(control).not.toBeChecked();
				await expect(
					document.querySelector(
						'[data-tour-target="livechat-availability-toggle"]'
					)
				).toBeNull();
				await userEvent.click(control);
			}
		);
		await step(
			'3: Read the queue with the live-chat filter on',
			async () => {
				await expectStep(3, of);
				await target('livechat-queue');
				await next();
			}
		);
		await step('4: Open the waiting practice live chat', async () => {
			await expectStep(4, of);
			await userEvent.click(await target('enquiry-list-item'));
		});
		await step('5: Start the chat with the real button', async () => {
			await expectStep(5, of);
			await userEvent.click(await target('enquiry-accept-button'));
		});
		await step('6: Reply and receive the asker’s answer', async () => {
			await expectStep(6, of);
			await target('session-composer');
			await sendReply(
				document.querySelector<HTMLElement>('.chatStage__mainPane')!,
				'Hallo, schön, dass Sie schreiben. Was beschäftigt Sie?'
			);
			await waitFor(
				() =>
					expect(
						document.querySelector('.chatStage__mainPane')
							?.textContent
					).toContain('Vielen Dank für Ihre Antwort'),
				SLOW
			);
		});
		await step(
			'7: End the chat: "Weitere Funktionen", "Chat beenden", confirm',
			async () => {
				await expectStep(7, of);
				await userEvent.click(await target('session-menu-button'));
				await userEvent.click(
					await waitFor(() => {
						const row = document.querySelector<HTMLElement>(
							'[data-cy="session-menu-end-anonymous-chat"]'
						);
						expect(row).not.toBeNull();
						return row!;
					}, SLOW)
				);
				const confirm = await screen.findByRole(
					'button',
					{ name: 'Chat beenden' },
					SLOW
				);
				if (skipEndConfirmation) {
					const skip = within(await tooltip()).getByRole('button', {
						name: 'Schritt überspringen'
					});
					await expectHitTarget(skip, 'Schritt überspringen');
					await tabTo(skip);
					await userEvent.keyboard('{Enter}');
					await waitFor(() =>
						expect(confirm).not.toBeInTheDocument()
					);
					return;
				}
				await userEvent.click(confirm);
				await userEvent.click(
					await screen.findByRole(
						'button',
						{ name: 'Zurück zu den Chats' },
						SLOW
					)
				);
			}
		);
		await step(
			'8: Optionally try moving the switch into the menu bar',
			async () => {
				await expectStep(8, of);
				const preference = await screen.findByRole(
					'checkbox',
					{
						name: 'Live-Chat über die Menüleiste schalten'
					},
					SLOW
				);
				await expect(preference).toBeEnabled();
				await expect(preference).not.toBeChecked();
				if (stopAtSidebar) return;
				if (skipSidebar) {
					await userEvent.click(
						within(await tooltip()).getByRole('button', {
							name: 'Schritt überspringen'
						})
					);
					return;
				}
				await userEvent.click(preference);
				await expect(preference).toBeChecked();
				await expect(
					screen.getByRole('switch', { name: 'Bin verfügbar' })
				).toBeDisabled();
			}
		);
		if (stopAtSidebar) return;
		if (!skipSidebar) {
			await step(
				'9: See the availability switch in the menu bar',
				async () => {
					await expectStep(9, of);
					await expect(
						await target('livechat-availability-toggle')
					).toBeChecked();
					await next();
				}
			);
		}
		await step(
			`${of}: Finish and return to Help without outbound writes`,
			async () => {
				await expectStep(skipSidebar ? 9 : of, skipSidebar ? 9 : of);
				await expect(
					getPracticeNetworkGuard()?.blockedRequests
				).toEqual([]);
				await next('Fertig');
				await expectExited(canvas, storageBefore);
				// The real availability: no PUT, no heartbeat, no shared state.
				await expect(
					requestLog.filter(
						({ method, url }) =>
							url.includes(LIVE_CHAT_AVAILABILITY) &&
							method !== 'GET'
					)
				).toEqual([]);
				await expect(liveChatStorage()).toEqual(liveChatBefore);
			}
		);
	};

export const LiveChatWithProfileSwitch: Story = {
	name: 'Live chat with the settings switch · desktop',
	args: { liveChat: true },
	parameters: {
		docs: {
			description: {
				story: 'Starts the Live-Chat tour from Help with the practice area open (FE#2545). "Bin verfügbar" on the real settings page is switched on in practice only, the waiting practice live chat is opened, started with "Chat starten", answered by the scripted asker and ended with the real "Chat beenden" (answered in memory). Completion is written; the real availability, its heartbeat and the `oriso_liveChat*` storage stay untouched.'
			}
		}
	},
	play: practiseLiveChat()
};

export const LiveChatWithSidebarToggle: Story = {
	name: 'Live chat with the menu bar toggle · desktop',
	args: { liveChat: true, liveChatViaSidebar: true },
	parameters: {
		docs: {
			description: {
				story: 'Starts with the profile switch even if the counsellor already uses the rail outside practice. The exercise can then place it in the menu bar temporarily.'
			}
		}
	},
	play: practiseLiveChat()
};

export const LiveChatSkipOpenConfirmation: Story = {
	...LiveChatWithProfileSwitch,
	name: 'Live chat · skip the open end confirmation by keyboard',
	play: practiseLiveChat({ skipEndConfirmation: true, skipSidebar: true })
};

export const LiveChatSidebarPreference: Story = {
	...LiveChatWithProfileSwitch,
	name: 'Live chat · optional menu-bar preference',
	play: practiseLiveChat({ stopAtSidebar: true })
};

export const LiveChatExplanationSidebarPreference: Story = {
	name: 'Live chat explanation · optional menu-bar preference',
	args: { liveChat: true, liveChatExplanationOnly: true },
	beforeEach: () => {
		realReadsAnswerEmpty = true;
		return () => {
			realReadsAnswerEmpty = false;
		};
	},
	play: async ({ canvas }) => {
		const card = (
			await canvas.findByRole('heading', { name: 'Live-Chat' }, SLOW)
		).closest('li')!;
		await userEvent.click(
			within(card).getByRole('button', { name: 'Starten' })
		);
		await next();
		await expect(
			await screen.findByRole('switch', { name: 'Bin verfügbar' }, SLOW)
		).toBeDisabled();
		await waitFor(async () => {
			await expect(await tooltip()).toHaveTextContent(
				'In diesem Rundgang ist die Einstellung nur zur Ansicht.'
			);
		}, SLOW);
		await next();
		await screen.findByRole('heading', { name: 'Chat beenden' }, SLOW);
		await next();
		await expect(await target('livechat-sidebar-preference')).toBeVisible();
		await expect(
			await screen.findByRole(
				'checkbox',
				{
					name: 'Live-Chat über die Menüleiste schalten'
				},
				SLOW
			)
		).toBeDisabled();
		await waitFor(async () => {
			await expect(
				within(await tooltip()).getByRole('heading', {
					name: 'Schalter in der Menüleiste'
				})
			).toBeVisible();
			await expect(await tooltip()).toHaveTextContent(
				'In diesem Rundgang ist die Einstellung nur zur Ansicht.'
			);
		}, SLOW);
	}
};

/** A dialog of the calendar, by its test id. */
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
 * "Neu" on the real calendar: the practice conversation, optionally with
 * "Weitere Personen per Link einladen", saved with the dialog's own button.
 */
const selectPracticeCalendarConversation = async (dialog: HTMLElement) => {
	const picker = within(dialog).getByRole('combobox');
	if (picker.getAttribute('aria-expanded') !== 'true')
		await userEvent.click(picker);
	// The practice advice seeker is the only conversation.
	const [conversation] = await screen.findAllByRole('option', {}, SLOW);
	await userEvent.click(conversation);
};

const enterPracticeAppointment = async (inviteOthers = false) => {
	const dialog = await calendarDialog('calendar-appointment-dialog');
	if (inviteOthers) await selectPracticeCalendarConversation(dialog);
	if (inviteOthers)
		await userEvent.click(
			within(dialog).getByRole('switch', {
				name: 'Weitere Personen per Link einladen'
			})
		);
	await userEvent.click(
		within(dialog).getByTestId('calendar-appointment-save')
	);
	await waitFor(
		() =>
			expect(
				document.querySelector(
					'[data-testid="calendar-appointment-dialog"]'
				)
			).toBeNull(),
		SLOW
	);
};

export const Calendar: Story = {
	name: 'Calendar · desktop',
	parameters: {
		docs: {
			description: {
				story: 'Starts the Kalender tour from Help with the practice area open (FE#2545). On the real "Meine Termine" the counsellor sees the panel, enters an appointment with the practice advice seeker, watches its video call on the advice seeker\'s phone ("Perspektive: ratsuchende Person"), enters a second one with a Terminlink (a practice link to a reserved host), cancels one from "Als Nächstes", enters a Sperrzeit, a lunch break and an absence, switches to the week view and switches "Buchungen automatisch bestätigen" on in the Sprechstunden. Every calendar request is answered in memory; only the completed progress is written.'
			}
		}
	},
	play: async ({ canvas, step }) => {
		const of = 18;
		const storageBefore = storageSnapshot();
		// The navigation's own real reads before the start are not practice.
		let practiceStart = 0;
		await step('Start the Kalender tour from its Help card', async () => {
			const card = (
				await canvas.findByRole('heading', { name: 'Kalender' }, SLOW)
			).closest('li')!;
			// Everything from the Start on counts, the calendar's first
			// reads included.
			practiceStart = requestLog.length;
			await userEvent.click(
				within(card).getByRole('button', { name: 'Starten' })
			);
		});
		await step('1: Read that this is an exercise', async () => {
			await expectStep(1, of);
			await expect(getPracticeSnapshot().status).toBe('active');
			await next();
		});
		await step('2: Open Meine Termine from the navigation', async () => {
			await expectStep(2, of);
			await userEvent.click(await target('nav-calendar'));
		});
		await step('3: See the panel', async () => {
			await expectStep(3, of);
			await target('calendar-view-switch');
			await next();
		});
		await step('4: Open the New entry form', async () => {
			await expectStep(4, of);
			await userEvent.click(await target('calendar-create'));
		});
		await step('5–7: Choose the recipient, time and format', async () => {
			await expectStep(5, of);
			const dialog = await calendarDialog('calendar-appointment-dialog');
			await selectPracticeCalendarConversation(dialog);
			await expect(
				within(dialog).getByTestId('calendar-appointment-save')
			).toBeDisabled();
			await next();
			await expectStep(6, of);
			await target('calendar-appointment-time');
			await next();
			await expectStep(7, of);
			await userEvent.click(
				within(await target('calendar-appointment-kind')).getByRole(
					'button',
					{ name: 'Video' }
				)
			);
			await next();
		});
		await step('8: Add the practice appointment', async () => {
			await expectStep(8, of);
			const dialog = await calendarDialog('calendar-appointment-dialog');
			const add = within(dialog).getByTestId('calendar-appointment-save');
			await expect(add).toHaveTextContent('Anlegen');
			await waitFor(() => expect(add).toHaveFocus(), SLOW);
			await expect(within(dialog).getByRole('combobox')).toHaveAttribute(
				'aria-expanded',
				'false'
			);
			await enterPracticeAppointment();
		});
		await step(
			"9: Watch the call on the advice seeker's phone",
			async () => {
				await expectStep(9, of);
				await userEvent.click(
					await screen.findByTestId('tour-perspective-open', {}, SLOW)
				);
				const dialog = await screen.findByRole(
					'dialog',
					{ name: 'Perspektive: ratsuchende Person' },
					SLOW
				);
				await within(dialog).findByText(
					'Handy der ratsuchenden Person'
				);
				await userEvent.click(
					within(dialog).getAllByRole('button', {
						name: 'Schließen'
					})[0]
				);
				await waitFor(
					() =>
						expect(
							screen.queryByRole('dialog', {
								name: 'Perspektive: ratsuchende Person'
							})
						).toBeNull(),
					SLOW
				);
				await next();
			}
		);
		await step('10–11: Enter one with a Terminlink', async () => {
			await expectStep(10, of);
			await userEvent.click(await target('calendar-create'));
			await expectStep(11, of);
			await enterPracticeAppointment(true);
			const share = await calendarDialog('direct-link-share-dialog');
			// The dialog fades in: the field exists before it shows. Wait
			// for it to show, not just to exist.
			const linkField = within(share).getByDisplayValue(
				/^https:\/\/practice\.invalid\//
			);
			await waitFor(() => expect(linkField).toBeVisible(), SLOW);
			await userEvent.click(
				within(share).getByRole('button', { name: 'Schließen' })
			);
		});
		await step('12: Cancel one from "Als Nächstes"', async () => {
			await expectStep(12, of);
			await target('calendar-upcoming');
			const row = await waitFor(() => {
				const found = document.querySelector<HTMLElement>(
					'[data-tour-target="calendar-upcoming"] [data-cy^="calendar-upcoming-practice-appointment-"]'
				);
				expect(found).not.toBeNull();
				return found!;
			}, SLOW);
			await userEvent.click(row);
			await userEvent.click(
				await waitFor(() => {
					const item = document.querySelector<HTMLElement>(
						'[data-cy="calendar-entry-cancel"]'
					);
					expect(item).not.toBeNull();
					return item!;
				}, SLOW)
			);
			await userEvent.click(
				await screen.findByTestId('calendar-cancel-confirm', {}, SLOW)
			);
		});
		await step('13: Enter a Sperrzeit', async () => {
			await expectStep(13, of);
			await userEvent.click(await target('calendar-create'));
			await userEvent.click(
				await screen.findByRole('tab', { name: 'Sperrzeit' }, SLOW)
			);
			const dialog = await calendarDialog('calendar-blocker-dialog');
			await userEvent.click(
				within(dialog).getByTestId('calendar-blocker-save')
			);
		});
		await step('14: Set a lunch break', async () => {
			await expectStep(14, of);
			await userEvent.click(await target('calendar-settings'));
			await userEvent.click(
				await screen.findByText('Arbeitszeit festlegen', {}, SLOW)
			);
			const dialog = await calendarDialog(
				'calendar-working-hours-dialog'
			);
			const monday = dialog.querySelector<HTMLElement>(
				'[data-cy="calendar-hours-pause-1"] input'
			)!;
			await userEvent.click(monday);
			await userEvent.click(
				within(dialog).getByTestId('calendar-working-hours-save')
			);
		});
		await step('15: Enter an absence', async () => {
			await expectStep(15, of);
			await userEvent.click(await target('calendar-create'));
			await userEvent.click(
				await screen.findByRole('tab', { name: 'Abwesenheit' }, SLOW)
			);
			const dialog = await calendarDialog('calendar-absence-dialog');
			await userEvent.click(
				within(dialog).getByTestId('calendar-absence-save')
			);
		});
		await step('16: Switch to the week view', async () => {
			await expectStep(16, of);
			await target('calendar-view-switch');
			const viewSwitch = document.querySelector<HTMLElement>(
				'[data-tour-target="calendar-view-switch"]'
			)!;
			const digits = viewSwitch.getAttribute('role') === 'radiogroup';
			if (digits) {
				await userEvent.click(
					within(viewSwitch).getByRole('radio', { name: 'Woche' })
				);
			} else {
				await userEvent.click(viewSwitch);
				await userEvent.click(
					await waitFor(() => {
						const item = document.querySelector<HTMLElement>(
							'[data-cy="calendar-view-week"]'
						);
						expect(item).not.toBeNull();
						return item!;
					}, SLOW)
				);
			}
			await next();
		});
		await step(
			'17: Switch automatic confirmation on in the Sprechstunden',
			async () => {
				await expectStep(17, of);
				await userEvent.click(await target('calendar-settings'));
				await userEvent.click(
					await screen.findByText('Sprechstunden', {}, SLOW)
				);
				const dialog = await calendarDialog(
					'calendar-consultation-hours-dialog'
				);
				const autoAccept = within(dialog).getByTestId(
					'consultation-hours-auto-accept'
				);
				await userEvent.click(
					autoAccept.querySelector('input') ?? autoAccept
				);
				await userEvent.click(
					within(dialog).getByTestId('consultation-hours-save')
				);
			}
		);
		await step(
			`${of}: Finish and return to Help without outbound writes`,
			async () => {
				await expectStep(of, of);
				await expect(
					getPracticeNetworkGuard()?.blockedRequests
				).toEqual([]);
				await next('Fertig');
				await expectExited(canvas, storageBefore);
				// The practice calendar never reached the network.
				await expect(
					requestLog
						.slice(practiceStart)
						.filter(({ url }) =>
							/\/calendar\/|appointments|absences|direct-invitations|directlinks/.test(
								url
							)
						)
				).toEqual([]);
			}
		);
	}
};

const teamPanel = () =>
	document.querySelector<HTMLElement>(
		'[data-tour-target="team-discussion-panel"]'
	);

/** A row of the ⋮ flyout ("Weitere Funktionen"), above the tour layer. */
const sessionMenuRow = (dataCy: string) =>
	waitFor(() => {
		const row = document.querySelector<HTMLElement>(
			`[data-cy="${dataCy}"]`
		);
		expect(row).not.toBeNull();
		return row!;
	}, SLOW);

export const CalendarSkipAppointment: Story = {
	name: 'Kalender · skip to blocking time',
	play: async ({ canvas, userEvent }) => {
		const card = (
			await canvas.findByRole('heading', { name: 'Kalender' }, SLOW)
		).closest('li')!;
		await userEvent.click(
			within(card).getByRole('button', { name: 'Starten' })
		);
		await expectStep(1, 18);
		await next();
		await expectStep(2, 18);
		await userEvent.click(await target('nav-calendar'));
		await expectStep(3, 18);
		await next();
		await expectStep(4, 18);
		await clickWhereVisible(await target('calendar-create'), 'Neu');
		await screen.findByTestId('calendar-appointment-dialog', {}, SLOW);
		await expectStep(5, 18);
		await clickWhereVisible(
			within(await tooltip()).getByRole('button', {
				name: 'Schritt überspringen'
			}),
			'Schritt überspringen'
		);
		await expectStep(6, 11);
		await waitFor(
			() =>
				expect(
					screen.queryByTestId('calendar-appointment-dialog')
				).toBeNull(),
			SLOW
		);
		const blockerStep = within(await tooltip());
		await waitFor(
			() =>
				expect(
					blockerStep.getByRole('heading', { name: /Sperrzeit/ })
				).toBeVisible(),
			SLOW
		);
		await expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
	}
};

const startCalendarFromHelp = async () => {
	const heading = await screen.findByRole(
		'heading',
		{ name: 'Kalender' },
		SLOW
	);
	await userEvent.click(
		within(heading.closest('li')!).getByRole('button', { name: 'Starten' })
	);
	await expectStep(1, 18);
	await next();
	await expectStep(2, 18);
};

export const CalendarNavigation: Story = {
	name: 'Kalender · Meine Termine finden',
	play: async () => {
		await startCalendarFromHelp();
		await expect(await target('nav-calendar')).toBeVisible();
	}
};

export const CalendarSkipOpenDialogs: Story = {
	name: 'Kalender · geöffnete Dialoge mit der Tastatur überspringen',
	play: async () => {
		const pressTourButton = async (name: string) => {
			const button = within(await tooltip()).getByRole('button', {
				name
			});
			await tabTo(button);
			await userEvent.keyboard('{Enter}');
		};
		const skip = () => pressTourButton('Schritt überspringen');
		const expectClosed = async (testId: string) => {
			await waitFor(
				() => expect(screen.queryByTestId(testId)).toBeNull(),
				SLOW
			);
		};
		const openWorkingHours = async () => {
			await userEvent.click(await target('calendar-settings'));
			await userEvent.click(
				await screen.findByText('Arbeitszeit festlegen', {}, SLOW)
			);
			await calendarDialog('calendar-working-hours-dialog');
		};

		await startCalendarFromHelp();
		await userEvent.click(await target('nav-calendar'));
		await expectStep(3, 18);
		await next();
		await expectStep(4, 18);
		await userEvent.click(await target('calendar-create'));
		await expectStep(5, 18);
		await selectPracticeCalendarConversation(
			await calendarDialog('calendar-appointment-dialog')
		);
		await next();
		await expectStep(6, 18);
		await next();
		await expectStep(7, 18);
		await next();
		await expectStep(8, 18);
		await enterPracticeAppointment();
		await expectStep(9, 18);
		await next();
		await expectStep(10, 18);
		await skip();
		await expectStep(11, 17);
		await userEvent.click(
			await waitFor(() => {
				const row = document.querySelector<HTMLElement>(
					'[data-tour-target="calendar-upcoming"] [data-cy^="calendar-upcoming-practice-appointment-"]'
				);
				expect(row).not.toBeNull();
				return row!;
			}, SLOW)
		);
		await userEvent.click(await sessionMenuRow('calendar-entry-cancel'));
		await calendarDialog('calendar-cancel-dialog');
		await skip();
		await expectClosed('calendar-cancel-dialog');
		await expectStep(12, 17);
		await skip();
		await expectStep(13, 17);
		await openWorkingHours();
		await pressTourButton('Zurück');
		await expectClosed('calendar-working-hours-dialog');
		await expectStep(12, 17);
		await skip();
		await expectStep(13, 17);
		await openWorkingHours();
		await skip();
		await expectClosed('calendar-working-hours-dialog');
		await expectStep(14, 17);
		await skip();
		await expectStep(15, 17);
		await next();
		await expectStep(16, 17);
		await userEvent.click(await target('calendar-settings'));
		await userEvent.click(
			await screen.findByText('Sprechstunden', {}, SLOW)
		);
		await calendarDialog('calendar-consultation-hours-dialog');
		await skip();
		await expectClosed('calendar-consultation-hours-dialog');
		await expectStep(17, 17);
		await expect(getPracticeNetworkGuard()?.blockedRequests).toEqual([]);
	}
};

const expectCalendarWidthHint = async (hint: RegExp) => {
	const heading = await screen.findByRole(
		'heading',
		{ name: 'Kalender' },
		SLOW
	);
	const card = heading.closest('li')!;
	card.scrollIntoView({ block: 'nearest', inline: 'center' });
	await expect(within(card).getByText(hint)).toBeVisible();
	await expect(
		within(card).getByRole('button', { name: 'Starten' })
	).toBeDisabled();
	await expect(getPracticeSnapshot().status).toBe('inactive');
};

export const CalendarCompact: Story = {
	name: 'Kalender · Hinweis im schmalen Fenster',
	globals: { viewport: { value: 'tablet820', isRotated: false } },
	play: () => expectCalendarWidthHint(/Bitte üben Sie am Computer/)
};

export const CalendarPhone: Story = {
	name: 'Kalender · Hinweis auf dem Handy',
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: () => expectCalendarWidthHint(/Bitte üben Sie am Computer/)
};

export const TeamDiscussion: Story = {
	name: 'Teamberatung · desktop',
	args: { teamDiscussion: true },
	parameters: {
		docs: {
			description: {
				story: 'The Teamberatung topic tour, started from Help → Rundgänge with the team chat switched on for the Träger. The counsellor opens the practice enquiry (never accepts it), switches its team chat on through ⋮ "Weitere Funktionen", asks the team, reads the answer of Alex (Übung), sees who is in the team chat and the team call buttons (simulated), learns how @-mentions notify, and switches the team chat off again with its confirmation. Every write is answered in memory; only the completed progress is written.'
			}
		}
	},
	play: async ({ canvas, step }) => {
		const of = 11;
		const storageBefore = storageSnapshot();
		await step('Start Teamberatung from Help → Rundgänge', async () => {
			const card = (
				await canvas.findByRole(
					'heading',
					{ name: 'Teamberatung' },
					SLOW
				)
			).closest('li')!;
			await clickWhereVisible(
				within(card).getByRole('button', { name: 'Starten' }),
				'Teamberatung · Starten'
			);
		});
		await step('1: Read what the team chat is for', async () => {
			await expectStep(1, of);
			await expect(getPracticeSnapshot().status).toBe('active');
			await next();
		});
		await step('2: Open the practice enquiry', async () => {
			await expectStep(2, of);
			await clickWhereVisible(
				await target('enquiry-list-item'),
				'practice enquiry'
			);
		});
		await step(
			'3: ⋮ → "Team-Chat einschalten" switches it on in memory',
			async () => {
				await expectStep(3, of);
				await target('session-menu-button');
				const kebab = document.querySelector<HTMLElement>(
					'[data-tour-target="session-menu-button"]'
				)!;
				await expect(kebab).toHaveAccessibleName('Weitere Funktionen');
				await clickWhereVisible(kebab, '⋮ Weitere Funktionen');
				await clickWhereVisible(
					await sessionMenuRow('session-menu-team-chat-on'),
					'Team-Chat einschalten'
				);
				await target('team-discussion-panel');
			}
		);
		await step('4: Read that the team chat is team only', async () => {
			await expectStep(4, of);
			await expect(
				within(await tooltip()).queryByText('Zurück')
			).toBeNull();
			await expect(teamPanel()?.textContent).toContain('Nur fürs Team');
			await next();
		});
		await step('5: Ask the team; Alex answers', async () => {
			await expectStep(5, of);
			await sendReply(teamPanel()!, 'Wer kann die Anfrage übernehmen?');
			await waitFor(
				() =>
					expect(teamPanel()?.textContent).toContain(
						'Ich bin heute im Termin'
					),
				SLOW
			);
			await expect(
				document.querySelector('.chatStage__mainPane')?.textContent
			).not.toContain('Wer kann die Anfrage übernehmen?');
		});
		await step('6: Read that accepting closes the team chat', async () => {
			await expectStep(6, of);
			await next();
		});
		await step('7: See who is in the team chat', async () => {
			await expectStep(7, of);
			await target('team-panel-participants');
			await next();
		});
		await step('8: See the team call buttons (simulated)', async () => {
			await expectStep(8, of);
			await target('team-panel-calls');
			await next();
		});
		await step('9: Read how @-mentions notify', async () => {
			await expectStep(9, of);
			await next();
		});
		await step(
			'10: ⋮ → "Team-Chat ausschalten" → "Ausschalten"',
			async () => {
				await expectStep(10, of);
				await clickWhereVisible(
					await target('session-menu-button'),
					'⋮ Weitere Funktionen'
				);
				await clickWhereVisible(
					await sessionMenuRow('session-menu-team-chat-off'),
					'Team-Chat ausschalten'
				);
				await clickWhereVisible(
					await screen.findByRole(
						'button',
						{ name: 'Ausschalten' },
						SLOW
					),
					'Ausschalten'
				);
				await waitFor(
					() =>
						expect(
							document.querySelector(
								'[data-cy="team-chat-closed-banner"]'
							)
						).not.toBeNull(),
					SLOW
				);
			}
		);
		await step(
			`${of}: Finish and return to Help without outbound writes`,
			async () => {
				await expectStep(of, of);
				await expect(
					getPracticeNetworkGuard()?.blockedRequests
				).toEqual([]);
				await next('Fertig');
				await expectExited(canvas, storageBefore);
			}
		);
	}
};

/**
 * Like `clickWhereVisible`, but scrolls the page only when the control is out
 * of view, as a counsellor would. Scrolling it into view would also scroll an
 * overflowing chip row away from the tour's spotlight.
 */
const clickInPlace = async (control: HTMLElement, name: string) => {
	const box = control.getBoundingClientRect();
	if (box.bottom < 0 || box.top > window.innerHeight) {
		control.scrollIntoView({ block: 'center' });
	}
	await waitFor(() => {
		const { left, top, width, height } = control.getBoundingClientRect();
		expect(width * height, `${name} has a size`).toBeGreaterThan(0);
		const x = left + width / 2;
		const y = top + height / 2;
		const hit = document.elementFromPoint(x, y);
		expect(
			hit && control.contains(hit),
			`${name}: the centre (${Math.round(x)}, ${Math.round(y)}) hits ${hit?.outerHTML.slice(0, 160)}`
		).toBe(true);
	}, SLOW);
	await userEvent.click(control);
};

/** An anchor `target` has already waited for. */
const anchorNow = (name: string) =>
	document.querySelector<HTMLElement>(`[data-tour-target="${name}"]`)!;

const handoverCard = async (canvas: ReturnType<typeof within>) =>
	(
		await canvas.findByRole('heading', { name: 'Fälle übergeben' }, SLOW)
	).closest('li')!;

const handoverStepCount = 8;

const startHandover = async (
	canvas: ReturnType<typeof within>,
	action: 'Starten' | 'Nochmal starten' = 'Starten'
) => {
	const card = within(await handoverCard(canvas));
	const button = await card.findByRole('button', { name: action }, SLOW);
	await clickWhereVisible(button, `Fälle übergeben · ${action}`);
	await expectStep(1, handoverStepCount);
	await expect(getPracticeSnapshot().status).toBe('active');
	await nextWhereVisible();
	await expectStep(2, handoverStepCount);
};

const handoverOfferTrigger = async () => {
	await target('case-handover-offer-trigger');
	return screen.getByRole('button', { name: 'Hinzufügen oder übergeben' });
};

const openHandoverOffer = async () => {
	await clickInPlace(
		await handoverOfferTrigger(),
		'Hinzufügen oder übergeben'
	);
	await clickInPlace(
		await screen.findByRole(
			'menuitem',
			{ name: /^Beratung übergeben/ },
			SLOW
		),
		'Beratung übergeben'
	);
};

const selectHandoverRecipient = async (dialog: ReturnType<typeof within>) => {
	const recipient = dialog.getByRole('combobox');
	await userEvent.click(recipient);
	await screen.findByRole('option', { name: /Alex \(Übung\)/ }, SLOW);
	await userEvent.keyboard('{ArrowDown}{Enter}');
	await expect(recipient).toHaveValue('Alex (Übung)');
};

export const HandoverFirstAction: Story = {
	name: 'Fälle übergeben · first action',
	play: async ({ canvas }) => {
		await startHandover(canvas);
		await waitFor(async () => {
			expect(
				within(await tooltip()).getByRole('heading', {
					name: 'Eigene Beratung übergeben'
				})
			).toBeVisible();
		}, SLOW);
		await expectHitTarget(
			await handoverOfferTrigger(),
			'Hinzufügen oder übergeben'
		);
	}
};

const expectSavedUnreadFilterRestored = async () => {
	realReadsAnswerEmpty = true;
	try {
		const mailbox = await waitFor(() => {
			const link = document.querySelector<HTMLElement>(
				'a[href="/sessions/consultant/sessionView"]'
			);
			expect(link).not.toBeNull();
			return link!;
		}, SLOW);
		await clickWhereVisible(mailbox, 'Open the real mailbox');
		await expect(
			await screen.findByRole(
				'button',
				{ name: /^Ungelesen/, pressed: true },
				SLOW
			)
		).toBeVisible();
	} finally {
		realReadsAnswerEmpty = false;
	}
};

export const HandOverCases: Story = {
	name: 'Fälle übergeben · desktop',
	parameters: {
		docs: {
			description: {
				story: 'From Help → Rundgänge, offer the practice case to Alex, then find Alex’s case and request access. The real controls operate on fictional cases, and only the tour progress reaches the server.'
			}
		}
	},
	play: async ({ args, canvas, step, parameters }) => {
		const of = handoverStepCount;
		const storageBefore = storageSnapshot();
		await step('1: Start Fälle übergeben from Help', () =>
			startHandover(canvas)
		);
		await step('2: Offer the case to Alex', async () => {
			await openHandoverOffer();
			const dialog = within(
				await screen.findByTestId('supervisor-dialog', {}, SLOW)
			);
			await selectHandoverRecipient(dialog);
			await userEvent.click(
				within(
					dialog.getByTestId('supervisor-dialog-reason')
				).getByRole('button', { name: 'Geplant abwesend' })
			);
			const confirm = dialog.getByRole('button', {
				name: 'Übergabe anbieten'
			});
			await expect(confirm).toBeDisabled();
			const explanation = dialog.getByRole('textbox', {
				name: /Begründung .*Pflicht/
			});
			await expect(explanation).toBeRequired();
			await userEvent.type(
				explanation,
				'Ich bin nächste Woche im Urlaub.'
			);
			await expect(confirm).toBeEnabled();
			await userEvent.click(confirm);
		});
		await step(
			'3: Confirm the offer is open, then close the dialog',
			async () => {
				await expectStep(3, of);
				const dialog = within(
					await screen.findByTestId(
						'case-handover-state-dialog',
						{},
						SLOW
					)
				);
				await waitFor(
					() =>
						expect(
							dialog.getByRole('button', {
								name: 'Angebot zurückziehen'
							})
						).toBeVisible(),
					SLOW
				);
				await clickInPlace(
					dialog
						.getAllByRole('button', { name: 'Schließen' })
						.at(-1)!,
					'Close handover offer'
				);
				await nextWhereVisible();
			}
		);
		await step('4: Search for Alex and apply the result', async () => {
			await expectStep(4, of);
			if (args.savedUnreadFilter) {
				await expect(
					await screen.findByRole(
						'button',
						{ name: /^Ungelesen/, pressed: false },
						SLOW
					)
				).toBeVisible();
			}
			const search = within(await target('sessions-search'));
			await userEvent.type(
				await search.findByRole('searchbox', {}, SLOW),
				'Alex'
			);
			await clickInPlace(
				await screen.findByRole(
					'button',
					{ name: 'Auswahl bestätigen' },
					SLOW
				),
				'Apply colleague search'
			);
		});
		await step(
			'5: Return from the existing result and select Alex’s case',
			async () => {
				await expectStep(5, of);
				const searchCompletions = () =>
					requestLog.filter(({ stepId }) => stepId === 'search')
						.length;
				await waitFor(() => expect(searchCompletions()).toBe(1), SLOW);
				await nextWhereVisible('Zurück');
				await waitFor(() => expect(searchCompletions()).toBe(2), SLOW);
				await expectStep(5, of);
				const action = within(
					await target('case-handover-request-access')
				);
				await clickInPlace(
					action.getByRole('checkbox', {
						name: 'Fall auswählen'
					}),
					'Select Alex’s case'
				);
			}
		);
		await step('6: Select a reason, explain it and submit', async () => {
			await expectStep(6, of);
			const selectedCase = screen.getByRole('checkbox', {
				name: 'Fall auswählen',
				checked: true
			});
			const card = selectedCase.closest<HTMLElement>(
				'[data-cy="session-list-item"]'
			);
			await expect(card).not.toBeNull();
			await expectOrdinarySessionCard(card!);
			const curtain = within(await target('case-handover-curtain'));

			await clickInPlace(
				await curtain.findByRole(
					'radio',
					{ name: 'Geplant abwesend' },
					SLOW
				),
				'Access request reason'
			);
			await userEvent.type(
				await curtain.findByRole('textbox', {}, SLOW),
				'Ich vertrete Alex in dieser Woche.'
			);
			if (parameters.showAccessForm) return;
			await clickInPlace(
				curtain.getByRole('button', { name: 'Zugriff anfragen' }),
				'Submit access request'
			);
			await expect(
				await screen.findByText('Angefragt', {}, SLOW)
			).toBeVisible();
		});
		if (parameters.showAccessForm) return;
		await step('7: See where to follow the request', async () => {
			await expectStep(7, of);
			await nextWhereVisible();
		});
		await step('8: Complete the exercise and return to Help', async () => {
			await expectStep(8, of);
			await expect(getPracticeNetworkGuard()?.blockedRequests).toEqual(
				[]
			);
			await nextWhereVisible('Fertig');
			await expectExited(canvas, storageBefore);
			await expect(
				requestLog.filter(({ url }) => url.includes('case-handover'))
			).toEqual([]);
			if (args.savedUnreadFilter) await expectSavedUnreadFilterRestored();
		});
	}
};

export const HandOverCasesWithoutSupervision: Story = {
	...HandOverCases,
	name: 'Fälle übergeben without one-on-one supervision · desktop',
	args: { oneOnOneSupervision: false, savedUnreadFilter: true }
};

export const HandOverCasesAccessForm: Story = {
	...HandOverCasesWithoutSupervision,
	name: 'Fälle übergeben · access request form',
	parameters: {
		...HandOverCases.parameters,
		showAccessForm: true
	}
};

export const HandoverPhone: Story = {
	name: 'Fälle übergeben · Erklärung am Handy',
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: async ({ canvas }) => {
		const card = within(await handoverCard(canvas));
		await clickWhereVisible(
			card.getByRole('button', { name: 'Starten' }),
			'Fälle übergeben · Starten'
		);
		await waitFor(async () => {
			expect(
				within(await tooltip()).getByRole('heading', {
					name: 'Übergabe in zwei Richtungen'
				})
			).toBeVisible();
		}, SLOW);
		await expect(getPracticeSnapshot().status).toBe('inactive');
	}
};

export const HandoverTablet: Story = {
	...HandoverPhone,
	name: 'Fälle übergeben · Erklärung am Tablet',
	globals: { viewport: { value: 'tablet820', isRotated: false } }
};

export const HandoverSkipAndReplay: Story = {
	name: 'Fälle übergeben · skip an open offer and replay',
	args: { savedUnreadFilter: true },
	play: async ({ canvas }) => {
		const storageBefore = storageSnapshot();
		await startHandover(canvas);
		await openHandoverOffer();
		const dialog = await screen.findByTestId('supervisor-dialog', {}, SLOW);
		await selectHandoverRecipient(within(dialog));
		const skip = within(await tooltip()).getByRole('button', {
			name: 'Schritt überspringen'
		});
		await expectHitTarget(skip, 'Schritt überspringen');
		await tabTo(skip);
		await userEvent.keyboard('{Enter}');
		await waitFor(() => expect(dialog).not.toBeInTheDocument(), SLOW);
		await expectStep(3, 7);
		await target('sessions-search');
		await nextWhereVisible('Schritt überspringen');
		await expectStep(4, 4);
		await waitFor(async () => {
			expect(
				within(await tooltip()).getByText(/jederzeit erneut starten/)
			).toBeVisible();
		}, SLOW);
		await nextWhereVisible('Fertig');
		await expectExited(canvas, storageBefore);
		await startHandover(canvas, 'Nochmal starten');
		await expect(
			await screen.findByRole(
				'button',
				{ name: /^Ungelesen/, pressed: false },
				SLOW
			)
		).toBeVisible();
		await openHandoverOffer();
		const newOffer = within(
			await screen.findByTestId('supervisor-dialog', {}, SLOW)
		);
		await expect(newOffer.getByRole('combobox')).toHaveValue('');
		await expect(
			newOffer.getByRole('button', { name: 'Übergabe anbieten' })
		).toBeDisabled();
		await clickInPlace(
			within(await tooltip()).getByRole('button', {
				name: 'Rundgang schließen'
			}),
			'Rundgang schließen'
		);
		await expectExited(canvas, storageBefore, 'skipped');
		await expectSavedUnreadFilterRestored();
	}
};

const timelineCards = () =>
	[
		...document.querySelectorAll<HTMLElement>('.notificationsCenter__card')
	].map((card) => ({
		target: card.getAttribute('data-tour-target'),
		unread: !!card.querySelector('.notificationsCenter__cardUnread')
	}));

export const Timeline: Story = {
	name: 'Zeitstrahl · desktop',
	parameters: {
		docs: {
			description: {
				story: 'Starts the Zeitstrahl und Entwürfe tour from Help with the practice area open (FE#2545). The real Zeitstrahl shows practice entries and one unsent practice draft: the newest entry opens and is read, "Alle als gelesen markieren" reads the rest, "Anfrage angenommen" shows its conversation, the "Entwürfe" chip finds the draft, "Chat öffnen" continues it in the practice conversation and it is sent there. Every click is hit-tested at the control centre first. Read states and the draft stay in memory; only the completed progress is written.'
			}
		}
	},
	play: async ({ canvas, step }) => {
		const of = 9;
		const storageBefore = storageSnapshot();
		let practiceStart = 0;
		await step('Start the Zeitstrahl tour from its Help card', async () => {
			const card = (
				await canvas.findByRole(
					'heading',
					{ name: 'Zeitstrahl und Entwürfe' },
					SLOW
				)
			).closest('li')!;
			await clickInPlace(
				within(card).getByRole('button', { name: 'Starten' }),
				'Zeitstrahl und Entwürfe · Starten'
			);
		});
		await step('1: Read that this is an exercise', async () => {
			await expectStep(1, of);
			await expect(getPracticeSnapshot().status).toBe('active');
			practiceStart = requestLog.length;
			await next();
		});
		await step(
			'2: The Zeitstrahl with practice entries and a draft',
			async () => {
				await expectStep(2, of);
				await target('timeline-page');
				await waitFor(
					() =>
						expect(timelineCards()).toEqual([
							{ target: 'timeline-draft-entry', unread: false },
							{ target: null, unread: false },
							{ target: 'timeline-entry', unread: false },
							{ target: null, unread: true }
						]),
					SLOW
				);
				// The newest entry is open: the advice seeker's reply. The
				// message mounts at opacity 0 and fades in, so it is found
				// before it shows. Wait for it to show, not just to exist.
				const reply = await within(
					document.querySelector<HTMLElement>(
						'.notificationsCenter__detail'
					)!
				).findByText(/Vielen Dank für Ihre Antwort/, {}, SLOW);
				await waitFor(() => expect(reply).toBeVisible(), SLOW);
				await next();
			}
		);
		await step('3: Mark all as read', async () => {
			await expectStep(3, of);
			await clickInPlace(
				await target('timeline-mark-all-read'),
				'Alle als gelesen markieren'
			);
			await waitFor(
				() =>
					expect(timelineCards().some(({ unread }) => unread)).toBe(
						false
					),
				SLOW
			);
		});
		await step('4: Open "Anfrage angenommen"', async () => {
			await expectStep(4, of);
			await target('timeline-entry');
			const entry = anchorNow('timeline-entry');
			await clickInPlace(entry, 'Anfrage angenommen');
			await waitFor(
				() =>
					expect(entry.className).toContain(
						'notificationsCenter__card--active'
					),
				SLOW
			);
		});
		await step('5: Filter for drafts', async () => {
			await expectStep(5, of);
			await clickInPlace(
				await target('timeline-chip-drafts'),
				'Entwürfe'
			);
			await waitFor(
				() =>
					expect(timelineCards()).toEqual([
						{ target: 'timeline-draft-entry', unread: false }
					]),
				SLOW
			);
		});
		await step('6: Open the draft entry', async () => {
			await expectStep(6, of);
			await clickInPlace(
				await target('timeline-draft-entry'),
				'draft entry'
			);
		});
		await step('7: "Chat öffnen" continues the draft', async () => {
			await expectStep(7, of);
			await target('timeline-open-action');
			const open = anchorNow('timeline-open-action');
			await expect(open).toHaveTextContent('Chat öffnen');
			await clickInPlace(open, 'Chat öffnen');
		});
		await step('8: Send the continued draft', async () => {
			await expectStep(8, of);
			await target('session-composer');
			const composer = anchorNow('session-composer');
			await waitFor(
				() =>
					expect(composer.textContent).toContain(
						'Gern beantworte ich Ihre Frage zum Ablauf'
					),
				SLOW
			);
			const editor = composer.querySelector<HTMLElement>(
				'.ProseMirror[contenteditable="true"]'
			)!;
			await clickInPlace(editor, 'composer');
			// The caret lands where the click did; the text just grows.
			await userEvent.keyboard(' Bis bald.');
			const send = await waitFor(() => {
				const button = within(
					document.querySelector<HTMLElement>('.chatStage__mainPane')!
				).getByRole('button', { name: 'Nachricht senden' });
				expect(button).toBeEnabled();
				return button;
			}, SLOW);
			await clickInPlace(send, 'Nachricht senden');
		});
		await step(
			`${of}: Finish and return to Help without outbound writes`,
			async () => {
				await expectStep(of, of);
				await expect(
					getPracticeNetworkGuard()?.blockedRequests
				).toEqual([]);
				await next('Fertig');
				await expectExited(canvas, storageBefore);
				// Neither the entries nor the draft reached the network.
				await expect(
					requestLog
						.slice(practiceStart)
						.filter(({ url }) =>
							/\/service\/users\/drafts|notifications/.test(url)
						)
				).toEqual([]);
			}
		);
	}
};
