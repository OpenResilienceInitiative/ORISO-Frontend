// @vitest-environment oriso-jsdom
/**
 * ADR-042 §5 (UserService#1880): a local appointment reminder
 * (`oriso.appointmentReminder.*`) is removed once its appointment has ended.
 */
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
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
});

const fetchData = vi.hoisted(() => vi.fn());
vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData
}));
vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		calendarBase: 'https://api.test/service/users/calendar',
		sessionAppointments: (id: number) =>
			`https://api.test/service/users/sessions/${id}/appointments`,
		sessionAppointmentSlots: (id: number) =>
			`https://api.test/service/users/sessions/${id}/appointment-slots`
	}
}));
it('saves against a conversation and stable appointment ID, never against the device clock', async () => {
	await appointmentReminderApi.save({
		appointmentKey: '7/abc',
		start: '2030-01-01',
		leadMinutes: 15,
		channels: ['push']
	});
	expect(fetchData).toHaveBeenCalledWith(
		expect.objectContaining({
			url: 'https://api.test/service/users/sessions/7/appointments/abc/reminder',
			method: 'PUT',
			bodyData: '{"leadMinutes":15,"channels":["push"]}'
		})
	);
});

it('separates same-time appointments by case and stored appointment ID, refusing ambiguous legacy cards', async () => {
	const { resolveReminderKey } = await import('./appointmentReminder');
	const startTime = '2030-01-01T10:00:00Z';
	const endTime = '2030-01-01T11:00:00Z';
	const start = Date.parse(startTime),
		end = Date.parse(endTime);
	const first = {
		id: 'a',
		sessionId: 7,
		startTime,
		endTime,
		status: 'SCHEDULED'
	};
	const sameTime = [
		first,
		{ ...first, id: 'b' },
		{ ...first, id: 'c', sessionId: 8 }
	];
	fetchData.mockResolvedValue(sameTime);
	await expect(resolveReminderKey(7, start, end, 'b')).resolves.toBe('7/b');
	await expect(resolveReminderKey(7, start, end, 'a')).resolves.toBe('7/a');
	await expect(resolveReminderKey(8, start, end)).resolves.toBe('8/c');
	await expect(resolveReminderKey(7, start, end)).rejects.toThrow();
	await expect(resolveReminderKey(7, start, end, 'c')).rejects.toThrow();
});

it('cannot prove a legacy slot unique when the service caps the session list', async () => {
	const { resolveReminderKey } = await import('./appointmentReminder');
	const slot = '2030-01-01T10:00:00Z';
	const rows = Array.from({ length: 100 }, (_, i) => ({
		id: String(i),
		sessionId: 7,
		startTime: i === 0 ? slot : '2031-02-01T10:00:00Z',
		status: 'SCHEDULED'
	}));
	fetchData.mockResolvedValue(rows);
	await expect(resolveReminderKey(7, Date.parse(slot))).rejects.toThrow();
	await expect(
		resolveReminderKey(7, Date.parse(slot), undefined, '0')
	).resolves.toBe('7/0');
});

describe('an ID-bearing notice outside a full session history', () => {
	const entry = {
		type: 'APPOINTMENT',
		id: 'older',
		sessionId: 7,
		start: '2030-01-01T10:00:00Z',
		end: '2030-01-01T11:00:00Z'
	};
	const start = Date.parse(entry.start);
	const end = Date.parse(entry.end);
	const full = Array.from({ length: 100 }, (_, i) => ({
		id: String(i),
		sessionId: 7,
		startTime: entry.start,
		endTime: entry.end,
		status: 'SCHEDULED'
	}));
	it('resolves its exact ID from the personal calendar at the notice instant', async () => {
		const { resolveReminderKey } = await import('./appointmentReminder');
		fetchData
			.mockResolvedValueOnce(full)
			.mockResolvedValueOnce([entry, { ...entry, id: 'other' }]);
		await expect(resolveReminderKey(7, start, end, 'older')).resolves.toBe(
			'7/older'
		);
		expect(fetchData).toHaveBeenLastCalledWith(
			expect.objectContaining({
				url: 'https://api.test/service/users/calendar/entries?from=2030-01-01T10%3A00%3A00.000Z&to=2030-01-01T10%3A00%3A01.000Z'
			})
		);
	});
	it.each([
		{ sessionId: 8 },
		{ id: 'other' },
		{ type: 'GROUP' },
		{ type: 'BUSY' },
		{ requested: true },
		{ start: '2030-01-01T10:05:00Z' },
		{ end: '2030-01-01T11:05:00Z' }
	])('rejects mismatched calendar entry %j', async (different) => {
		const { resolveReminderKey } = await import('./appointmentReminder');
		fetchData
			.mockReset()
			.mockResolvedValueOnce(full)
			.mockResolvedValueOnce([{ ...entry, ...different }]);
		await expect(
			resolveReminderKey(7, start, end, 'older')
		).rejects.toThrow();
	});
});
