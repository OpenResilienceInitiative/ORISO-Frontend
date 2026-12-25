import { EventTimeline, MatrixClient, MatrixEvent } from 'matrix-js-sdk';

/** Events per room in the initial sync (`startClient({ initialSyncLimit })`). */
export const MATRIX_INITIAL_SYNC_LIMIT = 20;

/**
 * Live timelines that hold back-paginated events. Their events no longer
 * show what the sync window held; a limited sync replaces the live timeline,
 * so a fresh window is judged afresh.
 */
const backPaginatedTimelines = new WeakSet<EventTimeline>();

export const wasMatrixTimelineBackPaginated = (timeline: EventTimeline) =>
	backPaginatedTimelines.has(timeline);

/** Load one older page through the SDK; keep room content inside Matrix. */
export const loadEarlierMatrixRoomHistory = async (
	client: MatrixClient,
	roomId: string,
	pageSize = 50
): Promise<MatrixEvent[]> => {
	const room = client.getRoom(roomId);
	if (!room) throw new Error('Matrix history room is unavailable');
	const live = room.getLiveTimeline();
	if (live) backPaginatedTimelines.add(live);
	await client.scrollback(room, pageSize);
	return room.getLiveTimeline().getEvents();
};
