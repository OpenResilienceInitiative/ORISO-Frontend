import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { LiveChatDeletionNote } from './LiveChatDeletionNote';
import './sessionsListItem.styles.scss';

/**
 * A finished live chat on the counsellor's archive tab (Staging demo, Dec
 * 2026): it went there by itself, read-only, and the card says by when the
 * server deletes it.
 */
const meta = {
	title: 'Components/SessionsListItem/LiveChatDeletionNote',
	component: LiveChatDeletionNote,
	tags: ['autodocs'],
	args: { endedAtSeconds: Date.UTC(2026, 11, 3, 10, 0) / 1000 }
} satisfies Meta<typeof LiveChatDeletionNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithEndTime: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(/05/);
	}
};

export const WithoutEndTime: Story = {
	args: { endedAtSeconds: undefined },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
