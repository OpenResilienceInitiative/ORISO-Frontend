import {
	getPassageReplies,
	getPassageRepliesText
} from '../selectionReply/passageReplyContent';
import { extractPassageBlurEvents } from '../selectionReply/passageBlurEvents';
import { stripReplyFallback } from '../../utils/messageRelations';
import {
	getSystemNotificationPreview,
	toMessagePreviewText
} from '../../utils/messagePreviewText';
import { isErstantwortMessage } from '../erstantwort/erstantwortPayload';
import {
	type ChatEndedBy,
	chatEndedText,
	type LeftChatSessionAsker,
	parseMessagePrefixes
} from '../message/messageConstants';
import { askerNameOf } from '../../utils/askerHandle';
import {
	isVoiceMessageFileName,
	voiceDurationMsFromFileName
} from '../../utils/voiceMessageFileName';

export type MatrixRoomPreviewKind =
	| 'text'
	| 'voice'
	| 'audio'
	| 'image'
	| 'video'
	| 'file'
	| 'encrypted'
	| 'first_response'
	| 'user_left_chat'
	| 'inquiry_accepted'
	| 'case_handover_taken_over'
	| 'case_handover_handed_back'
	| 'supervision_active'
	| 'system_notification'
	| 'blurred';

/**
 * B2 / T24 (Frank: preview prefix): the secondary channel the newest message
 * came from, when the frontend can tell. A thread reply carries the
 * `m.thread` relation. Supervision is read from its separately contracted
 * side room, so it does not need to masquerade as a main-room event here.
 */
export type MatrixRoomPreviewChannel = 'thread' | 'supervision';

export interface MatrixRoomPreview {
	kind: MatrixRoomPreviewKind;
	text: string | null;
	/** Absent for the main chat. */
	channel?: MatrixRoomPreviewChannel;
	/**
	 * Length of a voice or audio message in milliseconds, from the event's
	 * `info.duration` (Matrix spec, `m.audio`). Absent when the sender's
	 * client did not record it.
	 */
	durationMs?: number;
	/** USER_LEFT_CHAT only: who ended the chat, when the event says so. */
	endedBy?: ChatEndedBy | null;
	/** USER_LEFT_CHAT only: the advice seeker's username, when it is a name (#2346). */
	username?: string;
	/**
	 * The text is a system notice's stored description: for the advice
	 * seeker it may need its counsellor logins replaced (#2934).
	 */
	isSystemNotice?: boolean;
}

/** The list's translate: a fallback text, or the values of a named line. */
export type PreviewTranslate = (
	key: string,
	option?: string | { name: string }
) => string;

/** A glyph that stands in for a word on the list card's preview line. */
export type ListPreviewGlyph = 'thread' | 'voice';

export interface ListPreviewLine {
	/** Rendered before the text, in this order. */
	glyphs: ListPreviewGlyph[];
	text: string;
	/** See `MatrixRoomPreview.isSystemNotice`. */
	isSystemNotice?: boolean;
}

const pad2 = (value: number) => String(value).padStart(2, '0');

/** 42_300 → "0:42", 754_000 → "12:34", 3_725_000 → "1:02:05". */
export const formatVoiceDuration = (durationMs: number): string => {
	const totalSeconds = Math.round(durationMs / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return hours > 0
		? `${hours}:${pad2(minutes)}:${pad2(seconds)}`
		: `${minutes}:${pad2(seconds)}`;
};

/**
 * The words for a preview without text of its own. A system notice reads as
 * the chat words it (MessageItemComponent); the rest use their list label.
 */
export const toPreviewKindText = (
	kind: MatrixRoomPreviewKind,
	translate: PreviewTranslate,
	isConsultant: boolean,
	endedBy: ChatEndedBy | null = null,
	username?: string,
	asker?: LeftChatSessionAsker | null
): string => {
	if (kind === 'user_left_chat') {
		return chatEndedText(translate, endedBy, isConsultant, username, asker);
	}
	if (kind === 'system_notification') {
		return translate('message.systemNotificationTitle');
	}
	if (kind === 'inquiry_accepted') {
		return translate('notifications.events.inquiryAccepted.text');
	}
	if (kind === 'case_handover_taken_over') {
		return translate('caseHandover.systemMessage.tookOverTitle');
	}
	if (kind === 'case_handover_handed_back') {
		return translate('caseHandover.systemMessage.handBackTitle');
	}
	if (kind === 'supervision_active') {
		return translate('message.supervisionActive.title');
	}
	return translate(`sessionList.preview.${kind}`, kind);
};

/**
 * The list card's preview line: thread and voice use the chat's glyphs, since a word prefix
 * crowds the line; voice reads as glyph plus length, other channels keep their word prefix.
 */
export const toListPreviewLine = (
	preview: MatrixRoomPreview | null,
	translate: PreviewTranslate,
	isConsultant = false,
	{
		roomLoaded = true,
		asker = null
	}: {
		roomLoaded?: boolean;
		/** The card's own advice seeker: the only person a left-chat line names. */
		asker?: LeftChatSessionAsker | null;
	} = {}
): ListPreviewLine => {
	// Nothing read yet is not the same as unreadable: before the first sync
	// fills the room the card says so instead of calling the message encrypted.
	if (!preview && !roomLoaded) {
		return { glyphs: [], text: translate('sessionList.preview.loading') };
	}
	if (!preview || preview.kind === 'encrypted') {
		return {
			glyphs: [],
			text: translate('e2ee.message.encryption.text')
		};
	}
	const glyphs: ListPreviewGlyph[] = [];
	if (preview.channel === 'thread') {
		glyphs.push('thread');
	}
	let text: string;
	if (preview.kind === 'voice') {
		glyphs.push('voice');
		text =
			preview.durationMs === undefined
				? ''
				: formatVoiceDuration(preview.durationMs);
	} else if (preview.kind === 'text') {
		text = preview.text || '';
	} else {
		text = toPreviewKindText(
			preview.kind,
			translate,
			isConsultant,
			preview.endedBy,
			preview.username,
			asker
		);
	}
	if (preview.channel === 'supervision') {
		text = `${translate('sessionList.preview.channel.supervision')} ${text}`;
	}
	return preview.isSystemNotice
		? { glyphs, text, isSystemNotice: true }
		: { glyphs, text };
};

export const getPreviewLastMessageType = (
	isMatrixBackedSession: boolean,
	legacyLastMessageType?: string | null
): string | null =>
	isMatrixBackedSession ? null : legacyLastMessageType || null;

export interface MatrixPreviewEvent {
	getType?: () => string;
	getId?: () => string | undefined;
	isRedacted?: () => boolean;
	getClearContent?: () => Record<string, any>;
	getContent?: () => Record<string, any>;
	getSender?: () => string;
	getTs?: () => number;
}

interface NormalizedIdentity {
	exact: string;
	localpart: string;
	qualified: boolean;
}

const normalizeIdentity = (
	rawValue?: string | null
): NormalizedIdentity | null => {
	const compact = (rawValue || '').trim().toLowerCase();
	if (!compact) return null;
	const username = compact.startsWith('@')
		? compact.slice(1).split(':')[0]
		: compact.split(':')[0];
	return {
		exact: compact,
		localpart: username,
		qualified: compact.startsWith('@') && compact.includes(':')
	};
};

const identityMatches = (
	candidate: string | null | undefined,
	viewers: NormalizedIdentity[]
): boolean => {
	const normalized = normalizeIdentity(candidate);
	if (!normalized) return false;
	return normalized.qualified
		? viewers.some(
				(viewer) =>
					viewer.qualified && viewer.exact === normalized.exact
			)
		: viewers.some((viewer) => viewer.localpart === normalized.localpart);
};

/**
 * A Matrix timeline can contain ADR-008 asides that are only visible to their
 * sender and named recipients. Filter them before deriving list/rail previews
 * so a private message can never become metadata for another consultant.
 */
export const filterVisibleMatrixPreviewEvents = (
	events: MatrixPreviewEvent[],
	currentUserIds: Array<string | null | undefined>
): MatrixPreviewEvent[] => {
	const viewers = currentUserIds
		.map(normalizeIdentity)
		.filter((identity): identity is NormalizedIdentity => !!identity);
	return events.filter((event) => {
		const content = event.getClearContent?.() || event.getContent?.() || {};
		const body = typeof content.body === 'string' ? content.body : '';
		const { visibleToUserIds } = parseMessagePrefixes(body);
		if (!visibleToUserIds.length) return true;
		if (identityMatches(event.getSender?.(), viewers)) return true;
		return visibleToUserIds.some((recipient) =>
			identityMatches(recipient, viewers)
		);
	});
};

/**
 * Messages with a live moderator blur (#2229). Their preview never shows
 * text: the blur positions refer to the rendered message, and a preview that
 * guessed wrong would show the hidden words in the chat list.
 */
const blurredMessageIds = (events: MatrixPreviewEvent[]): Set<string> =>
	new Set(extractPassageBlurEvents(events).map((blur) => blur.targetEventId));

const toPreview = (
	event: MatrixPreviewEvent,
	blurred: Set<string> = new Set()
): MatrixRoomPreview | null => {
	const preview = toUnblurredPreview(event);
	const eventId = event.getId?.();
	if (preview?.text && eventId && blurred.has(eventId)) {
		return { ...preview, kind: 'blurred', text: null };
	}
	return preview;
};

const toUnblurredPreview = (
	event: MatrixPreviewEvent
): MatrixRoomPreview | null => {
	// Deleted: an encrypted message would read as unreadable from here (#3041).
	if (event.isRedacted?.()) return null;

	const eventType = event.getType?.();
	if (eventType === 'm.room.encrypted') {
		const clearContent = event.getClearContent?.();
		if (!clearContent?.msgtype) {
			return { kind: 'encrypted', text: null };
		}
	}
	if (eventType !== 'm.room.message' && eventType !== 'm.room.encrypted') {
		return null;
	}

	const content = event.getClearContent?.() || event.getContent?.() || {};
	if (content?.['m.relates_to']?.rel_type === 'm.replace') {
		return null;
	}
	const preview = toKindPreview(content);
	if (preview && content?.['m.relates_to']?.rel_type === 'm.thread') {
		return { ...preview, channel: 'thread' };
	}
	return preview;
};

/**
 * Answers to marked passages (ADR-022): the list shows what was written —
 * the composer text, else the first written answer — never the `>` quote
 * fallback in `body`. Voice-only answers read as a voice message.
 */
const toPassageRepliesPreview = (
	content: Record<string, any>,
	replies: NonNullable<ReturnType<typeof getPassageReplies>>
): MatrixRoomPreview | null => {
	const written =
		getPassageRepliesText(content) ||
		replies.find((reply) => reply.text)?.text ||
		'';
	const text = toMessagePreviewText(written);
	if (text) {
		return { kind: 'text', text };
	}
	const clip = replies.find((reply) => reply.audio)?.audio;
	if (clip) {
		return { kind: 'voice', text: null, durationMs: clip.durationMs };
	}
	// A quote may be collected without its own answer; it is still the latest
	// message and must not make the list fall back to an older conversation.
	// Excerpts are plain text. Parsing them as HTML could load remote resources.
	const quote = (replies[0]?.excerpt || '').replace(/\s+/g, ' ').trim();
	return quote ? { kind: 'text', text: quote } : null;
};

const toKindPreview = (
	content: Record<string, any>
): MatrixRoomPreview | null => {
	const body = `${content.body || ''}`.trim();
	// MSC2530: with a caption, `body` is the caption and `filename` the name.
	const fileName = `${content.filename || content.body || ''}`.trim();
	switch (content.msgtype) {
		case 'm.text':
		case 'm.notice':
		case 'm.emote': {
			if (isErstantwortMessage(body)) {
				return { kind: 'first_response', text: null };
			}
			const systemNotice = getSystemNotificationPreview(body);
			if (systemNotice === 'user_left_chat') {
				const parsed = parseMessagePrefixes(body);
				const endedBy = parsed.systemNotificationEndedBy;
				const username = askerNameOf(parsed.systemNotificationUsername);
				const notice: MatrixRoomPreview = {
					kind: systemNotice,
					text: null
				};
				if (endedBy) notice.endedBy = endedBy;
				if (username) notice.username = username;
				return notice;
			}
			if (systemNotice) {
				return { kind: systemNotice, text: null };
			}
			const passageReplies = getPassageReplies(content);
			if (passageReplies) {
				return toPassageRepliesPreview(content, passageReplies);
			}
			const text = toMessagePreviewText(stripReplyFallback(body));
			if (!text) return null;
			return parseMessagePrefixes(body).isSystemNotification
				? { kind: 'text', text, isSystemNotice: true }
				: { kind: 'text', text };
		}
		case 'm.audio': {
			const duration = content.info?.duration;
			const recorded = isVoiceMessageFileName(fileName);
			const durationMs =
				typeof duration === 'number' &&
				Number.isFinite(duration) &&
				duration >= 0
					? duration
					: recorded
						? voiceDurationMsFromFileName(fileName)
						: null;
			return {
				kind:
					recorded ||
					Object.prototype.hasOwnProperty.call(
						content,
						'org.matrix.msc3245.voice'
					)
						? 'voice'
						: 'audio',
				text: null,
				...(durationMs === null ? {} : { durationMs })
			};
		}
		case 'm.image':
			return { kind: 'image', text: null };
		case 'm.video':
			return { kind: 'video', text: null };
		case 'm.file':
			return { kind: 'file', text: fileName || null };
		default:
			return null;
	}
};

export const getLatestMatrixRoomPreview = (
	events: MatrixPreviewEvent[]
): MatrixRoomPreview | null => {
	const newestFirst = [...events].sort(
		(a, b) => (b.getTs?.() || 0) - (a.getTs?.() || 0)
	);
	const blurred = blurredMessageIds(events);
	for (const event of newestFirst) {
		const preview = toPreview(event, blurred);
		if (preview) {
			return preview;
		}
	}
	return null;
};

/** A preview plus when it was sent, so a tooltip can date it. */
export interface TimedRoomPreview extends MatrixRoomPreview {
	/** Milliseconds since epoch, from the Matrix event. */
	ts: number;
}

export const getLatestTimedMatrixRoomPreview = (
	events: MatrixPreviewEvent[]
): TimedRoomPreview | null => {
	const newestFirst = [...events].sort(
		(a, b) => (b.getTs?.() || 0) - (a.getTs?.() || 0)
	);
	const blurred = blurredMessageIds(events);
	for (const event of newestFirst) {
		const preview = toPreview(event, blurred);
		if (preview) {
			return { ...preview, ts: event.getTs?.() || 0 };
		}
	}
	return null;
};

/**
 * The newest message PER CHANNEL, from the events already in memory.
 *
 * Frank, 10.09.2026, sketched a tooltip per mark: the thread icon shows the
 * last thread message, the envelope the last main-channel message. An earlier
 * note in this session called that unreachable, because the session DTO
 * carries one preview per conversation. That was true of the DTO and wrong of
 * this layer: `useMatrixSessionPreview` already pulls the room's last 50
 * decrypted events and subscribes to the timeline, and every one of them
 * already says whether it belongs to a thread. Splitting them by channel is a
 * second pass over an array that is in memory anyway — no fetch, no new
 * subscription.
 *
 * THE ONE REAL LIMIT, and it must be said rather than hidden: the window is
 * those 50 events. A channel whose last message is older than that has no
 * preview here, and the caller shows the mark's own label instead of inventing
 * one. Supervision is selected separately from its `sideRoomId` timeline.
 */
export const getRoomPreviewsByChannel = (
	events: MatrixPreviewEvent[]
): { main: TimedRoomPreview | null; thread: TimedRoomPreview | null } => {
	const newestFirst = [...events].sort(
		(a, b) => (b.getTs?.() || 0) - (a.getTs?.() || 0)
	);
	let main: TimedRoomPreview | null = null;
	let thread: TimedRoomPreview | null = null;
	const blurred = blurredMessageIds(events);
	for (const event of newestFirst) {
		if (main && thread) {
			break;
		}
		const preview = toPreview(event, blurred);
		if (!preview) {
			continue;
		}
		const timed: TimedRoomPreview = {
			...preview,
			ts: event.getTs?.() || 0
		};
		if (preview.channel === 'thread') {
			thread = thread ?? timed;
		} else {
			main = main ?? timed;
		}
	}
	return { main, thread };
};
