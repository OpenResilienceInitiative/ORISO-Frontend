import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, waitFor, within } from 'storybook/test';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import ApartmentRoundedIcon from '@mui/icons-material/ApartmentRounded';
import {
	effectiveBackground,
	wcagContrast
} from '../../../utils/theme/wcagContrast';
import { getRegistrationTopicIcon } from '../registrationDesign/registrationDesign';
import {
	RegistrationSelectionChip,
	RegistrationSelectionChips
} from './RegistrationSelectionChips';

const noop = () => {};

const picks: RegistrationSelectionChip[] = [
	{
		key: 'topic',
		label: 'Allgemeine Sozialberatung',
		icon: getRegistrationTopicIcon({
			slug: 'general-social-counselling',
			internalIdentifier: ''
		}),
		onDelete: noop,
		deleteAriaLabel: 'Allgemeine Sozialberatung entfernen'
	},
	{
		key: 'zipcode',
		label: '10178',
		iconNode: <PlaceRoundedIcon />,
		fixed: true,
		onDelete: noop,
		deleteAriaLabel: '10178 entfernen'
	},
	{
		key: 'agency',
		label: 'Beratungsstelle Westhafen',
		iconNode: <ApartmentRoundedIcon />,
		onDelete: noop,
		deleteAriaLabel: 'Beratungsstelle Westhafen entfernen'
	}
];

/**
 * The "Ausgewählt" chips of the registration flow: one component for the
 * mobile header row and the desktop/tablet footer bar (#2833). The chips use
 * scheme tokens only; the stories below assert AA contrast for label and
 * icons in light and dark at every contrast level.
 */
const meta = {
	title: 'Entry flows/Postcode counselling/Selection chips',
	component: RegistrationSelectionChips,
	tags: ['autodocs'],
	args: {
		chips: picks,
		placement: 'footer',
		selectedPrefix: 'Ausgewählt',
		emptyLabel: 'Noch nichts ausgewählt'
	},
	decorators: [
		(Story) => (
			<Box
				sx={{
					p: 2,
					maxWidth: 560,
					bgcolor: 'var(--m3-surface, #fcf9f9)'
				}}
			>
				<Story />
			</Box>
		)
	]
} satisfies Meta<typeof RegistrationSelectionChips>;

export default meta;
type Story = StoryObj<typeof meta>;

const assertChipContrast =
	(scheme: 'light' | 'dark', contrast: string): NonNullable<Story['play']> =>
	async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() => {
			const root = canvasElement.ownerDocument.documentElement;
			expect(root.dataset.orisoPersonalScheme ?? 'light').toBe(scheme);
			for (const { label } of picks) {
				const chip = canvas.getByTitle(label);
				const text = chip.querySelector(
					'.MuiChip-label'
				) as HTMLElement;
				const background = effectiveBackground(chip);
				expect(
					wcagContrast(getComputedStyle(text).color, background),
					`${label} label (${scheme}/${contrast})`
				).toBeGreaterThanOrEqual(4.5);
				chip.querySelectorAll<SVGElement>(
					'.MuiChip-icon, .MuiChip-deleteIcon'
				).forEach((icon) =>
					expect(
						wcagContrast(getComputedStyle(icon).color, background),
						`${label} icon (${scheme}/${contrast})`
					).toBeGreaterThanOrEqual(3)
				);
			}
		});
	};

export const Footer: Story = {
	name: 'Footer · Hell',
	play: assertChipContrast('light', 'standard')
};

export const FooterDark: Story = {
	name: 'Footer · Dunkel',
	globals: { scheme: 'dark' },
	play: assertChipContrast('dark', 'standard')
};

export const FooterDarkMedium: Story = {
	name: 'Footer · Dunkel und Mittel',
	globals: { scheme: 'dark', contrast: 'medium' },
	play: assertChipContrast('dark', 'medium')
};

export const FooterDarkHigh: Story = {
	name: 'Footer · Dunkel und Hoch',
	globals: { scheme: 'dark', contrast: 'high' },
	play: assertChipContrast('dark', 'high')
};

export const FooterLightHigh: Story = {
	name: 'Footer · Hell und Hoch',
	globals: { contrast: 'high' },
	play: assertChipContrast('light', 'high')
};

export const HeaderDark: Story = {
	name: 'Mobile Kopfzeile · Dunkel',
	args: { placement: 'header', selectedPrefix: '' },
	globals: { scheme: 'dark', viewport: { value: 'phone375' } },
	play: assertChipContrast('dark', 'standard')
};

export const Empty: Story = {
	name: 'Footer · leer',
	args: { chips: [] }
};
