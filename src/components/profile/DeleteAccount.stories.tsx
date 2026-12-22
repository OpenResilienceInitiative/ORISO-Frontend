import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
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
					'Advice seekers only; counsellor accounts never show this card. Deletion needs the account password.'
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
	return waitFor(() => {
		const overlay = document.querySelector<HTMLElement>(
			'.deleteAccount__overlay'
		);
		if (!overlay) throw new Error('Confirmation did not open');
		return overlay;
	});
};

/** First button confirms, the second one cancels. */
const actions = (dialog: HTMLElement) =>
	Array.from(
		dialog.querySelectorAll<HTMLButtonElement>('button.button__item')
	);

const confirmWithPassword = async (dialog: HTMLElement) => {
	// Obvious placeholder: no real password in a story.
	await userEvent.type(
		dialog.querySelector<HTMLInputElement>('#passwordInput')!,
		'placeholder-password'
	);
	await userEvent.click(actions(dialog)[0]);
};

export const Card: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('button')).toBeVisible();
	}
};

export const Confirmation: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await expect(actions(dialog)[0]).toBeDisabled();
	}
};

export const Busy: Story = {
	decorators: [withAnsweredRequests('DELETE', neverAnswered)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await confirmWithPassword(dialog);
		await waitFor(() => expect(actions(dialog)[0]).toBeDisabled());
	}
};

export const WrongPassword: Story = {
	decorators: [withAnsweredRequests('DELETE', badRequest)],
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await confirmWithPassword(dialog);
		await waitFor(() =>
			expect(
				dialog.querySelector('.deleteAccount__warning')
			).toBeVisible()
		);
	}
};

export const Cancelled: Story = {
	play: async ({ canvasElement }) => {
		const dialog = await openDialog(canvasElement);
		await userEvent.click(actions(dialog)[1]);
		await waitFor(() =>
			expect(document.querySelector('.deleteAccount__overlay')).toBeNull()
		);
	}
};
