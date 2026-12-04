import * as React from 'react';
import { useCallback, useContext, useMemo } from 'react';
import { useSetAtom } from 'jotai';
import { TourOverviewCarousel } from './TourOverviewCarousel';
import { frontendTours } from './tourDefinitions';
import { audienceForUser, getAvailableTours } from './tourCatalogue';
import { UserDataContext, useTenant } from '../../globalState';
import { tourLaunchRequestAtom } from './tourLaunchState';
import { versionedTourProgressRepository } from './versionedTourProgressRepository';
import type { TourDefinition } from './types';
import type { TourStartMode } from './TourOverviewCarousel';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useResponsive } from '../../hooks/useResponsive';
import { canUsePractice } from '../../practice/practiceAccess';
import {
	canStartPracticeTourInViewport,
	useBeyondCompactCalendar
} from '../../practice/practiceViewport';
import { PRACTICE_CALENDAR_TOUR_ID } from '../../practice/practiceTourIds';
import { isPracticeTourOffered } from '../../practice/practiceTourOffer';
import {
	practiceSupervisionTour,
	practiceTeamDiscussionTour
} from '../../practice/practiceTours';
import { useCounsellorAgencyFormats } from '../../hooks/useCounsellorAgencyFormats';

/**
 * Topic tours that exist only as practice: Supervision and Teamberatung.
 */
const PRACTICE_ONLY_TOPIC_TOURS: readonly TourDefinition[] = [
	practiceSupervisionTour,
	practiceTeamDiscussionTour
];

/**
 * A practice-only card shows only where the practice area is open to the
 * counsellor and the tenant can offer it (Supervision: one-on-one
 * supervision on; Teamberatung: team chat on); elsewhere it is hidden,
 * as a flow the counsellor can do nothing about.
 */
const withPracticeOnlyTopicTours = (
	tours: TourDefinition[],
	practiceOpen: boolean,
	flags: Parameters<typeof isPracticeTourOffered>[1]
): TourDefinition[] => {
	const offered = practiceOpen
		? PRACTICE_ONLY_TOPIC_TOURS.filter((tour) =>
				isPracticeTourOffered(tour, flags)
			)
		: [];
	if (offered.length === 0) {
		return tours;
	}
	const after = tours.findIndex(
		(tour) => tour.id === 'consultant-case-handover'
	);
	const at = after === -1 ? tours.length : after + 1;
	return [...tours.slice(0, at), ...offered, ...tours.slice(at)];
};

const isPracticeOnlyTopicTour = (tourId: string) =>
	PRACTICE_ONLY_TOPIC_TOURS.some((tour) => tour.id === tourId);

/**
 * Help → Rundgänge: the introduction first (counsellors), then the topic
 * tours of the user's role, from the same catalogue the "?" launcher uses.
 */
export const TourOverviewSection = ({
	embedded = false
}: {
	embedded?: boolean;
}) => {
	const requestTourLaunch = useSetAtom(tourLaunchRequestAtom);
	const { userData } = useContext(UserDataContext);
	const settings = useAppConfig();
	const { untilM: isPhone, fromXL: isWideDesktop } = useResponsive();
	const beyondCompactCalendar = useBeyondCompactCalendar();
	const tenantSettings = useTenant()?.settings;
	const audience = audienceForUser(userData);
	const { agencies: agencyFormats, isLoading: agencyFormatsLoading } =
		useCounsellorAgencyFormats(audience === 'consultant');
	const practiceOpen = canUsePractice(settings, userData);
	const tours = useMemo(() => {
		const flags = { ...tenantSettings };
		return getAvailableTours(
			withPracticeOnlyTopicTours(
				frontendTours.filter(
					(tour) =>
						practiceOpen || tour.id !== PRACTICE_CALENDAR_TOUR_ID
				),
				practiceOpen,
				flags
			),
			audience,
			{
				flags,
				userData,
				agencyFormats,
				agencyFormatsReady: !agencyFormatsLoading
			}
		);
	}, [
		audience,
		practiceOpen,
		tenantSettings,
		userData,
		agencyFormats,
		agencyFormatsLoading
	]);

	// The practice needs the desktop width (as the practice cards): below it
	// the card stays, with the hint instead of a start.
	const unavailableHintKey = useCallback(
		(tour: TourDefinition): string | undefined => {
			if (
				tour.id !== PRACTICE_CALENDAR_TOUR_ID &&
				!PRACTICE_ONLY_TOPIC_TOURS.includes(tour)
			)
				return undefined;
			return canStartPracticeTourInViewport(tour.id, {
				fromL: !isPhone,
				fromXL: isWideDesktop,
				beyondCompactCalendar
			})
				? undefined
				: isPhone
					? 'practice.cards.phoneHint'
					: 'practice.cards.windowHint';
		},
		[isPhone, isWideDesktop, beyondCompactCalendar]
	);

	const loadProgress = useCallback(
		() =>
			versionedTourProgressRepository
				.getProgress()
				.then((items) =>
					items.map((item) =>
						isPracticeOnlyTopicTour(item.tourId) &&
						item.status === 'in_progress'
							? { ...item, status: 'not_started' as const }
							: item
					)
				),
		[]
	);

	const handleStartTour = useCallback(
		(tour: TourDefinition, mode: TourStartMode) => {
			requestTourLaunch({
				tourId: tour.id,
				mode,
				requestedAt: Date.now()
			});
		},
		[requestTourLaunch]
	);

	return (
		<TourOverviewCarousel
			tours={tours}
			embedded={embedded}
			audience={audience ?? 'consultant'}
			loadProgress={loadProgress}
			onStartTour={handleStartTour}
			unavailableHintKey={unavailableHintKey}
		/>
	);
};
