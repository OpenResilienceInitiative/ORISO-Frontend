import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor } from 'storybook/test';
import {
	badRequest,
	neverAnswered,
	withAnsweredRequests
} from '../../../.storybook/withAnsweredRequests';
import { UserDataContext } from '../../globalState';
import { ProfileCard } from '../profile/ProfileCard';
import { ReactComponent as ProfileIcon } from '../../resources/img/icons/profil_outline.svg';
import { PasswordReset } from './PasswordReset';
import '../profile/profile.styles';

/** An account with its own recovery key: the change is one password request. */
const userData = {
	userId: 'password-story',
	userName: 'mara',
	grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'],
	chatRecoveryMode: 'RECOVERY_KEY',
	twoFactorAuth: { isEnabled: false, isActive: false }
};

const meta = {
	title: 'Organisms/Settings/Password',
	component: PasswordReset,
	tags: ['autodocs'],
	decorators: [
		(Story) => (
			<UserDataContext.Provider
				value={
					{
						userData,
						reloadUserData: () => Promise.resolve(),
						setUserData: () => undefined
					} as never
				}
			>
				<div className="profile" style={{ maxWidth: 560, padding: 16 }}>
					<ProfileCard icon={ProfileIcon}>
						<Story />
					</ProfileCard>
				</div>
			</UserDataContext.Provider>
		)
	]
} satisfies Meta<typeof PasswordReset>;

export default meta;
type Story = StoryObj<typeof meta>;

const field = (canvasElement: HTMLElement, name: string) =>
	canvasElement.querySelector<HTMLInputElement>(`#passwordReset${name}`)!;

const submit = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLButtonElement>(
		'.passwordReset__submit button'
	)!;

const openForm = async (canvasElement: HTMLElement) => {
	await userEvent.click(
		canvasElement.querySelector<HTMLElement>(
			'[data-testid="password-row"] button'
		)!
	);
	await expect(submit(canvasElement)).toBeDisabled();
};

// Obvious placeholders: no real password in a story.
const fill = async (canvasElement: HTMLElement, repeat: string) => {
	await userEvent.type(field(canvasElement, 'Old'), 'Placeholder-old-1!');
	await userEvent.type(field(canvasElement, 'New'), 'Placeholder-new-1!');
	await userEvent.type(field(canvasElement, 'Confirm'), repeat);
};

/** The calm row the settings page shows until "Ändern" is pressed. */
export const Row: Story = {
	play: async ({ canvas, canvasElement }) => {
		await expect(canvas.getByTestId('password-row')).toBeVisible();
		await expect(field(canvasElement, 'Old')).toBeNull();
	}
};

export const Editing: Story = {
	play: async ({ canvasElement }) => openForm(canvasElement)
};

export const ValidationError: Story = {
	play: async ({ canvasElement }) => {
		await openForm(canvasElement);
		await fill(canvasElement, 'something else');
		await expect(submit(canvasElement)).toBeDisabled();
	}
};

export const Busy: Story = {
	decorators: [withAnsweredRequests('PUT', neverAnswered)],
	play: async ({ canvasElement }) => {
		await openForm(canvasElement);
		await fill(canvasElement, 'Placeholder-new-1!');
		await userEvent.click(submit(canvasElement));
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.passwordReset__cancel')
			).toBeDisabled()
		);
	}
};

export const WrongOldPassword: Story = {
	decorators: [withAnsweredRequests('PUT', badRequest)],
	play: async ({ canvas, canvasElement }) => {
		await openForm(canvasElement);
		await fill(canvasElement, 'Placeholder-new-1!');
		await userEvent.click(submit(canvasElement));
		await expect(
			await canvas.findByText(/nicht korrekt|falsch|nicht richtig/i)
		).toBeVisible();
	}
};
