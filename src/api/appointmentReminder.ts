import { endpoints } from '../resources/scripts/endpoints';
import {
	fetchData,
	FETCH_METHODS,
	FETCH_ERRORS,
	FETCH_SUCCESS
} from './fetchData';
import { apiGetCalendarEntries } from './apiCalendar';
import { apiGetSessionAppointments } from './apiSessionAppointments';

export type ReminderChannel = 'push' | 'email';

export interface AppointmentReminder {
	/** Stable per appointment: session ID and appointment UUID. */
	appointmentKey: string;
	/** ISO start of the appointment. */
	start: string;
	/** How long before the start to remind, in minutes. */
	leadMinutes: number;
	channels: ReminderChannel[];
}

// Legacy reminders were stored by start time without a trustworthy viewer or
// appointment ID. Retain the ADR-042 expiry sweep for those records.
export const STORAGE_PREFIX = 'oriso.appointmentReminder.';
export const DEFAULT_APPOINTMENT_MINUTES = 60;
export const reminderHasEnded = (
	slot: { start: string; end?: string },
	now: Date
): boolean => {
	const end = slot.end
		? Date.parse(slot.end)
		: Date.parse(slot.start) + DEFAULT_APPOINTMENT_MINUTES * 60_000;
	return !Number.isFinite(end) || end <= now.getTime();
};
export function pruneEndedAppointmentReminders(now = new Date()): number {
	let removed = 0;
	try {
		for (const key of Object.keys(window.localStorage)) {
			if (!key.startsWith(STORAGE_PREFIX)) continue;
			const [start, lead, channels, end] = (
				window.localStorage.getItem(key) ?? ''
			).split('|');
			if (
				start &&
				Number.isFinite(Number(lead)) &&
				channels !== undefined &&
				!reminderHasEnded({ start, end }, now)
			)
				continue;
			window.localStorage.removeItem(key);
			removed++;
		}
	} catch {
		// Storage can be disabled or become inaccessible.
	}
	return removed;
}

// UserService SessionAppointmentService caps the session list at 100.
const SESSION_LIST_LIMIT = 100;

// Historical notices contain a slot, not a UUID. Never guess between matches.
export async function resolveReminderKey(
	sessionId: number,
	start: number,
	end?: number,
	appointmentId?: string
) {
	const appointments = await apiGetSessionAppointments(sessionId);
	if (appointments.length >= SESSION_LIST_LIMIT) {
		if (!appointmentId) throw new Error('Appointment unavailable');
		if (!appointments.some(({ id }) => id === appointmentId)) {
			// A recently created row can evict an older appointment from the list.
			// Only the viewer's own calendar carries its case, ID and current slot.
			const entries = await apiGetCalendarEntries(
				new Date(start),
				new Date(start + 1000)
			);
			const current = entries.filter(
				(entry) =>
					entry.type === 'APPOINTMENT' &&
					!entry.requested &&
					entry.sessionId === sessionId &&
					entry.id === appointmentId &&
					Date.parse(entry.start) === start &&
					Date.parse(entry.end) === end
			);
			if (current.length !== 1)
				throw new Error('Appointment unavailable');
			return sessionId + '/' + appointmentId;
		}
	}
	const matches = appointments.filter(
		(a) =>
			a.sessionId === sessionId &&
			(appointmentId === undefined || a.id === appointmentId) &&
			Date.parse(a.startTime) === start &&
			(end === undefined || Date.parse(a.endTime) === end)
	);
	if (matches.length !== 1 || matches[0].status !== 'SCHEDULED')
		throw new Error('Appointment unavailable');
	return sessionId + '/' + matches[0].id;
}
function url(key: string) {
	const [session, id] = key.split('/');
	if (!id || !Number.isSafeInteger(Number(session)))
		throw new Error('Invalid appointment');
	return (
		endpoints.sessionAppointments(Number(session)) +
		'/' +
		encodeURIComponent(id) +
		'/reminder'
	);
}
const responseHandling = [
	FETCH_SUCCESS.CONTENT,
	FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
];
export const appointmentReminderApi = {
	async get(
		appointmentKey: string,
		start: string
	): Promise<AppointmentReminder | null> {
		const value = await fetchData({
			url: url(appointmentKey),
			method: FETCH_METHODS.GET,
			responseHandling
		});
		return value?.channels ? { ...value, appointmentKey, start } : null;
	},
	async save({ appointmentKey, leadMinutes, channels }: AppointmentReminder) {
		await fetchData({
			url: url(appointmentKey),
			method: FETCH_METHODS.PUT,
			bodyData: JSON.stringify({ leadMinutes, channels }),
			responseHandling
		});
	},
	async remove(appointmentKey: string) {
		await fetchData({
			url: url(appointmentKey),
			method: FETCH_METHODS.DELETE,
			responseHandling
		});
	}
};
