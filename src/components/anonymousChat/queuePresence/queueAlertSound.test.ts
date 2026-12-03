// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	isQueueSoundMuted,
	playQueueAlert,
	resetQueueAudioForTests,
	setQueueSoundMuted,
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

	it('stays quiet while the guest switched sound off', () => {
		const { FakeContext, created } = fakeAudioContext();
		vi.stubGlobal('AudioContext', FakeContext);
		setQueueSoundMuted(true);

		playQueueAlert();
		expect(created.oscillators).toBe(0);

		playQueueAlert({ evenWhenMuted: true });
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

describe('the voice of the spoken warning', () => {
	const stubSpeech = (voices: { lang: string }[]) => {
		vi.useFakeTimers();
		const speak = vi.fn();
		vi.stubGlobal('speechSynthesis', {
			cancel: vi.fn(),
			speak,
			getVoices: () => voices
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
		return speak;
	};

	it('speaks with a voice of the guest’s language', () => {
		const speak = stubSpeech([{ lang: 'en-GB' }, { lang: 'de-DE' }]);
		speakQueueAlert('Hallo', 'de-DE');
		vi.advanceTimersByTime(1000);
		expect(speak.mock.calls[0][0].voice).toEqual({ lang: 'de-DE' });
	});

	it('speaks English with an English voice when the language has none (product owner, 3 Dec 2026)', () => {
		const speak = stubSpeech([{ lang: 'de-DE' }, { lang: 'en-GB' }]);
		speakQueueAlert('ሰላም', 'ti-ER', 'Hello');
		vi.advanceTimersByTime(1000);
		expect(speak).toHaveBeenCalledTimes(1);
		expect(speak.mock.calls[0][0].text).toBe('Hello');
		expect(speak.mock.calls[0][0].lang).toBe('en-GB');
		expect(speak.mock.calls[0][0].voice).toEqual({ lang: 'en-GB' });
	});

	it('stays silent rather than read the text with a foreign voice', () => {
		const speak = stubSpeech([{ lang: 'de-DE' }]);
		speakQueueAlert('ሰላም', 'ti-ER', 'Hello');
		vi.advanceTimersByTime(1000);
		expect(speak).not.toHaveBeenCalled();
	});

	it('says nothing and plays nothing while the guest switched sound off', () => {
		const speak = stubSpeech([{ lang: 'de-DE' }]);
		setQueueSoundMuted(true);
		expect(isQueueSoundMuted()).toBe(true);
		speakQueueAlert('Hallo', 'de-DE');
		vi.advanceTimersByTime(1000);
		expect(speak).not.toHaveBeenCalled();

		// The accept must be heard all the same.
		speakQueueAlert('Hallo', 'de-DE', undefined, { evenWhenMuted: true });
		vi.advanceTimersByTime(1000);
		expect(speak).toHaveBeenCalledTimes(1);

		setQueueSoundMuted(false);
		speakQueueAlert('Hallo', 'de-DE');
		vi.advanceTimersByTime(1000);
		expect(speak).toHaveBeenCalledTimes(2);
	});

	it('lets the browser choose while its voices are still loading', () => {
		const speak = stubSpeech([]);
		speakQueueAlert('Hallo', 'de-DE');
		vi.advanceTimersByTime(1000);
		expect(speak).toHaveBeenCalledTimes(1);
	});
});
