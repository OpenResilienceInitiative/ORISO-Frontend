import type { StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import timelineMeta from './TimelinePrototype.stories';
import {
	drawnOpacity,
	faintIcons,
	illegibleLabels
} from '../../call/__storybook__/legibleText';

/**
 * FE#1134: the selected conversation card, measured as rendered in every
 * colour mode. Its next appointment turns into a filled split button there
 * ("Di 8. Dez 14:30–15:30"); in dark mode a hard-coded light-pink label sat
 * on the light salmon fill and all but vanished. Every label must reach
 * 4.5:1 and every icon 3:1 against what is really behind it, so a fill and
 * an ink from different roles fail here, whichever stylesheet set them.
 */
const meta = {
	...timelineMeta,
	title: 'Components/Session/List/Timeline prototype/Selected card contrast'
};
export default meta;
type Story = StoryObj<typeof meta>;

const selectedCardReads: Story['play'] = async ({ canvasElement }) => {
	const row = () =>
		[
			...canvasElement.querySelectorAll<HTMLElement>(
				'[data-cy="timeline-past"] .tlp__row'
			)
		].find((candidate) => candidate.textContent?.includes('Elternrunde'));
	await waitFor(() => expect(row()).toBeDefined());
	await userEvent.click(
		row()!.querySelector<HTMLElement>('.sessionsListItem__content')!
	);
	// Selected: the appointment becomes the filled (primary) split button.
	await waitFor(() =>
		expect(
			row()!.querySelector(
				'[data-cy="session-card-appointment"] .splitButton--primary'
			)
		).not.toBeNull()
	);
	const card = row()!;
	await waitFor(() => expect(drawnOpacity(card)).toBe(1));
	// Selecting fades the card's fill in; measure once it has settled. A
	// wrong ink never settles, so it still fails after the timeout.
	await waitFor(() => expect(illegibleLabels(card)).toEqual([]), {
		timeout: 3000
	});
	await waitFor(() => expect(faintIcons(card)).toEqual([]), {
		timeout: 3000
	});
};

const mode = (
	scheme: 'light' | 'dark',
	contrast: 'standard' | 'high',
	seed?: string
): Story => ({
	globals: { viewport: { value: 'desktop1280' }, scheme, contrast },
	parameters: {
		...timelineMeta.parameters,
		...(seed ? { orisoSeed: seed } : {})
	},
	play: selectedCardReads
});

export const Light = mode('light', 'standard');
export const Dark = mode('dark', 'standard');
export const LightHighContrast = mode('light', 'high');
export const DarkHighContrast = mode('dark', 'high');
/** A light Träger colour: its fill needs a dark ink, not the red brand's. */
export const YellowDark = mode('dark', 'standard', '#f9a825');
export const YellowLight = mode('light', 'standard', '#f9a825');
