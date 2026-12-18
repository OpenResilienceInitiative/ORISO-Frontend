// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { AskerAboutMeData } from './AskerAboutMeData';
import { UserDataContext } from '../../globalState';
import { apiDeleteTwoFactorAuth } from '../../api';
import { accountPolicyUser } from '../../test/fixtures/askerAccountPolicyFixtures';

const apiPutEmailMock = vi.fn();
const apiDeleteEmailMock = vi.fn().mockResolvedValue(undefined);
const policy = vi.hoisted(() => ({ featureAskerEmailEnabled: true }));
vi.mock('../../globalState/provider/TenantProvider', () => ({
	useTenant: () => ({ settings: policy }),
	useTenantState: () => ({ tenant: { settings: policy }, isLoading: false })
}));

// Real Profile stories cover the avatar editor; this test owns email retry.
vi.mock('./ProfileAvatarChoice', () => ({ ProfileAvatarChoice: () => null }));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return {
		UserDataContext: ReactModule.createContext({
			userData: {
				userName: 'fresh-asker',
				email: 'old@example.test',
				twoFactorAuth: { isActive: false, type: null }
			},
			reloadUserData: vi.fn()
		})
	};
});

vi.mock('../../api', () => ({
	apiDeleteTwoFactorAuth: vi.fn(),
	apiPutEmail: (...args: unknown[]) => apiPutEmailMock(...args),
	FETCH_ERRORS: { X_REASON: 'x-reason' },
	X_REASON: { EMAIL_NOT_AVAILABLE: 'email-not-available' }
}));

vi.mock('../../api/apiDeleteEmail', () => ({
	apiDeleteEmail: (...args: unknown[]) => apiDeleteEmailMock(...args)
}));

vi.mock('../twoFactorAuth/twoFactorAuthConstants', () => ({
	OTP_LENGTH: 6,
	TWO_FACTOR_TYPES: { EMAIL: 'EMAIL', APP: 'APP', NONE: '' }
}));

vi.mock('../headline/Headline', () => ({
	Headline: ({ text }: { text: string }) => <h2>{text}</h2>
}));

vi.mock('../text/Text', () => ({
	Text: ({ text }: { text: string }) => <p>{text}</p>
}));

vi.mock('../button/Button', () => ({
	BUTTON_TYPES: { LINK: 'link', PRIMARY: 'primary', SECONDARY: 'secondary' },
	Button: ({ item, buttonHandle }: any) => (
		<button type="button" disabled={item.disabled} onClick={buttonHandle}>
			{item.label}
		</button>
	)
}));

vi.mock('../editableData/EditableData', () => ({
	EditableData: ({
		label,
		isDisabled,
		isSingleEdit,
		onSingleEditActive,
		onValueIsValid
	}: any) => (
		<div>
			<span>{label}</span>
			{isDisabled && isSingleEdit && onSingleEditActive ? (
				<button type="button" onClick={onSingleEditActive}>
					edit email
				</button>
			) : !isDisabled && onValueIsValid ? (
				<button
					type="button"
					onClick={() => onValueIsValid('new@example.test')}
				>
					enter valid email
				</button>
			) : null}
		</div>
	)
}));

vi.mock('../../resources/img/illustrations/check.svg', () => ({
	ReactComponent: () => <svg />
}));
vi.mock('../../resources/img/illustrations/x.svg', () => ({
	ReactComponent: () => <svg />
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	policy.featureAskerEmailEnabled = true;
	apiDeleteEmailMock.mockReset().mockResolvedValue(undefined);
});

describe('AskerAboutMeData', () => {
	describe('a temporary account (UserService#1662)', () => {
		const renderAs = (temporaryAccount: boolean) =>
			render(
				<UserDataContext.Provider
					value={
						{
							userData: {
								userName: 'eule_mika_4821',
								twoFactorAuth: { isActive: false, type: null },
								temporaryAccount
							},
							reloadUserData: vi.fn()
						} as never
					}
				>
					<AskerAboutMeData />
				</UserDataContext.Provider>
			);

		it('hides the e-mail address and its invitation to add one', () => {
			renderAs(true);
			expect(screen.getByText('profile.data.userName')).toBeTruthy();
			expect(screen.queryByText('profile.data.email')).toBeNull();
			expect(screen.queryByText('profile.data.emailInfo')).toBeNull();
		});

		it('offers the e-mail address again once the account is kept', () => {
			renderAs(false);
			expect(screen.getByText('profile.data.email')).toBeTruthy();
			expect(
				screen.getByRole('button', { name: 'edit email' })
			).toBeTruthy();
		});
	});

	it('opens a named confirmation that Escape can dismiss without removing the address', async () => {
		policy.featureAskerEmailEnabled = false;
		render(<AskerAboutMeData />);
		const trigger = screen.getByRole('button', {
			name: 'profile.unsetEmail.confirmOverlay.button.confirm'
		});
		trigger.focus();
		fireEvent.click(trigger);
		const dialog = screen.getByRole('dialog', {
			name: 'profile.unsetEmail.confirmOverlay.headline'
		});
		fireEvent.keyDown(dialog, { key: 'Escape' });
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(document.activeElement).toBe(trigger);
		expect(apiDeleteEmailMock).not.toHaveBeenCalled();
	});

	it('keeps safe deletion but offers no edit or solicitation when collection is forbidden', async () => {
		policy.featureAskerEmailEnabled = false;
		render(<AskerAboutMeData />);
		expect(screen.queryByText('profile.data.emailInfo')).toBeNull();
		expect(screen.queryByRole('button', { name: 'edit email' })).toBeNull();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.unsetEmail.confirmOverlay.button.confirm'
			})
		);
		fireEvent.click(
			within(screen.getByRole('dialog')).getByRole('button', {
				name: 'profile.unsetEmail.confirmOverlay.button.confirm'
			})
		);
		await waitFor(() =>
			expect(apiDeleteEmailMock).toHaveBeenCalledTimes(1)
		);
		expect(apiPutEmailMock).not.toHaveBeenCalled();
	});
	it('withdraws an in-progress edit when collection is revoked', () => {
		const view = render(<AskerAboutMeData />);
		fireEvent.click(screen.getByRole('button', { name: 'edit email' }));
		fireEvent.click(
			screen.getByRole('button', { name: 'enter valid email' })
		);
		policy.featureAskerEmailEnabled = false;
		view.rerender(<AskerAboutMeData />);
		expect(
			screen.queryByRole('button', {
				name: 'profile.data.edit.button.save'
			})
		).toBeNull();
		expect(screen.queryByRole('button', { name: 'edit email' })).toBeNull();
		expect(apiPutEmailMock).not.toHaveBeenCalled();
	});

	it('allows the asker to retry saving after a generic update failure', async () => {
		apiPutEmailMock.mockRejectedValue(new Error('temporary failure'));

		render(<AskerAboutMeData />);

		fireEvent.click(screen.getByRole('button', { name: 'edit email' }));
		fireEvent.click(
			screen.getByRole('button', { name: 'enter valid email' })
		);
		const saveButton = screen.getByRole('button', {
			name: 'profile.data.edit.button.save'
		});
		fireEvent.click(saveButton);

		await waitFor(() => expect(apiPutEmailMock).toHaveBeenCalledTimes(1));
		fireEvent.click(saveButton);

		await waitFor(() => expect(apiPutEmailMock).toHaveBeenCalledTimes(2));
	});
});

const confirmRemoval = () => {
	fireEvent.click(
		screen.getByRole('button', {
			name: 'profile.unsetEmail.confirmOverlay.button.confirm'
		})
	);
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'profile.unsetEmail.confirmOverlay.button.confirm'
		})
	);
};

it('allows safe email removal to be retried after a failed delete', async () => {
	policy.featureAskerEmailEnabled = false;
	apiDeleteEmailMock.mockRejectedValueOnce(new Error('offline'));
	render(<AskerAboutMeData />);
	confirmRemoval();
	await screen.findByRole('heading', {
		name: 'profile.unsetEmail.errorOverlay.headline'
	});
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'profile.unsetEmail.errorOverlay.button'
		})
	);
	confirmRemoval();
	await waitFor(() => expect(apiDeleteEmailMock).toHaveBeenCalledTimes(2));
});

const emailFactorUser = (isActive: boolean) =>
	accountPolicyUser({
		email: 'old@example.test',
		twoFactorAuth: {
			isEnabled: true,
			isActive,
			type: 'EMAIL',
			secret: '',
			qrCode: '',
			isShown: false
		}
	});

/** Reloading returns the account as the server has it after the factor is gone. */
const WithEmailFactor = ({ children }: { children: React.ReactNode }) => {
	const [userData, setUserData] = React.useState(emailFactorUser(true));
	return (
		<UserDataContext.Provider
			value={{
				userData,
				setUserData,
				reloadUserData: async () => {
					const reloaded = emailFactorUser(false);
					setUserData(reloaded);
					return reloaded;
				}
			}}
		>
			{children}
		</UserDataContext.Provider>
	);
};

/** Password, then the code the server e-mailed, as ORISO-Admin#940 requires. */
const confirmFactorRemoval = async () => {
	const dialog = await screen.findByTestId('two-factor-remove-dialog');
	fireEvent.change(
		within(dialog).getByLabelText('twoFactorAuth.remove.password'),
		{ target: { value: 'placeholder' } }
	);
	fireEvent.click(
		within(dialog).getByRole('button', {
			name: 'twoFactorAuth.remove.sendCode'
		})
	);
	fireEvent.change(
		await within(dialog).findByLabelText(
			'twoFactorAuth.setupDialog.app.verify.input'
		),
		{ target: { value: '123456' } }
	);
	fireEvent.click(
		within(dialog).getByRole('button', {
			name: 'twoFactorAuth.setupDialog.action.disable'
		})
	);
};

it('removes an existing email factor, confirmed with password and code, before its address when collection is forbidden', async () => {
	policy.featureAskerEmailEnabled = false;
	vi.mocked(apiDeleteTwoFactorAuth)
		.mockResolvedValueOnce('codeSent')
		.mockResolvedValueOnce('removed');
	render(
		<WithEmailFactor>
			<AskerAboutMeData />
		</WithEmailFactor>
	);
	confirmRemoval();
	expect(apiDeleteTwoFactorAuth).not.toHaveBeenCalled();
	expect(apiDeleteEmailMock).not.toHaveBeenCalled();

	await confirmFactorRemoval();
	await waitFor(() => expect(apiDeleteEmailMock).toHaveBeenCalledTimes(1));
	expect(apiDeleteTwoFactorAuth).toHaveBeenNthCalledWith(1, {
		password: 'placeholder',
		otp: ''
	});
	expect(apiDeleteTwoFactorAuth).toHaveBeenNthCalledWith(2, {
		password: 'placeholder',
		otp: '123456'
	});
	expect(
		vi.mocked(apiDeleteTwoFactorAuth).mock.invocationCallOrder[1]
	).toBeLessThan(apiDeleteEmailMock.mock.invocationCallOrder[0]);
});

it('keeps the address when the factor removal is cancelled', async () => {
	policy.featureAskerEmailEnabled = false;
	render(
		<WithEmailFactor>
			<AskerAboutMeData />
		</WithEmailFactor>
	);
	confirmRemoval();
	fireEvent.click(
		within(await screen.findByTestId('two-factor-remove-dialog')).getByRole(
			'button',
			{ name: 'profile.data.edit.button.cancel' }
		)
	);
	await waitFor(() =>
		expect(screen.queryByTestId('two-factor-remove-dialog')).toBeNull()
	);
	expect(apiDeleteTwoFactorAuth).not.toHaveBeenCalled();
	expect(apiDeleteEmailMock).not.toHaveBeenCalled();
});

it('retries only the address once the factor is already removed', async () => {
	policy.featureAskerEmailEnabled = false;
	vi.mocked(apiDeleteTwoFactorAuth)
		.mockResolvedValueOnce('codeSent')
		.mockResolvedValueOnce('removed');
	apiDeleteEmailMock.mockRejectedValueOnce(new Error('offline'));
	render(
		<WithEmailFactor>
			<AskerAboutMeData />
		</WithEmailFactor>
	);
	confirmRemoval();
	await confirmFactorRemoval();
	await screen.findByRole('heading', {
		name: 'profile.unsetEmail.errorOverlay.headline'
	});
	fireEvent.click(
		within(screen.getByRole('dialog')).getByRole('button', {
			name: 'profile.unsetEmail.errorOverlay.button'
		})
	);
	confirmRemoval();
	await waitFor(() => expect(apiDeleteEmailMock).toHaveBeenCalledTimes(2));
	expect(apiDeleteTwoFactorAuth).toHaveBeenCalledTimes(2);
	expect(
		screen.getByRole('heading', {
			name: 'profile.unsetEmail.successOverlay.headline'
		})
	).toBeTruthy();
});
