import { describe, expect, it } from 'vite-plus/test';
import { insertRangeAfter } from './calendarInsert';

const at = (hour: number, minute = 0) =>
	new Date(2026, 10, 16, hour, minute).toISOString();
const entry = (id: string, from: number, to: number, ownerId = 'me') => ({
	id,
	start: at(Math.floor(from), (from % 1) * 60),
	end: at(Math.floor(to), (to % 1) * 60),
	ownerId
});
const minutes = (range: { start: Date; end: Date } | null) =>
	range && (range.end.getTime() - range.start.getTime()) / 60_000;

describe('insertRangeAfter (#2744)', () => {
	it('offers an hour right after the entry above', () => {
		const ten = entry('a', 10, 11);
		const range = insertRangeAfter(ten, [ten, entry('b', 14, 14.75)]);
		expect(range?.start.getHours()).toBe(11);
		expect(minutes(range)).toBe(60);
	});

	it('fills a shorter gap, e.g. 30 minutes', () => {
		const ten = entry('a', 10, 11);
		expect(
			minutes(insertRangeAfter(ten, [ten, entry('b', 11.5, 12)]))
		).toBe(30);
	});

	it('offers nothing when the next entry follows within 15 minutes', () => {
		const ten = entry('a', 10, 11);
		expect(insertRangeAfter(ten, [ten, entry('b', 11.1, 12)])).toBeNull();
		expect(insertRangeAfter(ten, [ten, entry('b', 10.5, 12)])).toBeNull();
	});

	it('ignores colleagues and all-day entries, and stops at midnight', () => {
		const late = entry('a', 22, 23.5);
		const range = insertRangeAfter(late, [
			late,
			entry('k', 23.6, 23.9, 'kaya'),
			{ ...entry('d', 0, 23.9), allDay: true }
		]);
		expect(minutes(range)).toBe(30);
		expect(insertRangeAfter({ ...late, allDay: true }, [])).toBeNull();
	});
});
