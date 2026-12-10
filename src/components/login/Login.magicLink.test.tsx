// @vitest-environment oriso-jsdom

import * as React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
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
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { autoLogin, redirectToApp } from '../registration/autoLogin';
import { setAppConfig } from '../../utils/appConfig';
import { Login } from './Login';
import { apiConsumeMagicLinkLogin } from '../../api/apiConsumeMagicLinkLogin';
import { resetLoginHandoverForTests } from '../app/loginHandover';

/*
 * ADR-047: every sign-in is a fresh "later visit" for the advice-seeker 2FA
 * recommendation. The magic link signs in without autoLogin, so it must
 * reset the recommendation state too (Codex review on #2942).
 *
 * Harness copied from Login.handover.test.tsx: Login flicker: after "Login" the page went red → white (tenant switch
 * modal) → red (login form during Matrix token and user data) → white
 * (document load) → app. Once the credentials are accepted one handover
 * screen must cover everything until the app is ready, and the user data
 * must load in parallel with the Matrix token instead of after it.
 */

vi.mock('../registration/autoLogin', async (importOriginal) => ({
	...(await importOriginal<typeof import('../registration/autoLogin')>()),
	autoLogin: vi.fn(),
	redirectToApp: vi.fn()
}));
vi.mock('../../api/apiConsumeMagicLinkLogin', () => ({
	apiConsumeMagicLinkLogin: vi.fn()
}));
vi.mock('../auth/auth', async (importOriginal) => ({
	...(await importOriginal<typeof import('../auth/auth')>()),
	setTokens: vi.fn()
}));
vi.mock('../../api/apiPatchUserData', () => ({
	apiPatchUserData: vi.fn()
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
vi.mock('../app/appChunks', () => ({
	prefetchAppChunks: vi.fn(),
	warmCryptoEngine: vi.fn(),
	warmWhenIdle: vi.fn(() => () => undefined)
}));
vi.mock('../twoFactorAuth/TwoFactorAuthResendMail', () => ({
	TwoFactorAuthResendMail: ({ onResend }: any) => (
		<button type="button" data-cy="test-resend" onClick={() => onResend()}>
			resend
		</button>
	)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const ENQUIRY_MARKER = 'oriso.twoFactorRecommendation.enquirySent.asker-a';
const DISMISSAL = 'oriso.twoFactorRecommendation.dismissed.asker-a';

const openMagicLink = (reloadUserData: ReturnType<typeof vi.fn>) =>
	render(
		<MemoryRouter initialEntries={['/login?magicToken=one-time-token']}>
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
						value={{ userData: null, reloadUserData } as any}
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

beforeEach(() => {
	vi.mocked(autoLogin).mockReset();
	vi.mocked(redirectToApp).mockReset();
	vi.mocked(apiPatchUserData)
		.mockReset()
		.mockResolvedValue({} as never);
	vi.mocked(apiConsumeMagicLinkLogin).mockReset();
	setAppConfig({ blockConsultantAppLogin: false } as never);
	window.localStorage.clear();
	window.sessionStorage.clear();
	resetLoginHandoverForTests();
});

afterEach(() => cleanup());

describe('Login with a magic link (ADR-047)', () => {
	it('starts a fresh sign-in for the 2FA recommendation', async () => {
		window.localStorage.setItem(ENQUIRY_MARKER, '1');
		window.localStorage.setItem(DISMISSAL, '1');
		vi.mocked(apiConsumeMagicLinkLogin).mockResolvedValue({
			access_token: 'magic-access',
			expires_in: 300,
			refresh_token: 'magic-refresh',
			refresh_expires_in: 600
		} as never);
		const reloadUserData = vi.fn(() => new Promise(() => undefined));

		openMagicLink(reloadUserData);

		await waitFor(() => expect(reloadUserData).toHaveBeenCalled());
		expect(window.localStorage.getItem(ENQUIRY_MARKER)).toBeNull();
		expect(window.localStorage.getItem(DISMISSAL)).toBeNull();
	});
});
