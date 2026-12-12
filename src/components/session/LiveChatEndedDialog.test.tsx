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

const logout = vi.hoisted(() => vi.fn());
const dialogProps = vi.hoisted(() => ({ current: null as any }));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));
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
	logout.mockReset();
	dialogProps.current = null;
});

/* Product owner, 3 Dec 2026: the guest's account is gone with the chat.
   The dialog only says so — deleted, finally removed after 48 hours,
   archived with the counsellor — and the one way on is to sign out. */
describe('the guest whose live chat ended', () => {
	it('is told that the counsellor ended it and that the account is deleted', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);

		const dialog = screen.getByRole('alertdialog', {
			name: 'liveChat.ended.title'
		});
		expect(dialog.textContent).toContain('liveChat.ended.byCounsellor');
		expect(dialog.textContent).toContain('liveChat.ended.deletionNotice');
	});

	it('is told the account is deleted when they deleted it themselves', () => {
		render(<LiveChatEndedDialog endedBy="ADVICE_SEEKER" />);
		const dialog = screen.getByRole('alertdialog', {
			name: 'liveChat.ended.deletedTitle'
		});
		expect(dialog.textContent).toContain('liveChat.ended.deletedByGuest');
		expect(dialog.textContent).toContain('liveChat.ended.deletionNotice');
	});

	it('gets a neutral sentence when it is not known who ended it', () => {
		render(<LiveChatEndedDialog endedBy={null} />);
		expect(screen.getByRole('alertdialog').textContent).toContain(
			'liveChat.ended.description'
		);
	});

	it('cannot close the dialog without signing out', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);
		expect(dialogProps.current.closable).toBe(false);
		dialogProps.current.onClose();
		expect(screen.getByRole('alertdialog')).toBeTruthy();
	});

	it('offers nothing but signing out', () => {
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);
		expect(
			dialogProps.current.actions.map((action: any) => action.label)
		).toEqual(['liveChat.ended.logout']);

		fireEvent.click(screen.getByText('liveChat.ended.logout'));
		expect(logout).toHaveBeenCalledTimes(1);
		// #1096: forgets the device without the recovery key dialog, which
		// could leave this uncloseable dialog with a dead button.
		expect(logout).toHaveBeenCalledWith(
			true,
			undefined,
			undefined,
			'forget'
		);
	});

	it('can try again when signing out failed (code review, Dec 2026)', async () => {
		logout.mockRejectedValueOnce(new Error('offline'));
		render(<LiveChatEndedDialog endedBy="CONSULTANT" />);
		fireEvent.click(screen.getByText('liveChat.ended.logout'));
		await waitFor(() =>
			expect(
				screen
					.getByText('liveChat.ended.logout')
					.hasAttribute('disabled')
			).toBe(false)
		);
	});
});
