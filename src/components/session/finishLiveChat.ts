import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { FETCH_ERRORS } from '../../api/fetchData';

/**
 * End a live chat. Already finished (by the guest, or elsewhere) counts as
 * done: ending it was the goal.
 */
export const finishLiveChat = (sessionId: number): Promise<void> =>
	apiFinishAnonymousConversation(sessionId).then(
		() => undefined,
		(error: Error | undefined) => {
			if (error?.message === FETCH_ERRORS.CONFLICT) return;
			throw error;
		}
	);
