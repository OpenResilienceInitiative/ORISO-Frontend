import { matchPath } from 'react-router-dom';

/**
 * Which running live chat the counsellor just walked away from.
 *
 * Leaving the conversations (for the calendar, the profile, …) asks what
 * should happen to the running live chat they had open last: end it and take
 * the next person, end it, or keep it running. Moving on to another
 * conversation or to a list asks nothing yet: counsellors run several live
 * chats side by side (#3039), and `RunningLiveChatsBar` above the lists keeps
 * showing them. Such a leave is held until the address changes to a page
 * outside the conversations (`settleHeldLiveChatLeaves`). That also covers a
 * conversation that reloads, e.g. right after accepting (#3106).
 *
 * The app uses a `BrowserRouter`, which cannot hold a navigation back, so the
 * question comes right after the counsellor left; the chat keeps running until
 * they answer, nothing is lost.
 *
 * The conversation header reports entering and leaving. A leave is settled
 * one tick later, so a re-render that leaves and enters the same chat, or a
 * chat ended while leaving, does not ask.
 */
export interface LeftLiveChat {
	sessionId: number;
	name: string;
}

type Listener = (chat: LeftLiveChat) => void;

const listeners = new Set<Listener>();
const entered = new Map<number, LeftLiveChat>();
const ended = new Set<number>();
const pending = new Map<number, ReturnType<typeof setTimeout>>();
/** Left, but still inside the conversations; the last one left comes last. */
const held = new Set<number>();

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
	held.delete(chat.sessionId);
	if (ended.has(chat.sessionId)) {
		entered.delete(chat.sessionId);
		return;
	}
	if (addressShowsConversations()) {
		held.add(chat.sessionId);
		return;
	}
	entered.delete(chat.sessionId);
	// One question, not one per running chat.
	held.forEach((sessionId) => entered.delete(sessionId));
	held.clear();
	listeners.forEach((listener) => listener(chat));
};

/** The address changed: outside the conversations, ask about the last chat. */
export const settleHeldLiveChatLeaves = (): void => {
	// A chat being left right now is the last one; its own timer asks.
	if (pending.size > 0) return;
	const chat = entered.get([...held].at(-1) ?? -1);
	if (chat) settleLeave(chat);
};

/** The server's running chats: a chat that ended meanwhile is not asked about. */
export const forgetEndedLiveChatLeaves = (
	runningSessionIds: readonly number[]
): void => {
	held.forEach((sessionId) => {
		if (!runningSessionIds.includes(sessionId)) {
			held.delete(sessionId);
			entered.delete(sessionId);
		}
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
