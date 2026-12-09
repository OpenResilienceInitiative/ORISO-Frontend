// @vitest-environment node
import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	ServerSideSecretStorageImpl,
	SECRET_STORAGE_ALGORITHM_V1_AES
} from 'matrix-js-sdk/lib/secret-storage';
import { RustCrypto } from 'matrix-js-sdk/lib/rust-crypto/rust-crypto';
import { ClientEvent } from 'matrix-js-sdk';
import {
	CrossSigningKey,
	encodeRecoveryKey
} from 'matrix-js-sdk/lib/crypto-api';
import {
	enrollPasswordRecovery,
	enrollPasswordRecoveryAfterKeyRecovery,
	hasCompleteKeyRecovery,
	hasPasswordRecoveryEvidence,
	PasswordRecoveryPasswordRejectedError,
	PasswordRecoveryRepairBlockedError,
	PasswordRecoveryRepairRequiredError,
	PasswordRecoveryWorkLimitError,
	recoverWithLoginPassword,
	changePasswordWithRecovery,
	resealWithPreviousPassword,
	PASSWORD_RECOVERY_SECRET,
	PASSWORD_RECOVERY_METADATA,
	PASSWORD_RECOVERY_CANDIDATE_PREFIX
} from './matrixPasswordRecoveryService';
import {
	recoverWithKey,
	InvalidRecoveryKeyError,
	clearSecretStorageKeys,
	secretStorageKeyCallback,
	withSecretStorageKeys
} from './matrixKeyBackupService';
import { registerDeviceSigningAuth } from './matrixInteractiveAuth';

class Server extends EventEmitter {
	data = new Map<string, any>();
	async getAccountDataFromServer(name: string) {
		return structuredClone(this.data.get(name) ?? null);
	}
	async setAccountData(name: string, content: unknown) {
		this.data.set(name, structuredClone(content));
		this.emit(ClientEvent.AccountData, {
			getType: () => name,
			getContent: () => structuredClone(content)
		});
		return {};
	}
}
const CROSS_SIGNING_NAME: Record<CrossSigningKey, string> = {
	[CrossSigningKey.Master]: 'master',
	[CrossSigningKey.SelfSigning]: 'self_signing',
	[CrossSigningKey.UserSigning]: 'user_signing'
};
const rootBytes = new Uint8Array(32).fill(17);
const rootCode = encodeRecoveryKey(rootBytes);
const generate = (password?: string) =>
	RustCrypto.prototype.createRecoveryKeyFromPassphrase.call(
		{ RECOVERY_KEY_DERIVATION_ITERATIONS: 500000 },
		password
	);
const publicKeys = (id: string) =>
	Object.fromEntries(
		['master', 'self_signing', 'user_signing'].map((type) => [
			`${type}_keys`,
			{ [id]: { keys: { [`ed25519:public-${type}`]: `public-${type}` } } }
		])
	);
function device(server: Server, userId = '@synthetic:test') {
	const crypto = {
		createRecoveryKeyFromPassphrase: vi.fn(generate),
		getKeyBackupInfo: vi.fn(async () => ({
			version: 'stable-backup',
			auth_data: { public_key: 'stable-public-key' }
		})),
		loadSessionBackupPrivateKeyFromSecretStorage: vi.fn(async () => {
			expect(await client.secretStorage.get('m.megolm_backup.v1')).toBe(
				'synthetic-backup-secret'
			);
		}),
		restoreKeyBackup: vi.fn(async () => ({ imported: 2, total: 2 })),
		bootstrapCrossSigning: vi.fn(async () => undefined),
		importSecretsBundle: vi.fn(async () => undefined),
		userHasCrossSigningKeys: vi.fn(async () => true),
		getCrossSigningStatus: vi.fn(async () => ({
			privateKeysCachedLocally: {
				masterKey: true,
				selfSigningKey: true,
				userSigningKey: true
			}
		})),
		crossSignDevice: vi.fn(async () => undefined),
		// CrossSigningKey values changed in matrix-js-sdk 45 ("master" ->
		// "master_key"); map by enum so the ids match publicKeys() either way.
		getCrossSigningKeyId: vi.fn(
			async (type: CrossSigningKey) =>
				`public-${CROSS_SIGNING_NAME[type]}`
		),
		resetEncryption: vi.fn()
	};
	const client: any = {
		getUserId: () => userId,
		getDeviceId: () => 'synthetic-device',
		downloadKeysForUsers: async () => publicKeys(userId),
		store: { accountData: new Map() },
		http: {
			authedRequest: async (_method: string, path: string) =>
				path === '/keys/query'
					? publicKeys(userId)
					: path === '/sync'
						? {
								next_batch: 'unused',
								account_data: {
									events: [...server.data].map(
										([type, content]) => ({ type, content })
									)
								}
							}
						: server.getAccountDataFromServer(
								decodeURIComponent(path.split('/').pop()!)
							)
		},
		getCrypto: () => crypto,
		getAccountDataFromServer: server.getAccountDataFromServer.bind(server),
		setAccountData: server.setAccountData.bind(server)
	};
	client.secretStorage = new ServerSideSecretStorageImpl(server as any, {
		getSecretStorageKey: (keys, name) =>
			secretStorageKeyCallback(client, keys, name)
	});
	registerDeviceSigningAuth(client, vi.fn());
	return client;
}
let server: Server;
let first: any;
beforeEach(async () => {
	server = new Server();
	first = device(server);
	const { keyId } = await first.secretStorage.addKey(
		SECRET_STORAGE_ALGORITHM_V1_AES,
		{ key: rootBytes }
	);
	await first.secretStorage.setDefaultKeyId(keyId);
	await withSecretStorageKeys(first, new Map([[keyId, rootBytes]]), () =>
		first.secretStorage.store(
			'm.megolm_backup.v1',
			'synthetic-backup-secret',
			[keyId]
		)
	);
	await withSecretStorageKeys(
		first,
		new Map([[keyId, rootBytes]]),
		async () => {
			for (const name of [
				'm.cross_signing.master',
				'm.cross_signing.self_signing',
				'm.cross_signing.user_signing'
			])
				await first.secretStorage.store(
					name,
					'synthetic-cross-signing-seed',
					[keyId]
				);
		}
	);
});

const candidateEvents = () =>
	[...server.data].filter(
		([type, content]) =>
			type.startsWith(PASSWORD_RECOVERY_CANDIDATE_PREFIX) &&
			content.encrypted
	);

describe('native SDK envelope around the unchanged root (transport and backup API fixtures)', () => {
	it.each([
		'root',
		'backup',
		'enrollment',
		'metadata',
		'envelope',
		'empty-envelope'
	])(
		'requires repair for missing %s before changing credentials',
		async (missing) => {
			if (missing !== 'enrollment')
				await enrollPasswordRecovery(first, 'correct', rootCode, 2);
			if (missing === 'root')
				server.data.delete('m.secret_storage.default_key');
			if (missing === 'backup')
				first.getCrypto().getKeyBackupInfo.mockResolvedValue(null);
			if (missing === 'metadata')
				server.data.delete(PASSWORD_RECOVERY_METADATA);
			if (missing === 'envelope')
				server.data.delete(PASSWORD_RECOVERY_SECRET);
			if (missing === 'empty-envelope')
				server.data.set(PASSWORD_RECOVERY_SECRET, { encrypted: {} });
			first.getCrypto().createRecoveryKeyFromPassphrase.mockClear();
			const update = vi.fn();
			await expect(
				changePasswordWithRecovery(first, 'old', 'new', update)
			).rejects.toBeInstanceOf(PasswordRecoveryRepairRequiredError);
			expect(update).not.toHaveBeenCalled();
			expect(
				first.getCrypto().createRecoveryKeyFromPassphrase
			).not.toHaveBeenCalled();
		}
	);
	/**
	 * The SDK caches "no backup" from its first check after start. A backup
	 * set up later in another tab or on another device leaves that cache
	 * stale, and the password change then claimed the recovery needed repair
	 * although it was complete (OBP 2.1, #69).
	 */
	it('re-checks the server backup when the SDK cache still says there is none', async () => {
		await enrollPasswordRecovery(first, 'correct', rootCode, 2);
		const crypto = first.getCrypto();
		const backup = await crypto.getKeyBackupInfo();
		crypto.getKeyBackupInfo.mockResolvedValue(null);
		crypto.checkKeyBackupAndEnable = vi.fn(async () => {
			crypto.getKeyBackupInfo.mockResolvedValue(backup);
			return { backupInfo: backup, trustInfo: {} };
		});
		const update = vi.fn(async () => undefined);

		await changePasswordWithRecovery(first, 'correct', 'new', update);

		expect(crypto.checkKeyBackupAndEnable).toHaveBeenCalled();
		expect(update).toHaveBeenCalledOnce();
	});
	it('distinguishes wrong old password from missing recovery material', async () => {
		await enrollPasswordRecovery(first, 'correct', rootCode, 2);
		const update = vi.fn();
		await expect(
			changePasswordWithRecovery(first, 'wrong', 'new', update)
		).rejects.not.toBeInstanceOf(PasswordRecoveryRepairRequiredError);
		expect(update).not.toHaveBeenCalled();
	});
	it.each(['legacy', 'candidate'])(
		'rejects excessive %s derivation cost before calling the SDK',
		async (kind) => {
			await enrollPasswordRecovery(first, 'correct', rootCode, 2);
			const id = server.data.get(
				PASSWORD_RECOVERY_METADATA
			).passwordKeyId;
			server.data.get(
				`m.secret_storage.key.${id}`
			).passphrase.iterations = 1000001;
			if (kind === 'candidate')
				server.data.set(`${PASSWORD_RECOVERY_CANDIDATE_PREFIX}${id}`, {
					encrypted: { [id]: {} }
				});
			const derive = vi.spyOn(globalThis.crypto.subtle, 'deriveBits');
			try {
				expect(
					await recoverWithLoginPassword(device(server), 'correct')
				).toEqual({ kind: 'retryable-failure' });
				expect(derive).not.toHaveBeenCalled();
			} finally {
				derive.mockRestore();
			}
		}
	);
	it.each(['login', 'change'])(
		'bounds total candidate derivations for %s',
		async (operation) => {
			for (let n = 0; n < 12; n++) {
				const id = `untrusted-${n}`;
				server.data.set(`${PASSWORD_RECOVERY_CANDIDATE_PREFIX}${id}`, {
					encrypted: { [id]: {} }
				});
				server.data.set(`m.secret_storage.key.${id}`, {
					algorithm: SECRET_STORAGE_ALGORITHM_V1_AES,
					passphrase: {
						algorithm: 'm.pbkdf2',
						salt: 'synthetic',
						iterations: 500000,
						bits: 256
					}
				});
			}
			const derive = vi
				.spyOn(globalThis.crypto.subtle, 'deriveBits')
				.mockResolvedValue(new Uint8Array(32).buffer);
			vi.spyOn(first.secretStorage, 'checkKey').mockResolvedValue(false);
			const update = vi.fn();
			try {
				if (operation === 'login')
					expect(
						await recoverWithLoginPassword(first, 'wrong')
					).toEqual({ kind: 'retryable-failure' });
				else
					await expect(
						changePasswordWithRecovery(
							first,
							'wrong',
							'new',
							update
						)
					).rejects.toBeInstanceOf(PasswordRecoveryWorkLimitError);
				expect(
					derive.mock.calls.filter(
						([algorithm]) =>
							typeof algorithm !== 'string' &&
							algorithm.name === 'PBKDF2'
					)
				).toHaveLength(8);
				expect(update).not.toHaveBeenCalled();
				expect(
					first.getCrypto().createRecoveryKeyFromPassphrase
				).not.toHaveBeenCalled();
			} finally {
				derive.mockRestore();
			}
		}
	);
	it('shares the repair budget across all authenticated predecessor candidates', async () => {
		const generated = await generate('correct');
		const client = first;
		for (let n = 0; n < 9; n++) {
			const { keyId } = await client.secretStorage.addKey(
				SECRET_STORAGE_ALGORITHM_V1_AES,
				{ ...generated.keyInfo, key: generated.privateKey }
			);
			await withSecretStorageKeys(
				client,
				new Map([[keyId, generated.privateKey]]),
				() =>
					client.secretStorage.store(
						`${PASSWORD_RECOVERY_CANDIDATE_PREFIX}${keyId}`,
						JSON.stringify({
							schemaVersion: 1,
							matrixUserId: client.getUserId(),
							recoveryKey: rootCode,
							predecessorKeyIds: [],
							replacesLegacyEnvelope: false,
							policyRevision: 2
						}),
						[keyId]
					)
			);
		}
		const before = structuredClone([...server.data]);
		const derive = vi.spyOn(globalThis.crypto.subtle, 'deriveBits');
		try {
			await expect(
				enrollPasswordRecoveryAfterKeyRecovery(
					first,
					'correct',
					rootCode,
					2
				)
			).rejects.toBeInstanceOf(PasswordRecoveryWorkLimitError);
			expect(
				derive.mock.calls.filter(
					([algorithm]) =>
						typeof algorithm !== 'string' &&
						algorithm.name === 'PBKDF2'
				)
			).toHaveLength(8);
			expect([...server.data]).toEqual(before);
			expect(
				first.getCrypto().createRecoveryKeyFromPassphrase
			).not.toHaveBeenCalled();
		} finally {
			derive.mockRestore();
		}
	});
	it.each([6, 7, 8])(
		'shares candidate and legacy work with generation and verification (%i candidates)',
		async (count) => {
			await enrollPasswordRecovery(first, 'correct', rootCode, 2);
			first.getCrypto().createRecoveryKeyFromPassphrase.mockClear();
			for (let n = 0; n < count; n++) {
				const id = `untrusted-${n}`;
				server.data.set(`${PASSWORD_RECOVERY_CANDIDATE_PREFIX}${id}`, {
					encrypted: { [id]: {} }
				});
				server.data.set(`m.secret_storage.key.${id}`, {
					algorithm: SECRET_STORAGE_ALGORITHM_V1_AES,
					passphrase: {
						algorithm: 'm.pbkdf2',
						salt: 'synthetic',
						iterations: 500000,
						bits: 256
					}
				});
			}
			const originalCheck = first.secretStorage.checkKey.bind(
				first.secretStorage
			);
			vi.spyOn(first.secretStorage, 'checkKey').mockImplementation(
				(key, info: any) =>
					info.passphrase?.salt === 'synthetic'
						? Promise.resolve(false)
						: originalCheck(key, info)
			);
			const derive = vi.spyOn(globalThis.crypto.subtle, 'deriveBits');
			const update = vi.fn();
			try {
				await expect(
					changePasswordWithRecovery(first, 'correct', 'new', update)
				).rejects.toBeInstanceOf(PasswordRecoveryWorkLimitError);
				expect(
					derive.mock.calls.filter(
						([algorithm]) =>
							typeof algorithm !== 'string' &&
							algorithm.name === 'PBKDF2'
					)
				).toHaveLength(8);
				expect(
					first.getCrypto().createRecoveryKeyFromPassphrase
				).toHaveBeenCalledTimes(count === 6 ? 1 : 0);
				expect(update).not.toHaveBeenCalled();
			} finally {
				derive.mockRestore();
			}
		}
	);
	it('restores through an independent SDK instance and preserves the saved recovery key', async () => {
		const root = await first.secretStorage.getDefaultKeyId();
		const backup = structuredClone(server.data.get('m.megolm_backup.v1'));
		await enrollPasswordRecovery(first, 'synthetic-password', rootCode, 2);
		expect(await first.secretStorage.getDefaultKeyId()).toBe(root);
		expect(server.data.get('m.megolm_backup.v1')).toEqual(backup);
		expect(
			await recoverWithLoginPassword(device(server), 'synthetic-password')
		).toEqual({ kind: 'ready' });
		await expect(recoverWithKey(device(server), rootCode)).resolves.toEqual(
			{ imported: 2, total: 2 }
		);
		expect(JSON.stringify([...server.data])).not.toContain(rootCode);
		expect(JSON.stringify([...server.data])).not.toContain(
			'synthetic-password'
		);
	});
	it('rejects incorrect passwords and identity substitution without reset', async () => {
		await enrollPasswordRecovery(first, 'synthetic-password', rootCode, 2);
		const fresh = device(server);
		expect(await recoverWithLoginPassword(fresh, 'wrong')).toEqual({
			kind: 'needs-recovery-key'
		});
		expect(
			await recoverWithLoginPassword(
				device(server, '@other:test'),
				'synthetic-password'
			)
		).toEqual({ kind: 'needs-recovery-key' });
		expect(fresh.getCrypto().resetEncryption).not.toHaveBeenCalled();
	});
	it('reports unknown/missing metadata and network failures without treating the account as fresh', async () => {
		expect(
			await recoverWithLoginPassword(first, 'synthetic-password')
		).toEqual({ kind: 'not-enrolled' });
		await enrollPasswordRecovery(first, 'synthetic-password', rootCode, 2);
		server.data.delete(PASSWORD_RECOVERY_METADATA);
		expect(
			await recoverWithLoginPassword(first, 'synthetic-password')
		).toEqual({ kind: 'retryable-failure' });
		server.data.set(PASSWORD_RECOVERY_METADATA, { schemaVersion: 42 });
		expect(
			await recoverWithLoginPassword(first, 'synthetic-password')
		).toEqual({ kind: 'retryable-failure' });
		first.http.authedRequest = vi
			.fn()
			.mockRejectedValue(new Error('network'));
		expect(
			await recoverWithLoginPassword(first, 'synthetic-password')
		).toEqual({ kind: 'retryable-failure' });
	});

	it('stages a separately addressed candidate before updating credentials and retires the original wrapping', async () => {
		await enrollPasswordRecovery(first, 'old-synthetic', rootCode, 2);
		await changePasswordWithRecovery(
			first,
			'old-synthetic',
			'new-synthetic',
			async () => {
				expect(candidateEvents()).toHaveLength(1);
				expect(
					server.data.get(PASSWORD_RECOVERY_SECRET).encrypted
				).toBeTruthy();
			}
		);
		expect(server.data.get(PASSWORD_RECOVERY_SECRET)).toEqual({});
		expect(
			await recoverWithLoginPassword(device(server), 'new-synthetic')
		).toEqual({ kind: 'ready' });
		expect(
			await recoverWithLoginPassword(device(server), 'old-synthetic')
		).toEqual({ kind: 'needs-recovery-key' });
		await expect(recoverWithKey(device(server), rootCode)).resolves.toEqual(
			{ imported: 2, total: 2 }
		);
	});
	it('preserves the candidate on uncertain credential update and discovers it without active metadata or cached data', async () => {
		await enrollPasswordRecovery(first, 'old-synthetic', rootCode, 2);
		await expect(
			changePasswordWithRecovery(
				first,
				'old-synthetic',
				'new-synthetic',
				async () => {
					throw new Error('connection lost');
				}
			)
		).rejects.toThrow();
		expect(candidateEvents()).toHaveLength(1);
		server.data.delete(PASSWORD_RECOVERY_METADATA);
		const fresh = device(server);
		fresh.getAccountDataFromServer = vi.fn(async () => null);
		expect(fresh.store.accountData.size).toBe(0);
		expect(await recoverWithLoginPassword(fresh, 'new-synthetic')).toEqual({
			kind: 'ready'
		});
	});
	it('definite rejection deletes only its own candidate and leaves original recovery intact', async () => {
		await enrollPasswordRecovery(first, 'old-synthetic', rootCode, 2);
		await expect(
			changePasswordWithRecovery(
				first,
				'old-synthetic',
				'new-synthetic',
				async () => {
					throw new Error('BAD_REQUEST');
				},
				() => true
			)
		).rejects.toThrow();
		expect(candidateEvents()).toHaveLength(0);
		expect(
			await recoverWithLoginPassword(device(server), 'old-synthetic')
		).toEqual({ kind: 'ready' });
	});
	it('deletes its own candidate when staging verification fails before the password update', async () => {
		await enrollPasswordRecovery(first, 'old-synthetic', rootCode, 2);
		const stableBackup = await first.getCrypto().getKeyBackupInfo();
		const setAccountData = server.setAccountData.bind(server);
		vi.spyOn(server, 'setAccountData').mockImplementation(
			async (name, content) => {
				const result = await setAccountData(name, content);
				if (
					name.startsWith(PASSWORD_RECOVERY_CANDIDATE_PREFIX) &&
					(content as { encrypted?: unknown }).encrypted
				)
					first.getCrypto().getKeyBackupInfo.mockResolvedValue({
						...stableBackup,
						version: 'changed-during-staging'
					});
				return result;
			}
		);
		const update = vi.fn();

		await expect(
			changePasswordWithRecovery(
				first,
				'old-synthetic',
				'new-synthetic',
				update
			)
		).rejects.toThrow();

		expect(update).not.toHaveBeenCalled();
		expect(candidateEvents()).toHaveLength(0);
	});
	it('A-success/B-rejection interleaving cannot remove accepted A password recovery', async () => {
		await enrollPasswordRecovery(first, 'original-synthetic', rootCode, 2);
		let releaseA!: () => void;
		let reachedA!: () => void;
		const atA = new Promise<void>((resolve) => {
			reachedA = resolve;
		});
		const delayedA = new Promise<void>((resolve) => {
			releaseA = resolve;
		});
		const a = changePasswordWithRecovery(
			first,
			'original-synthetic',
			'password-a',
			async () => {
				reachedA();
				await delayedA;
			}
		);
		await atA;
		await expect(
			changePasswordWithRecovery(
				device(server),
				'original-synthetic',
				'password-b',
				async () => {
					throw new Error('BAD_REQUEST');
				},
				() => true
			)
		).rejects.toThrow();
		releaseA();
		await a;
		server.data.delete(PASSWORD_RECOVERY_METADATA);
		expect(candidateEvents()).toHaveLength(1);
		expect(
			await recoverWithLoginPassword(device(server), 'password-a')
		).toEqual({ kind: 'ready' });
	});
	it('delayed A success cannot recreate old wrapping after A-to-B change committed', async () => {
		await enrollPasswordRecovery(first, 'original-synthetic', rootCode, 2);
		let releaseA!: () => void;
		let reachedA!: () => void;
		const atA = new Promise<void>((resolve) => {
			reachedA = resolve;
		});
		const delayedA = new Promise<void>((resolve) => {
			releaseA = resolve;
		});
		const a = changePasswordWithRecovery(
			first,
			'original-synthetic',
			'password-a',
			async () => {
				reachedA();
				await delayedA;
			}
		);
		await atA;
		await changePasswordWithRecovery(
			device(server),
			'password-a',
			'password-b',
			async () => undefined
		);
		releaseA();
		await a;
		expect(candidateEvents()).toHaveLength(1);
		expect(server.data.get(PASSWORD_RECOVERY_SECRET)).toEqual({});
		expect(
			await recoverWithLoginPassword(device(server), 'password-b')
		).toEqual({ kind: 'ready' });
		expect(
			await recoverWithLoginPassword(device(server), 'password-a')
		).toEqual({ kind: 'needs-recovery-key' });
	});
	it('never bootstraps or replaces cross-signing when a stored private secret is missing', async () => {
		server.data.delete('m.cross_signing.self_signing');
		await expect(recoverWithKey(first, rootCode)).rejects.toThrow(
			'Existing cross-signing identity unavailable'
		);
		expect(first.getCrypto().bootstrapCrossSigning).not.toHaveBeenCalled();
		expect(first.getCrypto().resetEncryption).not.toHaveBeenCalled();
		expect(first.getCrypto().importSecretsBundle).not.toHaveBeenCalled();
	});

	it('lets a proven recovery key replace password candidates sealed under a password that was reset elsewhere', async () => {
		await enrollPasswordRecovery(first, 'original-synthetic', rootCode, 2);
		await changePasswordWithRecovery(
			first,
			'original-synthetic',
			'old-current',
			async () => undefined
		);
		// Forgot-password: the identity is updated, the candidate is not.
		expect(
			await recoverWithLoginPassword(
				device(server),
				'forgotten-reset-new'
			)
		).toEqual({ kind: 'needs-recovery-key' });

		await enrollPasswordRecoveryAfterKeyRecovery(
			device(server),
			'forgotten-reset-new',
			rootCode,
			2
		);

		expect(candidateEvents()).toHaveLength(1);
		expect(server.data.get(PASSWORD_RECOVERY_SECRET)).toEqual({});
		expect(
			await recoverWithLoginPassword(
				device(server),
				'forgotten-reset-new'
			)
		).toEqual({ kind: 'ready' });
		expect(
			await recoverWithLoginPassword(device(server), 'old-current')
		).toEqual({ kind: 'needs-recovery-key' });
		await expect(recoverWithKey(device(server), rootCode)).resolves.toEqual(
			{ imported: 2, total: 2 }
		);
	});
	it('rejects mismatching imported cross-signing public keys before signing the device', async () => {
		first
			.getCrypto()
			.getCrossSigningKeyId.mockResolvedValue('different-public-key');
		await expect(recoverWithKey(first, rootCode)).rejects.toThrow(
			'does not match'
		);
		expect(first.getCrypto().crossSignDevice).not.toHaveBeenCalled();
		expect(first.getCrypto().bootstrapCrossSigning).not.toHaveBeenCalled();
	});

	it('does not offer a temporary wrapping key to another client or the root ID', async () => {
		const root = await first.secretStorage.getKey();
		const other = device(server);
		await withSecretStorageKeys(
			first,
			new Map([['wrapper', new Uint8Array(32).fill(9)]]),
			async () => {
				expect(
					await secretStorageKeyCallback(
						first,
						{ keys: { [root[0]]: root[1] } },
						'm.megolm_backup.v1'
					)
				).toBeNull();
				expect(
					await secretStorageKeyCallback(
						other,
						{ keys: { [root[0]]: root[1] } },
						'm.megolm_backup.v1'
					)
				).toBeNull();
			}
		);
	});
	it('retains encrypted evidence after interrupted enrollment metadata write', async () => {
		first.setAccountData = vi.fn().mockRejectedValue(new Error('offline'));
		await expect(
			enrollPasswordRecovery(first, 'synthetic-password', rootCode, 2)
		).rejects.toThrow();
		expect(server.data.get(PASSWORD_RECOVERY_SECRET)).toBeTruthy();
		expect(
			await recoverWithLoginPassword(device(server), 'synthetic-password')
		).toEqual({ kind: 'retryable-failure' });
		expect(first.getCrypto().resetEncryption).not.toHaveBeenCalled();
	});
});

it('reads a legacy wrapper descriptor from the server even if primary SDK key cache is stale', async () => {
	await enrollPasswordRecovery(first, 'synthetic-password', rootCode, 2);
	const fresh = device(server);
	const original = fresh.secretStorage.getKey.bind(fresh.secretStorage);
	fresh.secretStorage.getKey = vi.fn((id?: string) =>
		id ? Promise.resolve(null) : original()
	);
	expect(await recoverWithLoginPassword(fresh, 'synthetic-password')).toEqual(
		{ kind: 'ready' }
	);
});
it('rejects overlapping scopes and cannot restore a finished scope', async () => {
	const root = await first.secretStorage.getKey();
	let finish: () => void;
	const pending = withSecretStorageKeys(
		first,
		new Map([[root[0], rootBytes]]),
		() =>
			new Promise<void>((resolve) => {
				finish = resolve;
			})
	);
	const run = vi.fn(async () => undefined);
	await expect(
		withSecretStorageKeys(first, new Map(), run)
	).rejects.toThrow();
	expect(run).not.toHaveBeenCalled();
	expect(
		await secretStorageKeyCallback(
			first,
			{ keys: { [root[0]]: root[1] } },
			'root'
		)
	).not.toBeNull();
	finish!();
	await pending;
	expect(
		await secretStorageKeyCallback(
			first,
			{ keys: { [root[0]]: root[1] } },
			'root'
		)
	).toBeNull();
	await expect(
		withSecretStorageKeys(first, new Map(), run)
	).resolves.toBeUndefined();
});

it('does not return a key when teardown occurs during asynchronous key validation', async () => {
	const root = await first.secretStorage.getKey();
	let checked: (valid: boolean) => void;
	first.secretStorage.checkKey = vi.fn(
		() =>
			new Promise<boolean>((resolve) => {
				checked = resolve;
			})
	);
	await withSecretStorageKeys(
		first,
		new Map([[root[0], rootBytes]]),
		async () => {
			const callback = secretStorageKeyCallback(
				first,
				{ keys: { [root[0]]: root[1] } },
				'root'
			);
			clearSecretStorageKeys(first);
			checked!(true);
			expect(await callback).toBeNull();
		}
	);
});

/**
 * #1917: recovery set up with the recovery key only — no password envelope.
 * The password change goes through unrotated; the follow-up step must then
 * leave the NEW password, and only it, able to unlock the history.
 */
describe('sealing an existing recovery key after a change without envelope', () => {
	it('lets only the new password unlock the history once the key is sealed', async () => {
		await expect(
			changePasswordWithRecovery(first, 'old', 'new', vi.fn())
		).rejects.toBeInstanceOf(PasswordRecoveryRepairRequiredError);
		expect(await hasPasswordRecoveryEvidence(first)).toBe(false);
		expect(await hasCompleteKeyRecovery(first)).toBe(true);

		await enrollPasswordRecoveryAfterKeyRecovery(first, 'new', rootCode, 2);

		expect(await hasPasswordRecoveryEvidence(first)).toBe(true);
		expect(
			(await recoverWithLoginPassword(device(server), 'new')).kind
		).toBe('ready');
		expect(
			(await recoverWithLoginPassword(device(server), 'old')).kind
		).not.toBe('ready');
	});

	it.each(['root', 'backup'])(
		'reports no complete key recovery without a %s',
		async (missing) => {
			if (missing === 'root')
				server.data.delete('m.secret_storage.default_key');
			else {
				first.getCrypto().getKeyBackupInfo.mockResolvedValue(null);
				first.getCrypto().checkKeyBackupAndEnable = vi.fn(
					async () => null
				);
			}
			expect(await hasCompleteKeyRecovery(first)).toBe(false);
		}
	);
});

/**
 * #1931: the password was changed outside the Frontend (Admin "Mein Konto",
 * forgot-password, setup link). The identity is updated, the envelope is not:
 * it stays sealed under the previous password, so a new device asks for the
 * recovery key. Two ways back, both ending sealed under the CURRENT password.
 */
describe('an envelope left sealed under the previous password', () => {
	const changeInAdmin = async (setUp: 'legacy' | 'candidate') => {
		await enrollPasswordRecovery(first, 'previous-synthetic', rootCode, 2);
		if (setUp === 'candidate') {
			await changePasswordWithRecovery(
				first,
				'previous-synthetic',
				'frontend-synthetic',
				async () => undefined
			);
			return 'frontend-synthetic';
		}
		return 'previous-synthetic';
	};

	it.each(['legacy', 'candidate'] as const)(
		're-wraps a %s envelope from the previous password to the current one',
		async (setUp) => {
			const previous = await changeInAdmin(setUp);
			const fresh = device(server);
			expect(await recoverWithLoginPassword(fresh, 'admin-new')).toEqual({
				kind: 'needs-recovery-key'
			});

			await resealWithPreviousPassword(fresh, previous, 'admin-new');

			expect(
				await recoverWithLoginPassword(device(server), 'admin-new')
			).toEqual({ kind: 'ready' });
			expect(
				await recoverWithLoginPassword(device(server), previous)
			).toEqual({ kind: 'needs-recovery-key' });
			expect(candidateEvents()).toHaveLength(1);
			expect(server.data.get(PASSWORD_RECOVERY_SECRET)).toEqual({});
			// The re-sealed device itself holds the history now.
			expect(fresh.getCrypto().restoreKeyBackup).toHaveBeenCalled();
		}
	);

	it('lets a later in-app password change rotate the re-sealed envelope again', async () => {
		await changeInAdmin('legacy');
		await resealWithPreviousPassword(
			device(server),
			'previous-synthetic',
			'admin-new'
		);
		const update = vi.fn(async () => undefined);

		await changePasswordWithRecovery(
			device(server),
			'admin-new',
			'frontend-newer',
			update
		);

		expect(update).toHaveBeenCalledOnce();
		expect(
			await recoverWithLoginPassword(device(server), 'frontend-newer')
		).toEqual({ kind: 'ready' });
	});

	it('keeps the previous-password copies when this device cannot restore the history', async () => {
		await changeInAdmin('legacy');
		const before = structuredClone([...server.data]);
		const fresh = device(server);
		vi.mocked(fresh.getCrypto().restoreKeyBackup).mockRejectedValueOnce(
			new Error('backup restore failed')
		);

		await expect(
			resealWithPreviousPassword(fresh, 'previous-synthetic', 'admin-new')
		).rejects.toThrow('backup restore failed');

		// Nothing retired (the staged copy is only emptied), so a retry works.
		for (const [type, content] of before)
			expect(server.data.get(type)).toEqual(content);
		expect(candidateEvents()).toHaveLength(0);
		await resealWithPreviousPassword(
			device(server),
			'previous-synthetic',
			'admin-new'
		);
		expect(
			await recoverWithLoginPassword(device(server), 'admin-new')
		).toEqual({ kind: 'ready' });
	});

	it('changes nothing when the previous password is wrong as well', async () => {
		await changeInAdmin('candidate');
		const before = structuredClone([...server.data]);

		await expect(
			resealWithPreviousPassword(
				device(server),
				'not-the-previous',
				'admin-new'
			)
		).rejects.toBeInstanceOf(PasswordRecoveryPasswordRejectedError);

		expect([...server.data]).toEqual(before);
		expect(
			await recoverWithLoginPassword(device(server), 'frontend-synthetic')
		).toEqual({ kind: 'ready' });
	});

	it('asks for the recovery key when a candidate-only envelope no longer opens', async () => {
		// Sealed with the recovery key only (#1917): candidates, no metadata.
		await enrollPasswordRecoveryAfterKeyRecovery(
			first,
			'previous-synthetic',
			rootCode,
			2
		);
		expect(server.data.get(PASSWORD_RECOVERY_METADATA)).toBeUndefined();

		expect(
			await recoverWithLoginPassword(device(server), 'admin-new')
		).toEqual({ kind: 'needs-recovery-key' });
	});

	it('replaces a stale legacy envelope once the recovery key is proven', async () => {
		await changeInAdmin('legacy');

		await enrollPasswordRecoveryAfterKeyRecovery(
			device(server),
			'admin-new',
			rootCode,
			2
		);

		expect(
			await recoverWithLoginPassword(device(server), 'admin-new')
		).toEqual({ kind: 'ready' });
		expect(
			await recoverWithLoginPassword(device(server), 'previous-synthetic')
		).toEqual({ kind: 'needs-recovery-key' });
	});

	it('keeps the stale copies when the recovery key is not proven', async () => {
		await changeInAdmin('candidate');
		const before = structuredClone([...server.data]);

		await expect(
			enrollPasswordRecoveryAfterKeyRecovery(
				device(server),
				'admin-new',
				encodeRecoveryKey(new Uint8Array(32).fill(3)),
				2
			)
		).rejects.toBeInstanceOf(InvalidRecoveryKeyError);

		expect([...server.data]).toEqual(before);
	});

	it('still blocks on a candidate that is not sealed under its own key', async () => {
		await changeInAdmin('candidate');
		const [[type, content]] = candidateEvents();
		// A partial or foreign write: the payload names a different key.
		server.data.set(type, {
			encrypted: { 'some-other-key': Object.values(content.encrypted)[0] }
		});
		server.data.set(`${PASSWORD_RECOVERY_CANDIDATE_PREFIX}foreign`, {
			encrypted: { 'some-other-key': {} }
		});
		const before = structuredClone([...server.data]);

		await expect(
			enrollPasswordRecoveryAfterKeyRecovery(
				device(server),
				'admin-new',
				rootCode,
				2
			)
		).rejects.toBeInstanceOf(PasswordRecoveryRepairBlockedError);

		expect([...server.data]).toEqual(before);
	});
});
