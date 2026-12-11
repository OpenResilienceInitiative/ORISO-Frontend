// @vitest-environment oriso-jsdom
/**
 * ADR-042 §5 (UserService#1880): a local appointment reminder
 * (`oriso.appointmentReminder.*`) is removed once its appointment has ended.
 */
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	appointmentReminderApi,
	DEFAULT_APPOINTMENT_MINUTES,
	pruneEndedAppointmentReminders,
	reminderHasEnded,
	STORAGE_PREFIX
} from './appointmentReminder';

const NOW = new Date('2026-12-07T10:00:00Z');
const at = (minutesFromNow: number) =>
	new Date(NOW.getTime() + minutesFromNow * 60_000).toISOString();

const stored = () =>
	Object.keys(window.localStorage)
		.filter((key) => key.startsWith(STORAGE_PREFIX))
		.sort();

describe('appointment reminders end with their appointment', () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it('keeps the end it was saved with', async () => {
		const reminder = {
			appointmentKey: 'a',
			start: at(60),
			end: at(120),
			leadMinutes: 15,
			channels: ['push' as const]
		};
		await appointmentReminderApi.save(reminder);
		expect(await appointmentReminderApi.get('a', NOW)).toEqual(reminder);
	});

	it('is over at its end, not at its start', () => {
		expect(reminderHasEnded({ start: at(-30), end: at(15) }, NOW)).toBe(
			false
		);
		expect(reminderHasEnded({ start: at(-60), end: at(0) }, NOW)).toBe(
			true
		);
	});

	it('gives an entry without an end the usual hour', () => {
		expect(DEFAULT_APPOINTMENT_MINUTES).toBe(60);
		expect(reminderHasEnded({ start: at(-59) }, NOW)).toBe(false);
		expect(reminderHasEnded({ start: at(-60) }, NOW)).toBe(true);
	});

	it('counts an unreadable time as over', () => {
		expect(reminderHasEnded({ start: 'soon' }, NOW)).toBe(true);
	});

	it('removes ended and unreadable entries on load and keeps the rest', () => {
		window.localStorage.setItem(
			`${STORAGE_PREFIX}past`,
			`${at(-120)}|15|push|${at(-60)}`
		);
		// An older entry without an end, two hours ago.
		window.localStorage.setItem(
			`${STORAGE_PREFIX}legacy`,
			`${at(-120)}|15|push`
		);
		window.localStorage.setItem(`${STORAGE_PREFIX}broken`, 'nonsense');
		window.localStorage.setItem(
			`${STORAGE_PREFIX}running`,
			`${at(-15)}|15|push|${at(30)}`
		);
		window.localStorage.setItem(
			`${STORAGE_PREFIX}future`,
			`${at(60)}|15|email`
		);
		window.localStorage.setItem('oriso.other', 'kept');

		expect(pruneEndedAppointmentReminders(NOW)).toBe(3);
		expect(stored()).toEqual([
			`${STORAGE_PREFIX}future`,
			`${STORAGE_PREFIX}running`
		]);
		expect(window.localStorage.getItem('oriso.other')).toBe('kept');
	});

	it('removes an entry read after its appointment ended', async () => {
		await appointmentReminderApi.save({
			appointmentKey: 'b',
			start: at(-90),
			end: at(-30),
			leadMinutes: 15,
			channels: ['push']
		});
		expect(await appointmentReminderApi.get('b', NOW)).toBeNull();
		expect(stored()).toEqual([]);
	});
});
