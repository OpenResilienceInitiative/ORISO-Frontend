// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const navigate = vi.hoisted(() => vi.fn());
const logout = vi.hoisted(() => vi.fn());
const dialogProps = vi.hoisted(() => ({ current: null as any }));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }));
vi.mock('../logout/logout', () => ({ logout }));
vi.mock('../m3Dialog/M3Dialog', () => ({
	M3Dialog: (props: any) => {
		dialogProps.current = props;
		return (
			<div role="alertdialog" aria-label={props.title}>
				<p>{props.description}</p>
				{props.children}
				{props.actions.map((action: any) => (
					<button
						key={action.label}
						onClick={action.onClick}
						disabled={action.disabled}
					>
						{action.label}
					</button>
				))}
			</div>
		);
	}
}));

const { LiveChatEndedDialog } = await import('./LiveChatEndedDialog');

afterEach(() => {
	cleanup();
	navigate.mockReset();
	logout.mockReset();
	dialogProps.current = null;
});

describe('the guest whose live chat ended', () => {
	it('is told that the counsellor ended it and when it is deleted', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);

		const dialog = screen.getByRole('alertdialog', {
			name: 'liveChat.ended.title'
		});
		expect(dialog.textContent).toContain('liveChat.ended.byCounsellor');
		expect(dialog.textContent).toContain('liveChat.ended.deletionNotice');
	});

	it('gets a neutral sentence when it is not known who ended it', () => {
		render(<LiveChatEndedDialog endedBy={null} />);
		expect(screen.getByRole('alertdialog').textContent).toContain(
			'liveChat.ended.description'
		);
	});

	it('cannot close the dialog without choosing', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);
		expect(dialogProps.current.closable).toBe(false);
		dialogProps.current.onClose();
		expect(screen.getByRole('alertdialog')).toBeTruthy();
	});

	it('continues with the same user name by registering, on the same topic', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" topicId={12} />);
		fireEvent.click(screen.getByText('liveChat.ended.continue'));
		expect(navigate).toHaveBeenCalledWith('/live-chat/convert', {
			state: { topicId: 12 }
		});
		expect(logout).not.toHaveBeenCalled();
	});

	it('deletes the access only after a second, explicit step', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);

		fireEvent.click(screen.getByText('liveChat.ended.delete'));
		expect(logout).not.toHaveBeenCalled();
		expect(
			screen.getByText('liveChat.ended.deleteConfirmText')
		).toBeTruthy();

		// Changing one's mind goes back to both choices.
		fireEvent.click(screen.getByText('liveChat.ended.deleteBack'));
		expect(screen.getByText('liveChat.ended.continue')).toBeTruthy();

		fireEvent.click(screen.getByText('liveChat.ended.delete'));
		fireEvent.click(screen.getByText('liveChat.ended.deleteConfirm'));
		expect(logout).toHaveBeenCalledTimes(1);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('can try again when deleting failed (code review, Dec 2026)', async () => {
		logout.mockRejectedValueOnce(new Error('offline'));
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);
		fireEvent.click(screen.getByText('liveChat.ended.delete'));
		fireEvent.click(screen.getByText('liveChat.ended.deleteConfirm'));
		await waitFor(() =>
			expect(
				screen
					.getByText('liveChat.ended.deleteConfirm')
					.hasAttribute('disabled')
			).toBe(false)
		);
	});
});
