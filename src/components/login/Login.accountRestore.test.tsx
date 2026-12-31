// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	LocaleContext,
	TenantContext,
	UserDataContext
} from '../../globalState';
import { GlobalComponentContext } from '../../globalState/provider/GlobalComponentContext';
import { UrlParamsContext } from '../../globalState/provider/UrlParamsProvider';
import { FETCH_ERRORS, FetchErrorWithOptions } from '../../api';
import { apiPostRestoreAccount } from '../../api/apiPostRestoreAccount';
import { autoLogin } from '../registration/autoLogin';
import { setAppConfig } from '../../utils/appConfig';
import { ACCOUNT_RESTORE_KEYS } from './AccountRestoreOffer';
import { Login } from './Login';
import { LOGIN_ERROR_KEYS } from './loginErrorResolution';

/*
 * ORISO-Frontend#3064: an advice seeker who deleted their own account takes
 * that back from the login screen. These tests drive the real Login screen
 * and stub the token request and the restore request.
 */

vi.mock('../registration/autoLogin', async (importOriginal) => ({
	...(await importOriginal<typeof import('../registration/autoLogin')>()),
	autoLogin: vi.fn(),
	redirectToApp: vi.fn()
}));
vi.mock('../../api/apiPostRestoreAccount', () => ({
	apiPostRestoreAccount: vi.fn()
}));
vi.mock('../stageLayout/StageLayout', () => ({
	StageLayout: ({ children }: any) => <div>{children}</div>
}));
vi.mock('./LoginSecurityExplainer', () => ({
	LoginSecurityExplainer: () => null
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ urls: { toRegistration: '' } })
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const refusal = (description: string) =>
	new FetchErrorWithOptions(FETCH_ERRORS.BAD_REQUEST, {
		data: { error: 'invalid_grant', error_description: description }
	});

const flush = () =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(0);
	});

const renderLogin = () =>
	render(
		<MemoryRouter initialEntries={['/login']}>
			<LocaleContext.Provider
				value={
					{
						locale: 'de',
						initLocale: 'de',
						selectableLocales: []
					} as any
				}
			>
				<TenantContext.Provider value={{ tenant: null } as any}>
					<UserDataContext.Provider
						value={
							{ userData: null, reloadUserData: vi.fn() } as any
						}
					>
						<GlobalComponentContext.Provider
							value={{ Stage: () => null } as any}
						>
							<UrlParamsContext.Provider
								value={
									{ consultant: null, loaded: true } as any
								}
							>
								<Login />
							</UrlParamsContext.Provider>
						</GlobalComponentContext.Provider>
					</UserDataContext.Provider>
				</TenantContext.Provider>
			</LocaleContext.Provider>
		</MemoryRouter>
	);

const type = (container: HTMLElement, selector: string, value: string) =>
	fireEvent.change(container.querySelector(selector) as HTMLInputElement, {
		target: { value }
	});

/** Types user name and password and submits; the login is refused with `error`. */
const loginRefusedWith = async (error: Error) => {
	vi.mocked(autoLogin).mockRejectedValueOnce(error);
	const view = renderLogin();
	type(view.container, '#username', 'anna');
	type(view.container, '#passwordInput', 'secret');
	fireEvent.keyUp(view.container.querySelector('#passwordInput')!, {
		key: 'Enter'
	});
	await flush();
	expect(autoLogin).toHaveBeenCalledTimes(1);
	return view;
};

const offer = () => screen.queryByText(ACCOUNT_RESTORE_KEYS.offer);
const restoreButton = () =>
	screen.getByRole('button', { name: ACCOUNT_RESTORE_KEYS.action });

beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(autoLogin).mockReset();
	vi.mocked(apiPostRestoreAccount).mockReset();
	setAppConfig({ blockConsultantAppLogin: false } as never);
	window.localStorage.clear();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('Login: taking an account deletion back (#3064)', () => {
	it('offers the restore under the message of a deleted account', async () => {
		await loginRefusedWith(refusal('Account disabled'));

		expect(screen.getByText(LOGIN_ERROR_KEYS.ACCOUNT_DELETED)).toBeTruthy();
		expect(offer()).toBeTruthy();
	});

	it('does not offer it for wrong credentials', async () => {
		await loginRefusedWith(refusal('Invalid user credentials'));

		expect(offer()).toBeNull();
	});

	it('restores with the typed user name and password and then logs in', async () => {
		await loginRefusedWith(refusal('Account disabled'));
		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce('restored');
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));

		fireEvent.click(restoreButton());
		await flush();

		expect(apiPostRestoreAccount).toHaveBeenCalledWith(
			'anna',
			'secret',
			undefined
		);
		expect(autoLogin).toHaveBeenCalledTimes(2);
		expect(vi.mocked(autoLogin).mock.calls[1][0]).toMatchObject({
			username: 'anna',
			password: 'secret'
		});
		expect(vi.mocked(autoLogin).mock.calls[1][0]).not.toHaveProperty('otp');
		expect(offer()).toBeNull();
		expect(screen.queryByText(LOGIN_ERROR_KEYS.ACCOUNT_DELETED)).toBeNull();
	});

	it('opens the code field for an account with a second factor and sends the code next', async () => {
		const { container } = await loginRefusedWith(
			refusal('Account disabled')
		);
		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce(
			'secondFactorRequired'
		);

		fireEvent.click(restoreButton());
		await flush();

		expect(container.querySelector('#otp')?.closest('[inert]')).toBeNull();
		expect(offer()).toBeTruthy();
		expect(
			screen.getByText(ACCOUNT_RESTORE_KEYS.secondFactorRequired)
		).toBeTruthy();

		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce('restored');
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));
		type(container, '#otp', '123456');
		fireEvent.click(restoreButton());
		await flush();

		expect(apiPostRestoreAccount).toHaveBeenLastCalledWith(
			'anna',
			'secret',
			'123456'
		);
		// The code went into the restore; the login asks for a fresh one.
		expect(vi.mocked(autoLogin).mock.calls[1][0]).not.toHaveProperty('otp');
	});

	it('keeps the offer and says so when the restore is refused', async () => {
		await loginRefusedWith(refusal('Account disabled'));
		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce('rejected');

		fireEvent.click(restoreButton());
		await flush();

		expect(screen.getByText(ACCOUNT_RESTORE_KEYS.rejected)).toBeTruthy();
		expect(autoLogin).toHaveBeenCalledTimes(1);
		expect(offer()).toBeTruthy();
	});

	it.each(['#username', '#passwordInput'])(
		'ignores a late restore success after editing %s',
		async (selector) => {
			const { container } = await loginRefusedWith(
				refusal('Account disabled')
			);
			let finish!: () => void;
			vi.mocked(apiPostRestoreAccount).mockReturnValueOnce(
				new Promise((resolve) => {
					finish = () => resolve('restored');
				})
			);
			fireEvent.click(restoreButton());
			type(container, selector, 'changed');
			type(
				container,
				selector,
				selector === '#username' ? 'anna' : 'secret'
			);
			finish();
			await flush();
			expect(autoLogin).toHaveBeenCalledTimes(1);
			expect(offer()).toBeNull();
		}
	);

	it('ignores a late restore challenge after another login attempt', async () => {
		const { container } = await loginRefusedWith(
			refusal('Account disabled')
		);
		let finish!: () => void;
		vi.mocked(apiPostRestoreAccount).mockReturnValueOnce(
			new Promise((resolve) => {
				finish = () => resolve('secondFactorRequired');
			})
		);
		fireEvent.click(restoreButton());
		vi.mocked(autoLogin).mockRejectedValueOnce(refusal('Account disabled'));
		fireEvent.keyUp(container.querySelector('#passwordInput')!, {
			key: 'Enter'
		});
		await flush();
		expect(autoLogin).toHaveBeenCalledTimes(2);
		finish();
		await flush();
		expect(
			container.querySelector('#otp')?.closest('[inert]')
		).toBeTruthy();
		expect(
			screen.queryByText(ACCOUNT_RESTORE_KEYS.secondFactorRequired)
		).toBeNull();
	});

	it('takes the offer away when another user name or password is typed', async () => {
		const { container } = await loginRefusedWith(
			refusal('Account disabled')
		);

		type(container, '#passwordInput', 'another');

		expect(offer()).toBeNull();
	});

	it('lets the login be sent again when it fails right after a restore with a code', async () => {
		const { container } = await loginRefusedWith(
			refusal('Account disabled')
		);
		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce(
			'secondFactorRequired'
		);
		fireEvent.click(restoreButton());
		await flush();
		type(container, '#otp', '123456');

		// The restore goes through, the login after it fails on the network.
		vi.mocked(apiPostRestoreAccount).mockResolvedValueOnce('restored');
		vi.mocked(autoLogin).mockRejectedValueOnce(new Error('network down'));
		fireEvent.click(restoreButton());
		await flush();
		expect(autoLogin).toHaveBeenCalledTimes(2);

		// The used code is gone and the code field is closed again, so
		// user name and password alone are enough for the next try.
		expect(
			container.querySelector('#otp')?.closest('[inert]')
		).not.toBeNull();
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));
		fireEvent.keyUp(container.querySelector('#passwordInput')!, {
			key: 'Enter'
		});
		await flush();

		expect(autoLogin).toHaveBeenCalledTimes(3);
		expect(vi.mocked(autoLogin).mock.calls[2][0]).not.toHaveProperty('otp');
	});

	it('takes the offer away when the page comes back from the browser history', async () => {
		await loginRefusedWith(refusal('Account disabled'));
		expect(offer()).toBeTruthy();

		act(() => {
			window.dispatchEvent(
				Object.assign(new Event('pageshow'), { persisted: true })
			);
		});

		expect(offer()).toBeNull();
	});
});
