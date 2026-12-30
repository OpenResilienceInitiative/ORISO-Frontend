// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiDeleteTwoFactorAuth } from '../../api';
import { TwoFactorRemoveDialog } from './TwoFactorRemoveDialog';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

vi.mock('../../api', () => ({
	apiDeleteTwoFactorAuth: vi.fn(),
	FETCH_ERRORS: {
		BAD_REQUEST: 'BAD_REQUEST',
		TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS'
	}
}));

const DISABLE = 'twoFactorAuth.setupDialog.action.disable';
const SEND_CODE = 'twoFactorAuth.remove.sendCode';
const CODE = 'twoFactorAuth.setupDialog.app.verify.input';

const renderDialog = (type: 'APP' | 'EMAIL') => {
	const onRemoved = vi.fn();
	const onCancel = vi.fn();
	render(
		<TwoFactorRemoveDialog
			type={type}
			onRemoved={onRemoved}
			onCancel={onCancel}
		/>
	);
	return { onRemoved, onCancel };
};

const type = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) =>
	fireEvent.click(screen.getByRole('button', { name }));
const button = (name: string) =>
	screen.getByRole('button', { name }) as HTMLButtonElement;

afterEach(() => {
	cleanup();
	vi.mocked(apiDeleteTwoFactorAuth).mockReset();
});

describe('TwoFactorRemoveDialog (ORISO-Admin#940)', () => {
	it('asks for the password and the app code, and sends both', async () => {
		vi.mocked(apiDeleteTwoFactorAuth).mockResolvedValue('removed');
		const { onRemoved } = renderDialog('APP');

		expect(button(DISABLE).disabled).toBe(true);
		type('twoFactorAuth.remove.password', 'placeholder');
		expect(button(DISABLE).disabled).toBe(true);
		type(CODE, '123456');
		click(DISABLE);

		await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
		expect(apiDeleteTwoFactorAuth).toHaveBeenCalledWith({
			password: 'placeholder',
			otp: '123456'
		});
	});

	it('has an e-mail code sent first, then asks for it', async () => {
		vi.mocked(apiDeleteTwoFactorAuth)
			.mockResolvedValueOnce('codeSent')
			.mockResolvedValueOnce('removed');
		const { onRemoved } = renderDialog('EMAIL');

		expect(screen.queryByLabelText(CODE)).toBeNull();
		type('twoFactorAuth.remove.password', 'placeholder');
		click(SEND_CODE);

		await screen.findByLabelText(CODE);
		expect(apiDeleteTwoFactorAuth).toHaveBeenLastCalledWith({
			password: 'placeholder',
			otp: ''
		});
		expect(
			screen.getByText('twoFactorAuth.remove.copy.emailSent')
		).toBeTruthy();
		expect(onRemoved).not.toHaveBeenCalled();

		type(CODE, '654321');
		click(DISABLE);

		await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
		expect(apiDeleteTwoFactorAuth).toHaveBeenLastCalledWith({
			password: 'placeholder',
			otp: '654321'
		});
	});

	it.each([
		['BAD_REQUEST', 'twoFactorAuth.remove.error.rejected'],
		['TOO_MANY_REQUESTS', 'twoFactorAuth.remove.error.tooMany']
	])(
		'shows %s as its own message and removes nothing',
		async (error, key) => {
			vi.mocked(apiDeleteTwoFactorAuth).mockRejectedValue(
				new Error(error)
			);
			const { onRemoved } = renderDialog('APP');

			type('twoFactorAuth.remove.password', 'placeholder');
			type(CODE, '000000');
			click(DISABLE);

			expect((await screen.findByRole('alert')).textContent).toBe(key);
			expect(onRemoved).not.toHaveBeenCalled();
		}
	);
});
