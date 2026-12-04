import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { i18n as I18n, TFunction } from 'i18next';
import { usePracticeActive } from '../../../practice/usePracticeActive';
import {
	isQueueSoundMuted,
	playQueueAlert,
	setQueueSoundMuted,
	speakQueueAlert,
	speechLanguageOf,
	stopQueueAlert,
	unlockQueueAudio
} from './queueAlertSound';
import type { QueueAlertOptions } from './queueAlertSound';

/** The server calls a silent guest asleep after this long (ORISO-UserService#1862). */
export const ASLEEP_AFTER_MS = 15 * 1000;
/** On the visible page: "Sind Sie noch da?" after this long without activity. */
export const IDLE_PING_AFTER_MS = 150 * 1000;
/** On the visible page: inactive after this long (`live.chat.queue.idleAfterSeconds`). */
export const IDLE_INACTIVE_AFTER_MS = 180 * 1000;
/** The place is held 15 minutes; the last warning comes one minute before. */
export const HOLD_MS = 15 * 60 * 1000;
export const LAST_MINUTE_AFTER_MS = HOLD_MS - 60 * 1000;
/** When the waiting page was left (tab closed, reload), for the notice on return. */
export const QUEUE_LEFT_AT_KEY = 'oriso.liveChat.queueLeftAt';

/** What the waiting page's notice says: the question, inactive, or back. */
export type QueueNoticeKind = 'ping' | 'inactive' | 'back';

/** Signs of a guest on the visible page; zoom shows as a resize. */
const ACTIVITY_EVENTS = [
	'pointerdown',
	'pointermove',
	'keydown',
	'wheel',
	'touchstart'
] as const;
const WINDOW_ACTIVITY_EVENTS = ['scroll', 'resize'] as const;
/** A touch on the notice itself is for its buttons, which count on their own. */
const NOTICE_SELECTOR = '[data-queue-idle-notice]';

/**
 * When the waiting guest was last active, per waiting page that is mounted.
 * The latest page reports; one stopping leaves the others' clocks alone.
 */
const activityClocks = new Map<symbol, number>();

/**
 * Idle time is a duration, so it is measured on a clock the computer cannot
 * move: a wall-clock jump (NTP, a resumed VM) must not make the server count
 * an active guest as gone for 15 minutes (code review, Dec 2026).
 */
const monotonicNow = (): number => performance.now();

/**
 * Seconds the waiting guest has not used the page, for the enquiry poll: from
 * three minutes on the server counts them inactive since then. Undefined
 * while nobody waits.
 */
export const queueIdleSeconds = (
	now: number = monotonicNow()
): number | undefined => {
	const latest = [...activityClocks.values()].pop();
	return latest === undefined
		? undefined
		: Math.max(0, Math.floor((now - latest) / 1000));
};

/**
 * Back on the waiting page after it was left (tab closed, browser closed)
 * for a while, but within the 15 minutes the place and the sign-in survive.
 * A quick reload is not "away".
 */
const consumeReturnNotice = (now: number): boolean => {
	try {
		const raw = window.localStorage.getItem(QUEUE_LEFT_AT_KEY);
		if (raw === null) return false;
		window.localStorage.removeItem(QUEUE_LEFT_AT_KEY);
		const away = now - Number(raw);
		return away >= ASLEEP_AFTER_MS && away < HOLD_MS;
	} catch {
		return false;
	}
};

const writeLeftAt = (at: number) => {
	try {
		window.localStorage.setItem(QUEUE_LEFT_AT_KEY, String(at));
	} catch {
		// No storage: no notice on return, nothing else.
	}
};

/** Interpolation for the spoken and shown sentences. */
type SpeechOptions = { minutes?: number };

/** Speak in the guest's language, or in English where it has no voice. */
const say = (
	translate: TFunction,
	i18n: I18n | undefined,
	key: string,
	options?: SpeechOptions,
	alert?: QueueAlertOptions
) => {
	const sentence = translate(key, options);
	const lang = speechLanguageOf(i18n?.language);
	const english = englishSentence(i18n, key, options);
	if (alert) speakQueueAlert(sentence, lang, english, alert);
	else speakQueueAlert(sentence, lang, english);
};

/**
 * The English sentence, if English is loaded. It loads on demand
 * (`src/i18n.ts` preloads only German); an unloaded bundle would hand back
 * the German fallback, which an English voice garbles.
 */
const englishSentence = (
	i18n: I18n | undefined,
	key: string,
	options?: SpeechOptions
): string | undefined => {
	const namespace = String(i18n?.options?.defaultNS ?? 'common');
	if (!i18n?.getResource?.('en', namespace, key)) return undefined;
	return i18n.getFixedT('en')(key, options);
};

/**
 * A guest waiting in the live-chat queue who is not there any more is
 * inactive: skipped, but keeping their place until 15 minutes after their
 * last activity (Staging demo, Dec 2026).
 *
 * - **Page hidden** (another tab, the browser in the background): inactive
 *   after 15 seconds. The waiting page's polls are the sign of life and pause
 *   while hidden (`startQueueGuestPoll`), so the server agrees.
 * - **Page shown, untouched**: "Sind Sie noch da?" after 2:30, inactive after
 *   3:00. Touching, typing, scrolling and zooming count as activity. The poll
 *   reports the idle time (`queueIdleSeconds`) and the server counts from the
 *   last activity, so 12 of the 15 minutes are left.
 *
 * Each step comes with a chime, a spoken sentence and the tab title; one
 * minute before the place runs out the guest is warned again. The notice can
 * switch the sounds off. Coming back — also after a closed tab, within the
 * 15 minutes the sign-in survives — says they are active again.
 */
export interface QueueInactivity {
	notice: QueueNoticeKind | null;
	/** Minutes of the place left when the guest turned inactive. */
	minutesLeft: number;
	dismissNotice: () => void;
	muted: boolean;
	toggleMute: () => void;
}

type Stage = 'active' | 'ping' | 'inactive' | 'lastMinute';

export const useQueueInactivityWarning = (
	waiting: boolean
): QueueInactivity => {
	const { t: translate, i18n } = useTranslation();
	const isPracticing = usePracticeActive();
	const realWaiting = waiting && !isPracticing;
	const [notice, setNotice] = useState<QueueNoticeKind | null>(null);
	const [muted, setMuted] = useState(false);
	const startedWaiting = useRef(false);
	const markActiveRef = useRef<() => void>(() => undefined);
	/* The words may change (language switch) without restarting the clock. */
	const words = useRef({ translate, i18n });
	useEffect(() => {
		words.current = { translate, i18n };
	}, [translate, i18n]);

	useEffect(() => {
		if (!realWaiting) {
			startedWaiting.current = false;
			return undefined;
		}
		// Consume the stored timestamp once when the real waiting room opens.
		// Replaying effect setup must preserve the return notice.
		if (!startedWaiting.current) {
			startedWaiting.current = true;
			setNotice(consumeReturnNotice(Date.now()) ? 'back' : null);
			setMuted(isQueueSoundMuted());
		}
		const originalTitle = document.title;
		let stage: Stage = 'active';
		let timer: number | null = null;
		const owner = Symbol('waiting page');
		let activityAt = monotonicNow();
		const setActivity = (at: number) => {
			activityAt = at;
			activityClocks.set(owner, at);
		};
		setActivity(activityAt);
		// English stands in where the language has no voice: load it now.
		void words.current.i18n?.loadLanguages?.('en');

		const warn = (
			title: string,
			speech: string,
			options?: SpeechOptions
		) => {
			const { translate: t, i18n: language } = words.current;
			document.title = t(title);
			playQueueAlert();
			say(t, language, speech, options);
		};

		/** When the next step is due, measured from the last activity. */
		const nextStep = (): { at: number; run: () => void } | null => {
			const since = activityAt;
			if (stage === 'active' && !document.hidden)
				return {
					at: since + IDLE_PING_AFTER_MS,
					run: () => {
						stage = 'ping';
						setNotice('ping');
						warn(
							'liveChat.queue.idlePingTitle',
							'liveChat.queue.idlePing'
						);
					}
				};
			if (stage === 'active' || stage === 'ping')
				return {
					at:
						since +
						(document.hidden
							? ASLEEP_AFTER_MS
							: IDLE_INACTIVE_AFTER_MS),
					run: () => {
						stage = 'inactive';
						if (document.hidden) {
							warn(
								'liveChat.queue.inactiveTitle',
								'liveChat.queue.inactiveSpeech'
							);
							return;
						}
						setNotice('inactive');
						warn(
							'liveChat.queue.inactiveTitle',
							'liveChat.queue.idleInactive',
							{ minutes: minutesLeftWhenIdle }
						);
					}
				};
			if (stage === 'inactive')
				return {
					at: since + LAST_MINUTE_AFTER_MS,
					run: () => {
						stage = 'lastMinute';
						warn(
							'liveChat.queue.lastMinuteTitle',
							'liveChat.queue.lastMinuteSpeech'
						);
					}
				};
			return null;
		};

		/* One timer for the next step. Activity only moves `activityAt`; a
		   timer that fires early finds the step not due and waits on. */
		const schedule = () => {
			if (timer !== null) window.clearTimeout(timer);
			timer = null;
			const step = nextStep();
			if (!step) return;
			timer = window.setTimeout(
				() => {
					timer = null;
					// Measured again: the guest may have been active meanwhile.
					const due = nextStep();
					if (due && monotonicNow() >= due.at) due.run();
					schedule();
				},
				Math.max(0, step.at - monotonicNow())
			);
		};

		const markActive = () => {
			const wasInactive = stage === 'inactive' || stage === 'lastMinute';
			setActivity(monotonicNow());
			if (stage === 'active') return;
			stage = 'active';
			stopQueueAlert();
			document.title = originalTitle;
			setNotice(wasInactive ? 'back' : null);
			schedule();
		};
		markActiveRef.current = markActive;

		const onActivity = (event: Event) => {
			unlockQueueAudio();
			if (document.hidden) return;
			if (
				event.target instanceof Element &&
				event.target.closest(NOTICE_SELECTOR)
			)
				return;
			markActive();
		};
		const onVisibility = () => {
			if (document.hidden) {
				// The polls kept the server's clock until now.
				if (stage === 'active' || stage === 'ping') {
					if (stage === 'ping') {
						stopQueueAlert();
						document.title = originalTitle;
					}
					setActivity(monotonicNow());
					stage = 'active';
					setNotice(null);
				}
				schedule();
				return;
			}
			markActive();
			schedule();
		};
		const onPageHide = () => writeLeftAt(Date.now());

		// Waiting starts right after the guest's click: prepare sound now.
		unlockQueueAudio();
		ACTIVITY_EVENTS.forEach((type) =>
			document.addEventListener(type, onActivity, { passive: true })
		);
		// Scroll does not bubble: catch it on the way down, from any panel.
		document.addEventListener('scroll', onActivity, {
			capture: true,
			passive: true
		});
		WINDOW_ACTIVITY_EVENTS.forEach((type) =>
			window.addEventListener(type, onActivity, { passive: true })
		);
		window.visualViewport?.addEventListener('resize', onActivity);
		document.addEventListener('visibilitychange', onVisibility);
		window.addEventListener('pagehide', onPageHide);
		schedule();

		return () => {
			if (timer !== null) window.clearTimeout(timer);
			activityClocks.delete(owner);
			markActiveRef.current = () => undefined;
			// Accepted or gone while a sentence was due: say nothing more.
			stopQueueAlert();
			ACTIVITY_EVENTS.forEach((type) =>
				document.removeEventListener(type, onActivity)
			);
			document.removeEventListener('scroll', onActivity, {
				capture: true
			});
			WINDOW_ACTIVITY_EVENTS.forEach((type) =>
				window.removeEventListener(type, onActivity)
			);
			window.visualViewport?.removeEventListener('resize', onActivity);
			document.removeEventListener('visibilitychange', onVisibility);
			window.removeEventListener('pagehide', onPageHide);
			document.title = originalTitle;
		};
	}, [realWaiting]);

	const dismissNotice = useCallback(() => {
		setNotice(null);
		markActiveRef.current();
	}, []);

	const toggleMute = useCallback(() => {
		if (!realWaiting) return;
		const next = !isQueueSoundMuted();
		setQueueSoundMuted(next);
		setMuted(next);
		setNotice(null);
		markActiveRef.current();
	}, [realWaiting]);

	return {
		notice: realWaiting ? notice : null,
		minutesLeft: minutesLeftWhenIdle,
		dismissNotice,
		muted,
		toggleMute
	};
};

/** 15 minutes held, three of them already idle. */
const minutesLeftWhenIdle = Math.round(
	(HOLD_MS - IDLE_INACTIVE_AFTER_MS) / 60000
);

/**
 * The counsellor took the guest (Staging demo, Dec 2026): a chime, "Ihr
 * Gespräch ist bereit. Bitte treten Sie jetzt dem Live-Chat bei." in the
 * guest's language, and the tab title, so a guest in another tab comes
 * back. Once, on the change; not for a chat already running on load.
 */
export const useQueueReadyAnnouncement = (accepted: boolean): void => {
	const { t: translate, i18n } = useTranslation();
	const isPracticing = usePracticeActive();
	const wasAccepted = useRef(accepted);

	useEffect(() => {
		const justAccepted = accepted && !wasAccepted.current;
		wasAccepted.current = accepted;
		if (!justAccepted || isPracticing) return undefined;
		const originalTitle = document.title;
		document.title = translate('liveChat.queue.readyTitle');
		// The one alert that must be heard, muted reminders or not.
		playQueueAlert({ evenWhenMuted: true });
		say(translate, i18n, 'liveChat.queue.readySpeech', undefined, {
			evenWhenMuted: true
		});
		const onVisibility = () => {
			if (!document.hidden) document.title = originalTitle;
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () =>
			document.removeEventListener('visibilitychange', onVisibility);
	}, [accepted, translate, i18n, isPracticing]);
};
