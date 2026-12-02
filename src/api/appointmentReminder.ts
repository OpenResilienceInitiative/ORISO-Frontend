import { endpoints } from '../resources/scripts/endpoints';
import {
	fetchData,
	FETCH_METHODS,
	FETCH_ERRORS,
	FETCH_SUCCESS
} from './fetchData';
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

// Historical notices contain a slot, not a UUID. Never guess between matches.
export async function resolveReminderKey(
	sessionId: number,
	start: number,
	end?: number
) {
	const matches = (await apiGetSessionAppointments(sessionId)).filter(
		(a) =>
			a.sessionId === sessionId &&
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
