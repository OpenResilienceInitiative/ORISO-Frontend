import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, within } from 'storybook/test';

import { QueueBackNotice } from './QueueBackNotice';

/**
 * A guest back on the waiting page after having been inactive (Staging demo,
 * Dec 2026): active again, and the place in the queue was held.
 */
const meta = {
	title: 'Components/AnonymousChat/QueueBackNotice',
	component: QueueBackNotice,
	tags: ['autodocs'],
	args: { open: true, onClose: fn() }
} satisfies Meta<typeof QueueBackNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BackActive: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expect(await body.findByRole('alert')).toBeTruthy();
	}
};

export const Hidden: Story = {
	args: { open: false },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
