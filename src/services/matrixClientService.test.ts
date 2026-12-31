import { EventEmitter } from 'node:events';
import {
	CallEvent,
	CallState,
	type MatrixCall
} from 'matrix-js-sdk/lib/webrtc/call';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { DeviceIsolationModeKind } from 'matrix-js-sdk/lib/crypto-api';
import {
	type MatrixLoginData,
	clearPersistedMatrixDeviceId,
	createMatrixClient,
	getMatrixAccessToken,
	persistMatrixLoginData
} from '../components/sessionCookie/getMatrixAccessToken';
import { buildMatrixCryptoStorePrefix } from './matrixCrypto';
import { matrixCallService } from './matrixCallService';
import { matrixLiveEventBridge } from './matrixLiveEventBridge';
import {
	MatrixClientService,
	isMatrixExpiredTokenError
} from './matrixClientService';
import { rememberOwnUploadPreview } from '../utils/ownUploadPreviews';

const mockedCrypto = vi.hoisted(() => ({
	setDeviceIsolationMode: vi.fn()
}));

const mockedMatrixClient = vi.hoisted(() => ({
	initRustCrypto: vi.fn(),
	on: vi.fn(),
	off: vi.fn(),
	removeAllListeners: vi.fn(),
	removeListener: vi.fn(),
	getRoom: vi.fn(),
	getCrypto: vi.fn(),
	joinRoom: vi.fn(),
	logout: vi.fn().mockResolvedValue({}),
	sendMessage: vi.fn(),
	startClient: vi.fn(),
	stopClient: vi.fn()
}));

vi.mock('../components/sessionCookie/getMatrixAccessToken', () => ({
	clearPersistedMatrixDeviceId: vi.fn(),
	createMatrixClient: vi.fn(() => mockedMatrixClient),
	getMatrixAccessToken: vi.fn(),
	persistMatrixLoginData: vi.fn()
}));

vi.mock('../utils/ownUploadPreviews', () => ({
	rememberOwnUploadPreview: vi.fn()
}));

vi.mock('../utils/imageDimensions', () => ({
	getImageDimensions: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('../utils/matrixEncryptedAttachment', () => ({
	encryptMatrixAttachment: vi.fn().mockResolvedValue({
		encryptedBlob: 'encrypted-blob',
		file: { key: {}, iv: 'iv', hashes: {}, v: 'v2' }
	})
}));

vi.hoisted(() => {
	process.env.REACT_APP_KEYCLOAK_REALM = 'oriso';
	Object.defineProperty(globalThis, 'window', {
		value: {
			Cypress: undefined,
			clearTimeout: globalThis.clearTimeout,
			location: {
				hostname: 'app.oriso-dev.site'
			},
			setTimeout: globalThis.setTimeout
		},
		configurable: true
	});
	Object.defineProperty(globalThis, 'localStorage', {
		value: {
			getItem: () => null
		},
		configurable: true
	});
});

const setClient = (
	service: MatrixClientService,
	client: Record<string, unknown>
) => {
	(service as unknown as { client: Record<string, unknown> }).client = client;
};

const setSyncState = (service: MatrixClientService, state: string) => {
	(service as unknown as { syncState: string }).syncState = state;
};

const lifecycleLogin: MatrixLoginData = {
	userId: '@alice:matrix.localhost',
	accessToken: 'test-access',
	deviceId: 'DEVICE_ONE',
	homeserverUrl: 'http://matrix.localhost:18008'
};

describe('MatrixClientService', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockedMatrixClient.initRustCrypto.mockResolvedValue(undefined);
		mockedMatrixClient.getCrypto.mockReturnValue(mockedCrypto);
		vi.stubGlobal('localStorage', {
			getItem: vi.fn(() => null)
		});
	});

	it('initializes Rust crypto before registering sync and starting the client', async () => {
		const callOrder: string[] = [];
		mockedMatrixClient.initRustCrypto.mockImplementation(async () => {
			callOrder.push('crypto');
		});
		mockedMatrixClient.on.mockImplementation((eventName: string) => {
			// Crypto-event listeners (decryption retry) attach here too; the
			// ordering contract is about the sync listener.
			if (eventName === 'sync') callOrder.push('listener');
		});
		mockedMatrixClient.startClient.mockImplementation(() => {
			callOrder.push('start');
		});
		const service = new MatrixClientService();

		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'access-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});

		expect(callOrder).toEqual(['crypto', 'listener', 'start']);
		expect(mockedMatrixClient.initRustCrypto).toHaveBeenCalledWith({
			useIndexedDB: true,
			cryptoDatabasePrefix: buildMatrixCryptoStorePrefix(
				'@alice:matrix.localhost',
				'DEVICE_ONE'
			)
		});
	});

	it('keeps invisible crypto (verified-only) for a non-anonymous user when the toggle is on', async () => {
		const { setAppConfig } = await import('../utils/appConfig');
		setAppConfig({
			releaseToggles: { enableInvisibleCrypto: true }
		} as any);
		const service = new MatrixClientService();

		await service.initializeClient({
			userId: '@consultant:matrix.localhost',
			accessToken: 'access-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});

		expect(mockedCrypto.setDeviceIsolationMode).toHaveBeenCalledTimes(1);
		expect(mockedCrypto.setDeviceIsolationMode.mock.calls[0][0].kind).toBe(
			DeviceIsolationModeKind.OnlySignedDevicesIsolationMode
		);
		setAppConfig(null as any);
	});

	it('shares to all devices for an anonymous live-chat user even when invisible crypto is on (#774)', async () => {
		const { setAppConfig } = await import('../utils/appConfig');
		setAppConfig({
			releaseToggles: { enableInvisibleCrypto: true }
		} as any);
		const service = new MatrixClientService();

		await service.initializeClient({
			userId: '@anon_abc:matrix.localhost',
			accessToken: 'access-token',
			deviceId: 'DEVICE_ANON',
			homeserverUrl: 'http://matrix.localhost:18008',
			isLiveChatGuest: true
		});

		expect(mockedCrypto.setDeviceIsolationMode).toHaveBeenCalledTimes(1);
		expect(mockedCrypto.setDeviceIsolationMode.mock.calls[0][0].kind).toBe(
			DeviceIsolationModeKind.AllDevicesIsolationMode
		);
		setAppConfig(null as any);
	});

	it('preserves the anonymous flag across a token refresh so decryption keeps working (#774)', async () => {
		const { setAppConfig } = await import('../utils/appConfig');
		setAppConfig({
			releaseToggles: { enableInvisibleCrypto: true }
		} as any);
		const service = new MatrixClientService();

		await service.initializeClient({
			userId: '@anon_abc:matrix.localhost',
			accessToken: 'access-token',
			deviceId: 'DEVICE_ANON',
			homeserverUrl: 'http://matrix.localhost:18008',
			isLiveChatGuest: true
		});
		expect(mockedCrypto.setDeviceIsolationMode.mock.calls[0][0].kind).toBe(
			DeviceIsolationModeKind.AllDevicesIsolationMode
		);

		// A token refresh returns only transport fields (no isLiveChatGuest).
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@anon_abc:matrix.localhost',
			accessToken: 'refreshed-token',
			deviceId: 'DEVICE_ANON',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		await service.refreshMatrixToken();

		// The refreshed client must still share to all devices, not fall back to
		// verified-only isolation and re-break decryption.
		const lastCall = mockedCrypto.setDeviceIsolationMode.mock.calls.at(-1);
		expect(lastCall?.[0].kind).toBe(
			DeviceIsolationModeKind.AllDevicesIsolationMode
		);
		setAppConfig(null as any);
	});

	it('surfaces Rust crypto failures without leaving a client running', async () => {
		mockedMatrixClient.initRustCrypto.mockRejectedValueOnce(
			new Error('crypto store unavailable')
		);
		const service = new MatrixClientService();

		await expect(
			service.initializeClient({
				userId: '@alice:matrix.localhost',
				accessToken: 'access-token',
				deviceId: 'DEVICE_ONE',
				homeserverUrl: 'http://matrix.localhost:18008'
			})
		).rejects.toThrow('crypto store unavailable');

		expect(mockedMatrixClient.on).not.toHaveBeenCalled();
		expect(mockedMatrixClient.startClient).not.toHaveBeenCalled();
		expect(service.getClient()).toBeNull();
	});

	it('keeps token recovery available after a crypto startup error in the active session', async () => {
		mockedMatrixClient.initRustCrypto.mockRejectedValueOnce(
			new Error('temporarily unavailable')
		);
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce(lifecycleLogin);
		const service = new MatrixClientService();
		await expect(service.initializeClient(lifecycleLogin)).rejects.toThrow(
			'temporarily unavailable'
		);

		await service.refreshMatrixToken();

		expect(getMatrixAccessToken).toHaveBeenCalledOnce();
		expect(mockedMatrixClient.startClient).toHaveBeenCalledOnce();
		expect(service.getClient()).toBe(mockedMatrixClient);
	});

	it('closes crypto that finishes bootstrapping after the client was stopped', async () => {
		const crypto = Promise.withResolvers<void>();
		mockedMatrixClient.initRustCrypto.mockReturnValueOnce(crypto.promise);
		const service = new MatrixClientService();
		const initialization = service.initializeClient(lifecycleLogin);

		service.stopAndCleanup();
		const stopsBeforeCryptoFinishes =
			mockedMatrixClient.stopClient.mock.calls.length;
		crypto.resolve();
		await initialization;

		expect(mockedMatrixClient.startClient).not.toHaveBeenCalled();
		expect(mockedMatrixClient.on).not.toHaveBeenCalled();
		expect(mockedMatrixClient.stopClient).toHaveBeenCalledTimes(
			stopsBeforeCryptoFinishes + 1
		);
		expect(service.getClient()).toBeNull();
	});

	it('discards an unpublished startup when its caller ends the session', async () => {
		const crypto = Promise.withResolvers<void>();
		mockedMatrixClient.initRustCrypto.mockReturnValueOnce(crypto.promise);
		const service = new MatrixClientService();
		let sessionActive = true;
		const initialization = service.initializeClient(
			lifecycleLogin,
			() => sessionActive
		);

		sessionActive = false;
		crypto.resolve();
		await initialization;

		expect(mockedMatrixClient.startClient).not.toHaveBeenCalled();
		expect(service.getClient()).toBeNull();
	});

	it('leaves the replacement active when previous crypto initialization fails', async () => {
		const crypto = Promise.withResolvers<void>();
		mockedMatrixClient.initRustCrypto.mockReturnValueOnce(crypto.promise);
		const replacement = {
			...mockedMatrixClient,
			stopClient: vi.fn(),
			removeAllListeners: vi.fn()
		};
		vi.mocked(createMatrixClient)
			.mockReturnValueOnce(
				mockedMatrixClient as unknown as ReturnType<
					typeof createMatrixClient
				>
			)
			.mockReturnValueOnce(
				replacement as unknown as ReturnType<typeof createMatrixClient>
			);
		const service = new MatrixClientService();
		const superseded = service.initializeClient(lifecycleLogin);
		await service.initializeClient({
			...lifecycleLogin,
			userId: '@bea:matrix.localhost',
			deviceId: 'DEVICE_TWO'
		});

		crypto.reject(new Error('previous account crypto cancelled'));
		await superseded.catch(() => undefined);

		expect(service.getClient()).toBe(replacement);
		expect(replacement.stopClient).not.toHaveBeenCalled();
	});

	it('discards a token refresh that completes after session teardown', async () => {
		const login = Promise.withResolvers<MatrixLoginData>();
		vi.mocked(getMatrixAccessToken).mockReturnValueOnce(login.promise);
		const service = new MatrixClientService();
		await service.initializeClient(lifecycleLogin);
		const refresh = service.refreshMatrixToken();
		await vi.waitFor(() =>
			expect(getMatrixAccessToken).toHaveBeenCalledOnce()
		);

		service.stopAndCleanup();
		login.resolve({
			...lifecycleLogin,
			accessToken: 'refreshed-test-access'
		});
		await refresh;

		expect(persistMatrixLoginData).not.toHaveBeenCalled();
		expect(mockedMatrixClient.startClient).toHaveBeenCalledOnce();
		expect(service.getClient()).toBeNull();
	});

	it('arms refresh at the original deadline after a slow crypto startup', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		const timer = vi.spyOn(window, 'setTimeout').mockReturnValue(1);
		try {
			vi.setSystemTime(new Date('2026-11-18T12:00:00Z'));
			const crypto = Promise.withResolvers<void>();
			mockedMatrixClient.initRustCrypto.mockReturnValueOnce(
				crypto.promise
			);
			const service = new MatrixClientService();
			const initialization = service.initializeClient({
				...lifecycleLogin,
				expiresInMs: 130_000
			});

			vi.setSystemTime(new Date('2026-11-18T12:00:12Z'));
			crypto.resolve();
			await initialization;

			expect(timer).toHaveBeenCalledExactlyOnceWith(
				expect.any(Function),
				0
			);
			service.stopAndCleanup();
		} finally {
			timer.mockRestore();
			vi.useRealTimers();
		}
	});

	it('releases a refresh blocked on a crypto hold when the session ends', async () => {
		const service = new MatrixClientService();
		await service.initializeClient(lifecycleLogin);
		const releaseHold = Promise.withResolvers<void>();
		const holdStarted = Promise.withResolvers<void>();
		const held = service.holdTokenRefreshDuring(() => {
			holdStarted.resolve();
			return releaseHold.promise;
		});
		await holdStarted.promise;
		const refreshFinished = vi.fn();
		const refresh = service.refreshMatrixToken().then(refreshFinished);

		try {
			service.stopAndCleanup();
			await vi.waitFor(
				() => expect(refreshFinished).toHaveBeenCalledOnce(),
				{ timeout: 100 }
			);
			expect(getMatrixAccessToken).not.toHaveBeenCalled();
		} finally {
			releaseHold.resolve();
			await held;
			await refresh;
		}
	});

	it('destroys owned event handlers when logout interrupts a client replacement', async () => {
		const service = new MatrixClientService();
		await service.initializeClient(lifecycleLogin);
		const bridgeDestroy = vi.spyOn(matrixLiveEventBridge, 'destroy');
		const callsDestroy = vi.spyOn(matrixCallService, 'destroy');
		const crypto = Promise.withResolvers<void>();
		mockedMatrixClient.initRustCrypto.mockReturnValueOnce(crypto.promise);
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce(lifecycleLogin);
		const refresh = service.refreshMatrixToken();
		try {
			await vi.waitFor(() =>
				expect(mockedMatrixClient.initRustCrypto).toHaveBeenCalledTimes(
					2
				)
			);
			await service.logout();
			expect(bridgeDestroy).toHaveBeenCalledOnce();
			expect(callsDestroy).toHaveBeenCalledOnce();
		} finally {
			crypto.resolve();
			await refresh;
			bridgeDestroy.mockRestore();
			callsDestroy.mockRestore();
		}
	});

	it('tears down the current client and surfaces an SDK startup failure', async () => {
		mockedMatrixClient.startClient.mockRejectedValueOnce(
			new Error('SDK could not start')
		);
		const service = new MatrixClientService();

		await expect(service.initializeClient(lifecycleLogin)).rejects.toThrow(
			'SDK could not start'
		);
		expect(service.getClient()).toBeNull();
		expect(mockedMatrixClient.stopClient).toHaveBeenCalled();
	});

	it('does not clear the new session handlers when the outgoing client stops', async () => {
		const outgoing = new MatrixClientService();
		await outgoing.initializeClient(lifecycleLogin);
		const replacementSdk = {
			...mockedMatrixClient,
			stopClient: vi.fn(),
			removeAllListeners: vi.fn()
		};
		vi.mocked(createMatrixClient).mockReturnValueOnce(
			replacementSdk as unknown as ReturnType<typeof createMatrixClient>
		);
		const replacement = new MatrixClientService();
		await replacement.initializeClient({
			...lifecycleLogin,
			userId: '@other:matrix.localhost'
		});
		const bridgeDestroy = vi.spyOn(matrixLiveEventBridge, 'destroy');
		const callsDestroy = vi.spyOn(matrixCallService, 'destroy');

		try {
			await outgoing.logout();
			expect(replacement.getClient()).toBe(replacementSdk);
			expect(replacementSdk.stopClient).not.toHaveBeenCalled();
			expect(bridgeDestroy).not.toHaveBeenCalled();
			expect(callsDestroy).not.toHaveBeenCalled();
		} finally {
			bridgeDestroy.mockRestore();
			callsDestroy.mockRestore();
			replacement.stopAndCleanup();
		}
	});

	/**
	 * A crypto reset spans deleting the backup, the UIA round-trip and new
	 * keys. A token refresh in that window stops the client under it and
	 * rotates the password, which leaves the account half-reset (#1504 review).
	 * The refresh waits until the operation has settled.
	 */
	it('holds a token refresh until a crypto operation on the client has settled', async () => {
		vi.mocked(getMatrixAccessToken).mockResolvedValue({
			userId: '@alice:matrix.localhost',
			accessToken: 'replacement-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		let finishReset: (() => void) | undefined;
		let resetStarted: (() => void) | undefined;
		const started = new Promise<void>(
			(resolve) => (resetStarted = resolve)
		);
		const reset = service.holdTokenRefreshDuring(
			() =>
				new Promise<void>((resolve) => {
					finishReset = resolve;
					resetStarted?.();
				})
		);
		await started;

		const refresh = service.refreshMatrixToken();
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
		expect(getMatrixAccessToken).not.toHaveBeenCalled();

		finishReset?.();
		await reset;
		await refresh;
		expect(getMatrixAccessToken).toHaveBeenCalledOnce();
	});

	/**
	 * The other direction: a refresh already in flight (e.g. after
	 * M_UNKNOWN_TOKEN) must finish before the crypto operation starts, or it
	 * replaces the client under the reset (#1504 review).
	 */
	it('starts a crypto operation only after a refresh already in flight', async () => {
		let finishLogin: ((value: unknown) => void) | undefined;
		vi.mocked(getMatrixAccessToken).mockReturnValueOnce(
			new Promise((resolve) => (finishLogin = resolve)) as any
		);
		const service = new MatrixClientService();
		const refresh = service.refreshMatrixToken();
		const operation = vi.fn(async () => 'done');

		const held = service.holdTokenRefreshDuring(operation);
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
		expect(operation).not.toHaveBeenCalled();

		finishLogin?.({
			userId: '@alice:matrix.localhost',
			accessToken: 'replacement-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		await refresh;
		await expect(held).resolves.toBe('done');
		expect(operation).toHaveBeenCalledOnce();
	});

	/**
	 * No escape hatch: a slow homeserver can keep a reset busy for minutes, and
	 * a refresh that gives up waiting would replace the client under it
	 * (#1504 review). Deadlock is ruled out instead: inside a held operation,
	 * ensureFreshToken neither starts nor awaits a refresh.
	 */
	it('keeps a refresh waiting for as long as the crypto operation runs', async () => {
		vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
		try {
			vi.mocked(getMatrixAccessToken).mockResolvedValue({
				userId: '@alice:matrix.localhost',
				accessToken: 'replacement-token',
				deviceId: 'DEVICE_ONE',
				homeserverUrl: 'http://matrix.localhost:18008'
			});
			const service = new MatrixClientService();
			let finishReset: (() => void) | undefined;
			let resetStarted: (() => void) | undefined;
			const started = new Promise<void>(
				(resolve) => (resetStarted = resolve)
			);
			const reset = service.holdTokenRefreshDuring(
				() =>
					new Promise<void>((resolve) => {
						finishReset = resolve;
						resetStarted?.();
					})
			);
			await started;

			const refresh = service.refreshMatrixToken();
			await vi.advanceTimersByTimeAsync(10 * 60_000);
			expect(getMatrixAccessToken).not.toHaveBeenCalled();

			finishReset?.();
			await reset;
			await refresh;
			expect(getMatrixAccessToken).toHaveBeenCalledOnce();
		} finally {
			vi.useRealTimers();
		}
	});

	it.each(['before', 'after'])(
		'ends only the outgoing call when logout occurs %s replacement PREPARED',
		async (timing) => {
			const createSdkClient = () => ({
				...mockedMatrixClient,
				on: vi.fn<
					(event: string, listener: (state: string) => void) => void
				>(),
				getRoom: vi.fn().mockReturnValue({
					hasEncryptionStateEvent: () => true
				}),
				getMediaHandler: () =>
					Object.assign(new EventEmitter(), { userMediaStreams: [] })
			});
			const prepareClient = (
				client: ReturnType<typeof createSdkClient>
			) => {
				const sync = client.on.mock.calls.find(
					([name]) => name === 'sync'
				);
				if (!sync) throw new Error('Expected a Matrix sync listener');
				sync[1]('PREPARED');
			};
			const createCall = () => {
				const stopTrack = vi.fn();
				const call = Object.assign(new EventEmitter(), {
					roomId: '!room:matrix.localhost',
					answer: vi.fn().mockResolvedValue(undefined),
					hangup: vi.fn(),
					localUsermediaFeed: {
						stream: { getTracks: () => [{ stop: stopTrack }] }
					}
				});
				return { call, stopTrack };
			};
			const outgoingClient = createSdkClient();
			const replacementClient = createSdkClient();
			vi.mocked(createMatrixClient)
				.mockReturnValueOnce(
					outgoingClient as unknown as ReturnType<
						typeof createMatrixClient
					>
				)
				.mockReturnValueOnce(
					replacementClient as unknown as ReturnType<
						typeof createMatrixClient
					>
				);
			const outgoing = new MatrixClientService();
			const replacement = new MatrixClientService();
			const oldCall = createCall();
			const newCall = createCall();

			try {
				await outgoing.initializeClient(lifecycleLogin);
				prepareClient(outgoingClient);
				await matrixCallService.answerCall(
					oldCall.call as unknown as MatrixCall,
					false
				);
				await replacement.initializeClient({
					...lifecycleLogin,
					userId: '@other:matrix.localhost'
				});

				if (timing === 'before') {
					await outgoing.logout();
					expect(oldCall.stopTrack).toHaveBeenCalledOnce();
				}
				prepareClient(replacementClient);
				await matrixCallService.answerCall(
					newCall.call as unknown as MatrixCall,
					false
				);
				if (timing === 'after') await outgoing.logout();

				expect(oldCall.call.hangup).toHaveBeenCalledOnce();
				expect(oldCall.stopTrack).toHaveBeenCalledOnce();
				oldCall.call.emit(CallEvent.State, CallState.Ended);
				oldCall.call.emit(CallEvent.Hangup);
				expect(newCall.call.hangup).not.toHaveBeenCalled();
				expect(newCall.stopTrack).not.toHaveBeenCalled();
				expect(matrixCallService.getActiveCall()).toBe(newCall.call);
			} finally {
				outgoing.stopAndCleanup();
				replacement.stopAndCleanup();
			}
		}
	);

	it('does not deadlock when a held operation checks its token', async () => {
		const service = new MatrixClientService();

		const result = await service.holdTokenRefreshDuring(async () => {
			// The token has expired by the time the operation checks it.
			vi.stubGlobal('localStorage', {
				getItem: vi.fn((key: string) =>
					key === 'matrix_token_expires_at'
						? String(Date.now() - 1)
						: null
				)
			});
			await service.ensureFreshToken();
			return 'finished';
		});

		expect(result).toBe('finished');
		expect(getMatrixAccessToken).not.toHaveBeenCalled();
	});

	it('still refreshes after a held crypto operation failed', async () => {
		vi.mocked(getMatrixAccessToken).mockResolvedValue({
			userId: '@alice:matrix.localhost',
			accessToken: 'replacement-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		const failed = service.holdTokenRefreshDuring(() =>
			Promise.reject(new Error('reset failed'))
		);

		await expect(failed).rejects.toThrow('reset failed');
		await service.refreshMatrixToken();
		expect(getMatrixAccessToken).toHaveBeenCalledOnce();
	});

	it('waits for replacement-client crypto initialization during token refresh', async () => {
		let resolveCrypto: (() => void) | undefined;
		mockedMatrixClient.initRustCrypto.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				resolveCrypto = resolve;
			})
		);
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'replacement-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();

		let refreshCompleted = false;
		const refresh = service.refreshMatrixToken().then(() => {
			refreshCompleted = true;
		});
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));

		expect(refreshCompleted).toBe(false);
		expect(mockedMatrixClient.startClient).not.toHaveBeenCalled();
		resolveCrypto?.();
		await refresh;
		expect(mockedMatrixClient.startClient).toHaveBeenCalledOnce();
	});

	it('contains a failed fire-and-forget refresh from the sync listener', async () => {
		let syncListener:
			| ((
					state: string,
					previous: string | null,
					error?: unknown
			  ) => void)
			| undefined;
		mockedMatrixClient.on.mockImplementation((_event, listener) => {
			syncListener = listener;
		});
		vi.mocked(getMatrixAccessToken).mockRejectedValueOnce(
			new Error('refresh failed')
		);
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'expired-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});

		syncListener?.('ERROR', null, {
			httpStatus: 401,
			message: 'Access token has expired'
		});
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));

		expect(getMatrixAccessToken).toHaveBeenCalledWith({
			forceRefresh: true
		});
	});

	it('recovers once with a fresh device when Rust crypto reports an OTK conflict', async () => {
		const syncListeners: Array<
			(state: string, previous: string | null, error?: unknown) => void
		> = [];
		mockedMatrixClient.on.mockImplementation((event, listener) => {
			if (event === 'sync') {
				syncListeners.push(listener);
			}
		});
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'fresh-token',
			deviceId: 'DEVICE_TWO',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'stale-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const errorObserver = vi.mocked(createMatrixClient).mock.calls[0]?.[1];

		errorObserver?.(
			'Failed to process outgoing request 0: M_UNKNOWN: MatrixError: [400] One time key signed_curve25519:AAAAAAAAAAQ already exists.'
		);
		errorObserver?.(
			'Failed to process outgoing request 0: M_UNKNOWN: MatrixError: [400] One time key signed_curve25519:AAAAAAAAAAQ already exists.'
		);
		await vi.waitFor(() => {
			expect(createMatrixClient).toHaveBeenCalledTimes(2);
		});
		syncListeners.at(-1)?.('PREPARED', null);

		expect(clearPersistedMatrixDeviceId).toHaveBeenCalledOnce();
		expect(clearPersistedMatrixDeviceId).toHaveBeenCalledWith(
			'@alice:matrix.localhost'
		);
		expect(getMatrixAccessToken).toHaveBeenCalledOnce();
		expect(persistMatrixLoginData).toHaveBeenCalledWith(
			expect.objectContaining({ deviceId: 'DEVICE_TWO' })
		);
		expect(createMatrixClient).toHaveBeenLastCalledWith(
			expect.objectContaining({ deviceId: 'DEVICE_TWO' }),
			expect.any(Function),
			undefined
		);
	});

	it('blocks outbound sends until the recovered client reaches PREPARED', async () => {
		const syncListeners: Array<
			(state: string, previous: string | null, error?: unknown) => void
		> = [];
		mockedMatrixClient.on.mockImplementation((event, listener) => {
			if (event === 'sync') {
				syncListeners.push(listener);
			}
		});
		mockedMatrixClient.sendMessage.mockResolvedValue({ event_id: '$sent' });
		// The recovered client's sync has delivered the joined room.
		mockedMatrixClient.getRoom.mockReturnValue({
			getMyMembership: () => 'join'
		});
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'fresh-token',
			deviceId: 'DEVICE_TWO',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'stale-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const errorObserver = vi.mocked(createMatrixClient).mock.calls[0]?.[1];

		errorObserver?.(
			'Failed to process outgoing request 0: M_UNKNOWN: MatrixError: [400] One time key signed_curve25519:AAAAAAAAAAQ already exists.'
		);
		const send = service.sendMessage('!room:matrix.localhost', 'hello');
		await vi.waitFor(() => {
			expect(createMatrixClient).toHaveBeenCalledTimes(2);
		});

		expect(mockedMatrixClient.sendMessage).not.toHaveBeenCalled();
		syncListeners.at(-1)?.('PREPARED', null);
		await send;
		expect(mockedMatrixClient.sendMessage).toHaveBeenCalledOnce();
	});

	it('exposes only the recovered PREPARED client to encryption setup (#839)', async () => {
		const syncListeners: Array<
			(state: string, previous: string | null, error?: unknown) => void
		> = [];
		const recoveredClient = {
			...mockedMatrixClient,
			initRustCrypto: vi.fn().mockResolvedValue(undefined),
			getCrypto: vi.fn().mockReturnValue(mockedCrypto),
			on: vi.fn((event, listener) => {
				if (event === 'sync') syncListeners.push(listener);
			}),
			removeAllListeners: vi.fn(),
			removeListener: vi.fn(),
			startClient: vi.fn(),
			stopClient: vi.fn()
		};
		mockedMatrixClient.on.mockImplementation((event, listener) => {
			if (event === 'sync') {
				syncListeners.push(listener);
			}
		});
		vi.mocked(createMatrixClient)
			.mockReturnValueOnce(mockedMatrixClient as any)
			.mockReturnValueOnce(recoveredClient as any);
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'fresh-token',
			deviceId: 'DEVICE_TWO',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'stale-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const errorObserver = vi.mocked(createMatrixClient).mock.calls[0]?.[1];

		errorObserver?.(
			'Failed to process outgoing request 0: M_UNKNOWN: MatrixError: [400] One time key signed_curve25519:AAAAAAAAAAQ already exists.'
		);
		const readyClient = service.getReadyClient();
		let settled = false;
		void readyClient.finally(() => {
			settled = true;
		});
		await vi.waitFor(() => {
			expect(createMatrixClient).toHaveBeenCalledTimes(2);
		});

		expect(settled).toBe(false);
		syncListeners.at(-1)?.('PREPARED', null);
		await expect(readyClient).resolves.toBe(recoveredClient);
		expect(service.getStaleDeviceRecoveryVersion()).toBe(1);
	});

	it('keeps waiting when stale-device recovery starts during the initial readiness wait (#839)', async () => {
		const syncListeners: Array<
			(state: string, previous: string | null, error?: unknown) => void
		> = [];
		const recoveredClient = {
			...mockedMatrixClient,
			initRustCrypto: vi.fn().mockResolvedValue(undefined),
			getCrypto: vi.fn().mockReturnValue(mockedCrypto),
			on: vi.fn((event, listener) => {
				if (event === 'sync') syncListeners.push(listener);
			}),
			removeAllListeners: vi.fn(),
			removeListener: vi.fn(),
			startClient: vi.fn(),
			stopClient: vi.fn()
		};
		mockedMatrixClient.on.mockImplementation((event, listener) => {
			if (event === 'sync') syncListeners.push(listener);
		});
		vi.mocked(createMatrixClient)
			.mockReturnValueOnce(mockedMatrixClient as any)
			.mockReturnValueOnce(recoveredClient as any);
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'fresh-token',
			deviceId: 'DEVICE_TWO',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'stale-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		const errorObserver = vi.mocked(createMatrixClient).mock.calls[0]?.[1];

		const readyClient = service.getReadyClient();
		await vi.waitFor(() => {
			expect(
				(service as unknown as { syncStateListeners: Set<unknown> })
					.syncStateListeners.size
			).toBeGreaterThan(0);
		});
		errorObserver?.(
			'Failed to process outgoing request 0: M_UNKNOWN: MatrixError: [400] One time key signed_curve25519:AAAAAAAAAAQ already exists.'
		);
		await vi.waitFor(() =>
			expect(createMatrixClient).toHaveBeenCalledTimes(2)
		);
		syncListeners.at(-1)?.('PREPARED', null);

		await expect(readyClient).resolves.toBe(recoveredClient);
	});

	it('fails a recovered-client readiness wait immediately when that client is replaced', async () => {
		const service = new MatrixClientService();
		const recoveredClient = {
			...mockedMatrixClient
		};
		const replacementClient = {
			...mockedMatrixClient
		};
		setClient(service, recoveredClient);

		const wait = (
			service as unknown as {
				waitForClientPrepared: (
					client: Record<string, unknown>,
					timeoutMs: number
				) => Promise<void>;
			}
		).waitForClientPrepared(recoveredClient, 30_000);

		setClient(service, replacementClient);
		(
			service as unknown as {
				notifySyncStateListeners: () => void;
			}
		).notifySyncStateListeners();

		await expect(wait).rejects.toThrow(
			'Recovered Matrix client was replaced before reaching PREPARED'
		);
	});

	it('propagates the second readiness failure after following a replacement client', async () => {
		const service = new MatrixClientService();
		const initialClient = { ...mockedMatrixClient };
		const replacementClient = { ...mockedMatrixClient };
		const secondFailure = new Error('replacement readiness failed');
		setClient(service, initialClient);

		vi.spyOn(service as any, 'waitForClientPrepared')
			.mockImplementationOnce(async () => {
				setClient(service, replacementClient);
				throw new Error('initial client replaced');
			})
			.mockRejectedValueOnce(secondFailure);

		await expect(service.getReadyClient()).rejects.toBe(secondFailure);
	});

	it('treats the steady SYNCING state as prepared after recovery (#839)', async () => {
		const service = new MatrixClientService();
		setClient(service, mockedMatrixClient);
		setSyncState(service, 'SYNCING');

		await expect(service.getReadyClient()).resolves.toBe(
			mockedMatrixClient
		);
		expect(service.isReady()).toBe(true);
	});

	it('refreshes the token when sync fails with M_UNKNOWN_TOKEN (invalidated access token)', async () => {
		let syncListener:
			| ((
					state: string,
					previous: string | null,
					error?: unknown
			  ) => void)
			| undefined;
		mockedMatrixClient.on.mockImplementation((_event, listener) => {
			syncListener = listener;
		});
		const service = new MatrixClientService();
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'invalidated-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		vi.mocked(getMatrixAccessToken).mockClear();
		vi.mocked(getMatrixAccessToken).mockRejectedValueOnce(
			new Error('refresh failed')
		);

		// Exact shape delivered by matrix-js-sdk sync state ERROR when Synapse
		// rejects an invalidated token: ISyncStateData wrapping a MatrixError.
		syncListener?.('ERROR', null, {
			error: {
				errcode: 'M_UNKNOWN_TOKEN',
				data: {
					errcode: 'M_UNKNOWN_TOKEN',
					error: 'Invalid access token passed.'
				},
				httpStatus: 401,
				message: 'MatrixError: [401] Invalid access token passed.'
			}
		});
		await new Promise((resolve) => globalThis.setTimeout(resolve, 0));

		expect(getMatrixAccessToken).toHaveBeenCalledWith({
			forceRefresh: true
		});
	});

	it('notifies client-change subscribers when a token refresh swaps the client', async () => {
		const service = new MatrixClientService();
		const seenClients: unknown[] = [];
		service.onClientChange((client) => {
			seenClients.push(client);
		});

		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'first-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'second-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		service.stopAndCleanup();

		// One notification per new client instance, one for the final teardown.
		expect(seenClients).toEqual([
			mockedMatrixClient,
			mockedMatrixClient,
			null
		]);
	});

	it('unsubscribes client-change listeners via the returned detach function', async () => {
		const service = new MatrixClientService();
		const listener = vi.fn();
		const detach = service.onClientChange(listener);
		detach();

		await service.initializeClient({
			userId: '@alice:matrix.localhost',
			accessToken: 'first-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});

		expect(listener).not.toHaveBeenCalled();
	});

	it('sends Matrix messages in migration rooms without native Matrix encryption state', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$event' })
		);
		const service = new MatrixClientService();
		setClient(service, {
			sendMessage,
			isRoomEncrypted: () => false,
			getRoom: () => ({
				hasEncryptionStateEvent: () => false,
				currentState: {
					getStateEvents: () => null
				}
			})
		});

		await expect(
			service.sendMessage('!room:example.org', 'Hello Matrix')
		).resolves.toEqual({ event_id: '$event' });
		expect(sendMessage).toHaveBeenCalledWith('!room:example.org', {
			msgtype: 'm.text',
			body: 'Hello Matrix'
		});
	});

	it('refuses a send that requires encryption into a room without encryption state (#2337)', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$event' })
		);
		const service = new MatrixClientService();
		setClient(service, {
			sendMessage,
			isRoomEncrypted: () => false,
			getRoom: () => ({
				hasEncryptionStateEvent: () => false,
				currentState: {
					getStateEvents: () => null
				}
			})
		});

		await expect(
			service.sendMessage('!room:example.org', 'Termin am 18.11.', {
				requireEncryptedRoom: true
			})
		).rejects.toThrow('confirmed as an encrypted Matrix room');
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('sends a message that requires encryption into an encrypted room (#2337)', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$event' })
		);
		const service = new MatrixClientService();
		setClient(service, {
			sendMessage,
			getRoom: () => ({ hasEncryptionStateEvent: () => true })
		});

		await expect(
			service.sendMessage('!room:example.org', 'Termin am 18.11.', {
				requireEncryptedRoom: true
			})
		).resolves.toEqual({ event_id: '$event' });
		expect(sendMessage).toHaveBeenCalledWith('!room:example.org', {
			msgtype: 'm.text',
			body: 'Termin am 18.11.'
		});
	});

	it('refreshes tracked room-member device keys before the first encrypted send (#551)', async () => {
		const request = { type: 'keys-query' };
		const clonedApu = { id: '@apu:matrix.localhost' };
		const trackedApu = {
			toString: () => '@apu:matrix.localhost',
			clone: vi.fn(() => clonedApu)
		};
		const makeOutgoingRequest = vi.fn().mockResolvedValue(undefined);
		const queryKeysForUsers = vi.fn(() => request);
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$event' });
		const room = {
			getEncryptionTargetMembers: vi
				.fn()
				.mockResolvedValue([
					{ userId: '@marge:matrix.localhost' },
					{ userId: '@apu:matrix.localhost' }
				])
		};
		const client = {
			getUserId: () => '@marge:matrix.localhost',
			getRoom: vi.fn(() => room),
			getCrypto: () => ({
				olmMachine: {
					trackedUsers: vi
						.fn()
						.mockResolvedValue(new Set([trackedApu])),
					queryKeysForUsers
				},
				outgoingRequestProcessor: { makeOutgoingRequest }
			}),
			sendMessage
		};
		const service = new MatrixClientService();
		setClient(service, client);

		await service.sendMessage('!room:matrix.localhost', 'hello');
		await service.sendMessage('!room:matrix.localhost', 'again');

		expect(room.getEncryptionTargetMembers).toHaveBeenCalledOnce();
		expect(trackedApu.clone).toHaveBeenCalledOnce();
		expect(queryKeysForUsers).toHaveBeenCalledWith([clonedApu]);
		expect(makeOutgoingRequest).toHaveBeenCalledWith(request);
		expect(makeOutgoingRequest.mock.invocationCallOrder[0]).toBeLessThan(
			sendMessage.mock.invocationCallOrder[0]
		);
	});

	it('uses an explicit transaction id for an idempotent Matrix send', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$event' })
		);
		const service = new MatrixClientService();
		setClient(service, {
			makeTxnId: () => 'generated-transaction',
			sendMessage,
			getRoom: () => ({})
		});

		await service.sendMessage(
			'!room:example.org',
			'Encrypted initial enquiry',
			undefined,
			'oriso.enquiry.42'
		);

		expect(sendMessage).toHaveBeenCalledWith(
			'!room:example.org',
			{ msgtype: 'm.text', body: 'Encrypted initial enquiry' },
			'oriso.enquiry.42'
		);
	});

	// Node 18 (the CI runtime) has no global File; the send path only reads
	// name, type and size, so a structural stub keeps the tests portable.
	const stubTextFile = () =>
		({
			name: 'notes.txt',
			type: 'text/plain',
			size: 7
		}) as unknown as File;

	const createRefreshableClient = (overrides: Record<string, unknown>) => {
		const request = { type: 'keys-query' };
		const trackedUser = {
			toString: () => '@apu:matrix.localhost',
			clone: vi.fn(() => ({ id: '@apu:matrix.localhost' }))
		};
		const makeOutgoingRequest = vi.fn().mockResolvedValue(undefined);
		const queryKeysForUsers = vi.fn(() => request);
		const room = {
			getEncryptionTargetMembers: vi
				.fn()
				.mockResolvedValue([{ userId: '@apu:matrix.localhost' }])
		};
		return {
			makeOutgoingRequest,
			queryKeysForUsers,
			client: {
				getUserId: () => '@marge:matrix.localhost',
				getRoom: vi.fn(() => room),
				getCrypto: () => ({
					olmMachine: {
						trackedUsers: vi
							.fn()
							.mockResolvedValue(new Set([trackedUser])),
						queryKeysForUsers
					},
					outgoingRequestProcessor: { makeOutgoingRequest }
				}),
				...overrides
			}
		};
	};

	it('refreshes tracked room-member device keys before a file upload', async () => {
		const uploadContent = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/file' });
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$event' });
		const { client, makeOutgoingRequest } = createRefreshableClient({
			uploadContent,
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await service.sendFileMessage('!room:matrix.localhost', stubTextFile());

		expect(makeOutgoingRequest.mock.invocationCallOrder[0]).toBeLessThan(
			uploadContent.mock.invocationCallOrder[0]
		);
		expect(sendMessage).toHaveBeenCalledOnce();
	});

	const uploadPicture = async (
		beforeUploadEnds: (service: MatrixClientService) => void
	) => {
		let finishUpload: (value: { content_uri: string }) => void = () => {};
		const uploadContent = vi.fn(
			() =>
				new Promise<{ content_uri: string }>((resolve) => {
					finishUpload = resolve;
				})
		);
		const { client } = createRefreshableClient({
			uploadContent,
			sendMessage: vi.fn().mockResolvedValue({ event_id: '$event' }),
			stopClient: vi.fn(),
			removeAllListeners: vi.fn()
		});
		const service = new MatrixClientService();
		setClient(service, client);
		vi.mocked(rememberOwnUploadPreview).mockClear();
		const sending = service
			.sendFileMessage('!room:matrix.localhost', stubTextFile())
			.catch(() => undefined);
		await vi.waitFor(() => expect(uploadContent).toHaveBeenCalled());
		beforeUploadEnds(service);
		finishUpload({ content_uri: 'mxc://server/file' });
		await sending;
	};

	it('keeps a preview of the own picture once it is uploaded (#2976)', async () => {
		await uploadPicture(() => undefined);

		expect(rememberOwnUploadPreview).toHaveBeenCalledWith(
			'mxc://server/file',
			expect.anything()
		);
	});

	it('keeps no preview of a picture whose upload ends after logout (#2976)', async () => {
		await uploadPicture((service) => service.stopAndCleanup());

		expect(rememberOwnUploadPreview).not.toHaveBeenCalled();
	});

	it('reports real uploaded bytes as a percentage', async () => {
		const uploadContent = vi.fn(async (_blob, options) => {
			options.progressHandler({ loaded: 25, total: 100 });
			options.progressHandler({ loaded: 90, total: 100 });
			return { content_uri: 'mxc://server/file' };
		});
		const { client } = createRefreshableClient({
			uploadContent,
			sendMessage: vi.fn().mockResolvedValue({ event_id: '$event' })
		});
		const service = new MatrixClientService();
		setClient(service, client);
		const uploadProgress = vi.fn();

		await service.sendFileMessage(
			'!room:matrix.localhost',
			stubTextFile(),
			{ uploadProgress }
		);

		expect(uploadProgress.mock.calls.map(([percent]) => percent)).toEqual([
			25, 90, 100
		]);
	});

	// The homeserver must only ever see ciphertext: no file name, no MIME
	// type, no plain `url` in the event (replaces the retired Cypress spec
	// matrix-send-message-privacy, FE#2572).
	it('uploads a file only as opaque ciphertext and sends the encrypted-file shape', async () => {
		const uploadContent = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/file' });
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$event' });
		const { client } = createRefreshableClient({
			uploadContent,
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await service.sendFileMessage(
			'!room:matrix.localhost',
			new File(['secret case note'], 'case-note.txt', {
				type: 'text/plain'
			})
		);

		expect(uploadContent).toHaveBeenCalledTimes(1);
		const [uploaded, uploadOptions] = uploadContent.mock.calls[0];
		expect(uploaded).toBe('encrypted-blob');
		expect(uploadOptions).toMatchObject({
			includeFilename: false,
			type: 'application/octet-stream'
		});
		const content = sendMessage.mock.calls[0][1];
		expect(content).not.toHaveProperty('url');
		expect(content.file).toMatchObject({
			url: 'mxc://server/file',
			v: 'v2'
		});
	});

	it('names a failed token refresh, so a 503 is not just an unknown error', async () => {
		const uploadContent = vi.fn();
		const { client } = createRefreshableClient({ uploadContent });
		const service = new MatrixClientService();
		setClient(service, client);
		const cause = new Error('CATCH_ALL');
		(
			service as unknown as { ensureFreshToken: () => Promise<void> }
		).ensureFreshToken = vi.fn().mockRejectedValue(cause);

		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile())
		).rejects.toMatchObject({
			name: 'MatrixTokenUnavailableError',
			cause
		});
		expect(uploadContent).not.toHaveBeenCalled();
	});

	it('does not upload when the send was cancelled before the first byte', async () => {
		const uploadContent = vi.fn();
		const { client } = createRefreshableClient({ uploadContent });
		const service = new MatrixClientService();
		setClient(service, client);
		const abortController = new AbortController();
		abortController.abort();

		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile(), {
				abortController
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(uploadContent).not.toHaveBeenCalled();
	});

	it('stops text handed off to Matrix if the account changes during device sync', async () => {
		let current = true;
		const sendMessage = vi.fn();
		const { client, makeOutgoingRequest } = createRefreshableClient({
			sendMessage
		});
		makeOutgoingRequest.mockImplementationOnce(async () => {
			current = false;
		});
		const service = new MatrixClientService();
		setClient(service, client);
		await expect(
			service.sendMessage('!room:matrix.localhost', 'hello', {
				canSend: () => current
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(makeOutgoingRequest).toHaveBeenCalledOnce();
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('does not retry text under another account after a token refresh', async () => {
		let current = true;
		const sendMessage = vi.fn().mockRejectedValueOnce({
			errcode: 'M_UNKNOWN',
			httpStatus: 401,
			message: 'Access token has expired'
		});
		const { client } = createRefreshableClient({ sendMessage });
		const service = new MatrixClientService();
		setClient(service, client);
		vi.spyOn(service, 'refreshMatrixToken').mockImplementationOnce(
			async () => {
				current = false;
			}
		);
		await expect(
			service.sendMessage('!room:matrix.localhost', 'hello', {
				canSend: () => current
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(sendMessage).toHaveBeenCalledOnce();
	});

	it('checks the account again between encryption and media upload', async () => {
		let current = true;
		const { encryptMatrixAttachment } = await import(
			'../utils/matrixEncryptedAttachment'
		);
		const encrypt = vi
			.mocked(encryptMatrixAttachment)
			.getMockImplementation()!;
		vi.mocked(encryptMatrixAttachment).mockImplementationOnce(
			async (...args) => {
				const result = await encrypt(...args);
				current = false;
				return result;
			}
		);
		const uploadContent = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/file' });
		const sendMessage = vi.fn();
		const { client } = createRefreshableClient({
			uploadContent,
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);
		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile(), {
				canSend: () => current
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(uploadContent).not.toHaveBeenCalled();
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('stops a delayed attachment before SDK dispatch after the account changed', async () => {
		let current = true;
		const sendMessage = vi.fn();
		const { client } = createRefreshableClient({
			uploadContent: vi.fn(async () => {
				current = false;
				return { content_uri: 'mxc://server/file' };
			}),
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);
		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile(), {
				canSend: () => current
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('sends no message when the cancel comes after the upload finished', async () => {
		const abortController = new AbortController();
		const sendMessage = vi.fn();
		const { client } = createRefreshableClient({
			uploadContent: vi.fn(async () => {
				abortController.abort();
				return { content_uri: 'mxc://server/file' };
			}),
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile(), {
				abortController
			})
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('drops the failed local echo, so a retry does not show the file twice', async () => {
		const failedEcho = { getTxnId: () => '$txn' };
		const cancelPendingEvent = vi.fn();
		const { client } = createRefreshableClient({
			uploadContent: vi
				.fn()
				.mockResolvedValue({ content_uri: 'mxc://server/file' }),
			makeTxnId: () => '$txn',
			sendMessage: vi.fn().mockRejectedValue(
				Object.assign(new Error('gone'), {
					httpStatus: 503,
					event: failedEcho
				})
			),
			cancelPendingEvent
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile())
		).rejects.toMatchObject({ httpStatus: 503 });
		expect(cancelPendingEvent).toHaveBeenCalledWith(failedEcho);
	});

	it('retries the whole file send on the replacement client after an expired token', async () => {
		const expiredTokenError = {
			errcode: 'M_UNKNOWN_TOKEN',
			data: { errcode: 'M_UNKNOWN_TOKEN' }
		};
		const staleUpload = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/stale' });
		const staleSend = vi.fn().mockRejectedValue(expiredTokenError);
		const stale = createRefreshableClient({
			uploadContent: staleUpload,
			sendMessage: staleSend
		});
		const freshUpload = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/fresh' });
		const freshSend = vi.fn().mockResolvedValue({ event_id: '$fresh' });
		const fresh = createRefreshableClient({
			uploadContent: freshUpload,
			sendMessage: freshSend
		});
		const service = new MatrixClientService();
		setClient(service, stale.client);
		(
			service as unknown as { refreshMatrixToken: () => Promise<void> }
		).refreshMatrixToken = vi.fn(async () => {
			setClient(service, fresh.client);
		});

		await expect(
			service.sendFileMessage('!room:matrix.localhost', stubTextFile())
		).resolves.toEqual({ event_id: '$fresh' });

		expect(staleSend).toHaveBeenCalledOnce();
		expect(fresh.makeOutgoingRequest).toHaveBeenCalledOnce();
		expect(freshUpload).toHaveBeenCalledOnce();
		expect(freshSend).toHaveBeenCalledOnce();
	});

	it('runs one device-key refresh for concurrent sends to the same room', async () => {
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$event' });
		const { client, makeOutgoingRequest, queryKeysForUsers } =
			createRefreshableClient({ sendMessage });
		const service = new MatrixClientService();
		setClient(service, client);

		await Promise.all([
			service.sendMessage('!room:matrix.localhost', 'first'),
			service.sendMessage('!room:matrix.localhost', 'second')
		]);

		expect(queryKeysForUsers).toHaveBeenCalledOnce();
		expect(makeOutgoingRequest).toHaveBeenCalledOnce();
		expect(sendMessage).toHaveBeenCalledTimes(2);
	});

	it('removes the rejected Matrix local echo before the UI offers a fresh retry', async () => {
		const failedLocalEcho = {
			getTxnId: () => 'txn-failed-send'
		};
		const sendError = new Error('network unavailable');
		const sendMessage = vi.fn(() => Promise.reject(sendError));
		const cancelPendingEvent = vi.fn();
		const service = new MatrixClientService();
		setClient(service, {
			makeTxnId: () => 'txn-failed-send',
			sendMessage,
			cancelPendingEvent,
			getRoom: () => ({
				timeline: [failedLocalEcho]
			})
		});

		await expect(
			service.sendMessage('!room:example.org', 'Retry me once')
		).rejects.toBe(sendError);

		expect(sendMessage).toHaveBeenCalledWith(
			'!room:example.org',
			{ msgtype: 'm.text', body: 'Retry me once' },
			'txn-failed-send'
		);
		expect(cancelPendingEvent).toHaveBeenCalledOnce();
		expect(cancelPendingEvent).toHaveBeenCalledWith(failedLocalEcho);
	});

	it('sends answered passages as one event, uploading each clip encrypted first (ADR-022)', async () => {
		const uploadContent = vi
			.fn()
			.mockResolvedValue({ content_uri: 'mxc://server/clip' });
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$answer' });
		const { client } = createRefreshableClient({
			uploadContent,
			sendMessage,
			makeTxnId: () => 'txn-passages'
		});
		const service = new MatrixClientService();
		setClient(service, client);
		const clip = new File(['abc'], 'voice.webm', { type: 'audio/webm' });

		await service.sendPassageReplies(
			'!room:matrix.localhost',
			[
				{
					eventId: '$m1',
					author: 'Lena',
					excerpt: 'drei Mahnungen',
					text: 'Schauen wir an.'
				},
				{
					eventId: '$m1',
					author: 'Lena',
					excerpt: 'Amtsgericht',
					voice: { file: clip, durationMs: 4000 }
				}
			],
			'Bis morgen.',
			{ voice: (sec) => `[voice ${sec}]` }
		);

		expect(uploadContent).toHaveBeenCalledOnce();
		expect(uploadContent.mock.calls[0][0]).toBe('encrypted-blob');
		expect(sendMessage).toHaveBeenCalledOnce();
		const [roomId, content, txnId] = sendMessage.mock.calls[0];
		expect(roomId).toBe('!room:matrix.localhost');
		expect(txnId).toBe('txn-passages');
		expect(content['org.oriso.passage_replies']).toEqual([
			{
				event_id: '$m1',
				author: 'Lena',
				excerpt: 'drei Mahnungen',
				text: 'Schauen wir an.'
			},
			{
				event_id: '$m1',
				author: 'Lena',
				excerpt: 'Amtsgericht',
				audio: {
					file: {
						key: {},
						iv: 'iv',
						hashes: {},
						v: 'v2',
						url: 'mxc://server/clip'
					},
					mimetype: 'audio/webm',
					duration_ms: 4000,
					size: 3
				}
			}
		]);
		expect(content['org.oriso.passage_replies_text']).toBe('Bis morgen.');
	});

	it('sends answered passages into the open thread (m.thread)', async () => {
		const sendMessage = vi.fn().mockResolvedValue({ event_id: '$answer' });
		const { client } = createRefreshableClient({
			sendMessage,
			makeTxnId: () => 'txn-thread-passages'
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await service.sendPassageReplies(
			'!room:matrix.localhost',
			[{ eventId: '$t1', author: 'Lena', excerpt: 'im Thread' }],
			'',
			{ voice: (sec) => `[voice ${sec}]` },
			{ threadRootId: '$root' }
		);

		const [, content] = sendMessage.mock.calls[0];
		expect(content['m.relates_to']).toMatchObject({
			rel_type: 'm.thread',
			event_id: '$root'
		});
	});

	it('sends no passage answers when a clip upload fails', async () => {
		const sendMessage = vi.fn();
		const { client } = createRefreshableClient({
			uploadContent: vi.fn().mockRejectedValue(new Error('upload')),
			sendMessage
		});
		const service = new MatrixClientService();
		setClient(service, client);

		await expect(
			service.sendPassageReplies(
				'!room:matrix.localhost',
				[
					{
						eventId: '$m1',
						author: 'Lena',
						excerpt: 'x',
						voice: {
							file: new File(['a'], 'v.webm', {
								type: 'audio/webm'
							}),
							durationMs: 1000
						}
					}
				],
				'',
				{ voice: () => '' }
			)
		).rejects.toThrow('upload');
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('blurs a passage as an org.oriso.passage_blur event holding only the position (#2229)', async () => {
		const sendEvent = vi.fn().mockResolvedValue({ event_id: '$blur' });
		const client = { sendEvent };
		const service = new MatrixClientService();
		setClient(service, client);

		await service.sendPassageBlur('!room:matrix.localhost', '$msg', {
			start: 4,
			length: 12
		});

		expect(sendEvent).toHaveBeenCalledWith(
			'!room:matrix.localhost',
			'org.oriso.passage_blur',
			{
				'm.relates_to': {
					rel_type: 'org.oriso.passage_blur',
					event_id: '$msg'
				},
				'start': 4,
				'length': 12
			}
		);
	});

	it('edits a message via m.replace, targeting the original event', async () => {
		const sendMessage = vi.fn(() =>
			Promise.resolve({ event_id: '$edit:example.org' })
		);
		const service = new MatrixClientService();
		setClient(service, { sendMessage });

		await expect(
			service.editMessage(
				'!room:example.org',
				'$orig:example.org',
				'korrigiert'
			)
		).resolves.toEqual({ event_id: '$edit:example.org' });
		expect(sendMessage).toHaveBeenCalledWith('!room:example.org', {
			'msgtype': 'm.text',
			'body': '* korrigiert',
			'm.new_content': { msgtype: 'm.text', body: 'korrigiert' },
			'm.relates_to': {
				rel_type: 'm.replace',
				event_id: '$orig:example.org'
			}
		});
	});

	it('sends a reaction via m.annotation using sendEvent', async () => {
		const sendEvent = vi.fn(() =>
			Promise.resolve({ event_id: '$reaction:example.org' })
		);
		const service = new MatrixClientService();
		setClient(service, { sendEvent });

		await expect(
			service.sendReaction('!room:example.org', '$msg:example.org', '👍')
		).resolves.toEqual({ event_id: '$reaction:example.org' });
		expect(sendEvent).toHaveBeenCalledWith(
			'!room:example.org',
			'm.reaction',
			{
				'm.relates_to': {
					rel_type: 'm.annotation',
					event_id: '$msg:example.org',
					key: '👍'
				}
			}
		);
	});

	it('redacts an event (used to un-react)', async () => {
		const redactEvent = vi.fn(() =>
			Promise.resolve({ event_id: '$redaction:example.org' })
		);
		const service = new MatrixClientService();
		setClient(service, { redactEvent });

		await expect(
			service.redactEvent('!room:example.org', '$reaction:example.org')
		).resolves.toEqual({ event_id: '$redaction:example.org' });
		expect(redactEvent).toHaveBeenCalledWith(
			'!room:example.org',
			'$reaction:example.org'
		);
	});

	it('joins a newly accepted room that is not yet present in the running client', async () => {
		const callOrder: string[] = [];
		const joinRoom = vi.fn(async () => {
			callOrder.push('join');
			return { roomId: '!room:example.org' };
		});
		const sendMessage = vi.fn(async () => {
			callOrder.push('send');
			return { event_id: '$event' };
		});
		// Sync delivers the joined room only after the join (P0: sending
		// before that would leave the SDK unable to encrypt).
		let syncedRoom: { getMyMembership: () => string } | null = null;
		joinRoom.mockImplementation(async () => {
			callOrder.push('join');
			syncedRoom = { getMyMembership: () => 'join' };
			return { roomId: '!room:example.org' };
		});
		const service = new MatrixClientService();
		setClient(service, {
			getRoom: () => syncedRoom,
			joinRoom,
			sendMessage
		});

		await service.sendMessage('!room:example.org', 'Hello after accept');

		expect(joinRoom).toHaveBeenCalledWith('!room:example.org');
		expect(sendMessage).toHaveBeenCalled();
		expect(callOrder).toEqual(['join', 'send']);
	});

	it('refuses to send when the joined room never reaches the client store, so nothing leaves in plaintext (P0)', async () => {
		const sendMessage = vi.fn();
		const service = new MatrixClientService();
		(
			service as unknown as {
				sendRoomWaitOptions: { waitMs: number; pollIntervalMs: number };
			}
		).sendRoomWaitOptions = { waitMs: 30, pollIntervalMs: 10 };
		setClient(service, {
			getRoom: () => null,
			joinRoom: vi
				.fn()
				.mockResolvedValue({ roomId: '!room:example.org' }),
			sendMessage
		});

		await expect(
			service.sendMessage('!room:example.org', 'Hello after accept')
		).rejects.toMatchObject({ name: 'MatrixRoomNotSyncedError' });
		expect(sendMessage).not.toHaveBeenCalled();
	});

	// Same wait for attachments: until the room is synced the SDK cannot
	// encrypt the event, so nothing is uploaded or sent before that (FE#2572).
	it('does not upload or send a file before the joined room reaches the client store', async () => {
		const uploadContent = vi.fn();
		const sendMessage = vi.fn();
		const service = new MatrixClientService();
		(
			service as unknown as {
				sendRoomWaitOptions: { waitMs: number; pollIntervalMs: number };
			}
		).sendRoomWaitOptions = { waitMs: 30, pollIntervalMs: 10 };
		setClient(service, {
			getRoom: () => null,
			joinRoom: vi
				.fn()
				.mockResolvedValue({ roomId: '!room:example.org' }),
			uploadContent,
			sendMessage
		});

		await expect(
			service.sendFileMessage(
				'!room:example.org',
				new File(['note'], 'note.txt', { type: 'text/plain' })
			)
		).rejects.toMatchObject({ name: 'MatrixRoomNotSyncedError' });
		expect(uploadContent).not.toHaveBeenCalled();
		expect(sendMessage).not.toHaveBeenCalled();
	});

	it('refreshes an expired token during join and retries join before sending', async () => {
		const expiredError = {
			errcode: 'M_UNKNOWN',
			httpStatus: 401,
			message: 'Access token has expired'
		};
		const firstJoin = vi.fn(() => Promise.reject(expiredError));
		const service = new MatrixClientService();
		setClient(service, {
			getRoom: () => null,
			joinRoom: firstJoin,
			sendMessage: vi.fn(),
			stopClient: vi.fn(),
			removeAllListeners: vi.fn(),
			removeListener: vi.fn()
		});
		vi.mocked(getMatrixAccessToken).mockResolvedValueOnce({
			userId: '@alice:matrix.localhost',
			accessToken: 'replacement-token',
			deviceId: 'DEVICE_ONE',
			homeserverUrl: 'http://matrix.localhost:18008'
		});
		let refreshedClientRoom: { getMyMembership: () => string } | null =
			null;
		mockedMatrixClient.getRoom.mockImplementation(
			() => refreshedClientRoom
		);
		mockedMatrixClient.joinRoom.mockImplementation(async () => {
			refreshedClientRoom = { getMyMembership: () => 'join' };
			return { roomId: '!room:example.org' };
		});
		mockedMatrixClient.sendMessage.mockResolvedValue({
			event_id: '$event'
		});

		await expect(
			service.sendMessage('!room:example.org', 'Hello after refresh')
		).resolves.toEqual({ event_id: '$event' });

		expect(firstJoin).toHaveBeenCalledOnce();
		expect(getMatrixAccessToken).toHaveBeenCalledWith({
			forceRefresh: true
		});
		expect(mockedMatrixClient.joinRoom).toHaveBeenCalledWith(
			'!room:example.org'
		);
		expect(mockedMatrixClient.sendMessage).toHaveBeenCalledOnce();
	});

	it('sends typing state in migration rooms without native Matrix encryption state', async () => {
		const sendTyping = vi.fn(() => Promise.resolve());
		const service = new MatrixClientService();
		setClient(service, {
			sendTyping,
			isRoomEncrypted: () => false,
			getRoom: () => ({
				hasEncryptionStateEvent: () => false,
				currentState: {
					getStateEvents: () => null
				}
			})
		});

		await expect(
			service.sendTyping('!room:example.org', true)
		).resolves.toBeUndefined();
		expect(sendTyping).toHaveBeenCalledWith(
			'!room:example.org',
			true,
			6000
		);
	});
});

describe('MatrixClientService.forwardMessages', () => {
	const SOURCE = '!source:matrix.localhost';
	const TARGET = '!team:matrix.localhost';

	const fakeMessage = (state: { redacted: boolean }) => {
		const content = { msgtype: 'm.text', body: 'Hallo Team' };
		return {
			getId: () => '$1',
			getType: () => 'm.room.message',
			getSender: () => '@marge:matrix.localhost',
			getTs: () => 1765400000000,
			isRedacted: () => state.redacted,
			isDecryptionFailure: () => false,
			getClearContent: () => content,
			getContent: () => content,
			getWireContent: () => content
		};
	};

	/** A client holding the joined source room and, if given, the target. */
	const forwardClient = (
		{
			targetJoined = true,
			targetEncrypted = true,
			state = { redacted: false }
		}: {
			targetJoined?: boolean;
			targetEncrypted?: boolean;
			state?: { redacted: boolean };
		},
		overrides: Record<string, unknown> = {}
	) => {
		const message = fakeMessage(state);
		const makeOutgoingRequest = vi.fn().mockResolvedValue(undefined);
		const sourceRoom = {
			getMyMembership: () => 'join',
			hasEncryptionStateEvent: () => true,
			findEventById: (id: string) => (id === '$1' ? message : undefined),
			getMember: () => ({ name: 'Marge Simpson' }),
			getLiveTimeline: () => ({ getEvents: () => [message] }),
			getEncryptionTargetMembers: vi.fn().mockResolvedValue([])
		};
		const targetRoom = {
			getMyMembership: () => (targetJoined ? 'join' : 'invite'),
			hasEncryptionStateEvent: () => targetEncrypted,
			getEncryptionTargetMembers: vi
				.fn()
				.mockResolvedValue([{ userId: '@apu:matrix.localhost' }])
		};
		const rooms: Record<string, unknown> = {
			[SOURCE]: sourceRoom,
			[TARGET]: targetRoom
		};
		const trackedUser = {
			toString: () => '@apu:matrix.localhost',
			clone: vi.fn(() => ({ id: '@apu:matrix.localhost' }))
		};
		const client = {
			getUserId: () => '@marge:matrix.localhost',
			getRoom: vi.fn((roomId: string) => rooms[roomId] ?? null),
			getCrypto: () => ({
				olmMachine: {
					trackedUsers: vi
						.fn()
						.mockResolvedValue(new Set([trackedUser])),
					queryKeysForUsers: vi.fn(() => ({ type: 'keys-query' }))
				},
				outgoingRequestProcessor: { makeOutgoingRequest }
			}),
			joinRoom: vi.fn().mockResolvedValue(undefined),
			sendMessage: vi.fn().mockResolvedValue({ event_id: '$copy' }),
			...overrides
		};
		return { client, makeOutgoingRequest };
	};

	const serviceWith = (client: Record<string, unknown>) => {
		const service = new MatrixClientService();
		setClient(service, client);
		// Keep the wait for an unsynced room short in tests.
		Object.assign(
			(service as unknown as { sendRoomWaitOptions: object })
				.sendRoomWaitOptions,
			{ waitMs: 20, pollIntervalMs: 5 }
		);
		return service;
	};

	it('sends the copy into a joined, encrypted target room', async () => {
		const { client } = forwardClient({});
		const service = serviceWith(client);

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(result.failedRoomIds).toEqual([]);
		expect(client.sendMessage).toHaveBeenCalledOnce();
		expect(client.sendMessage.mock.calls[0][0]).toBe(TARGET);
	});

	it('never joins a target it is not a member of, and sends nothing there', async () => {
		const { client } = forwardClient({ targetJoined: false });
		const service = serviceWith(client);

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(result.failedRoomIds).toEqual([TARGET]);
		expect(client.joinRoom).not.toHaveBeenCalled();
		expect(client.sendMessage).not.toHaveBeenCalled();
	});

	it('sends nothing into a target room without encryption', async () => {
		const { client } = forwardClient({ targetEncrypted: false });
		const service = serviceWith(client);

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(result.failedRoomIds).toEqual([TARGET]);
		expect(client.sendMessage).not.toHaveBeenCalled();
	});

	it('builds the copy after the device refresh, so a deletion meanwhile counts', async () => {
		const state = { redacted: false };
		const { client, makeOutgoingRequest } = forwardClient({ state });
		makeOutgoingRequest.mockImplementation(async () => {
			state.redacted = true;
		});
		const service = serviceWith(client);

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(makeOutgoingRequest).toHaveBeenCalledOnce();
		expect(client.sendMessage).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('retries once on the replacement client after an expired token', async () => {
		const stale = forwardClient(
			{},
			{
				sendMessage: vi.fn().mockRejectedValue({
					errcode: 'M_UNKNOWN_TOKEN',
					data: { errcode: 'M_UNKNOWN_TOKEN' }
				})
			}
		);
		const fresh = forwardClient({});
		const service = serviceWith(stale.client);
		const refreshMatrixToken = vi.fn(async () => {
			setClient(service, fresh.client);
		});
		(
			service as unknown as { refreshMatrixToken: () => Promise<void> }
		).refreshMatrixToken = refreshMatrixToken;

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(refreshMatrixToken).toHaveBeenCalledOnce();
		expect(stale.client.sendMessage).toHaveBeenCalledOnce();
		expect(fresh.client.sendMessage).toHaveBeenCalledOnce();
		expect(result.failedRoomIds).toEqual([]);
	});

	it('drops the failed local echo when a send fails', async () => {
		const failedEcho = { getTxnId: () => '$txn' };
		const cancelPendingEvent = vi.fn();
		const { client } = forwardClient(
			{},
			{
				makeTxnId: () => '$txn',
				sendMessage: vi.fn().mockRejectedValue(
					Object.assign(new Error('gone'), {
						httpStatus: 503,
						event: failedEcho
					})
				),
				cancelPendingEvent
			}
		);
		const service = serviceWith(client);

		const result = await service.forwardMessages(SOURCE, ['$1'], [TARGET]);

		expect(result.failedRoomIds).toEqual([TARGET]);
		expect(cancelPendingEvent).toHaveBeenCalledWith(failedEcho);
	});
});

describe('isMatrixExpiredTokenError', () => {
	it('recognizes a Synapse M_UNKNOWN_TOKEN error (invalidated access token)', () => {
		expect(
			isMatrixExpiredTokenError({
				errcode: 'M_UNKNOWN_TOKEN',
				data: {
					errcode: 'M_UNKNOWN_TOKEN',
					error: 'Invalid access token passed.'
				},
				httpStatus: 401,
				message: 'MatrixError: [401] Invalid access token passed.'
			})
		).toBe(true);
	});

	it('recognizes M_UNKNOWN_TOKEN inside the sync state ERROR wrapper', () => {
		expect(
			isMatrixExpiredTokenError({
				error: {
					errcode: 'M_UNKNOWN_TOKEN',
					data: {
						errcode: 'M_UNKNOWN_TOKEN',
						error: 'Invalid access token passed.'
					},
					httpStatus: 401,
					message: 'MatrixError: [401] Invalid access token passed.'
				}
			})
		).toBe(true);
	});

	it('does not treat a 403 M_FORBIDDEN as an expired token', () => {
		expect(
			isMatrixExpiredTokenError({
				errcode: 'M_FORBIDDEN',
				httpStatus: 403,
				message: 'MatrixError: [403] You are not invited to this room.'
			})
		).toBe(false);
	});
});
