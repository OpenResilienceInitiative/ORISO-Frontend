import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { LiveChatDeletionWindowNote } from './LiveChatDeletionWindowNote';

/**
 * ORISO-Frontend#2974: the sentence under "Chat beenden und Konto löschen"
 * for a live-chat guest. It names when the counsellor stops reading.
 */
const meta = {
	component: LiveChatDeletionWindowNote,
	args: {
		windowMs: 48 * 60 * 60 * 1000,
		now: Date.parse('2026-12-11T10:00:00Z')
	}
} satisfies Meta<typeof LiveChatDeletionWindowNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FortyEightHours: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByText(/13\.12\./)).toBeVisible();
	}
};
