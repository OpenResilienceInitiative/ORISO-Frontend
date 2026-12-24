import { apiDeleteSessionAndUser } from '../../api/apiDeleteSessionAndUser';

/**
 * Chat deletions whose request has not been answered yet, by session id. Kept
 * outside the session menu: the session view mounts anew for every chat, and
 * coming back to a chat must not allow a second request for it.
 */
const running = new Map<number, Promise<void>>();

export const runningChatDeletion = (
	sessionId: number | undefined
): Promise<void> | undefined =>
	sessionId === undefined ? undefined : running.get(sessionId);

export const startChatDeletion = (sessionId: number): Promise<void> => {
	const request = apiDeleteSessionAndUser(sessionId).finally(() =>
		running.delete(sessionId)
	);
	running.set(sessionId, request);
	return request;
};
