import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, waitFor } from 'storybook/test';
import { DeleteAccount } from './DeleteAccount';

/**
 * ORISO-Frontend#2974 (Frank): "Konto löschen" in "Mein Profil". The only
 * deletion that asks for the password. The dialog names the window the
 * counsellor keeps reading for, and a result dialog follows.
 */
const meta = {
	component: DeleteAccount
} satisfies Meta<typeof DeleteAccount>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Answers `DELETE /service/users/account` with `status`. */
const stubAccountDeletion = (status: number) => () => {
	const previous = globalThis.fetch;
	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
		String(input instanceof Request ? input.url : input).endsWith(
			'/service/users/account'
		) &&
		(
			init?.method ?? (input instanceof Request ? input.method : 'GET')
		).toUpperCase() === 'DELETE'
			? new Response(null, { status })
			: previous(input, init);
	return () => {
		globalThis.fetch = previous;
	};
};

export const Confirm: Story = {
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(canvas.getByRole('button'));
		const dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(dialog).toBeVisible());
		await expect(
			screen.getByTestId('delete-account-confirm')
		).toBeDisabled();
	}
};

export const WrongPassword: Story = {
	beforeEach: stubAccountDeletion(400),
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(screen.getByRole('button'));
		const password = await screen.findByLabelText(/passw/i);
		await userEvent.type(password, 'not-my-password');
		await userEvent.click(screen.getByTestId('delete-account-confirm'));
		await waitFor(() =>
			expect(screen.getByLabelText(/passw/i)).toHaveAttribute(
				'aria-invalid',
				'true'
			)
		);
	}
};

export const Deleted: Story = {
	beforeEach: stubAccountDeletion(200),
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(screen.getByRole('button'));
		await userEvent.type(await screen.findByLabelText(/passw/i), 'secret');
		await userEvent.click(screen.getByTestId('delete-account-confirm'));
		const done = await screen.findByTestId('delete-account-done-dialog');
		await waitFor(() => expect(done).toBeVisible());
	}
};

export const ConfirmPhoneDark: Story = {
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' },
	play: async ({ canvas, userEvent }) => {
		await userEvent.click(screen.getByRole('button'));
		const dialog = await screen.findByRole('dialog');
		await waitFor(() => expect(dialog).toBeVisible());
	}
};
