import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGetConsultantEnquiryCount } from '../../api/apiGetConsultantSessionList';
import { messageEventEmitter } from '../../services/messageEventEmitter';

/**
 * Fallback only (FE#1435): a colleague's takeover normally arrives as the
 * Matrix acceptance notice (`enquiryAccepted`); this re-check covers a missed
 * notice and enquiries without one (anonymous live chat).
 */
export const ENQUIRY_COUNT_POLL_MS = 30000;

/**
 * At most one count request starts per this interval. App start fires many
 * reload signals back to back (every ended live-chat card, Matrix events with
 * a sessionId); unthrottled that was a request about every 0.5 s.
 */
export const ENQUIRY_COUNT_MIN_INTERVAL_MS = 1000;

/**
 * Open enquiries for the "Anfragen" nav badge (FE#1435): null until the
 * first answer. Reloads on the enquiry-list refresh signal (a new enquiry in
 * the feed, an enquiry accepted or denied here), on the Matrix acceptance
 * notice (a colleague took an enquiry), on a visible poll and when the tab
 * becomes visible again. A signal after a quiet
 * `ENQUIRY_COUNT_MIN_INTERVAL_MS` loads at once; signals inside it share one
 * reload when it is over, so the last state is never lost. A failed reload
 * keeps the last count.
 */
export const useOpenEnquiryCount = (enabled: boolean): number | null => {
	const [count, setCount] = useState<number | null>(null);
	const inFlight = useRef(false);
	const rerun = useRef(false);
	const mounted = useRef(true);
	const lastStart = useRef(-Infinity);
	const trailing = useRef<number | null>(null);

	const load = useCallback(async () => {
		if (inFlight.current) {
			// A signal during a request must still be reflected afterwards.
			rerun.current = true;
			return;
		}
		inFlight.current = true;
		try {
			do {
				rerun.current = false;
				lastStart.current = performance.now();
				try {
					const next = await apiGetConsultantEnquiryCount();
					if (mounted.current) setCount(next);
				} catch {
					// Keep the last known count; the next trigger retries.
				}
			} while (rerun.current && mounted.current);
		} finally {
			inFlight.current = false;
		}
	}, []);

	const request = useCallback(() => {
		// A reload is already waiting; it will carry this signal too.
		if (trailing.current !== null) return;
		const wait =
			lastStart.current +
			ENQUIRY_COUNT_MIN_INTERVAL_MS -
			performance.now();
		if (wait <= 0) {
			void load();
			return;
		}
		trailing.current = window.setTimeout(() => {
			trailing.current = null;
			void load();
		}, wait);
	}, [load]);

	useEffect(() => {
		mounted.current = true;
		if (!enabled) return;
		request();
		const onEvent = (data: {
			refreshEnquiryList?: boolean;
			sessionId?: number;
			enquiryAccepted?: boolean;
		}) => {
			if (
				data?.refreshEnquiryList ||
				data?.sessionId ||
				data?.enquiryAccepted
			)
				request();
		};
		const isVisible = () => document.visibilityState !== 'hidden';
		const onVisibility = () => {
			if (isVisible()) request();
		};
		messageEventEmitter.on(onEvent);
		document.addEventListener('visibilitychange', onVisibility);
		const interval = window.setInterval(() => {
			if (isVisible()) request();
		}, ENQUIRY_COUNT_POLL_MS);
		return () => {
			mounted.current = false;
			messageEventEmitter.off(onEvent);
			document.removeEventListener('visibilitychange', onVisibility);
			window.clearInterval(interval);
			if (trailing.current !== null) {
				window.clearTimeout(trailing.current);
				trailing.current = null;
			}
		};
	}, [enabled, request]);

	return enabled ? count : null;
};
