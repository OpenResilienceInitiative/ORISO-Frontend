import type { CalendarEntry } from './calendarModel';

const MINUTE = 60_000;
/** A new entry between two rows lasts an hour, unless the gap is shorter. */
export const INSERT_DEFAULT_MINUTES = 60;
/** Gaps shorter than this offer no "+": nothing sensible fits. */
export const INSERT_MIN_MINUTES = 15;

/**
 * #2744: the range a "+" after `entry` offers. It starts when `entry` ends,
 * lasts an hour and stops at the owner's next entry or at midnight, so it
 * fills a 30-minute gap. Null when less than a quarter of an hour is free.
 */
export const insertRangeAfter = (
	entry: Pick<CalendarEntry, 'id' | 'end' | 'ownerId' | 'allDay'>,
	entries: Pick<
		CalendarEntry,
		'id' | 'start' | 'end' | 'ownerId' | 'allDay'
	>[]
): { start: Date; end: Date } | null => {
	if (entry.allDay) return null;
	const start = new Date(entry.end);
	const midnight = new Date(start);
	midnight.setHours(24, 0, 0, 0);
	let end = Math.min(
		start.getTime() + INSERT_DEFAULT_MINUTES * MINUTE,
		midnight.getTime()
	);
	for (const other of entries) {
		if (other.id === entry.id || other.allDay) continue;
		if (other.ownerId !== entry.ownerId) continue;
		const otherStart = new Date(other.start).getTime();
		const otherEnd = new Date(other.end).getTime();
		// Overlapping the start: no gap at all.
		if (otherStart <= start.getTime() && otherEnd > start.getTime())
			return null;
		if (otherStart > start.getTime() && otherStart < end) end = otherStart;
	}
	return end - start.getTime() >= INSERT_MIN_MINUTES * MINUTE
		? { start, end: new Date(end) }
		: null;
};
