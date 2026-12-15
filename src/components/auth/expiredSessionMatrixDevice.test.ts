// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { handleTokenRefresh, setTokens } from './auth';
import {
	getMatrixAccessToken,
	persistMatrixLoginData
} from '../sessionCookie/getMatrixAccessToken';
import { fetchData } from '../../api/fetchData';

vi.mock('../../api/apiLogoutKeycloak', () => ({
	apiKeycloakLogout: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../api/apiSetLiveChatAvailability', () => ({
	apiSetLiveChatAvailability: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../utils/tenantSettingsHelper', () => ({
	getTenantSettings: () => ({ featureToolsEnabled: false })
}));
vi.mock('../budibase/budibaseLogout', () => ({ budibaseLogout: vi.fn() }));
vi.mock('../../services/matrixKeyBackupService', () => ({
	clearSecretStorageKeys: vi.fn(),
	secretStorageKeyCallback: vi.fn(async () => null)
}));
vi.mock('../../utils/appConfig', () => ({
	appConfig: { urls: { toLogin: '/login', toEntry: '/' } }
}));
vi.mock('../../resources/scripts/endpoints', () => ({
	endpoints: {
		matrixAccessToken: 'https://api.example.test/service/matrix/me/token'
	}
}));
vi.mock('../../resources/scripts/runtimeConfig', () => ({
	getCookieDomain: vi.fn(() => undefined),
	getMatrixHomeserverUrl: vi.fn(() => 'https://matrix.example.test')
}));
vi.mock('matrix-js-sdk', () => ({ createClient: vi.fn() }));
vi.mock('../../api/fetchData', () => ({
	FETCH_ERRORS: {
		CATCH_ALL: 'CATCH_ALL',
		CATCH_ALL_WITH_RESPONSE: 'CATCH_ALL_WITH_RESPONSE'
	},
	FETCH_METHODS: { GET: 'GET' },
	fetchData: vi.fn()
}));

/**
 * Just enough homeserver: UserService's browser login reuses a known device id
 * or creates the device (MatrixSynapseService.loginBrowserDevice), and Matrix
 * logout deletes the device of the token it is called with.
 */
const createHomeserver = () => {
	const deviceOfToken = new Map<string, string>();
	const devices = new Set<string>();
	let issued = 0;
	vi.mocked(fetchData).mockImplementation(async ({ url }) => {
		const deviceId = new URL(url).searchParams.get('deviceId') as string;
		const accessToken = `syt_${(issued += 1)}`;
		devices.add(deviceId);
		deviceOfToken.set(accessToken, deviceId);
		return {
			accessToken,
			userId: '@asker:example.test',
			deviceId,
			expiresInMs: 55 * 60 * 1000
		};
	});
	vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
		const token = String(
			(init?.headers as Record<string, string>).Authorization
		).replace('Bearer ', '');
		const deviceId = deviceOfToken.get(token);
		if (
			String(input) !==
				'https://matrix.example.test/_matrix/client/v3/logout' ||
			!deviceId
		) {
			return new Response('{}', { status: 401 });
		}
		devices.delete(deviceId);
		deviceOfToken.forEach((device, issuedToken) => {
			if (device === deviceId) deviceOfToken.delete(issuedToken);
		});
		return new Response('{}', { status: 200 });
	});
	return { devices };
};

const keycloakToken = (expiresAtSeconds: number) =>
	[
		btoa(JSON.stringify({ alg: 'none' })),
		btoa(JSON.stringify({ sub: 'asker-subject', exp: expiresAtSeconds })),
		'signature'
	].join('.');

const nowSeconds = () => Math.floor(Date.now() / 1000);

/** Sign in with Keycloak, then bootstrap Matrix the way AuthenticatedApp does. */
const signIn = async () => {
	setTokens(keycloakToken(nowSeconds() + 300), 300, 'refresh', 1800);
	persistMatrixLoginData(await getMatrixAccessToken());
};

/** The browser was closed; the next day both Keycloak tokens have expired and the page loads. */
const comeBackAfterTheSessionExpired = async () => {
	setTokens(keycloakToken(nowSeconds() - 3600), -3600, 'refresh', -1800);
	await handleTokenRefresh(false).catch(() => undefined);
	await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('signing in again after an expired session', () => {
	beforeEach(() => {
		localStorage.clear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		localStorage.clear();
	});

	it('leaves no Matrix device behind, cycle after cycle', async () => {
		const homeserver = createHomeserver();
		await signIn();

		for (let cycle = 1; cycle <= 5; cycle += 1) {
			await comeBackAfterTheSessionExpired();
			await signIn();
			expect(homeserver.devices.size, `after cycle ${cycle}`).toBe(1);
		}
	});
});
