import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import {
	badRequest,
	neverAnswered,
	withAnsweredRequests
} from '../../../.storybook/withAnsweredRequests';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import { ReactComponent as ProfileIcon } from '../../resources/img/icons/profil_outline.svg';
import { DeleteAccount } from './DeleteAccount';
import { ProfileCard } from './ProfileCard';
import './profile.styles';

const meta = {
	title: 'Organisms/Settings/Delete account',
	component: DeleteAccount,
	tags: ['autodocs'],
	parameters: {
		docs: {
			description: {
				component:
					'Advice seekers only; counsellor accounts never show this card. Deletion needs the account password. The dialog names the window the counsellor can keep reading for, and a result dialog follows.'
			}
		}
	},
	decorators: [
		(Story) => (
			<ModalProvider>
				<div className="profile" style={{ maxWidth: 560, padding: 16 }}>
					<ProfileCard icon={ProfileIcon}>
						<Story />
					</ProfileCard>
				</div>
			</ModalProvider>
		)
	]
} satisfies Meta<typeof DeleteAccount>;

export default meta;
type Story = StoryObj<typeof meta>;

const openDialog = async (canvasElement: HTMLElement) => {
	await userEvent.click(within(canvasElement).getByRole('button'));
	const dialog = await screen.findByRole('dialog');
	await waitFor(() => expect(dialog).toBeVisible());
	return within(dialog);
};

type Dialog = Awaited<ReturnType<typeof openDialog>>;

const confirmWithPassword = async (dialog: Dialog) => {
	// Obvious placeholder: no real password in a story.
	await userEvent.type(
		dialog.getByLabelText(/passw/i),
		'placeholder-password'
	);
	await userEvent.click(dialog.getByTestId('delete-account-confirm'));
};

const accepted = () => Promise.resolve(new Response(null, { status: 200 }));

export const Card: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('button')).toBeVisible();
	}
};

export const Confirmation: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(
			dialog.getByTestId('delete-account-confirm')
		).toBeDisabled();
	}
};

export const ConfirmationPhoneDark: Story = {
	...Confirmation,
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

export const Busy: Story = {
	decorators: [withAnsweredRequests('DELETE', neverAnswered)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await confirmWithPassword(dialog);
		await waitFor(() =>
			expect(dialog.getByTestId('delete-account-confirm')).toBeDisabled()
		);
	}
};

export const WrongPassword: Story = {
	decorators: [withAnsweredRequests('DELETE', badRequest)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await confirmWithPassword(dialog);
		await waitFor(() =>
			expect(dialog.getByLabelText(/passw/i)).toHaveAttribute(
				'aria-invalid',
				'true'
			)
		);
	}
};

export const Cancelled: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await userEvent.click(
			dialog.getByRole('button', { name: /^(cancel|abbrechen)$/i })
		);
		await waitFor(() =>
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
		);
	}
};

export const Deleted: Story = {
	decorators: [withAnsweredRequests('DELETE', accepted)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await confirmWithPassword(dialog);
		const done = await screen.findByTestId('delete-account-done-dialog');
		await waitFor(() => expect(done).toBeVisible());
	}
};
