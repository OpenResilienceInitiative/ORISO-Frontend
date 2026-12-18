// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	fireEvent,
	waitFor,
	cleanup,
	render,
	screen
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { ModeratorReturnNotice } from './ModeratorReturnNotice';
import { CircleCallNotice } from './CircleCallNotice';
import { apiCallState } from '../../api/apiCallState';
vi.mock('../../api/apiCallState', () => ({ apiCallState: vi.fn() }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, args?: { seconds: number }) =>
			args?.seconds ? String(args.seconds) : key
	})
}));
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});
it('shows only remaining time in the call and clears the notice on moderator return', async () => {
	vi.useFakeTimers();
	const active = {
		callId: 'circle',
		roomRef: 'source',
		callRoomId: 'media',
		callType: 'video',
		state: 'running',
		participants: []
	} as const;
	vi.mocked(apiCallState)
		.mockResolvedValueOnce({
			...active,
			participants: [],
			moderatorReconnectDeadline: Date.now() + 42000
		})
		.mockResolvedValue({ ...active, participants: [] });
	await act(async () => {
		render(
			<CircleCallNotice
				callId="circle"
				sourceRoomId="source"
				callRoomId="media"
			/>
		);
	});
	expect(screen.getByText('42')).toBeTruthy();
	expect(screen.queryByText('calls.group.resumeCircle')).toBeNull();
	await act(async () => vi.advanceTimersByTimeAsync(1000));
	expect(screen.getByText('41')).toBeTruthy();
	await act(async () => vi.advanceTimersByTimeAsync(4000));
	expect(screen.queryByText('calls.group.moderatorAbsent')).toBeNull();
});
const click = (name: string) =>
	fireEvent.click(screen.getByRole('button', { name: 'calls.' + name }));

it('keeps the call on cancellation, locks duplicate confirms and allows retry after failure', async () => {
	const end = vi
		.fn()
		.mockRejectedValueOnce(new Error())
		.mockResolvedValue(true);
	const join = vi.fn();
	render(
		<ModeratorReturnNotice
			deadline={Date.now() + 60000}
			onEnd={end}
			onReturn={join}
		/>
	);
	click('group.endCircle');
	click('knock.declineCancel');
	expect(end).not.toHaveBeenCalled();
	click('group.endCircle');
	click('group.endCircleConfirm');
	click('group.endCircleConfirm');
	expect(end).toHaveBeenCalledTimes(1);
	await screen.findByRole('alert');
	click('group.endCircleConfirm');
	await waitFor(() => expect(screen.queryByRole('region')).toBeNull());
	expect(end).toHaveBeenCalledTimes(2);
	expect(join).not.toHaveBeenCalled();
});
it('does not expose moderator actions to participants', () => {
	render(
		<ModeratorReturnNotice
			inCall
			deadline={Date.now() + 60000}
			onReturn={vi.fn()}
			onEnd={vi.fn()}
		/>
	);
	expect(screen.getAllByRole('button')).toHaveLength(1);
	expect(screen.queryByRole('region')).toBeNull();
});
it('names the knock card and keeps both return modes and closing accessible', () => {
	render(
		<ModeratorReturnNotice
			deadline={Date.now() + 60000}
			title="Circle"
			onReturn={vi.fn()}
			onEnd={vi.fn()}
		/>
	);
	expect(
		screen.getByRole('heading', { name: 'calls.group.resumeCircle' })
	).toBeTruthy();
	for (const action of ['returnVideo', 'returnAudio', 'endCircle']) {
		expect(
			screen
				.getByRole('button', { name: 'calls.group.' + action })
				.getAttribute('title')
		).toBe('calls.group.' + action);
	}
});
