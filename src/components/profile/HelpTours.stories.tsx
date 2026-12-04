import * as React from 'react';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { expectInsideOutline } from '../../../.storybook/outlineAssertions';
import { Profile } from './Profile';
import { HelpToursSection } from './HelpToursSection';
import { NavigationBar } from '../app/NavigationBar';
import { RouterConfigConsultant } from '../app/RouterConfig';
import {
	NavigationStoryProviders,
	storybookSettings
} from '../app/navigationStoryHelpers';
import { Header } from '../header/Header';
import '../app/authenticatedApp.styles.scss';
import '../app/navigation.styles.scss';
import {
	AppConfigContext,
	AUTHORITIES,
	ConsultingTypesContext,
	UserDataContext,
	TenantContext
} from '../../globalState';
import { config } from '../../resources/scripts/config';
import {
	consultantMailCounsellingTour,
	consultantWalkthroughTour
} from '../productTour/tourDefinitions';
import type { ITutorialProgressItem } from '../../api/apiTutorialProgress';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';

type ProgressFixture = (Pick<
	ITutorialProgressItem,
	'tourId' | 'tourVersion' | 'surface' | 'status'
> &
	Pick<Partial<ITutorialProgressItem>, 'completedAt'>)[];

interface StageOptions {
	/** Platform master switch (`settings.enableWalkthrough`). */
	platformTours?: boolean;
	/** The counsellor's own switch (`userData.isWalkThroughEnabled`). */
	ownSwitch?: boolean;
	/** Release flag `releaseToggles.enablePracticeArea` (#1622), off by default. */
	practiceArea?: boolean;
	/** Tenant-level feature gate. */
	supervision?: boolean;
	/** Tenant gate for one-on-one supervision (the Supervision practice case). */
	oneOnOne?: boolean;
	progress?: ProgressFixture;
	/** Render as an advice seeker instead of a counsellor (FE#2340). */
	asker?: boolean;
}

const counsellor = (isWalkThroughEnabled: boolean) => ({
	userId: 'sb-counsellor',
	userName: 'mara.berger',
	firstName: 'Mara',
	lastName: 'Berger',
	displayName: 'Mara Berger',
	email: 'mara.berger@example.org',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	agencies: [],
	languages: ['de'],
	isWalkThroughEnabled,
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
});

const json = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'content-type': 'application/json' }
	});

/**
 * Serves the two calls the Tours area makes — the versioned progress read and
 * the switch PATCH — so the switch round-trips like on Dev. Installed in a
 * layout effect: it runs before the carousel's passive-effect fetch, and the
 * cleanup restores `fetch` even when React abandons a render.
 */
const StubbedToursApi = ({
	options,
	children
}: {
	options: StageOptions;
	children: (
		ownSwitch: boolean,
		reload: () => Promise<unknown>
	) => React.ReactNode;
}) => {
	const [ownSwitch, setOwnSwitch] = useState(!!options.ownSwitch);
	const server = useMemo(() => ({ ownSwitch: !!options.ownSwitch }), []); // eslint-disable-line react-hooks/exhaustive-deps

	useLayoutEffect(() => {
		const realFetch = window.fetch;
		window.fetch = (async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			const url = String(
				typeof input === 'string' || input instanceof URL
					? input
					: input.url
			);
			// fetchData passes a Request, so method and body live on it.
			const request = new Request(input, init);
			if (url.includes('/service/users/tutorials/progress')) {
				return json(options.progress ?? []);
			}
			if (
				url.includes('/service/users/data') &&
				request.method === 'PATCH'
			) {
				const body = JSON.parse((await request.text()) || '{}');
				server.ownSwitch = !!body.walkThroughEnabled;
				return json({});
			}
			return realFetch(input as RequestInfo, init);
		}) as typeof window.fetch;
		return () => {
			window.fetch = realFetch;
		};
	}, []); // eslint-disable-line react-hooks/exhaustive-deps

	const reload = useCallback(async () => {
		setOwnSwitch(server.ownSwitch);
		return null;
	}, [server]);

	return <>{children(ownSwitch, reload)}</>;
};

/**
 * The authenticated app shell as `Routing.tsx` builds it: navigation, header
 * and the profile column. The production SCSS decides the layout by viewport
 * width, so a phone gets the bottom navigation bar and a desktop the rail.
 */
const AppShell = ({ children }: { children: React.ReactNode }) => {
	const routerConfig = useMemo(
		() => RouterConfigConsultant({ ...config, ...storybookSettings }),
		[]
	);
	return (
		<div className="app__wrapper" style={{ height: '100vh' }}>
			<NavigationStoryProviders role="consultant">
				<NavigationBar
					routerConfig={routerConfig}
					onLogout={() => {}}
				/>
			</NavigationStoryProviders>
			<section className="contentWrapper">
				<Header />
				<div className="contentWrapper__content">
					<div className="contentWrapper__profile">{children}</div>
				</div>
			</section>
		</div>
	);
};

const renderStage = (options: StageOptions) => () => (
	<StubbedToursApi options={options}>
		{(ownSwitch, reload) => (
			<AppConfigContext.Provider
				value={{
					...config,
					enableWalkthrough: options.platformTours ?? true,
					releaseToggles: {
						...config.releaseToggles,
						enablePracticeArea: options.practiceArea ?? false
					}
				}}
			>
				<ConsultingTypesContext.Provider
					value={{
						consultingTypes: [],
						setConsultingTypes: () => {}
					}}
				>
					<UserDataContext.Provider
						value={
							{
								userData: options.asker
									? {
											...counsellor(false),
											userId: 'sb-asker',
											grantedAuthorities: [
												AUTHORITIES.ASKER_DEFAULT
											]
										}
									: counsellor(ownSwitch),
								setUserData: () => undefined,
								reloadUserData: reload
							} as never
						}
					>
						<TenantContext.Provider
							value={
								{
									tenant: {
										settings: {
											featureSupervisionEnabled:
												options.supervision ?? true,
											featureSupervisionOneOnOneChatsEnabled:
												options.oneOnOne ?? true
										}
									}
								} as never
							}
						>
							<AppShell>
								<Routes>
									<Route
										path="/profile/*"
										element={<Profile />}
									/>
								</Routes>
							</AppShell>
						</TenantContext.Provider>
					</UserDataContext.Provider>
				</ConsultingTypesContext.Provider>
			</AppConfigContext.Provider>
		)}
	</StubbedToursApi>
);

const SWITCH_NAME = 'Einführung automatisch starten';
const HINT_OFF =
	'Aus: Rundgänge starten nicht von selbst. Sie können sie hier jederzeit starten.';
const HINT_ON =
	'An: Der Einführungsrundgang startet von selbst, bis Sie ihn abgeschlossen oder übersprungen haben. Alle Rundgänge können Sie hier jederzeit starten.';

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

/** Switch, state word and hint have to tell the same story. */
const expectSwitchState = async (canvas: Canvas, on: boolean) => {
	const toggle = await canvas.findByRole('switch', { name: SWITCH_NAME });
	if (on) {
		await expect(toggle).toBeChecked();
	} else {
		await expect(toggle).not.toBeChecked();
	}
	// The "?" launcher switch beside it has its own An/Aus word.
	const preference = within(
		toggle.closest('[data-testid="enable-walkthrough"]') as HTMLElement
	);
	await expect(preference.getByText(on ? 'An' : 'Aus')).toBeVisible();
	await expect(preference.getByText(on ? HINT_ON : HINT_OFF)).toBeVisible();
	await expect(preference.queryByText(on ? HINT_OFF : HINT_ON)).toBeNull();
};

/** On a phone the app's navigation sits as a bar at the bottom edge. */
const expectBottomNavigation = async (canvasElement: HTMLElement) => {
	const nav = canvasElement.querySelector<HTMLElement>(
		'.navigation__wrapper'
	);
	await expect(nav).not.toBeNull();
	await expect(nav).toBeVisible();
	// Only a viewport below the app's 900 px breakpoint lays it out as a bar.
	if (window.innerWidth < 900) {
		const bar = nav!.getBoundingClientRect();
		await expect(Math.round(bar.bottom)).toBeGreaterThanOrEqual(
			window.innerHeight - 1
		);
		await expect(Math.round(bar.width)).toBe(window.innerWidth);
	}
};

const desktop = {
	globals: { viewport: { value: 'desktop1440', isRotated: false } },
	parameters: { router: { initialPath: '/profile/hilfe' } }
};

const phone = (path: string) => ({
	globals: { viewport: { value: 'phone390', isRotated: false } },
	parameters: { router: { initialPath: path } }
});

/**
 * Profile → Help → Tours, wired exactly like the app: the app shell with its
 * navigation (bottom bar on a phone), the real `Profile` page, the real Help
 * routes and the real switch and tour list. Only the two backend calls are
 * stubbed.
 */
const meta = {
	title: 'Organisms/HelpTours',
	component: Profile,
	subcomponents: { HelpToursSection },
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		design: { type: 'figma', url: APP_ORISO_FIGMA_URL },
		docs: {
			description: {
				component:
					'The introduction and practice exercises share one My tours card (#1622). Each counsellor decides whether the introduction starts on its own (#1526). The subordinate switch lives inside My tours under Profile → Help and is **off by default**. Off only stops the automatic start: the manual learning options in the same card stay visible ("disable, don\'t hide"). On, only the introduction starts on its own once per tour version, and not again after it was completed or skipped. The platform switch `enableWalkthrough` still gates everything: off, the Tours area is gone.'
			}
		}
	}
} satisfies Meta<typeof Profile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OffByDefault: Story = {
	name: 'Off (default) · desktop',
	...desktop,
	render: renderStage({ ownSwitch: false }),
	play: async ({ canvas }) => {
		await expectSwitchState(canvas, false);
		const card = canvas
			.getByRole('heading', { name: 'Meine Rundgänge' })
			.closest('section')!;
		await expect(
			within(card).getByRole('switch', { name: SWITCH_NAME })
		).toBeInTheDocument();
		await expect(within(card).getByText(SWITCH_NAME)).toBeVisible();
		await expect(
			await within(card).findByRole('heading', { name: 'Einführung' })
		).toBeVisible();
		// Topic tours are listed below the introduction again (FE#2340).
		await expect(
			await canvas.findByRole('heading', { name: 'Mail-Beratung' })
		).toBeVisible();
		// The introduction stays available by hand while auto-start is off.
		const startButtons = await canvas.findAllByRole('button', {
			name: 'Starten'
		});
		for (const button of startButtons) {
			await expect(button).toBeEnabled();
		}
	}
};

export const SwitchingOn: Story = {
	name: 'Switching on · desktop',
	...desktop,
	render: renderStage({ ownSwitch: false }),
	play: async ({ canvas }) => {
		await expectSwitchState(canvas, false);
		const toggle = await canvas.findByRole('switch', { name: SWITCH_NAME });
		toggle.focus();
		await userEvent.keyboard(' ');
		await waitFor(() =>
			expect(
				canvas.getByRole('switch', { name: SWITCH_NAME })
			).toBeChecked()
		);
		await expectSwitchState(canvas, true);
	}
};

export const On: Story = {
	name: 'On · desktop',
	...desktop,
	render: renderStage({ ownSwitch: true }),
	play: async ({ canvas }) => {
		await expectSwitchState(canvas, true);
	}
};

export const OnWithCompletedTour: Story = {
	name: 'On, intro tour already completed · desktop',
	...desktop,
	render: renderStage({
		ownSwitch: true,
		progress: [
			{
				tourId: consultantWalkthroughTour.id,
				tourVersion: consultantWalkthroughTour.version,
				surface: 'frontend',
				status: 'completed'
			}
		]
	}),
	parameters: {
		...desktop.parameters,
		docs: {
			description: {
				story: 'The completed intro does not start again on its own. The list offers "Nochmal starten" instead.'
			}
		}
	},
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByText('Abgeschlossen')
		).toBeInTheDocument();
		await expect(
			canvas.getByRole('button', { name: 'Nochmal starten' })
		).toBeVisible();
	}
};

export const PlatformSwitchOff: Story = {
	name: 'Platform switch off · desktop',
	...desktop,
	render: renderStage({ platformTours: false, ownSwitch: true }),
	play: async ({ canvas }) => {
		await canvas.findByRole('tab', { name: 'Hilfe' });
		// The navigation has its own Live Chat switch; only ours must be gone.
		await expect(
			canvas.queryByRole('switch', { name: SWITCH_NAME })
		).toBeNull();
		await expect(canvas.queryByText('Meine Rundgänge')).toBeNull();
	}
};

export const PhoneHelpMenu: Story = {
	name: 'Help menu · phone 390',
	...phone('/profile/hilfe'),
	render: renderStage({ ownSwitch: false }),
	play: async ({ canvas, canvasElement }) => {
		const tours = await canvas.findByRole('link', { name: /Rundgänge/ });
		await expect(tours).toBeVisible();
		const videoCall = canvas.getByRole('link', { name: /Video-Call/ });
		await expect(
			tours.compareDocumentPosition(videoCall) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		await expectBottomNavigation(canvasElement);
		tours.focus();
		await userEvent.keyboard('{Enter}');
		await expect(
			await canvas.findByRole('heading', { name: 'Meine Rundgänge' })
		).toBeVisible();
	}
};

export const PhoneOff: Story = {
	name: 'Off (default) · phone 390',
	...phone('/profile/hilfe/rundgaenge'),
	render: renderStage({ ownSwitch: false }),
	play: async ({ canvas, canvasElement }) => {
		await expectSwitchState(canvas, false);
		await expectBottomNavigation(canvasElement);
	}
};

export const PhoneOn: Story = {
	name: 'On · phone 390',
	...phone('/profile/hilfe/rundgaenge'),
	render: renderStage({ ownSwitch: true }),
	play: async ({ canvas, canvasElement }) => {
		await expectSwitchState(canvas, true);
		await expectBottomNavigation(canvasElement);
	}
};

export const PracticeCardsOn: Story = {
	name: 'Practice area on, personal switch off · desktop',
	...desktop,
	parameters: {
		...desktop.parameters,
		docs: {
			description: {
				story: 'With the release flag `enablePracticeArea` on, the practice runs from the tour cards themselves (FE#2545): the Einführung starts as practice with a practice enquiry, Supervision exists only as practice. There are no separate "Übung:" cards any more. Start works with the personal switch off.'
			}
		}
	},
	render: renderStage({ ownSwitch: false, practiceArea: true }),
	play: async ({ canvas }) => {
		await expectSwitchState(canvas, false);
		const card = canvas
			.getByRole('heading', { name: 'Meine Rundgänge' })
			.closest('section')!;
		const learning = within(card);
		// The video-call tour (FE#2342) carries the same title as the
		// Video-Call help card; pick the heading outside the tours card.
		const videoCard = canvas
			.getAllByRole('heading', { name: 'Video-Call' })
			.find((heading) => !card.contains(heading))!
			.closest('section')!;
		await expect(card.getBoundingClientRect().left).toBeLessThan(
			videoCard.getBoundingClientRect().left
		);
		await expect(
			learning.getByRole('switch', { name: SWITCH_NAME })
		).toBeInTheDocument();
		await expect(learning.getByText(SWITCH_NAME)).toBeVisible();
		await expect(
			await learning.findByRole('heading', { name: 'Einführung' })
		).toBeVisible();
		// Topic tours are listed below the introduction again (FE#2340).
		await expect(
			await learning.findByRole('heading', { name: 'Mail-Beratung' })
		).toBeVisible();
		// FE#2545: no practice cards; the Einführung starts from its card.
		await expect(
			learning.queryByRole('button', { name: 'Übung starten' })
		).toBeNull();
		await expect(
			learning.queryByRole('heading', { name: 'Übungsbereich' })
		).toBeNull();
		await expect(
			learning.queryByRole('heading', { name: /^Übung:/ })
		).toBeNull();
		await expect(
			within(
				learning
					.getByRole('heading', { name: 'Einführung' })
					.closest('li')!
			).getByRole('button', { name: 'Starten' })
		).toBeEnabled();
		// FE#2545: Supervision exists only as practice; on the desktop it
		// starts from its topic card.
		const supervision = learning
			.getByRole('heading', { name: 'Supervision' })
			.closest('li')!;
		if (window.innerWidth >= 1200) {
			await expect(
				within(supervision).getByRole('button', { name: 'Starten' })
			).toBeEnabled();
		}
	}
};

export const PracticeCardsPhone: Story = {
	name: 'Practice area on · phone 390',
	...phone('/profile/hilfe/rundgaenge'),
	render: renderStage({ practiceArea: true }),
	play: async ({ canvas, canvasElement }) => {
		await expectSwitchState(canvas, false);
		const card = canvas
			.getByRole('heading', { name: 'Meine Rundgänge' })
			.closest<HTMLElement>('.profile__item')!;
		await expect(
			within(card).getByRole('switch', { name: SWITCH_NAME })
		).toBeInTheDocument();
		await expect(within(card).getByText(SWITCH_NAME)).toBeVisible();
		// FE#2545: no practice cards; the Einführung still starts on a phone
		// (its watch-only rendering runs there).
		await expect(
			within(card).queryByRole('button', { name: 'Übung starten' })
		).toBeNull();
		await expect(
			within(
				within(card)
					.getByRole('heading', { name: 'Einführung' })
					.closest('li')!
			).getByRole('button', { name: 'Starten' })
		).toBeEnabled();
		// FE#2545: Supervision is a topic tour of the list, not a card, and
		// exists only as practice: below its width, a hint and no start.
		const supervision = within(card)
			.getByRole('heading', { name: 'Supervision' })
			.closest('li')!;
		await expect(supervision).toBeVisible();
		if (window.innerWidth < 1200) {
			await expect(
				within(supervision).getByRole('button', { name: 'Starten' })
			).toBeDisabled();
			await expect(
				within(supervision).getByText(
					window.innerWidth < 900
						? 'Bitte üben Sie am Computer.'
						: 'Bitte vergrößern Sie das Browserfenster für diese Übung.'
				)
			).toBeVisible();
		}
		await expectBottomNavigation(canvasElement);
	}
};

export const PracticeSupervisionOff: Story = {
	name: 'One learning card, supervision disabled by tenant',
	...desktop,
	render: renderStage({ practiceArea: true, supervision: false }),
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole('heading', { name: 'Einführung' })
		).toBeVisible();
		await expect(
			canvas.queryByRole('heading', { name: 'Supervision' })
		).toBeNull();
		// Topic tours are listed below the introduction again (FE#2340).
		await expect(
			await canvas.findByRole('heading', { name: 'Mail-Beratung' })
		).toBeVisible();
	}
};

export const PracticeSupervisionOneOnOneOff: Story = {
	name: 'Supervision hidden without one-on-one supervision',
	...desktop,
	parameters: {
		...desktop.parameters,
		docs: {
			description: {
				story: 'FE#2545: the Supervision tour exists only as practice, and its practice case is a one-on-one chat. Where the tenant switched one-on-one supervision off, the card is hidden.'
			}
		}
	},
	render: renderStage({ practiceArea: true, oneOnOne: false }),
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole('heading', { name: 'Einführung' })
		).toBeVisible();
		await expect(
			canvas.queryByRole('heading', { name: 'Supervision' })
		).toBeNull();
	}
};

/** FE#2340: advice seekers get the "?" switch and their own tours only. */
export const AdviceSeeker: Story = {
	name: 'Advice seeker · desktop',
	...desktop,
	render: renderStage({ asker: true }),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole('switch', {
				name: 'Rundgang-Knopf anzeigen'
			})
		).toBeChecked();
		await expect(
			canvas.queryByRole('switch', { name: SWITCH_NAME })
		).toBeNull();
		await expect(
			canvas.queryByRole('heading', { name: 'Einführung' })
		).toBeNull();
		await expect(
			canvas.queryByRole('button', { name: 'Übung starten' })
		).toBeNull();
	}
};

const LAUNCHER_SWITCH = 'Rundgang-Knopf anzeigen';
const AUTO_HIDE =
	'Der Knopf „?“ blendet sich von selbst aus, solange ein Gespräch offen ist, ein Rundgang läuft oder die Anrufleiste zu sehen ist.';
const HIDDEN_KEY = 'oriso.tourLauncher.hidden.sb-counsellor';

/** FE#2545: hidden from the "?" menu; Help is where it comes back. */
export const Hidden: Story = {
	name: '"?" hidden · switch off · desktop',
	...desktop,
	render: renderStage({ ownSwitch: false }),
	beforeEach: () => {
		window.localStorage.setItem(HIDDEN_KEY, 'true');
		return () => window.localStorage.removeItem(HIDDEN_KEY);
	},
	parameters: {
		...desktop.parameters,
		docs: {
			description: {
				story: 'After "Hilfe-Button ausblenden" in the "?" menu the switch here is off. One sentence says when the "?" also hides on its own. The tours stay listed.'
			}
		}
	},
	play: async ({ canvas }) => {
		const toggle = await canvas.findByRole('switch', {
			name: LAUNCHER_SWITCH
		});
		await expect(toggle).not.toBeChecked();
		const preference = within(
			toggle.closest(
				'[data-testid="tour-launcher-switch"]'
			) as HTMLElement
		);
		await expect(preference.getByText(AUTO_HIDE)).toBeVisible();
		await expect(
			await canvas.findByRole('heading', { name: 'Mail-Beratung' })
		).toBeVisible();
		// Switching it on brings the "?" back.
		await userEvent.click(toggle);
		await waitFor(() => expect(toggle).toBeChecked());
		await expect(window.localStorage.getItem(HIDDEN_KEY)).toBeNull();
		await expect(preference.getByText(AUTO_HIDE)).toBeVisible();
	}
};

/** A screenshot state of `Hidden`, without switching back on. */
export const HiddenStill: Story = {
	name: '"?" hidden · switch off (screenshot) · desktop',
	...desktop,
	render: renderStage({ ownSwitch: false }),
	beforeEach: Hidden.beforeEach,
	play: async ({ canvas }) => {
		await expect(
			await canvas.findByRole('switch', { name: LAUNCHER_SWITCH })
		).not.toBeChecked();
		await expect(canvas.getByText(AUTO_HIDE)).toBeVisible();
	}
};

export const CompletedTours: Story = {
	name: 'Completed tours with dates · desktop',
	...desktop,
	render: renderStage({
		ownSwitch: false,
		progress: [
			{
				tourId: consultantWalkthroughTour.id,
				tourVersion: consultantWalkthroughTour.version,
				surface: 'frontend',
				status: 'completed',
				completedAt: '2026-07-07T10:00:00Z'
			},
			{
				tourId: consultantMailCounsellingTour.id,
				tourVersion: consultantMailCounsellingTour.version,
				surface: 'frontend',
				status: 'completed'
			}
		]
	}),
	parameters: {
		...desktop.parameters,
		docs: {
			description: {
				story: 'FE#2545: a completed tour shows a check mark and "Abgeschlossen am <Datum>" (only "Abgeschlossen" without a date from the server), and "Nochmal starten".'
			}
		}
	},
	play: async ({ canvas }) => {
		const dated = await canvas.findByText('Abgeschlossen am 7. Juli 2026');
		await expect(dated).toBeVisible();
		const card = dated.closest('li') as HTMLElement;
		const datedCard = within(card);
		const datedTitle = datedCard.getByRole('heading', {
			name: 'Einführung'
		});
		const restart = datedCard.getByRole('button', {
			name: 'Nochmal starten'
		});
		await expect(
			datedCard.getByTestId('tour-completed-icon')
		).toBeInTheDocument();
		await expect(restart).toBeEnabled();
		await expectInsideOutline(card, restart);
		const undatedTitle = canvas.getByRole('heading', {
			name: 'Mail-Beratung'
		});
		await expect(
			datedTitle.compareDocumentPosition(dated) &
				Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		await expect(datedTitle.getBoundingClientRect().left).toBeCloseTo(
			undatedTitle.getBoundingClientRect().left
		);
		await expectInsideOutline(card, dated);
		const undatedCard = within(undatedTitle.closest('li') as HTMLElement);
		await expect(undatedCard.getByText('Abgeschlossen')).toBeVisible();
		await expect(
			undatedCard.getByTestId('tour-completed-icon')
		).toBeInTheDocument();
	}
};

export const CompletedToursPhone: Story = {
	...CompletedTours,
	...phone('/profile/hilfe/rundgaenge'),
	name: 'Completed tours with dates · phone 390',
	play: async (context) => {
		await CompletedTours.play?.(context);
		const { canvas } = context;
		const completedTitle = canvas.getByRole('heading', {
			name: 'Einführung'
		});
		const pendingTitle = canvas.getByRole('heading', {
			name: 'Fälle übergeben'
		});
		const completedCard = within(completedTitle.closest('li')!);
		const pendingCard = within(pendingTitle.closest('li')!);
		const dated = completedCard.getByText('Abgeschlossen am 7. Juli 2026');
		const completedBadge = dated.closest('.tourOverview__status')!;
		const pendingBadge = pendingCard.getByText('Nicht gestartet');
		const completedTitleBox = completedTitle.getBoundingClientRect();
		const pendingTitleBox = pendingTitle.getBoundingClientRect();
		const completedBox = completedBadge.getBoundingClientRect();
		const pendingBox = pendingBadge.getBoundingClientRect();

		await expect(completedTitleBox.left).toBeCloseTo(pendingTitleBox.left);
		if (completedBox.top >= completedTitleBox.bottom) {
			await expect(completedBox.left).toBeCloseTo(completedTitleBox.left);
		} else {
			await expect(completedBox.left).toBeGreaterThan(
				completedTitleBox.right
			);
		}
		await expect(pendingBox.left).toBeGreaterThan(pendingTitleBox.right);
		await expect(pendingBox.top).toBeCloseTo(pendingTitleBox.top);
		await expect(completedBox.height).toBeCloseTo(pendingBox.height);
		if (window.innerWidth === 390) {
			const labelText = document.createRange();
			labelText.selectNodeContents(dated);
			await expect(labelText.getClientRects()).toHaveLength(1);
		}
		const icon = completedCard.getByTestId('tour-completed-icon');
		const iconBox = icon.getBoundingClientRect();
		const textBox = dated.getBoundingClientRect();
		await expect(
			Math.abs(
				iconBox.top +
					iconBox.height / 2 -
					(textBox.top + textBox.height / 2)
			)
		).toBeLessThan(2);
	}
};
