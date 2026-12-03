import { describe, expect, it } from 'vite-plus/test';
import { languageName } from './languageName';

describe('languageName', () => {
	it('names a language in the reader’s language', () => {
		expect(languageName('en', 'de')).toBe('Englisch');
		expect(languageName('de', 'en')).toBe('German');
	});

	it('starts with a capital where the language writes names small', () => {
		expect(languageName('en', 'fr')).toBe('Anglais');
	});

	it('falls back to the code it cannot name', () => {
		expect(languageName('not a code', 'de')).toBe('not a code');
	});
});
