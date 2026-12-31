// @vitest-environment oriso-jsdom

import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState';
import { TwoFactorAuth } from './TwoFactorAuth';

const setupDialogMock = vi.fn();
const backupDialogMock = vi.fn();
const removeDialogMock = vi.fn();
const apiDeleteTwoFactorAuthMock = vi.fn();
const twofactorConfig = vi.hoisted(() => ({
	dateTwoFactorObligatory: new Date(0)
}));
const locationState = vi.hoisted(() => ({
	current: { openTwoFactor: true } as Record<string, unknown>
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('react-router-dom', () => ({
	useLocation: () => ({
		state: locationState.current
	})
}));

vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ twofactor: twofactorConfig })
}));

vi.mock('../../api', () => ({
	apiDeleteTwoFactorAuth: (...args: unknown[]) =>
		apiDeleteTwoFactorAuthMock(...args)
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');

	return {
		UserDataContext: ReactModule.createContext(undefined)
	};
});

vi.mock('../button/Button', () => ({
	BUTTON_TYPES: { LINK_INLINE: 'LINK_INLINE' },
	Button: () => null
}));
vi.mock('../headline/Headline', () => ({ Headline: () => null }));
vi.mock('../Switch', () => ({
	Switch: ({ onChange }: { onChange: () => void }) => (
		<button type="button" onClick={onChange}>
			switch
		</button>
	)
}));
vi.mock('../text/Text', () => ({ Text: () => null }));
vi.mock('../../resources/img/icons', () => ({ PenIcon: () => null }));
vi.mock('./twoFactorAuth.styles', () => ({}));
vi.mock('./TwoFactorSetupDialog', () => ({
	TwoFactorSetupDialog: (props: unknown) => {
		setupDialogMock(props);
		return null;
	}
}));
vi.mock('./TwoFactorRemoveDialog', () => ({
	TwoFactorRemoveDialog: (props: unknown) => {
		removeDialogMock(props);
		return null;
	}
}));
vi.mock('../profile/EncryptionSettings/BackupKeyAfterTwoFactorDialog', () => ({
	BackupKeyAfterTwoFactorDialog: (props: unknown) => {
		backupDialogMock(props);
		return null;
	}
}));

describe('TwoFactorAuth', () => {
	beforeEach(() => {
		setupDialogMock.mockClear();
		backupDialogMock.mockClear();
		removeDialogMock.mockClear();
		apiDeleteTwoFactorAuthMock.mockClear();
		locationState.current = { openTwoFactor: true };
		twofactorConfig.dateTwoFactorObligatory = new Date(0);
	});

	it('switching off asks for password and code instead of removing at once (ORISO-Admin#940)', async () => {
		locationState.current = {};
		twofactorConfig.dateTwoFactorObligatory = new Date('2999-01-01');
		const reloadUserData = vi.fn().mockResolvedValue(undefined);
		const contextValue = {
			userData: {
				email: 'consultant@example.org',
				twoFactorAuth: { isActive: true, type: 'EMAIL' }
			},
			reloadUserData
		} as React.ContextType<typeof UserDataContext>;

		render(
			<UserDataContext.Provider value={contextValue}>
				<TwoFactorAuth />
			</UserDataContext.Provider>
		);
		fireEvent.click(screen.getByRole('button', { name: 'switch' }));

		expect(apiDeleteTwoFactorAuthMock).not.toHaveBeenCalled();
		const removeProps = removeDialogMock.mock.calls.at(-1)?.[0] as {
			type: string;
			onRemoved: () => void;
		};
		expect(removeProps.type).toBe('EMAIL');

		const rendersBefore = removeDialogMock.mock.calls.length;
		await act(async () => removeProps.onRemoved());
		expect(reloadUserData).toHaveBeenCalledTimes(1);
		// Closed: not rendered again after the removal.
		expect(removeDialogMock).toHaveBeenCalledTimes(rendersBefore);
	});

	it('keeps mandatory two-factor authentication setup dismissible', () => {
		const contextValue = {
			userData: {
				email: 'consultant@example.org',
				twoFactorAuth: {
					isActive: true,
					type: 'APP'
				}
			},
			reloadUserData: vi.fn()
		} as React.ContextType<typeof UserDataContext>;

		render(
			<UserDataContext.Provider value={contextValue}>
				<TwoFactorAuth />
			</UserDataContext.Provider>
		);

		expect(setupDialogMock).toHaveBeenLastCalledWith(
			expect.objectContaining({
				canDisable: true,
				canClose: true,
				open: true
			})
		);
	});

	it('opens the backup-key step after 2FA when navigated with showBackupKey', async () => {
		locationState.current = { openTwoFactor: true, showBackupKey: true };
		const reloadUserData = vi.fn().mockResolvedValue(undefined);
		const contextValue = {
			userData: {
				email: 'asker@example.org',
				twoFactorAuth: {
					isActive: false,
					type: 'APP'
				}
			},
			reloadUserData
		} as React.ContextType<typeof UserDataContext>;

		render(
			<UserDataContext.Provider value={contextValue}>
				<TwoFactorAuth />
			</UserDataContext.Provider>
		);

		const setupProps = setupDialogMock.mock.calls.at(-1)?.[0] as {
			onSetupComplete: () => Promise<void>;
			onClose: () => void;
		};
		await act(async () => {
			await setupProps.onSetupComplete();
			setupProps.onClose();
		});

		expect(backupDialogMock).toHaveBeenLastCalledWith(
			expect.objectContaining({ open: true })
		);
	});

	it('does not reopen the backup-key step after a later 2FA dialog close', async () => {
		locationState.current = { openTwoFactor: true, showBackupKey: true };
		const reloadUserData = vi.fn().mockResolvedValue(undefined);
		const contextValue = {
			userData: {
				email: 'asker@example.org',
				twoFactorAuth: {
					isActive: false,
					type: 'APP'
				}
			},
			reloadUserData
		} as React.ContextType<typeof UserDataContext>;

		render(
			<UserDataContext.Provider value={contextValue}>
				<TwoFactorAuth />
			</UserDataContext.Provider>
		);

		const firstSetup = setupDialogMock.mock.calls.at(-1)?.[0] as {
			onSetupComplete: () => Promise<void>;
			onClose: () => void;
		};
		await act(async () => {
			await firstSetup.onSetupComplete();
			firstSetup.onClose();
		});

		const backupProps = backupDialogMock.mock.calls.at(-1)?.[0] as {
			open: boolean;
			onClose: () => void;
		};
		expect(backupProps.open).toBe(true);
		act(() => {
			backupProps.onClose();
		});

		const laterSetup = setupDialogMock.mock.calls.at(-1)?.[0] as {
			onClose: () => void;
		};
		act(() => {
			laterSetup.onClose();
		});

		expect(backupDialogMock).toHaveBeenLastCalledWith(
			expect.objectContaining({ open: false })
		);
	});

	it('does not open the backup-key step after ordinary profile 2FA', async () => {
		const reloadUserData = vi.fn().mockResolvedValue(undefined);
		const contextValue = {
			userData: {
				email: 'consultant@example.org',
				twoFactorAuth: {
					isActive: false,
					type: 'APP'
				}
			},
			reloadUserData
		} as React.ContextType<typeof UserDataContext>;

		render(
			<UserDataContext.Provider value={contextValue}>
				<TwoFactorAuth />
			</UserDataContext.Provider>
		);

		const setupProps = setupDialogMock.mock.calls.at(-1)?.[0] as {
			onSetupComplete: () => Promise<void>;
			onClose: () => void;
		};
		await act(async () => {
			await setupProps.onSetupComplete();
			setupProps.onClose();
		});

		expect(backupDialogMock).toHaveBeenLastCalledWith(
			expect.objectContaining({ open: false })
		);
	});
});
