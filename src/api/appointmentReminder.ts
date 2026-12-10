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
 *
 * ADR-042 §5 (UserService#1880): a reminder is removed from this device once
 * its appointment has ended: on load (`pruneEndedAppointmentReminders`, run
 * at app start) and whenever it is read after the end.
 */

export type ReminderChannel = 'push' | 'email';

export interface AppointmentReminder {
	/** Stable per appointment: the slot's start in ms. */
	appointmentKey: string;
	/** ISO start of the appointment. */
	start: string;
	/**
	 * ISO end of the appointment. Absent on older entries: they end
	 * {@link DEFAULT_APPOINTMENT_MINUTES} after the start.
	 */
	end?: string;
	/** How long before the start to remind, in minutes. */
	leadMinutes: number;
	channels: ReminderChannel[];
}

/** The server does not send reminders yet; see the file comment. */
export const REMINDER_DELIVERY_AVAILABLE = false;

/**
 * One entry per appointment:
 * `<start ISO>|<lead minutes>|<channels>[|<end ISO>]`.
 */
export const STORAGE_PREFIX = 'oriso.appointmentReminder.';
const CHANNELS: readonly ReminderChannel[] = ['push', 'email'];

/** An entry without an end lasts the calendar's usual hour. */
export const DEFAULT_APPOINTMENT_MINUTES = 60;

const serialise = (reminder: AppointmentReminder) =>
	[
		reminder.start,
		reminder.leadMinutes,
		reminder.channels.join(','),
		...(reminder.end ? [reminder.end] : [])
	].join('|');

/** A stored entry, or null for a missing or foreign one. */
const parseStored = (
	appointmentKey: string,
	stored: string | null
): AppointmentReminder | null => {
	const [start, lead, channelList, end] = (stored ?? '').split('|');
	const leadMinutes = Number(lead);
	if (!start || !Number.isFinite(leadMinutes) || channelList === undefined)
		return null;
	const picked = channelList.split(',');
	const reminder: AppointmentReminder = {
		appointmentKey,
		start,
		leadMinutes,
		channels: CHANNELS.filter((channel) => picked.includes(channel))
	};
	if (end) reminder.end = end;
	return reminder;
};

/**
 * The appointment is over at `now`. An unreadable time counts as over: the
 * entry can never remind of anything.
 */
export const reminderHasEnded = (
	reminder: Pick<AppointmentReminder, 'start' | 'end'>,
	now: Date
): boolean => {
	const end = reminder.end
		? Date.parse(reminder.end)
		: Date.parse(reminder.start) + DEFAULT_APPOINTMENT_MINUTES * 60_000;
	return !Number.isFinite(end) || end <= now.getTime();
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

/**
 * Removes every reminder whose appointment has ended, and entries that
 * cannot be read. Returns how many were removed.
 */
export const pruneEndedAppointmentReminders = (now = new Date()): number => {
	const keys: string[] = [];
	try {
		const { localStorage } = window;
		for (let i = 0; i < localStorage.length; i += 1) {
			const key = localStorage.key(i);
			if (key?.startsWith(STORAGE_PREFIX)) keys.push(key);
		}
	} catch {
		return 0;
	}
	return keys.filter((key) => {
		const appointmentKey = key.slice(STORAGE_PREFIX.length);
		const reminder = parseStored(
			appointmentKey,
			storage.get(appointmentKey)
		);
		if (reminder && !reminderHasEnded(reminder, now)) return false;
		storage.set(appointmentKey, null);
		return true;
	}).length;
};

export const appointmentReminderApi = {
	/** Null for none, and for one whose appointment has ended (removed then). */
	get: async (
		appointmentKey: string,
		now = new Date()
	): Promise<AppointmentReminder | null> => {
		const reminder = parseStored(
			appointmentKey,
			storage.get(appointmentKey)
		);
		if (reminder && reminderHasEnded(reminder, now)) {
			storage.set(appointmentKey, null);
			return null;
		}
		return reminder;
	},
	save: async (reminder: AppointmentReminder): Promise<void> => {
		storage.set(reminder.appointmentKey, serialise(reminder));
	},
	remove: async (appointmentKey: string): Promise<void> => {
		storage.set(appointmentKey, null);
	}
};
