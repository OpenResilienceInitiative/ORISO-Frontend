/**
 * One-line plain-text previews for transport-stored messages.
 * Strips ORISO protocol prefixes, [[align:]] / [[hl:]] tokens, and HTML tags.
 */

import {
	isClientWordedHandBack,
	isClientWordedTakeover,
	parseMessagePrefixes,
	SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED,
	SYSTEM_NOTIFICATION_USER_LEFT_CHAT
} from '../components/message/messageConstants';
import { SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE } from '../components/message/supervisionActiveNotice';

const decodeNumericEntity = (
	match: string,
	codePoint: string,
	radix: number
): string => {
	const parsed = Number.parseInt(codePoint, radix);
	return Number.isFinite(parsed) &&
		parsed >= 0 &&
		parsed <= 0x10ffff &&
		!(parsed >= 0xd800 && parsed <= 0xdfff)
		? String.fromCodePoint(parsed)
		: match;
};

const decodeHtmlEntities = (value: string): string =>
	value
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&#(\d+);/g, (match, codePoint: string) =>
			decodeNumericEntity(match, codePoint, 10)
		)
		.replace(/&#x([\da-f]+);/gi, (match, codePoint: string) =>
			decodeNumericEntity(match, codePoint, 16)
		);

const unwrapTransportTokens = (value: string): string => {
	let text = value;

	// Keep inner text from highlight / align wrappers (double-bracket + legacy).
	text = text.replace(
		/\[\[hl:[^\]]+\]\]([\s\S]*?)\[\[\/hl\]\]|\[hl:[^\]]+\]([\s\S]*?)\[\/hl\]/gi,
		(_match, doubleInner: string, legacyInner: string) =>
			doubleInner ?? legacyInner ?? ''
	);

	text = text.replace(
		/\[\[align:(?:left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]/gi,
		(_match, inner: string) => inner ?? ''
	);

	// Drop any leftover transport tokens that are not valid preview content.
	text = text.replace(/\[\[[^\]]*\]\]/g, '');

	return text;
};

const htmlToPlainText = (value: string): string => {
	const normalizedValue = value
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h[1-6]|blockquote|pre)>/gi, '\n')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&#160;/gi, ' ')
		.replace(/\u00a0/g, ' ')
		.replace(/\u200b/g, '');

	if (!normalizedValue.trim()) {
		return '';
	}

	let plainText: string;
	if (typeof document !== 'undefined' && document.createElement) {
		const container = document.createElement('div');
		container.innerHTML = normalizedValue;
		plainText = container.textContent || '';
	} else {
		plainText = decodeHtmlEntities(
			normalizedValue.replace(/<[^>]+>/g, ' ')
		);
	}

	return plainText.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
};

/**
 * Convert a stored message body into a one-line human-readable preview.
 */
export const toMessagePreviewText = (rawMessage?: string | null): string => {
	const { cleanedMessage } = parseMessagePrefixes(rawMessage);
	if (!cleanedMessage.trim()) {
		return '';
	}

	const withoutTokens = unwrapTransportTokens(cleanedMessage);
	const plain = htmlToPlainText(withoutTokens);

	return plain.replace(/\s+/g, ' ').trim();
};

/**
 * A system notification without text of its own — the advice seeker leaving
 * (USER_LEFT_CHAT), a handover notice sent without a template — would preview
 * as its raw JSON payload. Names the label a preview shows instead, or null
 * when the message has readable text. Callers check the Erstantwort
 * (FIRST_RESPONSE) first.
 */
export const getSystemNotificationPreview = (
	rawMessage?: string | null
):
	| 'user_left_chat'
	| 'inquiry_accepted'
	| 'case_handover_taken_over'
	| 'case_handover_handed_back'
	| 'supervision_active'
	| 'system_notification'
	| null => {
	const parsed = parseMessagePrefixes(rawMessage);
	if (!parsed.isSystemNotification) return null;
	// The chat always draws this one as a fixed line (MessageItemComponent).
	if (parsed.systemNotificationType === SYSTEM_NOTIFICATION_USER_LEFT_CHAT)
		return 'user_left_chat';
	// Their stored text is frozen in the session's language (#1844).
	if (parsed.systemNotificationType === SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED)
		return 'inquiry_accepted';
	if (isClientWordedHandBack(parsed)) return 'case_handover_handed_back';
	if (isClientWordedTakeover(parsed)) return 'case_handover_taken_over';
	// #1315: the paragraph is long and addressed to the advice seeker; the
	// list shows the notice's title in the reader's language.
	// A payload the chat refuses to draw gets no supervision label either.
	if (
		parsed.systemNotificationType ===
			SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE &&
		parsed.systemNotificationSupervisionActive
	)
		return 'supervision_active';
	return parsed.systemNotificationTitle ||
		parsed.systemNotificationDescription
		? null
		: 'system_notification';
};
