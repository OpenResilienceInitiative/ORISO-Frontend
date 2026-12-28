/**
 * WP-06 Activity Timeline — Event-descriptor registry (Slice 0a).
 *
 * The single source of truth mapping `event_type` → descriptor. Seeds:
 *   - the 6 event types emitted today (`inquiry.accepted`, `message.new`,
 *     `thread.reply.new`, `supervisor.added/removed/assigned`,
 *     `counselor.renamed`), and
 *   - descriptors for every designed family that Slices 2–5 will light up
 *     (Requests, Messages, Drafts, Handover, Calls, System). Appointments are
 *     deferred (no event types seeded).
 *
 * Pure module: no React / SVG imports. Icons are resolved separately by id
 * (`icons.tsx`); all visible strings are i18n keys rendered client-side
 * (ADR-AT-01 — the server record is text-free).
 */

import { generatePath } from 'react-router-dom';
import { addonLinkPath } from '../../../addons/addonLink';
import { DIRECT_INVITATION_RENEWAL_REQUESTED } from './directInvitationEvents';
import { rewriteLegacyChannelPath } from '../../../utils/channelRoute';
import {
	askerGroupChatPath,
	consultantGroupChatPath,
	isGroupChatId
} from '../../groupChat/consultantGroupChatPath';
import {
	EventActionParams,
	EventActionTarget,
	EventDescriptor,
	EventFamily
} from './types';
import {
	ASKER_SESSION_DETAIL_PATH,
	REJECTED_ENQUIRY_QUERY_PARAM
} from '../../app/routePaths';
import {
	parseTopicDuplicateRoomPath,
	TOPIC_DUPLICATE_SEARCH
} from '../../session/topicDuplicateRoomRoute';
import {
	DELETED_ASKER_BASE_PATH,
	parseFormerSessionId
} from '../../sessionsList/deletedAskerPath';

/** Default conversation list base when the consumer does not pass one. */
const DEFAULT_SESSIONS_BASE_PATH = '/sessions/consultant/sessionView';
const TOPIC_DUPLICATE_STARTED_EVENT = 'topic_duplicate.started';

/** An invalid target for these events must not turn into a generic list link. */
export const requiresExactActionPath = (eventType: string | null | undefined) =>
	eventType === TOPIC_DUPLICATE_STARTED_EVENT;

export const ADDON_NOTIFICATION_EVENT_TYPE = 'ADDON_NOTIFICATION';

/** i18n key for a family's filter-chip / tag label. */
export const familyLabelKey = (family: EventFamily): string =>
	`notifications.families.${family}`;

// --- Action-target resolvers (origin rule) -------------------------------

const buildConversationPath = (params: EventActionParams): string | null => {
	if (params.actionPath) {
		return params.actionPath;
	}
	if (params.sourceSessionId != null && params.sourceSessionId !== '') {
		const base = params.sessionsBasePath || DEFAULT_SESSIONS_BASE_PATH;
		return `${base}/session/${params.sourceSessionId}`;
	}
	if (params.seriesId != null && params.seriesId !== '') {
		const base = params.sessionsBasePath || DEFAULT_SESSIONS_BASE_PATH;
		return `${base}/session/${params.seriesId}`;
	}
	return null;
};

const QUERY_SESSION_LIST =
	/^(\/sessions\/[^/]+\/(?:sessionPreview|sessionView))\/?$/;

// UserService's team-discussion link names the session only in its query
// (`…/sessionPreview?sessionId=42&teamDiscussion=1`). That list route renders
// no conversation, so the id moves into the path, the rest of the query stays.
const withQuerySessionInPath = (path: string | null): string | null => {
	if (!path) return path;
	const url = new URL(path, 'http://oriso.invalid');
	const list = QUERY_SESSION_LIST.exec(url.pathname);
	const sessionId = url.searchParams.get('sessionId');
	if (!list || !sessionId) return path;
	url.searchParams.delete('sessionId');
	return `${list[1]}/session/${encodeURIComponent(sessionId)}${url.search}${url.hash}`;
};

// B2 / T24: server action paths may still carry the legacy `threadRootId`
// (UserService B2 pending) — the frontend contract is `?channel=thread:<id>`,
// rewritten once here at the boundary.
const conversationTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'conversation',
	path: rewriteLegacyChannelPath(
		withQuerySessionInPath(buildConversationPath(params))
	)
});

const topicDuplicateTarget = (params: EventActionParams): EventActionTarget => {
	const match = parseTopicDuplicateRoomPath(params.actionPath ?? '');
	if (
		params.sessionsBasePath !== DEFAULT_SESSIONS_BASE_PATH ||
		!match ||
		String(match.caseId) !== String(params.sourceSessionId) ||
		match.roomId !== params.roomRef ||
		params.conversationType !== 'AGENCY_COUNSELLING'
	) {
		return { kind: 'conversation', path: null };
	}
	return {
		kind: 'conversation',
		path: `${DEFAULT_SESSIONS_BASE_PATH}/${match.roomSegment}/${match.caseId}${TOPIC_DUPLICATE_SEARCH}`
	};
};

// FE#1952: the person is already waiting, so the knock goes into the call of
// its conversation (`roomRef`), not only into the conversation.
const knockCallTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'callRoom',
	roomId:
		typeof params.roomRef === 'string' && params.roomRef.trim()
			? params.roomRef
			: null,
	isVideo: params.medium === 'VIDEO',
	path: buildConversationPath(params)
});

const buildGroupChatPath = ({
	seriesId,
	sessionsBasePath
}: EventActionParams): string | null => {
	if (!isGroupChatId(seriesId)) return null;
	return sessionsBasePath === '/sessions/user/view'
		? askerGroupChatPath(seriesId)
		: consultantGroupChatPath(seriesId);
};

const groupChatConversationTarget = (
	params: EventActionParams
): EventActionTarget => ({
	kind: 'conversation',
	path: buildGroupChatPath(params)
});

const groupChatJoinTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'groupChatJoin',
	path: buildGroupChatPath(params)
});

const requestTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'request',
	path: params.actionPath || params.requestsBasePath || null
});

const requestDeniedTarget = (params: EventActionParams): EventActionTarget => {
	// The rejection producer stores the asker path without its view segment.
	const caseId = /^\/sessions\/user\/(?:view\/)?session\/(\d+)$/.exec(
		params.actionPath ?? ''
	)?.[1];
	if (!caseId) return requestTarget(params);

	const numericId = Number(caseId);
	const exact =
		Number.isSafeInteger(numericId) &&
		numericId > 0 &&
		caseId === String(params.sourceSessionId);
	return {
		kind: 'request',
		path: exact
			? `${generatePath(ASKER_SESSION_DETAIL_PATH, { sessionId: caseId })}?${REJECTED_ENQUIRY_QUERY_PARAM}=1`
			: null
	};
};

const draftTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'draft',
	forcedScopeKey: params.forcedScopeKey ?? null,
	path: params.actionPath ?? null
});

// The consumer joins the running call through
// `callManager.joinExistingCall` (NotificationsCenter); it never starts a
// call, which only counsellors do (Frank, 17 Nov 2026). This factory only
// describes the action; provider-specific video integrations must use their
// own adapter and must not be introduced as an implicit fallback here.
const joinTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'join',
	callRoomId: params.callRoomId ?? params.roomRef ?? null,
	isVideo: !!params.isVideo
});

const statusPageTarget = (params: EventActionParams): EventActionTarget => ({
	kind: 'statusPage',
	url: params.statusUrl ?? null
});

const addonTarget = (params: EventActionParams): EventActionTarget => {
	const sessionsBasePath =
		params.sessionsBasePath || DEFAULT_SESSIONS_BASE_PATH;
	const actions = (params.addonActions ?? []).flatMap((action) => {
		const path = addonLinkPath(
			{
				addon: params.addon,
				appId: action.appId,
				slot: action.slot,
				sessionId: params.sourceSessionId
			},
			sessionsBasePath,
			action.params
		);
		return path ? [{ label: action.label, path }] : [];
	});
	return {
		kind: 'addon',
		path:
			addonLinkPath(
				{
					addon: params.addon,
					appId: params.appId,
					slot: params.slot,
					sessionId: params.sourceSessionId
				},
				sessionsBasePath
			) ??
			params.actionPath ??
			null,
		actions
	};
};

// #1159: a deleted advice-seeker chat opens its deletion notice, where the
// counsellor archives it. Navigates like a request: never shown inline, there
// is no conversation left. Entries from before the notice existed carry no
// path and stay inert. Named, so the exclusion set below recognises it.
const deletedAskerTarget = (params: EventActionParams): EventActionTarget =>
	params.actionPath?.startsWith(`${DELETED_ASKER_BASE_PATH}/`) &&
	parseFormerSessionId(
		params.actionPath.slice(DELETED_ASKER_BASE_PATH.length + 1)
	) !== null
		? { kind: 'request', path: params.actionPath }
		: { kind: 'none' };

// #2500: a record with nothing to open, e.g. what a counsellor's absence
// cancelled. Named, so the exclusion set below recognises it.
const noTarget = (): EventActionTarget => ({ kind: 'none' });

// --- Descriptor factory --------------------------------------------------

/**
 * Entries whose target is not a conversation: an enquiry nobody accepted yet
 * (its content stays hidden until then), a draft, a status notice and an
 * entry with nothing to open. Every other entry opens a conversation, so
 * Activity shows it inline (Frank, 2026-11-16: "die meisten Fenster
 * sichtbar", not only messages and calls).
 */
const NO_CONVERSATION_TARGETS = new Set<EventDescriptor['resolveActionTarget']>(
	[
		requestTarget,
		requestDeniedTarget,
		draftTarget,
		statusPageTarget,
		deletedAskerTarget,
		noTarget
	]
);

interface DescriptorSeed {
	family: EventDescriptor['family'];
	category: EventDescriptor['category'];
	icon: EventDescriptor['icon'];
	/** camelCase i18n key segment (decoupled from the dotted event_type). */
	i18nKey: string;
	resolveActionTarget: EventDescriptor['resolveActionTarget'];
}

const descriptor = (
	eventType: string,
	seed: DescriptorSeed
): EventDescriptor => ({
	eventType,
	family: seed.family,
	category: seed.category,
	icon: seed.icon,
	titleTemplate: `notifications.events.${seed.i18nKey}.title`,
	textTemplate: `notifications.events.${seed.i18nKey}.text`,
	resolveActionTarget: seed.resolveActionTarget,
	belongsToConversation: !NO_CONVERSATION_TARGETS.has(
		seed.resolveActionTarget
	)
});

/**
 * Fallback descriptor for unknown / not-yet-described event types. Keeps the
 * timeline robust: an unseeded type still renders (generic system card) rather
 * than crashing. The consumer falls back to the server-provided title/text via
 * `defaultValue` when the template is absent.
 */
export const FALLBACK_DESCRIPTOR: EventDescriptor = {
	eventType: '__fallback__',
	family: 'system',
	category: 'system',
	icon: 'system',
	titleTemplate: 'notifications.events.fallback.title',
	textTemplate: 'notifications.events.fallback.text',
	resolveActionTarget: conversationTarget,
	belongsToConversation: false
};

// --- The registry --------------------------------------------------------

const seeds: EventDescriptor[] = [
	// ----- Existing 6 emitted types -----
	// A request is accepted → the conversation now exists, so it opens the chat.
	descriptor('inquiry.accepted', {
		family: 'requests',
		category: 'system',
		icon: 'requestAccepted',
		i18nKey: 'inquiryAccepted',
		resolveActionTarget: conversationTarget
	}),
	descriptor('message.new', {
		family: 'messages',
		category: 'message',
		icon: 'message',
		i18nKey: 'messageNew',
		resolveActionTarget: conversationTarget
	}),
	// #1535: UserService emits both; without a descriptor they rendered as
	// the generic "Activity" card. The asker receives the first one only.
	descriptor('first_response.received', {
		family: 'messages',
		category: 'system',
		icon: 'message',
		i18nKey: 'firstResponseReceived',
		resolveActionTarget: conversationTarget
	}),
	// Sent to whichever side did not end it, and on automatic clean-up to
	// both — hence the text does not say who ended the chat.
	descriptor('conversation.finished', {
		family: 'messages',
		category: 'system',
		icon: 'message',
		i18nKey: 'conversationFinished',
		resolveActionTarget: conversationTarget
	}),
	descriptor('thread.reply.new', {
		family: 'messages',
		category: 'message',
		icon: 'threadReply',
		i18nKey: 'threadReplyNew',
		resolveActionTarget: conversationTarget
	}),
	// FE#514 / ADR-016: a post in an enquiry's team-only discussion room. The
	// server-emitted actionPath deep-links into the discussion panel.
	descriptor('team.discussion.new', {
		family: 'messages',
		category: 'message',
		icon: 'teamDiscussion',
		i18nKey: 'teamDiscussionNew',
		resolveActionTarget: conversationTarget
	}),
	descriptor('supervisor.added', {
		family: 'system',
		category: 'system',
		icon: 'supervisor',
		i18nKey: 'supervisorAdded',
		resolveActionTarget: conversationTarget
	}),
	descriptor('supervisor.removed', {
		family: 'system',
		category: 'system',
		icon: 'supervisor',
		i18nKey: 'supervisorRemoved',
		resolveActionTarget: conversationTarget
	}),
	descriptor('supervisor.assigned', {
		family: 'system',
		category: 'system',
		icon: 'supervisor',
		i18nKey: 'supervisorAssigned',
		resolveActionTarget: conversationTarget
	}),
	// FE#2494 *6: the counsellor swapped the supervisor; sent to the advice
	// seeker only when the counsellor left "notify" ticked in the swap dialog.
	descriptor('supervisor.replaced', {
		family: 'system',
		category: 'system',
		icon: 'supervisor',
		i18nKey: 'supervisorReplaced',
		resolveActionTarget: conversationTarget
	}),
	descriptor('counselor.renamed', {
		family: 'system',
		category: 'system',
		icon: 'rename',
		i18nKey: 'counselorRenamed',
		resolveActionTarget: conversationTarget
	}),
	descriptor(TOPIC_DUPLICATE_STARTED_EVENT, {
		family: 'system',
		category: 'system',
		icon: 'system',
		i18nKey: 'topicDuplicateStarted',
		resolveActionTarget: topicDuplicateTarget
	}),

	// ----- Requests family (Slice 2 will persist "New client request") -----
	descriptor('request.new', {
		family: 'requests',
		category: 'system',
		icon: 'requestNew',
		i18nKey: 'requestNew',
		resolveActionTarget: requestTarget
	}),
	// A rejected enquiry retains its existing read-only case for the asker.
	descriptor('request.denied', {
		family: 'requests',
		category: 'system',
		icon: 'requestDenied',
		i18nKey: 'requestDenied',
		resolveActionTarget: requestDeniedTarget
	}),
	// A client entering the live-chat waiting room originates from the
	// request/enquiry view (WP-06 Tier 3 — descriptor seeded ahead of the
	// writer).
	descriptor('waiting_room.client.joined', {
		family: 'requests',
		category: 'system',
		icon: 'waitingRoom',
		i18nKey: 'waitingRoomClientJoined',
		resolveActionTarget: requestTarget
	}),

	// ----- Drafts family (self-event; Slice 3 overlay) -----
	descriptor('draft.created', {
		family: 'drafts',
		category: 'system',
		icon: 'draft',
		i18nKey: 'draftCreated',
		resolveActionTarget: draftTarget
	}),

	// ----- Handover family (append-only progression cards; Slice 4) -----
	descriptor('handover.requested', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'handoverRequested',
		resolveActionTarget: conversationTarget
	}),
	descriptor('handover.partial', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'handoverPartial',
		resolveActionTarget: conversationTarget
	}),
	descriptor('handover.all_confirmed', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'handoverAllConfirmed',
		resolveActionTarget: conversationTarget
	}),
	descriptor('handover.auto_confirmed', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'handoverAutoConfirmed',
		resolveActionTarget: conversationTarget
	}),
	descriptor('handover.denied', {
		family: 'handover',
		category: 'system',
		icon: 'handoverDenied',
		i18nKey: 'handoverDenied',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.consent.requested', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'caseHandoverConsentRequested',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.granted', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'caseHandoverGranted',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.consent.declined', {
		family: 'handover',
		category: 'system',
		icon: 'handoverDenied',
		i18nKey: 'caseHandoverConsentDeclined',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.offer.received', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'caseHandoverOfferReceived',
		resolveActionTarget: conversationTarget
	}),
	// The offering counsellor's side of an offer: sent, declined, withdrawn
	// (the recipient also gets "withdrawn"). Staff-only: the advice seeker is
	// never told about a colleague-to-colleague offer.
	descriptor('case.handover.offer.sent', {
		family: 'handover',
		category: 'system',
		icon: 'handover',
		i18nKey: 'caseHandoverOfferSent',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.offer.declined', {
		family: 'handover',
		category: 'system',
		icon: 'handoverDenied',
		i18nKey: 'caseHandoverOfferDeclined',
		resolveActionTarget: conversationTarget
	}),
	descriptor('case.handover.offer.withdrawn', {
		family: 'handover',
		category: 'system',
		icon: 'handoverDenied',
		i18nKey: 'caseHandoverOfferWithdrawn',
		resolveActionTarget: conversationTarget
	}),

	// ----- Calls family (Slice 5) -----
	// Live, joinable call -> Join overlay (does not navigate).
	descriptor('call.started', {
		family: 'calls',
		category: 'system',
		icon: 'callStarted',
		i18nKey: 'callStarted',
		resolveActionTarget: joinTarget
	}),
	descriptor('call.ended', {
		family: 'calls',
		category: 'system',
		icon: 'callEnded',
		i18nKey: 'callEnded',
		resolveActionTarget: conversationTarget
	}),
	descriptor('call.missed', {
		family: 'calls',
		category: 'system',
		icon: 'callMissed',
		i18nKey: 'callMissed',
		resolveActionTarget: conversationTarget
	}),
	// Invitation to a call: one-to-one counselling (sessionId) or group
	// (seriesId). FE#1211: the wording names neither, so it is true for both.
	descriptor('call.invited', {
		family: 'calls',
		category: 'system',
		icon: 'callInvited',
		i18nKey: 'callInvited',
		resolveActionTarget: conversationTarget
	}),

	// FE#1952: someone knocks on the counsellor's direct-link call. One click
	// takes the counsellor into the call of that conversation, where the knock
	// notice lets the person in (Frank, 2026-10-30).
	descriptor('call.knock.requested', {
		family: 'calls',
		category: 'system',
		icon: 'callStarted',
		i18nKey: 'callKnockRequested',
		resolveActionTarget: knockCallTarget
	}),

	// FE#2252: someone asks for a new link after a Direkteinladung expired;
	// the card opens the conversation, the pop-up offers "Neuen Link senden".
	descriptor(DIRECT_INVITATION_RENEWAL_REQUESTED, {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentRequested',
		i18nKey: 'directInvitationRenewalRequested',
		resolveActionTarget: conversationTarget
	}),

	// ----- Appointments family (Figma 2026-07-12; writers still deferred) -----
	descriptor('appointment.requested', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentRequested',
		i18nKey: 'appointmentRequested',
		resolveActionTarget: conversationTarget
	}),
	descriptor('appointment.scheduled', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentScheduled',
		i18nKey: 'appointmentScheduled',
		resolveActionTarget: conversationTarget
	}),
	descriptor('appointment.cancelled', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentCancelled',
		i18nKey: 'appointmentCancelled',
		resolveActionTarget: conversationTarget
	}),
	descriptor('appointment.briefing', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentBriefing',
		i18nKey: 'appointmentBriefing',
		resolveActionTarget: conversationTarget
	}),
	// #2500: the counsellor's absence cancelled the advice seeker's
	// appointment; the card opens the conversation to arrange a new one.
	descriptor('appointment.cancelled.absence', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentCancelled',
		i18nKey: 'appointmentCancelledAbsence',
		resolveActionTarget: conversationTarget
	}),
	// #2500: the counsellor's own record of what their absence cancelled.
	descriptor('absence.appointments.cancelled', {
		family: 'appointments',
		category: 'system',
		icon: 'appointmentCancelled',
		i18nKey: 'absenceAppointmentsCancelled',
		resolveActionTarget: noTarget
	}),

	// ----- Self-help group occurrence lifecycle -----
	descriptor('group_chat.reminder', {
		family: 'appointments',
		category: 'system',
		icon: 'appointment',
		i18nKey: 'groupChatReminder',
		resolveActionTarget: groupChatConversationTarget
	}),
	descriptor('group_chat.opened', {
		family: 'appointments',
		category: 'system',
		icon: 'appointment',
		i18nKey: 'groupChatOpened',
		resolveActionTarget: groupChatJoinTarget
	}),
	descriptor('group_chat.cancelled', {
		family: 'appointments',
		category: 'system',
		icon: 'appointment',
		i18nKey: 'groupChatCancelled',
		resolveActionTarget: groupChatConversationTarget
	}),
	// #2974: the former lead's account was deleted and this person leads now.
	descriptor('group_chat.taken_over', {
		family: 'appointments',
		category: 'system',
		icon: 'appointment',
		i18nKey: 'groupChatTakenOver',
		resolveActionTarget: groupChatConversationTarget
	}),

	// ----- Platform operations (#876) -----
	// A planned maintenance notice to counselling-centre admins. System family:
	// the single system switch decides the pop-up; the feed row always stays.
	descriptor('service.notice.planned', {
		family: 'system',
		category: 'system',
		icon: 'system',
		i18nKey: 'serviceNoticePlanned',
		resolveActionTarget: statusPageTarget
	}),
	// #3064: an advice seeker deleted a chat or their account; the counsellor
	// can read the chat until the date in the text. The row opens the chat.
	descriptor('session.deletion_scheduled', {
		family: 'system',
		category: 'system',
		icon: 'system',
		i18nKey: 'sessionDeletionScheduled',
		resolveActionTarget: conversationTarget
	}),
	// #1159: an advice seeker's chat was deleted. The row opens the deletion
	// notice, from where the counsellor archives it.
	descriptor('session.asker_deleted', {
		family: 'system',
		category: 'system',
		icon: 'system',
		i18nKey: 'sessionAskerDeleted',
		resolveActionTarget: deletedAskerTarget
	}),

	// ----- Add-ons (oriso-addon/v1) -----
	// Title and text come from the add-on per locale (`addonTitle`/`addonText`
	// params); the templates are the generic wording for OS banners.
	descriptor(ADDON_NOTIFICATION_EVENT_TYPE, {
		family: 'system',
		category: 'system',
		icon: 'addon',
		i18nKey: 'addonNotification',
		resolveActionTarget: addonTarget
	})
];

/** event_type → descriptor. */
export const EVENT_DESCRIPTORS: Readonly<Record<string, EventDescriptor>> =
	seeds.reduce<Record<string, EventDescriptor>>((acc, entry) => {
		acc[entry.eventType] = entry;
		return acc;
	}, {});

/** All seeded event types (excludes the fallback). */
export const KNOWN_EVENT_TYPES: ReadonlyArray<string> = seeds.map(
	(entry) => entry.eventType
);

/**
 * Resolve the descriptor for an `event_type`. Never returns null — an unknown
 * type yields {@link FALLBACK_DESCRIPTOR} so the timeline stays robust.
 */
export const getEventDescriptor = (
	eventType: string | null | undefined
): EventDescriptor => {
	if (!eventType) {
		return FALLBACK_DESCRIPTOR;
	}
	return EVENT_DESCRIPTORS[eventType] || FALLBACK_DESCRIPTOR;
};

/** True if the given event type has a seeded (non-fallback) descriptor. */
export const isKnownEventType = (
	eventType: string | null | undefined
): boolean => !!eventType && eventType in EVENT_DESCRIPTORS;
