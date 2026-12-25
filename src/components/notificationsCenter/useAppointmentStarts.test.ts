// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { renderHook, waitFor } from '@testing-library/react';
import { apiGetSessionAppointments } from '../../api/apiSessionAppointments';
import {
	callEventListeners,
	EVENT_SESSION_TEARDOWN
} from '../../utils/eventHandler';
import {
	loadAppointmentStarts,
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

	it('loads again when a card about another appointment of the conversation arrives', async () => {
		getAppointments.mockResolvedValueOnce([
			{ id: 'a-1', startTime: '2026-12-10T09:00:00Z' }
		] as never);
		const first = [card('1', 300, 'a-1')];
		const { result, rerender } = renderHook(
			({ feed }) => useAppointmentStarts(feed as never),
			{ initialProps: { feed: first } }
		);
		await waitFor(() =>
			expect(result.current(first[0] as never)).toBe(
				'2026-12-10T09:00:00Z'
			)
		);

		getAppointments.mockResolvedValueOnce([
			{ id: 'a-1', startTime: '2026-12-10T09:00:00Z' },
			{ id: 'a-9', startTime: '2026-12-12T15:30:00Z' }
		] as never);
		const second = [...first, card('2', 300, 'a-9')];
		rerender({ feed: second });

		await waitFor(() =>
			expect(result.current(second[1] as never)).toBe(
				'2026-12-12T15:30:00Z'
			)
		);
		expect(getAppointments).toHaveBeenCalledTimes(2);
	});

	it('does not keep a failed load, so a later request tries again', async () => {
		getAppointments.mockRejectedValueOnce(new Error('offline'));
		expect((await loadAppointmentStarts(400, ['a-1'])).size).toBe(0);

		getAppointments.mockResolvedValueOnce([
			{ id: 'a-1', startTime: '2026-12-10T09:00:00Z' }
		] as never);
		expect((await loadAppointmentStarts(400, ['a-1'])).get('a-1')).toBe(
			'2026-12-10T09:00:00Z'
		);
		expect(getAppointments).toHaveBeenCalledTimes(2);
	});

	it('forgets the loaded times on session teardown', async () => {
		getAppointments.mockResolvedValue([
			{ id: 'a-1', startTime: '2026-12-10T09:00:00Z' }
		] as never);
		await loadAppointmentStarts(500, ['a-1']);
		await loadAppointmentStarts(500, ['a-1']);
		expect(getAppointments).toHaveBeenCalledTimes(1);

		await callEventListeners(EVENT_SESSION_TEARDOWN);

		await loadAppointmentStarts(500, ['a-1']);
		expect(getAppointments).toHaveBeenCalledTimes(2);
	});
});
