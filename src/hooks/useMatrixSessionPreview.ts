import { useEffect, useMemo, useState } from 'react';
import type { MatrixEvent, Room } from 'matrix-js-sdk';
import { chatTransportService } from '../services/chatTransportService';
import { getLatestDecryptedMatrixMessage } from '../utils/matrixSessionPreview';

type MatrixPreviewSelector<T> = (events: any[]) => T | null;

type MatrixSessionEventsState = {
	roomId: string;
	events: any[];
};

const EMPTY_EVENTS: any[] = [];
const PREVIEW_WINDOW = 50;

/**
 * During the first sync the SDK announces each event of a new room while the
 * room is still being filled, and stores the room only after its last event.
 * Reading the store at that moment returns nothing, and no further event
 * follows, so the card stayed empty. The room handed over with the event
 * already holds everything received so far.
 */
const timelineOf = (
	room: Room | undefined,
	roomId: string
): MatrixEvent[] | null => {
	if (room?.roomId !== roomId || !Array.isArray(room.timeline)) {
		return null;
	}
	return room.timeline.slice(-PREVIEW_WINDOW);
};

/**
 * Load and subscribe to one Matrix timeline snapshot. Callers that need more
 * than one preview must derive them from this shared array instead of mounting
 * a second fetch/listener pair for the same room.
 */
export const useMatrixSessionEvents = (
	roomId: string | null | undefined,
	enabled: boolean
): any[] => {
	const [state, setState] = useState<MatrixSessionEventsState | null>(null);

	useEffect(() => {
		if (!enabled || !roomId) {
			setState(null);
			return;
		}

		const update = (_event?: MatrixEvent, room?: Room) => {
			setState({
				roomId,
				events:
					timelineOf(room, roomId) ??
					(chatTransportService.getMatrixRoomMessages(
						roomId,
						PREVIEW_WINDOW
					) ||
						[])
			});
		};

		update();
		const detach = chatTransportService.onMatrixTimeline(roomId, update);
		// An own deletion brings no further timeline event: without this the
		// card keeps showing the deleted text (#3041).
		const detachRedaction = chatTransportService.onMatrixRedaction(
			roomId,
			update
		);
		// A room stored without a timeline event of its own (e.g. restored
		// from the sync cache) is read once the first sync is through.
		const detachSync = chatTransportService.onMatrixInitialSync(() => {
			update();
		});
		return () => {
			detach?.();
			detachRedaction?.();
			detachSync?.();
		};
	}, [enabled, roomId]);

	return enabled && roomId && state?.roomId === roomId
		? state.events
		: EMPTY_EVENTS;
};

/**
 * Keep a session-card preview in sync with the local decrypted Matrix
 * timeline. The subscription depends only on the room identity and whether
 * preview access is allowed, so unrelated legacy E2EE state cannot reattach it.
 *
 * By default the newest decrypted text body is returned. Callers can pass a
 * stable `select` function (e.g. `getLatestMatrixRoomPreview`) to derive a
 * richer preview shape from the same timeline events.
 */
export const useMatrixSessionPreview = <T = string>(
	roomId: string | null | undefined,
	enabled: boolean,
	select?: MatrixPreviewSelector<T>
): T | null => {
	const selectPreview =
		select ??
		(getLatestDecryptedMatrixMessage as unknown as MatrixPreviewSelector<T>);
	const events = useMatrixSessionEvents(roomId, enabled);
	return useMemo(
		() => (enabled && roomId ? selectPreview(events) : null),
		[enabled, events, roomId, selectPreview]
	);
};
