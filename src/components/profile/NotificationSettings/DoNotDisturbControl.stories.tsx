import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { DoNotDisturbControlView } from './DoNotDisturbControl';

/**
 * W11 / L-W1: the options are the profile pills of "Anzeige" (#2558, MUI
 * toggle buttons with a check on the chosen one), never bare browser buttons.
 */
const meta: Meta<typeof DoNotDisturbControlView> = {
	title: 'Profile/DoNotDisturbControl',
	component: DoNotDisturbControlView,
	args: { onSelect: () => {} }
};
export default meta;
type Story = StoryObj<typeof DoNotDisturbControlView>;

export const Off: Story = {
	args: { dndUntil: null },
	play: async ({ canvasElement }) => {
		const pressed = within(canvasElement)
			.getAllByRole('button')
			.filter((button) => button.getAttribute('aria-pressed') === 'true');
		await expect(pressed).toHaveLength(1);
	}
};

export const Active: Story = {
	name: 'Active (until +1h)',
	args: { dndUntil: new Date(Date.now() + 3600_000).toISOString() }
};

export const ActiveEightHours: Story = {
	name: 'Active (8 hours chosen)',
	args: (() => {
		const until = new Date(Date.now() + 8 * 3600_000).toISOString();
		return { dndUntil: until, choice: { option: '8h', until } };
	})()
};
