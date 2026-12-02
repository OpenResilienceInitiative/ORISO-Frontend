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

const STORAGE_KEY = 'oriso.appointmentReminders';

type Store = Record<string, AppointmentReminder>;

const read = (): Store => {
	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		const parsed = raw ? JSON.parse(raw) : {};
		return parsed && typeof parsed === 'object' ? (parsed as Store) : {};
	} catch {
		return {};
	}
};

const write = (store: Store) => {
	try {
		window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
	} catch {
		// A full or blocked storage loses the choice, never the chat.
	}
};

export const appointmentReminderKey = (start: Date) => String(start.getTime());

export const appointmentReminderApi = {
	get: async (appointmentKey: string): Promise<AppointmentReminder | null> =>
		read()[appointmentKey] ?? null,
	save: async (reminder: AppointmentReminder): Promise<void> => {
		write({ ...read(), [reminder.appointmentKey]: reminder });
	},
	remove: async (appointmentKey: string): Promise<void> => {
		const { [appointmentKey]: _removed, ...rest } = read();
		write(rest);
	}
};
