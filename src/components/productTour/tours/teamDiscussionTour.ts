import type { TourCondition } from '../types';

/**
 * The Teamberatung topic tour runs only as a practice flow
 * (`practiceTeamDiscussionTour`); there is no watch-only explanation, as for
 * Supervision. Its id must be on the UserService progress allowlist
 * (`tutorial.tours.frontend`) before a completion can be stored.
 */
export const TEAM_DISCUSSION_TOUR_ID = 'consultant-team-discussion';
export const TEAM_DISCUSSION_TOUR_VERSION = 1;

/**
 * The team chat of an open enquiry, as the Träger offers it (unset counts as
 * on). The Beratungsstelle's own switch is read where the menu renders.
 */
export const TEAM_DISCUSSION_ON: TourCondition = {
	flag: 'featureTeamDiscussionEnabled'
};
