import dayjs from 'dayjs';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { durationMinutes } from './InvitationDialog';

/* Review on #2612: the Dauer is elapsed time, also across a clock change. */
describe('durationMinutes (Europe/Berlin)', () => {
	const runnerZone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = 'Europe/Berlin';
	});
	afterAll(() => {
		if (runnerZone === undefined) delete process.env.TZ;
		else process.env.TZ = runnerZone;
	});

	it('counts minutes on an ordinary day and past midnight', () => {
		const start = dayjs('2026-12-03T10:00');
		expect(durationMinutes(start, start.add(90, 'minute'))).toBe(90);
		const late = dayjs('2026-12-03T23:30');
		expect(durationMinutes(late, late.add(60, 'minute'))).toBe(60);
	});

	it('keeps one hour across the spring change (01:30–03:30)', () => {
		const start = dayjs('2027-03-28T01:30');
		const end = start.add(60, 'minute');
		expect(end.format('HH:mm')).toBe('03:30');
		expect(durationMinutes(start, end)).toBe(60);
	});

	it('keeps one hour across the autumn change', () => {
		const start = dayjs('2026-10-25T01:30');
		expect(durationMinutes(start, start.add(60, 'minute'))).toBe(60);
	});

	it('keeps one hour inside the repeated autumn hour (first to second 02:30)', () => {
		const start = dayjs('2027-10-31T02:30');
		const end = start.add(60, 'minute');
		expect(end.format('HH:mm')).toBe('02:30');
		expect(durationMinutes(start, end)).toBe(60);
	});

	it('reads an end on an earlier clock time as the next day', () => {
		expect(
			durationMinutes(
				dayjs('2026-12-03T23:00'),
				dayjs('2026-12-03T01:00')
			)
		).toBe(120);
	});
	it('keeps a stored range longer than one day (review on #2612)', () => {
		expect(
			durationMinutes(
				dayjs('2026-12-03T23:00'),
				dayjs('2026-12-05T01:00')
			)
		).toBe(26 * 60);
		expect(
			durationMinutes(
				dayjs('2026-12-03T10:00'),
				dayjs('2026-12-05T10:00')
			)
		).toBe(48 * 60);
	});
});
