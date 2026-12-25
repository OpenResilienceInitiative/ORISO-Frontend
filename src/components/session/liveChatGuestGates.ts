/**
 * Which guest behaviour a live-chat conversation view applies.
 *
 * - `guestEndState`: the locked composer and `LiveChatEndedDialog` once the
 *   chat ends. Not for a lasting (converted) account, which keeps its history.
 * - `resumeWindow`: the sign-in survives a closed browser for 15 minutes.
 *   Security-relevant, so only for an account the server confirmed as a
 *   guest (`lasting === false`); unknown never counts (code review, Dec 2026).
 *
 * Live-chat guests carry the same `user` role as registered askers, so the
 * role cannot tell them apart; the server's answer does.
 */
export interface LiveChatGuestGates {
	guestEndState: boolean;
	resumeWindow: boolean;
}

export const liveChatGuestGates = ({
	inLiveChatAsAsker,
	lasting
}: {
	inLiveChatAsAsker: boolean;
	/** The server's answer: lasting account, guest, or unknown (null). */
	lasting: boolean | null;
}): LiveChatGuestGates => ({
	guestEndState: inLiveChatAsAsker && lasting !== true,
	resumeWindow: inLiveChatAsAsker && lasting === false
});
