import { describe, expect, it } from 'vite-plus/test';
import { formatScheduleDate } from './scheduleDate';

describe('formatScheduleDate', () => {
	it('names the month in the reader’s language', () => {
		expect(formatScheduleDate('2026-12-01', 'de')).toBe('1. Dezember 2026');
		expect(formatScheduleDate('2026-12-01', 'en')).toBe('December 1, 2026');
		expect(formatScheduleDate('2026-12-01', 'fr')).toBe('1 décembre 2026');
	});

	it('keeps the calendar day whatever the time zone', () => {
		expect(formatScheduleDate('2026-03-31', 'de')).toBe('31. März 2026');
	});
});
