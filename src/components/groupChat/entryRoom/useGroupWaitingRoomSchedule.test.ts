// @vitest-environment oriso-jsdom

import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const apiGetChatOccurrences = vi.fn();
vi.mock('../../../api/apiGetChatOccurrences', () => ({
	apiGetChatOccurrences: (...args: unknown[]) =>
		apiGetChatOccurrences(...args)
}));

const { useGroupWaitingRoomSchedule } = await import(
	'./useGroupWaitingRoomSchedule'
);
const { isGroupCircleOver } = await import('./groupWaitingRoomData');

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

/* A weekly series on its last date, which ended an hour ago. */
const lastDate = () => ({
	id: 15,
	chatInterval: 'WEEKLY',
	repeatCount: 3,
	currentOccurrenceIndex: 2,
	startDateWithTime: iso(-2 * HOUR),
	duration: 60
});

describe('useGroupWaitingRoomSchedule: when the series is over', () => {
	afterEach(() => {
		cleanup();
		apiGetChatOccurrences.mockReset();
	});

	it('does not call a series over while its dates are still loading', () => {
		apiGetChatOccurrences.mockReturnValue(new Promise(() => undefined));
		const { result } = renderHook(() =>
			useGroupWaitingRoomSchedule(lastDate())
		);
		expect(result.current.endsAt).toBeNull();
		expect(isGroupCircleOver(result.current)).toBe(false);
	});

	it('calls it over once the server confirms no date is left', async () => {
		const chat = lastDate();
		apiGetChatOccurrences.mockResolvedValue([
			{
				seriesId: 15,
				occurrenceIndex: 2,
				start: chat.startDateWithTime,
				originalStart: chat.startDateWithTime,
				duration: 60,
				modality: 'TEXT'
			}
		]);
		const { result } = renderHook(() => useGroupWaitingRoomSchedule(chat));
		await waitFor(() => expect(result.current.endsAt).not.toBeNull());
		expect(result.current.plannedStart).toBeNull();
		expect(isGroupCircleOver(result.current)).toBe(true);
	});

	it('keeps it open when the server still has a later, moved date', async () => {
		const chat = lastDate();
		const moved = iso(2 * DAY);
		apiGetChatOccurrences.mockResolvedValue([
			{
				seriesId: 15,
				occurrenceIndex: 2,
				start: moved,
				originalStart: chat.startDateWithTime,
				duration: 60,
				modality: 'TEXT'
			}
		]);
		const { result } = renderHook(() => useGroupWaitingRoomSchedule(chat));
		await waitFor(() => expect(result.current.endsAt).not.toBeNull());
		expect(isGroupCircleOver(result.current)).toBe(false);
	});

	it('does not call it over when the dates could not be loaded', async () => {
		apiGetChatOccurrences.mockRejectedValue(new Error('offline'));
		const { result } = renderHook(() =>
			useGroupWaitingRoomSchedule(lastDate())
		);
		await waitFor(() => expect(apiGetChatOccurrences).toHaveBeenCalled());
		await Promise.resolve();
		expect(result.current.endsAt).toBeNull();
	});

	it('reads a one-off circle from the chat, without asking the server', () => {
		const { result } = renderHook(() =>
			useGroupWaitingRoomSchedule({
				id: 16,
				startDateWithTime: iso(-2 * HOUR),
				duration: 60
			})
		);
		expect(apiGetChatOccurrences).not.toHaveBeenCalled();
		expect(isGroupCircleOver(result.current)).toBe(true);
	});
});
