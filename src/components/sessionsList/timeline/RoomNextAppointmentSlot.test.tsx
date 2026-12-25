// @vitest-environment oriso-jsdom
/**
 * #2787: the room header of a group shows its next date. A circle that is due
 * but not opened yet started before now and must stay there until it ends.
 */
import * as React from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { ActiveSessionContext, UserDataContext } from '../../../globalState';
import { RoomNextAppointmentSlot } from './RoomNextAppointmentSlot';
import type { FutureEntry } from './timelineModel';

const { occurrences } = vi.hoisted(() => ({ occurrences: vi.fn() }));
vi.mock('../../../api/apiGetChatOccurrences', () => ({
	apiGetChatOccurrences: occurrences
}));
vi.mock('./useAppointmentActions', () => ({
	useAppointmentActions: () => vi.fn()
}));
vi.mock('./AppointmentSplitButton', () => ({
	RoomNextAppointment: ({ entry }: { entry?: FutureEntry }) => (
		<div data-testid="room-next">{entry ? entry.key : 'none'}</div>
	)
}));

const occurrence = (occurrenceIndex: number, start: Date) => ({
	seriesId: 4,
	occurrenceIndex,
	originalStart: start.toISOString(),
	start: start.toISOString(),
	duration: 60,
	modality: 'VIDEO'
});

const renderSlot = () =>
	render(
		<UserDataContext.Provider
			value={{ userData: { userId: 'c1', userRoles: [] } } as never}
		>
			<ActiveSessionContext.Provider
				value={
					{
						activeSession: {
							isGroup: true,
							rid: '!room:x',
							item: {
								id: 4,
								repeatCount: 3,
								topic: 'Kreis',
								matrixRoomId: '!room:x'
							}
						}
					} as never
				}
			>
				<RoomNextAppointmentSlot />
			</ActiveSessionContext.Provider>
		</UserDataContext.Provider>
	);

afterEach(() => {
	cleanup();
	occurrences.mockReset();
});

describe('RoomNextAppointmentSlot', () => {
	it('shows a due circle that started minutes ago, read from one day back (#2787)', async () => {
		const now = Date.now();
		const series = [
			occurrence(0, new Date(now - 24 * 60 * 60 * 1000 + 60 * 1000)),
			occurrence(1, new Date(now - 5 * 60 * 1000)),
			occurrence(2, new Date(now + 24 * 60 * 60 * 1000))
		];
		// The server keeps only occurrences that start inside the window.
		occurrences.mockImplementation(
			(_id: number, from: string, _to: string, limit: number) =>
				Promise.resolve(
					series.filter((o) => o.start >= from).slice(0, limit)
				)
		);
		renderSlot();
		await waitFor(() =>
			expect(screen.getByTestId('room-next').textContent).toBe('occ-4-1')
		);
		const [, from, , limit] = occurrences.mock.calls[0];
		// The slot read its clock before this line did.
		expect(new Date(from).getTime()).toBeLessThanOrEqual(
			Date.now() - 24 * 60 * 60 * 1000
		);
		expect(limit).toBeGreaterThanOrEqual(3);
	});

	it('skips dates that are over and shows the next one (#2787)', async () => {
		const now = Date.now();
		occurrences.mockResolvedValue([
			occurrence(0, new Date(now - 20 * 60 * 60 * 1000)),
			occurrence(1, new Date(now + 2 * 60 * 60 * 1000))
		]);
		renderSlot();
		await waitFor(() =>
			expect(screen.getByTestId('room-next').textContent).toBe('occ-4-1')
		);
	});
});
