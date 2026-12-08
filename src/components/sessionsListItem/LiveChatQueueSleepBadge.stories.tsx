import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { LiveChatQueueSleepBadge } from './LiveChatQueueSleepBadge';
import './sessionsListItem.styles.scss';

/**
 * A waiting live-chat guest who left the waiting page (Staging demo, Dec
 * 2026). The server calls them asleep after 15 seconds without a sign of
 * life: they keep their place, but "nächste Person" skips them. The badge
 * counts down how long the place is still held.
 */
const meta = {
	title: 'Components/SessionsListItem/LiveChatQueueSleepBadge',
	component: LiveChatQueueSleepBadge,
	tags: ['autodocs'],
	args: { presence: { asleep: true, secondsUntilRemoved: 754 } }
} satisfies Meta<typeof LiveChatQueueSleepBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Asleep: Story = {
	play: async ({ canvasElement }) => {
		// No live region: the countdown changes every second.
		await within(canvasElement).findByText(/12:3\d/);
		await expect(within(canvasElement).queryByRole('status')).toBeNull();
	}
};

export const Awake: Story = {
	args: { presence: { asleep: false, secondsUntilRemoved: 890 } },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
