import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';

import { LiveChatEndedDialog } from './LiveChatEndedDialog';
import { phone375Globals } from '../message/messageStoryShell';

/**
 * The guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo). Whoever ended it, the guest sees it at once, the composer
 * behind the dialog is locked, and the dialog cannot be closed without a
 * choice:
 *
 * - **Mit meinem Benutzernamen weitermachen**: the conversion page, which
 *   keeps the rolled user name for a lasting account.
 * - **Zugang löschen**: two steps, because an anonymous account has no
 *   e-mail and no recovery.
 */
const meta = {
	title: 'Components/Dialog/LiveChatEndedDialog',
	component: LiveChatEndedDialog,
	tags: ['autodocs'],
	parameters: { layout: 'fullscreen' },
	args: { endedBy: 'CONSULTANT' }
} satisfies Meta<typeof LiveChatEndedDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EndedByTheCounsellor: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		// No way out but a choice.
		await expect(
			within(dialog).queryByRole('button', { name: /schließen|close/i })
		).toBeNull();
		await expect(
			within(dialog).getByRole('button', {
				name: /Benutzernamen|user name/i
			})
		).toBeTruthy();
	}
};

export const ConfirmDeletingTheAccess: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		await userEvent.click(
			within(dialog).getByRole('button', {
				name: /Zugang löschen|Delete access/i
			})
		);
		await expect(
			within(dialog).getByRole('button', { name: /Endgültig|for good/i })
		).toBeTruthy();
	}
};

export const EndedWithoutKnowingWho: Story = { args: { endedBy: null } };

export const OnAPhone: Story = { globals: phone375Globals };
