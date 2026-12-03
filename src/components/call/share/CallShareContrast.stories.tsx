import type { StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import shareMeta from './CallShare.stories';
import { drawnOpacity, illegibleLabels } from '../__storybook__/legibleText';

/**
 * FE#1134: the share popover over a running call, measured as rendered for
 * light and dark Träger colours. Every label — "Gast wählt" on its tonal
 * button, "Kopieren", "Auflegen" on the hang-up — must read against what is
 * really behind it.
 */
const meta = {
	...shareMeta,
	title: 'Components/Call/Share call by link/Contrast'
};
export default meta;
type Story = StoryObj<typeof meta>;

const everyLabelReads: Story['play'] = async ({ canvasElement }) => {
	const body = canvasElement.ownerDocument.body;
	const panel = await within(body).findByRole('dialog', {
		name: 'Anruf teilen'
	});
	// Measure once the enter fade is over: mid-fade every label counts as
	// faded and nothing would be checked.
	await waitFor(() => expect(drawnOpacity(panel)).toBe(1));
	await expect(within(body).getByText('Gast wählt')).toBeVisible();
	await expect(illegibleLabels(body)).toEqual([]);
};

const seeded = (seed: string | undefined, scheme: 'light' | 'dark'): Story => ({
	globals: { viewport: { value: 'desktop1280' }, scheme },
	parameters: {
		...shareMeta.parameters,
		...(seed ? { orisoSeed: seed } : {})
	},
	play: everyLabelReads
});

export const YellowLight = seeded('#f9a825', 'light');
export const YellowDark = seeded('#f9a825', 'dark');
export const DefaultDark = seeded(undefined, 'dark');
export const BlueLight = seeded('#1565c0', 'light');
