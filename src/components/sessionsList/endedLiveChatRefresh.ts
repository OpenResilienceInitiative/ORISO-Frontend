import { useEffect } from 'react';
import { messageEventEmitter } from '../../services/messageEventEmitter';

/**
 * Wait a moment before the reload: the "chat ended" notice can reach the
 * counsellor before the server has stored the end.
 */
export const ENDED_LIVE_CHAT_REFRESH_DELAY_MS = 1500;

/**
 * A counsellor's live chat that the guest ended (or left and deleted) must
 * leave the list at once (Staging demo, Dec 2026). The card hears the
 * "chat ended" notice live; this reloads the list once, and the list drops
 * finished live chats (`isFinishedLiveChat`).
 */
/** Per page load, not per card: the reload can remount the card. */
const refreshed = new Set<number>();

export const resetEndedLiveChatRefreshForTests = (): void => {
	refreshed.clear();
};

export const useRefreshListWhenLiveChatEnds = ({
	enabled,
	sessionId,
	ended
}: {
	/** A counsellor viewing their own running live chat. */
	enabled: boolean;
	sessionId: number | null | undefined;
	ended: boolean;
}): void => {
	useEffect(() => {
		if (!enabled || !ended || sessionId == null) return;
		if (refreshed.has(sessionId)) return;
		const timer = setTimeout(() => {
			refreshed.add(sessionId);
			messageEventEmitter.emit({ refreshSessionList: true, sessionId });
		}, ENDED_LIVE_CHAT_REFRESH_DELAY_MS);
		return () => clearTimeout(timer);
	}, [enabled, ended, sessionId]);
};
