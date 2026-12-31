import { endpoints } from '../resources/scripts/endpoints';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

/**
 * ORISO-Frontend#2730: the owner deletes a Gesprächskreis. Its dates are
 * cancelled at once; the chat waits read-only in the archive (ADR-049). Every
 * failure but a lost sign-in is the caller's to report.
 */
export const apiDeleteGroupChat = async (chatId: number): Promise<void> =>
	fetchData({
		url: `${endpoints.groupChatBase}${chatId}`,
		method: FETCH_METHODS.DELETE,
		responseHandling: [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED]
	});
