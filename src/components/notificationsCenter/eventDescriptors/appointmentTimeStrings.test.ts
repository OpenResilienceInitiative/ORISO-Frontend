import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { createInstance } from 'i18next';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import { describeActivityEvent } from '../activityEvent';
import { parseEventActionParams } from '../notificationActionTarget';

/**
 * ORISO-UserService#1874: the feed no longer stores the appointment's time.
 * The card names it once it is loaded through the appointment endpoint, and
 * reads understandably without it.
 */
const i18n = createInstance();
beforeAll(async () => {
	await i18n.init({
		lng: 'de',
		fallbackLng: { 'de@informal': ['de'], 'default': ['de'] },
		resources: {
			'de': { translation: de },
			'de@informal': { translation: deInformal },
			'en': { translation: en },
			'fr': { translation: fr },
			'ru': { translation: ru },
			'ti': { translation: ti },
			'tr': { translation: tr }
		}
	});
});

const row = {
	eventType: 'appointment.cancelled.absence',
	category: 'system',
	actionPath: '/sessions/user/view/session/100',
	sourceSessionId: 100,
	params: parseEventActionParams({
		sessionId: 100,
		appointmentId: '6f1c2b1e-1111-4222-8333-944455556666',
		reason: 'COUNSELLOR_ABSENT'
	})
} as Parameters<typeof describeActivityEvent>[0];

const START = '2026-12-10T09:00:00Z';

describe('absence-cancelled appointment card (ORISO-UserService#1874)', () => {
	it('keeps the appointment id from the feed params', () => {
		expect(row.params?.appointmentId).toBe(
			'6f1c2b1e-1111-4222-8333-944455556666'
		);
	});

	it.each(['de', 'de@informal', 'en', 'fr', 'ru', 'ti', 'tr'])(
		'%s names the loaded time and reads without it',
		(language) => {
			const t = i18n.getFixedT(language);
			const without = describeActivityEvent(row, t, language);
			const withTime = describeActivityEvent(row, t, language, START);

			expect(without.text).toBeTruthy();
			expect(without.text).not.toContain('{{');
			expect(withTime.text).not.toContain('{{');
			expect(withTime.text).not.toBe(without.text);
			expect(withTime.title).toBe(without.title);
			const expectedDay = new Date(START).toLocaleDateString(
				language.split('@')[0],
				{ day: 'numeric', month: 'long', year: 'numeric' }
			);
			expect(withTime.text).toContain(expectedDay);
			const expectedClock = new Date(START).toLocaleTimeString(
				language.split('@')[0],
				{ hour: '2-digit', minute: '2-digit' }
			);
			expect(withTime.text).toContain(expectedClock);
		}
	);

	it('falls back to the wording without a time for an unreadable start', () => {
		const t = i18n.getFixedT('de');
		expect(describeActivityEvent(row, t, 'de', 'not a date').text).toBe(
			describeActivityEvent(row, t, 'de').text
		);
	});
});
