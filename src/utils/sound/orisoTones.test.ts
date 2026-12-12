// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	canPlayOrisoTones,
	ORISO_TONES,
	OrisoTone,
	playOrisoTone,
	resetOrisoTonesForTests,
	stopOrisoTones
} from './orisoTones';

/**
 * A stand-in for Web Audio that records what a listener would hear: for
 * every oscillator its waveform, pitch, start, and the loudest point and
 * the time it takes to get there (the attack).
 */
interface HeardNote {
	type: string;
	frequency: number;
	start: number;
	peak: number;
	attack: number;
	/** When the note was told to stop. */
	stoppedAt: number;
}

const listen = (startState: AudioContextState = 'running') => {
	const heard: HeardNote[] = [];
	let contexts = 0;
	type Ramp = { value: number; at: number };
	class RecordingContext {
		currentTime = 10;
		destination = {};
		state = startState;
		constructor() {
			contexts += 1;
		}
		resume = () => Promise.resolve();
		createOscillator = () => {
			let frequency = 0;
			let ramps: Ramp[] = [];
			let rampStart = 0;
			const note = {
				type: 'sine',
				start: 0,
				stoppedAt: Number.POSITIVE_INFINITY,
				get frequency() {
					return frequency;
				},
				// The loudest point the note's gain reaches, and how long after
				// the gain was set it gets there.
				get peak() {
					return Math.max(0, ...ramps.map((ramp) => ramp.value));
				},
				get attack() {
					const top = ramps.find((ramp) => ramp.value === note.peak);
					return top ? top.at - rampStart : 0;
				}
			};
			return {
				get type() {
					return note.type;
				},
				set type(value: string) {
					note.type = value;
				},
				frequency: {
					set value(hz: number) {
						frequency = hz;
					},
					setValueAtTime: (hz: number) => {
						frequency = hz;
					}
				},
				connect: (gain: { ramps: Ramp[]; startedAt: () => number }) => {
					ramps = gain.ramps;
					rampStart = gain.startedAt();
					return gain;
				},
				start: (at: number) => {
					note.start = at;
					heard.push(note);
				},
				stop: (at = 0) => {
					note.stoppedAt = Math.min(note.stoppedAt, at);
				},
				disconnect: vi.fn()
			};
		};
		createGain = () => {
			const ramps: Ramp[] = [];
			let setAt = 0;
			return {
				ramps,
				startedAt: () => setAt,
				gain: {
					value: 1,
					setValueAtTime: (_value: number, at: number) => {
						setAt = at;
					},
					exponentialRampToValueAtTime: (value: number, at: number) =>
						ramps.push({ value, at }),
					linearRampToValueAtTime: (value: number, at: number) =>
						ramps.push({ value, at })
				},
				connect: (next: unknown) => next
			};
		};
	}
	vi.stubGlobal('AudioContext', RecordingContext);
	return { heard, contexts: () => contexts };
};

afterEach(() => {
	resetOrisoTonesForTests();
	vi.unstubAllGlobals();
});

const ALL = Object.keys(ORISO_TONES) as OrisoTone[];

describe('ORISO tones', () => {
	it('"ready" is three notes going up, like a friendly "here we go"', () => {
		const { heard } = listen();

		expect(playOrisoTone('ready')).toBe(true);

		expect(heard.map((note) => Math.round(note.frequency))).toEqual([
			523, 659, 784
		]);
		expect(heard[1].start).toBeGreaterThan(heard[0].start);
		expect(heard[2].start).toBeGreaterThan(heard[1].start);
	});

	it('"urgent" sounds once, with no repeated phrase (Frank, 10 Dec 2026)', () => {
		const { heard } = listen();

		playOrisoTone('urgent');

		const pitches = heard.map((note) => Math.round(note.frequency));
		expect(new Set(pitches).size).toBe(pitches.length);
	});

	it.each(ALL)('"%s" sounds soft, never like an alarm', (tone) => {
		const { heard } = listen();

		playOrisoTone(tone);

		expect(heard.length).toBeGreaterThan(0);
		for (const note of heard) {
			// A sine has no harsh overtones; square and sawtooth buzz.
			expect(note.type).toBe('sine');
			// Shrill pitches startle; the old alarm beeped at 1046 Hz square.
			expect(note.frequency).toBeLessThanOrEqual(1100);
			// A note that starts at full level clicks; fade in instead.
			expect(note.attack).toBeGreaterThanOrEqual(0.01);
			// Quiet enough to sit under speech in a call.
			expect(note.peak).toBeLessThanOrEqual(0.3);
		}
		const lastStart = Math.max(...heard.map((note) => note.start));
		expect(lastStart - heard[0].start).toBeLessThanOrEqual(1.5);
	});

	it('gives every event its own melody, so they can be told apart', () => {
		const melodies = ALL.map((tone) => {
			const { heard } = listen();
			playOrisoTone(tone);
			resetOrisoTonesForTests();
			return heard.map((note) => Math.round(note.frequency)).join('-');
		});

		expect(new Set(melodies).size).toBe(ALL.length);
	});

	it('plays nothing at all while muted', () => {
		const { heard, contexts } = listen();

		expect(playOrisoTone('notice', { muted: true })).toBe(false);

		expect(heard).toEqual([]);
		expect(contexts()).toBe(0);
	});

	it('follows the chosen volume', () => {
		const { heard } = listen();
		playOrisoTone('tick', { volume: 1 });
		const full = heard[0].peak;
		resetOrisoTonesForTests();

		const quiet = listen();
		playOrisoTone('tick', { volume: 0.5 });

		expect(quiet.heard[0].peak).toBeCloseTo(full / 2, 5);
	});

	it('plays nothing at volume 0', () => {
		const { heard } = listen();

		expect(playOrisoTone('tick', { volume: 0 })).toBe(false);
		expect(heard).toEqual([]);
	});

	it('uses one audio context for the whole page', () => {
		const { contexts } = listen();

		playOrisoTone('notice');
		playOrisoTone('question');

		expect(contexts()).toBe(1);
	});

	it('uses the prefixed context of older Safari', () => {
		const { heard } = listen();
		const Recording = globalThis.AudioContext;
		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', Recording);

		expect(playOrisoTone('notice')).toBe(true);
		expect(heard.length).toBeGreaterThan(0);
	});

	it('stays silent, without an error, where the browser has no Web Audio', () => {
		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', undefined);

		expect(playOrisoTone('ready')).toBe(false);
	});

	it('tells a page whether this browser can play tones at all', () => {
		listen();
		expect(canPlayOrisoTones()).toBe(true);

		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', undefined);
		expect(canPlayOrisoTones()).toBe(false);
	});

	it('stops a tone that is still sounding, at once', () => {
		const { heard } = listen();
		playOrisoTone('urgent');

		stopOrisoTones();

		// The context's clock still reads 10: every note ends now.
		for (const note of heard)
			expect(note.stoppedAt).toBeLessThanOrEqual(10);
	});

	/* Review on #2956 (11 Dec 2026): tones sent to a context the browser has
	   not let play yet wait there, and all sound together on the first touch. */
	it('skips a tone while the browser still holds the sound back', () => {
		const { heard } = listen('suspended');
		vi.stubGlobal('navigator', {
			userActivation: { hasBeenActive: false }
		});

		expect(playOrisoTone('question')).toBe(false);
		expect(playOrisoTone('notice')).toBe(false);

		expect(heard).toHaveLength(0);
	});

	it('plays once the page has had a click, which lets the sound start', () => {
		const { heard } = listen('suspended');
		vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });

		expect(playOrisoTone('tick')).toBe(true);

		expect(heard).toHaveLength(ORISO_TONES.tick.length);
	});

	it('skips a tone while the system has paused the sound (iOS: interrupted)', () => {
		const { heard } = listen('interrupted' as AudioContextState);
		vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });

		expect(playOrisoTone('urgent')).toBe(false);

		expect(heard).toHaveLength(0);
	});

	it('plays as before where the browser cannot say whether it was a click', () => {
		const { heard } = listen('suspended');
		vi.stubGlobal('navigator', {});

		expect(playOrisoTone('tick')).toBe(true);

		expect(heard).toHaveLength(ORISO_TONES.tick.length);
	});

	it('still silences a tone where a second stop() throws (older WebKit)', () => {
		const disconnected: number[] = [];
		const param = {
			setValueAtTime: () => undefined,
			exponentialRampToValueAtTime: () => undefined
		};
		class OldWebKitContext {
			currentTime = 10;
			destination = {};
			resume = () => Promise.resolve();
			createOscillator = () => {
				let stops = 0;
				const id = disconnected.length + Math.random();
				return {
					type: 'sine',
					frequency: param,
					connect: (gain: unknown) => gain,
					start: () => undefined,
					stop: () => {
						stops += 1;
						if (stops > 1) throw new Error('InvalidStateError');
					},
					disconnect: () => disconnected.push(id)
				};
			};
			createGain = () => ({
				gain: param,
				connect: (next: unknown) => next
			});
		}
		vi.stubGlobal('AudioContext', OldWebKitContext);
		playOrisoTone('urgent');

		stopOrisoTones();

		expect(disconnected).toHaveLength(ORISO_TONES.urgent.length);
	});
});
