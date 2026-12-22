import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { AppConfigContext, UserDataContext } from '../../globalState';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import { config } from '../../resources/scripts/config';
import { ProfileCard } from '../profile/ProfileCard';
import { ReactComponent as ProfileIcon } from '../../resources/img/icons/profil_outline.svg';
import { APP_ORISO_FIGMA_URL } from '../storybookDesignLinks';
import { TwoFactorAuth } from './TwoFactorAuth';
import '../profile/profile.styles';

const withFactor =
	(factor: { isActive: boolean; type?: 'APP' | 'EMAIL' }) =>
	(Story: React.ComponentType) => (
		<UserDataContext.Provider
			value={
				{
					userData: {
						userId: 'two-factor-story',
						userName: 'mara',
						email: 'mara@example.org',
						grantedAuthorities: [
							'AUTHORIZATION_CONSULTANT_DEFAULT'
						],
						twoFactorAuth: {
							isEnabled: true,
							isShown: false,
							isToBeActivated: false,
							secret: 'STORYSECRET',
							qrCode: '',
							...factor
						}
					},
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
	);

/** Before the factor becomes obligatory the account may switch it off. */
const optionalFactor = (Story: React.ComponentType) => (
	<AppConfigContext.Provider
		value={{
			...config,
			twofactor: {
				...config.twofactor,
				dateTwoFactorObligatory: new Date('2999-01-01')
			}
		}}
	>
		<Story />
	</AppConfigContext.Provider>
);

const meta = {
	title: 'Organisms/TwoFactorAuth',
	component: TwoFactorAuth,
	tags: ['autodocs'],
	// The setup dialog it holds registers with the modal stack, as in the app (#1338).
	decorators: [
		(Story) => (
			<ModalProvider>
				<Story />
			</ModalProvider>
		)
	],
	parameters: {
		design: { type: 'figma', url: APP_ORISO_FIGMA_URL },
		docs: {
			description: {
				component:
					'Profile section that lets a user enable, edit or disable two-factor authentication; reads all state from UserData/AppConfig context.'
			}
		}
	}
} satisfies Meta<typeof TwoFactorAuth>;

export default meta;
type Story = StoryObj<typeof meta>;

const row = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId('twoFactor-row');

export const Active: Story = {
	decorators: [withFactor({ isActive: true, type: 'APP' })],
	play: async ({ canvas, canvasElement }) => {
		await expect(row(canvasElement)).toBeVisible();
		await expect(canvas.queryByRole('switch')).toBeNull();
	}
};

export const ActiveByEmail: Story = {
	decorators: [withFactor({ isActive: true, type: 'EMAIL' })],
	play: async ({ canvasElement }) => {
		await expect(row(canvasElement)).toHaveTextContent('mara@example.org');
	}
};

export const Inactive: Story = {
	decorators: [withFactor({ isActive: false })],
	play: async ({ canvasElement }) => {
		await expect(row(canvasElement)).toBeVisible();
	}
};

export const SetupDialog: Story = {
	decorators: [withFactor({ isActive: false })],
	play: async ({ canvasElement }) => {
		await userEvent.click(within(row(canvasElement)).getByRole('button'));
		// The dialog fades in, so it is not visible the moment it mounts.
		await waitFor(() =>
			expect(within(document.body).getByRole('dialog')).toBeVisible()
		);
	}
};

export const OptionalAndOff: Story = {
	decorators: [withFactor({ isActive: false }), optionalFactor],
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelector('.twoFactorAuth__switch input')
		).not.toBeChecked();
	}
};

export const RemoveDialog: Story = {
	decorators: [withFactor({ isActive: true, type: 'APP' }), optionalFactor],
	play: async ({ canvasElement }) => {
		const toggle = canvasElement.querySelector<HTMLInputElement>(
			'.twoFactorAuth__switch input'
		)!;
		await expect(toggle).toBeChecked();
		await userEvent.click(toggle);
		await waitFor(() =>
			expect(
				within(document.body).getByTestId('two-factor-remove-dialog')
			).toBeVisible()
		);
	}
};
