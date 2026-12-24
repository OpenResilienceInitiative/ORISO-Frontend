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
const location = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('react-router-dom', async (importOriginal) => ({
	...(await importOriginal<typeof import('react-router-dom')>()),
	useNavigate: () => navigate,
	useLocation: () => ({ ...location })
}));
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

	it('keeps the failure visible on 404: the chat may still be running', async () => {
		// The server answers 404 for a running chat of another tenant, so
		// 404 must not close the dialog as if the chat had ended.
		finish.mockRejectedValue(new Error('NO_MATCH'));
		render(<LiveChatLeaveDialog />);
		await walkAway();

		fireEvent.click(screen.getByText('liveChat.leave.end'));

		await waitFor(() =>
			expect(screen.getByText('liveChat.leave.finishFailed')).toBeTruthy()
		);
		expect(screen.queryByRole('alertdialog')).not.toBeNull();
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

describe('the conversation reloads after accepting (#3106)', () => {
	const goTo = (path: string) => {
		window.history.replaceState(null, '', path);
		location.pathname = path;
	};
	afterEach(() => goTo('/'));

	it('asks only once the counsellor opens another page', async () => {
		goTo('/sessions/consultant/sessionPreview/session/7');
		const view = render(<LiveChatLeaveDialog />);
		await walkAway();
		expect(screen.queryByRole('alertdialog')).toBeNull();

		// Accepted: the same chat under its room address.
		goTo('/sessions/consultant/sessionView/!room:oriso.test/7');
		view.rerender(<LiveChatLeaveDialog />);
		expect(screen.queryByRole('alertdialog')).toBeNull();

		goTo('/sessions/consultant/sessionPreview');
		view.rerender(<LiveChatLeaveDialog />);
		expect(screen.getByRole('alertdialog')).toBeTruthy();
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
