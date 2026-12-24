import { describe, expect, it } from 'vite-plus/test';
import { createInstance } from 'i18next';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import {
	parseEventActionParams,
	toInterpolationValues
} from '../notificationActionTarget';
import { getEventDescriptor } from './registry';
import { renderEventStrings } from './renderEventStrings';

const catalogues = { de, 'de@informal': deInformal, en, fr, ru, ti, tr };

const render = async (lng: string, teamChat: boolean) => {
	const i18n = createInstance();
	// No fallback language: a missing text must fail here.
	await i18n.init({
		lng,
		fallbackLng: false,
		resources: Object.fromEntries(
			Object.entries(catalogues).map(([language, translation]) => [
				language,
				{ translation }
			])
		)
	});
	// Payload as ORISO-UserService createTakenOverNotification sends it.
	const params = parseEventActionParams(
		JSON.stringify({ seriesId: 42, roomRef: '!room:hs', teamChat })
	);
	return renderEventStrings(
		getEventDescriptor('group_chat.taken_over'),
		(key, options) => String(i18n.t(key, { ...options })),
		{ interpolation: toInterpolationValues(params) }
	);
};

describe('the notice to the new lead of a circle or internal group chat (#2974)', () => {
	it.each(Object.keys(catalogues))(
		'tells both apart in %s',
		async (language) => {
			const circle = await render(language, false);
			const teamChat = await render(language, true);

			for (const text of [circle.title, circle.text, teamChat.text]) {
				expect(text).not.toBe('');
				expect(text).not.toMatch(/notifications\.|\{\{/);
			}
			expect(teamChat.title).toBe(circle.title);
			expect(teamChat.text).not.toBe(circle.text);
		}
	);

	it('names what was taken over and why', async () => {
		expect((await render('de', false)).text).toBe(
			'Sie leiten jetzt einen Gesprächskreis. Das Konto der bisherigen Leitung wurde gelöscht.'
		);
		expect((await render('de@informal', true)).text).toBe(
			'Du leitest jetzt einen internen Gruppenchat. Das Konto der bisherigen Leitung wurde gelöscht.'
		);
	});
});
