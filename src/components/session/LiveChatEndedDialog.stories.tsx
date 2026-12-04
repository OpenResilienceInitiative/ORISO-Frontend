import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { LiveChatEndedDialog } from './LiveChatEndedDialog';
import { phone375Globals } from '../message/messageStoryShell';

/**
 * The guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo). Whoever ended it, the guest's account went with it: the
 * dialog says it is deleted, removed for good after 48 hours, and archived
 * with the counsellor. It cannot be closed; the one way on is to sign out.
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
		// No way out but signing out.
		await expect(within(dialog).getAllByRole('button')).toHaveLength(1);
		await expect(
			within(dialog).getByRole('button', { name: /Abmelden|Sign out/i })
		).toBeTruthy();
		await expect(dialog.textContent).toMatch(/48/);
	}
};

export const DeletedByTheGuest: Story = {
	args: { endedBy: 'ADVICE_SEEKER' },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		await expect(dialog.textContent).toMatch(
			/Konto ist gelöscht|account is deleted/i
		);
	}
};

export const EndedWithoutKnowingWho: Story = { args: { endedBy: null } };

export const OnAPhone: Story = { globals: phone375Globals };
