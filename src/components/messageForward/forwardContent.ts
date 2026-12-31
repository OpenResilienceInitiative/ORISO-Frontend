/**
 * The content of a forwarded message (P1 v2.0.21, FE#2926).
 *
 * A forward is a new `m.room.message` in the target room. The matrix SDK
 * encrypts it for that room like any other message. An attachment keeps its
 * `file` (the `mxc://` URL plus its key): the bytes are not uploaded again,
 * only the key travels, encrypted, into the target room — the way Element
 * forwards (Frank, F3: A).
 *
 * Only what the message IS gets copied. Replies, threads, mentions, edits and
 * answered passages point at events of the source room and are dropped. The
 * origin (who wrote it, when) is stored under `org.oriso.forwarded` so the
 * target can show "Weitergeleitet"; forwarding a forward keeps the first
 * origin.
 */

import { stripReplyFallback } from '../../utils/messageRelations';
import { PASSAGE_REPLIES_KEY } from '../selectionReply/passageReplyContent';

export const FORWARD_CONTENT_KEY = 'org.oriso.forwarded';

export interface ForwardOrigin {
	/** Display name of the person who wrote the original message. */
	senderName: string;
	/** Epoch ms of the original message. */
	ts: number;
	/**
	 * Matrix id of the original message. Copies made before #2976 have none;
	 * their pictures are not AI-checked.
	 */
	eventId?: string;
}

/** The media metadata of an `m.room.message` (`info`) a forward copies. */
export interface ForwardMediaInfo {
	'mimetype'?: string;
	'size'?: number;
	'w'?: number;
	'h'?: number;
	'duration'?: number;
	'org.oriso.media_check_state'?: string;
}

/** An encrypted attachment (`file`): its URL and the key to read it. */
export interface ForwardEncryptedFile {
	url: string;
	key: {
		k: string;
		alg: string;
		[field: string]: string | boolean | string[];
	};
	iv: string;
	hashes: { [algorithm: string]: string };
	v: string;
}

/** The parts of an `m.room.message` content this feature reads or writes. */
export interface ForwardMessageContent {
	'msgtype'?: string;
	'body'?: string;
	'format'?: string;
	'formatted_body'?: string;
	'filename'?: string;
	'file'?: ForwardEncryptedFile;
	'url'?: string;
	'info'?: ForwardMediaInfo;
	'm.relates_to'?: {
		'rel_type'?: string;
		'event_id'?: string;
		'm.in_reply_to'?: { event_id?: string };
	};
	'm.new_content'?: ForwardMessageContent;
	'm.mentions'?: { user_ids?: string[]; room?: boolean };
	'org.oriso.passage_replies'?: ReadonlyArray<{ eventId?: string }>;
	'org.oriso.forwarded'?: Partial<ForwardOrigin>;
}

const MAX_SENDER_NAME = 120;
/* A plausible message time: after 2000 and at most a day ahead. Anything
   else is not shown as "Weitergeleitet". */
const MIN_TS = Date.UTC(2000, 0, 1);
const MAX_FUTURE_MS = 24 * 60 * 60 * 1000;

/* Event content comes from other clients: a field may hold anything. A
   value counts as text only when it is a real string; nothing is coerced
   (an object with a broken `toString` must not throw while history loads). */
export const isText = (value: string | undefined): value is string =>
	Object.prototype.toString.call(value) === '[object String]';

const asText = (value: string | undefined): string | undefined =>
	isText(value) ? `${value}` : undefined;

/* Matrix limits an event id to 255 bytes; it starts with "$". */
const EVENT_ID = /^\$[\x21-\x7e]{1,254}$/;

const readOriginEventId = (
	content: ForwardMessageContent | null | undefined
): string | undefined => {
	const eventId = asText(content?.[FORWARD_CONTENT_KEY]?.eventId);
	return eventId && EVENT_ID.test(eventId) ? eventId : undefined;
};

/**
 * Which message a copy was made from (#2976): its id, `null` when the content
 * says "forwarded" but not from which message, `undefined` when it does not
 * say "forwarded" at all.
 */
export const readForwardOriginEventId = (
	content: ForwardMessageContent | null | undefined
): string | null | undefined =>
	content?.[FORWARD_CONTENT_KEY] === undefined
		? undefined
		: (readOriginEventId(content) ?? null);

export const readForwardOrigin = (
	content: ForwardMessageContent | null | undefined
): ForwardOrigin | null => {
	const raw = content?.[FORWARD_CONTENT_KEY];
	const senderName = asText(raw?.senderName)?.trim();
	const ts = raw?.ts;
	if (
		!senderName ||
		ts === undefined ||
		!Number.isFinite(ts) ||
		ts < MIN_TS ||
		ts > Date.now() + MAX_FUTURE_MS
	) {
		return null;
	}
	const eventId = readOriginEventId(content);
	return {
		senderName: senderName.slice(0, MAX_SENDER_NAME),
		ts,
		...(eventId && { eventId })
	};
};

const copyInfo = (
	info: ForwardMediaInfo | undefined
): ForwardMediaInfo | undefined => {
	if (!info) {
		return undefined;
	}
	const { 'org.oriso.media_check_state': checkState, ...rest } = info;
	// Only a fail-closed verdict may travel; a sender cannot mark media safe.
	if (checkState === 'blocked') {
		return { ...rest, 'org.oriso.media_check_state': checkState };
	}
	return rest;
};

/** Answered passages quote other messages in their body: never forwarded. */
export const hasPassageReplies = (content: ForwardMessageContent): boolean =>
	Boolean(content[PASSAGE_REPLIES_KEY]?.length);

export const buildForwardedContent = (
	content: ForwardMessageContent,
	origin: ForwardOrigin
): ForwardMessageContent => {
	const forwarded: ForwardMessageContent = {};
	const isReply = Boolean(content['m.relates_to']?.['m.in_reply_to']);
	if (content.msgtype !== undefined) forwarded.msgtype = content.msgtype;
	// Only a real string is a body (content comes from other clients); a
	// malformed one is left out rather than breaking the whole forward.
	if (isText(content.body)) {
		// A reply's quote of the message it answered stays behind.
		forwarded.body = isReply
			? stripReplyFallback(content.body)
			: content.body;
	}
	// The HTML of a reply carries the quoted message (`<mx-reply>`): only
	// the plain text travels then.
	if (!isReply && content.formatted_body !== undefined) {
		forwarded.format = content.format;
		forwarded.formatted_body = content.formatted_body;
	}
	if (content.filename !== undefined) forwarded.filename = content.filename;
	if (content.file !== undefined) forwarded.file = content.file;
	if (content.url !== undefined) forwarded.url = content.url;
	const info = copyInfo(content.info);
	if (info) {
		forwarded.info = info;
	}
	// A copy pings nobody: no mentions, and no keyword push for "@room".
	forwarded['m.mentions'] = {};
	// The first origin stays whole: one without an event id gets none here, or
	// the person who passed it on would count as the one who sent it (#2976).
	// That also holds for a marker whose name or time cannot be shown.
	const first = readForwardOriginEventId(content);
	const { eventId, ...shown } = readForwardOrigin(content) ?? origin;
	const firstId = first === undefined ? eventId : first;
	forwarded[FORWARD_CONTENT_KEY] = {
		...shown,
		...(firstId && { eventId: firstId })
	};
	return forwarded;
};
