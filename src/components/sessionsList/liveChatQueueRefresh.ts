import { useEffect, useRef } from 'react';

/** Below the 15 seconds after which the server calls a silent guest asleep. */
export const LIVE_CHAT_QUEUE_REFRESH_MS = 10 * 1000;

/**
 * Only an enquiry list that can show live chats refreshes: "Nearby" holds
 * none, and every refresh reads both feeds.
 */
export const refreshesLiveChatQueue = (
	isEnquiryList: boolean,
	chip: string | null
): boolean => isEnquiryList && chip !== 'nearby';

/**
 * Keeps the counsellor's live-chat queue current (Staging demo, Dec 2026): a
 * guest falling asleep or waking up is no event the server sends, so the
 * queue asks again while it is on screen. Not in a background tab.
 */
export const useLiveChatQueueRefresh = (
	active: boolean,
	refresh: () => void
): void => {
	const latest = useRef(refresh);
	useEffect(() => {
		latest.current = refresh;
	});
	useEffect(() => {
		if (!active) return undefined;
		const timer = window.setInterval(() => {
			if (document.hidden) return;
			latest.current();
		}, LIVE_CHAT_QUEUE_REFRESH_MS);
		return () => window.clearInterval(timer);
	}, [active]);
};
