// @vitest-environment oriso-jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { useFutureEntries } from './useFutureEntries';
import {
	appointmentsEpoch,
	forgetKnownAppointments,
	knownSessionAppointments,
	notifyAppointmentsChanged,
	rememberSessionAppointments
} from './conversationAppointments';
import { act, cleanup } from '@testing-library/react';
import type { TimelineSession } from './timelineModel';

const { occurrences, upcoming } = vi.hoisted(() => ({
	occurrences: vi.fn(),
	upcoming: vi.fn(() => Promise.resolve([] as unknown[]))
}));
vi.mock('../../../api/apiGetChatOccurrences', () => ({
	apiGetChatOccurrences: occurrences
}));
vi.mock('../../../api/apiSessionAppointments', () => ({
	apiGetUpcomingAppointments: upcoming
}));

const group = (canConfigure: boolean): TimelineSession => ({
	sessionId: 4,
	title: 'Kreis',
	kind: 'group',
	topic: 'Kreis',
	lastActivity: 0,
	lastMessage: '',
	matrixRoomId: '!room:x',
	canModerate: true,
	canConfigure
});

describe('useFutureEntries', () => {
	it('rebuilds entry permissions when they change, without loading again (#2161)', async () => {
		const start = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
		occurrences.mockResolvedValue([
			{
				seriesId: 4,
				occurrenceIndex: 0,
				originalStart: start,
				start,
				duration: 60,
				modality: 'TEXT'
			}
		]);
		const { result, rerender } = renderHook(
			({ series }) =>
				useFutureEntries({ series, conversations: [], enabled: true }),
			{ initialProps: { series: [group(true)] } }
		);
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		expect(result.current.entries[0].canConfigure).toBe(true);

		rerender({ series: [group(false)] });
		expect(result.current.entries[0].canConfigure).toBe(false);
		expect(occurrences).toHaveBeenCalledTimes(1);
	});

	it('does not record a failed upcoming read as "no appointments" (review)', async () => {
		forgetKnownAppointments();
		const start = new Date(Date.now() + 86400000).toISOString();
		const known = {
			id: 'k',
			sessionId: 7,
			startTime: start,
			endTime: start,
			status: 'SCHEDULED' as const
		};
		rememberSessionAppointments(7, [known], appointmentsEpoch());
		let rejected = false;
		upcoming.mockImplementationOnce(() => {
			rejected = true;
			return Promise.reject(new Error('503'));
		});
		occurrences.mockResolvedValue([]);
		renderHook(() =>
			useFutureEntries({ series: [], conversations: [], enabled: true })
		);
		await waitFor(() => expect(rejected).toBe(true));
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(knownSessionAppointments(7)).toEqual([known]);
		forgetKnownAppointments();
	});

	it('lets a superseded upcoming read not overwrite a newer one (review)', async () => {
		cleanup();
		forgetKnownAppointments();
		upcoming.mockClear();
		const start = new Date(Date.now() + 86400000).toISOString();
		const stale = {
			id: 'old',
			sessionId: 7,
			startTime: start,
			endTime: start,
			status: 'SCHEDULED' as const
		};
		let answerA: (items: unknown[]) => void = () => undefined;
		upcoming.mockImplementationOnce(
			() => new Promise<unknown[]>((resolve) => (answerA = resolve))
		);
		upcoming.mockImplementationOnce(() => Promise.resolve([]));
		occurrences.mockResolvedValue([]);
		renderHook(() =>
			useFutureEntries({ series: [], conversations: [], enabled: true })
		);
		await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(1));
		act(() => notifyAppointmentsChanged());
		await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(2));
		await waitFor(() => expect(knownSessionAppointments(7)).toEqual([]));
		await act(async () => answerA([stale]));
		expect(knownSessionAppointments(7)).toEqual([]);
		forgetKnownAppointments();
	});
	it('keeps a due circle above "Jetzt" until it ends, opened or not (#2787)', async () => {
		const now = Date.now();
		const due = new Date(now - 5 * 60 * 1000).toISOString();
		const over = new Date(now - 2 * 60 * 60 * 1000).toISOString();
		occurrences.mockReset();
		// The server keeps only occurrences that start inside the window.
		occurrences.mockImplementation((_id: number, from: string) =>
			Promise.resolve(
				[
					{ start: over, occurrenceIndex: 0 },
					{ start: due, occurrenceIndex: 1 }
				]
					.filter(({ start }) => start >= from)
					.map(({ start, occurrenceIndex }) => ({
						seriesId: 4,
						occurrenceIndex,
						originalStart: start,
						start,
						duration: 60,
						modality: 'VIDEO'
					}))
			)
		);
		const { result } = renderHook(() =>
			useFutureEntries({
				series: [group(true)],
				conversations: [],
				enabled: true
			})
		);
		await waitFor(() => expect(result.current.entries).toHaveLength(1));
		expect(result.current.entries[0].key).toBe('occ-4-1');
		const from = new Date(occurrences.mock.calls[0][1]).getTime();
		// The hook read its clock before this line did.
		expect(from).toBeLessThanOrEqual(Date.now() - 24 * 60 * 60 * 1000);
	});
});
