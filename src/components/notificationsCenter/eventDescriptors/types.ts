/**
 * WP-06 Activity Timeline — Event-descriptor registry (Slice 0a).
 *
 * Types for the single registry that turns a typed, text-free server record
 * (`event_notification`) into a rendered timeline card. See:
 *   - ORISO-Frontend/CONTEXT.md  (glossary: "Event descriptor", "Event family",
 *     "Action target")
 *   - ADR-AT-01 (Storage & E2EE boundary): the server stores only `event_type`,
 *     reference IDs and structured params — NO rendered display text. Every
 *     visible string is rendered client-side from the i18n templates referenced
 *     here.
 *
 * This module is intentionally pure (no React / no SVG imports) so it can be
 * unit-tested in isolation and so the descriptor data stays serialisable. The
 * SVG components are resolved separately via `icons.tsx` keyed by `EventIconId`.
 */

/**
 * The grouping an event type belongs to — drives the timeline filter chips and
 * shared iconography. Mirrors the families listed in CONTEXT.md.
 * `appointments` is reserved (the family exists in the design) but no
 * appointment event types are seeded yet — Appointment lifecycle events are
 * deferred (WP-06 "Out of scope / deferred").
 */
export type EventFamily =
	| 'requests'
	| 'messages'
	| 'drafts'
	| 'handover'
	| 'calls'
	| 'system'
	| 'appointments';

/**
 * Whether the event carries a chat-message preview (`message`) or is a
 * business/system fact (`system`). Matches the existing
 * `event_notification.category` contract used by `NotificationsCenter` to
 * decide whether to hydrate a Matrix chat preview.
 */
export type EventCategory = 'system' | 'message';

/**
 * Stable identifier for the icon of an event type. Resolved to an SVG React
 * component by `icons.tsx`. Kept as a string id (not the component itself) so
 * this module stays free of SVG/React imports.
 */
export type EventIconId =
	| 'requestNew'
	| 'requestAccepted'
	| 'requestDenied'
	| 'message'
	| 'threadReply'
	| 'draft'
	| 'handover'
	| 'handoverDenied'
	| 'callStarted'
	| 'callEnded'
	| 'callMissed'
	| 'callInvited'
	| 'supervisor'
	| 'rename'
	| 'appointment'
	| 'appointmentRequested'
	| 'appointmentScheduled'
	| 'appointmentCancelled'
	| 'appointmentBriefing'
	| 'waitingRoom'
	| 'teamDiscussion'
	| 'addon'
	| 'system';

/**
 * The structured params a descriptor may use to resolve its action target.
 * Today only a subset is populated by the backend (`actionPath`,
 * `sourceSessionId`); the remainder is forward-looking for Slices 2–5 and for
 * the strict text-free record migration (ADR-AT-01). Everything is optional so
 * resolution degrades gracefully while the backend is incremental.
 */
export interface EventActionParams {
	/** Pre-built navigation path emitted by the producer today (origin-encoded). */
	actionPath?: string | null;
	/** Session id the event belongs to, when known. */
	sourceSessionId?: string | number | null;
	/** Stable self-help group Series id, used when no materialized Session id exists. */
	seriesId?: string | number | null;
	/** Matrix room id / RC group id, when known. */
	roomRef?: string | null;
	/** Opaque Matrix event id used only for local E2EE preview correlation. */
	matrixEventId?: string | null;
	/** Draft resume scope key (`forcedScopeKey`) for draft events. */
	forcedScopeKey?: string | null;
	/** Thread root id for thread-scoped message events. */
	threadRootId?: string | null;
	/** Whether the recipient was @-mentioned (drives the mention sound slot, #576). */
	mentioned?: boolean | null;
	/** Immutable call identity supplied by the authenticated lifecycle producer. */
	callId?: string | null;
	callType?: 'audio' | 'video' | null;
	/** Live-call room id for `join` targets (Slice 5). */
	callRoomId?: string | null;
	/** Whether a live call is video (Slice 5). */
	isVideo?: boolean | null;
	/** FE#1952: which call a direct-link knock is for. */
	medium?: 'AUDIO' | 'VIDEO' | null;
	/** FE#2252: the Direkteinladung a "Neuen Link anfragen" is about. */
	linkId?: string | number;
	/** Sender label (metadata only, ADR-AT-01 — never message content). */
	senderName?: string | null;
	/** Sender display name for i18n interpolation ({{senderDisplayName}}). */
	senderDisplayName?: string | null;
	/** Coarse content class (text / attachment / …), metadata only. */
	contentClass?: string | null;
	/** Which role received this row (user / consultant). */
	recipientRole?: string | null;
	conversationType?: string | null;
	/** Case Handover consent variant; metadata only, never conversation content. */
	clientConsent?: 'OPT_IN' | 'OPT_OUT' | 'NONE' | null;
	/** Exact scoped Case Handover request opened by a recipient offer. */
	caseHandoverRequestId?: string | number | null;
	/** Counsellor who receives access (PULL requester or PUSH recipient). */
	requesterName?: string | null;
	/** Counsellor who started a PUSH offer. */
	initiatorName?: string | null;
	/** Frozen server handover semantics; never inferred from a reason label. */
	accessType?: 'CO_ACCESS' | 'TAKEOVER' | null;
	/** #2934: the case went back to a counsellor who had it before. */
	handBack?: boolean;
	/** #2974: the taken-over group is an internal group chat, not a circle. */
	teamChat?: boolean;
	/** Agency the enquiry belongs to (request events). */
	agencyId?: string | number | null;
	/** Main topic of the enquiry (request events). */
	topicId?: string | number | null;
	/** Consulting type of the enquiry (request events). */
	consultingTypeId?: string | number | null;
	/** Occurrence index for recurring group chats. */
	occurrenceIndex?: string | number | null;
	/** ISO start timestamp for group-chat occurrences. No longer emitted (ORISO-UserService#1874). */
	start?: string | null;
	/**
	 * ORISO-UserService#1874: the appointment the event is about. Its time is
	 * not in the plaintext feed; the card loads it by this id.
	 */
	appointmentId?: string | null;
	/**
	 * Base path for the signed-in user's conversation list, e.g.
	 * `/sessions/consultant/sessionView` or `/sessions/user/view`. The consumer
	 * passes this because it depends on the user's authority.
	 */
	sessionsBasePath?: string | null;
	/** Base path for the request/enquiry list, when different from sessions. */
	requestsBasePath?: string | null;
	/** #876 planned maintenance: operator campaign key (not displayed). */
	campaignKey?: string | null;
	/** #876 planned maintenance day, ISO `YYYY-MM-DD` (operator wall clock). */
	maintenanceDate?: string | null;
	/** #876 planned maintenance start, `HH:mm`. */
	maintenanceStart?: string | null;
	/** #876 planned maintenance end, `HH:mm`. */
	maintenanceEnd?: string | null;
	/** #2500: how many appointments and group dates an absence cancelled. */
	cancelled?: number | null;
	/** #3064: until when a deleted chat can still be read (ISO). */
	readableUntil?: string | null;
	/** #876 public status page; only http(s) survives parsing. */
	statusUrl?: string | null;
	/** ADDON_NOTIFICATION: the add-on, its app and the slot a click opens. */
	addon?: string | null;
	appId?: string | null;
	slot?: string | null;
	important?: boolean | null;
	/** ADDON_NOTIFICATION: plain-text title and text per locale, written by the add-on. */
	addonTitle?: Record<string, string> | null;
	addonText?: Record<string, string> | null;
	/** ADDON_NOTIFICATION: the add-on's own buttons, at most two, instead of the default one. */
	addonActions?: AddonNotificationAction[] | null;
}

/** One button of an add-on notification: its label per locale and where it leads. */
export interface AddonNotificationAction {
	label: Record<string, string>;
	appId: string;
	slot: string;
	params: Record<string, string>;
}

/** A resolved add-on button: its label per locale and the in-app path it opens. */
export interface AddonActionLink {
	label: Record<string, string>;
	path: string;
}

/**
 * Where an event's primary action button takes the user. Rule = ORIGIN
 * (CONTEXT.md "Action target"): chat events → the conversation;
 * request-originating events → the request view; a draft → resume where it
 * lives; a live call → Join (does not navigate — joins the call).
 *
 * This is pure data: resolving a target performs no navigation and no side
 * effect. The consumer decides how to act on each `kind`.
 */
export type EventActionTarget =
	| { kind: 'conversation'; path: string | null }
	| { kind: 'groupChatJoin'; path: string | null }
	| { kind: 'request'; path: string | null }
	| { kind: 'draft'; forcedScopeKey: string | null; path: string | null }
	| { kind: 'join'; callRoomId: string | null; isVideo: boolean }
	// FE#1952: a knock on a direct-link call. One click starts (or is already
	// in) the call of the conversation `roomId`; `path` opens that conversation.
	| {
			kind: 'callRoom';
			roomId: string | null;
			isVideo: boolean;
			path: string | null;
	  }
	// #876: opens the public status page in a new tab; never an in-app route.
	| { kind: 'statusPage'; url: string | null }
	| { kind: 'addon'; path: string | null; actions: AddonActionLink[] }
	| { kind: 'none' };

/**
 * The per-event-type definition that owns everything needed to render that
 * event: its icon, family, category, i18n title/text templates, and how to
 * resolve its action target.
 */
export interface EventDescriptor {
	/** The canonical `event_type` string this descriptor describes. */
	eventType: string;
	family: EventFamily;
	category: EventCategory;
	icon: EventIconId;
	/** i18n key for the card title (rendered client-side, ADR-AT-01). */
	titleTemplate: string;
	/** i18n key for the card body text (rendered client-side, ADR-AT-01). */
	textTemplate: string;
	/** Origin-based action target. Pure — returns a descriptor, never navigates. */
	resolveActionTarget: (params: EventActionParams) => EventActionTarget;
	/**
	 * The entry belongs to a conversation (a case, a group or its call or
	 * meeting), so Activity shows that conversation like a message entry.
	 * False for an enquiry not yet accepted, a draft and a status notice.
	 */
	belongsToConversation?: boolean;
}
