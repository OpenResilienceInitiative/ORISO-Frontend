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
	const confirm = dialog.getByTestId('delete-account-confirm');
	// Only once the server has named the window.
	await waitFor(() => expect(confirm).toBeEnabled());
	await userEvent.click(confirm);
};

const accepted = () => Promise.resolve(new Response(null, { status: 200 }));

/** What `GET /users/deletion-windows` answers for this story. */
const windows = (body: Record<string, string>) => () =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status: 200,
			headers: { 'Content-Type': 'application/json' }
		})
	);

const immediately = withAnsweredRequests(
	'GET',
	windows({ accountReadWindow: 'PT0S' })
);

export const Card: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('button')).toBeVisible();
	}
};

/** The platform default, 48 hours. */
export const Confirmation: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(
			await dialog.findByText(/48 (Stunden|hours)/)
		).toBeVisible();
		await expect(
			dialog.getByTestId('delete-account-confirm')
		).toBeDisabled();
	}
};

export const ConfirmationPhoneDark: Story = {
	...Confirmation,
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

export const ConfiguredInDays: Story = {
	decorators: [
		withAnsweredRequests('GET', windows({ accountReadWindow: 'P14D' }))
	],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(await dialog.findByText(/14 (Tagen|days)/)).toBeVisible();
	}
};

export const Immediately: Story = {
	decorators: [immediately],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(
			await dialog.findByText(/sofort endgültig|for good at once/)
		).toBeVisible();
	}
};

export const ImmediatelyPhoneDark: Story = {
	...Immediately,
	globals: { viewport: { value: 'phone390' }, scheme: 'dark' }
};

/** The window is still on its way: nothing can be confirmed yet. */
export const PeriodLoading: Story = {
	decorators: [withAnsweredRequests('GET', neverAnswered)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await userEvent.type(
			dialog.getByLabelText(/passw/i),
			'placeholder-password'
		);
		await expect(
			dialog.getByTestId('delete-account-confirm')
		).toBeDisabled();
	}
};

/** A server without `accountReadWindow`: no period and no reading time. */
export const PeriodUnknown: Story = {
	decorators: [withAnsweredRequests('GET', windows({}))],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(
			await dialog.findByText(
				/Chats werden endgültig gelöscht\.|chats will be deleted for good\./
			)
		).toBeVisible();
	}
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

export const DeletedImmediately: Story = {
	decorators: [immediately, withAnsweredRequests('DELETE', accepted)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await dialog.findByText(/sofort endgültig|for good at once/);
		await confirmWithPassword(dialog);
		const done = await screen.findByTestId('delete-account-done-dialog');
		await waitFor(() => expect(done).toBeVisible());
		await expect(
			within(done).getByText(/jetzt vollständig|now being fully/)
		).toBeVisible();
	}
};
