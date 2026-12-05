// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { FETCH_ERRORS } from '../../api/fetchData';
import type { CalendarEntry } from './calendarModel';
import { GroupAppointmentJoinDialog } from './GroupAppointmentJoinDialog';

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('focus-trap-react', () => ({
	default: ({ children }: { children: React.ReactNode }) => <>{children}</>
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'en' }
	})
}));

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

/** Running now: the advice seeker accepted and comes before the room is open. */
const running = (): CalendarEntry => ({
	id: 'g1',
	type: 'appointment',
	kind: 'video',
	start: new Date(Date.now() - 5 * 60_000).toISOString(),
	end: new Date(Date.now() + 55 * 60_000).toISOString(),
	ownerId: 'seeker',
	group: { invited: true, confirmed: true }
});

const join = () => screen.getByTestId('calendar-group-join');

describe('GroupAppointmentJoinDialog (UserService#1845)', () => {
	it('never joins without consent', () => {
		const onJoin = vi.fn();
		render(
			<GroupAppointmentJoinDialog
				entry={running()}
				onJoin={onJoin}
				onOpen={vi.fn()}
				onClose={vi.fn()}
			/>
		);
		fireEvent.click(join());
		expect(onJoin).not.toHaveBeenCalled();
		expect(
			screen.getByText('calendar.groupAppointment.join.missing')
		).toBeTruthy();
	});

	it("has one close button, the dialog's own", () => {
		render(
			<GroupAppointmentJoinDialog
				entry={running()}
				onJoin={vi.fn()}
				onOpen={vi.fn()}
				onClose={vi.fn()}
			/>
		);
		expect(
			screen
				.getAllByRole('button')
				.map((b) => b.getAttribute('aria-label') ?? b.textContent)
		).toEqual(['app.close', 'calendar.groupAppointment.join.button']);
	});

	it('lets an advice seeker wait until the counsellor opened the room', async () => {
		vi.useFakeTimers();
		const room = { matrixRoomId: '!room:oriso', chatId: 77 };
		const onJoin = vi
			.fn()
			.mockRejectedValueOnce(new Error(FETCH_ERRORS.CONFLICT))
			.mockResolvedValueOnce(room);
		const onOpen = vi.fn();
		render(
			<GroupAppointmentJoinDialog
				entry={running()}
				onJoin={onJoin}
				onOpen={onOpen}
				onClose={vi.fn()}
				retryMs={1000}
			/>
		);
		fireEvent.click(screen.getByRole('checkbox'));
		await act(async () => {
			fireEvent.click(join());
		});
		expect(
			screen.getByText('calendar.groupAppointment.join.waiting')
		).toBeTruthy();
		expect(onOpen).not.toHaveBeenCalled();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1000);
		});
		expect(onJoin).toHaveBeenCalledTimes(2);
		expect(onOpen).toHaveBeenCalledWith(room);
	});
});
