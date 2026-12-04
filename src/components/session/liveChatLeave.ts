/**
 * Which running live chat the counsellor just walked away from.
 *
 * One live chat per counsellor (product owner, 3 Dec 2026, after the Staging
 * demo): leaving a running live chat asks what should happen to it — end it
 * and take the next person, end it, or keep it running. The app uses a
 * `BrowserRouter`, which cannot hold a navigation back, so the question
 * comes right after the counsellor left; the chat keeps running until they
 * answer, nothing is lost.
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

export const enterRunningLiveChat = (chat: LeftLiveChat): void => {
	const timer = pending.get(chat.sessionId);
	if (timer) {
		clearTimeout(timer);
		pending.delete(chat.sessionId);
	}
	ended.delete(chat.sessionId);
	entered.set(chat.sessionId, chat);
};

export const leaveRunningLiveChat = (sessionId: number): void => {
	const chat = entered.get(sessionId);
	if (!chat || pending.has(sessionId)) return;
	pending.set(
		sessionId,
		setTimeout(() => {
			pending.delete(sessionId);
			entered.delete(sessionId);
			if (ended.has(sessionId)) return;
			listeners.forEach((listener) => listener(chat));
		}, 0)
	);
};

/** The chat is over (ended here, by the guest, or replaced by the next one). */
export const markLiveChatEnded = (sessionId: number): void => {
	ended.add(sessionId);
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
	entered.clear();
	ended.clear();
};

/**
 * Ask again about a live chat that is still running although it should have
 * ended (replacing it by the next guest failed to end it): the same dialog as
 * after leaving it.
 */
export const askAboutRunningLiveChat = (chat: LeftLiveChat): void => {
	listeners.forEach((listener) => listener(chat));
};
