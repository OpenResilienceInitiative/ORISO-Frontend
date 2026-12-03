/**
 * The one seam for appointment reminders (#2733).
 *
 * There is no backend for a personal reminder on a 1:1 appointment yet:
 * UserService only runs the group-chat reminder job (fixed lead time) and the
 * self-help reminder mails. Until it has an endpoint, a reminder is kept on
 * this device so the dialog shows what the person chose. When the endpoint
 * exists, only this file changes: `save` and `remove` call it and
 * `REMINDER_DELIVERY_AVAILABLE` turns true, which removes the dialog's
 * "not sent yet" line.
 */

export type ReminderChannel = 'push' | 'email';

export interface AppointmentReminder {
	/** Stable per appointment: the slot's start in ms. */
	appointmentKey: string;
	/** ISO start of the appointment. */
	start: string;
	/** How long before the start to remind, in minutes. */
	leadMinutes: number;
	channels: ReminderChannel[];
}

/** The server does not send reminders yet; see the file comment. */
export const REMINDER_DELIVERY_AVAILABLE = false;

/** One entry per appointment: `<start ISO>|<lead minutes>|<channels>`. */
const STORAGE_PREFIX = 'oriso.appointmentReminder.';
const CHANNELS: readonly ReminderChannel[] = ['push', 'email'];

const serialise = (reminder: AppointmentReminder) =>
	[reminder.start, reminder.leadMinutes, reminder.channels.join(',')].join(
		'|'
	);

/** A stored entry, or null for a missing or foreign one. */
const parseStored = (
	appointmentKey: string,
	stored: string | null
): AppointmentReminder | null => {
	const [start, lead, channelList] = (stored ?? '').split('|');
	const leadMinutes = Number(lead);
	if (!start || !Number.isFinite(leadMinutes) || channelList === undefined)
		return null;
	const picked = channelList.split(',');
	return {
		appointmentKey,
		start,
		leadMinutes,
		channels: CHANNELS.filter((channel) => picked.includes(channel))
	};
};

const storage = {
	get: (key: string) => {
		try {
			return window.localStorage.getItem(STORAGE_PREFIX + key);
		} catch {
			return null;
		}
	},
	set: (key: string, value: string | null) => {
		try {
			if (value === null)
				window.localStorage.removeItem(STORAGE_PREFIX + key);
			else window.localStorage.setItem(STORAGE_PREFIX + key, value);
		} catch {
			// A full or blocked storage loses the choice, never the chat.
		}
	}
};

export const appointmentReminderKey = (start: Date) => String(start.getTime());

export const appointmentReminderApi = {
	get: async (appointmentKey: string): Promise<AppointmentReminder | null> =>
		parseStored(appointmentKey, storage.get(appointmentKey)),
	save: async (reminder: AppointmentReminder): Promise<void> => {
		storage.set(reminder.appointmentKey, serialise(reminder));
	},
	remove: async (appointmentKey: string): Promise<void> => {
		storage.set(appointmentKey, null);
	}
};
