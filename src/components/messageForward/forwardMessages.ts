import { readPassageBlurEvent } from '../selectionReply/passageBlurEvents';
import { CALL_LIFECYCLE_MSGTYPE } from '../../utils/callLifecycleMessage';
import { parseMessagePrefixes } from '../message/messageConstants';
import {
	buildForwardedContent,
	type ForwardMessageContent
} from './forwardContent';

/* A body that is not an ordinary message for everyone in the room: a copy
   would widen who sees it or fake a platform notice. */
const isRestrictedBody = (body: string): boolean => {
	const parsed = parseMessagePrefixes(body);
	return (
		parsed.isSystemNotification ||
		parsed.isSupervisorFeedback ||
		parsed.visibleToUserIds.length > 0
	);
};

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
}

export interface ForwardMessagesResult {
	sent: number;
	/** Ids that were not forwarded (gone, unreadable, blurred, not a message). */
	skipped: string[];
}

const blurredEventIds = (room: ForwardSourceRoom): Set<string> => {
	const ids = new Set<string>();
	room.getLiveTimeline()
		.getEvents()
		.forEach((event) => {
			const blur = readPassageBlurEvent(event);
			if (blur) {
				ids.add(blur.targetEventId);
			}
		});
	return ids;
};

const forwardableContent = (
	event: ForwardableEvent | undefined,
	blurred: Set<string>
): ForwardMessageContent | null => {
	if (
		!event ||
		event.getType() !== 'm.room.message' ||
		event.isRedacted() ||
		event.isDecryptionFailure() ||
		blurred.has(event.getId() ?? '')
	) {
		return null;
	}
	const content = event.getClearContent() ?? event.getContent();
	if (
		content['m.relates_to']?.rel_type === 'm.replace' ||
		content.msgtype === CALL_LIFECYCLE_MSGTYPE
	) {
		return null;
	}
	// Content comes from another client: only a real string is a body.
	const body = String(content.body) === content.body ? content.body : '';
	if (body && isRestrictedBody(body)) {
		return null;
	}
	const hasText = Boolean(body.trim());
	const hasMedia = Boolean(content.file?.url || content.url);
	return hasText || hasMedia ? content : null;
};

/**
 * Forward messages of one room into other rooms (P1 v2.0.21, FE#2926).
 * The caller decides that the source and targets are internal group chats
 * (`forwardRules.ts`); this keeps the content safe: a message with a live
 * moderator blur is never forwarded, because the copy would carry the words
 * the blur hides. Messages go out in timeline order, target by target; the
 * first failed send stops the forward.
 */
export const forwardMessages = async ({
	sourceRoom,
	eventIds,
	targetRoomIds,
	send
}: ForwardMessagesInput): Promise<ForwardMessagesResult> => {
	const blurred = blurredEventIds(sourceRoom);
	const skipped: string[] = [];
	const ready: Array<{ ts: number; content: ForwardMessageContent }> = [];
	eventIds.forEach((eventId) => {
		const event = sourceRoom.findEventById(eventId);
		const content = forwardableContent(event, blurred);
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
			ts: event.getTs(),
			content: buildForwardedContent(content, {
				senderName,
				ts: event.getTs()
			})
		});
	});
	ready.sort((a, b) => a.ts - b.ts);
	let sent = 0;
	for (const roomId of targetRoomIds) {
		for (const { content } of ready) {
			await send(roomId, content);
			sent += 1;
		}
	}
	return { sent, skipped };
};
