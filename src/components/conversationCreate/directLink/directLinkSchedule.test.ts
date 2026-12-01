import { describe, expect, it } from 'vite-plus/test';
import {
	formatScheduledAt,
	isPastLink,
	toLocalInputValue,
	toScheduledAt
} from './directLinkSchedule';

/* ORISO-Frontend#2142: the date and time a counsellor notes on a link.
   The input works in local time, the backend in UTC. */
describe('directLinkSchedule', () => {
	it('turns the local input value into an ISO time and back', () => {
		const iso = toScheduledAt('2026-11-20T14:30');
		expect(iso).toBe(new Date('2026-11-20T14:30').toISOString());
		expect(toLocalInputValue(iso)).toBe('2026-11-20T14:30');
	});

	it('treats an empty or broken input as no time', () => {
		expect(toScheduledAt('')).toBeUndefined();
		expect(toScheduledAt('morgen')).toBeUndefined();
		expect(toLocalInputValue(undefined)).toBe('');
		expect(toLocalInputValue('kaputt')).toBe('');
	});

	it('shows date and time in the given language', () => {
		const iso = new Date(2026, 10, 20, 14, 30).toISOString();
		const text = formatScheduledAt(iso, 'de');
		expect(text).toContain('20.11.2026');
		expect(text).toContain('14:30');
		expect(formatScheduledAt(undefined, 'de')).toBe('');
	});
});

describe('isPastLink (FE#2597 *2)', () => {
	const now = new Date('2026-11-30T10:00:00');
	it('a link noted for an earlier day is past', () => {
		expect(
			isPastLink(
				{ scheduledAt: new Date('2026-11-20T14:30').toISOString() },
				now
			)
		).toBe(true);
	});
	it('a time earlier today still counts as today', () => {
		expect(
			isPastLink(
				{ scheduledAt: new Date('2026-11-30T08:00').toISOString() },
				now
			)
		).toBe(false);
	});
	it('a link without a date is never past', () => {
		expect(isPastLink({}, now)).toBe(false);
	});
	it('an expired invitation or one past its validity is past', () => {
		expect(isPastLink({ expired: true }, now)).toBe(true);
		expect(
			isPastLink(
				{ expiresAt: new Date('2026-11-30T09:59').toISOString() },
				now
			)
		).toBe(true);
	});
	it('an appointment counts until its end', () => {
		const appointment = (end: string) => ({
			appointment: { end: new Date(end).toISOString() }
		});
		expect(isPastLink(appointment('2026-11-30T09:00'), now)).toBe(true);
		expect(isPastLink(appointment('2026-11-30T11:00'), now)).toBe(false);
	});
	it('the day edge: yesterday is past, all of today is not (review on #2610)', () => {
		const at = (local: string) => ({
			scheduledAt: new Date(local).toISOString()
		});
		expect(isPastLink(at('2026-11-29T23:59:59.999'), now)).toBe(true);
		expect(isPastLink(at('2026-11-30T00:00:00.000'), now)).toBe(false);
		expect(isPastLink(at('2026-11-30T23:59:59.999'), now)).toBe(false);
		expect(isPastLink(at('2026-12-01T00:00:00.000'), now)).toBe(false);
	});
	it('an appointment still running wins over an earlier noted date', () => {
		expect(
			isPastLink(
				{
					scheduledAt: new Date('2026-11-20T14:30').toISOString(),
					appointment: {
						end: new Date('2026-11-30T11:00').toISOString()
					}
				},
				now
			)
		).toBe(false);
	});
});
