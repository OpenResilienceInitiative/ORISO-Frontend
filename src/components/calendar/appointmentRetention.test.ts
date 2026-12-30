import { describe, expect, it } from 'vite-plus/test';
import {
	APPOINTMENT_RETENTION_DAYS,
	isDayBeforeRetention,
	retentionCutoffDay,
	retentionDayOf
} from './appointmentRetention';

describe('appointment retention period (ADR-042 §5)', () => {
	it('keeps 90 days', () => {
		expect(APPOINTMENT_RETENTION_DAYS).toBe(90);
	});

	it('counts days in Europe/Berlin, not in UTC', () => {
		// 23:30 UTC on 6 Dec is already 7 Dec in Berlin (CET, UTC+1).
		expect(retentionDayOf(new Date('2026-12-06T23:30:00Z'))).toBe(
			'2026-12-07'
		);
		// Summer time: 22:30 UTC on 30 Jun is 1 Jul in Berlin (CEST).
		expect(retentionDayOf(new Date('2026-06-30T22:30:00Z'))).toBe(
			'2026-07-01'
		);
	});

	it('starts the kept period 90 Berlin days before today', () => {
		expect(retentionCutoffDay(new Date('2026-12-07T10:00:00Z'))).toBe(
			'2026-09-08'
		);
		// Just after midnight in Berlin it is already the next day.
		expect(retentionCutoffDay(new Date('2026-12-06T23:30:00Z'))).toBe(
			'2026-09-08'
		);
		// Across a year boundary.
		expect(retentionCutoffDay(new Date('2027-02-15T12:00:00Z'))).toBe(
			'2026-11-17'
		);
	});

	it('marks calendar days before the cutoff, not the cutoff day itself', () => {
		const now = new Date('2026-12-07T10:00:00Z');
		expect(isDayBeforeRetention(new Date(2026, 8, 7), now)).toBe(true);
		expect(isDayBeforeRetention(new Date(2026, 8, 8), now)).toBe(false);
		expect(isDayBeforeRetention(new Date(2026, 11, 7), now)).toBe(false);
		expect(isDayBeforeRetention(new Date(2025, 0, 1), now)).toBe(true);
	});
});
