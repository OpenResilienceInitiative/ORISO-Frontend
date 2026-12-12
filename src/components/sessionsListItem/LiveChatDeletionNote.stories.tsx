import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { LiveChatDeletionNote } from './LiveChatDeletionNote';
import './sessionsListItem.styles.scss';

/**
 * A live chat on the counsellor's archive tab (Dec 2026): it ended or the
 * counsellor archived it, it stays readable there, and the card says by when
 * the server removes it (`liveChatDeletionDate`, at the latest 48 hours).
 */
const meta = {
	title: 'Components/SessionsListItem/LiveChatDeletionNote',
	component: LiveChatDeletionNote,
	tags: ['autodocs'],
	args: { deletionDate: '2026-12-06T14:00:00Z' }
} satisfies Meta<typeof LiveChatDeletionNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithDeletionDate: Story = {
	play: async ({ canvasElement }) => {
		await within(canvasElement).findByText(/06/);
	}
};

export const WithoutDeletionDate: Story = {
	args: { deletionDate: undefined },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
