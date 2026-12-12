// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	AppointmentReminderDialog,
	stepLead,
	type AppointmentReminderDialogProps
} from './AppointmentReminderDialog';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options && 'count' in options
				? `${key}:${String(options.count)}`
				: options && 'lead' in options
					? `${key}|${String(options.lead)}`
					: key,
		i18n: { language: 'de' }
	})
}));

const start = new Date(2026, 11, 2, 18, 0);
const setup = (props: Partial<AppointmentReminderDialogProps> = {}) => {
	const onSave = vi.fn();
	const dialog = (updates: Partial<AppointmentReminderDialogProps> = {}) => (
		<AppointmentReminderDialog
			open
			slotText="Mi 2. Dez 18:00–19:00"
			appointmentKey="k1"
			start={start}
			pushState="granted"
			settingsHref="/profile/einstellungen/email"
			emailAvailable
			onSave={onSave}
			onClose={() => {}}
			{...props}
			{...updates}
		/>
	);
	const view = render(dialog());
	return {
		onSave,
		refresh: (updates: Partial<AppointmentReminderDialogProps>) =>
			view.rerender(dialog(updates))
	};
};
const k = (key: string) => `message.appointmentReminder.${key}`;
const checkbox = (key: string) =>
	screen.queryByRole('checkbox', { name: k(key) }) as HTMLInputElement | null;

afterEach(cleanup);

describe('AppointmentReminderDialog (#2733)', () => {
	it('saves push one hour before by default', () => {
		const { onSave } = setup();
		act(() => screen.getByTestId('appointment-reminder-save').click());
		expect(onSave).toHaveBeenCalledWith({
			appointmentKey: 'k1',
			start: start.toISOString(),
			leadMinutes: 60,
			channels: ['push']
		});
	});

	it('takes a preset and e-mail too', () => {
		const { onSave } = setup();
		act(() => checkbox('email')!.click());
		act(() =>
			screen.getByRole('button', { name: `${k('lead.days')}:1` }).click()
		);
		act(() => screen.getByTestId('appointment-reminder-save').click());
		expect(onSave.mock.calls[0][0]).toMatchObject({
			leadMinutes: 1440,
			channels: ['push', 'email']
		});
	});

	it('does not offer e-mail when there is no address or the Träger forbids it', () => {
		setup({ emailAvailable: false });
		expect(checkbox('email')).toBeNull();
	});

	it('explains switched-off push and links to the settings', () => {
		setup({ pushState: 'denied', emailAvailable: false });
		expect(checkbox('push')!.disabled).toBe(true);
		expect(
			screen.getByTestId('appointment-reminder-push-hint').textContent
		).toContain(k('pushOff'));
		expect(
			screen
				.getByRole('link', { name: k('pushSettings') })
				.getAttribute('href')
		).toBe('/profile/einstellungen/email');
		// Nothing left to remind with: no save.
		expect(
			(
				screen.getByTestId(
					'appointment-reminder-save'
				) as HTMLButtonElement
			).disabled
		).toBe(true);
	});

	it('asks the browser when push was never asked', async () => {
		const onRequestPush = vi.fn().mockResolvedValue('granted');
		setup({ pushState: 'default', onRequestPush });
		await act(async () =>
			screen.getByRole('button', { name: k('pushAllow') }).click()
		);
		expect(onRequestPush).toHaveBeenCalled();
		expect(checkbox('push')!.checked).toBe(true);
	});

	it('fine-tunes the lead time with − and +', () => {
		setup();
		act(() => screen.getByRole('button', { name: k('earlier') }).click());
		expect(
			screen.getByTestId('appointment-reminder-lead').textContent
		).toContain(`${k('lead.hours')}:1 ${k('lead.minutes')}:15`);
	});
});

it.each([['email'], ['email', 'push']] as const)(
	'keeps a saved reminder removable when email is disabled: %s',
	(...channels) => {
		const onRemove = vi.fn();
		const { onSave } = setup({
			emailAvailable: false,
			initial: {
				appointmentKey: 'k1',
				start: start.toISOString(),
				leadMinutes: 15,
				channels: [...channels]
			},
			onRemove
		});
		expect(checkbox('email')).toBeNull();
		const save = screen.getByTestId(
			'appointment-reminder-save'
		) as HTMLButtonElement;
		if (channels.length === 1) expect(save.disabled).toBe(true);
		else {
			act(() => save.click());
			expect(onSave).toHaveBeenCalledWith(
				expect.objectContaining({ channels: ['push'] })
			);
		}
		act(() => screen.getByTestId('appointment-reminder-remove').click());
		expect(onRemove).toHaveBeenCalledOnce();
	}
);
it('preserves the edited push and lead when the tenant withdraws email', () => {
	const { onSave, refresh } = setup({
		initial: {
			appointmentKey: 'k1',
			start: start.toISOString(),
			leadMinutes: 60,
			channels: ['email']
		}
	});
	act(() => checkbox('push')!.click());
	act(() => screen.getByRole('button', { name: k('earlier') }).click());
	refresh({ emailAvailable: false });
	expect(checkbox('email')).toBeNull();
	expect(checkbox('push')!.checked).toBe(true);
	refresh({ emailAvailable: true });
	expect(checkbox('email')!.checked).toBe(false);
	act(() => screen.getByTestId('appointment-reminder-save').click());
	expect(onSave).toHaveBeenCalledWith(
		expect.objectContaining({ channels: ['push'], leadMinutes: 75 })
	);
});

describe('stepLead', () => {
	it.each([
		[15, 1, 20],
		[15, -1, 10],
		[60, 1, 75],
		[60, -1, 55],
		[1440, 1, 2880],
		[1440, -1, 1380],
		[5, -1, 5]
	] as const)('%i %i → %i', (from, direction, to) =>
		expect(stepLead(from, direction)).toBe(to)
	);
});
