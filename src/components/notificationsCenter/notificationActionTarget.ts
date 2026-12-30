import { localizedText, sanitizeAddonParams } from '../../addons/addonLink';
import {
	getEventDescriptor,
	requiresExactActionPath
} from './eventDescriptors';
import {
	AddonActionLink,
	AddonNotificationAction,
	EventActionParams
} from './eventDescriptors/types';

type Identifier = string | number | null;

interface NotificationActionInput {
	eventType?: string | null;
	actionPath?: string | null;
	sourceSessionId?: Identifier;
	params?: EventActionParams;
}

const isIdentifier = (value: unknown): value is Identifier =>
	value === null || typeof value === 'string' || typeof value === 'number';

const asNullableString = (value: unknown): string | null | undefined =>
	value === null || typeof value === 'string'
		? (value as string | null)
		: undefined;

/**
 * The shared params contract (#846). Every key the backend emits is listed
 * here, and ORISO-UserService pins the same set in
 * EventNotificationServiceTest.allEmittedParamKeysStayInsideTheSharedFrontendContract —
 * a key missing on either side is a contract break, not a silent drop.
 */
export const EVENT_PARAM_KEYS = [
	'sessionId',
	'sourceSessionId',
	'roomRef',
	'roomId',
	'agencyId',
	'topicId',
	'consultingTypeId',
	'senderName',
	'senderDisplayName',
	'contentClass',
	'recipientRole',
	'conversationType',
	'clientConsent',
	'caseHandoverRequestId',
	// #1714: handover display names (CaseHandoverService producers).
	'requesterName',
	'initiatorName',
	// #1714: accepted before the backend emits it, like `matrixEventId`;
	// absent today, so the wording stays neutral.
	'accessType',
	// #2934: the case went back to a counsellor who had it before.
	'handBack',
	'teamChat',
	'threadRootId',
	'mentioned',
	'seriesId',
	'occurrenceIndex',
	'start',
	'callRoomId',
	'isVideo',
	'forcedScopeKey',
	// #924: added on the frontend first. The backend starts emitting it with
	// ORISO-UserService#961; until then the key is simply absent, which the
	// preview hydration treats as "nothing to correlate".
	'matrixEventId',
	// #876: planned maintenance notice (ORISO-UserService#1343).
	'campaignKey',
	'maintenanceDate',
	'maintenanceStart',
	'maintenanceEnd',
	'statusUrl',
	// #3064: until when a deleted chat can be read (session.deletion_scheduled).
	'readableUntil',
	// FE#1952: which call a direct-link knock is for (call.knock.requested).
	'medium',
	// ADDON_NOTIFICATION (oriso-addon/v1 contract, section 1).
	'addon',
	'appId',
	'slot',
	'important',
	'title',
	'text',
	// At most two buttons of the add-on: label per locale, app, slot and a
	// few ids as params (never content; the feed is stored in plaintext).
	'actions',
	// FE#2252: the invitation a "Neuen Link anfragen" is about
	// (direct_invitation.renewal_requested), for "Neuen Link senden".
	'linkId',
	// ORISO-UserService#1874: the appointment an absence cancelled, as its
	// id only. The feed is stored in plaintext, so the time is never in the
	// params; the card loads it through the appointment endpoint.
	'appointmentId',
	// Why the absence cancelled it (COUNSELLOR_ABSENT); the backend contract
	// emits it, the card's wording does not depend on it yet.
	'reason'
] as const;

const ISO_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const matching = (value: unknown, pattern: RegExp): string | undefined =>
	typeof value === 'string' && pattern.test(value) ? value : undefined;

// Date.UTC would silently shift 2026-02-31 to 3 March; reject it instead.
const calendarDay = (value: unknown): string | undefined => {
	const iso = matching(value, ISO_DATE);
	if (!iso) return undefined;
	const [year, month, day] = iso.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
		? iso
		: undefined;
};

// The link is rendered as an anchor, so only absolute web URLs pass.
const webUrl = (value: unknown): string | undefined => {
	if (typeof value !== 'string') return undefined;
	try {
		const url = new URL(value);
		return url.protocol === 'https:' || url.protocol === 'http:'
			? url.href
			: undefined;
	} catch {
		return undefined;
	}
};

/** The non-blank string values of an object: texts per locale, or add-on params. */
const stringEntries = (value: unknown): Record<string, string> | undefined => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return undefined;
	}
	const texts = Object.fromEntries(
		Object.entries(value as Record<string, unknown>).filter(
			(entry): entry is [string, string] =>
				typeof entry[1] === 'string' && entry[1].trim() !== ''
		)
	);
	return Object.keys(texts).length ? texts : undefined;
};

const MAX_ADDON_ACTIONS = 2;

/** An add-on button as UserService stores it, before parsing. */
interface StoredAddonAction {
	label?: unknown;
	target?: unknown;
}

interface StoredAddonTarget {
	appId?: unknown;
	slot?: unknown;
	params?: unknown;
}

/** Parse only the known, non-content fields accepted by action-target resolvers. */
export const parseEventActionParams = (raw: unknown): EventActionParams => {
	let value: unknown = raw;
	if (typeof raw === 'string') {
		try {
			value = JSON.parse(raw);
		} catch {
			return {};
		}
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		return {};
	}

	const source = value as Record<string, unknown>;
	const params: EventActionParams = {};
	if (isIdentifier(source.sourceSessionId)) {
		params.sourceSessionId = source.sourceSessionId;
	} else if (isIdentifier(source.sessionId)) {
		// #846: the backend emits `sessionId`; accept it as the session ref.
		params.sourceSessionId = source.sessionId;
	}
	if (isIdentifier(source.seriesId)) {
		params.seriesId = source.seriesId;
	}
	params.roomRef =
		asNullableString(source.roomRef) ??
		// #846: team-discussion events carry the room as `roomId`.
		asNullableString(source.roomId);
	// #924: the opaque Matrix event id, so a card can be correlated with the
	// exact message it came from. An identifier, not content (ADR-AT-01).
	params.matrixEventId = asNullableString(source.matrixEventId);
	params.forcedScopeKey = asNullableString(source.forcedScopeKey);
	params.threadRootId = asNullableString(source.threadRootId);
	params.callRoomId = asNullableString(source.callRoomId);
	params.appointmentId = asNullableString(source.appointmentId);
	if (
		typeof source.linkId === 'number' ||
		typeof source.linkId === 'string'
	) {
		params.linkId = source.linkId;
	}
	if (source.medium === 'AUDIO' || source.medium === 'VIDEO') {
		params.medium = source.medium;
	}
	if (typeof source.isVideo === 'boolean' || source.isVideo === null) {
		params.isVideo = source.isVideo as boolean | null;
	}
	if (typeof source.mentioned === 'boolean') {
		params.mentioned = source.mentioned;
	}
	// #846: display metadata (never message content, ADR-AT-01) — feeds the
	// i18n interpolation ({{senderDisplayName}}) and future list rendering.
	params.senderName = asNullableString(source.senderName);
	params.senderDisplayName = asNullableString(source.senderDisplayName);
	params.contentClass = asNullableString(source.contentClass);
	params.recipientRole = asNullableString(source.recipientRole);
	params.conversationType = asNullableString(source.conversationType);
	// #1714: counsellor display names, metadata only (ADR-AT-01).
	params.requesterName = asNullableString(source.requesterName);
	params.initiatorName = asNullableString(source.initiatorName);
	if (source.accessType === 'CO_ACCESS' || source.accessType === 'TAKEOVER') {
		params.accessType = source.accessType;
	}
	if (source.handBack === true) {
		params.handBack = true;
	}
	if (source.teamChat === true) {
		params.teamChat = true;
	}
	const clientConsent = asNullableString(source.clientConsent);
	if (
		clientConsent === 'OPT_IN' ||
		clientConsent === 'OPT_OUT' ||
		clientConsent === 'NONE'
	) {
		params.clientConsent = clientConsent;
	}
	if (isIdentifier(source.caseHandoverRequestId)) {
		params.caseHandoverRequestId = source.caseHandoverRequestId;
	}
	if (isIdentifier(source.agencyId)) {
		params.agencyId = source.agencyId;
	}
	if (isIdentifier(source.topicId)) {
		params.topicId = source.topicId;
	}
	if (isIdentifier(source.consultingTypeId)) {
		params.consultingTypeId = source.consultingTypeId;
	}
	if (isIdentifier(source.occurrenceIndex)) {
		params.occurrenceIndex = source.occurrenceIndex;
	}
	params.start = asNullableString(source.start);
	const campaignKey = asNullableString(source.campaignKey);
	if (campaignKey) params.campaignKey = campaignKey;
	const maintenanceDate = calendarDay(source.maintenanceDate);
	if (maintenanceDate) params.maintenanceDate = maintenanceDate;
	const maintenanceStart = matching(source.maintenanceStart, CLOCK_TIME);
	if (maintenanceStart) params.maintenanceStart = maintenanceStart;
	const maintenanceEnd = matching(source.maintenanceEnd, CLOCK_TIME);
	if (maintenanceEnd) params.maintenanceEnd = maintenanceEnd;
	const readableUntil = asNullableString(source.readableUntil);
	if (readableUntil && Number.isFinite(Date.parse(readableUntil))) {
		params.readableUntil = readableUntil;
	}
	const statusUrl = webUrl(source.statusUrl);
	if (statusUrl) params.statusUrl = statusUrl;
	const addon = asNullableString(source.addon);
	if (addon) params.addon = addon;
	const appId = asNullableString(source.appId);
	if (appId) params.appId = appId;
	const slot = asNullableString(source.slot);
	if (slot) params.slot = slot;
	if (typeof source.important === 'boolean') {
		params.important = source.important;
	}
	const addonTitle = stringEntries(source.title);
	if (addonTitle) params.addonTitle = addonTitle;
	const addonText = stringEntries(source.text);
	if (addonText) params.addonText = addonText;
	const addonActions = (Array.isArray(source.actions) ? source.actions : [])
		.slice(0, MAX_ADDON_ACTIONS)
		.flatMap((raw): AddonNotificationAction[] => {
			// Object() turns anything into an object without asserting its shape.
			const action: StoredAddonAction = Object(raw);
			const target: StoredAddonTarget = Object(action.target);
			const label = stringEntries(action.label);
			const appId = asNullableString(target.appId);
			const slot = asNullableString(target.slot);
			return label && appId && slot
				? [
						{
							label,
							appId,
							slot,
							params: sanitizeAddonParams(
								stringEntries(target.params)
							)
						}
					]
				: [];
		});
	if (addonActions.length) params.addonActions = addonActions;
	return params;
};

// `de@informal` is an i18next code, not a BCP 47 tag; Intl would throw on it.
const intlLocale = (language: string | undefined): string =>
	(language || 'de').split('@')[0] || 'de';

/** Formats in the reader's language; German where Intl rejects that tag. */
export const inReaderLocale = (
	format: (locale: string) => string,
	language?: string
): string => {
	try {
		return format(intlLocale(language));
	} catch {
		return format('de');
	}
};

/** A calendar day as the reader writes it ("15. Oktober 2026"). */
const formatMaintenanceDate = (iso: string, language?: string): string => {
	const [year, month, day] = iso.split('-').map(Number);
	const date = new Date(Date.UTC(year, month - 1, day, 12));
	const options: Intl.DateTimeFormatOptions = {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC'
	};
	return inReaderLocale(
		(locale) => date.toLocaleDateString(locale, options),
		language
	);
};

/** A moment in the reader's own time zone: "27.12.2026, 10:00". */
const formatMoment = (iso: string, language?: string): string =>
	inReaderLocale(
		(locale) =>
			new Date(iso).toLocaleString(locale, {
				day: '2-digit',
				month: '2-digit',
				year: 'numeric',
				hour: '2-digit',
				minute: '2-digit'
			}),
		language
	);

/**
 * String/number values from parsed params, for i18n interpolation. i18next
 * escapes interpolated values by default, and params never carry message
 * content (ADR-AT-01).
 */
export const toInterpolationValues = (
	params: EventActionParams | undefined,
	language?: string
): Record<string, string | number> => {
	const values: Record<string, string | number> = {};
	Object.entries(params || {}).forEach(([key, value]) => {
		if (typeof value === 'string' || typeof value === 'number') {
			values[key] = value;
		}
	});
	// #2934, #2974: the booleans the wording reads; strings are what templates take.
	if (params?.handBack === true) {
		values.handBack = 'true';
	}
	if (params?.teamChat === true) {
		values.teamChat = 'true';
	}
	// The team-discussion template renders {{senderDisplayName}} — fall back
	// to the plain sender label, and always define the key so a missing
	// value renders empty instead of a raw "{{senderDisplayName}}".
	if (!values.senderDisplayName) {
		values.senderDisplayName = values.senderName ?? '';
	}
	// #876: the day is localised here; the times are already the operator's
	// wall clock. Missing values render empty, never as a raw placeholder.
	values.maintenanceDate = params?.maintenanceDate
		? formatMaintenanceDate(params.maintenanceDate, language)
		: '';
	// #3064: missing renders empty, never as a raw placeholder.
	values.readableUntil = params?.readableUntil
		? formatMoment(params.readableUntil, language)
		: '';
	values.maintenanceStart ??= '';
	values.maintenanceEnd ??= '';
	// #2500: how many appointments and group dates an absence cancelled.
	values.cancelled ??= '';
	const addonTitle = localizedText(params?.addonTitle, language);
	if (addonTitle) values.addonTitle = addonTitle;
	const addonText = localizedText(params?.addonText, language);
	if (addonText) values.addonText = addonText;
	return values;
};

/**
 * Whether an item's action is the public status page, and its validated URL
 * (null when the item has none, so the consumer offers no action at all).
 */
export const resolveStatusPageAction = (
	item: NotificationActionInput | null | undefined
): { linksToStatusPage: boolean; url: string | null } => {
	const target = getEventDescriptor(item?.eventType).resolveActionTarget({
		...(item?.params || {})
	});
	return target.kind === 'statusPage'
		? { linksToStatusPage: true, url: webUrl(target.url) ?? null }
		: { linksToStatusPage: false, url: null };
};

/** The status page a planned maintenance notice links to, or null. */
export const resolveNotificationStatusPageUrl = (
	item: NotificationActionInput
): string | null => resolveStatusPageAction(item).url;

export const resolveNotificationActionPath = (
	item: NotificationActionInput,
	sessionsBasePath: string,
	// #846: request-origin events resolve against the enquiry list — without
	// this, requestTarget fell through to null and the consumer navigated to
	// the bare sessions root.
	requestsBasePath?: string | null
): string | null => {
	if (
		requiresExactActionPath(item.eventType) &&
		(item.sourceSessionId == null ||
			String(item.sourceSessionId) !==
				String(item.params?.sourceSessionId))
	) {
		return null;
	}
	const target = getEventDescriptor(item.eventType).resolveActionTarget({
		...(item.params || {}),
		actionPath: item.actionPath,
		sourceSessionId: item.sourceSessionId ?? item.params?.sourceSessionId,
		sessionsBasePath,
		requestsBasePath
	});

	return target.kind === 'conversation' ||
		target.kind === 'groupChatJoin' ||
		target.kind === 'request' ||
		target.kind === 'draft' ||
		target.kind === 'addon' ||
		// FE#1952: where a knock lands once its call is started (or cannot be).
		target.kind === 'callRoom'
		? target.path
		: null;
};

/** A started call that is already over opens like its `call.ended` card: its conversation. */
export const resolveEndedCallConversationPath = (
	item: NotificationActionInput,
	sessionsBasePath: string
): string | null =>
	resolveNotificationActionPath(
		{ ...item, eventType: 'call.ended' },
		sessionsBasePath
	);

/**
 * The add-on's own buttons of an add-on notification, each with the path it opens; empty for
 * every other notification and for add-on notifications without buttons.
 */
export const resolveAddonNotificationActions = (
	item: NotificationActionInput | null | undefined,
	sessionsBasePath: string
): AddonActionLink[] => {
	if (!item) return [];
	const target = getEventDescriptor(item.eventType).resolveActionTarget({
		...item.params,
		actionPath: item.actionPath,
		sourceSessionId: item.sourceSessionId ?? item.params?.sourceSessionId,
		sessionsBasePath
	});
	return target.kind === 'addon' ? target.actions : [];
};
