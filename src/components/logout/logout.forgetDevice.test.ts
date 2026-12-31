// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('../../api/apiLogoutKeycloak', () => ({
	apiKeycloakLogout: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../utils/tenantSettingsHelper', () => ({
	getTenantSettings: () => ({ featureToolsEnabled: false })
}));
vi.mock('../sessionCookie/accessSessionCookie', () => ({
	getValueFromCookie: vi.fn(() => 'e30.e30.sig'),
	removeAllCookies: vi.fn()
}));
vi.mock('../../utils/appConfig', () => ({
	appConfig: { urls: { toEntry: '/' } }
}));
vi.mock('../../utils/eventHandler', () => ({
	callEventListeners: vi.fn().mockResolvedValue(false),
	EVENT_SESSION_TEARDOWN: 'session_teardown'
}));
vi.mock('../../services/matrixClientRegistry', () => ({
	getMatrixClientService: () => ({
		getClient: () => null,
		logout: vi.fn().mockResolvedValue(undefined)
	}),
	setMatrixClientServiceRef: vi.fn()
}));
const account = { subject: 'kc-1', userId: '@a:x', deviceIds: ['D1'] };
vi.mock('../../services/matrixAccountStorage', () => ({
	captureMatrixAccountForDeletion: vi.fn(() => account),
	clearDeletedMatrixAccountStorage: vi.fn().mockResolvedValue(true)
}));
const decision = vi.hoisted(() => ({ current: 'forget' as string }));
vi.mock('../../services/logoutRecoveryKeyReview', () => ({
	decideForgetDevice: vi.fn(async () => decision.current)
}));

const load = async () => ({
	...(await import('./logout')),
	storage: await import('../../services/matrixAccountStorage'),
	cookies: await import('../sessionCookie/accessSessionCookie')
});

// #1096 D2: an explicit logout forgets the device; every other one keeps it.
describe('logout and the Matrix crypto store', () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		decision.current = 'forget';
	});

	it('keeps the crypto store on an ordinary logout (expiry, 401)', async () => {
		const { logout, storage } = await load();
		await logout(false);
		expect(storage.captureMatrixAccountForDeletion).not.toHaveBeenCalled();
		expect(storage.clearDeletedMatrixAccountStorage).not.toHaveBeenCalled();
	});

	it('deletes the crypto stores and the recovery key on an explicit logout', async () => {
		const { logoutAndForgetDevice, storage, cookies } = await load();
		await logoutAndForgetDevice(false);
		expect(storage.clearDeletedMatrixAccountStorage).toHaveBeenCalledWith(
			account,
			{ keepRecoveryKey: false }
		);
		// Captured before the teardown removed the auth cookie.
		expect(
			vi.mocked(storage.captureMatrixAccountForDeletion).mock
				.invocationCallOrder[0]
		).toBeLessThan(
			vi.mocked(cookies.removeAllCookies).mock.invocationCallOrder[0]
		);
	});

	it('keeps a recovery key it could not show', async () => {
		decision.current = 'forget-keep-key';
		const { logoutAndForgetDevice, storage } = await load();
		await logoutAndForgetDevice(false);
		expect(storage.clearDeletedMatrixAccountStorage).toHaveBeenCalledWith(
			account,
			{ keepRecoveryKey: true }
		);
	});

	it('stays signed in when the person closes the recovery key dialog', async () => {
		decision.current = 'cancel';
		const { logoutAndForgetDevice, storage, cookies } = await load();
		await expect(logoutAndForgetDevice(false)).resolves.toBeNull();
		expect(cookies.removeAllCookies).not.toHaveBeenCalled();
		expect(storage.clearDeletedMatrixAccountStorage).not.toHaveBeenCalled();
	});
});
