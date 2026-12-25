import { describe, expect, it } from 'vite-plus/test';
import de from '../../resources/i18n/de/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';

/* C-W5 (Frank's Dev flow test, 1 Dec 2026): "Additional client information"
   labelled the conversation's topic "Department". Everywhere else the app
   calls it "Topic" (calendar, direct links, search); this panel says the same. */
describe('client information topic label', () => {
	it.each([
		['en', en],
		['de', de],
		['fr', fr],
		['ru', ru],
		['ti', ti],
		['tr', tr]
	])('%s names the topic like the rest of the app', (_, locale) => {
		expect(locale.userProfile.data.resort).toBe(locale.calendar.info.topic);
	});

	it('says "Topic" in English, never "Department"', () => {
		expect(en.userProfile.data.resort).toBe('Topic');
	});
});
