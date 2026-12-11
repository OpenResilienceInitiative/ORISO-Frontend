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

export const FORWARD_CONTENT_KEY = 'org.oriso.forwarded';

export interface ForwardOrigin {
	/** Display name of the person who wrote the original message. */
	senderName: string;
	/** Epoch ms of the original message. */
	ts: number;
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
	'm.relates_to'?: { rel_type?: string; event_id?: string };
	'org.oriso.forwarded'?: Partial<ForwardOrigin>;
}

const MAX_SENDER_NAME = 120;

/* Event content comes from other clients: a field may hold anything, so a
   value counts only when it is really a string or a finite number. */
const asText = (value: string | undefined): string | undefined =>
	String(value) === value ? value : undefined;

export const readForwardOrigin = (
	content: ForwardMessageContent | null | undefined
): ForwardOrigin | null => {
	const raw = content?.[FORWARD_CONTENT_KEY];
	const senderName = asText(raw?.senderName)?.trim();
	const ts = raw?.ts;
	if (!senderName || ts === undefined || !Number.isFinite(ts)) {
		return null;
	}
	return { senderName: senderName.slice(0, MAX_SENDER_NAME), ts };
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

export const buildForwardedContent = (
	content: ForwardMessageContent,
	origin: ForwardOrigin
): ForwardMessageContent => {
	const forwarded: ForwardMessageContent = {};
	if (content.msgtype !== undefined) forwarded.msgtype = content.msgtype;
	if (content.body !== undefined) forwarded.body = content.body;
	if (content.format !== undefined) forwarded.format = content.format;
	if (content.formatted_body !== undefined) {
		forwarded.formatted_body = content.formatted_body;
	}
	if (content.filename !== undefined) forwarded.filename = content.filename;
	if (content.file !== undefined) forwarded.file = content.file;
	if (content.url !== undefined) forwarded.url = content.url;
	const info = copyInfo(content.info);
	if (info) {
		forwarded.info = info;
	}
	forwarded[FORWARD_CONTENT_KEY] = readForwardOrigin(content) ?? origin;
	return forwarded;
};
