// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { UserDataContext } from '../../globalState';
import { ConsultantPrivateData } from './ConsultantPrivateData';

const apiDeleteTwoFactorAuthMock = vi.fn();
const apiPutEmailMock = vi.fn();
const removeDialogMock = vi.fn();

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return { UserDataContext: ReactModule.createContext(undefined) };
});

vi.mock('../../api', () => ({
	apiDeleteTwoFactorAuth: (...args: unknown[]) =>
		apiDeleteTwoFactorAuthMock(...args),
	apiPutEmail: (...args: unknown[]) => apiPutEmailMock(...args),
	FETCH_ERRORS: { X_REASON: 'X-Reason' },
	X_REASON: {
		EMAIL_NOT_AVAILABLE: 'EMAIL_NOT_AVAILABLE',
		EMAIL_SECOND_FACTOR_ACTIVE: 'EMAIL_SECOND_FACTOR_ACTIVE'
	}
}));

// 2FA is optional, so confirming the e-mail change removes the factor.
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({
		twofactor: { dateTwoFactorObligatory: new Date('2999-01-01') }
	})
}));
vi.mock('../../hooks/useOpenTwoFactorSettings', () => ({
	useOpenTwoFactorSettings: () => vi.fn()
}));

vi.mock('../headline/Headline', () => ({ Headline: () => null }));
vi.mock('../text/Text', () => ({ Text: () => null }));
vi.mock('../button/Button', () => ({
	BUTTON_TYPES: { LINK: 'LINK', PRIMARY: 'PRIMARY', SECONDARY: 'SECONDARY' },
	Button: ({
		item,
		buttonHandle
	}: {
		item: { label: string };
		buttonHandle: () => void;
	}) => (
		<button type="button" onClick={buttonHandle}>
			{item.label}
		</button>
	)
}));
vi.mock('./ProfileValueRow', () => ({
	ProfileValueRow: ({ onEdit }: { onEdit?: () => void }) =>
		onEdit ? (
			<button type="button" onClick={onEdit}>
				edit email
			</button>
		) : null
}));
vi.mock('../editableData/EditableData', () => ({
	EditableData: ({
		onSingleFocus,
		onValueIsValid
	}: {
		onSingleFocus: () => void;
		onValueIsValid: (value: string) => void;
	}) => (
		<>
			<button type="button" onClick={onSingleFocus}>
				focus email
			</button>
			<button
				type="button"
				onClick={() => onValueIsValid('new@example.test')}
			>
				type new email
			</button>
		</>
	)
}));
vi.mock('../overlay/Overlay', () => ({
	OVERLAY_FUNCTIONS: { CLOSE: 'CLOSE', CONFIRM_EDIT: 'CONFIRM_EDIT' },
	Overlay: ({
		items
	}: {
		items: {
			buttonSet: { function: string; label: string }[];
			handleOverlay: (fn: string) => void;
		}[];
	}) => (
		<>
			{items[0].buttonSet.map((button) => (
				<button
					key={button.function}
					type="button"
					onClick={() => items[0].handleOverlay(button.function)}
				>
					{button.function}
				</button>
			))}
		</>
	)
}));
vi.mock('../twoFactorAuth/TwoFactorRemoveDialog', () => ({
	TwoFactorRemoveDialog: (props: unknown) => {
		removeDialogMock(props);
		return <div data-testid="remove-factor" />;
	}
}));

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe('ConsultantPrivateData (ORISO-Admin#940)', () => {
	it('changing the e-mail removes the e-mail factor only after password and code', async () => {
		const reloadUserData = vi.fn().mockResolvedValue(undefined);
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							email: 'old@example.test',
							twoFactorAuth: { isActive: true, type: 'EMAIL' }
						},
						reloadUserData
					} as never
				}
			>
				<ConsultantPrivateData />
			</UserDataContext.Provider>
		);

		fireEvent.click(screen.getByRole('button', { name: 'edit email' }));
		fireEvent.click(screen.getByRole('button', { name: 'focus email' }));
		fireEvent.click(screen.getByRole('button', { name: 'CONFIRM_EDIT' }));

		expect(apiDeleteTwoFactorAuthMock).not.toHaveBeenCalled();
		expect(screen.getByTestId('remove-factor')).toBeTruthy();
		const { type, onRemoved } = removeDialogMock.mock.calls.at(-1)?.[0] as {
			type: string;
			onRemoved: () => void;
		};
		expect(type).toBe('EMAIL');

		await act(async () => onRemoved());
		expect(reloadUserData).toHaveBeenCalledTimes(1);
		expect(screen.queryByTestId('remove-factor')).toBeNull();
	});

	const renderWith = (
		twoFactorAuth: { isActive: boolean; type: string },
		reloadUserData = vi.fn().mockResolvedValue(undefined)
	) => {
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							email: 'old@example.test',
							twoFactorAuth
						},
						reloadUserData
					} as never
				}
			>
				<ConsultantPrivateData />
			</UserDataContext.Provider>
		);
		fireEvent.click(screen.getByRole('button', { name: 'edit email' }));
		fireEvent.click(screen.getByRole('button', { name: 'type new email' }));
		return reloadUserData;
	};
	const save = () =>
		fireEvent.click(
			screen.getByRole('button', {
				name: 'profile.data.edit.button.save'
			})
		);

	it('does not send the new address while the e-mail factor is active (binding 2FA path)', () => {
		renderWith({ isActive: true, type: 'EMAIL' });
		save();

		expect(apiPutEmailMock).not.toHaveBeenCalled();
		expect(
			screen.getByRole('button', { name: 'CONFIRM_EDIT' })
		).toBeTruthy();
	});

	it('a 409 from stale profile data offers the factor removal and leaves Save usable', async () => {
		const conflict = {
			headers: new Headers({ 'X-Reason': 'EMAIL_SECOND_FACTOR_ACTIVE' })
		};
		apiPutEmailMock.mockRejectedValueOnce(conflict);
		const reloadUserData = renderWith({ isActive: false, type: 'APP' });

		await act(async () => save());

		expect(apiPutEmailMock).toHaveBeenCalledTimes(1);
		expect(reloadUserData).toHaveBeenCalledTimes(1);
		expect(
			screen.getByRole('button', { name: 'CONFIRM_EDIT' })
		).toBeTruthy();

		apiPutEmailMock.mockResolvedValueOnce(undefined);
		await act(async () => save());
		expect(apiPutEmailMock).toHaveBeenCalledTimes(2);
	});
});
