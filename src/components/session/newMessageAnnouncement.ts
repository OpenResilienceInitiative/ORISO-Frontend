import type { MessageItem } from '../message/MessageItemComponent';
import { parseMessagePrefixes } from '../message/messageConstants';
import { toMessagePreviewText } from '../../utils/messagePreviewText';

/** Long enough to understand the message, short enough not to hold up. */
export const ANNOUNCEMENT_MAX_CHARS = 160;

type Translate = (key: string, values?: Record<string, string>) => string;

/**
 * What a screen reader hears when a message arrives (WCAG 4.1.3): who sent
 * it and its text as one plain line. Platform notices, call events and
 * system rows draw their own cards and are not read out here; `null` then.
 */
export const newMessageAnnouncement = (
	message: Pick<
		MessageItem,
		'message' | 'alias' | 't' | 'undecryptableReason'
	>,
	senderName: string,
	translate: Translate
): string | null => {
	if (message.alias || message.t) return null;
	if (parseMessagePrefixes(message.message).isSystemNotification) return null;
	// Not readable on this device: say who wrote, not the fallback text.
	const plain = message.undecryptableReason
		? ''
		: toMessagePreviewText(message.message);
	if (!plain)
		return translate('session.announcement.newMessageNoText', {
			name: senderName
		});
	const text =
		plain.length > ANNOUNCEMENT_MAX_CHARS
			? `${plain.slice(0, ANNOUNCEMENT_MAX_CHARS)}…`
			: plain;
	return translate('session.announcement.newMessage', {
		name: senderName,
		text
	});
};
