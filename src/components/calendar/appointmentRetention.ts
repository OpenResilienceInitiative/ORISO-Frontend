/**
 * ADR-042 §5 (UserService#1880): appointments older than the retention
 * period are deleted on the server. Days before it show a notice instead of
 * an empty calendar, and "Im Kalender öffnen" on such an appointment leads
 * to the same notice.
 *
 * The period is counted in whole days of the platform's time zone, like the
 * server's deletion job.
 */

import { dateKeyOf } from './calendarHolidays';

/**
 * How long appointments are kept, in days (ADR-042 decision 2). The server
 * reads its period from configuration (`APPOINTMENT_RETENTION_TOOK_PLACE`);
 * an environment that changes it must change this constant too.
 */
export const APPOINTMENT_RETENTION_DAYS = 90;

/** The day boundary of the retention period. */
export const RETENTION_TIME_ZONE = 'Europe/Berlin';

const pad = (value: number) => String(value).padStart(2, '0');

/** `YYYY-MM-DD` of an instant in {@link RETENTION_TIME_ZONE}. */
export const retentionDayOf = (instant: Date): string => {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: RETENTION_TIME_ZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).formatToParts(instant);
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((p) => p.type === type)?.value ?? '';
	return `${part('year')}-${part('month')}-${part('day')}`;
};

/**
 * The first day that is still kept: today in {@link RETENTION_TIME_ZONE}
 * minus {@link APPOINTMENT_RETENTION_DAYS}, as `YYYY-MM-DD`.
 */
export const retentionCutoffDay = (now: Date): string => {
	const [year, month, day] = retentionDayOf(now).split('-').map(Number);
	const cutoff = new Date(
		Date.UTC(year, month - 1, day - APPOINTMENT_RETENTION_DAYS)
	);
	return [
		cutoff.getUTCFullYear(),
		pad(cutoff.getUTCMonth() + 1),
		pad(cutoff.getUTCDate())
	].join('-');
};

/** A calendar day (local date) older than the retention period. */
export const isDayBeforeRetention = (day: Date, now: Date): boolean =>
	dateKeyOf(day) < retentionCutoffDay(now);
