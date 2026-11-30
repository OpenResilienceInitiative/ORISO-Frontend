import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import MicIcon from '@mui/icons-material/Mic';
import {
	PracticeCallStartCard,
	type PracticeCallStartKind
} from '../../practice/practiceCallStart';
import {
	AudioCallHeaderIcon,
	VideoCallHeaderIcon
} from '../call/CallHeaderIcons';

/**
 * The card a practice run shows instead of a real call or recording (P0
 * Übungen, FE#2545). It carries the glyph of the button that opened it.
 */
const meta = {
	title: 'Organisms/PracticeCallStartCard',
	component: PracticeCallStartCard,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Practice only: pressing video, phone or microphone in a practice run opens this card instead of a call or a recording. Nothing is dialled, recorded or sent. The hero icon is the same glyph as the button pressed. The **Sandbox** story lets you press the three buttons yourself.'
			}
		}
	},
	args: {
		open: true,
		kind: 'video',
		onClose: () => undefined,
		callerName: 'Bea Beraterin',
		otherSideName: 'Robin (Übung)'
	}
} satisfies Meta<typeof PracticeCallStartCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Video: Story = { args: { kind: 'video' } };
export const Audio: Story = { args: { kind: 'audio' } };
export const VoiceMessage: Story = {
	name: 'Voice message',
	args: { kind: 'voice' }
};

const TRIGGERS: {
	kind: PracticeCallStartKind;
	label: string;
	icon: React.ReactNode;
}[] = [
	{ kind: 'video', label: 'Videoanruf', icon: <VideoCallHeaderIcon /> },
	{ kind: 'audio', label: 'Anruf', icon: <AudioCallHeaderIcon /> },
	{ kind: 'voice', label: 'Sprachnachricht', icon: <MicIcon /> }
];

const Sandbox = () => {
	const [kind, setKind] = useState<PracticeCallStartKind | null>(null);
	return (
		<div style={{ display: 'flex', gap: 16, padding: 24 }}>
			{TRIGGERS.map((trigger) => (
				<button
					key={trigger.kind}
					type="button"
					aria-label={trigger.label}
					onClick={() => setKind(trigger.kind)}
					style={{
						border: 0,
						background: 'transparent',
						cursor: 'pointer',
						padding: 4,
						color: 'var(--m3-on-surface-variant, #4c555f)'
					}}
				>
					{trigger.icon}
				</button>
			))}
			<PracticeCallStartCard
				kind={kind ?? 'video'}
				open={kind !== null}
				onClose={() => setKind(null)}
				callerName="Bea Beraterin"
				otherSideName="Robin (Übung)"
			/>
		</div>
	);
};

export const InteractiveSandbox: Story = {
	name: 'Sandbox · press the buttons',
	render: () => <Sandbox />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const page = within(document.body);
		for (const { label } of TRIGGERS) {
			await userEvent.click(canvas.getByRole('button', { name: label }));
			const dialog = await page.findByRole('dialog');
			await expect(
				dialog.querySelector('.m3Dialog__heroIcon svg')
			).toBeTruthy();
			await userEvent.click(
				page.getByTestId('practice-call-start-close')
			);
			// The sheet fades out; the page behind is inert until it has gone.
			await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());
		}
	}
};

/** Frank 2026-11-30: the card's info button opens the other side's phone. */
export const VideoWithPreview: Story = {
	name: 'Video · how the supervisor sees it',
	args: { kind: 'video' },
	play: async () => {
		const page = within(document.body);
		await userEvent.click(
			await page.findByTestId('practice-preview-toggle')
		);
		await expect(
			await page.findByTestId('practice-other-side-preview')
		).toBeTruthy();
	}
};
