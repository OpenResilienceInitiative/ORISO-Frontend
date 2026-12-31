import { readPassageBlurEvent } from '../selectionReply/passageBlurEvents';
import { CALL_LIFECYCLE_MSGTYPE } from '../../utils/callLifecycleMessage';
import { parseMessagePrefixes } from '../message/messageConstants';
import {
	buildForwardedContent,
	hasPassageReplies,
	isText,
	type ForwardMessageContent
} from './forwardContent';

/* A text that is not an ordinary message for everyone in the room: a copy
   would widen who sees it or fake a platform notice. */
const isRestrictedText = (text: string | undefined): boolean => {
	// Content comes from another client: only a real string is text.
	if (!isText(text) || !text) {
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
	/** Every timeline the room keeps (older pages after a reset, too). */
	getUnfilteredTimelineSet?: () => {
		getTimelines: () => Array<{ getEvents: () => ForwardableEvent[] }>;
	};
}

/** What the homeserver answers for a sent event. */
export interface ForwardSendResponse {
	event_id: string;
}

export interface ForwardMessagesInput {
	sourceRoom: ForwardSourceRoom;
	/**
	 * The source room as the client holds it right now. A token refresh
	 * replaces the matrix client, and the room captured before it stops
	 * syncing: every re-check before a send reads the current room instead,
	 * so a blur, edit or deletion that lands later still applies. Returning
	 * null (the room is gone) keeps the remaining messages back.
	 */
	currentSourceRoom?: () => ForwardSourceRoom | null | undefined;
	eventIds: ReadonlyArray<string>;
	targetRoomIds: ReadonlyArray<string>;
	/**
	 * Sends one copy. `rebuild` builds it again from the source room as it is
	 * now; the sender calls it after its own waits (room sync, device keys,
	 * token refresh) right before the SDK send, and sends nothing when it
	 * answers null (blurred, edited away, deleted meanwhile). Resolves null
	 * when it sent nothing for that reason.
	 */
	send: (
		roomId: string,
		content: ForwardMessageContent,
		rebuild: () => ForwardMessageContent | null
	) => Promise<ForwardSendResponse | null>;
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

/*
 * Blurs and edits of a message can sit in any timeline the room keeps: after
 * a live-timeline reset the older page that holds the message (and its blur)
 * is no longer the live one. Read them all, the live one included.
 */
const roomEvents = (room: ForwardSourceRoom): ForwardableEvent[] => {
	const timelines = room.getUnfilteredTimelineSet?.().getTimelines() ?? [];
	const seen = new Set<ForwardableEvent>();
	const events: ForwardableEvent[] = [];
	[...timelines, room.getLiveTimeline()].forEach((timeline) =>
		timeline.getEvents().forEach((event) => {
			if (!seen.has(event)) {
				seen.add(event);
				events.push(event);
			}
		})
	);
	return events;
};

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
	// without knowing which, the message stays where it is. A failed
	// decryption can report a clear type, so both signals count.
	if (
		related.some(
			(other) =>
				other.getType() === ENCRYPTED_TYPE ||
				other.isDecryptionFailure()
		)
	) {
		return null;
	}
	// A live moderator blur hides words the copy would show.
	if (related.some((other) => readPassageBlurEvent(other))) {
		return null;
	}
	// The newest edit by the author is what the room shows; the original
	// wording must not come back through a forward.
	const sender = event.getSender();
	// Same tie rule as the timeline (`applyMessageEdits`, `>=`): of two
	// edits with the same time, the later one in the timeline wins.
	let latestEdit: ForwardableEvent | undefined;
	related.forEach((other) => {
		if (
			!other.isRedacted() &&
			other.getSender() === sender &&
			relationOf(other)?.rel_type === 'm.replace' &&
			(!latestEdit || other.getTs() >= latestEdit.getTs())
		) {
			latestEdit = other;
		}
	});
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
		content.msgtype === 'm.notice' ||
		hasPassageReplies(original) ||
		hasPassageReplies(content) ||
		isRestrictedText(content.body) ||
		isRestrictedText(content.formatted_body)
	) {
		return null;
	}
	const body = isText(content.body) ? `${content.body}` : '';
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
	currentSourceRoom,
	eventIds,
	targetRoomIds,
	send,
	alreadyDelivered
}: ForwardMessagesInput): Promise<ForwardMessagesResult> => {
	const roomNow = (): ForwardSourceRoom | null | undefined =>
		currentSourceRoom ? currentSourceRoom() : sourceRoom;
	// Checked once up front (what can go at all, in which order) and again
	// right before every send: a blur, edit or deletion that lands while an
	// earlier chat is still being served applies to the remaining sends.
	const prepare = (eventId: string): ForwardMessageContent | null => {
		const room = roomNow();
		if (!room) {
			return null;
		}
		const event = room.findEventById(eventId);
		const content = forwardableContent(event, roomEvents(room));
		if (!event || !content) {
			return null;
		}
		const senderId = event.getSender() || '';
		const senderName =
			room.getMember(senderId)?.name ||
			senderId.split(':')[0].replace(/^@/, '') ||
			'?';
		return buildForwardedContent(content, {
			senderName,
			ts: event.getTs(),
			// Whose consent counts for the AI image check (#2976).
			eventId
		});
	};
	const skipped = new Set<string>();
	const ready: Array<{ eventId: string; ts: number }> = [];
	eventIds.forEach((eventId) => {
		const event = roomNow()?.findEventById(eventId);
		if (!event || !prepare(eventId)) {
			skipped.add(eventId);
			return;
		}
		ready.push({ eventId, ts: event.getTs() });
	});
	ready.sort((a, b) => a.ts - b.ts);
	const delivered = new Set(alreadyDelivered ?? []);
	const failedRoomIds: string[] = [];
	for (const roomId of targetRoomIds) {
		try {
			for (const { eventId } of ready) {
				const key = deliveryKey(roomId, eventId);
				if (delivered.has(key) || skipped.has(eventId)) {
					continue;
				}
				const content = prepare(eventId);
				if (!content) {
					skipped.add(eventId);
					continue;
				}
				const sent = await send(roomId, content, () =>
					prepare(eventId)
				);
				if (!sent) {
					skipped.add(eventId);
					continue;
				}
				delivered.add(key);
			}
		} catch {
			failedRoomIds.push(roomId);
		}
	}
	// A message counts once it reached every chosen chat, this attempt or an
	// earlier one, even when another message then failed.
	const messages = ready.filter(
		({ eventId }) =>
			!skipped.has(eventId) &&
			targetRoomIds.every((roomId) =>
				delivered.has(deliveryKey(roomId, eventId))
			)
	).length;
	return {
		messages,
		skipped: [...skipped],
		failedRoomIds,
		delivered: [...delivered]
	};
};
