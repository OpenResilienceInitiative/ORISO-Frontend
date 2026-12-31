import { describe, expect, it } from 'vite-plus/test';
import de from './de/common.json';
import deInformal from './de@informal/common.json';
import en from './en/common.json';
import fr from './fr/common.json';
import ru from './ru/common.json';
import ti from './ti/common.json';
import tr from './tr/common.json';

/**
 * FE#2926 (Frank, 14 Dec 2026): in the Sprechzeit editor a weekday takes
 * several time ranges ("+ Zeitraum", no longer "+ Zeitfenster"), and one
 * Sprechzeit has one slot length for all of its ranges. de@informal takes
 * the German text: none of these keys addresses the reader.
 */
const CATALOGUES = { de, en, fr, ru, tr, ti };
type Locale = keyof typeof CATALOGUES;

const hours = (locale: Locale) =>
	CATALOGUES[locale].calendar.consultationHours as Record<string, string>;

describe('Sprechzeit time-range copy (FE#2926)', () => {
	it('German says "Zeitraum" for a single range', () => {
		expect(hours('de').addWindowShort).toBe('Zeitraum');
		expect(hours('de').addWindow).toBe('Weiterer Zeitraum am {{day}}');
		expect(hours('de').removeWindowShort).toBe('Zeitraum entfernen');
		expect(hours('de').removeWindow).toBe(
			'Zeitraum {{start}}–{{end}} am {{day}} entfernen'
		);
	});

	it('English says "Time range"', () => {
		expect(hours('en').addWindowShort).toBe('Time range');
		expect(hours('en').addWindow).toBe('Another time range on {{day}}');
		expect(hours('en').removeWindowShort).toBe('Remove time range');
		expect(hours('en').removeWindow).toBe(
			'Remove time range {{start}}–{{end}} on {{day}}'
		);
	});

	it('no locale says "Zeitfenster" or "time window" in the Sprechzeit editor', () => {
		for (const locale of Object.keys(CATALOGUES) as Locale[])
			expect(JSON.stringify(hours(locale))).not.toMatch(
				/Zeitfenster|time window/i
			);
	});

	it.each(Object.keys(CATALOGUES) as Locale[])(
		'%s: says that one slot length applies to every range',
		(locale) => {
			expect(hours(locale).slotMinutesHint).toEqual(expect.any(String));
			expect(hours(locale).slotMinutesHint.length).toBeGreaterThan(0);
		}
	);

	it('de@informal has no own text for these keys', () => {
		const informal = (
			deInformal as { calendar?: { consultationHours?: object } }
		).calendar?.consultationHours as Record<string, string> | undefined;
		expect(informal?.addWindowShort).toBeUndefined();
		expect(informal?.slotMinutesHint).toBeUndefined();
	});
});
