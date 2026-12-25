import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';

import { QueueExpiredNotice } from './QueueExpiredNotice';

/**
 * The first screen after a guest was too long inactive in the live-chat
 * queue (Staging demo, Dec 2026). Shown only when the sign-out sent the guest
 * here with `?notice=liveChatInactive`; an ordinary visit shows nothing.
 */
const meta = {
	title: 'Components/AnonymousChat/QueueExpiredNotice',
	component: QueueExpiredNotice,
	tags: ['autodocs']
} satisfies Meta<typeof QueueExpiredNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OrdinaryVisit: Story = {
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
