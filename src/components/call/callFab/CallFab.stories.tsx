import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { CallFab } from './CallFab';

const meta = {
	title: 'Call and notices/Handset button',
	component: CallFab,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Der eine runde Hörer für jede Anruf-Entscheidung (FE#2926). Schwarzer Hörer: annehmen, einlassen, erneut anklopfen. Pinker aufgelegter Hörer: ablehnen, nicht mehr warten. Die Worte sind Name und Tooltip. Regeln: „Design principles/Call moments“.'
			}
		}
	},
	args: { onClick: fn() }
} satisfies Meta<typeof CallFab>;

export default meta;
type Story = StoryObj<typeof meta>;

const Pair = ({ size }: { size?: 'compact' | 'large' }) => (
	<div
		style={{
			display: 'flex',
			gap: 24,
			padding: 24,
			borderRadius: 24,
			background: 'var(--m3-surface-container-high, #eae7e8)'
		}}
	>
		<CallFab kind="hangup" label="Ablehnen" size={size} />
		<CallFab kind="answer" label="Einlassen" size={size} />
	</div>
);

/** Card size (44px): knock notice, waiting card, phone sheet. */
export const CompactPair: Story = {
	args: { kind: 'answer', label: 'Einlassen' },
	render: () => <Pair />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole('button', { name: 'Ablehnen' })
		).toBeVisible();
		await expect(
			canvas.getByRole('button', { name: 'Einlassen' })
		).toBeVisible();
	}
};

/** Call-stage size (56px): the ringing call, the guest waiting bar. */
export const LargePair: Story = {
	args: { kind: 'answer', label: 'Einlassen' },
	render: () => <Pair size="large" />
};

/** The same two buttons in the dark scheme: tokens only, no own colours. */
export const DarkScheme: Story = {
	args: { kind: 'answer', label: 'Einlassen' },
	globals: { scheme: 'dark' },
	render: () => <Pair />
};

/** Busy: the click is ignored, focus stays on the button. */
export const BusyKeepsFocus: Story = {
	args: { kind: 'answer', label: 'Einlassen', busy: true },
	play: async ({ canvasElement, args }) => {
		const button = within(canvasElement).getByRole('button', {
			name: 'Einlassen'
		});
		await userEvent.tab();
		await expect(button).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(args.onClick).not.toHaveBeenCalled();
		await expect(button).toHaveAttribute('aria-disabled', 'true');
	}
};

/** Keyboard: Tab reaches it, Enter decides. */
export const DecideFromTheKeyboard: Story = {
	args: { kind: 'hangup', label: 'Nicht mehr warten' },
	play: async ({ canvasElement, args }) => {
		await userEvent.tab();
		await expect(
			within(canvasElement).getByRole('button', {
				name: 'Nicht mehr warten'
			})
		).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect(args.onClick).toHaveBeenCalledTimes(1);
	}
};
