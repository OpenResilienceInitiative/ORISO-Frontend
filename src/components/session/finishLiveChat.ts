import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { FETCH_ERRORS } from '../../api/fetchData';

/**
 * End a live chat. Already finished (by the guest, or elsewhere) counts as
 * done: ending it was the goal. So does a chat the server no longer has
 * (404): a deleted guest takes the session with it, and "Der Live-Chat
 * konnte nicht beendet werden" then stayed on screen for ever, because there
 * was nothing left to end (Frank, 04.12.2026, session 625 on Dev).
 */
export const finishLiveChat = (sessionId: number): Promise<void> =>
	apiFinishAnonymousConversation(sessionId).then(
		() => undefined,
		(error: Error | undefined) => {
			if (
				error?.message === FETCH_ERRORS.CONFLICT ||
				error?.message === FETCH_ERRORS.NO_MATCH
			)
				return;
			throw error;
		}
	);
