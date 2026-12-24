import {
	clearLoginRecoveryPassword,
	consumeLoginRecoveryPassword,
	stageLoginRecoveryPassword
} from '../../services/loginRecoveryHandoff';
// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	autoLogin,
	buildAppRedirectPath,
	getPostRegistrationGroupChatId,
	getPostRegistrationSessionId,
	redirectToApp
} from './autoLogin';
import { getKeycloakAccessToken } from '../sessionCookie/getKeycloakAccessToken';
import {
	getMatrixAccessToken,
	persistMatrixLoginData
} from '../sessionCookie/getMatrixAccessToken';
import { setTokens } from '../auth/auth';
import { getBudibaseAccessToken } from '../sessionCookie/getBudibaseAccessToken';
import { parseJwt } from '../../utils/parseJWT';
import {
	clearAuthSession,
	isConsultantAccessToken
} from '../auth/consultantLoginBlock';

const mockAppConfig = vi.hoisted(() => ({
	multitenancyWithSingleDomainEnabled: false,
	useTenantService: false,
	blockConsultantAppLogin: false,
	urls: {
		redirectToApp: '/sessions'
	}
}));

vi.mock('../sessionCookie/getKeycloakAccessToken', () => ({
	getKeycloakAccessToken: vi.fn()
}));

vi.mock('../sessionCookie/getMatrixAccessToken', () => ({
	getMatrixAccessToken: vi.fn(),
	persistMatrixLoginData: vi.fn()
}));

vi.mock('../../utils/encryptionHelpers', () => ({
	encodeUsername: vi.fn((username: string) => `encoded:${username}`)
}));

vi.mock('../auth/auth', () => ({
	setTokens: vi.fn()
}));

vi.mock('../../api', () => ({
	FETCH_ERRORS: { UNAUTHORIZED: 'UNAUTHORIZED' }
}));

vi.mock('../sessionCookie/getBudibaseAccessToken', () => ({
	getBudibaseAccessToken: vi.fn()
}));

vi.mock('../../utils/appConfig', () => ({
	appConfig: mockAppConfig
}));

vi.mock('../../utils/parseJWT', () => ({
	parseJwt: vi.fn()
}));

vi.mock('../auth/consultantLoginBlock', () => ({
	clearAuthSession: vi.fn(),
	CONSULTANT_LOGIN_BLOCKED_ERROR: 'CONSULTANT_LOGIN_BLOCKED',
	isConsultantAccessToken: vi.fn()
}));

const keycloakResponse = {
	data: {},
	access_token: 'keycloak-access',
	expires_in: 300,
	refresh_token: 'keycloak-refresh',
	refresh_expires_in: 600
};

const matrixResponse = {
	accessToken: 'matrix-access',
	deviceId: 'ORISO_WEB_DEVICE',
	homeserverUrl: 'https://matrix.oriso-dev.site',
	userId: '@shanzae:matrix.oriso-dev.site'
};

describe('autoLogin', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		clearLoginRecoveryPassword();
		mockAppConfig.multitenancyWithSingleDomainEnabled = false;
		mockAppConfig.useTenantService = false;
		mockAppConfig.blockConsultantAppLogin = false;
		mockAppConfig.urls.redirectToApp = '/sessions';
		vi.mocked(getKeycloakAccessToken).mockResolvedValue(keycloakResponse);
		vi.mocked(getMatrixAccessToken).mockResolvedValue(matrixResponse);
		vi.mocked(isConsultantAccessToken).mockReturnValue(false);
	});

	it('stages a one-use password only after complete OTP authentication and Matrix login', async () => {
		await autoLogin({
			username: 'synthetic',
			password: 'synthetic-password',
			otp: '123456'
		});
		expect(getKeycloakAccessToken).toHaveBeenCalledWith(
			'synthetic',
			'synthetic-password',
			'123456'
		);
		expect(await consumeLoginRecoveryPassword(matrixResponse.userId)).toBe(
			'synthetic-password'
		);
		expect(
			await consumeLoginRecoveryPassword(matrixResponse.userId)
		).toBeNull();
	});
	it('ignores a delayed token exchange after the form invalidates that attempt', async () => {
		let active = true;
		let complete!: (data: typeof keycloakResponse) => void;
		vi.mocked(getKeycloakAccessToken).mockReturnValueOnce(
			new Promise((resolve) => {
				complete = resolve;
			})
		);
		const attempt = autoLogin({
			username: 'fixture',
			password: 'fixture',
			isCurrentAttempt: () => active
		});
		active = false;
		complete(keycloakResponse);
		await attempt;
		expect(setTokens).not.toHaveBeenCalled();
		expect(getMatrixAccessToken).not.toHaveBeenCalled();
	});

	it('clears a stale handoff and never stages credentials when OTP is required or rejected', async () => {
		await stageLoginRecoveryPassword(
			matrixResponse.userId,
			'stale-synthetic'
		);
		vi.mocked(getKeycloakAccessToken).mockRejectedValue(
			new Error('OTP_REQUIRED')
		);
		await expect(
			autoLogin({ username: 'synthetic', password: 'synthetic-password' })
		).rejects.toThrow();
		expect(
			await consumeLoginRecoveryPassword(matrixResponse.userId)
		).toBeNull();
		expect(getMatrixAccessToken).not.toHaveBeenCalled();
	});

	it('checks the tenant before persisting a grant or starting Matrix', async () => {
		mockAppConfig.useTenantService = true;
		vi.mocked(parseJwt).mockReturnValue({ tenantId: 31 });
		await expect(
			autoLogin({
				username: 'synthetic',
				password: 'synthetic-password',
				tenantData: { id: 32, settings: {} } as any
			})
		).rejects.toThrow('UNAUTHORIZED');
		expect(setTokens).not.toHaveBeenCalled();
		expect(getMatrixAccessToken).not.toHaveBeenCalled();
	});

	// The consultant login block (PR #273 originally blocked EVERY counsellor
	// because it keyed on the bare `consultant` realm role). isConsultantAccessToken
	// itself is covered in consultantLoginBlock.test.ts; these lock the autoLogin
	// integration: the block only fires when the flag is on AND the token is a
	// consultant, and it clears the session instead of leaving a half-login.
	describe('consultant app-login block', () => {
		it('blocks and clears the session when the flag is on and the token is a consultant', async () => {
			mockAppConfig.blockConsultantAppLogin = true;
			vi.mocked(isConsultantAccessToken).mockReturnValue(true);

			await expect(
				autoLogin({
					username: 'consultant@example.com',
					password: 'secret!',
					tenantData: { settings: {} } as any
				})
			).rejects.toThrow('CONSULTANT_LOGIN_BLOCKED');

			// Keycloak login sets tokens first; the block then clears the session
			// and aborts before Matrix login proceeds.
			expect(clearAuthSession).toHaveBeenCalledTimes(1);
			expect(getMatrixAccessToken).not.toHaveBeenCalled();
			expect(persistMatrixLoginData).not.toHaveBeenCalled();
		});

		it('allows a consultant when the flag is off', async () => {
			mockAppConfig.blockConsultantAppLogin = false;
			vi.mocked(isConsultantAccessToken).mockReturnValue(true);

			await autoLogin({
				username: 'consultant@example.com',
				password: 'secret!',
				tenantData: { settings: {} } as any
			});

			expect(clearAuthSession).not.toHaveBeenCalled();
			expect(setTokens).toHaveBeenCalled();
		});

		it('allows a non-consultant (asker) even when the flag is on', async () => {
			mockAppConfig.blockConsultantAppLogin = true;
			vi.mocked(isConsultantAccessToken).mockReturnValue(false);

			await autoLogin({
				username: 'asker@example.com',
				password: 'secret!',
				tenantData: { settings: {} } as any
			});

			expect(clearAuthSession).not.toHaveBeenCalled();
			expect(setTokens).toHaveBeenCalled();
		});
	});

	it('logs in with Keycloak, stores auth tokens, and persists Matrix login data', async () => {
		await autoLogin({
			username: 'shanzae@example.com',
			password: 'secret!',
			tenantData: { settings: {} } as any
		});

		expect(getKeycloakAccessToken).toHaveBeenCalledWith(
			'shanzae%40example.com',
			'secret!',
			null
		);
		expect(setTokens).toHaveBeenCalledWith(
			'keycloak-access',
			300,
			'keycloak-refresh',
			600
		);
		expect(getMatrixAccessToken).toHaveBeenCalledWith();
		expect(persistMatrixLoginData).toHaveBeenCalledWith(matrixResponse);
	});

	it('retries with the legacy encoded username when entered username login is unauthorized', async () => {
		vi.mocked(getKeycloakAccessToken)
			.mockRejectedValueOnce(new Error('UNAUTHORIZED'))
			.mockResolvedValueOnce(keycloakResponse);

		await autoLogin({
			username: 'shanzae@example.com',
			password: 'secret!',
			tenantData: { settings: {} } as any
		});

		expect(getKeycloakAccessToken).toHaveBeenNthCalledWith(
			1,
			'shanzae%40example.com',
			'secret!',
			null
		);
		expect(getKeycloakAccessToken).toHaveBeenNthCalledWith(
			2,
			'encoded:shanzae@example.com',
			'secret!',
			null
		);
	});

	it('starts a fresh sign-in for the 2FA recommendation (ADR-047)', async () => {
		localStorage.setItem(
			'oriso.twoFactorRecommendation.enquirySent.asker-a',
			'1'
		);

		await autoLogin({
			username: 'shanzae@example.com',
			password: 'secret!',
			tenantData: { settings: {} } as any
		});

		expect(
			localStorage.getItem(
				'oriso.twoFactorRecommendation.enquirySent.asker-a'
			)
		).toBeNull();
	});

	it('throws unauthorized when tenant validation fails', async () => {
		mockAppConfig.useTenantService = true;
		vi.mocked(parseJwt).mockReturnValue({ tenantId: 'tenant-from-token' });

		await expect(
			autoLogin({
				username: 'shanzae@example.com',
				password: 'secret!',
				tenantData: { id: 'selected-tenant', settings: {} } as any
			})
		).rejects.toThrow('UNAUTHORIZED');

		expect(getMatrixAccessToken).not.toHaveBeenCalled();
	});

	it('continues login when Matrix login data cannot be loaded', async () => {
		vi.mocked(getMatrixAccessToken).mockRejectedValue(
			new Error('matrix unavailable')
		);

		await autoLogin({
			username: 'shanzae@example.com',
			password: 'secret!',
			tenantData: { settings: {} } as any
		});

		expect(setTokens).toHaveBeenCalled();
		expect(persistMatrixLoginData).not.toHaveBeenCalled();
	});

	it('loads Budibase access token when feature tools are enabled', async () => {
		await autoLogin({
			username: 'shanzae@example.com',
			password: 'secret!',
			tenantData: {
				settings: {
					featureToolsEnabled: true
				}
			} as any
		});

		expect(getBudibaseAccessToken).toHaveBeenCalledWith(
			'shanzae%40example.com',
			'secret!',
			{ featureToolsEnabled: true }
		);
	});
});

describe('getPostRegistrationGroupChatId', () => {
	it('preserves the group chat deep link through registration', () => {
		expect(
			getPostRegistrationGroupChatId('?gcid=%21room%3Amatrix.localhost')
		).toBe('!room:matrix.localhost');
	});

	it('returns undefined without a group chat deep link', () => {
		expect(
			getPostRegistrationGroupChatId('?topic=counseling')
		).toBeUndefined();
	});

	it.each(['?gcid=', '?gcid=%20%20%20'])(
		'returns undefined for an empty group chat deep link',
		(search) => {
			expect(getPostRegistrationGroupChatId(search)).toBeUndefined();
		}
	);
});

describe('getPostRegistrationSessionId', () => {
	it('reads the first asker session id from the session list payload', () => {
		expect(
			getPostRegistrationSessionId({
				sessions: [{ session: { id: 102900 } }]
			})
		).toBe('102900');
	});

	it('returns undefined when the session list is empty', () => {
		expect(getPostRegistrationSessionId({ sessions: [] })).toBeUndefined();
		expect(getPostRegistrationSessionId(undefined)).toBeUndefined();
	});
});

describe('redirectToApp', () => {
	it('uses client-side navigation instead of a hard reload', () => {
		const navigate = vi.fn();
		const hrefBefore = window.location.href;

		redirectToApp(undefined, { navigate });

		expect(navigate).toHaveBeenCalledWith('/sessions');
		expect(window.location.href).toBe(hrefBefore);
	});

	it('navigates to the asker session route when a session id is known', () => {
		const navigate = vi.fn();

		redirectToApp(undefined, { navigate, sessionId: 102900 });

		expect(navigate).toHaveBeenCalledWith(
			'/sessions/user/view/session/102900'
		);
	});

	it('preserves the group chat deep link on the session route', () => {
		const navigate = vi.fn();

		redirectToApp('!room:matrix.localhost', {
			navigate,
			sessionId: 7
		});

		expect(navigate).toHaveBeenCalledWith(
			`/sessions/user/view/session/7?${new URLSearchParams({
				gcid: '!room:matrix.localhost'
			}).toString()}`
		);
	});

	/**
	 * #1208 job 2 — the post-registration hop must stay a *document*
	 * navigation. A browser only offers to save the credentials it watched
	 * the user type when the submitted form is followed by a real page load;
	 * a same-document react-router hop leaves the submission unconfirmed and
	 * the save prompt never appears. Chromium, Gecko and WebKit all behave
	 * this way, which is why the fix is the navigation and not the
	 * Chromium-only Credential Management API (see #825 and
	 * `playwright/credential-saving.crossbrowser.spec.ts`).
	 */
	it('falls back to a document navigation when no navigate is supplied', () => {
		const assign = vi.fn();
		const original = Object.getOwnPropertyDescriptor(window, 'location');
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: { ...window.location, assign }
		});

		try {
			redirectToApp(undefined, { sessionId: 34 });

			expect(assign).toHaveBeenCalledWith(
				'/sessions/user/view/session/34'
			);
		} finally {
			if (original) {
				Object.defineProperty(window, 'location', original);
			}
		}
	});
});

describe('redirectToApp restorePath (#1193 Job 3: resume last session)', () => {
	it('returns to the selected email switch after login', () => {
		expect(
			buildAppRedirectPath(
				undefined,
				undefined,
				'/sessions/consultant/sessionView/session/3363',
				'/profile/einstellungen/email?mail=tagesuebersicht'
			)
		).toBe('/profile/einstellungen/email?mail=tagesuebersicht');
	});

	it('rejects an external email-settings return target', () => {
		expect(
			buildAppRedirectPath(
				undefined,
				undefined,
				null,
				'https://evil.example/profile/einstellungen/email'
			)
		).toBe('/sessions');
	});

	// #1795: signed in from a direct link, back to that link.
	it('returns to the direct link the person signed in from', () => {
		expect(
			buildAppRedirectPath(undefined, undefined, null, '/invite/Ab_9-x')
		).toBe('/invite/Ab_9-x');
		expect(
			buildAppRedirectPath(
				undefined,
				undefined,
				null,
				'//evil.example/invite/x'
			)
		).toBe('/sessions');
	});

	it('lands on the remembered consultant session', () => {
		expect(
			buildAppRedirectPath(
				undefined,
				undefined,
				'/sessions/consultant/sessionView/session/3363'
			)
		).toBe('/sessions/consultant/sessionView/session/3363');
	});

	it('keeps the gcid query on the restored route', () => {
		expect(
			buildAppRedirectPath(
				'abc',
				undefined,
				'/sessions/consultant/sessionView/!room:x/12/'
			)
		).toBe('/sessions/consultant/sessionView/!room:x/12/?gcid=abc');
	});

	it('prefers an explicit post-registration session over the remembered one', () => {
		expect(
			buildAppRedirectPath(
				undefined,
				7,
				'/sessions/consultant/sessionView/session/3363'
			)
		).toBe('/sessions/user/view/session/7');
	});

	it('ignores anything that is not a consultant session route', () => {
		for (const bad of [
			null,
			undefined,
			'',
			'https://evil.example/',
			'//evil.example',
			'/sessions/consultant/sessionPreview/session/1',
			'/sessions/consultant/sessionView/'
		]) {
			expect(buildAppRedirectPath(undefined, undefined, bad)).toBe(
				'/sessions'
			);
		}
	});

	it('navigates via the router when a navigate function is given', () => {
		const navigate = vi.fn();
		redirectToApp(undefined, {
			navigate,
			restorePath: '/sessions/consultant/sessionView/session/42'
		});
		expect(navigate).toHaveBeenCalledWith(
			'/sessions/consultant/sessionView/session/42'
		);
	});
});
