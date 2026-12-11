/**
 * Call glass (#2908, ORISO-ElementCall#250): the proof page from
 * ORISO-ElementCall (`harness/callGlass.html`) with every floating call
 * surface in every look, next to this app's own glass surface, the
 * minimised call. The rules are on the docs page (`CallGlass.mdx`).
 */
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { HarnessFrame } from '../../../.storybook/callHarness';

interface GlassArgs {
	phone: boolean;
}

const meta: Meta<GlassArgs> = {
	title: 'Call/Glass',
	parameters: { layout: 'fullscreen' },
	argTypes: {
		phone: {
			control: 'boolean',
			description: 'The surfaces at 390 px, as on a phone'
		}
	},
	args: { phone: false }
};
export default meta;
type Story = StoryObj<GlassArgs>;

/**
 * Element Call's surfaces (bar, menus, sheets, waiting line, speaker band,
 * view rail) in standard, light, dark, medium and high contrast. Without the
 * built pages it says how to add them instead of showing a broken frame.
 */
export const ProofPage: Story = {
	render: ({ phone }) => (
		<HarnessFrame
			page="callGlass"
			query={phone ? 'mobile=1' : undefined}
			title="Call glass proof page"
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		// Either the frame or the note, never an empty story.
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'iframe[title="Call glass proof page"]'
				) ?? canvas.queryByText(/not part of this Storybook build/)
			).toBeTruthy()
		);
	}
};
