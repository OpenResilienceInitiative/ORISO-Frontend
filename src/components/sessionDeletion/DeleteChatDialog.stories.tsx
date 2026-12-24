import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen } from 'storybook/test';
import { DeleteChatDialog } from './DeleteChatDialog';

const DAY = 24 * 60 * 60 * 1000;

/**
 * ORISO-Frontend#2974: a registered advice seeker deletes one chat from the
 * chat menu. No password: the chat waits in the archive for the window and
 * can be undone until then.
 */
const meta = {
	component: DeleteChatDialog,
	args: {
		open: true,
		windowMs: 14 * DAY,
		onConfirm: fn(),
		onCancel: fn()
	}
} satisfies Meta<typeof DeleteChatDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Confirm: Story = {
	play: async ({ userEvent, args }) => {
		const dialog = await screen.findByRole('dialog');
		await expect(dialog).toHaveTextContent(/14/);
		await expect(screen.queryByLabelText(/passw/i)).toBeNull();
		await userEvent.click(screen.getByTestId('delete-chat-confirm'));
		await expect(args.onConfirm).toHaveBeenCalledOnce();
	}
};

export const Cancel: Story = {
	play: async ({ userEvent, args }) => {
		await userEvent.click(await screen.findByTestId('delete-chat-cancel'));
		await expect(args.onCancel).toHaveBeenCalledOnce();
		await expect(args.onConfirm).not.toHaveBeenCalled();
	}
};

/** The window could not be read: neither a time nor an undo is promised. */
export const UnknownWindow: Story = {
	args: { windowMs: null },
	play: async () => {
		await expect(
			await screen.findByTestId('delete-chat-confirm')
		).toBeEnabled();
	}
};

/** The window is still on its way: nothing can be confirmed yet. */
export const LoadingWindow: Story = {
	args: { windowMs: undefined },
	play: async () => {
		await expect(
			await screen.findByTestId('delete-chat-confirm')
		).toBeDisabled();
	}
};

export const Busy: Story = {
	args: { busy: true }
};

export const PhoneDark: Story = {
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

/** #2730: the owner deletes a Gesprächskreis; its dates are cancelled. */
export const Circle: Story = {
	args: { kind: 'circle' },
	play: async ({ userEvent, args }) => {
		const dialog = await screen.findByRole('dialog');
		await expect(dialog).toHaveTextContent(/14/);
		await userEvent.click(screen.getByTestId('delete-chat-confirm'));
		await expect(args.onConfirm).toHaveBeenCalledOnce();
	}
};

export const CirclePhoneDark: Story = {
	args: { kind: 'circle' },
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};
