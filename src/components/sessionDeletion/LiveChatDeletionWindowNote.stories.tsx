import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LiveChatDeletionWindowNote } from './LiveChatDeletionWindowNote';

/**
 * ORISO-Frontend#2974: the sentence under "Chat beenden und Konto löschen"
 * for a live-chat guest. It names how long the counsellor still reads.
 */
const meta = {
	component: LiveChatDeletionWindowNote,
	args: {
		windowMs: 48 * 60 * 60 * 1000
	}
} satisfies Meta<typeof LiveChatDeletionWindowNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FortyEightHours: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByText(/48/)).toBeVisible();
	}
};
