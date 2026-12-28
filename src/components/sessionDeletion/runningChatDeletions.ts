import { apiDeleteGroupChat } from '../../api/apiDeleteGroupChat';
import { apiDeleteSessionAndUser } from '../../api/apiDeleteSessionAndUser';

/** Sessions and circles count their ids separately; the kind tells them apart. */
export const chatKey = (isGroup: boolean, id: number | undefined): string =>
	`${isGroup ? 'circle' : 'session'}:${id}`;

/**
 * Deletions whose request has not been answered yet, by `chatKey`. Kept
 * outside the session menu: the session view mounts anew for every chat, and
 * coming back to a chat must not allow a second request for it.
 */
const running = new Map<string, Promise<void>>();

export const runningChatDeletion = (key: string): Promise<void> | undefined =>
	running.get(key);

const track = (key: string, answer: Promise<unknown>): Promise<void> => {
	const request = answer
		.then(() => undefined)
		.finally(() => running.delete(key));
	running.set(key, request);
	return request;
};

export const startChatDeletion = (sessionId: number): Promise<void> =>
	track(chatKey(false, sessionId), apiDeleteSessionAndUser(sessionId));

export const startCircleDeletion = (chatId: number): Promise<void> =>
	track(chatKey(true, chatId), apiDeleteGroupChat(chatId));
