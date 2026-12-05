// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { renderHook, waitFor } from '@testing-library/react';
import { apiGetSessionAppointments } from '../../api/apiSessionAppointments';
import {
	resetAppointmentStartsCache,
	useAppointmentStarts
} from './useAppointmentStarts';

vi.mock('../../api/apiSessionAppointments', () => ({
	apiGetSessionAppointments: vi.fn()
}));

const getAppointments = vi.mocked(apiGetSessionAppointments);

const card = (id: string, sessionId: number, appointmentId: string) => ({
	id,
	eventType: 'appointment.cancelled.absence',
	sourceSessionId: sessionId,
	params: { sourceSessionId: sessionId, appointmentId }
});

/** ORISO-UserService#1874: the time comes from the appointment endpoint. */
describe('useAppointmentStarts', () => {
	beforeEach(() => {
		resetAppointmentStartsCache();
		getAppointments.mockReset();
	});

	it('loads the start of the cancelled appointment, once per conversation', async () => {
		getAppointments.mockResolvedValue([
			{ id: 'a-1', startTime: '2026-12-10T09:00:00Z' },
			{ id: 'a-2', startTime: '2026-12-11T09:00:00Z' }
		] as never);
		const feed = [card('1', 100, 'a-1'), card('2', 100, 'a-2')];

		const { result } = renderHook(() =>
			useAppointmentStarts(feed as never)
		);

		await waitFor(() =>
			expect(result.current(feed[0] as never)).toBe(
				'2026-12-10T09:00:00Z'
			)
		);
		expect(result.current(feed[1] as never)).toBe('2026-12-11T09:00:00Z');
		expect(getAppointments).toHaveBeenCalledTimes(1);
		expect(getAppointments).toHaveBeenCalledWith(100);
	});

	it('loads nothing for other events', () => {
		const other = {
			id: '3',
			eventType: 'message.new',
			sourceSessionId: 100,
			params: { appointmentId: 'a-1' }
		};
		const { result } = renderHook(() =>
			useAppointmentStarts([other] as never)
		);
		expect(result.current(other as never)).toBeUndefined();
		expect(getAppointments).not.toHaveBeenCalled();
	});

	it('leaves the card without a time when the appointment cannot be loaded', async () => {
		getAppointments.mockRejectedValue(new Error('forbidden'));
		const feed = [card('1', 200, 'gone')];
		const { result } = renderHook(() =>
			useAppointmentStarts(feed as never)
		);
		await waitFor(() => expect(getAppointments).toHaveBeenCalled());
		await Promise.resolve();
		expect(result.current(feed[0] as never)).toBeUndefined();
	});
});
