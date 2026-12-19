// @vitest-environment oriso-jsdom
/**
 * Privacy (Frank, 9 Dec 2026): the waiting page never speaks. Unlike
 * `queueAlertSound.test.ts`, this test keeps the real tone engine, so it
 * also fails if the engine itself ever hands text to speech synthesis.
 */
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import { resetOrisoTonesForTests } from '../../../utils/sound/orisoTones';
import { playQueueTone, resetQueueAudioForTests } from './queueAlertSound';

/** Web Audio that only counts the notes it was asked to start. */
const recordNotes = () => {
	const started: number[] = [];
	const param = {
		setValueAtTime: () => undefined,
		exponentialRampToValueAtTime: () => undefined
	};
	class RecordingContext {
		currentTime = 0;
		state = 'running';
		destination = {};
		resume = () => Promise.resolve();
		createGain = () => ({ gain: param, connect: (node: unknown) => node });
		createOscillator = () => {
			let hz = 0;
			return {
				type: 'sine',
				frequency: {
					set value(value: number) {
						hz = value;
					},
					setValueAtTime: (value: number) => {
						hz = value;
					}
				},
				connect: (node: unknown) => node,
				start: () => started.push(hz),
				stop: () => undefined,
				disconnect: () => undefined,
				onended: null
			};
		};
	}
	vi.stubGlobal('AudioContext', RecordingContext);
	return started;
};

const speak = vi.fn();

beforeEach(() => {
	resetOrisoTonesForTests();
	vi.stubGlobal('speechSynthesis', { speak, cancel: vi.fn() });
	vi.stubGlobal('SpeechSynthesisUtterance', vi.fn());
});
afterEach(() => {
	resetQueueAudioForTests();
	resetOrisoTonesForTests();
	vi.unstubAllGlobals();
	speak.mockReset();
});

describe('the waiting page tones, with the real tone engine', () => {
	it.each(['question', 'notice', 'urgent', 'ready'] as const)(
		'"%s" sounds as a tone and is never spoken',
		(tone) => {
			const started = recordNotes();

			playQueueTone(tone, { evenWhenMuted: tone === 'ready' });

			expect(started.length).toBeGreaterThan(0);
			expect(speak).not.toHaveBeenCalled();
			expect(SpeechSynthesisUtterance).not.toHaveBeenCalled();
		}
	);
});
