/** Flow F1: accept an enquiry and answer it. */
export const PRACTICE_ACCEPT_TOUR_ID = 'consultant-practice-accept';
/**
 * FE#2545: the Supervision topic tour. The id of the old card F2 ("Übung:
 * Supervision hinzufügen"), already on the UserService allowlist, kept so old
 * completions count; it has no card any more and runs from Help → Rundgänge.
 */
export const PRACTICE_SUPERVISION_TOUR_ID = 'consultant-practice-supervision';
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
 * FE#2545: the Kalender topic tour. Where practice is open the counsellor
 * enters appointments, a Terminlink, a Sperrzeit and automatic confirmation
 * in a practice calendar; elsewhere the Help list keeps its explanation tour
 * under the same id.
 */
export const PRACTICE_CALENDAR_TOUR_ID = 'consultant-calendar';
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

/** The flows with a practice card of their own (Help → Meine Rundgänge). */
export const PRACTICE_CARD_TOUR_IDS = [PRACTICE_ACCEPT_TOUR_ID] as const;

/**
 * The only tour ids the network guard may ever allow a progress write for.
 * Each must also be on the UserService allowlist `tutorial.tours.frontend` in
 * every environment, so adding one is a product decision, not a code change.
 * The topic tours below already are (`TutorialProgressService`).
 */
export const PRACTICE_TOUR_IDS = [
	PRACTICE_ACCEPT_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID,
	PRACTICE_LIVE_CHAT_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID,
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_TEAM_DISCUSSION_TOUR_ID
] as const;

export type PracticeTourId = (typeof PRACTICE_TOUR_IDS)[number];
export type PracticeCardTourId = (typeof PRACTICE_CARD_TOUR_IDS)[number];

export const isPracticeTourId = (id: unknown): id is PracticeTourId =>
	typeof id === 'string' &&
	(PRACTICE_TOUR_IDS as readonly string[]).includes(id);

/** A flow that is started only from its own practice card. */
export const isPracticeCardTourId = (id: unknown): id is PracticeCardTourId =>
	typeof id === 'string' &&
	(PRACTICE_CARD_TOUR_IDS as readonly string[]).includes(id);
