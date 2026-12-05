import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import dayjs from 'dayjs';
import {
	clockRange,
	clockRangeProblem,
	endsNextDay,
	MAX_APPOINTMENT_MINUTES
} from './clockRange';

const time = (clock: string) => dayjs(`2000-01-01T${clock}`);
const minutes = (range: { start: Date; end: Date }) =>
	(range.end.getTime() - range.start.getTime()) / 60_000;

describe('clockRange (Europe/Berlin)', () => {
	const runnerZone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = 'Europe/Berlin';
	});
	afterAll(() => {
		if (runnerZone === undefined) delete process.env.TZ;
		else process.env.TZ = runnerZone;
	});

	it('keeps a range on its day when the Ende is later', () => {
		const range = clockRange(
			dayjs('2026-12-04'),
			time('10:00'),
			time('11:30')
		);
		expect(range.nextDay).toBe(false);
		expect(range.start).toEqual(new Date(2026, 11, 4, 10, 0));
		expect(range.end).toEqual(new Date(2026, 11, 4, 11, 30));
		expect(clockRangeProblem(range.start, range.end)).toBeUndefined();
	});

	it('puts 23:00–00:30 on the next day: one and a half hours', () => {
		const range = clockRange(
			dayjs('2026-12-04'),
			time('23:00'),
			time('00:30')
		);
		expect(range.nextDay).toBe(true);
		expect(range.start).toEqual(new Date(2026, 11, 4, 23, 0));
		expect(range.end).toEqual(new Date(2026, 11, 5, 0, 30));
		expect(minutes(range)).toBe(90);
		expect(clockRangeProblem(range.start, range.end)).toBeUndefined();
	});

	it('reads 23:00–00:00 as up to midnight', () => {
		const range = clockRange(
			dayjs('2026-12-04'),
			time('23:00'),
			time('00:00')
		);
		expect(range.end).toEqual(new Date(2026, 11, 5, 0, 0));
		expect(minutes(range)).toBe(60);
	});

	it('reads 23:30–23:30 as a whole day, too long for an appointment', () => {
		const range = clockRange(
			dayjs('2026-12-04'),
			time('23:30'),
			time('23:30')
		);
		expect(range.nextDay).toBe(true);
		expect(minutes(range)).toBe(24 * 60);
		expect(clockRangeProblem(range.start, range.end)).toBe('tooLong');
	});

	it('accepts exactly the maximum and refuses one minute more', () => {
		const ok = clockRange(
			dayjs('2026-12-04'),
			time('20:00'),
			time('08:00')
		);
		expect(minutes(ok)).toBe(MAX_APPOINTMENT_MINUTES);
		expect(clockRangeProblem(ok.start, ok.end)).toBeUndefined();
		const over = clockRange(
			dayjs('2026-12-04'),
			time('20:00'),
			time('08:01')
		);
		expect(clockRangeProblem(over.start, over.end)).toBe('tooLong');
	});

	it('ignores the dates the time fields carry', () => {
		const range = clockRange(
			dayjs('2026-12-04T15:00'),
			dayjs('2026-11-30T23:00'),
			dayjs('2026-12-09T00:30')
		);
		expect(range.start).toEqual(new Date(2026, 11, 4, 23, 0));
		expect(range.end).toEqual(new Date(2026, 11, 5, 0, 30));
	});

	it('keeps the clock time over the spring night (23 hours)', () => {
		// 28 March 2027: 02:00 becomes 03:00.
		const range = clockRange(
			dayjs('2027-03-27'),
			time('23:00'),
			time('03:00')
		);
		expect(range.end).toEqual(new Date(2027, 2, 28, 3, 0));
		expect(minutes(range)).toBe(3 * 60);
	});

	it('keeps the clock time over the autumn night (25 hours)', () => {
		// 25 October 2026: 03:00 becomes 02:00 again.
		const range = clockRange(
			dayjs('2026-10-24'),
			time('23:00'),
			time('03:00')
		);
		expect(range.end).toEqual(new Date(2026, 9, 25, 3, 0));
		expect(minutes(range)).toBe(5 * 60);
	});

	it('counts elapsed time for the maximum on the autumn night', () => {
		// 20:00–08:00 is 12 clock hours but 13 elapsed hours that night.
		const range = clockRange(
			dayjs('2026-10-24'),
			time('20:00'),
			time('08:00')
		);
		expect(minutes(range)).toBe(13 * 60);
		expect(clockRangeProblem(range.start, range.end)).toBe('tooLong');
	});

	it('refuses a range the spring gap empties instead of moving it a day', () => {
		// 02:30 does not exist on 28 March 2027 and becomes 03:30.
		const range = clockRange(
			dayjs('2027-03-28'),
			time('02:30'),
			time('03:00')
		);
		expect(range.nextDay).toBe(false);
		expect(clockRangeProblem(range.start, range.end)).toBe('order');
	});
});

describe('endsNextDay', () => {
	it('is true for 23:00–00:30', () => {
		expect(
			endsNextDay(new Date(2026, 11, 4, 23), new Date(2026, 11, 5, 0, 30))
		).toBe(true);
	});
	it('is false for an end at midnight and on the same day', () => {
		expect(
			endsNextDay(new Date(2026, 11, 4, 23), new Date(2026, 11, 5, 0, 0))
		).toBe(false);
		expect(
			endsNextDay(new Date(2026, 11, 4, 10), new Date(2026, 11, 4, 11))
		).toBe(false);
	});
	it('is false for two nights and for a reversed range', () => {
		expect(
			endsNextDay(new Date(2026, 11, 4, 23), new Date(2026, 11, 6, 1))
		).toBe(false);
		expect(
			endsNextDay(new Date(2026, 11, 5, 1), new Date(2026, 11, 4, 23))
		).toBe(false);
	});
});
