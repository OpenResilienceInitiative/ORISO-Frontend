/**
 * One rule for a day plus a Beginn and an Ende clock time (Frank,
 * 2026-12-04: "Wenn ich über die Zeit drüber gehe, muss ich doch auf den
 * nächsten Tag gehen."): an Ende that is not after the Beginn on the clock
 * is on the next day. 23:00–00:30 ends at 00:30 the next morning;
 * 23:30–23:30 is a whole day and too long for an appointment.
 *
 * The next day is a calendar day, not 24 hours, so the Ende keeps its clock
 * time on a 23- or 25-hour night (change to or from summer time). The
 * length check counts elapsed time, as UserService does with its UTC
 * instants. A Beginn inside the spring gap moves forward an hour, as `Date`
 * does (RFC 5545, 3.3.5); a range that comes out empty that way is
 * refused as `order`.
 */
import type { Dayjs } from 'dayjs';

/** The longest appointment the pickers accept, in minutes. */
export const MAX_APPOINTMENT_MINUTES = 12 * 60;

export interface ClockRange {
	start: Date;
	end: Date;
	/** The Ende is on the day after the Beginn's day. */
	nextDay: boolean;
}

const clockMinutes = (time: Dayjs) => time.hour() * 60 + time.minute();

const atClock = (day: Dayjs, time: Dayjs) =>
	day.hour(time.hour()).minute(time.minute()).second(0).millisecond(0);

/**
 * The range of `day` from `start` to `end` (clock times; their own dates
 * are ignored). An Ende not after the Beginn is on the next day.
 */
export const clockRange = (
	day: Dayjs,
	start: Dayjs,
	end: Dayjs
): ClockRange => {
	const nextDay = clockMinutes(end) <= clockMinutes(start);
	const startDay = day.startOf('day');
	return {
		start: atClock(startDay, start).toDate(),
		end: atClock(nextDay ? startDay.add(1, 'day') : startDay, end).toDate(),
		nextDay
	};
};

export type ClockRangeProblem = 'order' | 'tooLong';

/**
 * Why a range cannot be an appointment: `order` when it is empty or
 * reversed, `tooLong` past {@link MAX_APPOINTMENT_MINUTES} elapsed.
 */
export const clockRangeProblem = (
	start: Date,
	end: Date,
	maxMinutes = MAX_APPOINTMENT_MINUTES
): ClockRangeProblem | undefined => {
	const elapsed = end.getTime() - start.getTime();
	if (elapsed <= 0) return 'order';
	if (elapsed > maxMinutes * 60_000) return 'tooLong';
	return undefined;
};

/**
 * The range ends on the day after its start: its last moment is there.
 * 23:00–00:00 ends with its own day (midnight is no next-day appointment);
 * a range over two or more nights is not "the next day" either.
 */
export const endsNextDay = (start: Date, end: Date) => {
	if (end.getTime() <= start.getTime()) return false;
	const last = new Date(end.getTime() - 1);
	const nextDay = new Date(
		start.getFullYear(),
		start.getMonth(),
		start.getDate() + 1
	);
	return (
		last.getFullYear() === nextDay.getFullYear() &&
		last.getMonth() === nextDay.getMonth() &&
		last.getDate() === nextDay.getDate()
	);
};
