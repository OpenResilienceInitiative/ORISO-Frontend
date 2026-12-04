import { isTourAvailable } from '../components/productTour/tourEngine';
import type { TourDefinition } from '../components/productTour/types';
import {
	PRACTICE_ENQUIRIES_ROUTE,
	PRACTICE_LIVE_CHAT_QUEUE_ROUTE,
	PRACTICE_LIVE_CHAT_SETTINGS_ROUTE,
	practiceAcceptedSessionRoute
} from './practiceRoutes';
import { PRACTICE_TOUR_EVENTS } from './practiceTourEvents';
import { practiceMailCounsellingTour } from './practiceMailCounsellingTour';
import { PRACTICE_CALL_TARGETS } from './practiceCallTargets';
import { CIRCLE_CALL_WHEN } from './practiceCircleCall';
import {
	PRACTICE_CALENDAR_TOUR_ID,
	PRACTICE_CASE_HANDOVER_TOUR_ID,
	PRACTICE_GROUP_CIRCLE_CONFIGURE_STEP_ID,
	PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID,
	PRACTICE_GROUP_CIRCLE_TOUR_ID,
	PRACTICE_INTRO_TOUR_ID,
	PRACTICE_LIVE_CHAT_TOUR_ID,
	PRACTICE_SUPERVISION_TOUR_ID,
	PRACTICE_TEAM_DISCUSSION_TOUR_ID,
	PRACTICE_TIMELINE_TOUR_ID
} from './practiceTourIds';
import {
	consultantWalkthroughTour,
	INTRO_TOUR_VERSION
} from '../components/productTour/tourDefinitions';
import {
	LIVE_CHAT_END_DIALOG_LEFT,
	LIVE_CHAT_TOUR_VERSION
} from '../components/productTour/tours/liveChatTour';
import { CALENDAR_TOUR_VERSION } from '../components/productTour/tours/calendarTour';
import {
	consultantTimelineTour,
	TIMELINE_TOUR_VERSION
} from '../components/productTour/tours/timelineTour';
import {
	TEAM_DISCUSSION_ON,
	TEAM_DISCUSSION_TOUR_VERSION
} from '../components/productTour/tours/teamDiscussionTour';
import {
	SUPERVISION_CALLS_ALLOWED,
	SUPERVISION_ON,
	SUPERVISION_TOUR_VERSION
} from '../components/productTour/tours/supervisionTour';
import { CASE_HANDOVER_TOUR_VERSION } from '../components/productTour/tours/caseHandoverTour';
import {
	consultantGroupCircleTour,
	GROUP_CIRCLE_SETTINGS_OPENED,
	GROUP_CIRCLE_STOP_DIALOG_LEFT,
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

/** A circle's Chat-Info ("Informationen & Einstellungen"), a dialog route. */
const GROUP_CIRCLE_INFO_ROUTE = `${MY_SESSIONS_ROUTE}/:groupId/:sessionId/groupChatInfo`;

/** A circle's "Chat-Einstellungen" (the settings form in edit mode). */
const GROUP_CIRCLE_EDIT_ROUTE = `${MY_SESSIONS_ROUTE}/:groupId/:sessionId/editGroupChat`;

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
			skipTo: 'same-access',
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
			skipTo: 'calls',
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
			hideBack: true,
			target: 'supervision-panel-calls',
			placement: 'left',
			when: SUPERVISION_CALLS_ALLOWED,
			optional: true,
			interactive: true,
			...sup('calls')
		},
		{
			id: 'appointment',
			skipTo: 'done',
			target: 'supervision-panel-menu',
			placement: 'left',
			when: SUPERVISION_CALLS_ALLOWED,
			optional: true,
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.supervisorAppointmentBooked
			},
			...sup('appointment')
		},
		{
			id: 'appointment-calendar',
			target: 'appointment-notice-add-to-calendar',
			placement: 'left',
			when: SUPERVISION_CALLS_ALLOWED,
			optional: true,
			interactive: true,
			hideBack: true,
			...sup('appointmentCalendar')
		},
		{ id: 'done', target: '', placement: 'center', ...sup('done') }
	]
};

/**
 * FE#2545: the interactive "Fälle übergeben" practice. The counsellor offers
 * their own case, then finds a fictional colleague's case and requests access.
 * Every write is answered by the in-memory practice backend.
 */
export const practiceCaseHandoverTour: TourDefinition = {
	id: PRACTICE_CASE_HANDOVER_TOUR_ID,
	version: CASE_HANDOVER_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.caseHandover.title',
	summaryKey: 'tour.caseHandover.summary',
	dismissible: false,
	requiredTargetPolicy: 'stop',
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.caseHandover.step.practiceIntro.title',
			contentKey: 'tour.caseHandover.step.practiceIntro.intro'
		},
		{
			id: 'offer',
			skipTo: 'search',
			route: practiceAcceptedSessionRoute(),
			target: 'case-handover-offer-trigger',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.caseHandoverOffered
			},
			titleKey: 'tour.caseHandover.step.offer.title',
			contentKey: 'tour.caseHandover.step.practiceOffer.intro'
		},
		{
			id: 'offer-pending',
			hideBack: true,
			target: '',
			placement: 'center',
			titleKey: 'tour.caseHandover.step.practiceOfferPending.title',
			contentKey: 'tour.caseHandover.step.practiceOfferPending.intro'
		},
		{
			id: 'search',
			skipTo: 'done',
			route: MY_SESSIONS_ROUTE,
			target: 'sessions-search',
			placement: 'bottom',
			interactive: true,
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.colleagueCaseListed
			},
			titleKey: 'tour.caseHandover.step.search.title',
			contentKey: 'tour.caseHandover.step.practiceSearch.intro'
		},
		{
			id: 'request-access',
			skipTo: 'done',
			target: 'case-handover-request-access',
			placement: 'auto',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.colleagueCaseSelected
			},
			titleKey: 'tour.caseHandover.step.requestAccess.title',
			contentKey: 'tour.caseHandover.step.practiceRequestAccess.intro'
		},
		{
			id: 'request',
			skipTo: 'done',
			hideBack: true,
			target: 'case-handover-curtain',
			placement: 'left',
			interactive: true,
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.caseHandoverRequested
			},
			titleKey: 'tour.caseHandover.step.practiceRequest.title',
			contentKey: 'tour.caseHandover.step.practiceRequest.intro'
		},
		{
			id: 'status',
			hideBack: true,
			target: 'nav-activity',
			placement: 'auto',
			titleKey: 'tour.caseHandover.step.status.title',
			contentKey: 'tour.caseHandover.step.practiceStatus.intro'
		},
		{
			id: 'done',
			target: '',
			placement: 'center',
			titleKey: 'tour.caseHandover.step.practiceDone.title',
			contentKey: 'tour.caseHandover.step.practiceDone.intro'
		}
	]
};

/**
 * FE#2545: the Live-Chat topic tour as a practice flow. A practice live chat
 * from an anonymous practice asker waits in the queue. The counsellor
 * switches "Bin verfügbar" on (in practice only), opens the chat, starts it
 * with the real button, writes the first reply, which the script answers,
 * and ends the chat with the real "Chat beenden" (answered in memory).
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
			// Use the profile switch first. Its availability and placement
			// belong to this practice run.
			id: 'availability',
			route: PRACTICE_LIVE_CHAT_SETTINGS_ROUTE,
			target: 'livechat-availability-control',
			// Below the switch: beside it, the card covered „Bin verfügbar“.
			placement: 'bottom',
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
			hideBack: true,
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
			skipTo: 'end',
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
			// The real "Chat beenden" sits in the "Weitere Funktionen"
			// flyout, which a step cannot point at reliably: the step points
			// at the menu button and names every click. The end is answered
			// in memory; the step waits until the "Chat beendet" dialog is
			// left, so the last step never opens behind it.
			id: 'end',
			skipTo: 'sidebar-preference',
			closeDialogOnBack: true,
			target: 'session-menu-button',
			placement: 'bottom',
			advanceOn: { type: 'event', name: LIVE_CHAT_END_DIALOG_LEFT },
			titleKey: 'tour.liveChat.step.done.title',
			contentKey: 'tour.liveChat.step.practiceEnd.intro'
		},
		{
			id: 'sidebar-preference',
			route: PRACTICE_LIVE_CHAT_SETTINGS_ROUTE,
			target: 'livechat-sidebar-preference',
			placement: 'bottom',
			skipTo: 'done',
			hideBack: true,
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.liveChatSidebarEnabled
			},
			titleKey: 'tour.liveChat.step.availabilityToggle.title',
			contentKey: 'tour.liveChat.step.practiceSidebarPreference.intro'
		},
		{
			id: 'sidebar-control',
			target: 'livechat-availability-toggle',
			placement: 'right',
			hideBack: true,
			optional: true,
			titleKey: 'tour.liveChat.step.availabilityToggle.title',
			contentKey: 'tour.liveChat.step.practiceSidebarControl.intro'
		},
		{
			// The chat is ended; Back would wait for an end again.
			id: 'done',
			hideBack: true,
			target: '',
			placement: 'center',
			titleKey: 'tour.liveChat.step.practiceDone.title',
			contentKey: 'tour.liveChat.step.practiceDone.intro'
		}
	]
};

/**
 * FE#2545: the Gesprächskreis topic tour as a practice flow. The counsellor
 * creates a circle with the real create flow (topics, co-moderators and the
 * create itself are answered in memory) and opens it from the list. Before
 * it runs, the Chat-Info shows its participants and the invite actions, and
 * "Bearbeiten" saves new settings in memory. Then she starts it with the real
 * "Video-Call starten". That opens the practice call (D3, revised): her own
 * camera as a local preview and Carimat, the platform's robot, speaking with
 * a local voice; no call is placed. She mutes, turns the camera off, puts the
 * call into the real dock, brings it back and leaves, then ends the circle
 * with the real "Chat beenden" (in memory). Same id and version as the
 * explanation tour it replaces where practice is open; no card of its
 * own.
 */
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
			// Beside the tall card: 'auto' centred the card over it.
			placement: 'right',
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
			// The circle is not running yet: the moment to share it and to
			// adjust its settings. The Chat-Info is a dialog route of the
			// session; the step waits for it, whichever way it opened.
			id: 'info',
			target: 'session-menu-button',
			placement: 'bottom',
			advanceOn: { type: 'route', path: GROUP_CIRCLE_INFO_ROUTE },
			titleKey: 'tour.groupCircle.step.practiceInfo.title',
			contentKey: 'tour.groupCircle.step.practiceInfo.intro'
		},
		{
			// Members and their role badges; the list fills once it runs.
			id: 'participants',
			target: 'groupchat-info-participants',
			placement: 'auto',
			titleKey: 'tour.groupCircle.step.practiceParticipants.title',
			contentKey: 'tour.groupCircle.step.practiceParticipants.intro'
		},
		{
			// "QR-Code anzeigen" and "Einladungs-Link kopieren", read only:
			// the practice circle has no invite token, so both stay off
			// (a link would lead to the real login with a practice id).
			// Only where the circle is a V2 group of a V2 tenant.
			id: 'invite',
			target: 'groupchat-info-invite',
			placement: 'auto',
			optional: true,
			titleKey: 'tour.groupCircle.step.practiceInvite.title',
			contentKey: 'tour.groupCircle.step.practiceInvite.intro'
		},
		{
			// "Bearbeiten" only while the circle is not running.
			id: 'edit-open',
			target: 'groupchat-info-edit',
			placement: 'auto',
			advanceOn: { type: 'route', path: GROUP_CIRCLE_EDIT_ROUTE },
			titleKey: 'tour.groupCircle.step.practiceEditOpen.title',
			contentKey: 'tour.groupCircle.step.practiceEditOpen.intro'
		},
		{
			// The settings card again, as in `configure`: its fields stay
			// usable inside the spotlight. "Speichern" sits outside the card
			// and is held until `edit-save`, which waits for the save.
			id: PRACTICE_GROUP_CIRCLE_EDIT_STEP_ID,
			target: 'groupchat-circle-settings',
			placement: 'right',
			interactive: true,
			titleKey: 'tour.groupCircle.step.practiceEdit.title',
			contentKey: 'tour.groupCircle.step.practiceEdit.intro'
		},
		{
			// The real "Speichern" (same anchor as "Erstellen"); the save is
			// answered in memory. Back returns to the card.
			id: 'edit-save',
			target: 'groupchat-circle-create',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.circleUpdated
			},
			titleKey: 'tour.groupCircle.step.practiceEditSave.title',
			contentKey: 'tour.groupCircle.step.practiceEditSave.intro'
		},
		{
			// Saved: the app is back in the list, the edit form is gone.
			id: 'reopen',
			hideBack: true,
			route: MY_SESSIONS_ROUTE,
			target: 'groupchat-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.groupCircle.step.practiceOpen.title',
			contentKey: 'tour.groupCircle.step.practiceReopen.intro'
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
			// and the tour goes on at `stop` instead of stopping the run.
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
			// "Chat beenden" is a moderator row of the flyout; the step
			// points at the menu button and waits until the success dialog
			// after the confirmed stop is left with "Zur Übersicht", so the
			// last step never opens behind it.
			// The call was left and the circle started cannot be unstarted:
			// no Back (the stage steps before are dropped without video in
			// group chats).
			id: 'stop',
			hideBack: true,
			target: 'session-menu-button',
			placement: 'bottom',
			advanceOn: { type: 'event', name: GROUP_CIRCLE_STOP_DIALOG_LEFT },
			titleKey: 'tour.groupCircle.step.practiceStop.title',
			contentKey: 'tour.groupCircle.step.practiceStop.intro'
		},
		{
			// The circle is ended; Back would wait for a stop again.
			id: 'done',
			hideBack: true,
			target: '',
			placement: 'center',
			titleKey: 'tour.groupCircle.step.practiceDone.title',
			contentKey: 'tour.groupCircle.step.practiceDone.intro'
		}
	]
};

/** "Meine Termine", where the calendar tour runs. */
const CALENDAR_ROUTE = '/booking/events';
const CALENDAR_APPOINTMENT_FORM = 'calendar-appointment-form';
const CAN_CREATE_CALENDAR_INVITATION = {
	flag: 'featureDirectInviteVideoEnabled'
};

/**
 * FE#2545: the Kalender topic tour as a practice flow, on the real calendar
 * with the practice advice seeker's conversation. The whole counsellor run
 * (Frank, 2026-12-01): the panel, an appointment, its call from the advice
 * seeker's side, a Terminlink, a cancellation, a Sperrzeit, a lunch break,
 * an absence, the week view and automatic confirmation.
 * Every calendar write is answered in memory. The form steps follow their
 * dialog as it opens and wait for the corresponding saved result.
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
			id: 'nav',
			target: 'nav-calendar',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.calendar.step.nav.title',
			contentKey: 'tour.calendar.step.practiceNav.intro'
		},
		{
			// The panel as it is: "Als Nächstes", hours, the calendar.
			id: 'overview',
			route: CALENDAR_ROUTE,
			target: 'calendar-view-switch',
			placement: 'bottom',
			titleKey: 'tour.calendar.step.practiceOverview.title',
			contentKey: 'tour.calendar.step.practiceOverview.intro'
		},
		{
			id: 'appointment-open',
			skipTo: 'blocker',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			advanceOn: { type: 'target', target: CALENDAR_APPOINTMENT_FORM },
			titleKey: 'tour.calendar.step.practiceAppointmentOpen.title',
			contentKey: 'tour.calendar.step.practiceAppointmentOpen.intro'
		},
		{
			id: 'appointment-conversation',
			skipTo: 'blocker',
			route: CALENDAR_ROUTE,
			target: 'calendar-appointment-conversation',
			placement: 'right',
			interactive: true,
			closeDialogOnBack: true,
			titleKey:
				'tour.calendar.step.practiceAppointmentConversation.title',
			contentKey:
				'tour.calendar.step.practiceAppointmentConversation.intro'
		},
		{
			id: 'appointment-time',
			skipTo: 'blocker',
			route: CALENDAR_ROUTE,
			target: 'calendar-appointment-time',
			placement: 'right',
			interactive: true,
			titleKey: 'tour.calendar.step.practiceAppointmentTime.title',
			contentKey: 'tour.calendar.step.practiceAppointmentTime.intro'
		},
		{
			id: 'appointment-kind',
			skipTo: 'blocker',
			route: CALENDAR_ROUTE,
			target: 'calendar-appointment-kind',
			placement: 'right',
			interactive: true,
			titleKey: 'tour.calendar.step.practiceAppointmentKind.title',
			contentKey: 'tour.calendar.step.practiceAppointmentKind.intro'
		},
		{
			id: 'appointment',
			skipTo: 'blocker',
			route: CALENDAR_ROUTE,
			target: CALENDAR_APPOINTMENT_FORM,
			focusTarget: '[data-testid="calendar-appointment-save"]',
			placement: 'right',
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
			hideBack: true,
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
			id: 'invitation-open',
			skipTo: 'cancel',
			route: CALENDAR_ROUTE,
			target: 'calendar-create',
			placement: 'bottom',
			when: CAN_CREATE_CALENDAR_INVITATION,
			advanceOn: { type: 'target', target: CALENDAR_APPOINTMENT_FORM },
			titleKey: 'tour.calendar.step.practiceInvitationOpen.title',
			contentKey: 'tour.calendar.step.practiceInvitationOpen.intro'
		},
		{
			id: 'invitation',
			skipTo: 'cancel',
			route: CALENDAR_ROUTE,
			target: CALENDAR_APPOINTMENT_FORM,
			placement: 'right',
			when: CAN_CREATE_CALENDAR_INVITATION,
			closeDialogOnBack: true,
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
			hideBack: true,
			skipTo: 'blocker',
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
			skipTo: 'pause',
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
			skipTo: 'absence',
			route: CALENDAR_ROUTE,
			target: 'calendar-settings',
			placement: 'bottom',
			closeDialogOnBack: true,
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
			skipTo: 'week',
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
			// The user opens the switch and picks "Woche"; Next stays.
			interactive: true,
			titleKey: 'tour.calendar.step.practiceWeek.title',
			contentKey: 'tour.calendar.step.practiceWeek.intro'
		},
		{
			// ⋮ → Sprechstunden; colleagues' automatic confirmation needs
			// colleagues, which the practice world does not have.
			id: 'auto-accept',
			skipTo: 'done',
			route: CALENDAR_ROUTE,
			target: 'calendar-settings',
			placement: 'bottom',
			closeDialogOnBack: true,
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

/** The Zeitstrahl, where the timeline tour works until the draft opens. */
const TIMELINE_ROUTE = '/notifications';

/**
 * FE#2545: the Zeitstrahl und Entwürfe topic tour as a practice flow, on the
 * real Zeitstrahl with the practice world's entries: a new message from the
 * practice advice seeker, a read accept, a new team-chat message and one
 * unsent draft to the advice seeker. The Zeitstrahl opens the newest entry
 * (and reads it, as on every desktop); the counsellor marks the rest read
 * with the real button, opens the accept entry (its conversation shows
 * beside the list), filters for drafts, opens the draft, continues it in the
 * conversation and sends it. Every read state and the draft live in memory;
 * the message goes to the practice room only. Same id and version as the
 * explanation tour it replaces where practice is open; no card of its own.
 */
export const practiceTimelineTour: TourDefinition = {
	id: PRACTICE_TIMELINE_TOUR_ID,
	version: TIMELINE_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: consultantTimelineTour.titleKey,
	summaryKey: consultantTimelineTour.summaryKey,
	dismissible: false,
	requiredTargetPolicy: 'stop',
	steps: [
		{
			id: 'intro',
			target: '',
			placement: 'center',
			titleKey: 'tour.timeline.step.practiceIntro.title',
			contentKey: 'tour.timeline.step.practiceIntro.intro'
		},
		{
			id: 'timeline',
			route: TIMELINE_ROUTE,
			target: 'timeline-page',
			placement: 'center',
			titleKey: 'tour.timeline.step.timeline.title',
			contentKey: 'tour.timeline.step.practiceTimeline.intro'
		},
		{
			// The Zeitstrahl opened and read its newest entry, the advice
			// seeker's reply; the team-chat entry is still unread.
			id: 'mark-all-read',
			route: TIMELINE_ROUTE,
			target: 'timeline-mark-all-read',
			placement: 'bottom',
			advanceOn: { type: 'click' },
			titleKey: 'tour.timeline.step.markAllRead.title',
			contentKey: 'tour.timeline.step.practiceMarkAllRead.intro'
		},
		{
			// The newest entry besides the shown one and the drafts: the
			// accept. A click shows its conversation beside the list.
			id: 'open-entry',
			route: TIMELINE_ROUTE,
			target: 'timeline-entry',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.timeline.step.practiceOpenEntry.title',
			contentKey: 'tour.timeline.step.practiceOpenEntry.intro'
		},
		{
			// The counsellor's display filter can hide the chip; the draft
			// entry stays in the list either way.
			id: 'drafts-filter',
			route: TIMELINE_ROUTE,
			target: 'timeline-chip-drafts',
			placement: 'bottom',
			optional: true,
			advanceOn: { type: 'click' },
			titleKey: 'tour.timeline.step.practiceDraftsFilter.title',
			contentKey: 'tour.timeline.step.practiceDraftsFilter.intro'
		},
		{
			id: 'open-draft',
			route: TIMELINE_ROUTE,
			target: 'timeline-draft-entry',
			placement: 'right',
			advanceOn: { type: 'click' },
			titleKey: 'tour.timeline.step.practiceOpenDraft.title',
			contentKey: 'tour.timeline.step.practiceOpenDraft.intro'
		},
		{
			// "Chat öffnen" of the draft's detail: the conversation opens
			// with the draft in its composer.
			id: 'continue',
			route: TIMELINE_ROUTE,
			target: 'timeline-open-action',
			placement: 'left',
			advanceOn: { type: 'click' },
			titleKey: 'tour.timeline.step.practiceContinue.title',
			contentKey: 'tour.timeline.step.practiceContinue.intro'
		},
		{
			// The conversation is open; Back would leave the draft half-way.
			id: 'send',
			hideBack: true,
			target: 'session-composer',
			placement: 'top',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.messageSent
			},
			titleKey: 'tour.timeline.step.practiceSend.title',
			contentKey: 'tour.timeline.step.practiceSend.intro'
		},
		{
			id: 'done',
			target: '',
			placement: 'center',
			titleKey: 'tour.timeline.step.practiceDone.title',
			contentKey: 'tour.timeline.step.practiceDone.intro'
		}
	]
};
const team = (key: string) => ({
	titleKey: `tour.teamDiscussion.step.${key}.title`,
	contentKey: `tour.teamDiscussion.step.${key}.intro`
});

/**
 * The Teamberatung topic tour as a practice flow: a counsellor pulls the
 * team into an open enquiry before anyone accepts it (ADR-016, FE#2491). The
 * counsellor opens the practice enquiry, switches its team chat on in
 * "Weitere Funktionen", asks Alex (Übung) with an @-mention, reads the
 * scripted answer, tries the team call buttons (simulated) and switches the
 * team chat off again. Every write is answered in memory; nobody real is
 * notified. The enquiry is never accepted: accepting closes the team chat.
 *
 * Practice only, like Supervision: no card and no explanation rendering; it
 * runs from Help → Rundgänge where the practice area is open.
 */
export const practiceTeamDiscussionTour: TourDefinition = {
	id: PRACTICE_TEAM_DISCUSSION_TOUR_ID,
	version: TEAM_DISCUSSION_TOUR_VERSION,
	surface: 'frontend',
	audiences: ['consultant'],
	titleKey: 'tour.teamDiscussion.title',
	summaryKey: 'tour.teamDiscussion.summary',
	dismissible: false,
	requiredTargetPolicy: 'stop',
	when: TEAM_DISCUSSION_ON,
	steps: [
		{ id: 'intro', target: '', placement: 'center', ...team('intro') },
		{
			id: 'open-enquiry',
			route: PRACTICE_ENQUIRIES_ROUTE,
			target: 'enquiry-list-item',
			placement: 'right',
			advanceOn: { type: 'click' },
			...team('openEnquiry')
		},
		{
			// The switch sits in the ⋮ flyout, which cannot be pointed at
			// reliably (see `practiceAcceptTour`): the step points at ⋮,
			// names both clicks and waits for the in-memory switch-on.
			id: 'switch-on',
			target: 'session-menu-button',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.teamChatSwitchedOn
			},
			...team('switchOn')
		},
		{
			id: 'panel',
			// Switched on; Back would wait for the switch-on again.
			hideBack: true,
			target: 'team-discussion-panel',
			placement: 'left',
			...team('panel')
		},
		{
			id: 'write',
			target: 'team-discussion-panel',
			placement: 'left',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.teamMessageSent
			},
			...team('write')
		},
		{
			id: 'reply',
			// The message is sent; Back would wait for it again.
			hideBack: true,
			target: 'team-discussion-panel',
			placement: 'left',
			...team('reply')
		},
		{
			// The avatar stack shows only while the room lists members;
			// skipped, not stopped, where it is missing.
			id: 'participants',
			target: 'team-panel-participants',
			placement: 'bottom',
			optional: true,
			...team('participants')
		},
		{
			// P0 Übungen: the call buttons show in practice whatever the
			// tenant allows; a click opens the practice dialog, nobody is
			// called.
			id: 'calls',
			target: 'team-panel-calls',
			placement: 'left',
			// Keyboard users reach the highlighted call buttons; Next stays.
			interactive: true,
			...team('calls')
		},
		{
			id: 'notify',
			target: 'team-discussion-panel',
			placement: 'left',
			...team('notify')
		},
		{
			// The switch-off asks for confirmation in a dialog above the
			// tour layer: the step names every click and waits for the
			// in-memory switch-off.
			id: 'switch-off',
			target: 'session-menu-button',
			placement: 'bottom',
			advanceOn: {
				type: 'event',
				name: PRACTICE_TOUR_EVENTS.teamChatSwitchedOff
			},
			...team('switchOff')
		},
		{
			id: 'done',
			// Switched off; Back would wait for the switch-off again.
			hideBack: true,
			target: '',
			placement: 'center',
			...team('done')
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
	practiceMailCounsellingTour,
	practiceSupervisionTour,
	practiceCaseHandoverTour,
	practiceLiveChatTour,
	practiceGroupCircleTour,
	practiceCalendarTour,
	practiceTimelineTour,
	practiceTeamDiscussionTour
];

/**
 * Whether a practice tour is offered at all, from the tenant's flags (unset
 * counts as ON); the supervision tour is the one a Träger can switch off.
 */
export const isPracticeTourAvailable = (
	tour: Pick<TourDefinition, 'when'>,
	flags?: Record<string, unknown>
): boolean => isTourAvailable(tour, { flags });
