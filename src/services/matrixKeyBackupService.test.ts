import { describe, expect, it, vi, beforeEach } from 'vite-plus/test';
import {
	CrossSigningKey,
	encodeRecoveryKey
} from 'matrix-js-sdk/lib/crypto-api';
import { KEY_BACKUP_ACTIVATION_TIMEOUT_MS } from './matrixKeyBackupActivation';
import {
	bindDraftCryptographyClient,
	DRAFT_KEY_SECRET,
	getDraftCryptography,
	unbindDraftCryptographyClient
} from './draftCryptography';
import {
	getEncryptionStatus,
	setUpRecovery,
	recoverWithKey,
	resetCryptoIdentity,
	secretStorageKeyCallback,
	clearSecretStorageKeys,
	InvalidRecoveryKeyError,
	CryptoUnavailableError,
	RecoverySetupPhaseError
} from './matrixKeyBackupService';
import {
	registerDeviceSigningAuth,
	registerDeviceSigningPassword
} from './matrixInteractiveAuth';

const CROSS_SIGNING_NAME: Record<CrossSigningKey, string> = {
	[CrossSigningKey.Master]: 'master',
	[CrossSigningKey.SelfSigning]: 'self_signing',
	[CrossSigningKey.UserSigning]: 'user_signing'
};

const releaseToggles: Record<string, boolean> = {};
vi.mock('../utils/appConfig', () => ({
	get appConfig() {
		return { releaseToggles };
	}
}));

vi.mock('./draftAuthSession', () => ({
	getDraftAuthSessionIdentity: () => 'synthetic-authenticated-session'
}));

vi.mock('./matrixRecoveryAccountData', async (original) => ({
	...(await original<any>()),
	serverBackedSecretStorage: (client: any) => client.secretStorage
}));
/**
 * #437 Key backup + recovery UX — service layer over matrix-js-sdk's CryptoApi
 * (Apache-2.0: SDK used directly; only the element-web UX pattern is
 * reimplemented). All SDK calls are mocked; these tests pin the flows'
 * call order, the one-time key cache, and error mapping.
 */

const VALID_KEY_BYTES = new Uint8Array(32).fill(7);
const VALID_ENCODED_KEY = encodeRecoveryKey(VALID_KEY_BYTES) as string;

const generatedKey = {
	encodedPrivateKey: VALID_ENCODED_KEY,
	privateKey: VALID_KEY_BYTES,
	keyInfo: {}
};

const buildCrypto = (overrides: Record<string, unknown> = {}) => ({
	isSecretStorageReady: vi.fn().mockResolvedValue(true),
	isCrossSigningReady: vi.fn().mockResolvedValue(true),
	getActiveSessionBackupVersion: vi.fn().mockResolvedValue('3'),
	getKeyBackupInfo: vi.fn().mockResolvedValue({ version: '3' }),
	getSessionBackupPrivateKey: vi
		.fn()
		.mockResolvedValue(new Uint8Array(32).fill(1)),
	createRecoveryKeyFromPassphrase: vi.fn().mockResolvedValue(generatedKey),
	bootstrapCrossSigning: vi.fn().mockResolvedValue(undefined),
	importSecretsBundle: vi.fn().mockResolvedValue(undefined),
	userHasCrossSigningKeys: vi.fn().mockResolvedValue(true),
	getCrossSigningStatus: vi.fn().mockResolvedValue({
		privateKeysCachedLocally: {
			masterKey: true,
			selfSigningKey: true,
			userSigningKey: true
		}
	}),
	crossSignDevice: vi.fn().mockResolvedValue(undefined),
	// The SDK's CrossSigningKey values changed in 45 ("master" -> "master_key");
	// map by enum so the ids match the published keys below either way.
	getCrossSigningKeyId: vi.fn(
		async (type: CrossSigningKey) => `public-${CROSS_SIGNING_NAME[type]}`
	),
	bootstrapSecretStorage: vi.fn().mockResolvedValue(undefined),
	resetKeyBackup: vi.fn().mockResolvedValue(undefined),
	checkKeyBackupAndEnable: vi.fn().mockResolvedValue({ backupInfo: {} }),
	loadSessionBackupPrivateKeyFromSecretStorage: vi
		.fn()
		.mockResolvedValue(undefined),
	restoreKeyBackup: vi.fn().mockResolvedValue({ imported: 12, total: 12 }),
	resetEncryption: vi.fn().mockResolvedValue(undefined),
	...overrides
});

const buildClient = (crypto: unknown) => {
	const client = {
		clientRunning: true,
		getCrypto: () => crypto,
		getUserId: () => '@synthetic:test',
		getDeviceId: () => 'synthetic-device',
		downloadKeysForUsers: async () =>
			Object.fromEntries(
				['master', 'self_signing', 'user_signing'].map((type) => [
					`${type}_keys`,
					{
						'@synthetic:test': {
							keys: {
								[`ed25519:public-${type}`]: `public-${type}`
							}
						}
					}
				])
			),
		http: {
			authedRequest: async (_method: string, path: string) =>
				path === '/keys/query'
					? Object.fromEntries(
							['master', 'self_signing', 'user_signing'].map(
								(type) => [
									`${type}_keys`,
									{
										'@synthetic:test': {
											keys: {
												[`ed25519:public-${type}`]: `public-${type}`
											}
										}
									}
								]
							)
						)
					: path.endsWith('m.secret_storage.default_key')
						? { key: 'key-id-1' }
						: {
								algorithm: 'm.secret_storage.v1.aes-hmac-sha2',
								mac: 'test-mac'
							}
		},
		secretStorage: {
			get: vi.fn(async () => 'synthetic-cross-signing-seed'),
			getKey: vi.fn(async () => [
				'key-id-1',
				{
					mac: 'test-mac',
					algorithm: 'm.secret_storage.v1.aes-hmac-sha2'
				}
			]),
			checkKey: vi.fn(async () => true)
		}
	} as any;
	registerDeviceSigningAuth(client, vi.fn());
	return client;
};

describe('matrixKeyBackupService (#437)', () => {
	beforeEach(() => clearSecretStorageKeys());

	describe('draft key integration', () => {
		it('creates the draft key during setup, then restores it on a fresh device', async () => {
			const firstSession = {};
			const nextSession = {};
			const first = buildClient(buildCrypto());
			const next = buildClient(buildCrypto());
			let stored: string | undefined;
			const storage = {
				get: vi.fn(async (name: string) =>
					name === DRAFT_KEY_SECRET
						? stored
						: 'synthetic-cross-signing-seed'
				),
				store: vi.fn(async (_name: string, value: string) => {
					stored = value;
				})
			};
			Object.assign(first.secretStorage, storage);
			Object.assign(next.secretStorage, storage);

			try {
				bindDraftCryptographyClient(
					firstSession,
					first,
					first.getUserId()
				);
				await expect(setUpRecovery(first)).resolves.toBe(
					VALID_ENCODED_KEY
				);
				const initial = getDraftCryptography()!;
				const scope = await initial.opaqueScope('scope:example');
				const sealed = await initial.seal(scope, 'stored draft');
				unbindDraftCryptographyClient(firstSession);

				bindDraftCryptographyClient(
					nextSession,
					next,
					next.getUserId()
				);
				await expect(
					recoverWithKey(next, VALID_ENCODED_KEY)
				).resolves.toEqual({
					imported: 12,
					total: 12
				});
				await expect(
					getDraftCryptography()!.open(scope, sealed)
				).resolves.toBe('stored draft');
				expect(storage.store).toHaveBeenCalledTimes(1);
			} finally {
				unbindDraftCryptographyClient(firstSession);
				unbindDraftCryptographyClient(nextSession);
			}
		});

		it('keeps chat recovery available when the draft secret cannot be read', async () => {
			const session = {};
			const client = buildClient(buildCrypto());
			client.secretStorage.get.mockImplementation(
				async (name: string) => {
					if (name === DRAFT_KEY_SECRET)
						throw new Error('Draft key unavailable');
					return 'synthetic-cross-signing-seed';
				}
			);
			try {
				bindDraftCryptographyClient(
					session,
					client,
					client.getUserId()
				);
				await expect(
					recoverWithKey(client, VALID_ENCODED_KEY)
				).resolves.toEqual({
					imported: 12,
					total: 12
				});
				expect(getDraftCryptography()).toBeNull();
			} finally {
				unbindDraftCryptographyClient(session);
			}
		});
	});

	describe('getEncryptionStatus', () => {
		it('maps the CryptoApi state into a status object', async () => {
			const crypto = buildCrypto();
			const status = await getEncryptionStatus(buildClient(crypto));

			expect(status).toEqual({
				secretStorageReady: true,
				crossSigningReady: true,
				activeBackupVersion: '3',
				serverBackupExists: true,
				keyStorageOutOfSync: false
			});
		});

		it('flags out-of-sync when a server backup exists but this device holds no backup key', async () => {
			const crypto = buildCrypto({
				getSessionBackupPrivateKey: vi.fn().mockResolvedValue(null),
				getActiveSessionBackupVersion: vi.fn().mockResolvedValue(null),
				isSecretStorageReady: vi.fn().mockResolvedValue(false),
				isCrossSigningReady: vi.fn().mockResolvedValue(false)
			});
			const status = await getEncryptionStatus(buildClient(crypto));

			expect(status.serverBackupExists).toBe(true);
			expect(status.keyStorageOutOfSync).toBe(true);
		});

		it('throws CryptoUnavailableError when the client has no crypto', async () => {
			await expect(
				getEncryptionStatus(buildClient(null))
			).rejects.toBeInstanceOf(CryptoUnavailableError);
		});
	});

	describe('setUpRecovery', () => {
		it('creates key backup inside secret-storage bootstrap and verifies the durable state before displaying the key', async () => {
			const crypto = buildCrypto();
			const client = buildClient(crypto);
			const authenticate = vi.fn();
			registerDeviceSigningAuth(client, authenticate);
			const encoded = await setUpRecovery(client);

			expect(encoded).toBe(VALID_ENCODED_KEY);
			expect(crypto.bootstrapCrossSigning).toHaveBeenCalledWith({
				authUploadDeviceSigningKeys: authenticate
			});
			expect(crypto.bootstrapSecretStorage).toHaveBeenCalledWith(
				expect.objectContaining({ setupNewKeyBackup: true })
			);
			expect(crypto.resetKeyBackup).not.toHaveBeenCalled();
			expect(crypto.checkKeyBackupAndEnable).toHaveBeenCalled();
			expect(
				crypto.bootstrapSecretStorage.mock.invocationCallOrder[0]
			).toBeLessThan(
				crypto.checkKeyBackupAndEnable.mock.invocationCallOrder[0]
			);
			expect(crypto.isSecretStorageReady).toHaveBeenCalled();

			// createSecretStorageKey hands the SDK the same generated key.
			const opts = crypto.bootstrapSecretStorage.mock.calls[0][0];
			await expect(opts.createSecretStorageKey()).resolves.toBe(
				generatedKey
			);
		});

		it('serves the generated key through the secret-storage callback during the flow, then clears it', async () => {
			let keyDuringFlow: [string, Uint8Array] | null = null;
			let client: any;
			const crypto = buildCrypto({
				bootstrapSecretStorage: vi.fn(async () => {
					keyDuringFlow = await secretStorageKeyCallback(
						client,
						{
							keys: {
								'key-id-1': {
									mac: 'test-mac',
									algorithm:
										'm.secret_storage.v1.aes-hmac-sha2'
								}
							}
						} as any,
						'm.cross_signing.master'
					);
				})
			});

			client = buildClient(crypto);
			await setUpRecovery(client);

			expect(keyDuringFlow).toEqual(['key-id-1', VALID_KEY_BYTES]);
			// After the flow the cache is drained — callback yields null.
			await expect(
				secretStorageKeyCallback(
					client,
					{
						keys: {
							'key-id-1': {
								mac: 'test-mac',
								algorithm: 'm.secret_storage.v1.aes-hmac-sha2'
							}
						}
					} as any,
					'm.cross_signing.master'
				)
			).resolves.toBeNull();
		});

		it('parks the first dehydrated device inside the setup scope on a first login (FE#2637)', async () => {
			releaseToggles.enableDeviceDehydration = true;
			let client: any;
			const startDehydration = vi.fn(async () => {
				const key = await secretStorageKeyCallback(
					client,
					{
						keys: {
							'key-id-1': {
								mac: 'test-mac',
								algorithm: 'm.secret_storage.v1.aes-hmac-sha2'
							}
						}
					} as any,
					'org.matrix.msc3814'
				);
				if (!key) throw new Error('dehydration key unavailable');
			});
			const crypto = buildCrypto({
				isDehydrationSupported: vi.fn().mockResolvedValue(true),
				startDehydration
			});
			client = buildClient(crypto);

			await setUpRecovery(client);

			expect(startDehydration).toHaveBeenCalledWith({ rehydrate: true });
			await expect(startDehydration.mock.results[0].value).resolves.toBe(
				undefined
			);
			expect(
				crypto.checkKeyBackupAndEnable.mock.invocationCallOrder[0]
			).toBeLessThan(startDehydration.mock.invocationCallOrder[0]);
			delete releaseToggles.enableDeviceDehydration;
		});

		it('classifies the failing phase without exposing SDK details and clears the cached key', async () => {
			const crypto = buildCrypto({
				bootstrapSecretStorage: vi
					.fn()
					.mockRejectedValue(new Error('sensitive sdk payload'))
			});

			const client = buildClient(crypto);
			const failure = await setUpRecovery(client).catch((error) => error);
			expect(failure).toBeInstanceOf(RecoverySetupPhaseError);
			expect(failure.phase).toBe('secret-storage');
			expect(failure.message).not.toContain('sensitive sdk payload');
			await expect(
				secretStorageKeyCallback(
					client,
					{
						keys: {
							'key-id-1': {
								mac: 'test-mac',
								algorithm: 'm.secret_storage.v1.aes-hmac-sha2'
							}
						}
					} as any,
					'm.cross_signing.master'
				)
			).resolves.toBeNull();
		});

		it('does not expose a recovery key when the new backup is not durably stored in secret storage', async () => {
			const crypto = buildCrypto({
				isSecretStorageReady: vi.fn().mockResolvedValue(false)
			});

			const client = buildClient(crypto);
			const failure = await setUpRecovery(client).catch((error) => error);
			expect(failure).toBeInstanceOf(RecoverySetupPhaseError);
			expect(failure.phase).toBe('key-backup');
		});
	});

	describe('recoverWithKey', () => {
		it('rejects a malformed recovery key without touching the SDK', async () => {
			const crypto = buildCrypto();

			await expect(
				recoverWithKey(buildClient(crypto), 'not a real key')
			).rejects.toBeInstanceOf(InvalidRecoveryKeyError);
			expect(
				crypto.loadSessionBackupPrivateKeyFromSecretStorage
			).not.toHaveBeenCalled();
		});

		it('restores secrets and the key backup with a valid key', async () => {
			const crypto = buildCrypto();

			const result = await recoverWithKey(
				buildClient(crypto),
				`  ${VALID_ENCODED_KEY}  `
			);

			expect(result).toEqual({ imported: 12, total: 12 });
			expect(
				crypto.loadSessionBackupPrivateKeyFromSecretStorage
			).toHaveBeenCalled();
			expect(crypto.restoreKeyBackup).toHaveBeenCalled();
			expect(crypto.bootstrapCrossSigning).not.toHaveBeenCalled();
			expect(crypto.importSecretsBundle).toHaveBeenCalled();
			expect(crypto.crossSignDevice).toHaveBeenCalled();
		});

		/* #2710 gap 4: without an active backup the SDK neither backs up the
		   keys this new device receives nor fetches a missing key from the
		   backup on demand, until the next reload. */
		it('restores the backup even when the activation check never settles (#2710)', async () => {
			vi.useFakeTimers();
			try {
				const crypto = buildCrypto({
					getKeyBackupInfo: vi.fn(
						() => new Promise<never>(() => undefined)
					)
				});

				const recovery = recoverWithKey(
					buildClient(crypto),
					VALID_ENCODED_KEY
				);
				await vi.advanceTimersByTimeAsync(
					KEY_BACKUP_ACTIVATION_TIMEOUT_MS
				);
				await recovery;

				expect(crypto.restoreKeyBackup).toHaveBeenCalled();
			} finally {
				vi.useRealTimers();
			}
		});

		it('activates the key backup on this device right after loading its key (#2710)', async () => {
			let active: string | null = null;
			const crypto = buildCrypto({
				getActiveSessionBackupVersion: vi.fn(async () => active),
				checkKeyBackupAndEnable: vi.fn(async () => {
					active = '3';
					return null;
				})
			});

			await recoverWithKey(buildClient(crypto), VALID_ENCODED_KEY);

			expect(crypto.checkKeyBackupAndEnable).toHaveBeenCalled();
			expect(
				crypto.loadSessionBackupPrivateKeyFromSecretStorage.mock
					.invocationCallOrder[0]
			).toBeLessThan(
				crypto.checkKeyBackupAndEnable.mock.invocationCallOrder[0]
			);
		});

		/* FE#2637 (B3): keys sent while a counsellor had no running device
		   reach only the parked (dehydrated) device. A fresh login can read
		   them only if it rehydrates while the secret-storage key is still in
		   the recovery scope; outside it the callback answers null. */
		const dehydrationKeyProbe = (getClient: () => any) =>
			vi.fn(async () => {
				const key = await secretStorageKeyCallback(
					getClient(),
					{
						keys: {
							'key-id-1': {
								mac: 'test-mac',
								algorithm: 'm.secret_storage.v1.aes-hmac-sha2'
							}
						}
					} as any,
					'org.matrix.msc3814'
				);
				if (!key) throw new Error('dehydration key unavailable');
			});

		it('rehydrates the parked device while the recovered key is still in scope (FE#2637)', async () => {
			releaseToggles.enableDeviceDehydration = true;
			let client: any;
			const startDehydration = dehydrationKeyProbe(() => client);
			const crypto = buildCrypto({
				isDehydrationSupported: vi.fn().mockResolvedValue(true),
				startDehydration
			});
			client = buildClient(crypto);

			await recoverWithKey(client, VALID_ENCODED_KEY);

			expect(startDehydration).toHaveBeenCalledWith({ rehydrate: true });
			await expect(startDehydration.mock.results[0].value).resolves.toBe(
				undefined
			);
			// Rehydrate only once this device carries the recovered identity.
			expect(
				crypto.crossSignDevice.mock.invocationCallOrder[0]
			).toBeLessThan(startDehydration.mock.invocationCallOrder[0]);
			delete releaseToggles.enableDeviceDehydration;
		});

		it('keeps recovery successful when dehydration fails (FE#2637)', async () => {
			releaseToggles.enableDeviceDehydration = true;
			const crypto = buildCrypto({
				isDehydrationSupported: vi.fn().mockResolvedValue(true),
				startDehydration: vi.fn().mockRejectedValue(new Error('boom'))
			});

			await expect(
				recoverWithKey(buildClient(crypto), VALID_ENCODED_KEY)
			).resolves.toEqual({ imported: 12, total: 12 });
			delete releaseToggles.enableDeviceDehydration;
		});

		it('does not dehydrate when the release toggle is off (FE#2637)', async () => {
			const startDehydration = vi.fn();
			const crypto = buildCrypto({
				isDehydrationSupported: vi.fn().mockResolvedValue(true),
				startDehydration
			});

			await recoverWithKey(buildClient(crypto), VALID_ENCODED_KEY);

			expect(startDehydration).not.toHaveBeenCalled();
		});

		it('clears the cached key after recovery, success or failure', async () => {
			const crypto = buildCrypto({
				restoreKeyBackup: vi.fn().mockRejectedValue(new Error('nope'))
			});

			const client = buildClient(crypto);
			await expect(
				recoverWithKey(client, VALID_ENCODED_KEY)
			).rejects.toThrow('nope');
			await expect(
				secretStorageKeyCallback(
					client,
					{ keys: { k: {} } } as any,
					'm.megolm_backup.v1'
				)
			).resolves.toBeNull();
		});
	});

	describe('resetCryptoIdentity', () => {
		it('delegates to resetEncryption', async () => {
			const crypto = buildCrypto();
			await resetCryptoIdentity(buildClient(crypto));
			expect(crypto.resetEncryption).toHaveBeenCalled();
		});

		/**
		 * resetEncryption deletes the key backup and secret storage BEFORE it
		 * needs the password. A stale password therefore left the account
		 * half-reset on dev (21.09.): backup gone, no new identity.
		 */
		it('leaves the account untouched when no current password can be had', async () => {
			const crypto = buildCrypto();
			const client = buildClient(crypto);
			registerDeviceSigningPassword(client, '@synthetic:test', () =>
				Promise.reject(new Error('token endpoint down'))
			);

			await expect(resetCryptoIdentity(client)).rejects.toThrow();

			expect(crypto.resetEncryption).not.toHaveBeenCalled();
		});

		/**
		 * A same-tab token refresh can stop this client while the password is
		 * being settled. The reset must not start its destructive steps on the
		 * detached client (#1504 review).
		 */
		it('does not start on a client that was replaced while the password was settled', async () => {
			const crypto = buildCrypto();
			const client = buildClient(crypto);
			client.clientRunning = true;
			registerDeviceSigningPassword(
				client,
				'@synthetic:test',
				async () => {
					client.clientRunning = false;
					return 'current';
				}
			);

			await expect(resetCryptoIdentity(client)).rejects.toThrow();

			expect(crypto.resetEncryption).not.toHaveBeenCalled();
		});

		it('signs the new identity with the password current at the start of the reset', async () => {
			const makeRequest = vi
				.fn()
				.mockRejectedValueOnce({ data: { session: 'uia' } })
				.mockResolvedValueOnce(undefined);
			const crypto = buildCrypto({
				resetEncryption: vi.fn(async (auth: any) => auth(makeRequest))
			});
			const client = buildClient(crypto);
			client.clientRunning = true;
			const currentPassword = vi
				.fn()
				.mockResolvedValueOnce('current')
				.mockResolvedValue('rotated-again');
			registerDeviceSigningPassword(
				client,
				'@synthetic:test',
				currentPassword
			);

			await resetCryptoIdentity(client);

			expect(currentPassword).toHaveBeenCalledOnce();
			expect(makeRequest).toHaveBeenLastCalledWith(
				expect.objectContaining({ password: 'current' })
			);
		});
	});
});
