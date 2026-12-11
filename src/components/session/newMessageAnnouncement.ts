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
		| 'message'
		| 'alias'
		| 't'
		| 'undecryptableReason'
		| 'callLifecycle'
		| 'passageBlurs'
	>,
	senderName: string,
	translate: Translate
): string | null => {
	if (message.alias || message.t || message.callLifecycle) return null;
	if (parseMessagePrefixes(message.message).isSystemNotification) return null;
	// Not readable on this device, or a moderator blurred part of it: say
	// who wrote, never the fallback or the hidden words.
	const plain =
		message.undecryptableReason || message.passageBlurs?.length
			? ''
			: toMessagePreviewText(message.message);
	if (!plain)
		return translate('session.announcement.newMessageNoText', {
			name: senderName
		});
	// Count characters, not UTF-16 units, so an emoji is never cut in half.
	const characters = Array.from(plain);
	const text =
		characters.length > ANNOUNCEMENT_MAX_CHARS
			? `${characters.slice(0, ANNOUNCEMENT_MAX_CHARS).join('')}…`
			: plain;
	return translate('session.announcement.newMessage', {
		name: senderName,
		text
	});
};
