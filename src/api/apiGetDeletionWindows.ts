import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

/**
 * ADR-049 D1 (UserService#1941): the read windows `DELETE /users/sessions/{id}`
 * applies, as ISO-8601 durations: `sessionReadWindow` for 1:1 counselling,
 * `groupChatReadWindow` for SELF_HELP. `accountReadWindow` (UserService#2019)
 * applies to deleting the whole account; older servers do not send it.
 */
export interface DeletionWindowsDTO {
	sessionReadWindow?: string | null;
	groupChatReadWindow?: string | null;
	accountReadWindow?: string | null;
}

export const apiGetDeletionWindows = (): Promise<DeletionWindowsDTO> =>
	fetchData({
		url: endpoints.deletionWindows,
		method: FETCH_METHODS.GET,
		// A failure only leaves the window unnamed; never the error page.
		responseHandling: [FETCH_ERRORS.CATCH_ALL]
	});
