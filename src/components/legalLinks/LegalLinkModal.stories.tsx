import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { LegalLinkModal } from './LegalLinkModal';

/** ORISO-Admin#698: the platform operator's note on public pages. */
const meta = {
	title: 'Login/Legal link dialog',
	component: LegalLinkModal,
	args: {
		scope: 'platform',
		title: 'Impressum',
		rawLabel: 'login.legal.infoText.impressum',
		url: '/impressum',
		onClose: fn()
	}
} satisfies Meta<typeof LegalLinkModal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Answers the platform note request of this story only. */
const answerNoteWith = (answer: () => Promise<Response>) => () => {
	const delegate = globalThis.fetch;
	globalThis.fetch = (input, init) => {
		const url = input instanceof Request ? input.url : String(input);
		return url.includes('/public/platform/legal-note')
			? answer()
			: delegate(input, init);
	};
	return () => {
		globalThis.fetch = delegate;
	};
};

const note = {
	imprint: {
		de: 'Diese Plattform betreibt der Beispielverein e. V.\nMusterstraße 1\n12345 Musterstadt\n\nVertreten durch den Vorstand.',
		en: 'This platform is run by Beispielverein e. V.\nMusterstraße 1\n12345 Musterstadt\n\nRepresented by the board.'
	}
};

export const MaintainedMultiline: Story = {
	beforeEach: answerNoteWith(async () => Response.json(note)),
	play: async () => {
		const paragraph = await screen.findByText(/Beispielverein/);
		// The dialog fades in.
		await waitFor(() => expect(paragraph).toBeVisible());
	}
};

export const Loading: Story = {
	beforeEach: answerNoteWith(() => new Promise<Response>(() => {})),
	play: async () => {
		await expect(
			await screen.findByTestId('legal-loading')
		).toBeInTheDocument();
	}
};
