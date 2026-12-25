import type { StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import timelineMeta, { AllFourStates } from './callTimelineEvent.stories';
import {
	illegibleIcons,
	illegibleLabels
} from '../call/__storybook__/legibleText';

/**
 * The call event in the timeline, measured as rendered (call audit,
 * FE#2618): the running-call card was painted a fixed light beige with a
 * green dot, so in the dark scheme its light text sat on light paper
 * (1.1:1). The card is a surface container now; every label must reach
 * 4.5:1 and every icon 3:1 in a light Träger colour and in the dark scheme.
 */
const meta = {
	...timelineMeta,
	id: 'chat-call-event-in-the-timeline-contrast',
	title: 'Chat/System messages/Call events/Contrast'
};
export default meta;
type Story = StoryObj<typeof meta>;

const seeded = (seed: string | undefined, scheme: 'light' | 'dark'): Story => ({
	...(AllFourStates as Story),
	globals: { scheme },
	parameters: {
		...AllFourStates.parameters,
		...(seed ? { orisoSeed: seed } : {})
	},
	play: async ({ canvasElement }) => {
		const body = canvasElement.ownerDocument.body;
		await expect(
			within(body).getAllByText('Videokonferenz läuft')[0]
		).toBeVisible();
		await expect(illegibleLabels(body)).toEqual([]);
		await expect(illegibleIcons(body)).toEqual([]);
	}
});

export const YellowLight = seeded('#f9a825', 'light');
export const DefaultDark = seeded(undefined, 'dark');
