import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';
import { ListItemInterface } from '../globalState/interfaces';
import { roomQuery, roomQueries } from './sessionRoomQueries';

export const apiGetSessionRoomsByRoomIds = async (
	roomIds: string[],
	signal?: AbortSignal,
	isCurrentRequest?: () => boolean
): Promise<{ sessions: ListItemInterface[] }> => {
	const read = (query: string): Promise<{ sessions: ListItemInterface[] }> =>
		fetchData({
			url: endpoints.sessionRooms + query,
			method: FETCH_METHODS.GET,
			// A list distinguishes a closed or denied room from a failed refresh.
			responseHandling: [
				FETCH_ERRORS.EMPTY,
				isCurrentRequest
					? FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE
					: FETCH_ERRORS.CATCH_ALL
			],
			...(isCurrentRequest && { isCurrentRequest }),
			...(signal && { signal })
		});

	if (!isCurrentRequest) return read(roomQuery(roomIds));

	// A partial response would make the list remove rooms it never checked.
	// Read sequentially so a denial or outage stops the remaining requests.
	const sessions: ListItemInterface[] = [];
	let hasResponse = false;
	for (const { query } of roomQueries(roomIds)) {
		if (signal?.aborted || !isCurrentRequest())
			throw new Error(FETCH_ERRORS.ABORT);
		try {
			const page = await read(query);
			if (!Array.isArray(page?.sessions))
				throw new Error('Invalid room list');
			sessions.push(...page.sessions);
			hasResponse = true;
		} catch (error) {
			if (error instanceof Error && error.message === FETCH_ERRORS.EMPTY)
				continue;
			throw error;
		}
	}
	if (!hasResponse) throw new Error(FETCH_ERRORS.EMPTY);
	return { sessions };
};

export const apiGetSessionRoomBySessionId = async (
	sessionId: number,
	signal?: AbortSignal
): Promise<{ sessions: ListItemInterface[] }> => {
	const url = `${endpoints.sessionRooms}/${sessionId}`;

	return fetchData({
		url: url,
		method: FETCH_METHODS.GET,
		responseHandling: [
			FETCH_ERRORS.EMPTY,
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.CATCH_ALL
		],
		...(signal && { signal: signal })
	});
};
