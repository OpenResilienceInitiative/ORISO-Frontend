import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_METHODS, FETCH_ERRORS } from './fetchData';

/** UserService `EndedSupervisionRoomDTO`. */
export interface EndedSupervisionRoom {
	matrixRoomId: string;
	endedAt?: string | null;
}

/**
 * FE#2974: the side rooms of a case's ended supervisions, oldest first. The
 * server answers the counsellor on the case and its active supervisors only.
 */
export const apiGetSupervisionHistory = async (
	sessionId: number
): Promise<EndedSupervisionRoom[]> =>
	fetchData({
		url: `${endpoints.sessionBase}/${sessionId}/supervisors/history`,
		method: FETCH_METHODS.GET,
		// Extra content of the case: no failure may replace the open chat by
		// an error page. A UserService without this route answers 404, or 405
		// because it knows the path for other methods.
		responseHandling: [
			FETCH_ERRORS.FORBIDDEN,
			FETCH_ERRORS.UNSUPPORTED_ROUTE_RESPONSE,
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		]
	});

/** The server has answered: there is nothing here for this viewer. */
export const isNoSupervisionHistory = (error: Error | Response): boolean =>
	error instanceof Response || error.message === FETCH_ERRORS.FORBIDDEN;
