/**
 * ORISO's own tones (Frank, 9 Dec 2026: "tones only"). Every sound that
 * announces something — a waiting guest's reminders, the appointment alarm,
 * the breathing phases — comes from here. No spoken announcements and no
 * voice files: a short, soft melody per event, made in the browser with Web
 * Audio. That needs no network, no licence and no bytes on the wire.
 *
 * Rules every tone keeps (`orisoTones.test.ts`):
 * - sine waves only, nothing above 1100 Hz: friendly, never an alarm;
 * - every note fades in (no click) and out;
 * - at most 1.5 s from first to last note, quiet enough to sit under speech;
 * - each event has its own melody, so they can be told apart without
 *   looking.
 *
 * A tone is never the only sign: the page always shows the same in words
 * (notice, tab title, `aria-live`). Muting and volume belong to the caller,
 * which knows its own setting; pass them on every call.
 *
 * Browsers only play sound once the page was touched. `unlockOrisoTones`
 * belongs in a click handler; playing also creates the shared context,
 * which browsers with sticky user activation allow.
 */

export interface ToneNote {
	/** Pitch in Hz. */
	frequency: number;
	/** Seconds after the tone starts. */
	at: number;
	/** Seconds until the note has faded out. */
	duration: number;
	/** Loudest point, 0–1, before the caller's volume. */
	level: number;
}

const note = (
	frequency: number,
	at: number,
	duration: number,
	level: number
): ToneNote => ({ frequency, at, duration, level });

// Pitches (equal temperament, A4 = 440 Hz).
const G4 = 392;
const A4 = 440;
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const GS5 = 830.61;
const A5 = 880;
const B5 = 987.77;
const C6 = 1046.5;

export const ORISO_TONES = {
	/** "Are you still there?" A rising fifth that sounds like a question. */
	question: [note(A4, 0, 0.22, 0.16), note(E5, 0.2, 0.42, 0.16)],
	/** Something changed; have a look. A rising major third. */
	notice: [note(E5, 0, 0.24, 0.2), note(GS5, 0.2, 0.4, 0.2)],
	/**
	 * Time is running out. The notice carried one step higher, played once
	 * (Frank, 10 Dec 2026): a little brighter, no repetition, no harshness.
	 */
	urgent: [
		note(E5, 0, 0.2, 0.24),
		note(GS5, 0.18, 0.22, 0.24),
		note(B5, 0.36, 0.5, 0.24)
	],
	/** Someone is here for you. Three notes up, a friendly "here we go". */
	ready: [
		note(C5, 0, 0.26, 0.22),
		note(E5, 0.16, 0.26, 0.22),
		note(G5, 0.32, 0.6, 0.22)
	],
	/** One short, wooden tick for a countdown. */
	tick: [note(A5, 0, 0.12, 0.18)],
	/** About to begin (appointment alarm, 15 s before). A rising fourth that lands. */
	start: [note(G5, 0, 0.24, 0.22), note(C6, 0.2, 0.6, 0.22)],
	/** Breathing: in, hold, out, rest. One soft, long note each. */
	breatheIn: [note(C5, 0, 0.9, 0.12)],
	breatheHold: [note(E5, 0, 0.7, 0.1)],
	breatheOut: [note(G4, 0, 0.9, 0.12)],
	breatheRest: [note(A4, 0, 0.7, 0.1)]
} satisfies Record<string, readonly ToneNote[]>;

export type OrisoTone = keyof typeof ORISO_TONES;

export interface PlayToneOptions {
	/** The caller's own "sound off". Muted plays nothing and opens nothing. */
	muted?: boolean;
	/** 0–1, multiplies every note. Defaults to 1. */
	volume?: number;
}

/** Fade-in time; anything faster clicks. */
const ATTACK_S = 0.015;
const SILENT = 0.0001;

declare global {
	interface Window {
		/** Older Safari only has the prefixed constructor. */
		webkitAudioContext?: typeof AudioContext;
	}
}

let context: AudioContext | null = null;
/** Notes scheduled and not yet over, so `stopOrisoTones` can end them. */
const sounding = new Set<OscillatorNode>();

const contextClass = (): typeof AudioContext | null =>
	typeof window === 'undefined'
		? null
		: (globalThis.AudioContext ?? window.webkitAudioContext ?? null);

const sharedContext = (): AudioContext | null => {
	const Context = contextClass();
	if (!Context) return null;
	try {
		context ??= new Context();
		void context.resume?.()?.catch?.(() => undefined);
	} catch {
		context = null;
	}
	return context;
};

/** Whether this browser can play the tones at all (Web Audio exists). */
export const canPlayOrisoTones = (): boolean => contextClass() !== null;

/** Call from a click or touch: browsers then allow sound later on. */
export const unlockOrisoTones = (): void => {
	sharedContext();
};

/** Test-only: forget the shared context. */
export const resetOrisoTonesForTests = (): void => {
	context = null;
	sounding.clear();
};

/**
 * End every tone that is still sounding or scheduled, at once: for "sound
 * off", closing a page, or before a tone that must be heard alone.
 */
export const stopOrisoTones = (): void => {
	const now = context?.currentTime ?? 0;
	sounding.forEach((oscillator) => {
		try {
			oscillator.stop(now);
		} catch {
			// Already over, or older WebKit, which refuses a second stop().
		}
		try {
			// Disconnecting silences the note even where stop() was refused.
			oscillator.disconnect();
		} catch {
			// Already disconnected.
		}
	});
	sounding.clear();
};

/**
 * A tone sent now would wait in the context and later sound together with
 * every other one (review on #2956, 11 Dec 2026), so it is skipped: while
 * the system has paused the sound (iOS reports "interrupted"), or while the
 * browser holds it back because the page has had no click at all. Once
 * there was a click, `sharedContext` resumes the context and the tone plays.
 * Where the browser cannot say, the tone is sent as before.
 */
const heldBack = (audio: AudioContext): boolean => {
	const state: string = audio.state;
	return (
		state === 'interrupted' ||
		(state === 'suspended' &&
			globalThis.navigator?.userActivation?.hasBeenActive === false)
	);
};

const clampVolume = (volume: number) => Math.max(0, Math.min(1, volume));

const playNote = (
	audio: AudioContext,
	start: number,
	played: ToneNote,
	volume: number
) => {
	const begin = start + played.at;
	const end = begin + played.duration;
	const oscillator = audio.createOscillator();
	const gain = audio.createGain();
	oscillator.type = 'sine';
	oscillator.frequency.setValueAtTime(played.frequency, begin);
	gain.gain.setValueAtTime(SILENT, begin);
	gain.gain.exponentialRampToValueAtTime(
		Math.max(SILENT, played.level * volume),
		begin + ATTACK_S
	);
	gain.gain.exponentialRampToValueAtTime(SILENT, end);
	oscillator.connect(gain).connect(audio.destination);
	oscillator.start(begin);
	oscillator.stop(end + 0.02);
	sounding.add(oscillator);
	oscillator.onended = () => sounding.delete(oscillator);
};

/**
 * Play one tone. Returns whether it was sent to the speakers: false when
 * muted, at volume 0, or where the browser has no Web Audio. Never throws.
 */
export const playOrisoTone = (
	tone: OrisoTone,
	{ muted = false, volume = 1 }: PlayToneOptions = {}
): boolean => {
	const level = clampVolume(volume);
	if (muted || level === 0) return false;
	const audio = sharedContext();
	if (!audio || heldBack(audio)) return false;
	try {
		const start = audio.currentTime + 0.01;
		for (const played of ORISO_TONES[tone]) {
			playNote(audio, start, played, level);
		}
		return true;
	} catch {
		return false;
	}
};
