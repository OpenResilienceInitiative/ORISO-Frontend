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
import { RestoreAccountOutcome } from '../../api/apiPostRestoreAccount';
import {
	ACCOUNT_RESTORE_KEYS,
	AccountRestoreOffer
} from './AccountRestoreOffer';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const flush = () => act(async () => {});

const setup = (
	outcome: RestoreAccountOutcome | Promise<RestoreAccountOutcome>,
	props: Partial<React.ComponentProps<typeof AccountRestoreOffer>> = {}
) => {
	const restoreAccount = vi.fn().mockReturnValue(Promise.resolve(outcome));
	const onRestored = vi.fn();
	const onSecondFactorRequired = vi.fn();
	render(
		<AccountRestoreOffer
			username="anna"
			password="secret"
			onRestored={onRestored}
			onSecondFactorRequired={onSecondFactorRequired}
			restoreAccount={restoreAccount}
			{...props}
		/>
	);
	return { restoreAccount, onRestored, onSecondFactorRequired };
};

const action = () =>
	screen.getByRole('button', { name: ACCOUNT_RESTORE_KEYS.action });

afterEach(cleanup);

/** ORISO-Frontend#3064: taking an account deletion back from the login screen. */
describe('AccountRestoreOffer (#3064)', () => {
	it('offers the restore as a question, without claiming who deleted the account', () => {
		setup('restored');

		expect(screen.getByText(ACCOUNT_RESTORE_KEYS.offer)).toBeTruthy();
		expect(action()).toHaveProperty('disabled', false);
	});

	it('sends the typed user name and password and hands over once restored', async () => {
		const { restoreAccount, onRestored, onSecondFactorRequired } =
			setup('restored');

		fireEvent.click(action());
		await flush();

		expect(restoreAccount).toHaveBeenCalledWith(
			'anna',
			'secret',
			undefined
		);
		expect(onRestored).toHaveBeenCalledTimes(1);
		expect(onSecondFactorRequired).not.toHaveBeenCalled();
	});

	it('sends the code when the form already holds one', async () => {
		const { restoreAccount } = setup('restored', { otp: '123456' });

		fireEvent.click(action());
		await flush();

		expect(restoreAccount).toHaveBeenCalledWith('anna', 'secret', '123456');
	});

	it('asks for the code of the second factor and keeps the offer', async () => {
		const { onRestored, onSecondFactorRequired } = setup(
			'secondFactorRequired'
		);

		fireEvent.click(action());
		await flush();

		expect(onSecondFactorRequired).toHaveBeenCalledTimes(1);
		expect(onRestored).not.toHaveBeenCalled();
		expect(
			screen.getByText(ACCOUNT_RESTORE_KEYS.secondFactorRequired)
		).toBeTruthy();
		expect(action()).toHaveProperty('disabled', false);
	});

	it.each([
		['rejected', ACCOUNT_RESTORE_KEYS.rejected],
		['tooManyAttempts', ACCOUNT_RESTORE_KEYS.tooManyAttempts],
		['unavailable', ACCOUNT_RESTORE_KEYS.unavailable]
	] as const)('says why not after the outcome %s', async (outcome, text) => {
		const { onRestored } = setup(outcome);

		fireEvent.click(action());
		await flush();

		expect(screen.getByRole('status').textContent).toContain(text);
		expect(onRestored).not.toHaveBeenCalled();
	});

	it('runs one request at a time and says that it is working', async () => {
		let finish!: (outcome: RestoreAccountOutcome) => void;
		const { restoreAccount, onRestored } = setup(
			new Promise<RestoreAccountOutcome>((resolve) => {
				finish = resolve;
			})
		);

		fireEvent.click(action());
		fireEvent.click(action());

		expect(restoreAccount).toHaveBeenCalledTimes(1);
		expect(action()).toHaveProperty('disabled', true);
		expect(screen.getByRole('status').textContent).toContain(
			ACCOUNT_RESTORE_KEYS.busy
		);

		await act(async () => finish('restored'));
		expect(onRestored).toHaveBeenCalledTimes(1);
	});

	it('clears an earlier refusal when it is tried again', async () => {
		const { restoreAccount } = setup('rejected');
		fireEvent.click(action());
		await flush();
		expect(screen.getByText(ACCOUNT_RESTORE_KEYS.rejected)).toBeTruthy();

		restoreAccount.mockReturnValue(new Promise(() => undefined));
		fireEvent.click(action());

		expect(screen.queryByText(ACCOUNT_RESTORE_KEYS.rejected)).toBeNull();
	});

	it.each([
		['the login is busy', { disabled: true }],
		['there is no user name', { username: '' }],
		['there is no password', { password: '' }]
	])('cannot be started while %s', (_, props) => {
		const { restoreAccount } = setup('restored', props);

		expect(action()).toHaveProperty('disabled', true);
		fireEvent.click(action());
		expect(restoreAccount).not.toHaveBeenCalled();
	});
});
