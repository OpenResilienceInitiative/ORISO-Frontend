import { useMediaQuery } from 'react-responsive';
import { COMPACT_MAX_WIDTH } from '../components/calendar/calendarViews';
import {
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_CASE_HANDOVER_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID
} from './practiceTourIds';

/** Match the calendar's own layout rather than the app navigation breakpoint. */
export const useBeyondCompactCalendar = () =>
	useMediaQuery({ minWidth: COMPACT_MAX_WIDTH + 1 });

/**
 * The real accept controls use fromL; the supervisor plus uses fromXL. The
 * calendar keeps its compact layout up to `COMPACT_MAX_WIDTH` (960 px), and
 * that layout has no "Als Nächstes" list for the cancel step: its practice
 * flow needs `beyondCompactCalendar` (unset counts as compact).
 */
export const canStartPracticeTourInViewport = (
	tourId: string,
	{
		fromL,
		fromXL,
		beyondCompactCalendar = false
	}: { fromL: boolean; fromXL: boolean; beyondCompactCalendar?: boolean }
): boolean =>
	fromL &&
	(![PRACTICE_CASE_HANDOVER_TOUR_ID, PRACTICE_SUPERVISION_TOUR_ID].includes(
		tourId
	) ||
		fromXL) &&
	(tourId !== PRACTICE_CALENDAR_TOUR_ID || beyondCompactCalendar);
