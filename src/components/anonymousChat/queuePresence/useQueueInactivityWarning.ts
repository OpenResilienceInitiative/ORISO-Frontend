import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePracticeActive } from '../../../practice/usePracticeActive';
import {
	isQueueSoundMuted,
	playQueueTone,
	setQueueSoundMuted,
	unlockQueueAudio
} from './queueAlertSound';
import type { QueueTone } from './queueAlertSound';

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

/** What the waiting page's notice says: the question, inactive, last minute, or back. */
export type QueueNoticeKind = 'ping' | 'inactive' | 'lastMinute' | 'back';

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
 * Each step comes with its own tone (question, notice, urgent; no speech
 * since 9 Dec 2026) and the tab title; one minute before the place runs out
 * the guest is warned again, in a notice read out as an alert. The notice can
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
	const { t: translate } = useTranslation();
	const isPracticing = usePracticeActive();
	const realWaiting = waiting && !isPracticing;
	const [notice, setNotice] = useState<QueueNoticeKind | null>(null);
	const [muted, setMuted] = useState(false);
	const startedWaiting = useRef(false);
	const markActiveRef = useRef<() => void>(() => undefined);
	/* The words may change (language switch) without restarting the clock. */
	const words = useRef(translate);
	useEffect(() => {
		words.current = translate;
	}, [translate]);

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

		/* Tones only (Frank, 9 Dec 2026): the tab title and the notice say
		   it in words, the tone only makes the guest look. */
		const warn = (title: string, tone: QueueTone) => {
			document.title = words.current(title);
			playQueueTone(tone);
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
						warn('liveChat.queue.idlePingTitle', 'question');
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
							warn('liveChat.queue.inactiveTitle', 'notice');
							return;
						}
						setNotice('inactive');
						warn('liveChat.queue.inactiveTitle', 'notice');
					}
				};
			if (stage === 'inactive')
				return {
					at: since + LAST_MINUTE_AFTER_MS,
					run: () => {
						stage = 'lastMinute';
						/* In words too, read out as an alert (review on #2956).
						   A hidden tab is not read out, and a guest who comes
						   back is told "back" instead. */
						if (!document.hidden) setNotice('lastMinute');
						warn('liveChat.queue.lastMinuteTitle', 'urgent');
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
					if (stage === 'ping') document.title = originalTitle;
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
 * The counsellor took the guest (Staging demo, Dec 2026): the "ready" tone
 * and the tab title "Gespräch bereit – bitte beitreten", so a guest in
 * another tab comes back. Once, on the change; not for a chat already running on load.
 */
export const useQueueReadyAnnouncement = (accepted: boolean): void => {
	const { t: translate } = useTranslation();
	const isPracticing = usePracticeActive();
	const wasAccepted = useRef(accepted);

	useEffect(() => {
		const justAccepted = accepted && !wasAccepted.current;
		wasAccepted.current = accepted;
		if (!justAccepted || isPracticing) return undefined;
		const originalTitle = document.title;
		const readyTitle = translate('liveChat.queue.readyTitle');
		document.title = readyTitle;
		// The one alert that must be heard, muted reminders or not.
		playQueueTone('ready', { evenWhenMuted: true });
		const onVisibility = () => {
			if (!document.hidden) document.title = originalTitle;
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			document.removeEventListener('visibilitychange', onVisibility);
			// Over before the guest came back: nothing to join any more (#3108).
			if (document.title === readyTitle) document.title = originalTitle;
		};
	}, [accepted, translate, isPracticing]);
};
