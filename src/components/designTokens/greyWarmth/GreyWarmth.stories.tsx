import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import {
	computeOrisoPalette,
	type OrisoSchemeName
} from '../../../utils/theme/orisoScheme';
import { wcagContrast } from '../../../utils/theme/wcagContrast';
import { GreyWarmthSpecimen, greyWarmthLabel } from './GreyWarmthSpecimen';

const SEED = '#a5000a';
const VALUES = [-12, 0, 12];

/** Ink/fill pairs the specimen draws; each must stay at WCAG AA. */
const PAIRS: Array<[string, string]> = [
	['--m3-on-surface', '--m3-surface'],
	['--m3-on-surface-variant', '--m3-surface'],
	['--m3-on-surface', '--m3-surface-container-low'],
	['--m3-on-surface-variant', '--m3-surface-container-low'],
	['--m3-on-surface', '--m3-surface-container-high'],
	['--m3-on-surface-variant', '--m3-surface-container-high']
];

const meta = {
	title: 'Design System/Grey warmth',
	component: GreyWarmthSpecimen,
	args: { values: VALUES, seed: SEED, scheme: 'light' },
	parameters: {
		layout: 'fullscreen',
		// The specimen exists to show the contrast holds, so axe checks it.
		a11y: {
			options: { rules: { 'color-contrast': { enabled: true } } }
		},
		docs: {
			description: {
				component: [
					'**Grautonwärme per Träger** (ORISO-Frontend#2926 decision C, spec ORISO-Admin#1374). `theming.greyWarmth` is an integer −12…+12; unset keeps today’s palette bit for bit.',
					'',
					'Surfaces (`--m3-surface*`) take HCT hue 50 (warm red-orange) for +w or hue 250.5 (today’s cool blue) for −w, chroma |w|. Lines and secondary text (`--m3-outline*`, `--m3-on-surface-variant`) take the opposite hue with chroma 4 (|w| = 1) to 8 (|w| = 12). 0 is plain grey. Preview: `/theme-demo?themePreviewPrimary=a5000a&themePreviewWarmth=12`.'
				].join('\n')
			}
		}
	},
	render: (args, { globals }) => (
		<GreyWarmthSpecimen
			{...args}
			scheme={globals.scheme === 'dark' ? 'dark' : 'light'}
		/>
	)
} satisfies Meta<typeof GreyWarmthSpecimen>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectPanels = async (
	canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
	scheme: OrisoSchemeName
) => {
	const surfaces = new Set<string>();
	const rendered = new Set<string>();
	for (const value of VALUES) {
		const tokens = computeOrisoPalette(
			{ primary: SEED, greyWarmth: value },
			scheme
		).tokens;
		const panel = canvas.getByRole('region', {
			name: `Grautonwärme ${greyWarmthLabel(value)}`
		});
		// The panel really paints with its warmth's surface, not the page's.
		rendered.add(getComputedStyle(panel).backgroundColor);
		for (const [ink, fill] of PAIRS) {
			await expect(
				wcagContrast(tokens[ink], tokens[fill])
			).toBeGreaterThanOrEqual(4.5);
		}
		surfaces.add(tokens['--m3-surface']);
	}
	// Each warmth gives its own surface grey.
	await expect(surfaces.size).toBe(VALUES.length);
	await expect(rendered.size).toBe(VALUES.length);
};

/** −12, 0 and +12 side by side on the light scheme. */
export const Light: Story = {
	globals: { scheme: 'light' },
	play: async ({ canvas }) => expectPanels(canvas, 'light')
};

/** The same three values on the dark scheme. */
export const Dark: Story = {
	globals: { scheme: 'dark' },
	play: async ({ canvas }) => expectPanels(canvas, 'dark')
};
