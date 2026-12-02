/**
 * #2744 checkpoint 2: "Beginnt gleich" counts down and can ring.
 *
 * Within the last {@link COUNTDOWN_MINUTES} minutes the badge says
 * "in 4 Min." instead of "Beginnt gleich". From its menu the counsellor arms
 * an alarm for that appointment: a beep at every minute mark, every five
 * seconds in the last minute (product owner: "piep piep piep"), or a spoken
 * countdown ("Noch 3 Minuten"). One alarm runs per page, however many badges
 * show the same appointment (list, grid, side list).
 *
 * Browsers only play sound after a click on the page: the menu click that
 * arms the alarm is that click, and it unlocks the audio context.
 */

export const COUNTDOWN_MINUTES = 5;

export type SoonAlarmMode = 'beep' | 'voice';

/** Whole minutes left, rounded up, while 0 < left ≤ 5 min; else undefined. */
export const countdownMinutes = (
	start: Date | string,
	now: Date
): number | undefined => {
	const left = new Date(start).getTime() - now.getTime();
	if (left <= 0 || left > COUNTDOWN_MINUTES * 60_000) return undefined;
	return Math.ceil(left / 60_000);
};

/** Has it started (and the alarm is due its final sound)? */
export const hasStarted = (start: Date | string, now: Date) =>
	new Date(start).getTime() <= now.getTime();

export type AlarmCue =
	| { kind: 'beep'; count: number }
	| { kind: 'speak'; minutes: number }
	| { kind: 'start' };

/**
 * What to play between two ticks (`before` → `after`, seconds left).
 * - Every full minute mark from 5 to 2: two beeps (voice: the minutes).
 * - In the last minute: three beeps every 5 seconds (voice: "1 Minute" at
 *   the mark, then the beeps).
 * - At the start: one cue to start.
 */
export const alarmCues = (
	mode: SoonAlarmMode,
	beforeSeconds: number,
	afterSeconds: number
): AlarmCue[] => {
	if (afterSeconds >= beforeSeconds) return [];
	if (beforeSeconds > 0 && afterSeconds <= 0) return [{ kind: 'start' }];
	const cues: AlarmCue[] = [];
	const minuteMark = Math.ceil(beforeSeconds / 60) * 60 - 60;
	const crossedMinute =
		minuteMark >= 60 &&
		minuteMark < beforeSeconds &&
		minuteMark >= afterSeconds &&
		minuteMark <= COUNTDOWN_MINUTES * 60;
	if (crossedMinute) {
		const minutes = minuteMark / 60;
		cues.push(
			mode === 'voice'
				? { kind: 'speak', minutes }
				: { kind: 'beep', count: 2 }
		);
	}
	if (afterSeconds < 60) {
		const fiveMark = Math.ceil(beforeSeconds / 5) * 5 - 5;
		if (fiveMark < beforeSeconds && fiveMark >= afterSeconds) {
			cues.push({ kind: 'beep', count: 3 });
		}
	}
	return cues;
};

/** The parts the page supplies: sound, speech, translated words, clock. */
export interface AlarmOutput {
	beep: (count: number) => void;
	speak: (text: string) => void;
	words: { minutes: (count: number) => string; start: string };
	now: () => Date;
}

interface Armed {
	id: string;
	start: Date;
	mode: SoonAlarmMode;
	lastSeconds: number;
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
		for (const cue of alarmCues(armed.mode, armed.lastSeconds, seconds)) {
			if (cue.kind === 'beep') out.beep(cue.count);
			if (cue.kind === 'speak') out.speak(out.words.minutes(cue.minutes));
			if (cue.kind === 'start') {
				out.beep(4);
				if (armed.mode === 'voice') out.speak(out.words.start);
			}
		}
		armed.lastSeconds = seconds;
		if (seconds <= 0) stop();
	};

	return {
		arm(id: string, start: Date | string, mode: SoonAlarmMode) {
			const out = output();
			const seconds =
				(new Date(start).getTime() - out.now().getTime()) / 1000;
			if (seconds <= 0) return;
			if (timer !== undefined) timers.clearInterval(timer);
			armed = { id, start: new Date(start), mode, lastSeconds: seconds };
			// Confirm at once, so the counsellor hears it works.
			if (mode === 'voice') {
				out.speak(out.words.minutes(Math.ceil(seconds / 60)));
			} else {
				out.beep(1);
			}
			timer = timers.setInterval(tick, TICK_MS);
			notify();
		},
		disarm: stop,
		modeFor: (id: string): SoonAlarmMode | undefined =>
			armed?.id === id ? armed.mode : undefined,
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

let audio: AudioContext | undefined;

/** Short square-wave beeps, loud enough to notice across the room. */
export const playBeeps = (count: number) => {
	const Context =
		window.AudioContext ??
		(window as unknown as { webkitAudioContext?: typeof AudioContext })
			.webkitAudioContext;
	if (!Context) return;
	audio ??= new Context();
	void audio.resume?.();
	const at = audio.currentTime;
	for (let i = 0; i < count; i += 1) {
		const osc = audio.createOscillator();
		const gain = audio.createGain();
		osc.type = 'square';
		osc.frequency.value = 1046;
		gain.gain.value = 0.18;
		osc.connect(gain).connect(audio.destination);
		osc.start(at + i * 0.22);
		osc.stop(at + i * 0.22 + 0.14);
	}
};

/** The browser's own voice, in the page language. */
export const speakText = (text: string, lang: string) => {
	if (!('speechSynthesis' in window)) return;
	const utterance = new SpeechSynthesisUtterance(text);
	utterance.lang = lang;
	window.speechSynthesis.cancel();
	window.speechSynthesis.speak(utterance);
};
