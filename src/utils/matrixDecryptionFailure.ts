/**
 * Matrix exposes failed decryption in several shapes depending on whether the
 * event has already passed through the SDK's clear-event normalization.
 * Treat all of them as unavailable encrypted content; their SDK bodies are
 * diagnostics and must never become user-visible chat text.
 */
export const isUndecryptedRoomEvent = (event: any): boolean => {
	// A deleted message has nothing left to unlock. The SDK drops its clear
	// content and falls back to the encrypted type, like a missing key (#3041).
	if (event?.isRedacted?.()) return false;

	const clearContent = event?.getClearContent?.();

	// Encrypted transport metadata survives successful decryption. Only the
	// SDK failure state or an event that still lacks clear content is evidence
	// of unavailable plaintext; diagnostic quotations can be user-authored.
	return (
		event?.isDecryptionFailure?.() === true ||
		clearContent?.msgtype === 'm.bad.encrypted' ||
		event?.getContent?.()?.msgtype === 'm.bad.encrypted' ||
		(event?.getType?.() === 'm.room.encrypted' && !clearContent?.msgtype)
	);
};

/**
 * True while the SDK has not finished with the event: it is being decrypted
 * (or retried), or decryption has not started yet. Such an event counts as
 * unreadable for display, but it is no evidence that a key is missing: a
 * new Megolm session's key often reaches this device a moment after the
 * session's first event (#2858).
 */
export const isDecryptionPending = (event: any): boolean =>
	event?.isBeingDecrypted?.() === true ||
	event?.shouldAttemptDecryption?.() === true;

/**
 * How long a message may stay unreadable before the UI says so. A late Megolm
 * key is normal and the SDK heals itself: after a page load, a new message or a
 * sign-in on a new device the text often opens within seconds. Shorter than
 * utdTracker's 5-min "permanent" classification: this is a live UI hint, not a
 * telemetry verdict.
 */
export const DECRYPTION_GRACE_PERIOD_MS = 12 * 1000;

/** Unreadable, and the SDK has finished trying: a failure that stays. */
export const isSettledDecryptionFailure = (event: any): boolean =>
	isUndecryptedRoomEvent(event) && !isDecryptionPending(event);

/**
 * SDK failure codes (`DecryptionFailureCode`, matrix-js-sdk) that mean one
 * thing for the person reading: this device never received the room key for
 * that message. Megolm keys only reach devices that existed when the message
 * was sent (ADR-002 rejected key escrow), so this is the expected state of
 * history from before a device joined, e.g. after a case handover. The text
 * is neutral on purpose: nothing is broken, the message is just not here yet.
 *
 * Compared as plain strings so this module stays free of SDK imports.
 */
const MISSING_KEY_FAILURE_CODES: ReadonlySet<string> = new Set([
	'MEGOLM_UNKNOWN_INBOUND_SESSION_ID',
	'MEGOLM_KEY_WITHHELD',
	'MEGOLM_KEY_WITHHELD_FOR_UNVERIFIED_DEVICE',
	'HISTORICAL_MESSAGE_NO_KEY_BACKUP',
	'HISTORICAL_MESSAGE_BACKUP_UNCONFIGURED',
	'HISTORICAL_MESSAGE_WORKING_BACKUP',
	'HISTORICAL_MESSAGE_USER_NOT_JOINED'
]);

export type UndecryptedReason = 'missing-key' | 'other';

/** `null` for a readable event; otherwise why its plaintext is unavailable. */
export const getUndecryptedReason = (event: any): UndecryptedReason | null => {
	if (!isUndecryptedRoomEvent(event)) {
		return null;
	}
	const code = event?.decryptionFailureReason;
	return typeof code === 'string' && MISSING_KEY_FAILURE_CODES.has(code)
		? 'missing-key'
		: 'other';
};

export const isMissingKeyDecryptionFailure = (event: any): boolean =>
	getUndecryptedReason(event) === 'missing-key';

/** i18n node of the missing-key wording; plural keys `title_*`/`hint_*` via `count`. */
export const MISSING_KEY_COPY_KEY = 'e2ee.message.encryption.missingKey';

/** The key for an unreadable event that names neither session nor event id. */
export const ANY_FAILED_SESSION = 'unknown';

/**
 * What a history-key request asks about: one entry per Megolm session behind
 * the unreadable events (B10). Many unreadable messages usually share one
 * session, so a new message from that session is no reason to ask again; a
 * new session is. Events without a session id fall back to their event id,
 * then to one shared entry.
 */
export const failedSessionKeys = (events: readonly unknown[]): string[] => {
	const keys = new Set<string>();
	events.forEach((event: any) => {
		if (!isUndecryptedRoomEvent(event)) return;
		const wire = event?.getWireContent?.() ?? event?.getContent?.();
		const sessionId = wire?.session_id;
		const eventId = event?.getId?.();
		keys.add(
			sessionId
				? `session:${sessionId}`
				: eventId
					? `event:${eventId}`
					: ANY_FAILED_SESSION
		);
	});
	return Array.from(keys);
};
