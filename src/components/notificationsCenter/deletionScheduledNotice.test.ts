import { createInstance } from 'i18next';
import { describe, expect, it } from 'vite-plus/test';
import { getEventDescriptor } from './eventDescriptors/registry';
import { renderEventStrings } from './eventDescriptors/renderEventStrings';
import {
	parseEventActionParams,
	resolveNotificationActionPath,
	toInterpolationValues
} from './notificationActionTarget';
import de from '../../resources/i18n/de/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';
import deInformal from '../../resources/i18n/de@informal/common.json';

/** #3064: the counsellor learns that a chat goes, and until when they can read it. */
const EVENT_TYPE = 'session.deletion_scheduled';
const UNTIL = new Date(2026, 11, 27, 10, 0);
const PAYLOAD = JSON.stringify({
	conversationType: 'AGENCY_COUNSELLING',
	sessionId: 77,
	roomRef: '!room:matrix.test',
	readableUntil: UNTIL.toISOString()
});

const CATALOGUES = { de, en, fr, ru, ti, tr, 'de@informal': deInformal };

const rendered = (language: string) => {
	const i18n = createInstance();
	void i18n.init({
		lng: language,
		fallbackLng: 'de',
		initImmediate: false,
		interpolation: { escapeValue: false },
		resources: Object.fromEntries(
			Object.entries(CATALOGUES).map(([lng, translation]) => [
				lng,
				{ translation }
			])
		)
	});
	return renderEventStrings(
		getEventDescriptor(EVENT_TYPE),
		i18n.getFixedT(language),
		{
			fallbackTitle: 'SERVER TITLE',
			fallbackText: 'SERVER TEXT',
			interpolation: toInterpolationValues(
				parseEventActionParams(PAYLOAD),
				language
			)
		}
	);
};

describe('a deleted chat that can still be read (#3064)', () => {
	it('names date and time in the reader’s language, never the server text', () => {
		expect(rendered('de').text).toContain('bis 27.12.2026, 10:00 Uhr');
		expect(rendered('de@informal').text).toMatch(
			/^.*Du kannst .* bis 27\.12\.2026, 10:00 Uhr\.$/
		);
		for (const language of Object.keys(CATALOGUES)) {
			const { title, text } = rendered(language);
			expect(title).not.toBe('SERVER TITLE');
			expect(text).not.toBe('SERVER TEXT');
			expect(text).toMatch(/27/);
			expect(text).not.toContain('{{');
		}
	});

	it('opens the chat itself', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: EVENT_TYPE,
					params: parseEventActionParams(PAYLOAD),
					actionPath:
						'/sessions/consultant/sessionView/!room:matrix.test/77'
				},
				'/sessions/consultant/sessionView'
			)
		).toContain('/sessions/consultant/sessionView');
	});

	it('drops a date that is none', () => {
		expect(
			parseEventActionParams('{"readableUntil":"soon"}').readableUntil
		).toBeUndefined();
	});
});
