import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ACTIONS, EVENTS, Joyride, STATUS } from 'react-joyride';
import type { TooltipRenderProps } from 'react-joyride';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import {
	effectivePlacement,
	initialTourRunState,
	mapStepsToJoyride,
	reduceTourCallback,
	resolveTourSteps,
	routeMatches,
	targetWaitMs,
	tourTargetSelector,
	TourCallbackInput,
	TourRunState
} from './tourEngine';
import { subscribeToTourEvent } from './tourEvents';
import {
	emitPracticeEvent,
	PRACTICE_TOUR_EVENTS
} from '../../practice/practiceTourEvents';
import {
	bringTargetIntoView,
	followTargetPosition,
	waitForTarget
} from './targetReadiness';
import type {
	TourDefinition,
	TourEvent,
	TourPlacement,
	TourProgress,
	TourResolveContext,
	TourStep
} from './types';

export interface ProductTourAdapterProps {
	tour: TourDefinition;
	/** All app-level gates passed; the adapter renders nothing when false. */
	active: boolean;
	/** A higher-priority blocking surface (e.g. the 2FA dialog) is visible. */
	paused?: boolean;
	/**
	 * Resolves the `when` conditions of the tour and its steps once, when the
	 * tour mounts. Without it, unset flags apply (everything ON). Hosts that
	 * count steps themselves resolve first and pass the resolved tour.
	 */
	context?: TourResolveContext;
	/** Bounded wait for a step target before it is skipped as missing. */
	targetTimeoutMs?: number;
	onEvent?: (event: TourEvent, step?: TourStep) => void;
	/** Called exactly once when the tour reaches completed or skipped. */
	onTerminalStatus?: (progress: TourProgress) => void | Promise<void>;
	/**
	 * Host setup (e.g. entering practice mode). Runs before the first step is
	 * prepared; the tour starts once it resolves, and never starts if it
	 * rejects.
	 */
	onBeforeStart?: () => void | Promise<void>;
	/**
	 * Host teardown. At most once per mount, after the terminal status was
	 * written, when the tour stops without one, or on unmount. Waits for a
	 * still-pending setup, and never runs when setup never began.
	 */
	onEnd?: () => void;
	tooltipComponent?: React.ComponentType<any>;
}

const DEFAULT_TARGET_TIMEOUT_MS = 4000;

const ACTION_CONTROL_SELECTOR =
	'button:not([disabled]), a[href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** A highlighted wrapper is often not operable; hand focus to its editor/control. */
const focusActionTarget = (step: TourStep | undefined) => {
	if (!step?.advanceOn) return;
	const focusTarget = step.focusTarget;
	if (focusTarget) {
		// Reporting the step can enable its action on the next render.
		const frame = window.requestAnimationFrame(() =>
			document.querySelector<HTMLElement>(focusTarget)?.focus({
				preventScroll: true
			})
		);
		return () => window.cancelAnimationFrame(frame);
	}
	const targetName =
		step.advanceOn.type === 'click'
			? (step.advanceOn.target ?? step.target)
			: step.target;
	if (!targetName) return;
	const anchor = document.querySelector<HTMLElement>(
		tourTargetSelector(targetName)
	);
	if (!anchor) return;
	const control = anchor.matches(ACTION_CONTROL_SELECTOR)
		? anchor
		: (anchor.querySelector<HTMLElement>('[contenteditable="true"]') ??
			anchor.querySelector<HTMLElement>(ACTION_CONTROL_SELECTOR));
	if (!control) return undefined;
	// Late composer autofocus must yield to the action the tour just named.
	// Reuse its existing focus-protection convention for this step only.
	const protectedBefore = control.hasAttribute('data-keeps-focus');
	if (!protectedBefore)
		control.setAttribute('data-keeps-focus', 'tour-action');
	control.focus({ preventScroll: true });
	return () => {
		if (
			!protectedBefore &&
			control.getAttribute('data-keeps-focus') === 'tour-action'
		) {
			control.removeAttribute('data-keeps-focus');
		}
	};
};

/** Set on `<body>` while a tour step shows; see productTour.styles.scss. */
export const TOUR_RUNNING_BODY_CLASS = 'productTour--running';
/** The tooltip's surface colour (`.productTourTooltip` background). */
export const TOUR_TOOLTIP_SURFACE = 'var(--m3-surface, #ffffff)';

export const ProductTourAdapter = ({
	tour,
	active,
	paused = false,
	context,
	targetTimeoutMs = DEFAULT_TARGET_TIMEOUT_MS,
	onEvent,
	onTerminalStatus,
	onBeforeStart,
	onEnd,
	tooltipComponent
}: ProductTourAdapterProps) => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();

	// Joyride starts only after the first step's route and target are ready,
	// so every step follows the same preparation flow.
	const [runState, setRunState] = useState<TourRunState>(initialTourRunState);
	// The index Joyride actually shows; advanced only after route + target
	// for that step are ready.
	const [readyIndex, setReadyIndex] = useState(0);
	// Per-step placement corrections measured against the real target size
	// (a full-viewport target falls back to a centered tooltip).
	const [placementOverrides, setPlacementOverrides] = useState<
		Record<number, TourPlacement | undefined>
	>({});

	// Callback handling reads and writes through this ref so side effects
	// (events, navigation, persistence) never live inside a React state
	// updater, which may replay updaters and duplicate them.
	const runStateRef = useRef<TourRunState>(runState);
	const startedAtRef = useRef<string | undefined>(undefined);
	const terminalReportedRef = useRef(false);
	const prepareTokenRef = useRef(0);
	const mountedRef = useRef(false);
	const actionFocusCleanupRef = useRef<(() => void) | undefined>(undefined);
	const startedPreparingRef = useRef(false);
	// Steps skipped because their target was missing, and the page each shown
	// step was shown on. The counter counts only presentable steps, and Back
	// returns to the step shown before on its own page instead of walking
	// through (and waiting on) skipped ones.
	const skippedRef = useRef<Set<number>>(new Set());
	const hasSkippedActionRef = useRef(false);
	const shownRoutesRef = useRef<Map<number, string>>(new Map());
	// Optional steps found absent at start (`resolveOptionalAtStart`).
	const unavailableRef = useRef<Set<number>>(new Set());
	const locationRef = useRef(location);
	locationRef.current = location;
	const onBeforeStartRef = useRef(onBeforeStart);
	onBeforeStartRef.current = onBeforeStart;
	const onEndRef = useRef(onEnd);
	onEndRef.current = onEnd;
	// `setup` settles (never rejects) once the host setup is over, so a
	// teardown that arrives early can wait for it.
	const hostRef = useRef<{
		began: boolean;
		ended: boolean;
		setup: Promise<void> | null;
	}>({ began: false, ended: false, setup: null });

	const endTour = useCallback(() => {
		const host = hostRef.current;
		if (!host.began || host.ended) {
			return;
		}
		host.ended = true;
		prepareTokenRef.current += 1;
		actionFocusCleanupRef.current?.();
		actionFocusCleanupRef.current = undefined;
		const teardown = () => onEndRef.current?.();
		if (host.setup) {
			host.setup.then(teardown);
		} else {
			teardown();
		}
	}, []);

	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			// StrictMode immediately replays the effect. Only a real unmount
			// leaves the adapter absent at the next microtask.
			queueMicrotask(() => {
				if (!mountedRef.current) endTour();
			});
		};
	}, [endTour]);

	const applyRunState = useCallback((next: TourRunState) => {
		if (!mountedRef.current || hostRef.current.ended) return;
		runStateRef.current = next;
		setRunState(next);
	}, []);

	// Variants are resolved once per tour: a flag flipping mid-run must not
	// change the step count under a running tour.
	const contextRef = useRef(context);
	const steps = useMemo(
		() => resolveTourSteps(tour, contextRef.current),
		[tour]
	);
	const joyrideSteps = useMemo(() => {
		const mapped = mapStepsToJoyride(steps);
		return mapped.map((step, index) =>
			placementOverrides[index]
				? { ...step, placement: placementOverrides[index] }
				: step
		);
	}, [placementOverrides, steps]);

	const emit = useCallback(
		(event: TourEvent, step?: TourStep) => {
			onEvent?.(event, step);
		},
		[onEvent]
	);

	const reportTerminal = useCallback(
		(status: 'completed' | 'skipped', currentStepId?: string) => {
			if (terminalReportedRef.current) {
				return;
			}
			terminalReportedRef.current = true;
			const progress: TourProgress = {
				tourId: tour.id,
				tourVersion: tour.version,
				status,
				currentStepId,
				startedAt: startedAtRef.current,
				completedAt: new Date().toISOString()
			};
			Promise.resolve(onTerminalStatus?.(progress))
				.catch(() => {
					// A failed write must not crash the tour surface; the caller
					// owns retry/reporting semantics.
					terminalReportedRef.current = false;
				})
				// Leave the host's mode only after the write, which a guarded
				// mode may only allow while it is still active.
				.finally(endTour);
		},
		[endTour, onTerminalStatus, tour.id, tour.version]
	);

	/**
	 * Makes step `index` presentable: navigates to its route when needed and
	 * waits (bounded) for its target. A missing target is skipped safely in
	 * the direction of travel; if no presentable step remains the tour closes
	 * without completion — unless only OPTIONAL steps were missing while
	 * moving forward past shown steps, which completes the tour (trailing
	 * optional anchors must not trap a fresh account in `in_progress`).
	 * Guided tours with `requiredTargetPolicy: 'stop'` instead interrupt as
	 * soon as a required action target is missing. Resolves true when ready.
	 */
	const prepareStep = useCallback(
		async (index: number, direction: 1 | -1 = 1): Promise<boolean> => {
			if (!mountedRef.current || hostRef.current.ended) return false;
			actionFocusCleanupRef.current?.();
			actionFocusCleanupRef.current = undefined;
			prepareTokenRef.current += 1;
			const token = prepareTokenRef.current;
			let requiredMissing = false;
			let lastSkipped: TourStep | undefined;
			/* eslint-disable no-await-in-loop, no-continue -- steps are prepared strictly sequentially; a skipped target falls through to the neighboring step */
			for (let i = index; i >= 0 && i < steps.length; i += direction) {
				const step = steps[i];
				// Back stays inside the shown-step history: a step that was
				// never shown must not appear on the way back.
				if (
					unavailableRef.current.has(i) ||
					(direction === -1 && !shownRoutesRef.current.has(i))
				) {
					lastSkipped = step;
					continue;
				}
				let navigated = false;
				const route = step.route ?? shownRoutesRef.current.get(i);
				if (route) {
					const current =
						locationRef.current.pathname +
						locationRef.current.search;
					if (current !== route) {
						navigate(route);
						navigated = true;
					}
				}
				if (step.target) {
					const found = await waitForTarget(
						tourTargetSelector(step.target),
						{
							timeoutMs: targetWaitMs(
								step,
								navigated,
								targetTimeoutMs
							)
						}
					);
					if (
						!mountedRef.current ||
						hostRef.current.ended ||
						prepareTokenRef.current !== token
					) {
						return false;
					}
					if (!found) {
						if (step.optional) {
							emit('optional_step_skipped', step);
						} else {
							requiredMissing = true;
							emit('target_missing', step);
							if (tour.requiredTargetPolicy === 'stop') {
								applyRunState({
									...runStateRef.current,
									run: false
								});
								endTour();
								return false;
							}
						}
						lastSkipped = step;
						skippedRef.current.add(i);
						continue;
					}
					const targetElement = document.querySelector(
						tourTargetSelector(step.target)
					);
					bringTargetIntoView(targetElement);
					const rect = targetElement?.getBoundingClientRect();
					const placement = effectivePlacement(
						step.placement ?? 'bottom',
						rect
							? { width: rect.width, height: rect.height }
							: null,
						{
							width: window.innerWidth,
							height: window.innerHeight
						}
					);
					setPlacementOverrides((prev) =>
						prev[i] === placement
							? prev
							: { ...prev, [i]: placement }
					);
				}
				skippedRef.current.delete(i);
				shownRoutesRef.current.set(
					i,
					route ??
						locationRef.current.pathname +
							locationRef.current.search
				);
				setReadyIndex(i);
				applyRunState({ ...runStateRef.current, stepIndex: i });
				return true;
			}
			/* eslint-enable no-await-in-loop, no-continue */
			// No presentable step left. Moving forward past shown steps over
			// only-optional gaps finishes the tour; anything else closes
			// without recording completion so the tour stays resumable.
			if (direction === 1 && !requiredMissing && index > 0) {
				applyRunState({
					...runStateRef.current,
					run: false,
					status: 'completed'
				});
				emit('tour_completed', lastSkipped);
				reportTerminal('completed', lastSkipped?.id);
				return false;
			}
			applyRunState({ ...runStateRef.current, run: false });
			endTour();
			return false;
		},
		[
			applyRunState,
			emit,
			endTour,
			navigate,
			reportTerminal,
			steps,
			targetTimeoutMs,
			tour.requiredTargetPolicy
		]
	);

	/**
	 * `resolveOptionalAtStart`: once the first step's page is open, gives
	 * each route-less optional target a short wait; the absent ones are
	 * passed over for the whole run.
	 */
	const resolveOptionalSteps = useCallback(async () => {
		const candidates = steps
			.map((step, i) => ({ step, i }))
			.filter(({ step }) => step.optional && !step.route && step.target);
		const found = await Promise.all(
			candidates.map(({ step }) =>
				waitForTarget(tourTargetSelector(step.target), {
					timeoutMs: Math.min(targetTimeoutMs, 1500)
				})
			)
		);
		candidates.forEach(({ step, i }, k) => {
			if (found[k]) return;
			unavailableRef.current.add(i);
			skippedRef.current.add(i);
			emit('optional_step_skipped', step);
		});
	}, [emit, steps, targetTimeoutMs]);

	// Gate the initial run: prepare step 0 (route + target) before Joyride
	// ever positions against the page.
	useEffect(() => {
		if (!active || !steps.length || startedPreparingRef.current) {
			return;
		}
		startedPreparingRef.current = true;
		const start = () => {
			if (!mountedRef.current || hostRef.current.ended) return;
			const prepared0 = prepareStep(0);
			const token = prepareTokenRef.current;
			// Opt-in tours decide their optional steps on the first step's
			// page, before the first card shows, so the total never changes
			// mid-tour. Other tours keep the direct start (same timing).
			const preparation = tour.resolveOptionalAtStart
				? prepared0.then(async (prepared) => {
						if (prepared) await resolveOptionalSteps();
						return prepared;
					})
				: prepared0;
			preparation.then((prepared) => {
				if (
					prepared &&
					mountedRef.current &&
					!hostRef.current.ended &&
					prepareTokenRef.current === token
				) {
					applyRunState({ ...runStateRef.current, run: true });
				}
			});
		};

		// A replacement adapter starts after the old adapter's queued cleanup.
		// StrictMode's same-instance replay keeps this single setup pending.
		queueMicrotask(() => {
			if (!mountedRef.current || hostRef.current.ended) return;
			const host = hostRef.current;
			host.began = true;
			let setup: Promise<void> | undefined;
			try {
				const pending = onBeforeStartRef.current?.();
				setup = pending ? Promise.resolve(pending) : undefined;
			} catch (error) {
				setup = Promise.reject(error);
			}
			if (!setup) {
				start();
				return;
			}
			host.setup = setup.then(
				() => {},
				() => {}
			);
			setup.then(
				() => {
					// Unmounted while setup was pending: teardown is on its way.
					if (mountedRef.current && !host.ended) {
						start();
					}
				},
				// The tour never starts; undo whatever the setup got done.
				endTour
			);
		});
	}, [
		active,
		applyRunState,
		endTour,
		prepareStep,
		resolveOptionalSteps,
		steps.length,
		tour.resolveOptionalAtStart
	]);

	const handleCallback = useCallback(
		(data: TourCallbackInput) => {
			if (!mountedRef.current || hostRef.current.ended) return;
			const stepForIndex = (index: number): TourStep | undefined =>
				steps[index];

			if (data.type === EVENTS.TOOLTIP) {
				actionFocusCleanupRef.current?.();
				actionFocusCleanupRef.current = focusActionTarget(
					stepForIndex(data.index)
				);
			}
			const prev = runStateRef.current;
			const { state, events } = reduceTourCallback(
				prev,
				{
					action: data.action,
					index: data.index,
					status: data.status,
					type: data.type
				},
				steps.length,
				steps,
				tour.requiredTargetPolicy
			);

			events.forEach((event) => {
				if (event === 'tour_started') {
					startedAtRef.current = new Date().toISOString();
				}
				emit(event, stepForIndex(data.index));
			});

			if (state.status === 'completed' && events.length) {
				reportTerminal('completed', stepForIndex(data.index)?.id);
			}
			if (state.status === 'skipped' && events.includes('tour_skipped')) {
				reportTerminal('skipped', stepForIndex(data.index)?.id);
			}

			if (state.run && state.stepIndex !== prev.stepIndex) {
				// Advance asynchronously once route + target are ready; keep
				// showing the previous step until prepared.
				applyRunState({ ...state, stepIndex: prev.stepIndex });
				const backwards = state.stepIndex < prev.stepIndex;
				if (backwards && steps[prev.stepIndex]?.closeDialogOnBack) {
					emitPracticeEvent(PRACTICE_TOUR_EVENTS.stepSkipped);
				}
				const shownBefore = backwards
					? Math.max(
							-1,
							...Array.from(shownRoutesRef.current.keys()).filter(
								(i) => i < prev.stepIndex
							)
						)
					: -1;
				prepareStep(
					shownBefore >= 0 ? shownBefore : state.stepIndex,
					backwards ? -1 : 1
				);
				return;
			}
			applyRunState(state);
			const isTerminal =
				state.status === 'completed' || state.status === 'skipped';
			if (prev.run && !state.run && !isTerminal) {
				// Stopped without a terminal status (e.g. a missing required
				// target): the terminal paths tear down after their write.
				endTour();
			}
		},
		[
			applyRunState,
			emit,
			endTour,
			prepareStep,
			reportTerminal,
			steps,
			tour.requiredTargetPolicy
		]
	);

	// A step with `advanceOn` finishes through the user's own action instead of
	// Next. Whatever fires, it takes the same path as Next (events, progress,
	// completion) and only once per shown step. The callback is read through a
	// ref so a navigation or re-render caused by the very click that fires it
	// cannot re-arm the listeners and drop the advance.
	const handleCallbackRef = useRef(handleCallback);
	handleCallbackRef.current = handleCallback;
	const advancedFromRef = useRef<number | null>(null);
	useEffect(() => {
		advancedFromRef.current = null;
	}, [readyIndex]);

	const advanceFrom = useCallback((index: number) => {
		if (
			advancedFromRef.current === index ||
			runStateRef.current.stepIndex !== index ||
			!runStateRef.current.run
		) {
			return;
		}
		advancedFromRef.current = index;
		handleCallbackRef.current({
			action: ACTIONS.NEXT,
			index,
			status: STATUS.RUNNING,
			type: EVENTS.STEP_AFTER
		});
	}, []);

	const currentStep = steps[readyIndex];
	const currentAdvanceOn = currentStep?.advanceOn;
	const currentTarget = currentStep?.target;
	const listening = runState.run && !paused;

	// Toasts (MUI snackbars, z-index 1400) would otherwise cover the tour
	// card (z-index 53). While a tour step shows, they sit below the tour.
	useEffect(() => {
		if (!listening) {
			return undefined;
		}
		document.body.classList.add(TOUR_RUNNING_BODY_CLASS);
		return () => document.body.classList.remove(TOUR_RUNNING_BODY_CLASS);
	}, [listening]);

	// The spotlight follows its target when a pane around it scrolls
	// sideways or the layout shifts: Joyride re-measures on a window scroll.
	useEffect(() => {
		if (!listening || !currentTarget) {
			return undefined;
		}
		const target = document.querySelector(
			tourTargetSelector(currentTarget)
		);
		if (!target) {
			return undefined;
		}
		return followTargetPosition(target, () =>
			window.dispatchEvent(new Event('scroll'))
		);
	}, [currentTarget, listening, readyIndex]);

	useEffect(() => {
		if (!currentAdvanceOn || !listening) {
			return undefined;
		}
		const index = readyIndex;
		if (currentAdvanceOn.type === 'event') {
			return subscribeToTourEvent(currentAdvanceOn.name, () =>
				advanceFrom(index)
			);
		}
		if (currentAdvanceOn.type === 'target') {
			const selector = tourTargetSelector(currentAdvanceOn.target);
			const advanceWhenPresent = () => {
				if (document.querySelector(selector)) advanceFrom(index);
			};
			const observer = new MutationObserver(advanceWhenPresent);
			observer.observe(document.body, {
				attributeFilter: ['data-tour-target'],
				childList: true,
				subtree: true
			});
			advanceWhenPresent();
			return () => observer.disconnect();
		}
		if (currentAdvanceOn.type !== 'click') {
			return undefined;
		}
		const targetName = currentAdvanceOn.target ?? currentTarget;
		if (!targetName) {
			return undefined;
		}
		const selector = tourTargetSelector(targetName);
		let timer: number | undefined;
		// Capture phase: sees the click even if the target stops propagation.
		const onClick = (event: MouseEvent) => {
			if (
				timer === undefined &&
				event.target instanceof Element &&
				event.target.closest(selector)
			) {
				// A macrotask later, so the target handles its own click before
				// the tour navigates or re-renders around it.
				timer = window.setTimeout(() => advanceFrom(index), 0);
			}
		};
		document.addEventListener('click', onClick, true);
		return () => {
			document.removeEventListener('click', onClick, true);
			window.clearTimeout(timer);
		};
	}, [advanceFrom, currentAdvanceOn, currentTarget, listening, readyIndex]);

	useEffect(() => {
		if (
			listening &&
			currentAdvanceOn?.type === 'route' &&
			// Level-triggered: a step shown on a matching location moves on.
			routeMatches(currentAdvanceOn.path, location)
		) {
			advanceFrom(readyIndex);
		}
	}, [advanceFrom, currentAdvanceOn, listening, location, readyIndex]);

	const skipStep = useCallback(
		(index: number) => {
			const skipTo = steps[index]?.skipTo;
			const next = steps.findIndex(
				({ id }, at) => at > index && id === skipTo
			);
			if (
				next < 0 ||
				advancedFromRef.current === index ||
				runStateRef.current.stepIndex !== index ||
				!runStateRef.current.run
			) {
				return;
			}
			advancedFromRef.current = index;
			hasSkippedActionRef.current = true;
			emitPracticeEvent(PRACTICE_TOUR_EVENTS.stepSkipped);
			steps.slice(index + 1, next).forEach((_, offset) => {
				skippedRef.current.add(index + 1 + offset);
			});
			void prepareStep(next);
		},
		[prepareStep, steps]
	);

	// Joyride hands the tooltip the raw index and the defined step count;
	// skipped steps would make the counter jump ("3 of 7" -> "6 of 7").
	const displayedTooltip = useMemo(() => {
		if (!tooltipComponent) return undefined;
		const Tooltip = tooltipComponent;
		const Displayed = (props: TooltipRenderProps) => {
			const skipped = skippedRef.current;
			const before = Array.from(skipped).filter(
				(i) => i < props.index
			).length;
			return (
				<Tooltip
					{...props}
					index={props.index - before}
					size={Math.max(1, props.size - skipped.size)}
					onSkipStep={() => skipStep(props.index)}
					step={
						hasSkippedActionRef.current && props.isLastStep
							? {
									...props.step,
									content: 'walkthrough.step.finishAfterSkip'
								}
							: props.step
					}
				/>
			);
		};
		return Displayed;
	}, [skipStep, tooltipComponent]);

	if (!active || !steps.length) {
		return null;
	}

	return (
		<Joyride
			steps={joyrideSteps}
			run={runState.run && !paused}
			stepIndex={readyIndex}
			continuous
			onEvent={handleCallback}
			tooltipComponent={displayedTooltip}
			locale={{
				back: translate('walkthrough.step.prev'),
				next: translate('walkthrough.step.next'),
				last: translate('walkthrough.step.done'),
				close: translate('walkthrough.step.done'),
				skip: translate('walkthrough.step.done')
			}}
			// Dark only (productTour.styles.scss): the black scrim barely
			// darkens a dark UI, so the cutout gets a primary ring there.
			styles={{ spotlight: { className: 'productTour__spotlightRing' } }}
			options={{
				skipBeacon: true,
				closeButtonAction: 'skip',
				// The app shell is a fixed-viewport layout; scrolling the
				// window would break it. Targets below the fold are brought
				// into their own pane first (`bringTargetIntoView`).
				skipScroll: true,
				zIndex: 53,
				// Same surface token as `.productTourTooltip`, so the arrow
				// follows the tooltip in dark mode instead of staying white.
				arrowColor: TOUR_TOOLTIP_SURFACE,
				// Guided flows opt out of ESC / overlay-click dismissal so a
				// stray key or click cannot mark the exercise skipped.
				...(tour.dismissible === false && {
					dismissKeyAction: false,
					overlayClickAction: false
				})
			}}
		/>
	);
};
