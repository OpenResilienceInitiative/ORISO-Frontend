// @vitest-environment oriso-jsdom
import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createStore, Provider } from 'jotai';
import { Context as ResponsiveContext } from 'react-responsive';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { apiPatchConsultantData } from '../../api';
import { AUTHORITIES, TenantContext, UserDataContext } from '../../globalState';
import {
	frontendTours,
	INTRO_TOUR_VERSION
} from '../productTour/tourDefinitions';
import { tourLaunchRequestAtom } from '../productTour/tourLaunchState';
import { registerTourHostHooks } from '../productTour/tourHostHooks';
import { versionedTourProgressRepository } from '../productTour/versionedTourProgressRepository';
import type { TourDefinition } from '../productTour/types';
import {
	exitPracticeMode,
	getPracticeSnapshot
} from '../../practice/practiceMode';
import { registerPracticeTourHostHooks } from '../../practice/practiceTourHostHooks';
import { PRACTICE_MAIL_COUNSELLING_TOUR_ID } from '../../practice/practiceTourIds';
import { practiceTourProgressAtom } from '../../practice/usePracticeTourProgress';
import { Walkthrough } from './Walkthrough';

/** The watch-only Einführung's steps; its practice has as many, others. */
const WATCH_ONLY_STEP_IDS = [
	'intro',
	'enquiries',
	'my-sessions',
	'search',
	'view',
	'create',
	'archive',
	'calendar',
	'profile'
];
const stepIds = (tour: { steps: { id: string }[] }) =>
	tour.steps.map((step) => step.id);

let adapterProps: any = null;

vi.mock('../productTour/ProductTourAdapter', () => ({
	ProductTourAdapter: (props: any) => {
		adapterProps = props;
		return <div data-testid="product-tour-adapter" />;
	}
}));

vi.mock('../../api', () => ({
	apiPatchConsultantData: vi.fn(() => Promise.resolve())
}));

vi.mock('../productTour/versionedTourProgressRepository', () => ({
	versionedTourProgressRepository: {
		saveProgress: vi.fn(() => Promise.resolve()),
		getProgress: vi.fn(() => Promise.resolve([]))
	}
}));

// The globalState barrel pulls lottie (crashes in jsdom): stub the player.
vi.mock('lottie-react', () => ({ default: () => null }));

const appConfig: {
	enableWalkthrough: boolean;
	releaseToggles?: { enablePracticeArea?: boolean };
} = { enableWalkthrough: true };

vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => appConfig
}));

const renderWalkthrough = (
	userDataOver: Record<string, any> = {},
	launchRequest: any = null,
	tenantSettings?: Record<string, any>,
	width = 1440
) => {
	const reloadUserData = vi.fn();
	const userData = {
		isWalkThroughEnabled: true,
		twoFactorAuth: { isShown: false },
		...userDataOver
	};
	const store = createStore();
	store.set(tourLaunchRequestAtom, launchRequest);
	const utils = render(
		<ResponsiveContext.Provider value={{ width }}>
			<Provider store={store}>
				<UserDataContext.Provider
					value={{ userData, reloadUserData } as any}
				>
					<TenantContext.Provider
						value={
							tenantSettings
								? ({
										tenant: { settings: tenantSettings }
									} as any)
								: null
						}
					>
						<Walkthrough />
					</TenantContext.Provider>
				</UserDataContext.Provider>
			</Provider>
		</ResponsiveContext.Provider>
	);
	return { reloadUserData, store, ...utils };
};

// Lets the async progress read settle before asserting that nothing started.
const flushProgressRead = () => act(async () => {});

afterEach(() => {
	cleanup();
	exitPracticeMode();
	adapterProps = null;
	appConfig.enableWalkthrough = true;
	delete appConfig.releaseToggles;
	vi.clearAllMocks();
});

describe('Walkthrough', () => {
	it('renders nothing when the app config disables the walkthrough', async () => {
		appConfig.enableWalkthrough = false;
		const { queryByTestId } = renderWalkthrough();

		await flushProgressRead();
		expect(queryByTestId('product-tour-adapter')).toBeNull();
		expect(
			versionedTourProgressRepository.getProgress
		).not.toHaveBeenCalled();
	});

	it('ignores a manual start while the app config disables the walkthrough', () => {
		appConfig.enableWalkthrough = false;
		const { queryByTestId } = renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{ tourId: 'consultant-walkthrough', mode: 'start', requestedAt: 10 }
		);

		expect(queryByTestId('product-tour-adapter')).toBeNull();
	});

	it('does not auto-start while the switch is off', async () => {
		renderWalkthrough({ isWalkThroughEnabled: false });

		await flushProgressRead();
		expect(adapterProps).toBeNull();
		expect(
			versionedTourProgressRepository.getProgress
		).not.toHaveBeenCalled();
	});

	it('auto-starts the walkthrough when the switch is on and the current version is not done', async () => {
		vi.mocked(
			versionedTourProgressRepository.getProgress
		).mockResolvedValueOnce([
			{
				tourId: 'consultant-walkthrough',
				tourVersion: 0,
				surface: 'frontend',
				status: 'completed'
			}
		]);
		renderWalkthrough();

		await waitFor(() => expect(adapterProps).not.toBeNull());
		expect(adapterProps.tour.id).toBe('consultant-walkthrough');
		expect(adapterProps.active).toBe(true);
		expect(adapterProps.paused).toBe(false);
	});

	it('reads the progress again when the switch is turned back on', async () => {
		const store = createStore();
		const tree = (isWalkThroughEnabled: boolean) => (
			<Provider store={store}>
				<UserDataContext.Provider
					value={
						{
							userData: {
								isWalkThroughEnabled,
								twoFactorAuth: { isShown: false }
							},
							reloadUserData: vi.fn()
						} as any
					}
				>
					<Walkthrough />
				</UserDataContext.Provider>
			</Provider>
		);
		const { rerender, queryByTestId } = render(tree(true));
		await waitFor(() => expect(adapterProps).not.toBeNull());

		rerender(tree(false));
		await flushProgressRead();
		expect(queryByTestId('product-tour-adapter')).toBeNull();

		// Another session finished the tour while the switch was off.
		vi.mocked(
			versionedTourProgressRepository.getProgress
		).mockResolvedValueOnce([
			{
				tourId: 'consultant-walkthrough',
				tourVersion: INTRO_TOUR_VERSION,
				surface: 'frontend',
				status: 'completed'
			}
		]);
		rerender(tree(true));
		await flushProgressRead();

		expect(
			versionedTourProgressRepository.getProgress
		).toHaveBeenCalledTimes(2);
		expect(queryByTestId('product-tour-adapter')).toBeNull();
	});

	it.each(['completed', 'skipped'])(
		'does not auto-start when the current version is %s',
		async (status) => {
			vi.mocked(
				versionedTourProgressRepository.getProgress
			).mockResolvedValueOnce([
				{
					tourId: 'consultant-walkthrough',
					tourVersion: INTRO_TOUR_VERSION,
					surface: 'frontend',
					status: status as 'completed' | 'skipped'
				}
			]);
			renderWalkthrough();

			await flushProgressRead();
			expect(adapterProps).toBeNull();
		}
	);

	it('does not auto-start when the progress cannot be read', async () => {
		vi.mocked(
			versionedTourProgressRepository.getProgress
		).mockRejectedValueOnce(new Error('network down'));
		renderWalkthrough();

		await flushProgressRead();
		expect(adapterProps).toBeNull();
	});

	it('runs a manual start from the list even when the switch is off', () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{
				tourId: 'consultant-walkthrough',
				mode: 'restart',
				requestedAt: 1
			}
		);

		expect(adapterProps).not.toBeNull();
		expect(adapterProps.active).toBe(true);
	});

	it('pauses the tour while the two-factor-authentication dialog is shown', async () => {
		renderWalkthrough({ twoFactorAuth: { isShown: true } });

		await waitFor(() => expect(adapterProps).not.toBeNull());
		expect(adapterProps.paused).toBe(true);
	});

	it('persists step progress through the versioned api while running', async () => {
		renderWalkthrough();
		await waitFor(() => expect(adapterProps).not.toBeNull());

		adapterProps.onEvent('step_completed', { id: 'enquiries' });

		expect(
			versionedTourProgressRepository.saveProgress
		).toHaveBeenCalledWith({
			tourId: 'consultant-walkthrough',
			tourVersion: INTRO_TOUR_VERSION,
			status: 'in_progress',
			currentStepId: 'enquiries'
		});
	});

	it('skips the step-progress write for the final step so it cannot race the terminal write', async () => {
		renderWalkthrough();
		await waitFor(() => expect(adapterProps).not.toBeNull());

		adapterProps.onEvent('step_completed', { id: 'profile' });

		expect(
			versionedTourProgressRepository.saveProgress
		).not.toHaveBeenCalled();
	});

	it('re-opens the versioned scope when a restart run starts', () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{
				tourId: 'consultant-walkthrough',
				mode: 'restart',
				requestedAt: 2
			}
		);

		adapterProps.onEvent('tour_started', undefined);

		expect(
			versionedTourProgressRepository.saveProgress
		).toHaveBeenCalledWith({
			tourId: 'consultant-walkthrough',
			tourVersion: INTRO_TOUR_VERSION,
			status: 'in_progress'
		});
	});

	it('persists terminal progress and never switches the counsellor off', async () => {
		const { store } = renderWalkthrough();
		await waitFor(() => expect(adapterProps).not.toBeNull());

		await act(() =>
			adapterProps.onTerminalStatus({
				tourId: 'consultant-walkthrough',
				tourVersion: 1,
				status: 'completed'
			})
		);

		expect(
			versionedTourProgressRepository.saveProgress
		).toHaveBeenCalledWith(
			expect.objectContaining({ status: 'completed' })
		);
		expect(apiPatchConsultantData).not.toHaveBeenCalled();
		expect(store.get(tourLaunchRequestAtom)).toBeNull();
	});

	it('does not re-open the auto-run tour after it finished in this session', async () => {
		const { queryByTestId } = renderWalkthrough();
		await waitFor(() => expect(adapterProps).not.toBeNull());

		await act(() =>
			adapterProps.onTerminalStatus({
				tourId: 'consultant-walkthrough',
				tourVersion: 1,
				status: 'skipped'
			})
		);

		expect(queryByTestId('product-tour-adapter')).toBeNull();
	});

	it('hosts the mail-counselling tour when the carousel requests it', () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{
				tourId: 'consultant-mail-counselling',
				mode: 'start',
				requestedAt: 4
			}
		);

		expect(adapterProps).not.toBeNull();
		expect(adapterProps.tour.id).toBe('consultant-mail-counselling');
		expect(adapterProps.active).toBe(true);
	});

	it('prefers the requested tour over the auto-run', () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: true },
			{
				tourId: 'consultant-mail-counselling',
				mode: 'start',
				requestedAt: 5
			}
		);

		expect(adapterProps.tour.id).toBe('consultant-mail-counselling');
	});

	it('persists step progress under the requested tour id', () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{
				tourId: 'consultant-mail-counselling',
				mode: 'start',
				requestedAt: 6
			}
		);

		adapterProps.onEvent('step_completed', { id: 'enquiries' });

		expect(
			versionedTourProgressRepository.saveProgress
		).toHaveBeenCalledWith({
			tourId: 'consultant-mail-counselling',
			tourVersion: 1,
			status: 'in_progress',
			currentStepId: 'enquiries'
		});
	});

	it('never touches the switch for a non-walkthrough tour', async () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: true },
			{
				tourId: 'consultant-mail-counselling',
				mode: 'start',
				requestedAt: 7
			}
		);

		await adapterProps.onTerminalStatus({
			tourId: 'consultant-mail-counselling',
			tourVersion: 1,
			status: 'completed'
		});

		expect(apiPatchConsultantData).not.toHaveBeenCalled();
	});

	it('renders nothing for an unknown requested tour id', () => {
		const { queryByTestId } = renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{ tourId: 'does-not-exist', mode: 'start', requestedAt: 8 }
		);

		expect(queryByTestId('product-tour-adapter')).toBeNull();
	});

	it('does not fall back to the auto-run for an unknown requested tour id', () => {
		const { queryByTestId } = renderWalkthrough(
			{ isWalkThroughEnabled: true },
			{ tourId: 'does-not-exist', mode: 'start', requestedAt: 9 }
		);

		expect(queryByTestId('product-tour-adapter')).toBeNull();
	});

	it('does not touch the switch for manual runs', async () => {
		renderWalkthrough(
			{ isWalkThroughEnabled: false },
			{
				tourId: 'consultant-walkthrough',
				mode: 'restart',
				requestedAt: 3
			}
		);

		await adapterProps.onTerminalStatus({
			tourId: 'consultant-walkthrough',
			tourVersion: INTRO_TOUR_VERSION,
			status: 'skipped'
		});

		expect(apiPatchConsultantData).not.toHaveBeenCalled();
	});

	describe('variants', () => {
		const variantTour: TourDefinition = {
			id: 'variant-tour',
			version: 1,
			surface: 'frontend',
			audiences: ['consultant'],
			titleKey: 't',
			summaryKey: 's',
			steps: [
				{ id: 'a', target: '', titleKey: 'a.t', contentKey: 'a.c' },
				{ id: 'b', target: '', titleKey: 'b.t', contentKey: 'b.c' },
				{
					id: 'team',
					target: '',
					titleKey: 'c.t',
					contentKey: 'c.c',
					when: { flag: 'featureTeamDiscussionEnabled' }
				}
			]
		};
		const request = (requestedAt: number) => ({
			tourId: 'variant-tour',
			mode: 'start',
			requestedAt
		});

		beforeEach(() => {
			frontendTours.push(variantTour);
		});
		afterEach(() => {
			frontendTours.splice(frontendTours.indexOf(variantTour), 1);
		});

		it('hands the adapter the steps the tenant flags leave', () => {
			renderWalkthrough({}, request(20), {
				featureTeamDiscussionEnabled: false
			});

			expect(adapterProps.tour.steps.map((s: any) => s.id)).toEqual([
				'a',
				'b'
			]);
		});

		it('keeps every step for a tenant that never set the flag', () => {
			renderWalkthrough({}, request(21), {});

			expect(adapterProps.tour.steps).toHaveLength(3);
		});

		it('keeps the rest of the definition, e.g. dismissible, on the resolved tour', () => {
			variantTour.dismissible = false;
			try {
				renderWalkthrough({}, request(25), {});

				expect(adapterProps.tour.dismissible).toBe(false);
				expect(adapterProps.tour.id).toBe('variant-tour');
			} finally {
				delete variantTour.dismissible;
			}
		});

		it('works without any tenant loaded', () => {
			renderWalkthrough({}, request(22));

			expect(adapterProps.tour.steps).toHaveLength(3);
		});

		it('treats the last resolved step as the last one for the progress writes', () => {
			renderWalkthrough({}, request(23), {
				featureTeamDiscussionEnabled: false
			});

			adapterProps.onEvent('step_completed', { id: 'b' });
			expect(
				versionedTourProgressRepository.saveProgress
			).not.toHaveBeenCalled();

			adapterProps.onEvent('step_completed', { id: 'a' });
			expect(
				versionedTourProgressRepository.saveProgress
			).toHaveBeenCalledWith(
				expect.objectContaining({
					tourId: 'variant-tour',
					currentStepId: 'a'
				})
			);
		});

		it('renders nothing when the tour-level condition fails', () => {
			variantTour.when = { flag: 'featureSupervisionEnabled' };
			try {
				const { queryByTestId } = renderWalkthrough({}, request(24), {
					featureSupervisionEnabled: false
				});

				expect(queryByTestId('product-tour-adapter')).toBeNull();
			} finally {
				delete variantTour.when;
			}
		});
	});

	describe('host hooks', () => {
		it('passes no hooks for a tour that registered none', () => {
			renderWalkthrough(
				{},
				{
					tourId: 'consultant-walkthrough',
					mode: 'start',
					requestedAt: 30
				}
			);

			expect(adapterProps.onBeforeStart).toBeUndefined();
			expect(adapterProps.onEnd).toBeUndefined();
		});

		it('hands the registered Mail practice setup and teardown to the adapter', async () => {
			appConfig.releaseToggles = { enablePracticeArea: true };
			const setup = vi.fn();
			const teardown = vi.fn();
			const unregister = registerTourHostHooks(
				PRACTICE_MAIL_COUNSELLING_TOUR_ID,
				{ setup, teardown }
			);
			try {
				renderWalkthrough(
					{ grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] },
					{
						tourId: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
						mode: 'start',
						requestedAt: 31
					}
				);

				await adapterProps.onBeforeStart();
				adapterProps.onEnd();

				expect(setup).toHaveBeenCalledTimes(1);
				expect(teardown).toHaveBeenCalledTimes(1);
			} finally {
				unregister();
			}
		});

		it('withholds the Mail practice hooks from the watch-only rendering', () => {
			const unregister = registerTourHostHooks(
				PRACTICE_MAIL_COUNSELLING_TOUR_ID,
				{ setup: vi.fn(), teardown: vi.fn() }
			);
			try {
				renderWalkthrough(
					{ grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT] },
					{
						tourId: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
						mode: 'start',
						requestedAt: 33
					}
				);

				expect(adapterProps.tour.id).toBe(
					PRACTICE_MAIL_COUNSELLING_TOUR_ID
				);
				expect(adapterProps.onBeforeStart).toBeUndefined();
				expect(adapterProps.onEnd).toBeUndefined();
			} finally {
				unregister();
			}
		});

		it('does not hand one tour the hooks of another', () => {
			const unregister = registerTourHostHooks(
				'consultant-mail-counselling',
				{ setup: vi.fn(), teardown: vi.fn() }
			);
			try {
				renderWalkthrough(
					{},
					{
						tourId: 'consultant-walkthrough',
						mode: 'start',
						requestedAt: 32
					}
				);

				expect(adapterProps.onBeforeStart).toBeUndefined();
				expect(adapterProps.onEnd).toBeUndefined();
			} finally {
				unregister();
			}
		});
	});

	describe('practice tours (#1622)', () => {
		const consultant = {
			grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT]
		};
		const accept = (requestedAt = 40) => ({
			tourId: 'consultant-walkthrough',
			mode: 'start',
			requestedAt
		});
		const practiceOn = () => {
			appConfig.releaseToggles = { enablePracticeArea: true };
		};

		it('hosts a requested practice tour with the personal switch off', () => {
			practiceOn();
			renderWalkthrough(
				{ ...consultant, isWalkThroughEnabled: false },
				accept()
			);

			expect(adapterProps.tour.id).toBe('consultant-walkthrough');
			expect(adapterProps.active).toBe(true);
			expect(adapterProps.tour.dismissible).toBe(false);
		});

		const supervision = (requestedAt = 44) => ({
			tourId: 'consultant-practice-supervision',
			mode: 'start',
			requestedAt
		});

		it('ignores a practice-only request while the release flag is off', () => {
			const { queryByTestId } = renderWalkthrough(
				{ ...consultant, isWalkThroughEnabled: false },
				supervision()
			);

			expect(queryByTestId('product-tour-adapter')).toBeNull();
		});

		it('runs the watch-only Einführung, never its practice, while the release flag is off', () => {
			renderWalkthrough(
				{ ...consultant, isWalkThroughEnabled: false },
				accept()
			);

			expect(stepIds(adapterProps.tour)).toEqual(WATCH_ONLY_STEP_IDS);
			expect(adapterProps.onBeforeStart).toBeUndefined();
		});

		it('ignores a practice request while the master switch is off', () => {
			practiceOn();
			appConfig.enableWalkthrough = false;
			const { queryByTestId } = renderWalkthrough(consultant, accept());

			expect(queryByTestId('product-tour-adapter')).toBeNull();
		});

		it('ignores a practice request from anybody but a counsellor', () => {
			practiceOn();
			const { queryByTestId } = renderWalkthrough(
				{ grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
				supervision()
			);

			expect(queryByTestId('product-tour-adapter')).toBeNull();
		});

		it('never hands the Einführung practice to anybody but a counsellor', () => {
			practiceOn();
			renderWalkthrough(
				{ grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT] },
				accept()
			);

			expect(adapterProps?.tour.steps ?? []).not.toContainEqual(
				expect.objectContaining({ id: 'open-enquiry' })
			);
			expect(adapterProps?.onBeforeStart).toBeUndefined();
		});

		it('keeps case handover but removes its supervisor steps when Supervision is off', () => {
			practiceOn();
			renderWalkthrough(
				consultant,
				{
					tourId: 'consultant-case-handover',
					mode: 'start',
					requestedAt: 41
				},
				{ featureSupervisionEnabled: false }
			);

			expect(adapterProps.tour.dismissible).toBe(false);
			expect(stepIds(adapterProps.tour)).toContain('request');
			expect(stepIds(adapterProps.tour)).not.toContain('add-supervisor');
			expect(stepIds(adapterProps.tour)).not.toContain(
				'supervisor-reply'
			);
		});

		it('never auto-runs a practice tour, whatever the flags say: the auto-start is the watch-only Einführung', async () => {
			practiceOn();
			renderWalkthrough({ ...consultant, isWalkThroughEnabled: true });

			await waitFor(() => expect(adapterProps).not.toBeNull());
			expect(adapterProps.tour.id).toBe('consultant-walkthrough');
			expect(adapterProps.tour.version).toBe(INTRO_TOUR_VERSION);
			// The watch-only rendering: no practice steps, no practice hooks.
			expect(adapterProps.tour.dismissible).toBeUndefined();
			expect(stepIds(adapterProps.tour)).toEqual(WATCH_ONLY_STEP_IDS);
			expect(adapterProps.onBeforeStart).toBeUndefined();
		});

		describe('the pointer to the practice on the last watch-only step (FE#2545)', () => {
			const lastContentKey = () =>
				adapterProps.tour.steps[adapterProps.tour.steps.length - 1]
					.contentKey;

			it('points to the practice while the practice area is open, also on a phone', async () => {
				practiceOn();
				renderWalkthrough(
					{ ...consultant, isWalkThroughEnabled: true },
					null,
					undefined,
					390
				);

				await waitFor(() => expect(adapterProps).not.toBeNull());
				expect(stepIds(adapterProps.tour)).toEqual(WATCH_ONLY_STEP_IDS);
				expect(lastContentKey()).toBe(
					'walkthrough.step.6.introWithPractice'
				);
			});

			it('keeps the plain last step while the release flag is off', async () => {
				renderWalkthrough({
					...consultant,
					isWalkThroughEnabled: true
				});

				await waitFor(() => expect(adapterProps).not.toBeNull());
				expect(lastContentKey()).toBe('walkthrough.step.6.intro');
			});

			it('keeps the plain last step for anybody who cannot practise', async () => {
				practiceOn();
				renderWalkthrough({
					grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
					isWalkThroughEnabled: true
				});

				await waitFor(() => expect(adapterProps).not.toBeNull());
				expect(lastContentKey()).toBe('walkthrough.step.6.intro');
			});

			it('leaves the definition itself untouched', async () => {
				practiceOn();
				renderWalkthrough({
					...consultant,
					isWalkThroughEnabled: true
				});

				await waitFor(() => expect(adapterProps).not.toBeNull());
				const profile = frontendTours
					.find((tour) => tour.id === 'consultant-walkthrough')!
					.steps.find((step) => step.id === 'profile')!;
				expect(profile.contentKey).toBe('walkthrough.step.6.intro');
			});
		});

		it('auto-starts the Einführung again for who completed version 1 (shows as new)', async () => {
			vi.mocked(
				versionedTourProgressRepository.getProgress
			).mockResolvedValueOnce([
				{
					tourId: 'consultant-walkthrough',
					tourVersion: 1,
					status: 'completed'
				} as never
			]);
			renderWalkthrough({ ...consultant, isWalkThroughEnabled: true });

			await waitFor(() => expect(adapterProps).not.toBeNull());
			expect(adapterProps.tour.version).toBe(INTRO_TOUR_VERSION);
		});

		it.each([
			{ name: 'the practice area is off', practice: false },
			{ name: 'the window is narrower than the practice', practice: true }
		])(
			'runs the watch-only Einführung on a deliberate start where $name',
			({ practice }) => {
				if (practice) practiceOn();
				renderWalkthrough(
					consultant,
					accept(),
					undefined,
					practice ? 899 : 1440
				);

				expect(adapterProps.tour.id).toBe('consultant-walkthrough');
				expect(stepIds(adapterProps.tour)).toEqual(WATCH_ONLY_STEP_IDS);
				expect(adapterProps.tour.dismissible).toBeUndefined();
				expect(adapterProps.onBeforeStart).toBeUndefined();
			}
		);

		it('hands the adapter the steps of this tenant, so the count matches what the user walks', () => {
			practiceOn();
			renderWalkthrough(consultant, accept(), {
				featureTeamDiscussionEnabled: false
			});

			expect(
				adapterProps.tour.steps.map((s: { id: string }) => s.id)
			).toEqual([
				'intro',
				'enquiries',
				'open-enquiry',
				'accept',
				'reply',
				'answered',
				'my-sessions',
				'archive',
				'done'
			]);
		});

		it('keeps the banner count in step with the tour that runs', async () => {
			practiceOn();
			const { store } = renderWalkthrough(consultant, accept(), {
				featureTeamDiscussionEnabled: false
			});
			await waitFor(() =>
				expect(store.get(practiceTourProgressAtom)).toEqual({
					tourId: 'consultant-walkthrough',
					stepIndex: 0,
					stepCount: 9,
					stepId: 'intro'
				})
			);

			act(() =>
				adapterProps.onEvent('step_viewed', {
					id: 'done',
					target: '',
					titleKey: 't',
					contentKey: 'c'
				})
			);

			expect(store.get(practiceTourProgressAtom)).toEqual({
				tourId: 'consultant-walkthrough',
				stepIndex: 8,
				stepCount: 9,
				stepId: 'done'
			});
		});

		it('forgets the progress when the run ends', async () => {
			practiceOn();
			const { store, unmount } = renderWalkthrough(consultant, accept());
			await waitFor(() =>
				expect(store.get(practiceTourProgressAtom)).not.toBeNull()
			);

			unmount();

			expect(store.get(practiceTourProgressAtom)).toBeNull();
		});

		it('does not feed the practice banner for watch-only Mail', () => {
			const { store } = renderWalkthrough(consultant, {
				tourId: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
				mode: 'start',
				requestedAt: 42
			});

			expect(adapterProps.tour.id).toBe(
				PRACTICE_MAIL_COUNSELLING_TOUR_ID
			);
			expect(store.get(practiceTourProgressAtom)).toBeNull();
		});

		it('feeds the practice banner for Mail practice', () => {
			practiceOn();
			const { store } = renderWalkthrough(consultant, {
				tourId: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
				mode: 'start',
				requestedAt: 43
			});

			expect(store.get(practiceTourProgressAtom)).toEqual({
				tourId: PRACTICE_MAIL_COUNSELLING_TOUR_ID,
				stepIndex: 0,
				stepCount: 4,
				stepId: 'open'
			});
		});

		it('persists progress under the practice tour id', async () => {
			practiceOn();
			const { store } = renderWalkthrough(consultant, accept());

			adapterProps.onEvent('step_completed', { id: 'enquiries' });
			await act(() =>
				adapterProps.onTerminalStatus({
					tourId: 'consultant-walkthrough',
					tourVersion: INTRO_TOUR_VERSION,
					status: 'completed'
				})
			);

			expect(
				versionedTourProgressRepository.saveProgress
			).toHaveBeenCalledWith({
				tourId: 'consultant-walkthrough',
				tourVersion: INTRO_TOUR_VERSION,
				status: 'in_progress',
				currentStepId: 'enquiries'
			});
			expect(
				versionedTourProgressRepository.saveProgress
			).toHaveBeenCalledWith(
				expect.objectContaining({
					tourId: 'consultant-walkthrough',
					status: 'completed'
				})
			);
			expect(store.get(tourLaunchRequestAtom)).toBeNull();
		});

		describe('with the practice host hooks registered', () => {
			it('enters practice mode for the tour before it starts and leaves it when it ends', async () => {
				practiceOn();
				const unregister = registerPracticeTourHostHooks();
				try {
					renderWalkthrough(consultant, accept());

					await adapterProps.onBeforeStart();
					expect(getPracticeSnapshot().session?.tourId).toBe(
						'consultant-walkthrough'
					);

					adapterProps.onEnd();
					expect(getPracticeSnapshot().status).toBe('closing');
					await act(
						() =>
							new Promise<void>((resolve) =>
								setTimeout(resolve, 0)
							)
					);
					expect(getPracticeSnapshot().status).toBe('inactive');
				} finally {
					unregister();
				}
			});

			it('hands the case-handover tour its own session', async () => {
				practiceOn();
				const unregister = registerPracticeTourHostHooks();
				try {
					renderWalkthrough(consultant, {
						tourId: 'consultant-case-handover',
						mode: 'start',
						requestedAt: 43
					});

					await adapterProps.onBeforeStart();

					expect(getPracticeSnapshot().session?.tourId).toBe(
						'consultant-case-handover'
					);
				} finally {
					unregister();
				}
			});
		});
	});
});
