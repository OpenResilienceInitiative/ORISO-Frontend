import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import {
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext,
	useTenant
} from '../../globalState';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useResponsive } from '../../hooks/useResponsive';
import {
	canStartPracticeTourInViewport,
	useBeyondCompactCalendar
} from '../../practice/practiceViewport';
import { ProductTourAdapter } from '../productTour/ProductTourAdapter';
import { ProductTourTooltip } from '../productTour/ProductTourTooltip';
import {
	consultantWalkthroughTour,
	frontendTours,
	INTRO_PRACTICE_POINTER_CONTENT_KEY
} from '../productTour/tourDefinitions';
import {
	activeTourIdAtom,
	tourLaunchRequestAtom
} from '../productTour/tourLaunchState';
import { resolveTourSteps } from '../productTour/tourEngine';
import { getTourHostHooks } from '../productTour/tourHostHooks';
import { versionedTourProgressRepository } from '../productTour/versionedTourProgressRepository';
import type {
	TourDefinition,
	TourEvent,
	TourProgress,
	TourStep
} from '../productTour/types';
import type { ITutorialProgressItem } from '../../api/apiTutorialProgress';
import { canUsePractice } from '../../practice/practiceAccess';
import { getPracticeSnapshot } from '../../practice/practiceMode';
import { useCounsellorAgencyFormats } from '../../hooks/useCounsellorAgencyFormats';
import {
	isPracticeTourId,
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID
} from '../../practice/practiceTourIds';
import { isGroupCircleTourAvailable } from '../productTour/tours/groupCircleTour';
import { useDirectLinksAvailability } from '../directLinks/useDirectLinksAllowed';
import { directInviteFlagsFor } from '../conversationCreate/directLink/directLinkAvailability';
import { isPracticeTourOffered } from '../../practice/practiceTourOffer';
import { practiceHostedTours } from '../../practice/practiceTours';
import { usePracticeTourProgressReporter } from '../../practice/usePracticeTourProgress';

type AutoRunState = 'unknown' | 'due' | 'not_due';

const enterCalendarPractice = async () => {
	await getTourHostHooks(PRACTICE_CALENDAR_TOUR_ID)?.setup?.();
	const practice = getPracticeSnapshot();
	if (
		practice.status !== 'active' ||
		practice.session.tourId !== PRACTICE_CALENDAR_TOUR_ID
	) {
		throw new Error('Calendar exercise requires its practice sandbox');
	}
};

const isCurrentVersionFinished = (
	items: Pick<ITutorialProgressItem, 'tourId' | 'tourVersion' | 'status'>[],
	tour: TourDefinition
): boolean =>
	items.some(
		(item) =>
			item.tourId === tour.id &&
			item.tourVersion === tour.version &&
			(item.status === 'completed' || item.status === 'skipped')
	);

/**
 * FE#2545: the watch-only Einführung ends with a pointer to its practice
 * where the practice area is open to this counsellor, also on a phone ("on a
 * computer, …"). Only the last step's text changes; the step count stays.
 */
const withPracticePointer = (
	steps: TourStep[],
	pointToPractice: boolean
): TourStep[] =>
	pointToPractice && steps.length
		? [
				...steps.slice(0, -1),
				{
					...steps[steps.length - 1],
					contentKey: INTRO_PRACTICE_POINTER_CONTENT_KEY
				}
			]
		: steps;

/**
 * Frontend tour host. Renders whichever tour the Help → Tours list requested;
 * without a request, it auto-starts the consultant walkthrough only while the
 * counsellor's own switch is on and the current tour version is neither
 * completed nor skipped (#1526).
 */
export const Walkthrough = () => {
	const settings = useAppConfig();
	const viewport = {
		...useResponsive(),
		// The calendar's own breakpoint: compact up to and including it.
		beyondCompactCalendar: useBeyondCompactCalendar()
	};
	const { userData } = useContext(UserDataContext);
	const [launchRequest, setLaunchRequest] = useAtom(tourLaunchRequestAtom);
	const [autoRunState, setAutoRunState] = useState<AutoRunState>('unknown');
	const [renderingChoice, setRenderingChoice] = useState<{
		request: NonNullable<typeof launchRequest>;
		practice: boolean;
	} | null>(null);
	const choiceIsCurrent =
		!!launchRequest && renderingChoice?.request === launchRequest;

	const tenantSettings = useTenant()?.settings;
	// A practice rendering is hosted only by deliberate request, and only
	// where the practice area is open to this counsellor and the window fits;
	// the auto-run below stays hard-wired to the watch-only Einführung, so
	// practice mode never starts on its own (first-login dialogs keep their
	// writes). A tour with a practice rendering (the Einführung and topic
	// tours, FE#2545) runs its watch-only rendering elsewhere; one that exists
	// only as practice (Supervision) runs nothing elsewhere.
	const practiceOpenFor = (tourId: string) =>
		canUsePractice(settings, userData) &&
		canStartPracticeTourInViewport(tourId, viewport);
	const resolvesCircleFormats =
		launchRequest?.tourId === PRACTICE_GROUP_CIRCLE_TOUR_ID &&
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		practiceOpenFor(PRACTICE_GROUP_CIRCLE_TOUR_ID);
	const circleFormats = useCounsellorAgencyFormats(resolvesCircleFormats);
	const awaitsCircleFormats =
		resolvesCircleFormats && !choiceIsCurrent && circleFormats.isLoading;
	const circlePracticeDenied =
		resolvesCircleFormats &&
		!awaitsCircleFormats &&
		!(choiceIsCurrent && renderingChoice?.practice) &&
		!isGroupCircleTourAvailable({
			flags: { ...tenantSettings },
			agencyFormats: circleFormats.agencies,
			agencyFormatsReady: !circleFormats.isLoading
		});
	const practiceCandidate =
		launchRequest &&
		practiceOpenFor(launchRequest.tourId) &&
		!awaitsCircleFormats
			? practiceHostedTours.find(
					(tour) =>
						tour.id === launchRequest.tourId &&
						// A topic tour whose practice this tenant cannot offer
						// (Supervision without one-on-one supervision, FE#2545)
						// never runs as an empty practice.
						isPracticeTourOffered(tour, { ...tenantSettings }) &&
						(tour.id !== PRACTICE_GROUP_CIRCLE_TOUR_ID ||
							!circlePracticeDenied)
				)
			: undefined;
	// The rendering (practice or explanation) is chosen once per launch
	// request and then kept: widening the window during an explanation does
	// not swap in a practice run, and narrowing it during practice ends the
	// run (below) instead of swapping in the explanation, like the card
	// flows. Widening again does not restart it from the stale request.
	useEffect(() => {
		if (launchRequest && !choiceIsCurrent && !awaitsCircleFormats) {
			setRenderingChoice({
				request: launchRequest,
				practice: !!practiceCandidate
			});
		}
	}, [
		launchRequest,
		choiceIsCurrent,
		practiceCandidate,
		awaitsCircleFormats
	]);
	const choosesPractice =
		choiceIsCurrent && renderingChoice
			? renderingChoice.practice
			: !!practiceCandidate;
	const practiceTour = choosesPractice ? practiceCandidate : undefined;
	const lostPracticeRun =
		!!launchRequest && choosesPractice && !practiceCandidate;
	// The Kalender tour's Terminlink step follows what the calendar offers:
	// the media "Direkteinladung erlauben" leaves this counsellor, agency
	// restrictions included (`useDirectLinkMedia` in `CalendarPageWired`).
	// The run waits for that answer once per launch request; a later refresh
	// (the calendar's own) does not interrupt it.
	const resolvesInviteMedia =
		launchRequest?.tourId === PRACTICE_CALENDAR_TOUR_ID &&
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData);
	const inviteMedia = useDirectLinksAvailability(resolvesInviteMedia);
	const [inviteMediaSeenFor, setInviteMediaSeenFor] =
		useState<typeof launchRequest>(null);
	// Remembered during render (React's "adjust state on prop change"), so
	// the run does not wait one extra commit for an effect.
	if (
		resolvesInviteMedia &&
		inviteMedia.ready &&
		inviteMediaSeenFor !== launchRequest
	) {
		setInviteMediaSeenFor(launchRequest);
	}
	const awaitsInviteMedia =
		resolvesInviteMedia &&
		!inviteMedia.ready &&
		inviteMediaSeenFor !== launchRequest;
	// Calendar is always an exercise. An old request, a replay or a narrow
	// window must never turn it into instructions over live calendar records.
	const practiceOnlyRequest =
		!!launchRequest &&
		(launchRequest.tourId === PRACTICE_CALENDAR_TOUR_ID ||
			(isPracticeTourId(launchRequest.tourId) &&
				!frontendTours.some(
					(tour) => tour.id === launchRequest.tourId
				)));
	const requestedTour =
		launchRequest &&
		!lostPracticeRun &&
		!awaitsInviteMedia &&
		!awaitsCircleFormats &&
		!circlePracticeDenied
			? (practiceTour ??
				(practiceOnlyRequest
					? undefined
					: frontendTours.find(
							(tour) => tour.id === launchRequest.tourId
						)))
			: undefined;
	const unavailablePracticeRequest =
		lostPracticeRun ||
		circlePracticeDenied ||
		(practiceOnlyRequest && !practiceCandidate);
	useEffect(() => {
		if (unavailablePracticeRequest) {
			// Resizing may end an active practice run. Widening the window
			// requires a fresh, deliberate Start instead of replaying its request.
			setLaunchRequest(null);
		}
	}, [unavailablePracticeRequest, setLaunchRequest]);
	// Auto-run only when nothing was requested at all: a stale or unknown
	// request must not fall back to starting an unrelated tour.
	const switchIsOn =
		!!settings.enableWalkthrough && !!userData.isWalkThroughEnabled;
	const wantsAutoRun = switchIsOn && !launchRequest;

	// Progress can change in another session while the switch is off, so
	// turning it back on must read it again instead of reusing the old verdict.
	useEffect(() => {
		if (!switchIsOn) {
			setAutoRunState('unknown');
		}
	}, [switchIsOn]);

	useEffect(() => {
		if (!wantsAutoRun || autoRunState !== 'unknown') {
			return;
		}
		let cancelled = false;
		versionedTourProgressRepository
			.getProgress()
			.then((items) => {
				if (!cancelled) {
					setAutoRunState(
						isCurrentVersionFinished(
							items ?? [],
							consultantWalkthroughTour
						)
							? 'not_due'
							: 'due'
					);
				}
			})
			// Unknown progress must not re-open a tour the user already
			// finished; the list still starts it by hand.
			.catch(() => !cancelled && setAutoRunState('not_due'));
		return () => {
			cancelled = true;
		};
	}, [wantsAutoRun, autoRunState]);

	const isAutoRun = wantsAutoRun && autoRunState === 'due';
	const activeTour =
		requestedTour ?? (isAutoRun ? consultantWalkthroughTour : undefined);
	// Only a practice rendering enters the practice world; the explanation
	// tour under the same id stays on the real page.
	const isPracticeRun = !!activeTour && activeTour === practiceTour;

	// Variants resolve once per run, so the adapter, its reducer and the
	// last-step check below all count the same steps.
	// The rendering is part of the run: a practice run that loses its
	// viewport ends (teardown on unmount) instead of morphing in place.
	const runKey = `${activeTour?.id}-${isPracticeRun ? 'practice' : 'plain'}-${launchRequest?.requestedAt ?? 'auto'}`;
	const resolvedRunRef = useRef<{
		key: string;
		tour: TourDefinition;
	} | null>(null);
	if (!activeTour) {
		resolvedRunRef.current = null;
	} else if (resolvedRunRef.current?.key !== runKey) {
		resolvedRunRef.current = {
			key: runKey,
			tour: {
				...activeTour,
				// A practice tour the Träger switched off (Supervision) has
				// no steps, so nothing starts; no mid-run flip changes that.
				steps:
					isPracticeRun &&
					!isPracticeTourOffered(activeTour, { ...tenantSettings })
						? []
						: withPracticePointer(
								resolveTourSteps(activeTour, {
									flags: {
										...tenantSettings,
										...(resolvesInviteMedia &&
											directInviteFlagsFor(
												inviteMedia.media
											))
									}
								}),
								activeTour === consultantWalkthroughTour &&
									canUsePractice(settings, userData)
							)
			}
		};
	}
	const runTour = activeTour ? resolvedRunRef.current?.tour : undefined;

	const lastStepId = runTour?.steps[runTour.steps.length - 1]?.id;

	// Tells the "?" launcher that a tour is on screen. Only a run that can
	// actually show (switch on, steps left) counts.
	const setActiveTourId = useSetAtom(activeTourIdAtom);
	const shownTourId =
		settings.enableWalkthrough && runTour?.steps.length ? runTour.id : null;
	useEffect(() => {
		setActiveTourId(shownTourId);
		return () => setActiveTourId(null);
	}, [shownTourId, setActiveTourId]);

	// Feeds the practice step progress; inert for the ordinary tours.
	const reportPracticeProgress = usePracticeTourProgressReporter(
		isPracticeRun ? runTour : undefined
	);

	const persistStepProgress = useCallback(
		(event: TourEvent, step?: TourStep) => {
			if (!runTour) {
				return;
			}
			reportPracticeProgress(event, step);
			if (event === 'step_completed' && step && step.id !== lastStepId) {
				// Fire-and-forget: step progress powers the carousel's
				// continue state but must never block the tour.
				versionedTourProgressRepository
					.saveProgress({
						tourId: runTour.id,
						tourVersion: runTour.version,
						status: 'in_progress',
						currentStepId: step.id
					})
					.catch(() => {});
			}
			if (event === 'tour_started' && launchRequest?.mode === 'restart') {
				// A restart of a terminal tour re-opens the versioned scope.
				versionedTourProgressRepository
					.saveProgress({
						tourId: runTour.id,
						tourVersion: runTour.version,
						status: 'in_progress'
					})
					.catch(() => {});
			}
		},
		[runTour, lastStepId, launchRequest?.mode, reportPracticeProgress]
	);

	const handleTerminalStatus = useCallback(
		async (progress: TourProgress) => {
			try {
				await versionedTourProgressRepository.saveProgress(progress);
			} finally {
				if (progress.tourId === consultantWalkthroughTour.id) {
					setAutoRunState('not_due');
				}
				setLaunchRequest(null);
			}
		},
		[setLaunchRequest, setAutoRunState]
	);

	if (!settings.enableWalkthrough || !runTour || !runTour.steps.length) {
		return null;
	}

	// The explanation rendering of a tour that also has a practice one must
	// not enter practice mode; every other run gets its registered hooks.
	const hostHooks =
		isPracticeRun ||
		!practiceHostedTours.some((tour) => tour.id === runTour.id)
			? getTourHostHooks(runTour.id)
			: undefined;

	return (
		<ProductTourAdapter
			key={runKey}
			tour={runTour}
			active={true}
			paused={!!userData.twoFactorAuth?.isShown}
			tooltipComponent={ProductTourTooltip}
			onEvent={persistStepProgress}
			onTerminalStatus={handleTerminalStatus}
			onBeforeStart={
				launchRequest?.tourId === PRACTICE_CALENDAR_TOUR_ID
					? enterCalendarPractice
					: hostHooks?.setup
			}
			onEnd={hostHooks?.teardown}
		/>
	);
};
