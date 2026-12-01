import { isTourAvailable } from '../components/productTour/tourEngine';
import type { TourDefinition, TourStep } from '../components/productTour/types';
import {
	PRACTICE_ENQUIRIES_ROUTE,
	PRACTICE_LIVE_CHAT_QUEUE_ROUTE,
	PRACTICE_LIVE_CHAT_SETTINGS_ROUTE
} from './practiceRoutes';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import { PRACTICE_CALL_TARGETS } from './practiceCallTargets';
import {
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID,
	PRACTICE_INTRO_TOUR_ID,
	PRACTICE_LIVE_CHAT_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID
} from './practiceTourIds';
import {
	consultantWalkthroughTour,
	INTRO_TOUR_VERSION
} from '../components/productTour/tourDefinitions';
import { LIVE_CHAT_TOUR_VERSION } from '../components/productTour/tours/liveChatTour';
import { CALENDAR_TOUR_VERSION } from '../components/productTour/tours/calendarTour';
import {
	SUPERVISION_ON,
	SUPERVISION_TOUR_VERSION
} from '../components/productTour/tours/supervisionTour';
import {
	consultantGroupCircleTour,
	GROUP_CIRCLE_SETTINGS_OPENED,
	GROUP_CIRCLE_TOUR_VERSION
} from '../components/productTour/tours/groupCircleTour';

/*
 * The practice renderings, a registry of their own: `frontendTours` feeds the
 * normal Help list and the auto-run, and a practice rendering runs only on a
 * deliberate start where the practice area is open. All are
 * `dismissible: false`, so ESC or an overlay click can never mark one skipped.
 */

/** The counsellor's own conversations: "Erstellen", circles, the chips. */
const MY_SESSIONS_ROUTE = '/sessions/consultant/sessionView';

/** Practice step copy of the Einführung. */
const intro = (key: string) => ({
	titleKey: `walkthrough.practice.step.${key}.title`,
	contentKey: `walkthrough.practice.step.${key}.intro`
});

/**
 * FE#2545: the Einführung as a practice flow. A first look around the
 * counsellor workspace while a first practice enquiry is handled: the
 * Anfragen list, the practice enquiry opened and accepted with the real
 * controls, a first reply in the conversation (the practice advice seeker
 * answers from the script), then "Meine Beratungen" and "Archiv" as the
 * watch-only Einführung explains them. It absorbed the old card F1 "Übung:
 * Anfrage annehmen" (its practice start, accept and script).
 *
 * Same id and version as the watch-only Einführung
 * (`consultantWalkthroughTour`, version 2), so Help shows one status. That
 * one stays the auto-start after login and runs wherever this cannot: a
 * phone, a window below the real accept controls' `fromL` layout, or the
 * practice area off.
 */
export const practiceIntroTour: TourDefinition = {
	id: PRACTICE_INTRO_TOUR_ID,
	version: INTRO_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: consultantWalkthroughTour.titleKey,
	summaryKey: consultantWalkthroughTour.summaryKey,
	dismissible: false,
	requiredTargetPolicy: 'stop',
	steps: [
		{ id: 'intro', target: '', placement: 'center', ...intro('intro') },
		{
			id: 'enquiries',
			route: PRACTICE_ENQUIRIES_ROUTE,
			target: 'consultant-enquiries-list',
			placement: 'right',
			...intro('enquiries')
		},
		{
			id: 'open-enquiry',
			route: PRACTICE_ENQUIRIES_ROUTE,
			target: 'enquiry-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			...intro('openEnquiry')
		},
		{
			id: 'accept',
			target: 'enquiry-accept-button',
			placement: 'top',
			advanceOn: { type: 'click' },
			...intro('accept')
		},
		{
			id: 'reply',
			// The accept cannot be undone: Back would land on an enquiry that
			// no longer exists (it is an accepted case now).
			hideBack: true,
			target: 'session-composer',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.messageSent
			},
			...intro('reply')
		},
		{
			id: 'answered',
			// The reply is sent; Back would wait for it again.
			hideBack: true,
			target: '',
			placement: 'center',
			...intro('answered')
		},
		{
			id: 'my-sessions',
			// Back would return to a conversation the step left.
			hideBack: true,
			route: MY_SESSIONS_ROUTE,
			target: 'consultant-sessions-list',
			placement: 'right',
			...intro('mySessions')
		},
		{
			id: 'archive',
			route: `${MY_SESSIONS_ROUTE}?sessionListTab=archive`,
			target: 'sessions-archive-tab',
			placement: 'bottom',
			...intro('archive')
		},
		{ id: 'done', target: '', placement: 'center', ...intro('done') }
	]
};

/** Practice step copy of the Supervision topic tour. */
/**
 * "Perspektive: Supervisor:in" (P0 Übungen): the supervisor's phone for a
 * video call, an audio call and a voice message, switchable in one dialog.
 */
const SUPERVISOR_PERSPECTIVE = [
	'supervisor-video-call',
	'supervisor-audio-call',
	'supervisor-voice-message'
] as const;

/**
 * "Perspektive: ratsuchende Person" for an appointment with a video call:
 * booked and called, joined from the chat, moved or cancelled.
 */
const ASKER_APPOINTMENT_PERSPECTIVE = [
	'asker-appointment-video',
	'asker-appointment-join',
	'asker-appointment-changes'
] as const;

const sup = (key: string) => ({
	titleKey: `tour.supervision.step.${key}.title`,
	contentKey: `tour.supervision.step.${key}.intro`
});

/**
 * FE#2545: the Supervision topic tour as a practice flow (product owner,
 * 2026-11-25). A practice enquiry waits; on accept the fake backend attaches
 * the standing supervisor Robin (Übung), as a real standing assignment would.
 * The counsellor finds the supervision in the list, writes in the side room
 * (Robin answers from the script), swaps Robin for Kim (Übung) with the real
 * "Supervisor verwalten" dialog and, where a supervision chat allows a call,
 * books an appointment with the supervisor. Every write is answered in
 * memory; nobody real is notified. After the swap the side room shows the
 * server's swap notice, built locally by the practice world.
 *
 * The old card's id, version 2 (PO, 25 Nov): new for everyone, also who
 * completed the old card. It has no card and no explanation rendering; it
 * runs only as practice from Help → Rundgänge, where its card shows a hint
 * below the practice width and is hidden without one-on-one supervision.
 */
export const practiceSupervisionTour: TourDefinition = {
	id: PRACTICE_SUPERVISION_TOUR_ID,
	version: SUPERVISION_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.supervision.title',
	summaryKey: 'tour.supervision.summary',
	dismissible: false,
	requiredTargetPolicy: 'stop',
	when: SUPERVISION_ON,
	steps: [
		{ id: 'intro', target: '', placement: 'center', ...sup('intro') },
		{
			id: 'open-enquiry',
			route: PRACTICE_ENQUIRIES_ROUTE,
			target: 'enquiry-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			...sup('openEnquiry')
		},
		{
			id: 'accept',
			target: 'enquiry-accept-button',
			placement: 'top',
			advanceOn: { type: 'click' },
			...sup('accept')
		},
		{
			id: 'assigned',
			// The accept cannot be undone: Back would land on an enquiry that no
			// longer exists.
			hideBack: true,
			target: '',
			placement: 'center',
			...sup('assigned')
		},
		{
			id: 'find',
			route: MY_SESSIONS_ROUTE,
			target: 'sessions-supervision-chip',
			placement: 'bottom',
			// The chip shows only while the list holds a supervised case of
			// one's own; skipped, not stopped, where it is missing.
			optional: true,
			...sup('find')
		},
		{
			id: 'open-panel',
			target: 'session-supervision-indicator',
			placement: 'right',
			advanceOn: { type: 'click' },
			...sup('openPanel')
		},
		{
			id: 'write',
			target: 'supervision-panel',
			placement: 'left',
			perspective: [
				'supervisor-voice-message',
				'supervisor-video-call',
				'supervisor-audio-call'
			],
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.supervisionMessageSent
			},
			...sup('write')
		},
		{
			id: 'same-access',
			// The message is sent; Back would wait for it again.
			hideBack: true,
			target: 'supervision-panel',
			placement: 'left',
			...sup('sameAccess')
		},
		{
			// One step for the whole swap: the dialog is a modal above the
			// tooltip, so the intro names every click; the confirm advances.
			id: 'change',
			target: 'session-supervisor-add',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.supervisorReplaced
			},
			...sup('change')
		},
		{
			id: 'calls',
			// The swap cannot be undone in the tour. P0 Übungen: the call
			// buttons show in practice whatever the tenant allows; a click
			// opens the practice dialog, nobody is called.
			hideBack: true,
			target: 'supervision-panel-calls',
			perspective: SUPERVISOR_PERSPECTIVE,
			placement: 'left',
			// Keyboard users reach the highlighted call buttons; Next stays.
			interactive: true,
			...sup('calls')
		},
		{
			id: 'appointment',
			// Practice shows video and phone whatever the tenant allows.
			target: 'supervision-panel-menu',
			placement: 'left',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked
			},
			...sup('appointment')
		},
		{ id: 'done', target: '', placement: 'center', ...sup('done') }
	]
};

/**
 * FE#2545: the Live-Chat topic tour as a practice flow. A practice live chat
 * from an anonymous practice asker waits in the queue. The counsellor
 * switches "Bin verfügbar" on (in practice only), opens the chat, starts it
 * with the real button and writes the first reply, which the script answers.
 * Same id and version as the explanation tour it replaces where practice is
 * open, so Help shows one status; no card of its own.
 */
export const practiceLiveChatTour: TourDefinition = {
	id: PRACTICE_LIVE_CHAT_TOUR_ID,
	version: LIVE_CHAT_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.liveChat.title',
	summaryKey: 'tour.liveChat.summary',
	dismissible: false,
	requiredTargetPolicy: 'stop',
	when: { flag: 'featureAnonymousChatEnabled' },
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.liveChat.step.intro.title',
			contentKey: 'tour.liveChat.step.practiceIntro.intro'
		},
		{
			// Live chats only reach a counsellor who is available. The real
			// control (settings switch, or the rail toggle where the
			// counsellor moved it) flips a practice-only state: no request,
			// no storage, no heartbeat (`practiceLiveChatAvailability`).
			id: 'availability',
			route: PRACTICE_LIVE_CHAT_SETTINGS_ROUTE,
			target: 'livechat-availability-control',
			placement: 'auto',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.liveChatAvailable
			},
			titleKey: 'tour.liveChat.step.practiceAvailability.title',
			contentKey: 'tour.liveChat.step.practiceAvailability.intro'
		},
		{
			// Switching on lands on the shared queue with the live-chat
			// filter already on, as in real life: the step explains it
			// (Next). A click would switch the filter off again.
			id: 'queue',
			route: PRACTICE_LIVE_CHAT_QUEUE_ROUTE,
			target: 'livechat-queue',
			placement: 'bottom',
			// The chip shows only where the Träger lists live chats apart.
			optional: true,
			titleKey: 'tour.liveChat.step.queue.title',
			contentKey: 'tour.liveChat.step.queue.intro'
		},
		{
			id: 'open-request',
			route: PRACTICE_LIVE_CHAT_QUEUE_ROUTE,
			target: 'enquiry-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.liveChat.step.openRequest.title',
			contentKey: 'tour.liveChat.step.openRequest.intro'
		},
		{
			id: 'accept',
			target: 'enquiry-accept-button',
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.liveChat.step.accept.title',
			contentKey: 'tour.liveChat.step.accept.intro'
		},
		{
			id: 'reply',
			// The chat is started; Back would show a request that is gone.
			hideBack: true,
			target: 'session-composer',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.messageSent
			},
			titleKey: 'tour.liveChat.step.reply.title',
			contentKey: 'tour.liveChat.step.reply.intro'
		},
		{
			id: 'done',
			target: '',
			placement: 'center',
			titleKey: 'tour.liveChat.step.done.title',
			contentKey: 'tour.liveChat.step.done.intro'
		}
	]
};

/**
 * FE#2545: the Gesprächskreis topic tour as a practice flow. The counsellor
 * creates a circle with the real create flow (topics, co-moderators and the
 * create itself are answered in memory), opens it from the list and starts
 * it with the real "Video-Call starten". That opens the practice call (D3,
 * revised): her own camera as a local preview and Carimat, the platform's
 * robot, speaking with a local voice; no call is placed. She mutes, turns the camera off, puts the
 * call into the real dock, brings it back and leaves. Same id and version as
 * the explanation tour it replaces where practice is open; no card of its
 * own.
 */
/** The practice call needs calls and group video calls switched on. */
const CIRCLE_CALL_WHEN: TourStep['when'] = [
	{ flag: 'featureCallsEnabled' },
	{ flag: 'featureVideoCallsEnabled' },
	{ flag: 'featureVideoCallsGroupChatsEnabled' }
];

export const practiceGroupCircleTour: TourDefinition = {
	id: PRACTICE_GROUP_CIRCLE_TOUR_ID,
	version: GROUP_CIRCLE_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: consultantGroupCircleTour.titleKey,
	summaryKey: consultantGroupCircleTour.summaryKey,
	dismissible: false,
	requiredTargetPolicy: 'stop',
	...(consultantGroupCircleTour.when && {
		when: consultantGroupCircleTour.when
	}),
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.intro.title',
			contentKey: 'tour.groupCircle.step.practiceIntro.intro'
		},
		{
			id: 'create',
			route: MY_SESSIONS_ROUTE,
			target: 'groupchat-create-button',
			placement: 'bottom',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.create.title',
			contentKey: 'tour.groupCircle.step.practiceCreate.intro'
		},
		{
			// Skipped where only one format is offered: no picker then.
			id: 'format',
			target: 'groupchat-format-circle',
			placement: 'auto',
			optional: true,
			titleKey: 'tour.groupCircle.step.format.title',
			contentKey: 'tour.groupCircle.step.format.intro'
		},
		{
			// Pick a topic, then the topic button opens the settings, which
			// have no route of their own: the screen announces itself.
			id: 'topic',
			target: 'groupchat-topic-picker',
			placement: 'auto',
			optional: true,
			advanceOn: { type: 'event', name: GROUP_CIRCLE_SETTINGS_OPENED },
			titleKey: 'tour.groupCircle.step.topic.title',
			contentKey: 'tour.groupCircle.step.practiceTopic.intro'
		},
		{
			// The counsellor fills what "Erstellen" needs, e.g. the
			// Beratungsstelle when she works for several: the card is the
			// spotlight, so its fields and their menus stay usable. Its
			// "Erstellen" is held until `settings`, which waits for the
			// create: a create here would leave the card and stop the run.
			id: PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID,
			target: 'groupchat-circle-settings',
			placement: 'right',
			interactive: true,
			titleKey: 'tour.groupCircle.step.practiceConfigure.title',
			contentKey: 'tour.groupCircle.step.practiceConfigure.intro'
		},
		{
			// Back returns to `configure` while "Erstellen" is not ready.
			id: 'settings',
			target: 'groupchat-circle-create',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.circleCreated
			},
			titleKey: 'tour.groupCircle.step.practiceSettings.title',
			contentKey: 'tour.groupCircle.step.practiceSettings.intro'
		},
		{
			// Created: the app is back in the list, not in the circle.
			id: 'open-circle',
			hideBack: true,
			route: MY_SESSIONS_ROUTE,
			target: 'groupchat-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceOpen.title',
			contentKey: 'tour.groupCircle.step.practiceOpen.intro'
		},
		{
			// Starts the circle in memory and opens the practice call.
			id: 'start',
			target: 'groupchat-start-button',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.circleStarted
			},
			titleKey: 'tour.groupCircle.step.practiceStart.title',
			contentKey: 'tour.groupCircle.step.practiceStart.intro'
		},
		{
			// The circle is running: no way back to the waiting room.
			// The practice circle meets by video and its agency has no
			// settings of its own, so the start opens the stage exactly when
			// these tenant flags are not off (`GroupChatHeader`,
			// `JoinGroupChatView`). Without them the stage steps are dropped
			// and the tour ends at `done` instead of stopping the run.
			id: 'stage',
			hideBack: true,
			when: CIRCLE_CALL_WHEN,
			target: PRACTICE_CALL_TARGETS.stage,
			placement: 'center',
			titleKey: 'tour.groupCircle.step.practiceStage.title',
			contentKey: 'tour.groupCircle.step.practiceStage.intro'
		},
		{
			id: 'mute',
			when: CIRCLE_CALL_WHEN,
			target: PRACTICE_CALL_TARGETS.mute,
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceMute.title',
			contentKey: 'tour.groupCircle.step.practiceMute.intro'
		},
		{
			id: 'camera',
			when: CIRCLE_CALL_WHEN,
			target: PRACTICE_CALL_TARGETS.camera,
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceCamera.title',
			contentKey: 'tour.groupCircle.step.practiceCamera.intro'
		},
		{
			id: 'minimise',
			when: CIRCLE_CALL_WHEN,
			target: PRACTICE_CALL_TARGETS.minimise,
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceMinimise.title',
			contentKey: 'tour.groupCircle.step.practiceMinimise.intro'
		},
		{
			// Back would point at the stage, which the dock replaced.
			id: 'expand',
			when: CIRCLE_CALL_WHEN,
			hideBack: true,
			target: PRACTICE_CALL_TARGETS.expand,
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceExpand.title',
			contentKey: 'tour.groupCircle.step.practiceExpand.intro'
		},
		{
			id: 'leave',
			when: CIRCLE_CALL_WHEN,
			hideBack: true,
			target: PRACTICE_CALL_TARGETS.leave,
			placement: 'top',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceLeave.title',
			contentKey: 'tour.groupCircle.step.practiceLeave.intro'
		},
		{
			// The call was left: nothing to go back to.
			id: 'done',
			hideBack: true,
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.done.title',
			contentKey: 'tour.groupCircle.step.practiceDone.intro'
		}
	]
};

/** "Meine Termine", where the calendar tour runs. */
const CALENDAR_ROUTE = '/booking/events';

/**
 * FE#2545: the Kalender topic tour as a practice flow, on the real calendar
 * with the practice advice seeker's conversation. The whole counsellor run
 * (Frank, 2026-12-01): the panel, an appointment, its call from the advice
 * seeker's side, a Terminlink, a cancellation, a Sperrzeit, a lunch break,
 * an absence, the week view and automatic confirmation.
 * Every write is answered in memory. The dialogs sit above the tour layer,
 * so each step points at the button that opens one, says what to do in it
 * and waits for the saved result. Same id and version as the explanation
 * tour it replaces where practice is open; no card of its own.
 */
export const practiceCalendarTour: TourDefinition = {
	id: PRACTICE_CALENDAR_TOUR_ID,
	version: CALENDAR_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.calendar.title',
	summaryKey: 'tour.calendar.summary',
	dismissible: false,
	requiredTargetPolicy: 'stop',
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.calendar.step.practiceIntro.title',
			contentKey: 'tour.calendar.step.practiceIntro.intro'
		},
		{
			// The panel as it is: "Als Nächstes", hours, the calendar.
			id: 'overview',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			titleKey: 'tour.calendar.step.practiceOverview.title',
			contentKey: 'tour.calendar.step.practiceOverview.intro'
		},
		{
			id: 'appointment',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarAppointmentCreated
			},
			titleKey: 'tour.calendar.step.practiceAppointment.title',
			contentKey: 'tour.calendar.step.practiceAppointment.intro'
		},
		{
			// The call happens in the chat; "Perspektive: ratsuchende Person"
			// plays the appointment and its video call on the advice
			// seeker's phone.
			id: 'call',
			route: CALENDAR_ROUTE,
			target: 'calendar-upcoming',
			placement: 'auto',
			perspective: ASKER_APPOINTMENT_PERSPECTIVE,
			titleKey: 'tour.calendar.step.practiceCall.title',
			contentKey: 'tour.calendar.step.practiceCall.intro'
		},
		{
			// "Weitere Personen per Link einladen" takes the Art's medium;
			// the step needs the default Art, video, to be invitable.
			id: 'invitation',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			when: { flag: 'featureDirectInviteVideoEnabled' },
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarInvitationCreated
			},
			titleKey: 'tour.calendar.step.practiceInvitation.title',
			contentKey: 'tour.calendar.step.practiceInvitation.intro'
		},
		{
			// The entry's menu and the confirmation are dialogs as well.
			id: 'cancel',
			route: CALENDAR_ROUTE,
			target: 'calendar-upcoming',
			placement: 'auto',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarAppointmentCancelled
			},
			titleKey: 'tour.calendar.step.practiceCancel.title',
			contentKey: 'tour.calendar.step.practiceCancel.intro'
		},
		{
			// After the cancellation, which cannot be undone: no Back.
			id: 'blocker',
			hideBack: true,
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarBlockerCreated
			},
			titleKey: 'tour.calendar.step.practiceBlocker.title',
			contentKey: 'tour.calendar.step.practiceBlocker.intro'
		},
		{
			// ⋮ → "Arbeitszeit festlegen": a pause is the gap between a
			// day's two windows; the practice hours start without one.
			id: 'pause',
			route: CALENDAR_ROUTE,
			target: 'calendar-settings',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarPauseSaved
			},
			titleKey: 'tour.calendar.step.practicePause.title',
			contentKey: 'tour.calendar.step.practicePause.intro'
		},
		{
			// "Neu" → "Abwesenheit"; kept in memory, shown in the calendar,
			// the real profile is never switched to absent.
			id: 'absence',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarAbsenceSaved
			},
			titleKey: 'tour.calendar.step.practiceAbsence.title',
			contentKey: 'tour.calendar.step.practiceAbsence.intro'
		},
		{
			// Everything entered so far, side by side.
			id: 'week',
			route: CALENDAR_ROUTE,
			target: 'calendar-view-switch',
			placement: 'bottom',
			titleKey: 'tour.calendar.step.practiceWeek.title',
			contentKey: 'tour.calendar.step.practiceWeek.intro'
		},
		{
			// ⋮ → Sprechstunden; colleagues' automatic confirmation needs
			// colleagues, which the practice world does not have.
			id: 'auto-accept',
			route: CALENDAR_ROUTE,
			target: 'calendar-settings',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.calendarAutoAcceptOn
			},
			titleKey: 'tour.calendar.step.practiceAutoAccept.title',
			contentKey: 'tour.calendar.step.practiceAutoAccept.intro'
		},
		{
			id: 'done',
			target: '',
			placement: 'center',
			titleKey: 'tour.calendar.step.practiceDone.title',
			contentKey: 'tour.calendar.step.practiceDone.intro'
		}
	]
};

/**
 * Every tour the practice world can host: the Einführung and the topic tours
 * that run as practice where it is open. The tour host, the banner and the
 * host hooks read this list. There are no practice cards any more (FE#2545).
 */
export const practiceHostedTours: TourDefinition[] = [
	practiceIntroTour,
	practiceSupervisionTour,
	practiceLiveChatTour,
	practiceGroupCircleTour,
	practiceCalendarTour
];

/**
 * Whether a practice tour is offered at all, from the tenant's flags (unset
 * counts as ON); the supervision tour is the one a Träger can switch off.
 */
export const isPracticeTourAvailable = (
	tour: Pick<TourDefinition, 'when'>,
	flags?: Record<string, unknown>
): boolean => isTourAvailable(tour, { flags });
