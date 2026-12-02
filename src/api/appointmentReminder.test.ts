import { expect, it, vi } from 'vite-plus/test';

import { appointmentReminderApi } from './appointmentReminder';

const fetchData = vi.hoisted(() => vi.fn());
vi.mock('./fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('./fetchData')>()),
	fetchData
}));
vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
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
