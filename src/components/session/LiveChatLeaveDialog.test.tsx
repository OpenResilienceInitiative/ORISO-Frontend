// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const navigate = vi.hoisted(() => vi.fn());
const finish = vi.hoisted(() => vi.fn());
const emit = vi.hoisted(() => vi.fn());
const openNext = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { name?: string }) =>
			options?.name ? `${key}:${options.name}` : key
	})
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../../api/apiFinishAnonymousConversation', () => ({
	apiFinishAnonymousConversation: finish
}));
vi.mock('../../services/messageEventEmitter', () => ({
	messageEventEmitter: { emit }
}));
vi.mock('./nextLiveChat', () => ({ openNextAwakeLiveChat: openNext }));
vi.mock('../m3Dialog/M3Dialog', () => ({
	M3Dialog: ({ title, description, actions, children }: any) => (
		<div role="alertdialog" aria-label={title}>
			<p>{description}</p>
			{children}
			{actions.map((action: any) => (
				<button
					key={action.label}
					onClick={action.onClick}
					disabled={action.disabled}
				>
					{action.label}
				</button>
			))}
		</div>
	)
}));

const { LiveChatLeaveDialog } = await import('./LiveChatLeaveDialog');
const {
	enterRunningLiveChat,
	leaveRunningLiveChat,
	resetLiveChatLeaveForTests
} = await import('./liveChatLeave');

const walkAway = async () => {
	enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
	leaveRunningLiveChat(7);
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 5));
	});
};

afterEach(() => {
	cleanup();
	resetLiveChatLeaveForTests();
	navigate.mockReset();
	finish.mockReset();
	emit.mockReset();
	openNext.mockReset();
});

describe('the counsellor left a running live chat', () => {
	it('asks what should happen to it, naming the guest', async () => {
		render(<LiveChatLeaveDialog />);
		expect(screen.queryByRole('alertdialog')).toBeNull();

		await walkAway();

		expect(
			screen.getByRole('alertdialog', {
				name: 'liveChat.leave.title:Fuchs'
			})
		).toBeTruthy();
		expect(screen.getByText('liveChat.leave.endAndNext')).toBeTruthy();
		expect(screen.getByText('liveChat.leave.end')).toBeTruthy();
		expect(screen.getByText('liveChat.leave.keep')).toBeTruthy();
	});

	it('keeps the chat running without asking the server', async () => {
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.keep'));

		expect(screen.queryByRole('alertdialog')).toBeNull();
		expect(finish).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it('ends the chat and takes it off the list', async () => {
		finish.mockResolvedValue(undefined);
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.end'));

		await waitFor(() =>
			expect(screen.queryByRole('alertdialog')).toBeNull()
		);
		expect(finish).toHaveBeenCalledWith(7);
		expect(emit).toHaveBeenCalledWith(
			expect.objectContaining({ refreshSessionList: true, sessionId: 7 })
		);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('ends the chat and opens the next awake guest', async () => {
		finish.mockResolvedValue(undefined);
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.endAndNext'));

		await waitFor(() => expect(openNext).toHaveBeenCalledWith(navigate));
		expect(finish).toHaveBeenCalledWith(7);
	});

	it('counts a chat the guest already ended as ended', async () => {
		finish.mockRejectedValue(new Error('CONFLICT'));
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.end'));

		await waitFor(() =>
			expect(screen.queryByRole('alertdialog')).toBeNull()
		);
	});

	it('counts a chat the server no longer has (404) as ended (Frank, 04.12.2026)', async () => {
		// Session 625 on Dev: finish, supervisors and appointments all
		// answered 404, and the dialog kept saying it could not end the chat.
		finish.mockRejectedValue(new Error('NO_MATCH'));
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.end'));

		await waitFor(() =>
			expect(screen.queryByRole('alertdialog')).toBeNull()
		);
		expect(screen.queryByText('liveChat.leave.finishFailed')).toBeNull();
	});

	it('stays open with a message when the chat could not be ended', async () => {
		finish.mockRejectedValue(new Error('CATCH_ALL'));
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.endAndNext'));

		expect(
			await screen.findByText('liveChat.leave.finishFailed')
		).toBeTruthy();
		expect(screen.getByRole('alertdialog')).toBeTruthy();
		expect(navigate).not.toHaveBeenCalled();
	});
});

describe('while an end is running', () => {
	it('a second leave does not take over the dialog (code review, Dec 2026)', async () => {
		let resolveFinish: () => void = () => undefined;
		finish.mockReturnValue(
			new Promise<void>((resolve) => {
				resolveFinish = resolve;
			})
		);
		render(<LiveChatLeaveDialog />);
		await walkAway();
		fireEvent.click(screen.getByText('liveChat.leave.end'));

		enterRunningLiveChat({ sessionId: 8, name: 'Igel' });
		leaveRunningLiveChat(8);
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 5));
		});
		expect(
			screen.getByRole('alertdialog', {
				name: 'liveChat.leave.title:Fuchs'
			})
		).toBeTruthy();
		expect(
			screen.getByText('liveChat.leave.end').hasAttribute('disabled')
		).toBe(true);

		await act(async () => {
			resolveFinish();
		});
		await waitFor(() =>
			expect(screen.queryByRole('alertdialog')).toBeNull()
		);
		expect(finish).toHaveBeenCalledTimes(1);
	});
});
