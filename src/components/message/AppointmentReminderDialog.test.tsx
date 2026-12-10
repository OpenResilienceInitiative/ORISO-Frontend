// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	AppointmentReminderDialog,
	stepLead,
	type AppointmentReminderDialogProps
} from './AppointmentReminderDialog';
import { appointmentReminderApi } from '../../api/appointmentReminder';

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
	render(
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
		/>
	);
	return { onSave };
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

	it('says reminders are not sent yet while the server has no endpoint', () => {
		setup();
		expect(screen.getByTestId('appointment-reminder-preview')).toBeTruthy();
	});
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

describe('appointmentReminderApi (device store until the backend exists)', () => {
	it('saves, reads and removes a reminder', async () => {
		// ADR-042 §5: an ended appointment's reminder is gone, so a future one.
		const reminder = {
			appointmentKey: 'x',
			start: new Date(Date.now() + 24 * 3600_000).toISOString(),
			leadMinutes: 15,
			channels: ['push' as const]
		};
		await appointmentReminderApi.save(reminder);
		expect(await appointmentReminderApi.get('x')).toEqual(reminder);
		await appointmentReminderApi.remove('x');
		expect(await appointmentReminderApi.get('x')).toBeNull();
	});
});
