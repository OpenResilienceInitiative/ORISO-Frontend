import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { resolveColour } from '../../../.storybook/outlineAssertions';
import {
	KeyboardShortcutsProvider,
	useKeyboardShortcuts
} from '../../features/keyboard-shortcuts/context/KeyboardShortcutsProvider';
import type { Platform } from '../../features/keyboard-shortcuts/types';
import { ShortcutHelpDialog } from '../../features/keyboard-shortcuts/components/ShortcutHelpDialog';

const HelpTrigger = () => {
	const { openHelp } = useKeyboardShortcuts();
	return (
		<>
			<button type="button" onClick={openHelp}>
				Tastaturkürzel
			</button>
			<ShortcutHelpDialog />
		</>
	);
};

const meta = {
	component: ShortcutHelpDialog,
	globals: { locale: 'de' },
	render: ({ platform }: { platform: Platform }) => (
		<KeyboardShortcutsProvider platformOverride={platform}>
			<HelpTrigger />
		</KeyboardShortcutsProvider>
	)
} satisfies Meta<{ platform: Platform }>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DesktopWindows: Story = {
	args: { platform: 'windows' },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Tastaturkürzel' })
		);
		await expect(await canvas.findByRole('dialog')).toBeVisible();
		await expect(canvas.getByText('Alt+Umschalt+S')).toBeVisible();
		const shortcuts = canvas.getByRole('region', {
			name: 'Tastaturkürzel'
		});
		await userEvent.tab();
		await expect(shortcuts).toHaveFocus();
		const focusRing = getComputedStyle(shortcuts);
		await expect(focusRing.outlineWidth).toBe('2px');
		await expect(focusRing.outlineColor).toBe(
			resolveColour('var(--m3-primary)', shortcuts)
		);
		await expect(
			canvas.getByText('Supervision', { exact: true })
		).toBeVisible();
	}
};

export const DesktopMac: Story = {
	args: { platform: 'mac' },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Tastaturkürzel' })
		);
		await expect(await canvas.findByRole('dialog')).toBeVisible();
		await expect(canvas.getByText('⌃⌥S')).toBeVisible();
	}
};

export const Phone: Story = {
	args: { platform: 'unknown' },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Tastaturkürzel' })
		);
		await expect(await canvas.findByRole('dialog')).toBeVisible();
		await expect(
			canvas.queryByText('Alt+Umschalt+S')
		).not.toBeInTheDocument();
	}
};
