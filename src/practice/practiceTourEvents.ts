import { emitTourEvent } from '../components/productTour/tourEvents';

/**
 * Events the practice tours wait for (`advanceOn: { type: 'event' }`). The
 * fake backend and the script engine emit them when the counsellor's own
 * action succeeded in practice mode.
 */
export const PRACTICE_TOUR_EVENTS = {
	/** Discard open practice dialogs before moving to the next independent step. */
	stepSkipped: 'practice:step-skipped',
	teamMessageSent: 'practice:team-message-sent',
	messageSent: 'practice:message-sent',
	supervisorAdded: 'practice:supervisor-added',
	/** "Bin verfügbar" switched on in practice (FE#2545); never the real state. */
	liveChatAvailable: 'practice:live-chat-available',
	liveChatSidebarEnabled: 'practice:live-chat-sidebar-enabled',
	/** "Chat beenden" of the practice live chat was confirmed (in memory).
	 * The end step waits for the "Chat beendet" dialog to be left instead
	 * (`LIVE_CHAT_END_DIALOG_LEFT`); kept as the contract of the world. */
	liveChatEnded: 'practice:live-chat-ended',
	/** Emitted on the accept; no step waits for it yet (the accept step
	 * advances on its click). Kept as the contract for one that will. */
	enquiryAccepted: 'practice:enquiry-accepted',
	/** The practice Gesprächskreis was created (FE#2545). */
	circleCreated: 'practice:circle-created',
	/** The practice Gesprächskreis was started by its moderator (FE#2545). */
	circleStarted: 'practice:circle-started',
	/** The practice call stage opened (D3): a local preview and a made-up
	 * participant, never a call. No step waits for it (the start step waits
	 * for `circleStarted`); kept as the contract for one that will. */
	circleCallStarted: 'practice:circle-call-started',
	/** "Speichern" in the practice circle's "Chat-Einstellungen" (in memory). */
	circleUpdated: 'practice:circle-updated',
	/** "Chat beenden" of the running practice circle was confirmed. The stop
	 * step waits for the success dialog to be left instead
	 * (`GROUP_CIRCLE_STOP_DIALOG_LEFT`); kept as the contract of the world. */
	circleStopped: 'practice:circle-stopped',
	/** The practice calendar (FE#2545): an appointment with the practice
	 * advice seeker was entered. */
	calendarAppointmentCreated: 'practice:calendar-appointment-created',
	/** A Terminlink ("Weitere Personen per Link einladen") was made. */
	calendarInvitationCreated: 'practice:calendar-invitation-created',
	/** A practice appointment was cancelled. */
	calendarAppointmentCancelled: 'practice:calendar-appointment-cancelled',
	/** A Sperrzeit was entered. */
	calendarBlockerCreated: 'practice:calendar-blocker-created',
	/** The Sprechstunden were saved with automatic confirmation on. */
	calendarAutoAcceptOn: 'practice:calendar-auto-accept-on',
	/** "Arbeitszeit festlegen" was saved with a lunch break. */
	calendarPauseSaved: 'practice:calendar-pause-saved',
	/** "Abwesenheit" was saved (in memory). */
	calendarAbsenceSaved: 'practice:calendar-absence-saved',
	/** The Supervision tour (FE#2545): the counsellor wrote in the
	 * supervision chat (not a system notice). */
	supervisionMessageSent: 'practice:supervision-message-sent',
	/** "Wechseln" in "Supervisor verwalten": another practice supervisor
	 * took over. */
	supervisorReplaced: 'practice:supervisor-replaced',
	/** "Termin mit Supervisor:in vereinbaren" was saved in memory. */
	supervisorAppointmentBooked: 'practice:supervisor-appointment-booked',
	/** The own practice case was offered to the fictional colleague. */
	caseHandoverOffered: 'practice:case-handover-offered',
	/** The people search exposed the fictional colleague's practice case. */
	colleagueCaseListed: 'practice:colleague-case-listed',
	/** The access-request form is open for a selected practice case. */
	colleagueCaseSelected: 'practice:colleague-case-selected',
	/** Access to the fictional colleague's practice case was requested. */
	caseHandoverRequested: 'practice:case-handover-requested',
	/** The Teamberatung tour: "Team-Chat einschalten" was answered in
	 * memory (created or reopened); never for joining an open one. */
	teamChatSwitchedOn: 'practice:team-chat-switched-on',
	/** "Team-Chat ausschalten" was confirmed and answered in memory. */
	teamChatSwitchedOff: 'practice:team-chat-switched-off'
} as const;

export type PracticeTourEventName =
	(typeof PRACTICE_TOUR_EVENTS)[keyof typeof PRACTICE_TOUR_EVENTS];

export const emitPracticeEvent = (name: PracticeTourEventName): void =>
	emitTourEvent(name);
