import { useEffect, useRef, useState } from 'react';
import { apiGetConsultantEnquiryCount } from '../../api/apiGetConsultantSessionList';
import {
	isConsultantAccessDenied,
	subscribeToConsultantAccountChange
} from '../../api/consultantListAccess';
import {
	type MessageEventData,
	messageEventEmitter
} from '../../services/messageEventEmitter';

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
 * reload when it is over, so the last state is never lost. A transient failure
 * keeps the last count. Losing access or changing accounts clears it.
 */
export const useOpenEnquiryCount = (enabled: boolean): number | null => {
	const [count, setCount] = useState<number | null>(null);
	const lastStart = useRef(-Infinity);

	useEffect(() => {
		if (!enabled) {
			setCount(null);
			return;
		}

		let inFlight: AbortController | null = null;
		let rerun = false;
		let trailing: number | null = null;
		const isVisible = () => document.visibilityState !== 'hidden';

		const cancel = () => {
			inFlight?.abort();
			inFlight = null;
			rerun = false;
			if (trailing !== null) window.clearTimeout(trailing);
			trailing = null;
		};

		const request = async () => {
			if (!isVisible() || trailing !== null) return;
			if (inFlight) {
				rerun = true;
				return;
			}
			const wait =
				lastStart.current +
				ENQUIRY_COUNT_MIN_INTERVAL_MS -
				performance.now();
			if (wait > 0) {
				trailing = window.setTimeout(() => {
					trailing = null;
					void request();
				}, wait);
				return;
			}

			const controller = new AbortController();
			inFlight = controller;
			lastStart.current = performance.now();
			try {
				const next = await apiGetConsultantEnquiryCount(
					controller.signal
				);
				if (inFlight === controller && isVisible()) setCount(next);
			} catch (error) {
				if (
					inFlight === controller &&
					error instanceof Error &&
					isConsultantAccessDenied(error)
				) {
					setCount(null);
				}
			} finally {
				// A cancelled transport can settle after a new request started.
				if (inFlight === controller) {
					inFlight = null;
					if (rerun) {
						rerun = false;
						void request();
					}
				}
			}
		};

		const onEvent = (data: MessageEventData) => {
			if (
				data?.refreshEnquiryList ||
				data?.sessionId ||
				data?.enquiryAccepted
			)
				void request();
		};
		const onVisibility = () => {
			if (isVisible()) void request();
			else cancel();
		};

		const unsubscribe = subscribeToConsultantAccountChange((next) => {
			cancel();
			setCount(null);
			if (next) void request();
		});
		void request();
		messageEventEmitter.on(onEvent);
		document.addEventListener('visibilitychange', onVisibility);
		const interval = window.setInterval(request, ENQUIRY_COUNT_POLL_MS);
		return () => {
			cancel();
			unsubscribe();
			messageEventEmitter.off(onEvent);
			document.removeEventListener('visibilitychange', onVisibility);
			window.clearInterval(interval);
		};
	}, [enabled]);

	return enabled ? count : null;
};
