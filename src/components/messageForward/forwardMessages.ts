import { readPassageBlurEvent } from '../selectionReply/passageBlurEvents';
import { CALL_LIFECYCLE_MSGTYPE } from '../../utils/callLifecycleMessage';
import { parseMessagePrefixes } from '../message/messageConstants';
import {
	buildForwardedContent,
	hasPassageReplies,
	type ForwardMessageContent
} from './forwardContent';

/* A text that is not an ordinary message for everyone in the room: a copy
   would widen who sees it or fake a platform notice. */
const isRestrictedText = (text: string | undefined): boolean => {
	// Content comes from another client: only a real string is text.
	if (String(text) !== text || !text) {
		return false;
	}
	const parsed = parseMessagePrefixes(text);
	return (
		parsed.isSystemNotification ||
		parsed.isSupervisorFeedback ||
		parsed.visibleToUserIds.length > 0
	);
};

const ENCRYPTED_TYPE = 'm.room.encrypted';

/** The parts of a matrix-js-sdk `MatrixEvent` this module reads. */
export interface ForwardableEvent {
	getId: () => string | undefined;
	getType: () => string;
	getSender: () => string | undefined;
	getTs: () => number;
	isRedacted: () => boolean;
	isDecryptionFailure: () => boolean;
	getClearContent: () => ForwardMessageContent | null;
	getContent: () => ForwardMessageContent;
	/** As sent: for an encrypted event the relation stays readable here. */
	getWireContent: () => ForwardMessageContent;
}

/** The parts of a matrix-js-sdk `Room` this module reads. */
export interface ForwardSourceRoom {
	findEventById: (eventId: string) => ForwardableEvent | undefined;
	getMember: (userId: string) => { name: string } | null;
	getLiveTimeline: () => { getEvents: () => ForwardableEvent[] };
}

/** What the homeserver answers for a sent event. */
export interface ForwardSendResponse {
	event_id: string;
}

export interface ForwardMessagesInput {
	sourceRoom: ForwardSourceRoom;
	eventIds: ReadonlyArray<string>;
	targetRoomIds: ReadonlyArray<string>;
	send: (
		roomId: string,
		content: ForwardMessageContent
	) => Promise<ForwardSendResponse>;
	/**
	 * `roomId|eventId` pairs a previous attempt already delivered: a retry
	 * after a partial failure sends only what is still missing.
	 */
	alreadyDelivered?: ReadonlySet<string>;
}

export interface ForwardMessagesResult {
	/** Messages that reached every chosen chat. */
	messages: number;
	/** Ids that were not forwarded (gone, unreadable, blurred, not a message). */
	skipped: string[];
	/** Chats where a send failed; nothing after the failure went there. */
	failedRoomIds: string[];
	/** Every `roomId|eventId` pair delivered so far, this attempt included. */
	delivered: string[];
}

export const deliveryKey = (roomId: string, eventId: string): string =>
	`${roomId}|${eventId}`;

const relationOf = (event: ForwardableEvent) =>
	event.getWireContent()?.['m.relates_to'];

/**
 * The content to forward for one message, or null. Fail-closed: anything
 * that would let the copy show more than the source room shows is refused.
 */
const forwardableContent = (
	event: ForwardableEvent | undefined,
	timeline: ReadonlyArray<ForwardableEvent>
): ForwardMessageContent | null => {
	const id = event?.getId();
	if (
		!event ||
		!id ||
		event.getType() !== 'm.room.message' ||
		event.isRedacted() ||
		event.isDecryptionFailure()
	) {
		return null;
	}
	const related = timeline.filter(
		(other) => other !== event && relationOf(other)?.event_id === id
	);
	// A related event this device cannot read may be a blur or an edit:
	// without knowing which, the message stays where it is.
	if (related.some((other) => other.getType() === ENCRYPTED_TYPE)) {
		return null;
	}
	// A live moderator blur hides words the copy would show.
	if (related.some((other) => readPassageBlurEvent(other))) {
		return null;
	}
	// The newest edit by the author is what the room shows; the original
	// wording must not come back through a forward.
	const sender = event.getSender();
	const latestEdit = related
		.filter(
			(other) =>
				!other.isRedacted() &&
				other.getSender() === sender &&
				relationOf(other)?.rel_type === 'm.replace'
		)
		.sort((a, b) => b.getTs() - a.getTs())[0];
	const original = event.getClearContent() ?? event.getContent();
	const content = latestEdit
		? (latestEdit.getClearContent() ?? latestEdit.getContent())[
				'm.new_content'
			]
		: original;
	if (
		!content ||
		original['m.relates_to']?.rel_type === 'm.replace' ||
		content.msgtype === CALL_LIFECYCLE_MSGTYPE ||
		hasPassageReplies(original) ||
		hasPassageReplies(content) ||
		isRestrictedText(content.body) ||
		isRestrictedText(content.formatted_body)
	) {
		return null;
	}
	const body = String(content.body) === content.body ? content.body : '';
	const hasText = Boolean(body.trim());
	const hasMedia = Boolean(content.file?.url || content.url);
	if (!hasText && !hasMedia) {
		return null;
	}
	// The reply relation lives on the original; the copy drops its quote.
	return original['m.relates_to']?.['m.in_reply_to']
		? { ...content, 'm.relates_to': original['m.relates_to'] }
		: content;
};

/**
 * Forward messages of one room into other rooms (P1 v2.0.21, FE#2926).
 * The caller decides that the source and targets are internal group chats
 * (`forwardRules.ts`); this keeps the content safe. Messages go out in
 * timeline order, chat by chat. A failed send stops that chat only; the
 * result says which chats failed and what was delivered, so a retry sends
 * nothing twice.
 */
export const forwardMessages = async ({
	sourceRoom,
	eventIds,
	targetRoomIds,
	send,
	alreadyDelivered
}: ForwardMessagesInput): Promise<ForwardMessagesResult> => {
	const timeline = sourceRoom.getLiveTimeline().getEvents();
	const skipped: string[] = [];
	const ready: Array<{
		eventId: string;
		ts: number;
		content: ForwardMessageContent;
	}> = [];
	eventIds.forEach((eventId) => {
		const event = sourceRoom.findEventById(eventId);
		const content = forwardableContent(event, timeline);
		if (!event || !content) {
			skipped.push(eventId);
			return;
		}
		const senderId = event.getSender() || '';
		const senderName =
			sourceRoom.getMember(senderId)?.name ||
			senderId.split(':')[0].replace(/^@/, '') ||
			'?';
		ready.push({
			eventId,
			ts: event.getTs(),
			content: buildForwardedContent(content, {
				senderName,
				ts: event.getTs()
			})
		});
	});
	ready.sort((a, b) => a.ts - b.ts);
	const delivered = new Set(alreadyDelivered ?? []);
	const failedRoomIds: string[] = [];
	for (const roomId of targetRoomIds) {
		try {
			for (const { eventId, content } of ready) {
				const key = deliveryKey(roomId, eventId);
				if (!delivered.has(key)) {
					await send(roomId, content);
					delivered.add(key);
				}
			}
		} catch {
			failedRoomIds.push(roomId);
		}
	}
	return {
		messages: failedRoomIds.length === 0 ? ready.length : 0,
		skipped,
		failedRoomIds,
		delivered: [...delivered]
	};
};
