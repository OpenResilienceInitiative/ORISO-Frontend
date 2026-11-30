import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { OtherSidePreview } from '../../practice/preview/OtherSidePreview';

/**
 * The other side's phone (P0 Übungen): what the supervisor sees when a
 * practising counsellor calls or sends a voice message. Real, props-only views
 * with invented data; no service, no request. Inside the phone only the demo
 * buttons react.
 */
const meta = {
	title: 'Organisms/PracticeOtherSidePreview',
	component: OtherSidePreview,
	parameters: {
		layout: 'centered',
		docs: {
			description: {
				component:
					'Isolated container for the practice call card. Plays the other side step by step (play/pause, 1×/2×). Answer, decline and hang up work on the phone; everything else on the screen is inert.'
			}
		}
	},
	args: {
		kind: 'video',
		callerName: 'Bea Beraterin',
		otherSideName: 'Robin (Übung)'
	}
} satisfies Meta<typeof OtherSidePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const VideoCall: Story = {
	name: 'Video call · supervisor phone',
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		// Rings after the idle step and names the caller.
		await waitFor(
			() =>
				expect(
					canvasElement.querySelector('.incoming-call-card')
				).toBeTruthy(),
			{ timeout: 4000 }
		);
		await expect(
			canvas.getByText('Bea Beraterin', { selector: 'h2' })
		).toBeTruthy();
		await userEvent.click(
			canvasElement.querySelector('.call-fab--answer') as HTMLElement
		);
		await expect(
			canvasElement.querySelector('.practicePreview__stage')
		).toBeTruthy();
	}
};

export const AudioCall: Story = {
	name: 'Audio call · supervisor phone',
	args: { kind: 'audio' }
};

export const VoiceMessage: Story = {
	name: 'Voice message · supervisor phone',
	args: { kind: 'voice' }
};

export const Paused: Story = {
	name: 'Paused at the start (step by hand)',
	args: { autoplay: false }
};
