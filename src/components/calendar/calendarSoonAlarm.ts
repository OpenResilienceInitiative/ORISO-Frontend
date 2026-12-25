import { playOrisoTone } from '../../utils/sound/orisoTones';

/**
 * #2744 checkpoint 2: "Beginnt gleich" counts down and can ring.
 *
 * Within the last {@link COUNTDOWN_MINUTES} minutes the badge says
 * "in 4 Min." instead of "Beginnt gleich". From its menu the counsellor arms
 * an alarm for that appointment. Tones only (Frank, 9 Dec 2026), and quiet
 * (10 Dec 2026): a tick to confirm, the notice one minute before and the
 * start tone 15 seconds before (`ALARM_MARKS`) — the shared ORISO tones, no
 * spoken countdown. One alarm runs per page, however many badges show
 * the same appointment (list, grid, side list).
 *
 * Browsers only play sound after a click on the page: the menu click that
 * arms the alarm is that click, and it unlocks the audio context.
 */

export const COUNTDOWN_MINUTES = 5;

/** Whole minutes left, rounded up, while 0 < left ≤ 5 min; else undefined. */
export const countdownMinutes = (
	start: Date | string,
	now: Date
): number | undefined => {
	const left = new Date(start).getTime() - now.getTime();
	if (left <= 0 || left > COUNTDOWN_MINUTES * 60_000) return undefined;
	return Math.ceil(left / 60_000);
};

export type AlarmTone = 'tick' | 'notice' | 'start';

export type AlarmCue = { kind: 'tone'; tone: AlarmTone };

/**
 * When the alarm sounds, in seconds before the start (Frank, 10 Dec 2026:
 * "eine Minute vorher reicht und dann noch mal 15 Sekunden"). Two tones,
 * nothing at every minute and no ticking.
 */
export const ALARM_MARKS: ReadonlyArray<{ at: number; tone: AlarmTone }> = [
	{ at: 60, tone: 'notice' },
	{ at: 15, tone: 'start' }
];

/**
 * What to play between two ticks (`before` → `after`, seconds left). At most
 * one tone: if a throttled background tab jumps over both marks, only the
 * later one plays, so two melodies never sound as one chord.
 */
export const alarmCues = (
	beforeSeconds: number,
	afterSeconds: number
): AlarmCue[] =>
	ALARM_MARKS.filter(({ at }) => beforeSeconds > at && afterSeconds <= at)
		.slice(-1)
		.map(({ tone }) => ({ kind: 'tone', tone }));

const LAST_MARK = Math.min(...ALARM_MARKS.map(({ at }) => at));

/** The parts the page supplies: sound and clock. */
export interface AlarmOutput {
	tone: (tone: AlarmTone) => void;
	now: () => Date;
}

interface Armed {
	id: string;
	start: Date;
	lastSeconds: number;
	/** Armed after the last mark: ring once when it begins instead. */
	ringAtStart: boolean;
}

const TICK_MS = 1000;

/** The page-wide alarm: one armed appointment at a time. */
export const createSoonAlarm = (
	output: () => AlarmOutput,
	ownTimers?: Pick<Window, 'setInterval' | 'clearInterval'>
) => {
	// Read lazily: the module also loads where there is no window (tests).
	const timers = {
		setInterval: (fn: () => void, ms: number) =>
			(ownTimers ?? window).setInterval(fn, ms),
		clearInterval: (id: number) => (ownTimers ?? window).clearInterval(id)
	};
	let armed: Armed | undefined;
	let timer: number | undefined;
	const listeners = new Set<() => void>();
	const notify = () => listeners.forEach((listener) => listener());

	const stop = () => {
		if (timer !== undefined) timers.clearInterval(timer);
		timer = undefined;
		armed = undefined;
		notify();
	};

	const tick = () => {
		if (!armed) return;
		const out = output();
		const seconds = (armed.start.getTime() - out.now().getTime()) / 1000;
		for (const due of alarmCues(armed.lastSeconds, seconds)) {
			out.tone(due.tone);
		}
		armed.lastSeconds = seconds;
		if (seconds <= 0) {
			if (armed.ringAtStart) out.tone('start');
			stop();
		}
	};

	return {
		arm(id: string, start: Date | string) {
			const out = output();
			const seconds =
				(new Date(start).getTime() - out.now().getTime()) / 1000;
			if (seconds <= 0) return;
			if (timer !== undefined) timers.clearInterval(timer);
			armed = {
				id,
				start: new Date(start),
				lastSeconds: seconds,
				ringAtStart: seconds <= LAST_MARK
			};
			// Confirm at once, so the counsellor hears it works.
			out.tone('tick');
			timer = timers.setInterval(tick, TICK_MS);
			notify();
		},
		disarm: stop,
		isArmed: (id: string): boolean => armed?.id === id,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		tick
	};
};

export type SoonAlarm = ReturnType<typeof createSoonAlarm>;

/** The page's alarm tone: the shared, soft ORISO tones. */
export const playAlarmTone = (tone: AlarmTone): void => {
	playOrisoTone(tone);
};
