import { matchPath } from 'react-router-dom';

/**
 * Which running live chat the counsellor just walked away from.
 *
 * Going straight from a running live chat to a page outside the conversations
 * (the calendar, the profile, …) asks what should happen to it: end it and take the next person,
 * end it, or keep it running. Moving on to another conversation or to a list
 * asks nothing: counsellors run several live chats side by side (#3039), and
 * `RunningLiveChatsBar` above the lists keeps showing them. The app uses a
 * `BrowserRouter`, which cannot hold a navigation back, so the question
 * comes right after the counsellor left; the chat keeps running until they
 * answer, nothing is lost.
 *
 * The conversation header reports entering and leaving. A leave is settled
 * one tick later, so a re-render that leaves and enters the same chat, or a
 * chat ended while leaving, does not ask.
 *
 * The header also goes away while the conversation reloads (right after
 * accepting, for example) and comes back later than one tick (#3106). As long
 * as the address still shows that chat, nobody left: the leave is held until
 * the header returns or the address changes (`settleHeldLiveChatLeaves`).
 */
export interface LeftLiveChat {
	sessionId: number;
	name: string;
	/** Tells the chat from a group chat that happens to have the same id. */
	roomId?: string | null;
}

type Listener = (chat: LeftLiveChat) => void;

const listeners = new Set<Listener>();
const entered = new Map<number, LeftLiveChat>();
const ended = new Set<number>();
const pending = new Map<number, ReturnType<typeof setTimeout>>();
const held = new Set<number>();

/**
 * `/sessions/consultant/sessionView/<room>/<id>`, `…/session/<id>` and the
 * same below `sessionPreview`. Group chats have ids of their own, under
 * `…/chat/<id>` or their room.
 */
const addressShowsChat = ({ sessionId, roomId }: LeftLiveChat): boolean => {
	const match = matchPath(
		'/sessions/consultant/:view/:room/:id/*',
		window.location.pathname
	);
	if (match?.params.id !== String(sessionId)) return false;
	const { room } = match.params;
	if (room === 'session') return true;
	return room !== 'chat' && (!roomId || room === roomId);
};

/** The conversation lists and everything opened from them. */
const addressShowsConversations = (): boolean =>
	Boolean(
		matchPath('/sessions/consultant/:view/*', window.location.pathname)
	);

export const enterRunningLiveChat = (chat: LeftLiveChat): void => {
	const timer = pending.get(chat.sessionId);
	if (timer) {
		clearTimeout(timer);
		pending.delete(chat.sessionId);
	}
	held.delete(chat.sessionId);
	ended.delete(chat.sessionId);
	entered.set(chat.sessionId, chat);
};

const settleLeave = (chat: LeftLiveChat): void => {
	if (ended.has(chat.sessionId)) {
		held.delete(chat.sessionId);
		entered.delete(chat.sessionId);
		return;
	}
	if (addressShowsChat(chat)) {
		held.add(chat.sessionId);
		return;
	}
	held.delete(chat.sessionId);
	entered.delete(chat.sessionId);
	if (addressShowsConversations()) return;
	listeners.forEach((listener) => listener(chat));
};

/** The address changed: ask about a held chat that is no longer on screen. */
export const settleHeldLiveChatLeaves = (): void => {
	[...held].forEach((sessionId) => {
		const chat = entered.get(sessionId);
		if (chat) settleLeave(chat);
	});
};

export const leaveRunningLiveChat = (sessionId: number): void => {
	const chat = entered.get(sessionId);
	if (!chat || pending.has(sessionId)) return;
	pending.set(
		sessionId,
		setTimeout(() => {
			pending.delete(sessionId);
			settleLeave(chat);
		}, 0)
	);
};

/** The chat is over (ended here or by the guest). */
export const markLiveChatEnded = (sessionId: number): void => {
	ended.add(sessionId);
	held.delete(sessionId);
	if (!pending.has(sessionId)) entered.delete(sessionId);
};

export const onRunningLiveChatLeft = (listener: Listener): (() => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

export const resetLiveChatLeaveForTests = (): void => {
	pending.forEach((timer) => clearTimeout(timer));
	pending.clear();
	held.clear();
	entered.clear();
	ended.clear();
};
