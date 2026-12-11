import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PerspectivePreviewDialog } from '../../practice/preview/PerspectivePreviewDialog';
import { PERSPECTIVE_SCENES } from '../../practice/preview/perspectiveScenes';

/**
 * The house dialog in its perspective variant (P0 Übungen): a demo phone with
 * "how the other side sees it" on the left, the perspective, the steps and a
 * player on the right. Reusable: a tour step (`perspective` on the step) or a
 * practice card opens it on demand. Add a scene in `perspectiveScenes.tsx`.
 */
const meta = {
	title: 'Components/Dialog/PerspectivePreviewDialog',
	component: PerspectivePreviewDialog,
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					"Variant of the house M3 dialog for showing another person's view. The phone holds the app's real, props-only views with invented data, so everything can be tapped and nothing leaves the browser. The step's demo button pulses and the panel says what to try. Change `scene` for another perspective and `names` for other people."
			}
		}
	},
	argTypes: {
		scene: {
			control: 'select',
			// One id, or several of one perspective (see SupervisorAllScenes).
			options: Object.keys(PERSPECTIVE_SCENES)
		}
	},
	args: {
		open: true,
		scene: 'supervisor-video-call',
		onClose: () => undefined,
		names: {
			counsellor: 'Bea Beraterin',
			supervisor: 'Robin Beispiel',
			asker: 'Sam Muster'
		}
	}
} satisfies Meta<typeof PerspectivePreviewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SupervisorVideoCall: Story = {
	name: 'Supervisor · video call',
	play: async () => {
		const page = within(document.body);
		const dialog = await page.findByTestId('perspective-preview-dialog');
		// Rings after the first step and names the caller.
		await waitFor(
			() =>
				expect(
					dialog.querySelector('.incoming-call-card')
				).toBeTruthy(),
			{ timeout: 5000 }
		);
		await expect(
			within(dialog).getByRole('heading', { name: 'Bea Beraterin' })
		).toBeTruthy();
		await userEvent.click(
			dialog.querySelector('.call-fab-button--answer') as HTMLElement
		);
		await expect(
			dialog.querySelector('.practicePreview__stage')
		).toBeTruthy();
	}
};

export const SupervisorAllScenes: Story = {
	name: 'Supervisor · video, audio and voice message to switch',
	args: {
		scene: [
			'supervisor-video-call',
			'supervisor-audio-call',
			'supervisor-voice-message'
		],
		autoplay: false
	},
	play: async () => {
		const page = within(document.body);
		await userEvent.click(
			await page.findByTestId(
				'practice-preview-scene-supervisor-voice-message'
			)
		);
		await expect(
			await page.findByRole('button', {
				name: /Benachrichtigung zeigt Ihre Sprachnachricht/
			})
		).toBeTruthy();
	}
};

export const SupervisorAudioCall: Story = {
	name: 'Supervisor · audio call',
	args: { scene: 'supervisor-audio-call' }
};

export const SupervisorVoiceMessage: Story = {
	name: 'Supervisor · voice message',
	args: { scene: 'supervisor-voice-message' }
};

export const AskerVideoCall: Story = {
	name: 'Advice seeker · video call from the counsellor',
	args: { scene: 'asker-video-call' }
};

export const AskerAppointmentVideo: Story = {
	name: 'Advice seeker · appointment with a video call (3 scenes)',
	args: {
		scene: [
			'asker-appointment-video',
			'asker-appointment-join',
			'asker-appointment-changes'
		],
		autoplay: false
	},
	play: async () => {
		const page = within(document.body);
		await userEvent.click(
			await page.findByRole('button', { name: /Bea Beraterin/ })
		);
		await expect(await page.findByText('Termin vereinbart')).toBeTruthy();
		await userEvent.click(
			await page.findByTestId(
				'practice-preview-scene-asker-appointment-join'
			)
		);
		// The chat's call card; the pennant above has a join button too.
		const thread = await waitFor(() => {
			const element = document.querySelector('.practicePreview__thread');
			if (!element) throw new Error('no thread yet');
			return element as HTMLElement;
		});
		await userEvent.click(
			await within(thread).findByRole('button', { name: 'Beitreten' })
		);
		await expect(
			await page.findByText('Kamera und Mikrofon prüfen')
		).toBeTruthy();
	}
};

export const StepByHand: Story = {
	name: 'Paused: step through by hand',
	args: { autoplay: false },
	play: async () => {
		const page = within(document.body);
		await userEvent.click(
			await page.findByRole('button', {
				name: /Ihr Anruf kommt an/
			})
		);
		await expect(
			document.querySelector('.practicePhone .incoming-call-card')
		).toBeTruthy();
	}
};
