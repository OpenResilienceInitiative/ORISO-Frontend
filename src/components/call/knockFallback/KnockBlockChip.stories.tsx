import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn } from 'storybook/test';
import { KnockBlockChip } from './KnockBlockChip';
import {
	desktop1440Globals,
	phone390Globals
} from '../../message/messageStoryShell';

/**
 * B14 (Frank, 8 Dec 2026): the counsellor chose "Störungen verhindern" when
 * declining a knock. The conversation says until when knocking is blocked,
 * and "Aufheben" lifts it early.
 */
const meta = {
	component: KnockBlockChip,
	args: { until: '14:30', onLift: fn() }
} satisfies Meta<typeof KnockBlockChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Blocked: Story = {
	globals: desktop1440Globals,
	play: async ({ canvas, userEvent, args }) => {
		await expect(
			canvas.getByText('Anklopfen gesperrt bis 14:30')
		).toBeVisible();
		await userEvent.click(canvas.getByRole('button', { name: 'Aufheben' }));
		await expect(args.onLift).toHaveBeenCalledTimes(1);
	}
};

export const Lifting: Story = {
	globals: desktop1440Globals,
	args: { busy: true },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByRole('button', { name: 'Aufheben' })
		).toBeDisabled();
	}
};

export const BlockedPhone: Story = {
	...Blocked,
	globals: phone390Globals
};
