// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import {
	playQueueAlert,
	speakQueueAlert,
	speechLanguageOf
} from './queueAlertSound';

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
