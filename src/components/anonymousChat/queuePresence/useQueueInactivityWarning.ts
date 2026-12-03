import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
	playQueueAlert,
	speakQueueAlert,
	speechLanguageOf,
	stopQueueAlert,
	unlockQueueAudio
} from './queueAlertSound';

/** The server calls a silent guest asleep after this long (ORISO-UserService#1862). */
export const ASLEEP_AFTER_MS = 15 * 1000;
/** The place is held 15 minutes; the second warning comes one minute before. */
export const LAST_MINUTE_AFTER_MS = 14 * 60 * 1000;

/**
 * A guest waiting in the live-chat queue who leaves the page (another tab,
 * the browser in the background) is asleep after 15 seconds: skipped, but
 * keeping their place for 15 minutes (Staging demo, Dec 2026). They hear it:
 * a chime and a spoken sentence when they fall asleep, and again one minute
 * before the place is released; the tab title says it too. Coming back stops
 * all of it.
 *
 * The waiting page's polls are the guest's sign of life and pause while the
 * page is hidden (`startQueueGuestPoll`), so the server and this warning
 * agree on who is asleep.
 */
export const useQueueInactivityWarning = (waiting: boolean): void => {
	const { t: translate, i18n } = useTranslation();

	useEffect(() => {
		if (!waiting) return undefined;
		const lang = speechLanguageOf(i18n?.language);
		const originalTitle = document.title;
		const timers: number[] = [];

		const warn = (kind: 'inactive' | 'lastMinute') => {
			document.title = translate(`liveChat.queue.${kind}Title`);
			playQueueAlert();
			speakQueueAlert(translate(`liveChat.queue.${kind}Speech`), lang);
		};
		const clear = () => {
			timers.splice(0).forEach((timer) => window.clearTimeout(timer));
		};
		const onVisibility = () => {
			clear();
			if (document.hidden) {
				timers.push(
					window.setTimeout(() => warn('inactive'), ASLEEP_AFTER_MS),
					window.setTimeout(
						() => warn('lastMinute'),
						LAST_MINUTE_AFTER_MS
					)
				);
				return;
			}
			stopQueueAlert();
			document.title = originalTitle;
		};
		const onTouch = () => unlockQueueAudio();
		// Waiting starts right after the guest's click: prepare sound now.
		unlockQueueAudio();

		document.addEventListener('visibilitychange', onVisibility);
		document.addEventListener('pointerdown', onTouch);
		document.addEventListener('keydown', onTouch);
		if (document.hidden) onVisibility();
		return () => {
			clear();
			// Accepted or gone while a sentence was due: say nothing more.
			stopQueueAlert();
			document.removeEventListener('visibilitychange', onVisibility);
			document.removeEventListener('pointerdown', onTouch);
			document.removeEventListener('keydown', onTouch);
			document.title = originalTitle;
		};
	}, [waiting, translate, i18n?.language]);
};
