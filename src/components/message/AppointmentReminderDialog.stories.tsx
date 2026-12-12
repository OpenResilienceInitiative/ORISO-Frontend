import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AppointmentReminderDialog } from './AppointmentReminderDialog';
import { phone375Globals } from './messageStoryShell';

/**
 * "Erinnerung" from the ⋮ of an appointment card (#2733): Benachrichtigung
 * and/or E-Mail, and how long before. E-mail is only offered with an address
 * and where the Träger allows it; push that is off shows why and where to
 * turn it on.
 */
const meta: Meta<typeof AppointmentReminderDialog> = {
	title: 'Chat/System messages/Appointment reminder',
	component: AppointmentReminderDialog,
	args: {
		open: true,
		slotText: 'Mi 2. Dez 18:00–19:00',
		appointmentKey: 'story',
		start: new Date(2026, 11, 2, 18, 0),
		pushState: 'granted',
		settingsHref: '/profile/einstellungen/email',
		emailAvailable: true,
		onSave: fn(),
		onClose: fn(),
		onRequestPush: fn(async () => 'granted' as const)
	}
};
export default meta;
type Story = StoryObj<typeof meta>;

const body = (canvasElement: HTMLElement) =>
	within(canvasElement.ownerDocument.body);

/** Push on, e-mail possible: one day before by e-mail and push. */
export const PushAndEmail: Story = {
	play: async ({ canvasElement, args }) => {
		const page = body(canvasElement);
		await userEvent.click(
			await page.findByRole('checkbox', { name: /E-Mail|Email/ })
		);
		await userEvent.click(
			page.getByRole('button', { name: /1 Tag|1 day/ })
		);
		await userEvent.click(page.getByTestId('appointment-reminder-save'));
		await waitFor(() =>
			expect(args.onSave).toHaveBeenCalledWith(
				expect.objectContaining({
					leadMinutes: 1440,
					channels: ['push', 'email']
				})
			)
		);
	}
};

/** No address or the Träger forbids e-mail: no e-mail option at all. */
export const NoEmail: Story = {
	args: { emailAvailable: false },
	play: async ({ canvasElement }) => {
		const page = body(canvasElement);
		await page.findByTestId('appointment-reminder-dialog');
		await expect(
			page.queryByRole('checkbox', { name: /E-Mail|Email/ })
		).toBeNull();
	}
};

/** Push switched off in the browser: the hint and the way to the settings. */
export const PushOff: Story = {
	args: { pushState: 'denied' },
	play: async ({ canvasElement }) => {
		const page = body(canvasElement);
		await waitFor(() =>
			expect(
				page.getByTestId('appointment-reminder-push-hint')
			).toBeVisible()
		);
		await expect(
			page.getByRole('link', { name: /Einstellungen|settings/ })
		).toBeVisible();
	}
};

/** Push never asked: "Benachrichtigungen erlauben" asks the browser. */
export const PushNotAskedYet: Story = {
	args: { pushState: 'default' }
};

/** On a phone the dialog fills the screen. */
export const Phone: Story = {
	args: { fullScreen: true, pushState: 'denied' },
	globals: phone375Globals
};

export const ServiceUnavailable: Story = {
	args: { failed: true, pending: true },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(body(canvasElement).getByRole('alert')).toBeVisible()
		);
		await expect(
			body(canvasElement).getByTestId('appointment-reminder-save')
		).toBeDisabled();
	}
};

export const SavedEmailUnavailable: Story = {
	args: {
		emailAvailable: false,
		initial: {
			appointmentKey: 'story',
			start: '2026-12-02T18:00:00Z',
			leadMinutes: 60,
			channels: ['email']
		},
		onRemove: fn()
	},
	play: async ({ canvasElement }) => {
		const page = body(canvasElement);
		await expect(
			await page.findByTestId('appointment-reminder-remove')
		).toBeEnabled();
		await expect(
			page.getByTestId('appointment-reminder-save')
		).toBeDisabled();
		await expect(
			page.queryByRole('checkbox', { name: /E-Mail|Email/ })
		).not.toBeInTheDocument();
	}
};
