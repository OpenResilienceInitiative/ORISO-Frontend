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
import { autoLogin } from '../registration/autoLogin';
import { setAppConfig } from '../../utils/appConfig';
import { Login } from './Login';

/*
 * ORISO-UserService#1338, slice 2: the e-mail code step of the app login.
 * Keycloak answers a password grant without a code with a 400 challenge and
 * mails a code; asking again without a code mails a new one. These tests
 * drive the real Login screen and stub only the token request.
 */

vi.mock('../registration/autoLogin', async (importOriginal) => ({
	...(await importOriginal<typeof import('../registration/autoLogin')>()),
	autoLogin: vi.fn(),
	redirectToApp: vi.fn()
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

// Interpolated values are appended so the countdown is observable.
const translate = (key: string, options?: Record<string, unknown>) =>
	options?.time ? `${key} ${options.time}` : key;
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: translate })
}));

const RESEND = 'twoFactorAuth.activate.email.resend.new';
const COUNTDOWN = 'twoFactorAuth.activate.email.resend.countdown';
const SENT = 'twoFactorAuth.activate.email.resend.sent';

const emailChallenge = (extra: Record<string, unknown> = {}) =>
	new FetchErrorWithOptions(FETCH_ERRORS.BAD_REQUEST, {
		data: {
			error: 'invalid_grant',
			error_description: 'Missing totp',
			otpType: 'EMAIL',
			...extra
		}
	});

const refusedCode = () =>
	new FetchErrorWithOptions(FETCH_ERRORS.BAD_REQUEST, {
		data: {
			error: 'invalid_grant',
			error_description: 'Invalid user credentials'
		}
	});

const flush = () =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(0);
	});

const elapse = (ms: number) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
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

/** Signs in with username and password and lands on the e-mail code step. */
const reachEmailCodeStep = async (challenge = emailChallenge()) => {
	vi.mocked(autoLogin).mockRejectedValueOnce(challenge);
	const view = renderLogin();
	expect(
		view.container.querySelector('#otp')?.closest('[inert]')
	).toBeTruthy();
	fireEvent.change(
		view.container.querySelector('#username') as HTMLInputElement,
		{ target: { value: 'berater@example.org' } }
	);
	const password = view.container.querySelector(
		'#passwordInput'
	) as HTMLInputElement;
	fireEvent.change(password, { target: { value: 'secret' } });
	fireEvent.keyUp(password, { key: 'Enter' });
	await flush();
	expect(autoLogin).toHaveBeenCalledTimes(1);
	expect(view.container.querySelector('#otp')?.closest('[inert]')).toBeNull();
	return view;
};

const resendButton = () =>
	screen.getByRole('button', {
		name: new RegExp(`^(${RESEND}|${COUNTDOWN})`)
	});

const queryResendButton = () =>
	screen.queryByRole('button', {
		name: new RegExp(`^(${RESEND}|${COUNTDOWN})`)
	});

const status = () => screen.getByRole('status');

beforeEach(() => {
	vi.useFakeTimers();
	vi.mocked(autoLogin).mockReset();
	setAppConfig({ blockConsultantAppLogin: false } as never);
	window.localStorage.clear();
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('Login e-mail code: resend link (#1338)', () => {
	it('keeps a submitted code intact and returns focus when the attempt fails', async () => {
		const { container } = await reachEmailCodeStep();
		const code = container.querySelector<HTMLInputElement>('#otp')!;
		expect(document.activeElement).toBe(code);
		let rejectAttempt!: (reason: Error) => void;
		vi.mocked(autoLogin).mockReturnValueOnce(
			new Promise((_, reject) => {
				rejectAttempt = reject;
			})
		);
		fireEvent.change(code, { target: { value: '654321' } });
		fireEvent.keyUp(code, { key: 'Enter' });
		// The status names the first real step of the sign-in (#2446).
		expect(
			screen.getByText('login.progress.secure', {
				selector: '[role="status"]'
			})
		).toBeTruthy();
		expect(code.closest('.loginForm__pane')?.hasAttribute('inert')).toBe(
			true
		);
		expect(vi.mocked(autoLogin).mock.calls[1][0].otp).toBe('654321');
		await act(async () => rejectAttempt(new Error('keycloakLogin')));
		await flush();
		expect(screen.queryByText('login.progress.secure')).toBeNull();
		expect(code.closest('[inert]')).toBeNull();
		expect(code.value).toBe('654321');
		expect(document.activeElement).toBe(code);
	});

	it('keeps quiet while the first mail is on its way, then offers a new code', async () => {
		await reachEmailCodeStep();
		await elapse(29000);
		expect(queryResendButton()).toBeNull();

		await elapse(1000);
		expect(resendButton().textContent).toBe(RESEND);
		expect(resendButton().getAttribute('aria-disabled')).not.toBe('true');
	});

	it('counts down 30 s after a resend and sends nothing while it runs', async () => {
		await reachEmailCodeStep();
		await elapse(30000);
		vi.mocked(autoLogin).mockRejectedValueOnce(emailChallenge());
		fireEvent.click(resendButton());
		await flush();
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 0:30`);
		expect(resendButton().getAttribute('aria-disabled')).toBe('true');

		fireEvent.click(resendButton());
		await flush();
		expect(autoLogin).toHaveBeenCalledTimes(2);
		await elapse(3000);
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 0:27`);
	});

	it('offers a new code at once when the code was refused', async () => {
		const { container } = await reachEmailCodeStep();
		const code = container.querySelector<HTMLInputElement>('#otp')!;
		vi.mocked(autoLogin).mockRejectedValueOnce(refusedCode());
		fireEvent.change(code, { target: { value: '654321' } });
		fireEvent.keyUp(code, { key: 'Enter' });
		await flush();
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 0:30`);
	});

	it('does not offer a new code because of an outage', async () => {
		const { container } = await reachEmailCodeStep();
		const code = container.querySelector<HTMLInputElement>('#otp')!;
		vi.mocked(autoLogin).mockRejectedValueOnce(new Error('network'));
		fireEvent.change(code, { target: { value: '654321' } });
		fireEvent.keyUp(code, { key: 'Enter' });
		await flush();
		expect(
			screen.getByText('login.warning.failed.unavailable')
		).toBeTruthy();
		expect(queryResendButton()).toBeNull();
	});

	it('offers nothing new while a sign-in is running', async () => {
		const { container } = await reachEmailCodeStep();
		const code = container.querySelector<HTMLInputElement>('#otp')!;
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => undefined));
		fireEvent.change(code, { target: { value: '654321' } });
		fireEvent.keyUp(code, { key: 'Enter' });
		await elapse(40000);
		expect(queryResendButton()).toBeNull();
	});

	it('never mentions an e-mail when the code comes from an app', async () => {
		await reachEmailCodeStep(emailChallenge({ otpType: 'APP' }));
		expect(
			screen.queryByText('twoFactorAuth.activate.email.resend.hint')
		).toBeNull();
		await elapse(60000);
		expect(queryResendButton()).toBeNull();
		expect(
			screen.getByText('twoFactorAuth.activate.app.hint')
		).toBeTruthy();
	});

	it('sends one new code on the first click and ignores a quick second click', async () => {
		await reachEmailCodeStep();
		await elapse(30000);

		vi.mocked(autoLogin).mockRejectedValueOnce(emailChallenge());
		fireEvent.click(resendButton());
		fireEvent.click(resendButton());
		await flush();
		fireEvent.click(resendButton());
		await flush();

		expect(autoLogin).toHaveBeenCalledTimes(2);
		expect(vi.mocked(autoLogin).mock.calls[1][0]).not.toHaveProperty('otp');
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 0:30`);
	});

	it('says "sent" only after the server has answered with the challenge', async () => {
		await reachEmailCodeStep();
		await elapse(30000);

		let answer!: (error: unknown) => void;
		vi.mocked(autoLogin).mockReturnValueOnce(
			new Promise((_, reject) => {
				answer = reject;
			})
		);
		fireEvent.click(resendButton());
		await flush();
		expect(status().textContent).not.toContain(SENT);

		await act(async () => answer(emailChallenge()));
		await flush();
		expect(status().textContent).toContain(SENT);
	});

	it('shows an error instead of "sent" when the request fails, and allows a retry', async () => {
		await reachEmailCodeStep();
		await elapse(30000);

		vi.mocked(autoLogin).mockRejectedValueOnce(new Error('keycloakLogin'));
		fireEvent.click(resendButton());
		await flush();

		expect(status().textContent).not.toContain(SENT);
		expect(status().textContent).toContain(
			'twoFactorAuth.activate.email.resend.failed'
		);
		expect(resendButton().textContent).toBe(RESEND);
	});

	it('explains the limit when the server refuses with 429', async () => {
		await reachEmailCodeStep();
		await elapse(30000);

		vi.mocked(autoLogin).mockRejectedValueOnce(
			new Error(FETCH_ERRORS.TOO_MANY_REQUESTS)
		);
		fireEvent.click(resendButton());
		await flush();

		expect(status().textContent).toContain(
			'twoFactorAuth.activate.email.resend.tooMany'
		);
		expect(status().textContent).not.toContain(SENT);
	});

	/*
	 * Review of ORISO-Admin#1124, same defect here: after the mail cap,
	 * Keycloak answers 429 with otpType EMAIL and the remaining wait. The
	 * code from the last mail still works.
	 */
	const codeLimit = (resendAvailableInSeconds = 745) =>
		new FetchErrorWithOptions(FETCH_ERRORS.TOO_MANY_REQUESTS, {
			data: {
				error: 'invalid_grant',
				error_description: 'Too many codes requested',
				otpType: 'EMAIL',
				resendAvailableInSeconds
			}
		});

	it('shows the code field with the server wait when the first sign-in hits the code limit', async () => {
		const view = await reachEmailCodeStep(codeLimit());

		expect(
			view.container.querySelector('.loginForm__otp--active')
		).not.toBeNull();
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 12:25`);
		expect(resendButton().getAttribute('aria-disabled')).toBe('true');
		expect(status().textContent).toContain(
			'twoFactorAuth.activate.email.resend.tooMany'
		);
		expect(
			screen.queryByText('login.warning.failed.tooManyRequests')
		).toBeNull();
	});

	it('counts down the server wait, not 30 s, when a resend meets the code limit', async () => {
		await reachEmailCodeStep();
		await elapse(30000);

		vi.mocked(autoLogin).mockRejectedValueOnce(codeLimit());
		fireEvent.click(resendButton());
		await flush();

		expect(status().textContent).toContain(
			'twoFactorAuth.activate.email.resend.tooMany'
		);
		expect(resendButton().textContent).toBe(`${COUNTDOWN} 12:25`);
	});

	it('uses the wait time the server sends with the challenge', async () => {
		await reachEmailCodeStep(
			emailChallenge({ resendAvailableInSeconds: 12 })
		);

		await elapse(11000);
		expect(queryResendButton()).toBeNull();
		await elapse(1000);
		expect(resendButton().textContent).toBe(RESEND);
	});

	it('states that only the latest code is valid once there is a second one', async () => {
		const onlyLatest = 'twoFactorAuth.activate.email.resend.onlyLatest';
		await reachEmailCodeStep();
		expect(screen.queryByText(onlyLatest)).toBeNull();

		await elapse(30000);
		vi.mocked(autoLogin).mockRejectedValueOnce(emailChallenge());
		fireEvent.click(resendButton());
		await flush();
		expect(screen.getByText(onlyLatest)).toBeTruthy();
	});
});

describe('Login one-time code stays out of the page HTML (FE#2582)', () => {
	it('sends the typed code without a value attribute or React warnings', async () => {
		const consoleError = vi.spyOn(console, 'error');
		const { container } = await reachEmailCodeStep();
		const code = container.querySelector<HTMLInputElement>('#otp')!;
		expect(code.getAttribute('autocomplete')).toBe('one-time-code');
		fireEvent.change(code, { target: { value: '654321' } });
		expect(code.value).toBe('654321');
		expect(code.getAttribute('value') ?? '').not.toContain('654321');
		expect(container.innerHTML).not.toContain('654321');
		// Stays pending: this test is about the field, not the session.
		vi.mocked(autoLogin).mockReturnValueOnce(new Promise(() => {}));
		fireEvent.keyUp(code, { key: 'Enter' });
		expect(vi.mocked(autoLogin).mock.calls[1][0].otp).toBe('654321');
		expect(consoleError).not.toHaveBeenCalled();
	});
});
