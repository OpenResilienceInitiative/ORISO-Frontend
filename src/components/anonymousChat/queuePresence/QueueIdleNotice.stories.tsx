import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';

import { QueueIdleNotice } from './QueueIdleNotice';

/**
 * The waiting page's notice (Staging demo, Dec 2026): "Sind Sie noch da?"
 * after 2:30 without activity on the visible page, inactive after 3:00 (12
 * of the 15 minutes left), and active again once the guest is back. Its one
 * action switches the sounds off or on.
 */
const meta = {
	title: 'Components/AnonymousChat/QueueIdleNotice',
	component: QueueIdleNotice,
	tags: ['autodocs'],
	args: {
		notice: 'ping',
		minutesLeft: 12,
		muted: false,
		onClose: fn(),
		onToggleMute: fn()
	}
} satisfies Meta<typeof QueueIdleNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const StillThere: Story = {
	play: async ({ args, canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expect(await body.findByRole('alert')).toBeTruthy();
		await userEvent.click(
			body.getByRole('button', { name: /Töne aus|Sound off/i })
		);
		await expect(args.onToggleMute).toHaveBeenCalled();
	}
};

export const Inactive: Story = {
	args: { notice: 'inactive' },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expect((await body.findByRole('alert')).textContent).toMatch(
			/12/
		);
	}
};

/** One minute before the access is deleted: in words, read out as an alert (review on #2956). */
export const LastMinute: Story = {
	args: { notice: 'lastMinute' },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expect((await body.findByRole('alert')).textContent).toMatch(
			/minute/i
		);
	}
};

export const BackActive: Story = { args: { notice: 'back' } };

export const SoundsOff: Story = {
	args: { muted: true },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		await expect(
			await body.findByRole('button', { name: /Töne an|Sound on/i })
		).toBeTruthy();
	}
};

export const Hidden: Story = {
	args: { notice: null },
	play: async ({ canvasElement }) => {
		await expect(canvasElement.textContent).toBe('');
	}
};
