/**
 * FE#2545: the Einführung. Where practice can run it is a first look around
 * the workspace while a practice enquiry is opened, accepted and answered
 * (it absorbed the old card F1 "Übung: Anfrage annehmen",
 * `consultant-practice-accept`); elsewhere, and for the auto-start, the
 * watch-only Einführung runs under the same id.
 */
export const PRACTICE_INTRO_TOUR_ID = 'consultant-walkthrough';
/** The Mail-Beratung tour handles an incoming enquiry in the practice world. */
export const PRACTICE_MAIL_COUNSELLING_TOUR_ID = 'consultant-mail-counselling';
/**
 * FE#2545: the Supervision topic tour. The id of the old card F2 ("Übung:
 * Supervision hinzufügen"), already on the UserService allowlist; version 2
 * shows it as new. It has no card any more and runs from Help → Rundgänge.
 */
export const PRACTICE_SUPERVISION_TOUR_ID = 'consultant-practice-supervision';
/**
 * FE#2545: the interactive case-handover flow. It absorbs the former
 * supervision practice while the old id remains available for progress
 * migration only.
 */
export const PRACTICE_CASE_HANDOVER_TOUR_ID = 'consultant-case-handover';
/**
 * FE#2545: the Live-Chat topic tour. Where practice is open it runs in the
 * practice world (a practice live chat arrives and is accepted); elsewhere
 * the Help list keeps its explanation tour under the same id.
 */
export const PRACTICE_LIVE_CHAT_TOUR_ID = 'consultant-live-chat';
/**
 * FE#2545: the Gesprächskreis topic tour. Where practice is open the
 * counsellor creates, opens and starts a practice circle; elsewhere the Help
 * list keeps its explanation tour under the same id.
 */
export const PRACTICE_GROUP_CIRCLE_TOUR_ID = 'consultant-group-circle';
/**
 * The Kalender exercise uses the existing progress id. It is offered only
 * where the practice calendar can host appointments and settings safely.
 */
export const PRACTICE_CALENDAR_TOUR_ID = 'consultant-calendar';
/**
 * FE#2545: the Zeitstrahl und Entwürfe topic tour. Where practice is open the
 * counsellor reads, marks and opens practice timeline entries and continues
 * a practice draft; elsewhere the Help list keeps its explanation tour under
 * the same id.
 */
export const PRACTICE_TIMELINE_TOUR_ID = 'consultant-timeline';
/**
 * The Teamberatung topic tour: the counsellor switches the team chat of a
 * practice enquiry on, asks the team, hears back and switches it off. It
 * exists only as practice (no explanation tour), like Supervision.
 */
export const PRACTICE_TEAM_DISCUSSION_TOUR_ID = 'consultant-team-discussion';

/**
 * The Gesprächskreis flow's settings-card step: "Erstellen" in the card
 * waits for the next step, which listens for the create (FE#2545).
 */
export const PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID = 'configure';

/**
 * The same card in edit mode: "Speichern" sits outside the spotlit card and
 * waits for the next step, which listens for the save.
 */
export const PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID = 'edit';

/**
 * The only tour ids the network guard may ever allow a progress write for.
 * Each must also be on the UserService allowlist `tutorial.tours.frontend` in
 * every environment, so adding one is a product decision, not a code change.
 * The topic tours below already are (`TutorialProgressService`).
 */
export const PRACTICE_TOUR_IDS = [
	PRACTICE_INTRO_TOUR_ID,
	PRACTICE_MAIL_COUNSELLING_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID,
	PRACTICE_CASE_HANDOVER_TOUR_ID,
	PRACTICE_LIVE_CHAT_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID,
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_TIMELINE_TOUR_ID,
	PRACTICE_TEAM_DISCUSSION_TOUR_ID
] as const;

export type PracticeTourId = (typeof PRACTICE_TOUR_IDS)[number];

export const isPracticeTourId = (id: unknown): id is PracticeTourId =>
	typeof id === 'string' &&
	(PRACTICE_TOUR_IDS as readonly string[]).includes(id);
