import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { FETCH_ERRORS } from '../../api/fetchData';

/**
 * End a live chat. Already finished (by the guest, or elsewhere) counts as
 * done: ending it was the goal.
 *
 * A 404 does NOT count as done. The server answers 404 for a chat accepted
 * from another tenant's queue while that chat is still running (tenant
 * filter on the session load). Closing the dialog then would leave the guest
 * in a chat nobody reads, so the failure stays visible.
 */
export const finishLiveChat = (sessionId: number): Promise<void> =>
	apiFinishAnonymousConversation(sessionId).then(
		() => undefined,
		(error: Error | undefined) => {
			if (error?.message === FETCH_ERRORS.CONFLICT) return;
			throw error;
		}
	);
