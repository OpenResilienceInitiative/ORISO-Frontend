import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, screen, waitFor } from 'storybook/test';
import { RestoreRefusedDialog } from './RestoreRefusedDialog';

/**
 * ORISO-Frontend#2974, ADR-049 D3: the server refused "Wiederherstellen"
 * with 409. Only the advice seeker can undo their own deletion, and a
 * deleted account cannot be restored by anyone.
 */
const meta = {
	component: RestoreRefusedDialog,
	args: { reason: 'SESSION_DELETION_PENDING', onClose: fn() }
} satisfies Meta<typeof RestoreRefusedDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DeletionPending: Story = {
	play: async ({ userEvent, args }) => {
		const dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(dialog).toBeVisible());
		await userEvent.click(screen.getByTestId('restore-refused-ok'));
		await expect(args.onClose).toHaveBeenCalledOnce();
	}
};

export const AccountDeleted: Story = {
	args: { reason: 'ACCOUNT_DELETED' },
	play: async () => {
		const dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(dialog).toBeVisible());
	}
};

export const AccountDeletedPhoneDark: Story = {
	args: { reason: 'ACCOUNT_DELETED' },
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};
