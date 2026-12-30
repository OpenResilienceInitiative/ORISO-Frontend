import { parseMessagePrefixes } from '../message/messageConstants';

/** What a timeline row needs to say whether it can be ticked for forwarding. */
export interface ForwardableMessageLike {
	_id: string;
	message?: string | null;
	t?: string | null;
	alias?: object | null;
	callLifecycle?: object | null;
	undecryptableReason?: string | null;
	attachments?: ReadonlyArray<object> | null;
	/** Answered passages quote other messages (ADR-022). */
	passageReplies?: ReadonlyArray<object> | null;
	/** An `m.notice` (bot or server notice), never forwarded. */
	isNotice?: boolean;
	/** Live moderator blurs on this message (#2229). */
	passageBlurs?: ReadonlyArray<object> | null;
	isTemporary?: boolean;
}

/**
 * Only real messages can be ticked: text or a file someone sent. Platform
 * notices, supervisor feedback, messages for some people only, calls,
 * deleted or unreadable messages and messages still being sent are not. The transport checks again (blurs, redactions) before sending.
 */
export const isForwardableMessage = (
	message: ForwardableMessageLike
): boolean => {
	if (
		!message?._id?.startsWith('$') ||
		message.t === 'rm' ||
		message.alias ||
		message.callLifecycle ||
		message.undecryptableReason ||
		message.isTemporary ||
		message.isNotice ||
		message.passageReplies?.length ||
		message.passageBlurs?.length
	) {
		return false;
	}
	const text = message.message ?? '';
	if (text) {
		const parsed = parseMessagePrefixes(text);
		// A notice, supervisor feedback or a message meant for some people
		// only: a copy would show it to everyone in the target room.
		if (
			parsed.isSystemNotification ||
			parsed.isSupervisorFeedback ||
			parsed.visibleToUserIds.length > 0
		) {
			return false;
		}
	}
	return Boolean(text.trim()) || Boolean(message.attachments?.length);
};

/**
 * #2976: whether a picture may be among the messages. A message this list
 * does not hold counts as one, so the consent is rather asked once too often.
 */
export const mayHoldPicture = (
	messages:
		| ReadonlyArray<{
				_id: string;
				attachments?: ReadonlyArray<{ type?: string }> | null;
				file?: { type?: string } | null;
		  }>
		| null
		| undefined,
	eventIds: ReadonlyArray<string>
): boolean =>
	eventIds.some((id) => {
		const message = messages?.find(({ _id }) => _id === id);
		return (
			!message ||
			Boolean(message.file?.type?.startsWith('image/')) ||
			Boolean(message.attachments?.some(({ type }) => type === 'image'))
		);
	});
