import { useCallback } from 'react';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import { activityEventRoomId } from './activityEvent';
import { selectActivityEventsReadWithConversation } from './seenWhileReading';
import {
	ConversationPreviewModel,
	useConversationPreview
} from './useConversationPreview';
import { useSeenWhileReading } from './useSeenWhileReading';
import { usePreviewThreadSelection } from './usePreviewThreadSelection';
import { useSettledPreviewAccess } from './useSettledPreviewAccess';

export interface UseTimelineConversationInput {
	/** The selected card while it shows its conversation, else null. */
	event: NotificationFeedItem | null;
	feed: ReadonlyArray<NotificationFeedItem>;
	unreadOnly: boolean;
	markRead: (id: string) => void;
}

export interface TimelineConversation {
	/**
	 * Room, session, what the person may do there (#1824). #2924: held per
	 * card while a refresh re-runs the lookups (`useSettledPreviewAccess`).
	 */
	preview: ConversationPreviewModel | null;
	/** #2924: names the card for the preview's own latch. */
	latchKey: string | null;
	/** The preview's room, or the event's own while it is resolving. */
	roomId: string | null;
	openedThreadRootId: string | null;
	setOpenedThreadRootId: (threadRootId: string | null) => void;
	/** D2: the conversation was read in `roomId`. */
	onConversationRead: (roomId: string) => void;
}

/**
 * #1888: the conversation behind the selected Timeline card, and how reading
 * it reads the Timeline.
 *
 * - D1: new cards of the room seen while the preview is open are read —
 *   never while the preview hides the conversation (#924).
 * - D2: reading the conversation reads its message cards, by the room the
 *   read happened in, so a card switched to while a send was running stays
 *   unread; under the unread filter the selected card stays in the list.
 */
export const useTimelineConversation = ({
	event,
	feed,
	unreadOnly,
	markRead
}: UseTimelineConversationInput): TimelineConversation => {
	const lookedUp = useConversationPreview(event, {
		visible: Boolean(event)
	});
	// #2924: one latch for the pane choice, the preview and D1. Keyed by card
	// and room, so another card (also in the same room) never inherits it.
	const latchKey =
		event && lookedUp?.roomId ? `${event.id}|${lookedUp.roomId}` : null;
	const preview =
		useSettledPreviewAccess(latchKey, lookedUp ?? undefined) ?? null;
	const { openedThreadRootId, setOpenedThreadRootId } =
		usePreviewThreadSelection(
			Boolean(event),
			preview?.roomId,
			preview?.threadRootId
		);
	useSeenWhileReading({
		roomId: preview?.roomId ?? null,
		threadRootId: preview?.threadRootId || openedThreadRootId,
		// #2924: not while the pane is still waiting for its first answer.
		enabled:
			Boolean(preview) &&
			preview?.settled !== false &&
			!preview?.capabilities.contentHidden,
		feed,
		unreadOnly,
		markRead
	});
	const selectedId = event?.id ?? null;
	const onConversationRead = useCallback(
		(roomId: string) =>
			selectActivityEventsReadWithConversation({
				feed,
				roomId,
				selectedId,
				unreadOnly
			}).forEach(markRead),
		[feed, markRead, selectedId, unreadOnly]
	);
	return {
		preview,
		latchKey,
		roomId: preview?.roomId ?? (event ? activityEventRoomId(event) : null),
		openedThreadRootId,
		setOpenedThreadRootId,
		onConversationRead
	};
};
