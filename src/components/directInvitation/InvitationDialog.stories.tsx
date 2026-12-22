import type { Meta, StoryObj } from '@storybook/react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
	desktop1440Globals,
	phone390Globals
} from '../message/messageStoryShell';
import { InvitationDialog } from './InvitationDialog';

const tomorrowAt = (hour: number) => {
	const date = new Date();
	date.setDate(date.getDate() + 1);
	date.setHours(hour, 0, 0, 0);
	return date;
};

const body = () => within(document.body);

const meta = {
	title: 'DirectInvitation/Dialog',
	component: InvitationDialog,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'#2252: one dialog for a Direkteinladung ("Chat erstellen", date optional) and for "Termin anlegen" in a 1:1 conversation (date required, optionally "Weitere Personen per Link einladen"). Validity after the end: − / + step in minutes below one hour and in hours above (up to 48 h, 24 h preset); a click on the field opens the list. Access: guests only / accounts only / both. Knock: on by default. Presentational; wiring is checkpoint 4.'
			}
		}
	},
	args: {
		variant: 'invitation',
		onSubmit: fn(),
		onClose: fn()
	}
} satisfies Meta<typeof InvitationDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Direkteinladung without a date: every opener gets their own conversation. */
export const WithoutAppointment: Story = {
	name: 'Direkteinladung · without date · 1440',
	globals: desktop1440Globals,
	play: async () => {
		await expect(
			body().queryByRole('button', { name: /Gültig nach Terminende/ })
		).toBeNull();
		await expect(
			body().getByRole('switch', { name: 'Anklopfen' })
		).toBeChecked();
	}
};

/** FE#2926: an invitation created without a time gets its first one here. */
export const EditAddsFirstAppointment: Story = {
	name: 'Direkteinladung · edit without date, add one · 1440',
	globals: desktop1440Globals,
	args: { mode: 'edit', initial: { access: 'guests', knock: true } },
	play: async ({ args }) => {
		await userEvent.click(
			body().getByRole('switch', { name: 'Mit Termin' })
		);
		// The dialog may still be fading in.
		await waitFor(() =>
			expect(body().getByTestId('invitation-schedule-rows')).toBeVisible()
		);
		await userEvent.click(
			body().getByRole('button', { name: 'Speichern' })
		);
		await waitFor(() => expect(args.onSubmit).toHaveBeenCalledTimes(1));
		const [value] = (args.onSubmit as ReturnType<typeof fn>).mock.calls[0];
		await expect(value.appointment.end.getTime()).toBeGreaterThan(
			value.appointment.start.getTime()
		);
		await expect(value.changed).toMatchObject({
			appointment: true,
			validityMinutes: true
		});
	}
};

/** With a date: one shared appointment conversation, validity stepper shown. */
export const WithAppointment: Story = {
	name: 'Direkteinladung · with date · 1440',
	globals: desktop1440Globals,
	args: {
		initial: { start: tomorrowAt(14), end: tomorrowAt(15) }
	},
	play: async () => {
		const more = body().getByRole('button', { name: 'Länger' });
		await userEvent.click(more);
		await expect(
			body().getByRole('button', { name: /Gültig nach Terminende/ })
		).toHaveTextContent('25 Stunden');
		await userEvent.click(body().getByRole('button', { name: 'Kürzer' }));
	}
};

/** The field opens all options as a list. */
export const ValidityList: Story = {
	name: 'Direkteinladung · validity list open · 1440',
	globals: desktop1440Globals,
	args: {
		initial: { start: tomorrowAt(14), end: tomorrowAt(15) }
	},
	play: async () => {
		await userEvent.click(
			body().getByRole('button', { name: /Gültig nach Terminende/ })
		);
		/* The menu grows in: visible once its transition has run. */
		await waitFor(() => expect(body().getByRole('listbox')).toBeVisible());
	}
};

export const WithAppointmentPhone: Story = {
	name: 'Direkteinladung · with date · 390',
	globals: phone390Globals,
	args: {
		fullScreen: true,
		initial: { start: tomorrowAt(14), end: tomorrowAt(15) }
	}
};

export const WithAppointmentDark: Story = {
	name: 'Direkteinladung · with date · dark · 1440',
	globals: { ...desktop1440Globals, scheme: 'dark' },
	args: {
		initial: { start: tomorrowAt(14), end: tomorrowAt(15) }
	}
};

export const WithAppointmentEnglish: Story = {
	name: 'Direkteinladung · with date · en · 390',
	globals: { ...phone390Globals, locale: 'en' },
	args: {
		fullScreen: true,
		initial: { start: tomorrowAt(14), end: tomorrowAt(15) }
	}
};

/** ⋮ "Termin anlegen" in a 1:1 as it ships today: date, start and end only. */
export const OneToOneAppointment: Story = {
	name: '1:1 Termin anlegen · today · 1440',
	globals: desktop1440Globals,
	args: { variant: 'appointment' }
};

/** ⋮ "Termin anlegen" with an interpreter invited by link. */
export const OneToOneWithGuests: Story = {
	name: '1:1 Termin anlegen · invite more people · 1440',
	globals: desktop1440Globals,
	args: {
		variant: 'appointment',
		allowGuestInvite: true,
		initial: { inviteOthers: true, access: 'guests' }
	},
	play: async () => {
		/* The dialog fades in: visible once its transition has run. */
		await waitFor(() =>
			expect(
				body().getByText(/sehen nur Nachrichten ab ihrem Beitritt/)
			).toBeVisible()
		);
	}
};

export const OneToOneWithGuestsPhoneDark: Story = {
	name: '1:1 Termin anlegen · invite more people · dark · 390',
	globals: { ...phone390Globals, scheme: 'dark' },
	args: {
		variant: 'appointment',
		allowGuestInvite: true,
		fullScreen: true,
		initial: { inviteOthers: true, access: 'guests' }
	}
};

export const OneToOneWithGuestsEnglish: Story = {
	name: '1:1 Termin anlegen · invite more people · en · 1440',
	globals: { ...desktop1440Globals, locale: 'en' },
	args: {
		variant: 'appointment',
		allowGuestInvite: true,
		initial: { inviteOthers: true }
	}
};

/**
 * FE#2597 *1 (Frank, 30 Nov: "Tag, Beginn, Dauer, Medium"): a new
 * Direkteinladung sets its appointment with the Gesprächskreis rows. Dauer
 * gives the end; Medium starts with the card's choice and can change here.
 */
export const ScheduleRowsWithMedium: Story = {
	name: 'Direkteinladung · Tag, Beginn, Dauer, Medium rows · 1440',
	globals: desktop1440Globals,
	args: {
		initial: {
			start: tomorrowAt(14),
			end: tomorrowAt(15),
			withAppointment: true,
			medium: 'VIDEO'
		},
		media: ['CHAT', 'AUDIO', 'VIDEO']
	},
	play: async ({ args }) => {
		const rows = await body().findByTestId('invitation-schedule-rows');
		const inRows = within(rows);
		await waitFor(() => expect(inRows.getByText('14:00')).toBeVisible());
		await expect(inRows.getByText('1 h')).toBeVisible();
		await expect(inRows.getByText('Video')).toBeVisible();
		await expect(
			body().queryByRole('textbox', { name: 'Ende' })
		).toBeNull();
		await userEvent.click(
			body().getByRole('button', {
				name: 'Erstellen'
			})
		);
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					medium: 'VIDEO',
					appointment: { start: tomorrowAt(14), end: tomorrowAt(15) }
				})
			)
		);
	}
};

/**
 * ORISO-Admin#1560 (Frank, 2026-11-30): the Träger sets one guest account
 * type per medium in Funktionszugriff. The counsellor no longer chooses: the
 * dialog says which account guests get, and sends that one.
 */
export const GuestAccountSetByTraeger: Story = {
	name: 'Direkteinladung · guest account set by Träger · 1440',
	globals: desktop1440Globals,
	args: {
		linkMedium: 'CHAT',
		guestAccountModesFor: () => ['TEMPORARY']
	},
	play: async ({ args }) => {
		await expect(
			body().queryByRole('button', { name: 'Beides' })
		).toBeNull();
		await expect(
			body().getByTestId('guest-account-mode-fixed')
		).toHaveTextContent('Nach der Sitzung löschen');
		await expect(
			body().getByTestId('guest-account-mode-fixed')
		).toHaveTextContent('Legt Ihr Träger fest.');
		await userEvent.click(
			body().getByRole('button', { name: /Link erstellen|Erstellen/ })
		);
		await waitFor(() =>
			expect(args.onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					link: expect.objectContaining({ access: 'guests' })
				})
			)
		);
	}
};

export const GuestAccountSetByTraegerDark: Story = {
	name: 'Direkteinladung · guest account set by Träger · dark · 1440',
	globals: { ...desktop1440Globals, scheme: 'dark' },
	args: {
		linkMedium: 'CHAT',
		guestAccountModesFor: () => ['GUEST_CHOOSES']
	}
};
