// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	playQueueAlert,
	resetQueueAudioForTests,
	speakQueueAlert,
	speechLanguageOf,
	stopQueueAlert
} from './queueAlertSound';

const fakeAudioContext = () => {
	const node = () => ({
		connect: (next: unknown) => next,
		start: vi.fn(),
		stop: vi.fn(),
		type: '',
		frequency: { value: 0 },
		gain: {
			setValueAtTime: vi.fn(),
			exponentialRampToValueAtTime: vi.fn()
		}
	});
	const created = { count: 0, oscillators: 0 };
	class FakeContext {
		currentTime = 0;
		destination = {};
		constructor() {
			created.count += 1;
		}
		resume = () => Promise.resolve();
		createOscillator = () => {
			created.oscillators += 1;
			return node();
		};
		createGain = () => node();
	}
	return { FakeContext, created };
};

afterEach(() => {
	resetQueueAudioForTests();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('the queue chime', () => {
	it('plays even when the guest never touched the waiting page', () => {
		const { FakeContext, created } = fakeAudioContext();
		vi.stubGlobal('AudioContext', FakeContext);

		playQueueAlert();

		expect(created.count).toBe(1);
		expect(created.oscillators).toBe(2);
	});

	it('uses the prefixed context of older Safari', () => {
		const { FakeContext, created } = fakeAudioContext();
		vi.stubGlobal('AudioContext', undefined);
		vi.stubGlobal('webkitAudioContext', FakeContext);

		playQueueAlert();

		expect(created.oscillators).toBe(2);
	});
});

describe('stopping the spoken warning', () => {
	it('also cancels a sentence that has not started yet', () => {
		vi.useFakeTimers();
		const speak = vi.fn();
		vi.stubGlobal('speechSynthesis', {
			cancel: vi.fn(),
			speak,
			getVoices: () => []
		});
		vi.stubGlobal(
			'SpeechSynthesisUtterance',
			class {
				lang = '';
				rate = 1;
				voice: unknown = null;
				constructor(public text: string) {}
			}
		);

		speakQueueAlert('Hallo', 'de-DE');
		stopQueueAlert();
		vi.advanceTimersByTime(1000);

		expect(speak).not.toHaveBeenCalled();
	});
});

describe('the spoken queue warning', () => {
	it('speaks the guest’s language, German first', () => {
		expect(speechLanguageOf('de')).toBe('de-DE');
		expect(speechLanguageOf('de@informal')).toBe('de-DE');
		expect(speechLanguageOf('en')).toBe('en-GB');
		expect(speechLanguageOf(undefined)).toBe('de-DE');
		expect(speechLanguageOf('xx')).toBe('xx');
	});

	it('stays silent, without failing, where the browser has no sound', () => {
		expect(() => playQueueAlert()).not.toThrow();
		expect(() => speakQueueAlert('Hallo', 'de-DE')).not.toThrow();
	});
});
