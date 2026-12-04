/**
 * Hover/focus/pressed contrast guard for every button variant.
 *
 * Dev v2.0.18 (2026-12-01): "Nochmal starten" on the Rundgänge card turned
 * light pink with a white label on hover in dark (1.4:1). axe only checks
 * the resting state, so each story forces every state with
 * `.storybook/stateContrast.ts` and asserts the label against the fill it
 * sits on: 4.5:1 for text, 3:1 for icon-only buttons (WCAG 1.4.3 / 1.4.11).
 */
import * as React from 'react';
import { Button as MuiButton, IconButton } from '@mui/material';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Button, BUTTON_TYPES, type ButtonItem } from './Button';
import { ReactComponent as AddIcon } from '../../resources/img/icons/add.svg';
import {
	forceState,
	inkContrast,
	type PseudoState
} from '../../../.storybook/stateContrast';

const STATES: Array<PseudoState | 'rest'> = [
	'rest',
	'hover',
	'focus-visible',
	'active'
];

// `transparent` is left out: it only hosts the call header icons, which
// paint their own disc and glyph (--oriso-call-*, CallHeaderIcons.tsx).
const SMALL_ICON_FILLS: ButtonItem['smallIconBackgroundColor'][] = [
	'green',
	'red',
	'grey',
	'alternate',
	'secondary'
];

const Gallery = () => (
	<div
		style={{
			display: 'flex',
			flexWrap: 'wrap',
			gap: 16,
			padding: 24,
			background: 'var(--m3-surface-container-low)'
		}}
	>
		{[
			BUTTON_TYPES.PRIMARY,
			BUTTON_TYPES.SECONDARY,
			BUTTON_TYPES.TERTIARY,
			BUTTON_TYPES.LINK
		].map((type) => (
			<Button
				key={type}
				item={{ type, label: `${type.toLowerCase()} button` }}
				buttonHandle={() => {}}
				testingAttribute={`state-${type}`}
			/>
		))}
		{SMALL_ICON_FILLS.map((fill) => (
			<Button
				key={fill}
				item={{
					type: BUTTON_TYPES.SMALL_ICON,
					smallIconBackgroundColor: fill,
					title: `small icon ${fill}`,
					icon: <AddIcon aria-hidden="true" />
				}}
				buttonHandle={() => {}}
				testingAttribute={`state-small-${fill}`}
			/>
		))}
		<MuiButton variant="contained" data-cy="state-mui-contained">
			contained
		</MuiButton>
		<MuiButton variant="outlined" data-cy="state-mui-outlined">
			outlined
		</MuiButton>
		<MuiButton variant="text" data-cy="state-mui-text">
			text
		</MuiButton>
		<IconButton aria-label="mui icon" data-cy="state-mui-icon">
			<AddIcon aria-hidden="true" width={24} height={24} />
		</IconButton>
	</div>
);

const meta = {
	title: 'FORMS/Button/State contrast',
	component: Gallery,
	parameters: {
		docs: {
			description: {
				component:
					'Every button variant in rest, hover, focus and pressed. The play function forces each state and fails below 4.5:1 (text) or 3:1 (icon only).'
			}
		}
	},
	play: async ({ canvasElement }) => {
		const failures: string[] = [];
		const buttons = Array.from(
			canvasElement.querySelectorAll<HTMLElement>('[data-cy^="state-"]')
		);
		expect(buttons.length).toBeGreaterThan(10);
		for (const button of buttons) {
			const iconOnly = (button.textContent ?? '').trim() === '';
			const min = iconOnly ? 3 : 4.5;
			for (const state of STATES) {
				const undo =
					state === 'rest' ? () => {} : forceState(button, state);
				const { ink, fill, ratio } = inkContrast(button);
				undo();
				if (ratio < min)
					failures.push(
						`${button.dataset.cy} ${state}: ${ink} on ${fill} = ${ratio.toFixed(2)}:1 (< ${min})`
					);
			}
		}
		await expect(failures).toEqual([]);
	}
} satisfies Meta<typeof Gallery>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Light: Story = { globals: { scheme: 'light' } };
export const Dark: Story = { globals: { scheme: 'dark' } };
export const DarkHighContrast: Story = {
	globals: { scheme: 'dark', contrast: 'high' }
};
export const LightHighContrast: Story = {
	globals: { scheme: 'light', contrast: 'high' }
};
/** A pale Träger colour: filled buttons carry dark ink. */
export const LightPaleTraeger: Story = {
	globals: { scheme: 'light' },
	parameters: { orisoSeed: '#b4ddee' }
};
export const DarkPaleTraeger: Story = {
	globals: { scheme: 'dark' },
	parameters: { orisoSeed: '#b4ddee' }
};
