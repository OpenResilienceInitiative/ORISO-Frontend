import {
	geometryFilesOfFigure,
	geometryOfAskerName,
	personsOfAskerName
} from '../../utils/anonName/setNames';
import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Box } from '@mui/material';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
	effectiveBackground,
	wcagContrast
} from '../../utils/theme/wcagContrast';
import i18n from '../../i18n';
import { AccountData } from './accountData/AccountData';
import {
	avatarFilesOfSet,
	setActiveAvatarSets,
	type AskerAvatarSetId
} from '../../utils/avatarSets';
import { clearAccountDataDraft } from './accountData/accountDataDraft';
import { TenantContext } from '../../globalState/provider/TenantProvider';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { ModalProvider } from '../../globalState/provider/ModalProvider';
import {
	accountPolicyTenant,
	accountPolicyUser
} from '../../test/fixtures/askerAccountPolicyFixtures';
import { AskerAboutMeData } from '../profile/AskerAboutMeData';
import { TWO_FACTOR_TYPES } from '../twoFactorAuth/twoFactorAuthConstants';
import { EmailNotification } from '../profile/EmailNotifications';
import { TwoFactorSetupDialog } from '../twoFactorAuth/TwoFactorSetupDialog';

type FixtureProps = {
	surface:
		| 'registration'
		| 'selfHelp'
		| 'profile'
		| 'otp'
		| 'profileWithEmail2fa';
	editable: boolean;
	collectionAllowed: boolean;
	accountEligible: boolean;
	storedEmail: string;
};
/** Local fixtures around actual product components; no backend acceptance claim. */
const AccountPolicyFixture = ({
	surface,
	editable,
	collectionAllowed,
	accountEligible,
	storedEmail
}: FixtureProps) => {
	const tenant = accountPolicyTenant({
		featureDisplayNameEditableAgencyCounsellingEnabled: editable,
		featureAskerEmailEnabled: true,
		featureAskerEmailCollectionAgencyCounsellingEnabled: collectionAllowed,
		featureAskerEmailCollectionSelfHelpEnabled: collectionAllowed,
		emailVisible: true,
		emailRequired: false
	});
	const user = accountPolicyUser({
		email: storedEmail || undefined,
		...(surface === 'profileWithEmail2fa'
			? {
					twoFactorAuth: {
						isActive: true,
						isEnabled: true,
						secret: '',
						qrCode: '',
						isShown: false,
						type: TWO_FACTOR_TYPES.EMAIL
					}
				}
			: {}),
		isAskerEmailCollectionAllowed: accountEligible
	});
	return (
		<TenantContext.Provider
			value={{ tenant, setTenant: fn(), updateTenantSettings: fn() }}
		>
			<UserDataContext.Provider
				value={{
					userData: user,
					setUserData: fn(),
					reloadUserData: async () => user
				}}
			>
				<ModalProvider>
					<Box sx={{ width: 'min(520px, 100%)', mx: 'auto', p: 2 }}>
						{surface === 'registration' ||
						surface === 'selfHelp' ? (
							<AccountData
								onChange={fn()}
								conversationType={
									surface === 'selfHelp'
										? 'SELF_HELP'
										: 'AGENCY_COUNSELLING'
								}
							/>
						) : surface === 'profileWithEmail2fa' ? (
							<AskerAboutMeData />
						) : surface === 'profile' ? (
							<EmailNotification />
						) : (
							<TwoFactorSetupDialog
								open
								canClose
								canDisable={false}
								email={storedEmail}
								onClose={fn()}
								onDisable={fn()}
								onSetupComplete={fn()}
							/>
						)}
					</Box>
				</ModalProvider>
			</UserDataContext.Provider>
		</TenantContext.Provider>
	);
};
const meta = {
	title: 'Entry flows/Registration/Account permissions',
	component: AccountPolicyFixture,
	tags: ['autodocs'],
	beforeEach: () => clearAccountDataDraft(),
	parameters: { layout: 'padded', entryFormDemo: true },
	args: {
		surface: 'registration',
		editable: true,
		collectionAllowed: true,
		accountEligible: true,
		storedEmail: ''
	}
} satisfies Meta<typeof AccountPolicyFixture>;
export default meta;
type Story = StoryObj<typeof meta>;

/** #2210: registration asks for no display name — that is offered in the chat (ADR-018). */
export const NoDisplayNameAtRegistration: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByLabelText(i18n.t('profile.data.displayName'))
		).not.toBeInTheDocument();
		await expect(
			canvas.queryByRole('button', {
				name: i18n.t('registration.account.displayName.suggest')
			})
		).not.toBeInTheDocument();
		await expect(
			canvas.getByLabelText(i18n.t('registration.account.username.label'))
		).toBeVisible();
	}
};
export const GeneratedOnlyLogin: Story = {
	args: { editable: false },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByLabelText(i18n.t('registration.account.username.label'))
		).toHaveAttribute('readonly');
		await expect(
			canvas.queryByLabelText(i18n.t('profile.data.displayName'))
		).not.toBeInTheDocument();
	}
};
export const CounsellingCollectionOff: Story = {
	args: { collectionAllowed: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByLabelText(
				i18n.t('registration.account.email.label')
			)
		).not.toBeInTheDocument();
	}
};
export const SelfHelpUsesUsername: Story = {
	args: { surface: 'selfHelp', collectionAllowed: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByLabelText(
				i18n.t('profile.data.displayName')
			)
		).not.toBeInTheDocument();
		await expect(
			within(canvasElement).getByLabelText(
				i18n.t('registration.account.username.label')
			)
		).toBeVisible();
	}
};
export const RestrictedProfile: Story = {
	args: { surface: 'profile', accountEligible: false },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByRole('button', {
				name: i18n.t('profile.notifications.noEmail.button')
			})
		).not.toBeInTheDocument();
	}
};
export const EligibleMixedProfile: Story = { args: { surface: 'profile' } };
export const StoredEmailReadOnly: Story = {
	args: {
		surface: 'otp',
		accountEligible: false,
		storedEmail: 'existing@example.test'
	},
	play: async ({ canvasElement }) => {
		const host = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await host.findByRole('button', {
				name: i18n.t('twoFactorAuth.setupDialog.decision.email')
			})
		);
		const input = await host.findByLabelText(
			i18n.t('twoFactorAuth.setupDialog.email.select.input')
		);
		await expect(input).toHaveAttribute('readonly');
		await userEvent.type(input, 'different');
		await expect(input).toHaveValue('existing@example.test');
		await userEvent.click(input);
		await expect(input).toHaveFocus();
	}
};
export const NewEmailNotAllowed: Story = {
	args: { surface: 'otp', accountEligible: false },
	play: async ({ canvasElement }) => {
		const host = within(canvasElement.ownerDocument.body);
		await expect(
			await host.findByRole('button', {
				name: i18n.t('twoFactorAuth.setupDialog.decision.email')
			})
		).toBeDisabled();
	}
};

/** Confirmation only: no delete request or irreversible action is performed. */
export const StoredEmailRemovalConfirmation: Story = {
	args: {
		surface: 'profileWithEmail2fa',
		accountEligible: false,
		storedEmail: 'existing@example.test'
	},
	play: async ({ canvasElement }) => {
		const host = within(canvasElement.ownerDocument.body);
		await expect(
			within(canvasElement).queryByText(i18n.t('profile.data.emailInfo'))
		).not.toBeInTheDocument();
		await userEvent.click(
			within(canvasElement).getByRole('button', {
				name: i18n.t('profile.unsetEmail.confirmOverlay.button.confirm')
			})
		);
		const dialog = await host.findByRole('dialog', {
			name: i18n.t('profile.unsetEmail.confirmOverlay.headline')
		});
		await waitFor(async () => {
			await expect(dialog).toBeVisible();
			await expect(
				within(dialog).getByText(
					i18n.t('twoFactorAuth.email.delete.confirmOverlay.copy')
				)
			).toBeVisible();
		});
	}
};

export const StoredEmailEditConfirmationDark: Story = {
	args: {
		surface: 'profileWithEmail2fa',
		storedEmail: 'existing@example.test'
	},
	globals: { scheme: 'dark' },
	play: async ({ canvasElement }) => {
		const host = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			within(canvasElement).getByLabelText(
				i18n.t('profile.data.edit.button.edit')
			)
		);
		const dialog = await host.findByRole('dialog', {
			name: i18n.t('twoFactorAuth.email.change.confirmOverlay.title')
		});
		await waitFor(async () => {
			await expect(dialog).toBeVisible();
			for (const line of ['1', '2']) {
				const warning = within(dialog).getByText(
					i18n.t(
						`twoFactorAuth.email.change.confirmOverlay.copy.${line}`
					)
				);
				await expect(warning).toBeVisible();
				await expect(
					wcagContrast(
						getComputedStyle(warning).color,
						effectiveBackground(warning)
					)
				).toBeGreaterThanOrEqual(4.5);
			}
		});
	}
};

export const StoredEmailEditConfirmationLight: Story = {
	...StoredEmailEditConfirmationDark,
	globals: { scheme: 'light' }
};

/**
 * Sets the admin-chosen set for advice seekers for one story and resets it on
 * unmount, so the set cannot leak into the next story.
 */
const WithAskerSet = ({
	set,
	children
}: {
	set: AskerAvatarSetId;
	children: React.ReactNode;
}) => {
	setActiveAvatarSets({ avatarSetAskers: set });
	React.useEffect(() => () => setActiveAvatarSets(undefined), []);
	return <>{children}</>;
};

const shownPicture = (canvasElement: HTMLElement) =>
	canvasElement
		.querySelector('[data-avatar-id]')
		?.getAttribute('data-avatar-id');

const expectPictureOfSet = async (
	canvasElement: HTMLElement,
	set: AskerAvatarSetId
) => {
	await waitFor(() =>
		expect(
			avatarFilesOfSet(set).map((file) => file.replace(/\.svg$/, ''))
		).toContain(shownPicture(canvasElement))
	);
};

/**
 * ORISO-Admin#1527 (Frank, 23 Dec 2026: "wie Admin Vorschau"): the admin
 * chose Geometrie for advice seekers. The User-ID is colour + shape + number
 * and the picture is that shape; "Avatar" may change only the shape's
 * variant, never the shape the name says.
 */
const geometrySetPlay: Story['play'] = async ({ canvasElement }) => {
	const canvas = within(canvasElement);
	await expectPictureOfSet(canvasElement, 'geometry');
	const userId = canvas.getByLabelText(
		i18n.t('registration.account.username.label')
	) as HTMLInputElement;
	const named = geometryOfAskerName(userId.value);
	await expect(named).toBeDefined();
	const stem = `geometry-${named?.figure.stem}-`;
	await expect(shownPicture(canvasElement)).toContain(stem);
	// "Avatar" is offered only for shapes with more than one drawing.
	const avatarButton = canvas.queryByRole('button', {
		name: new RegExp(i18n.t('registration.account.suggest.avatar'))
	});
	await expect(avatarButton === null).toBe(
		geometryFilesOfFigure(named?.figure.stem ?? '').length < 2
	);
	if (avatarButton) await userEvent.click(avatarButton);
	await expectPictureOfSet(canvasElement, 'geometry');
	await expect(shownPicture(canvasElement)).toContain(stem);
	await expect(geometryOfAskerName(userId.value)).toEqual(named);
};

export const AskerGeometrySet390: Story = {
	decorators: [
		(Story) => (
			<WithAskerSet set="geometry">
				<Story />
			</WithAskerSet>
		)
	],
	globals: { viewport: { value: 'phone390' } },
	play: geometrySetPlay
};

export const AskerGeometrySet834: Story = {
	decorators: [
		(Story) => (
			<WithAskerSet set="geometry">
				<Story />
			</WithAskerSet>
		)
	],
	globals: { viewport: { value: 'tablet834' } },
	play: geometrySetPlay
};

/**
 * ORISO-Admin#1527 (Frank, 23 Dec 2026: "Blau unverändert"): under Personen
 * the User-ID is colour + given name + number ("blau_mika_4821") and the
 * person is drawn on that colour. "Avatar" picks another person and keeps
 * the name and the colour.
 */
const personsSetPlay: Story['play'] = async ({ canvasElement }) => {
	const canvas = within(canvasElement);
	await expectPictureOfSet(canvasElement, 'persons');
	const userId = canvas.getByLabelText(
		i18n.t('registration.account.username.label')
	) as HTMLInputElement;
	const before = userId.value;
	await expect(personsOfAskerName(before)).toBeDefined();
	await userEvent.click(
		canvas.getByRole('button', {
			name: new RegExp(i18n.t('registration.account.suggest.avatar'))
		})
	);
	await expectPictureOfSet(canvasElement, 'persons');
	await expect(userId.value).toBe(before);
};

export const AskerPersonsSet390: Story = {
	decorators: [
		(Story) => (
			<WithAskerSet set="persons">
				<Story />
			</WithAskerSet>
		)
	],
	globals: { viewport: { value: 'phone390' } },
	play: personsSetPlay
};

export const AskerPersonsSet834: Story = {
	decorators: [
		(Story) => (
			<WithAskerSet set="persons">
				<Story />
			</WithAskerSet>
		)
	],
	globals: { viewport: { value: 'tablet834' } },
	play: personsSetPlay
};
