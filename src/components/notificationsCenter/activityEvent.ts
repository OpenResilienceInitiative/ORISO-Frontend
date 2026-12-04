import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import type { ListItemIdentity } from '../../utils/listItemSelection';
import { getMatrixClientService } from '../../services/matrixClientRegistry';
import { isGroupChatId } from '../groupChat/consultantGroupChatPath';
import { getEventDescriptor, isKnownEventType } from './eventDescriptors';
import { renderEventStrings } from './eventDescriptors/renderEventStrings';
import {
	inReaderLocale,
	resolveNotificationActionPath,
	toInterpolationValues
} from './notificationActionTarget';
import type { PreviewChannelKind } from './previewCapabilities';
import { resolvePreviewChannel } from './previewChannel';

/**
 * #1824: the facts of one activity event, derived in ONE place from the feed
 * row. NotificationsCenter, the D1 rule and the conversation preview read
 * them from here instead of each parsing `params` and `actionPath` again.
 *
 * #1888 moved the session, route, case-handover and display derivations
 * here as well; the action target stays with the event descriptors.
 */
export type ActivityEventRow = Pick<
	NotificationFeedItem,
	'eventType' | 'category' | 'actionPath' | 'sourceSessionId' | 'params'
> &
	Partial<Pick<NotificationFeedItem, 'title' | 'text'>>;

export type ActivityEventCategory = 'system' | 'message';

export interface ActivityEventConversation {
	/** The Matrix room the event happened in (main, side or team room). */
	roomId: string | null;
	/** The counselling session; never a series id. */
	sessionId: number | null;
	channelKind: PreviewChannelKind | null;
	threadRootId: string | null;
}

/**
 * #847: params.roomRef when the backend sent it (#846), else the room segment
 * of the stored actionPath (/sessions/<role>/<list>/<roomId>/<sessionId>).
 */
export const activityEventRoomId = (row: ActivityEventRow): string | null => {
	if (row?.params?.roomRef) {
		return String(row.params.roomRef);
	}
	const path = row?.actionPath;
	if (!path) {
		return null;
	}
	const roomSegment = String(path)
		.split('?')[0]
		.split('/')
		.filter(Boolean)
		.find(
			(segment) => segment.startsWith('!') || segment.startsWith('%21')
		);
	if (!roomSegment) {
		return null;
	}
	// A stored path is backend data: bad percent-encoding must not throw.
	try {
		return decodeURIComponent(roomSegment);
	} catch {
		return null;
	}
};

/**
 * WP-06: registry-driven for known event types; unknown or local-only types
 * keep the legacy heuristic (the row's own category, or a thread link).
 */
export const activityEventCategory = (
	row: ActivityEventRow
): ActivityEventCategory => {
	if (isKnownEventType(row?.eventType)) {
		return getEventDescriptor(row.eventType).category;
	}
	if (row?.category === 'message') {
		return 'message';
	}
	return resolvePreviewChannel(row ?? {}).threadRootId ? 'message' : 'system';
};

export const isMessageActivityEvent = (row: ActivityEventRow): boolean =>
	activityEventCategory(row) === 'message';

/**
 * #2226, widened 2026-11-16 (Frank: "die meisten Fenster sichtbar"): every
 * entry that belongs to a conversation shows it, like a message entry — calls,
 * appointments, case handovers, supervision changes, "chat finished",
 * "request accepted". Only an entry that names its room can: without one there
 * is no conversation to show and the entry keeps its detail view; the same
 * when this app has not joined that room (see isJoinedMatrixRoom). Showing
 * never joins a call. The preview's own rules (curtain, session access) still
 * decide what is visible.
 */
/**
 * #2226 review: whether this app has joined the room, so the preview can show
 * its messages. An appointment entry may name a room the counsellor's client
 * does not have yet, or a group that has not started.
 */
export const isJoinedMatrixRoom = (roomId: string): boolean =>
	getMatrixClientService()
		?.getClient?.()
		?.getRoom?.(roomId)
		?.getMyMembership?.() === 'join';

/** Entries that ask for a decision answered in Activity's detail view. */
const DECISION_EVENT_TYPES = new Set(['case.handover.consent.requested']);

/** The chat still needs a decision event after the user opens it in Activity. */
export const shouldMarkActivityEventReadOnOpen = (
	row: Pick<ActivityEventRow, 'eventType'>
): boolean => !DECISION_EVENT_TYPES.has(row.eventType);

export const showsConversationPreview = (
	row: ActivityEventRow,
	isJoinedRoom: (roomId: string) => boolean = isJoinedMatrixRoom
): boolean => {
	if (isMessageActivityEvent(row)) return true;
	if (!isKnownEventType(row?.eventType)) return false;
	if (getEventDescriptor(row.eventType).belongsToConversation !== true)
		return false;
	// A request for the advice seeker's decision keeps its detail view: the
	// approve/decline buttons live there, the conversation has none (#2275
	// review).
	if (DECISION_EVENT_TYPES.has(row.eventType)) return false;
	// Without a joined room the preview could only say "not available", so the
	// entry keeps its detail view and "Next notification".
	const roomId = activityEventRoomId(row);
	return roomId !== null && isJoinedRoom(roomId);
};

// Backend ids are positive integers written as digits; anything else is
// unusable rather than coerced ('1e3', ' 7', '1.5').
const toPositiveId = (value: unknown): number | null => {
	if (value === undefined || value === null) {
		return null;
	}
	const text = String(value);
	if (!/^\d+$/.test(text)) {
		return null;
	}
	const parsed = Number(text);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

/** The counselling session of an event; never a series id. */
export const activityEventSessionId = (
	row: Pick<ActivityEventRow, 'sourceSessionId' | 'params'>
): number | null =>
	toPositiveId(row?.sourceSessionId) ??
	toPositiveId(row?.params?.sourceSessionId);

const pathQuery = (path?: string | null): URLSearchParams =>
	new URLSearchParams(String(path || '').split('?')[1] || '');

/**
 * Identity of the event's destination for route-derived selection. Circle
 * lifecycle cards use the chat namespace even when the producer also writes
 * its Series ID into sourceSessionId.
 */
export const activityEventRouteIdentity = (
	row: ActivityEventRow
): ListItemIdentity => {
	const seriesId = row?.params?.seriesId;
	if (
		row?.eventType === 'group_chat.reminder' ||
		row?.eventType === 'group_chat.opened' ||
		row?.eventType === 'group_chat.cancelled'
	) {
		return { chatId: isGroupChatId(seriesId) ? String(seriesId) : null };
	}
	const sessionId = activityEventSessionId(row);
	if (sessionId !== null) {
		return { sessionId: String(sessionId) };
	}
	if (seriesId != null && seriesId !== '') {
		return { sessionId: String(seriesId) };
	}
	const match = String(row?.actionPath || '').match(/\/(\d+)(?:\?|$)/);
	return { sessionId: match?.[1] || null };
};

const sentRequestId = (row: ActivityEventRow): unknown => {
	const sent = row?.params?.caseHandoverRequestId;
	return sent != null && sent !== ''
		? sent
		: pathQuery(row?.actionPath).get('caseHandoverRequestId') || null;
};

/**
 * Whether the event names a case-handover request at all, readable or not.
 * An older producer names none; a garbled id is still somebody's request.
 */
export const activityEventNamesCaseHandoverRequest = (
	row: ActivityEventRow
): boolean => sentRequestId(row) !== null;

/** The case-handover request: params first, else the stored path's query. */
export const activityEventCaseHandoverRequestId = (
	row: ActivityEventRow
): number | null => toPositiveId(sentRequestId(row));

/**
 * WP-06: the visible strings from the event descriptor's i18n templates
 * (ADR-AT-01 — the server record is text-free), falling back to the server's
 * title/text until the strict text-free migration (Slice 2).
 */
export const describeActivityEvent = (
	row: ActivityEventRow,
	translate: (key: string, options?: Record<string, unknown>) => string,
	language?: string,
	appointmentStart?: string | null
) => {
	const descriptor = getEventDescriptor(row?.eventType);
	const { title, text } = renderEventStrings(descriptor, translate, {
		fallbackTitle: row?.title,
		fallbackText: row?.text,
		// #846: params metadata feeds placeholders such as {{senderDisplayName}}.
		interpolation: {
			...toInterpolationValues(row?.params, language),
			...appointmentTimeValues(appointmentStart, language)
		}
	});
	return { descriptor, title, text };
};

/**
 * ORISO-UserService#1874: the appointment's start, loaded through the
 * appointment endpoint because the plaintext feed no longer carries it, as
 * the viewer's local day and clock time. Nothing when it is unknown.
 */
export const appointmentTimeValues = (
	start: string | null | undefined,
	language?: string
): { appointmentDate?: string; appointmentTime?: string } => {
	const date = start ? new Date(start) : null;
	if (!date || Number.isNaN(date.getTime())) return {};
	return {
		appointmentDate: inReaderLocale(
			(locale) =>
				date.toLocaleDateString(locale, {
					day: 'numeric',
					month: 'long',
					year: 'numeric'
				}),
			language
		),
		appointmentTime: inReaderLocale(
			(locale) =>
				date.toLocaleTimeString(locale, {
					hour: '2-digit',
					minute: '2-digit'
				}),
			language
		)
	};
};

/** Where a message-like event lives: room, session, channel and thread. */
export const activityEventConversation = (
	row: ActivityEventRow
): ActivityEventConversation => {
	const channel = resolvePreviewChannel(row ?? {});
	return {
		roomId: activityEventRoomId(row),
		sessionId: activityEventSessionId(row),
		channelKind: channel.kind,
		threadRootId: channel.threadRootId
	};
};

/**
 * Frank, 2026-11-17: an appointment entry that names no conversation (no
 * room, path, case or series) leads to the calendar ("Meine Termine"). One
 * that names its conversation keeps it, joined or not, so a group entry
 * keeps its join view (#2275 review). Whether a path exists does not depend
 * on the list it would be built on, hence the empty base path.
 */
export const leadsToCalendar = (row: ActivityEventRow): boolean =>
	isKnownEventType(row?.eventType) &&
	getEventDescriptor(row.eventType).family === 'appointments' &&
	activityEventRoomId(row) === null &&
	resolveNotificationActionPath(row, '') === null;
