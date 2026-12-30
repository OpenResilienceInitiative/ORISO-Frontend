import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, userEvent } from 'storybook/test';
import { AiImageConsentDialog } from './AiImageConsentDialog';
import { phone390Globals } from '../message/messageStoryShell';

/**
 * #2976: the notice before the first picture in a room with the AI image
 * check on. Built on the canonical `M3Dialog` (bottom sheet on the phone).
 * Confirm stores the consent for this room and sends; cancel sends nothing.
 */
const meta = {
	component: AiImageConsentDialog,
	parameters: { layout: 'fullscreen' },
	args: { open: true, onConfirm: fn(), onCancel: fn() }
} satisfies Meta<typeof AiImageConsentDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Notice: Story = {
	args: { bottomSheet: false },
	play: async ({ args }) => {
		const dialog = await screen.findByRole('dialog');
		await expect(dialog).toHaveTextContent(
			'Bilder werden vor dem Anzeigen automatisch von einer KI (Mistral, EU) geprüft.'
		);
		await userEvent.click(
			screen.getByRole('button', { name: 'Zustimmen und senden' })
		);
		await expect(args.onConfirm).toHaveBeenCalledTimes(1);
	}
};

/** Forwarding a picture: the notice names the chats it goes to. */
export const NoticeForward: Story = {
	args: { bottomSheet: false, forwardTo: 'Team Nord, Interna' },
	play: async () => {
		await expect(await screen.findByRole('dialog')).toHaveTextContent(
			'Team Nord, Interna'
		);
	}
};

export const NoticeCancel: Story = {
	args: { bottomSheet: false },
	play: async ({ args }) => {
		await screen.findByRole('dialog');
		await userEvent.click(
			screen.getByRole('button', { name: 'Abbrechen' })
		);
		await expect(args.onCancel).toHaveBeenCalled();
		await expect(args.onConfirm).not.toHaveBeenCalled();
	}
};

export const NoticePhone: Story = {
	args: { bottomSheet: true },
	globals: phone390Globals,
	play: async () => {
		await expect(await screen.findByRole('dialog')).toBeVisible();
	}
};

/** The consent is being stored: the confirm action waits. */
export const NoticeSaving: Story = {
	args: { bottomSheet: false, busy: true },
	play: async () => {
		await screen.findByRole('dialog');
		await expect(
			screen.getByRole('button', { name: /Zustimmen und senden/ })
		).toBeDisabled();
	}
};
