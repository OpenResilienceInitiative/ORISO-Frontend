// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	clearPersistedMatrixDeviceId,
	createMatrixClient,
	getMatrixAccessToken,
	persistMatrixLoginData
} from './getMatrixAccessToken';
import { fetchData } from '../../api/fetchData';
import { getMatrixHomeserverUrl } from '../../resources/scripts/runtimeConfig';
import {
	ChatLoginFailedError,
	NoChatForAccountError
} from '../../services/matrixBootstrapRetry';
import { createBrowserMatrixSdkClient } from '../../services/browserMatrixSdkClient';
import { getMatrixClientLogger } from '../../utils/matrixLogging';
import { secretStorageKeyCallback } from '../../services/matrixKeyBackupService';
import { getDeviceSigningAuth } from '../../services/matrixInteractiveAuth';

vi.mock('../../services/matrixKeyBackupService', () => ({
	secretStorageKeyCallback: vi.fn(async () => null)
}));

vi.mock('../../resources/scripts/endpoints', () => ({
	endpoints: {
		matrixAccessToken: 'https://api.example.test/service/matrix/me/token'
	}
}));

const rawSendEvent = vi.hoisted(() => vi.fn());

vi.mock('../../services/browserMatrixSdkClient', () => ({
	createBrowserMatrixSdkClient: vi.fn((config) => ({
		config,
		getRoom: vi.fn(() => null),
		sendEvent: rawSendEvent
	}))
}));

vi.mock('../../resources/scripts/runtimeConfig', () => ({
	getMatrixHomeserverUrl: vi.fn(() => 'https://matrix.example.test')
}));

vi.mock('../../api/fetchData', () => ({
	FETCH_ERRORS: {
		CATCH_ALL: 'CATCH_ALL',
		CATCH_ALL_WITH_RESPONSE: 'CATCH_ALL_WITH_RESPONSE'
	},
	FETCH_METHODS: { GET: 'GET' },
	fetchData: vi.fn()
}));

const storage = new Map<string, string>();
const localStorageMock = {
	clear: vi.fn(() => storage.clear()),
	getItem: vi.fn((key: string) => storage.get(key) ?? null),
	removeItem: vi.fn((key: string) => storage.delete(key)),
	setItem: vi.fn((key: string, value: string) =>
		storage.set(key, String(value))
	)
};

const setAuthenticatedSubject = (
	subject: string,
	expiresAtMs: number = Date.now() + 60 * 60 * 1000
) => {
	const payload = btoa(
		JSON.stringify({
			exp: Math.floor(expiresAtMs / 1000),
			sub: subject
		})
	)
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/g, '');
	localStorage.setItem('auth.keycloak', `e30.${payload}.signature`);
};

beforeEach(() => {
	storage.clear();
	Object.defineProperty(window, 'localStorage', {
		value: localStorageMock,
		configurable: true
	});
	Object.defineProperty(globalThis, 'localStorage', {
		value: localStorageMock,
		configurable: true
	});
	vi.clearAllMocks();
	vi.mocked(getMatrixHomeserverUrl).mockReturnValue(
		'https://matrix.example.test'
	);
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	localStorage.clear();
});

describe('persistMatrixLoginData', () => {
	it('persists refreshed Matrix credentials and expiry metadata', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-06-26T00:00:00.000Z'));
		setAuthenticatedSubject('keycloak-user');

		persistMatrixLoginData({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			expiresInMs: 3_300_000,
			homeserverUrl: 'https://matrix.example.test',
			userId: '@consultant:matrix.example.test'
		});

		expect(localStorage.getItem('matrix_access_token')).toBe(
			'matrix-token'
		);
		expect(localStorage.getItem('matrix_user_id')).toBe(
			'@consultant:matrix.example.test'
		);
		expect(localStorage.getItem('matrix_device_id')).toBe(
			'ORISO_WEB_TEST_DEVICE'
		);
		expect(
			localStorage.getItem(
				'matrix_device_id:@consultant:matrix.example.test'
			)
		).toBe('ORISO_WEB_TEST_DEVICE');
		expect(localStorage.getItem('matrix_token_expires_at')).toBe(
			(Date.parse('2026-06-26T00:00:00.000Z') + 3_300_000).toString()
		);
		expect(localStorage.getItem('matrix_session_subject')).toBe(
			'keycloak-user'
		);
	});
});

describe('clearPersistedMatrixDeviceId', () => {
	it('removes both request and user-scoped ids before stale-device recovery', () => {
		localStorage.setItem('matrix_device_id', 'STALE_DEVICE');
		localStorage.setItem(
			'matrix_device_id:@consultant:matrix.example.test',
			'STALE_DEVICE'
		);

		clearPersistedMatrixDeviceId('@consultant:matrix.example.test');

		expect(localStorage.getItem('matrix_device_id')).toBeNull();
		expect(
			localStorage.getItem(
				'matrix_device_id:@consultant:matrix.example.test'
			)
		).toBeNull();
	});
});

describe('getMatrixAccessToken', () => {
	it('preserves the wait when the browser device login is throttled', async () => {
		setAuthenticatedSubject('keycloak-user');
		vi.mocked(fetchData).mockRejectedValueOnce(
			new Response(null, {
				status: 429,
				headers: { 'Retry-After': '21' }
			})
		);

		await expect(getMatrixAccessToken()).rejects.toMatchObject({
			retryAfterMs: 21_000
		});
	});

	it.each([
		{ status: 503, delay: '21' },
		{ status: 429, delay: 'bad-header' },
		{ status: 429, delay: '3000000' }
	])(
		'keeps a generic failure for $status with Retry-After $delay',
		async ({ status, delay }) => {
			setAuthenticatedSubject('keycloak-user');
			vi.mocked(fetchData).mockRejectedValueOnce(
				new Response(null, {
					status,
					headers: { 'Retry-After': delay }
				})
			);

			await expect(getMatrixAccessToken()).rejects.toThrow('CATCH_ALL');
		}
	);

	it.each([
		['times out', new Error('TIMEOUT')],
		['is refused by the server', new Response(null, { status: 503 })]
	])('marks a login that %s as safe to repeat (#2868)', async (_, error) => {
		setAuthenticatedSubject('keycloak-user');
		vi.mocked(fetchData).mockRejectedValueOnce(error);

		await expect(getMatrixAccessToken()).rejects.toBeInstanceOf(
			ChatLoginFailedError
		);
	});

	it('names an account without chat, which no retry can help (#2868)', async () => {
		setAuthenticatedSubject('keycloak-user');
		vi.mocked(fetchData).mockRejectedValueOnce(
			new Response(null, { status: 404 })
		);

		await expect(getMatrixAccessToken()).rejects.toBeInstanceOf(
			NoChatForAccountError
		);
	});

	it('skips the API call when local live websocket bootstrap is disabled', async () => {
		vi.stubEnv('REACT_APP_DISABLE_LIVE_WEBSOCKET', '1');

		await expect(getMatrixAccessToken()).rejects.toThrow('MATRIX_DISABLED');

		expect(fetchData).not.toHaveBeenCalled();
	});

	it('reuses unexpired device credentials without another backend bootstrap', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-07-26T12:00:00.000Z'));
		setAuthenticatedSubject('keycloak-user');
		localStorage.setItem('matrix_access_token', 'persisted-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);

		await expect(getMatrixAccessToken()).resolves.toEqual({
			deviceGeneration: expect.any(Number),
			accessToken: 'persisted-token',
			authenticatedSubject: 'keycloak-user',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 20 * 60 * 1000,
			homeserverUrl: 'https://matrix.example.test',
			userId: '@persisted-user:matrix.example.test'
		});

		expect(fetchData).not.toHaveBeenCalled();
	});

	it('does not reuse credentials from another authenticated subject', async () => {
		setAuthenticatedSubject('current-keycloak-user');
		localStorage.setItem('matrix_access_token', 'other-user-token');
		localStorage.setItem(
			'matrix_user_id',
			'@other-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'other-keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'current-user-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@current-user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).resolves.toEqual(
			expect.objectContaining({
				accessToken: 'current-user-token',
				userId: '@current-user:matrix.example.test'
			})
		);

		expect(fetchData).toHaveBeenCalledOnce();
	});

	it('does not reuse credentials after the platform session expired', async () => {
		setAuthenticatedSubject('keycloak-user', Date.now() - 1000);
		localStorage.setItem('matrix_access_token', 'persisted-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'replacement-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@persisted-user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).resolves.toEqual(
			expect.objectContaining({ accessToken: 'replacement-token' })
		);

		expect(fetchData).toHaveBeenCalledOnce();
	});

	it('does not reuse credentials for a malformed platform token', async () => {
		localStorage.setItem('auth.keycloak', 'not-a-jwt');
		localStorage.setItem('matrix_access_token', 'persisted-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'replacement-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@persisted-user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).resolves.toEqual(
			expect.objectContaining({ accessToken: 'replacement-token' })
		);

		expect(fetchData).toHaveBeenCalledOnce();
	});

	it('does not reuse credentials inside the refresh safety window', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-07-26T12:00:00.000Z'));
		setAuthenticatedSubject('keycloak-user');
		localStorage.setItem('matrix_access_token', 'nearly-expired-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 2 * 60 * 1000).toString()
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'replacement-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@persisted-user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).resolves.toEqual({
			deviceGeneration: expect.any(Number),
			accessToken: 'replacement-token',
			authenticatedSubject: 'keycloak-user',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			homeserverUrl: 'https://matrix.example.test',
			userId: '@persisted-user:matrix.example.test'
		});

		expect(fetchData).toHaveBeenCalledOnce();
	});

	it('forces a backend bootstrap after Matrix invalidates a cached token', async () => {
		setAuthenticatedSubject('keycloak-user');
		localStorage.setItem('matrix_access_token', 'invalidated-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'replacement-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@persisted-user:matrix.example.test'
		});

		await expect(
			getMatrixAccessToken({
				forceRefresh: true
			})
		).resolves.toEqual({
			deviceGeneration: expect.any(Number),
			accessToken: 'replacement-token',
			authenticatedSubject: 'keycloak-user',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			homeserverUrl: 'https://matrix.example.test',
			userId: '@persisted-user:matrix.example.test'
		});

		expect(fetchData).toHaveBeenCalledOnce();
	});

	it('shares one backend bootstrap between 50 concurrent callers', async () => {
		setAuthenticatedSubject('keycloak-user');
		let resolveBootstrap:
			| ((value: Record<string, unknown>) => void)
			| undefined;
		vi.mocked(fetchData).mockReturnValue(
			new Promise((resolve) => {
				resolveBootstrap = resolve;
			}) as ReturnType<typeof fetchData>
		);

		const concurrentBootstraps = Array.from({ length: 50 }, () =>
			getMatrixAccessToken()
		);

		expect(fetchData).toHaveBeenCalledOnce();

		resolveBootstrap?.({
			accessToken: 'shared-token',
			deviceId: 'ORISO_WEB_SHARED_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@shared-user:matrix.example.test'
		});

		const results = await Promise.all(concurrentBootstraps);
		expect(results).toHaveLength(50);
		expect(
			results.every(
				(result) =>
					result.accessToken === 'shared-token' &&
					result.deviceId === 'ORISO_WEB_SHARED_DEVICE'
			)
		).toBe(true);
	});

	it('does not share an in-flight bootstrap across authenticated subjects', async () => {
		setAuthenticatedSubject('first-keycloak-user');
		let resolveFirstBootstrap:
			| ((value: Record<string, unknown>) => void)
			| undefined;
		vi.mocked(fetchData)
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveFirstBootstrap = resolve;
				}) as ReturnType<typeof fetchData>
			)
			.mockResolvedValueOnce({
				accessToken: 'second-user-token',
				deviceId: 'ORISO_WEB_SECOND_DEVICE',
				expiresInMs: 3_300_000,
				userId: '@second-user:matrix.example.test'
			});

		const firstBootstrap = getMatrixAccessToken();
		setAuthenticatedSubject('second-keycloak-user');
		const secondBootstrap = getMatrixAccessToken();

		expect(fetchData).toHaveBeenCalledTimes(2);
		await expect(secondBootstrap).resolves.toEqual(
			expect.objectContaining({
				accessToken: 'second-user-token',
				userId: '@second-user:matrix.example.test'
			})
		);

		resolveFirstBootstrap?.({
			accessToken: 'first-user-token',
			deviceId: 'ORISO_WEB_FIRST_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@first-user:matrix.example.test'
		});
		await expect(firstBootstrap).rejects.toThrow(
			'Matrix session changed during token bootstrap'
		);
	});

	it('cannot persist completed bootstrap credentials after their device was invalidated', async () => {
		setAuthenticatedSubject('keycloak-user');
		vi.mocked(fetchData).mockResolvedValueOnce({
			accessToken: 'invalidated-device-token',
			deviceId: 'ORISO_WEB_OLD_DEVICE',
			userId: '@user:matrix.example.test',
			expiresInMs: 3300000
		});
		const loginData = await getMatrixAccessToken({ forceRefresh: true });
		clearPersistedMatrixDeviceId(loginData.userId);
		expect(() => persistMatrixLoginData(loginData)).toThrow(
			'Matrix device changed before credential persistence'
		);
		expect(localStorage.getItem('matrix_access_token')).toBeNull();
	});

	it('starts a new device bootstrap when recovery invalidates an in-flight device', async () => {
		setAuthenticatedSubject('keycloak-user');
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_OLD_DEVICE');
		let resolveOld: ((value: Record<string, unknown>) => void) | undefined;
		vi.mocked(fetchData)
			.mockReturnValueOnce(
				new Promise((resolve) => {
					resolveOld = resolve;
				}) as ReturnType<typeof fetchData>
			)
			.mockResolvedValueOnce({
				accessToken: 'new-device-token',
				deviceId: 'ORISO_WEB_NEW_DEVICE',
				userId: '@user:matrix.example.test',
				expiresInMs: 3300000
			});
		const oldBootstrap = getMatrixAccessToken({ forceRefresh: true });
		clearPersistedMatrixDeviceId('@user:matrix.example.test');
		const replacementBootstrap = getMatrixAccessToken();
		resolveOld?.({
			accessToken: 'old-device-token',
			deviceId: 'ORISO_WEB_OLD_DEVICE',
			userId: '@user:matrix.example.test',
			expiresInMs: 3300000
		});
		const results = await Promise.allSettled([
			oldBootstrap,
			replacementBootstrap
		]);
		expect(fetchData).toHaveBeenCalledTimes(2);
		expect(results[0].status).toBe('rejected');
		expect(results[1]).toEqual(
			expect.objectContaining({
				status: 'fulfilled',
				value: expect.objectContaining({
					accessToken: 'new-device-token'
				})
			})
		);
	});

	it('joins an in-flight forced refresh instead of reusing its invalidated token', async () => {
		setAuthenticatedSubject('keycloak-user');
		localStorage.setItem('matrix_access_token', 'invalidated-token');
		localStorage.setItem(
			'matrix_user_id',
			'@persisted-user:matrix.example.test'
		);
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		localStorage.setItem('matrix_session_subject', 'keycloak-user');
		localStorage.setItem(
			'matrix_token_expires_at',
			(Date.now() + 20 * 60 * 1000).toString()
		);
		let resolveBootstrap:
			| ((value: Record<string, unknown>) => void)
			| undefined;
		vi.mocked(fetchData).mockReturnValue(
			new Promise((resolve) => {
				resolveBootstrap = resolve;
			}) as ReturnType<typeof fetchData>
		);

		const forcedRefresh = getMatrixAccessToken({
			forceRefresh: true
		});
		const concurrentBootstrap = getMatrixAccessToken();

		expect(fetchData).toHaveBeenCalledOnce();

		resolveBootstrap?.({
			accessToken: 'replacement-token',
			deviceId: 'ORISO_WEB_EXISTING_DEVICE',
			expiresInMs: 3_300_000,
			userId: '@persisted-user:matrix.example.test'
		});

		await expect(
			Promise.all([forcedRefresh, concurrentBootstrap])
		).resolves.toEqual([
			expect.objectContaining({ accessToken: 'replacement-token' }),
			expect.objectContaining({ accessToken: 'replacement-token' })
		]);
	});

	it('loads Matrix credentials from the API and uses the response device id', async () => {
		localStorage.setItem('matrix_device_id', 'ORISO_WEB_EXISTING_DEVICE');
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'matrix-token',
			deviceId: 'RESPONSE_DEVICE',
			expiresInMs: 120_000,
			uiaPassword: 'ephemeral-uia-password',
			userId: '@user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).resolves.toEqual({
			deviceGeneration: expect.any(Number),
			accessToken: 'matrix-token',
			deviceId: 'RESPONSE_DEVICE',
			expiresInMs: 120_000,
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'ephemeral-uia-password',
			userId: '@user:matrix.example.test'
		});

		expect(fetchData).toHaveBeenCalledWith({
			url: 'https://api.example.test/service/matrix/me/token?deviceId=ORISO_WEB_EXISTING_DEVICE',
			method: 'GET',
			responseHandling: ['CATCH_ALL_WITH_RESPONSE'],
			recoverOnPublicAuthRoute: false
		});
	});

	it('creates and sends a stable browser device id before requesting a token', async () => {
		Object.defineProperty(globalThis, 'crypto', {
			value: { randomUUID: () => '12345678-90ab-cdef-1234-567890abcdef' },
			configurable: true
		});
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_1234567890ABCDEF12345678',
			userId: '@new-user:matrix.example.test'
		});

		await getMatrixAccessToken();

		expect(fetchData).toHaveBeenCalledWith(
			expect.objectContaining({
				url: 'https://api.example.test/service/matrix/me/token?deviceId=ORISO_WEB_1234567890ABCDEF12345678'
			})
		);
	});

	it('rejects a token response without a device-bound identity', async () => {
		localStorage.setItem(
			'matrix_device_id:@user:matrix.example.test',
			'STORED_DEVICE'
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'matrix-token',
			userId: '@user:matrix.example.test'
		});

		await expect(getMatrixAccessToken()).rejects.toThrow(
			'Matrix login did not return a device-bound access token'
		);
	});

	it('creates a browser device id when neither API nor storage has one', async () => {
		Object.defineProperty(globalThis, 'crypto', {
			value: { randomUUID: () => '12345678-90ab-cdef-1234-567890abcdef' },
			configurable: true
		});
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_1234567890ABCDEF12345678',
			userId: '@new-user:matrix.example.test'
		});

		const result = await getMatrixAccessToken();

		expect(result.deviceId).toBe('ORISO_WEB_1234567890ABCDEF12345678');
		expect(
			localStorage.getItem(
				'matrix_device_id:@new-user:matrix.example.test'
			)
		).toBe('ORISO_WEB_1234567890ABCDEF12345678');
	});

	it('throws when Matrix homeserver URL is missing', async () => {
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			userId: '@user:matrix.example.test'
		});
		vi.mocked(getMatrixHomeserverUrl).mockReturnValue('');

		await expect(getMatrixAccessToken()).rejects.toThrow(
			'REACT_APP_MATRIX_HOMESERVER_URL is not configured'
		);
	});

	it('does not write expiry metadata when expiresInMs is absent', () => {
		persistMatrixLoginData({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			userId: '@consultant:matrix.example.test'
		});

		expect(localStorage.getItem('matrix_token_expires_at')).toBeNull();
	});

	it.each([undefined, 0, -1, NaN, Infinity])(
		'clears old token expiry when replacement credentials have invalid lifetime %s',
		(expiresInMs) => {
			localStorage.setItem(
				'matrix_token_expires_at',
				String(Date.now() + 3600000)
			);
			persistMatrixLoginData({
				accessToken: 'replacement-token',
				deviceId: 'ORISO_WEB_NEW_DEVICE',
				homeserverUrl: 'https://matrix.example.test',
				userId: '@consultant:matrix.example.test',
				expiresInMs
			});
			expect(localStorage.getItem('matrix_token_expires_at')).toBeNull();
		}
	);

	it('never persists the transient UIA password', () => {
		persistMatrixLoginData({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'must-stay-in-memory',
			userId: '@consultant:matrix.example.test'
		});

		expect([...storage.values()]).not.toContain('must-stay-in-memory');
	});

	it('guards every client it creates against plaintext sends into an unsynced room (P0)', async () => {
		vi.useFakeTimers();
		try {
			const client = createMatrixClient({
				accessToken: 'matrix-token',
				deviceId: 'ORISO_WEB_FRESH_DEVICE',
				homeserverUrl: 'https://matrix.example.test',
				userId: '@consultant:matrix.example.test'
			});
			const send = client.sendEvent(
				'!livechat:matrix.example.test',
				'm.room.message' as any,
				{ msgtype: 'm.text', body: 'synthetic' } as any
			);
			const outcome = expect(send).rejects.toThrow(
				'has not synced this room yet'
			);
			await vi.advanceTimersByTimeAsync(20_000);
			await outcome;
			expect(rawSendEvent).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it('creates a Matrix client from stored credentials', async () => {
		const client = createMatrixClient({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'ephemeral-uia-password',
			userId: '@consultant:matrix.example.test'
		});

		const callback = vi
			.mocked(createBrowserMatrixSdkClient)
			.mock.calls.at(-1)![0].cryptoCallbacks!.getSecretStorageKey!;
		const sdkKeys = { keys: {} };
		await callback(sdkKeys, 'synthetic-secret');
		expect(secretStorageKeyCallback).toHaveBeenCalledWith(
			client,
			sdkKeys,
			'synthetic-secret'
		);

		expect(createBrowserMatrixSdkClient).toHaveBeenCalledWith(
			{
				baseUrl: 'https://matrix.example.test',
				accessToken: 'matrix-token',
				userId: '@consultant:matrix.example.test',
				deviceId: 'ORISO_WEB_TEST_DEVICE',
				fallbackICEServerAllowed: true,
				logger: getMatrixClientLogger(),
				cryptoCallbacks: {
					getSecretStorageKey: expect.any(Function)
				}
			},
			undefined
		);
		// The send guard wraps sendEvent; this test only checks the SDK config.
		expect((client as { config: unknown }).config).toEqual({
			baseUrl: 'https://matrix.example.test',
			accessToken: 'matrix-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			fallbackICEServerAllowed: true,
			logger: getMatrixClientLogger(),
			cryptoCallbacks: {
				getSecretStorageKey: expect.any(Function)
			}
		});
		expect(getDeviceSigningAuth(client)).toBeTypeOf('function');
	});

	/**
	 * Every token fetch rotates the Matrix password, so the one handed out
	 * with this client is stale once another tab or device signs in. On dev
	 * (21.09.) that made "Verschlüsselung zurücksetzen" fail half-way.
	 */
	it('asks the server for the current password when device signing needs one', async () => {
		const client = createMatrixClient({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		}) as any;
		client.setAccessToken = vi.fn();
		client.clientRunning = true;
		client.getAccessToken = () => 'first-token';
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'second-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			uiaPassword: 'current-password'
		});
		const makeRequest = vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } })
			.mockResolvedValueOnce(undefined);

		await getDeviceSigningAuth(client)!(makeRequest);

		expect(fetchData).toHaveBeenCalledWith(
			expect.objectContaining({
				url: expect.stringContaining('deviceId=ORISO_WEB_TEST_DEVICE')
			})
		);
		expect(makeRequest).toHaveBeenLastCalledWith(
			expect.objectContaining({ password: 'current-password' })
		);
	});

	/**
	 * The call that yields the current password also signs the device in again
	 * and hands out a new access token. The running client must carry that
	 * token, so the session stays authorised and logout revokes it (#1504 review).
	 */
	it('moves the running client onto the access token issued with the password', async () => {
		const client = createMatrixClient({
			accessToken: 'first-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		}) as any;
		client.setAccessToken = vi.fn();
		client.clientRunning = true;
		client.getAccessToken = () => 'first-token';
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'second-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			uiaPassword: 'current-password',
			expiresInMs: 60000
		});
		const makeRequest = vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } })
			.mockResolvedValueOnce(undefined);

		await getDeviceSigningAuth(client)!(makeRequest);

		expect(client.setAccessToken).toHaveBeenCalledWith('second-token');
		expect(localStorage.getItem('matrix_access_token')).toBe(
			'second-token'
		);
	});

	/**
	 * Sign-out can run while this request is in flight. The late answer must
	 * not write credentials back into a browser that was just cleared, and the
	 * token it carries is revoked, not left alive (#1504 review).
	 */
	it('commits nothing and revokes the new token when the session ended meanwhile', async () => {
		const client = createMatrixClient({
			accessToken: 'first-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		}) as any;
		client.setAccessToken = vi.fn();
		client.clientRunning = true;
		client.getAccessToken = () => 'first-token';
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		const revoke = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', revoke);
		vi.mocked(fetchData).mockImplementation(async () => {
			localStorage.clear(); // sign-out tore the session down meanwhile
			return {
				accessToken: 'late-token',
				userId: '@consultant:matrix.example.test',
				deviceId: 'ORISO_WEB_TEST_DEVICE',
				uiaPassword: 'current-password'
			};
		});
		const makeRequest = vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } });

		await expect(
			getDeviceSigningAuth(client)!(makeRequest)
		).rejects.toThrow();

		expect(client.setAccessToken).not.toHaveBeenCalled();
		expect(localStorage.getItem('matrix_access_token')).toBeNull();
		expect(makeRequest).toHaveBeenCalledOnce();
		expect(revoke).toHaveBeenCalledWith(
			'https://matrix.example.test/_matrix/client/v3/logout',
			expect.objectContaining({
				method: 'POST',
				// Must survive the sign-out redirect that usually follows.
				keepalive: true,
				headers: expect.objectContaining({
					Authorization: 'Bearer late-token'
				})
			})
		);
		vi.unstubAllGlobals();
	});

	const liveClient = (token = 'first-token') => {
		const client = createMatrixClient({
			accessToken: token,
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		}) as any;
		client.setAccessToken = vi.fn();
		client.clientRunning = true;
		client.getAccessToken = () => token;
		return client;
	};
	const uiaChallenge = () =>
		vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } })
			.mockResolvedValueOnce(undefined);

	/**
	 * A token refresh or another tab of the same account stored a newer token
	 * meanwhile. That session is alive: a logout here would delete the shared
	 * device. Use the token in this client, leave the newer one in storage
	 * (#1504 review).
	 */
	/**
	 * A same-tab token refresh replaces the client and stops this one. Carrying
	 * on would let a reset run destructive steps on a detached client the app
	 * no longer uses (#1504 review). Abort, touch nothing: the session lives on
	 * in the replacement client.
	 */
	it('aborts without touching anything once this client was replaced', async () => {
		const client = liveClient();
		localStorage.setItem('matrix_access_token', 'replacement-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		const revoke = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', revoke);
		vi.mocked(fetchData).mockImplementation(async () => {
			client.clientRunning = false; // replaced while the request was in flight
			return {
				accessToken: 'uia-token',
				userId: '@consultant:matrix.example.test',
				deviceId: 'ORISO_WEB_TEST_DEVICE',
				uiaPassword: 'current-password'
			};
		});
		const makeRequest = uiaChallenge();

		await expect(
			getDeviceSigningAuth(client)!(makeRequest)
		).rejects.toThrow();

		expect(client.setAccessToken).not.toHaveBeenCalled();
		expect(revoke).not.toHaveBeenCalled();
		expect(localStorage.getItem('matrix_access_token')).toBe(
			'replacement-token'
		);
		expect(makeRequest).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});

	it('neither revokes nor overwrites a newer token of the same account', async () => {
		const client = liveClient();
		localStorage.setItem('matrix_access_token', 'newer-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		const revoke = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', revoke);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'uia-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			uiaPassword: 'current-password'
		});
		const makeRequest = uiaChallenge();

		await getDeviceSigningAuth(client)!(makeRequest);

		expect(revoke).not.toHaveBeenCalled();
		expect(client.setAccessToken).toHaveBeenCalledWith('uia-token');
		expect(localStorage.getItem('matrix_access_token')).toBe('newer-token');
		expect(makeRequest).toHaveBeenLastCalledWith(
			expect.objectContaining({ password: 'current-password' })
		);
		vi.unstubAllGlobals();
	});

	it('revokes a token issued for another device before rejecting it', async () => {
		const client = liveClient();
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		const revoke = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', revoke);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'foreign-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_OTHER_DEVICE',
			uiaPassword: 'current-password'
		});

		await expect(
			getDeviceSigningAuth(client)!(uiaChallenge())
		).rejects.toThrow();

		expect(client.setAccessToken).not.toHaveBeenCalled();
		expect(revoke).toHaveBeenCalledWith(
			'https://matrix.example.test/_matrix/client/v3/logout',
			expect.objectContaining({
				headers: expect.objectContaining({
					Authorization: 'Bearer foreign-token'
				})
			})
		);
		vi.unstubAllGlobals();
	});

	it('keeps this device authorised when the login carries no password', async () => {
		const client = liveClient();
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		const revoke = vi.fn(async () => new Response('{}'));
		vi.stubGlobal('fetch', revoke);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'second-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			uiaPassword: ''
		});

		await expect(
			getDeviceSigningAuth(client)!(uiaChallenge())
		).rejects.toThrow();

		expect(revoke).not.toHaveBeenCalled();
		expect(client.setAccessToken).toHaveBeenCalledWith('second-token');
		expect(localStorage.getItem('matrix_access_token')).toBe(
			'second-token'
		);
		vi.unstubAllGlobals();
	});

	it('refuses a login the server bound to another account or device', async () => {
		const client = createMatrixClient({
			accessToken: 'first-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		}) as any;
		client.setAccessToken = vi.fn();
		client.clientRunning = true;
		client.getAccessToken = () => 'first-token';
		localStorage.setItem('matrix_access_token', 'first-token');
		localStorage.setItem(
			'matrix_user_id',
			'@consultant:matrix.example.test'
		);
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'foreign-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_OTHER_DEVICE',
			uiaPassword: 'current-password'
		});
		const makeRequest = vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } });

		await expect(
			getDeviceSigningAuth(client)!(makeRequest)
		).rejects.toThrow();
		expect(client.setAccessToken).not.toHaveBeenCalled();
		expect(makeRequest).toHaveBeenCalledOnce();
	});

	it('refuses to authenticate when the server hands out no password', async () => {
		const client = createMatrixClient({
			accessToken: 'matrix-token',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			homeserverUrl: 'https://matrix.example.test',
			uiaPassword: 'stale-password',
			userId: '@consultant:matrix.example.test'
		});
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'second-token',
			userId: '@consultant:matrix.example.test',
			deviceId: 'ORISO_WEB_TEST_DEVICE',
			uiaPassword: ''
		});
		const makeRequest = vi
			.fn()
			.mockRejectedValueOnce({ data: { session: 'uia' } });

		await expect(
			getDeviceSigningAuth(client)!(makeRequest)
		).rejects.toThrow();
		expect(makeRequest).toHaveBeenCalledOnce();
	});
});

describe('cached login reintegration safety', () => {
	it('retains device-signing authentication after reusing cached credentials', async () => {
		setAuthenticatedSubject('cached-owner');
		persistMatrixLoginData({
			accessToken: 'cached-token',
			userId: '@cached:matrix.example.test',
			deviceId: 'ORISO_WEB_CACHED',
			homeserverUrl: 'https://matrix.example.test',
			expiresInMs: 3600000
		});
		const cachedLogin = await getMatrixAccessToken();
		const client = createMatrixClient(cachedLogin);
		expect(getDeviceSigningAuth(client)).toBeTypeOf('function');
	});
});

describe('credential persistence ownership', () => {
	it('rejects credentials whose authenticated owner changed before persistence', async () => {
		setAuthenticatedSubject('owner-a');
		vi.mocked(fetchData).mockResolvedValue({
			accessToken: 'token-a',
			userId: '@a:matrix.example.test',
			deviceId: 'ORISO_WEB_A',
			expiresInMs: 3600000
		});
		const login = await getMatrixAccessToken();
		setAuthenticatedSubject('owner-b');
		expect(() => persistMatrixLoginData(login)).toThrow(
			'Matrix session changed before credential persistence'
		);
		expect(localStorage.getItem('matrix_access_token')).toBeNull();
	});
});
