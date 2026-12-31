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
	beginRecoverySetup,
	clearDeletedAccountRecoveryKey,
	clearPendingRecoveryKey,
	endRecoverySetup,
	getPendingRecoveryKey,
	loadOnlyCopyRecoveryKey,
	loadPendingRecoveryKey,
	markPendingRecoveryKeyPasswordProtected,
	PASSWORD_PROTECTED_KEY_TTL_MS,
	pendingRecoveryKeyPersisted,
	purgeParkedRecoveryKeys,
	RecoverySetupBusyError,
	refreshRecoverySetup,
	resetPendingRecoveryKeyCacheForTests,
	savePendingRecoveryKey,
	sealLegacyParkedRecoveryKeys,
	withRecoverySetupLock
} from './pendingRecoveryKeyStore';

// vi.mock is hoisted above the imports.
// Stands in for IndexedDB, which jsdom lacks; outlives a simulated reload.
const { sealKeys, beforeDelete, beforeRead, beforeAdd, afterAdd } = vi.hoisted(
	() => ({
		sealKeys: new Map<
			string,
			{ key: CryptoKey; expiresAt: number; owner?: string }
		>(),
		beforeAdd: vi.fn<() => Promise<void>>(),
		afterAdd: vi.fn<() => Promise<void>>(),
		beforeDelete: vi.fn<() => Promise<void>>(),
		beforeRead: vi.fn<() => Promise<void>>()
	})
);
vi.mock('./loginHandoffKeyStore', () => ({
	putHandoffKey: async (id: string, key: CryptoKey, expiresAt: number) =>
		void sealKeys.set(id, { key, expiresAt }),
	addHandoffKey: async (
		id: string,
		key: CryptoKey,
		expiresAt: number,
		owner?: string
	) => {
		await beforeAdd();
		const current = sealKeys.get(id);
		if (current && current.expiresAt > Date.now()) return false;
		sealKeys.set(id, { key, expiresAt, owner });
		await afterAdd();
		return true;
	},
	readHandoffKey: async (id: string) => {
		await beforeRead();
		const entry = sealKeys.get(id);
		return entry && entry.expiresAt > Date.now() ? entry.key : null;
	},
	dropHandoffKey: (id: string) => void sealKeys.delete(id),
	deleteHandoffKey: async (id: string, owner?: string) => {
		await beforeDelete();
		if (owner !== undefined && owner !== sealKeys.get(id)?.owner) return;
		sealKeys.delete(id);
	}
}));

const USER = '@abe.simpson:example.org';
const OTHER_USER = '@lisa.simpson:example.org';
const KEY = 'EsTc 1234 5678 90ab cdef';

describe('pendingRecoveryKeyStore (silent key-backup setup)', () => {
	beforeEach(() => {
		localStorage.clear();
		resetPendingRecoveryKeyCacheForTests();
		sealKeys.clear();
		beforeAdd.mockReset();
		afterAdd.mockReset();
		beforeDelete.mockReset();
		beforeDelete.mockResolvedValue(undefined);
		beforeRead.mockReset();
		beforeRead.mockResolvedValue(undefined);
		vi.useRealTimers();
		vi.stubGlobal('indexedDB', {});
	});
	afterEach(() => vi.unstubAllGlobals());

	it('waits for removal of the deleted account seal and preserves another account', async () => {
		savePendingRecoveryKey(USER, KEY);
		savePendingRecoveryKey(OTHER_USER, 'synthetic second key');
		await pendingRecoveryKeyPersisted();

		let finishDelete!: () => void;
		beforeDelete.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finishDelete = resolve;
			})
		);
		const finished = vi.fn();
		const deleting = clearDeletedAccountRecoveryKey(USER).then(finished);
		await Promise.resolve();

		expect(getPendingRecoveryKey(USER)).toBeNull();
		expect(
			localStorage.getItem(`oriso.pendingRecoveryKey.${USER}`)
		).toBeNull();
		expect(finished).not.toHaveBeenCalled();
		expect(sealKeys.has(`pendingRecoveryKey:${USER}`)).toBe(true);
		expect(
			localStorage.getItem(`oriso.pendingRecoveryKey.${OTHER_USER}`)
		).not.toBeNull();
		expect(sealKeys.has(`pendingRecoveryKey:${OTHER_USER}`)).toBe(true);
		finishDelete();
		await deleting;
		expect(finished).toHaveBeenCalledWith(true);
		expect(sealKeys.has(`pendingRecoveryKey:${USER}`)).toBe(false);
	});

	/** Module memory is gone after a document load; storage and IndexedDB are not. */
	const reload = () => resetPendingRecoveryKeyCacheForTests();
	const stored = () =>
		Object.entries(localStorage)
			.filter(([name]) => name.startsWith('oriso.pendingRecoveryKey.'))
			.map(([, value]) => String(value));

	it('hands the parked key back for the user it was stored for', () => {
		savePendingRecoveryKey(USER, KEY);

		expect(getPendingRecoveryKey(USER)).toBe(KEY);
		expect(getPendingRecoveryKey(OTHER_USER)).toBeNull();
	});

	it('drops the key once the user confirmed they stored it', () => {
		savePendingRecoveryKey(USER, KEY);

		clearPendingRecoveryKey(USER);

		expect(getPendingRecoveryKey(USER)).toBeNull();
	});

	it('never writes the key to Web Storage in plain text', async () => {
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();

		expect(stored()).toHaveLength(1);
		expect(stored()[0]).not.toContain(KEY);
		expect(stored()[0]).not.toContain('EsTc');
	});

	it('survives a reload — decrypted with the sealed key from IndexedDB', async () => {
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();
		reload();

		expect(getPendingRecoveryKey(USER)).toBeNull();
		expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		expect(getPendingRecoveryKey(USER)).toBe(KEY);
	});

	describe('publishing a replacement', () => {
		const storageKey = `oriso.pendingRecoveryKey.${USER}`;
		const slot = `pendingRecoveryKey:${USER}`;
		const failNextWrite = () =>
			vi
				.spyOn(Storage.prototype, 'setItem')
				.mockImplementationOnce(() => {
					throw new DOMException(
						'Storage full',
						'QuotaExceededError'
					);
				});

		afterEach(() => vi.restoreAllMocks());

		it('keeps the existing only copy readable if the same key cannot be re-saved', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			const original = stored();
			const seal = sealKeys.get(slot);

			failNextWrite();
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();

			expect(stored()).toEqual(original);
			expect(sealKeys.size).toBe(1);
			expect(sealKeys.get(slot)).toBe(seal);
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		});

		it('keeps a named seal on a failed rewrite after a reload', async () => {
			savePendingRecoveryKey(USER, 'EsTc previous key');
			await pendingRecoveryKeyPersisted();
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			const { kid } = JSON.parse(stored()[0]);
			expect(kid).toBeTruthy();
			expect(sealKeys.size).toBe(1);
			reload();

			failNextWrite();
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();

			expect([...sealKeys.keys()]).toEqual([`${slot}:${kid}`]);
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		});

		it('never offers an obsolete key after a different key could only be kept in memory', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			failNextWrite();
			savePendingRecoveryKey(USER, 'EsTc replacement');
			await pendingRecoveryKeyPersisted();

			expect(getPendingRecoveryKey(USER)).toBe('EsTc replacement');
			expect(stored()).toHaveLength(0);
			expect(sealKeys.size).toBe(0);
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBeNull();
		});

		it('does not leave an indefinite copy on disk if setting its expiry fails', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			failNextWrite();
			markPendingRecoveryKeyPasswordProtected(USER);
			await pendingRecoveryKeyPersisted();

			expect(stored()).toHaveLength(0);
			expect(sealKeys.size).toBe(0);
			expect(getPendingRecoveryKey(USER)).toBe(KEY);
			purgeParkedRecoveryKeys('passwordProtected');
			expect(getPendingRecoveryKey(USER)).toBeNull();
		});

		it('discards the candidate if even the first write fails', async () => {
			failNextWrite();
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();

			expect(getPendingRecoveryKey(USER)).toBe(KEY);
			expect(stored()).toHaveLength(0);
			expect(sealKeys.size).toBe(0);
		});

		it('never restores a removal observed before the other tab’s storage event', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			savePendingRecoveryKey(USER, 'EsTc replacement');
			localStorage.removeItem(storageKey);
			sealKeys.delete(slot);
			await pendingRecoveryKeyPersisted();

			expect(stored()).toHaveLength(0);
			expect(sealKeys.size).toBe(0);
			expect(getPendingRecoveryKey(USER)).toBeNull();
		});

		it('retires only the replaced seal and cleans up the named seal on account deletion', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			savePendingRecoveryKey(USER, 'EsTc changed key');
			await pendingRecoveryKeyPersisted();
			expect(sealKeys.size).toBe(1);
			expect(sealKeys.has(slot)).toBe(false);
			reload();

			expect(await loadPendingRecoveryKey(USER)).toBe('EsTc changed key');
			await clearDeletedAccountRecoveryKey(USER);
			expect(stored()).toHaveLength(0);
			expect(sealKeys.size).toBe(0);
		});

		it.each([false, true])(
			'does not present a stale copy when IndexedDB fails (named %s)',
			async (named) => {
				if (named) {
					savePendingRecoveryKey(USER, 'EsTc initial');
					await pendingRecoveryKeyPersisted();
				}
				savePendingRecoveryKey(USER, KEY);
				await pendingRecoveryKeyPersisted();
				beforeAdd.mockRejectedValueOnce(
					new DOMException('Full', 'QuotaExceededError')
				);
				savePendingRecoveryKey(USER, 'EsTc replacement');
				await pendingRecoveryKeyPersisted();

				expect(getPendingRecoveryKey(USER)).toBe('EsTc replacement');
				reload();
				expect(await loadPendingRecoveryKey(USER)).toBeNull();
				expect(sealKeys.size).toBe(0);
			}
		);

		it('keeps the only copy in memory if a previous expiry cannot be removed', async () => {
			savePendingRecoveryKey(USER, KEY, { protectedByPassword: true });
			await pendingRecoveryKeyPersisted();
			failNextWrite();
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();

			purgeParkedRecoveryKeys('passwordProtected');
			expect(getPendingRecoveryKey(USER)).toBe(KEY);
		});

		it.each([false, true])(
			'releases a reservation cancelled by another tab (existing %s)',
			async (existing) => {
				if (existing) {
					savePendingRecoveryKey(USER, KEY);
					await pendingRecoveryKeyPersisted();
				}
				afterAdd.mockImplementationOnce(async () => {
					localStorage.removeItem(storageKey);
					if (existing) sealKeys.delete(slot);
					window.dispatchEvent(
						new StorageEvent('storage', {
							key: storageKey,
							newValue: null
						})
					);
				});
				savePendingRecoveryKey(USER, 'EsTc unsaved');
				await pendingRecoveryKeyPersisted();

				expect(getPendingRecoveryKey(USER)).toBeNull();
				expect(stored()).toHaveLength(0);
				expect(sealKeys.size).toBe(0);
			}
		);

		it('does not release another tab’s new reservation of the default slot', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			const earlier = stored()[0];
			const earlierSeal = sealKeys.get(slot)!;
			clearPendingRecoveryKey(USER);
			afterAdd.mockImplementationOnce(async () => {
				window.dispatchEvent(
					new StorageEvent('storage', {
						key: storageKey,
						newValue: null
					})
				);
				sealKeys.set(slot, earlierSeal);
				localStorage.setItem(storageKey, earlier);
			});

			savePendingRecoveryKey(USER, 'EsTc cancelled');
			await pendingRecoveryKeyPersisted();
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		});

		it('leaves a concurrent replacement alone when this tab cannot publish', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			const first = stored()[0];
			const firstSeal = sealKeys.get(slot)!;
			savePendingRecoveryKey(USER, 'EsTc other tab');
			await pendingRecoveryKeyPersisted();
			const other = stored()[0];
			const otherSeals = new Map(sealKeys);
			localStorage.setItem(storageKey, first);
			sealKeys.set(slot, firstSeal);
			afterAdd.mockImplementationOnce(async () => {
				localStorage.setItem(storageKey, other);
				sealKeys.delete(slot);
				otherSeals.forEach((value, id) => sealKeys.set(id, value));
				failNextWrite();
			});

			savePendingRecoveryKey(USER, 'EsTc failed');
			await pendingRecoveryKeyPersisted();
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe('EsTc other tab');
			expect(sealKeys.size).toBe(1);
		});
	});

	it('binds the ciphertext to its user, so a copied entry opens nothing', async () => {
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();
		localStorage.setItem(
			`oriso.pendingRecoveryKey.${OTHER_USER}`,
			stored()[0]
		);
		sealKeys.set(
			`pendingRecoveryKey:${OTHER_USER}`,
			sealKeys.get(`pendingRecoveryKey:${USER}`)!
		);
		reload();

		expect(await loadPendingRecoveryKey(OTHER_USER)).toBeNull();
	});

	it('keeps the key in memory only when IndexedDB is unavailable', async () => {
		vi.unstubAllGlobals();
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();

		expect(getPendingRecoveryKey(USER)).toBe(KEY);
		expect(stored()).toHaveLength(0);
	});

	it('adopts a plaintext key from an older build and re-stores it sealed', async () => {
		localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);

		expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		await pendingRecoveryKeyPersisted();
		expect(stored()[0]).not.toContain(KEY);
		expect(JSON.parse(stored()[0]).kid).toBeUndefined();
		expect(sealKeys.has(`pendingRecoveryKey:${USER}`)).toBe(true);
	});

	describe('sealLegacyParkedRecoveryKeys (plaintext left by older builds)', () => {
		it('seals the plaintext keys of every account on the device, without a sign-in', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);
			localStorage.setItem(
				`oriso.pendingRecoveryKey.${OTHER_USER}`,
				'EsTc other key'
			);

			await sealLegacyParkedRecoveryKeys();

			expect(stored()).toHaveLength(2);
			stored().forEach((value) => {
				expect(value).not.toContain(KEY);
				expect(value).not.toContain('EsTc other key');
			});
			// Another account's key is not pulled into this tab's memory.
			expect(getPendingRecoveryKey(OTHER_USER)).toBeNull();

			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
			expect(await loadPendingRecoveryKey(OTHER_USER)).toBe(
				'EsTc other key'
			);
		});

		it('stays readable for a tab still running the previous build', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);

			await sealLegacyParkedRecoveryKeys();

			// The previous build opens every entry with the account's one seal
			// key and deletes what that key cannot open.
			const envelope = JSON.parse(stored()[0]);
			const sealKey = sealKeys.get(`pendingRecoveryKey:${USER}`);
			expect(sealKey).toBeDefined();
			const plain = await crypto.subtle.decrypt(
				{
					name: 'AES-GCM',
					iv: Uint8Array.from(atob(envelope.iv), (c) =>
						c.charCodeAt(0)
					),
					additionalData: new TextEncoder().encode(USER)
				},
				sealKey!.key,
				Uint8Array.from(atob(envelope.ct), (c) => c.charCodeAt(0))
			);
			expect(new TextDecoder().decode(plain)).toBe(KEY);
		});

		it('keeps a sealed key when IndexedDB fails to answer once', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);
			await sealLegacyParkedRecoveryKeys();
			reload();
			beforeRead.mockRejectedValueOnce(
				new Error('Internal error opening backing store')
			);

			expect(await loadPendingRecoveryKey(USER)).toBeNull();
			expect(stored()).toHaveLength(1);
			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		});

		it('keeps a migrated key as the only copy: no expiry, retained on logout', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);
			await sealLegacyParkedRecoveryKeys();

			purgeParkedRecoveryKeys('passwordProtected');
			reload();

			expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		});

		it('never overwrites a key saved while the legacy entry was being sealed', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);

			const sealing = sealLegacyParkedRecoveryKeys();
			savePendingRecoveryKey(USER, 'EsTc newer key');
			await sealing;
			await pendingRecoveryKeyPersisted();

			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe('EsTc newer key');
		});

		it('keeps this tab’s unsaved key when another tab seals the old plaintext meanwhile', async () => {
			const storageKey = `oriso.pendingRecoveryKey.${USER}`;
			localStorage.setItem(storageKey, KEY);
			await sealLegacyParkedRecoveryKeys();
			const otherTabEnvelope = localStorage.getItem(storageKey)!;
			localStorage.setItem(storageKey, KEY);

			savePendingRecoveryKey(USER, 'EsTc newer key');
			// The other tab's write arrives before this tab's seal is on disk.
			localStorage.setItem(storageKey, otherTabEnvelope);
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: storageKey,
					newValue: otherTabEnvelope
				})
			);
			await pendingRecoveryKeyPersisted();

			expect(getPendingRecoveryKey(USER)).toBe('EsTc newer key');
			reload();
			expect(await loadPendingRecoveryKey(USER)).toBe('EsTc newer key');
		});

		it('reads the replacement instead of deleting it when another tab replaced a migrated entry', async () => {
			const storageKey = `oriso.pendingRecoveryKey.${USER}`;
			savePendingRecoveryKey(USER, 'EsTc newer key');
			await pendingRecoveryKeyPersisted();
			const newerEnvelope = localStorage.getItem(storageKey)!;
			reload();
			localStorage.setItem(storageKey, KEY);
			await sealLegacyParkedRecoveryKeys();
			reload();
			// The other tab dropped the migration seal key when it saved.
			Array.from(sealKeys.keys())
				.filter((id) => id.startsWith(`pendingRecoveryKey:${USER}:`))
				.forEach((id) => sealKeys.delete(id));

			const loading = loadPendingRecoveryKey(USER);
			localStorage.setItem(storageKey, newerEnvelope);

			expect(await loading).toBe('EsTc newer key');
			expect(localStorage.getItem(storageKey)).toBe(newerEnvelope);
		});

		it('cancels a pending save when another tab deletes the entry', async () => {
			savePendingRecoveryKey(USER, KEY);
			// Another tab confirms the key, signs out or deletes the account.
			window.dispatchEvent(
				new StorageEvent('storage', {
					key: `oriso.pendingRecoveryKey.${USER}`,
					newValue: null
				})
			);
			await pendingRecoveryKeyPersisted();

			expect(getPendingRecoveryKey(USER)).toBeNull();
			expect(stored()).toHaveLength(0);
		});

		it('drops the migration seal key when the entry is cleared', async () => {
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);
			await sealLegacyParkedRecoveryKeys();
			reload();
			await loadPendingRecoveryKey(USER);

			clearPendingRecoveryKey(USER);

			expect(sealKeys.size).toBe(0);
			expect(stored()).toHaveLength(0);
		});

		it('leaves sealed entries alone and is idempotent', async () => {
			savePendingRecoveryKey(USER, KEY);
			await pendingRecoveryKeyPersisted();
			const before = stored();

			await sealLegacyParkedRecoveryKeys();
			await sealLegacyParkedRecoveryKeys();

			expect(stored()).toEqual(before);
			expect(sealKeys.size).toBe(1);
		});

		it('keeps the plaintext key rather than lose it when the browser cannot seal', async () => {
			vi.stubGlobal('indexedDB', undefined);
			localStorage.setItem(`oriso.pendingRecoveryKey.${USER}`, KEY);

			await sealLegacyParkedRecoveryKeys();

			expect(stored()).toEqual([KEY]);
		});
	});

	it('drops the sealing key together with the entry', async () => {
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();

		clearPendingRecoveryKey(USER);

		expect(sealKeys.size).toBe(0);
		expect(stored()).toHaveLength(0);
	});

	it('expires a password-protected copy after a week, also across reloads', async () => {
		const now = Date.now();
		const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
		savePendingRecoveryKey(USER, KEY);
		markPendingRecoveryKeyPasswordProtected(USER);
		await pendingRecoveryKeyPersisted();

		clock.mockReturnValue(now + PASSWORD_PROTECTED_KEY_TTL_MS - 1);
		reload();
		expect(await loadPendingRecoveryKey(USER)).toBe(KEY);

		clock.mockReturnValue(now + PASSWORD_PROTECTED_KEY_TTL_MS);
		expect(getPendingRecoveryKey(USER)).toBeNull();
		expect(stored()).toHaveLength(0);
		clock.mockRestore();
	});

	it('never expires a key the login password does not protect — it is the only copy', async () => {
		const now = Date.now();
		const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
		savePendingRecoveryKey(USER, KEY);
		await pendingRecoveryKeyPersisted();

		clock.mockReturnValue(now + 10 * PASSWORD_PROTECTED_KEY_TTL_MS);
		purgeParkedRecoveryKeys('expired');
		reload();
		expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
		clock.mockRestore();
	});

	// #1096: an explicit logout deletes the key unless this reports an only copy.
	it('reports an only copy, and rejects while it cannot be read', async () => {
		savePendingRecoveryKey('@only:x', 'ONLY COPY');
		savePendingRecoveryKey('@copy:x', 'CONVENIENCE', {
			protectedByPassword: true
		});
		await pendingRecoveryKeyPersisted();
		resetPendingRecoveryKeyCacheForTests();

		beforeRead.mockRejectedValueOnce(new Error('IndexedDB busy'));
		await expect(loadOnlyCopyRecoveryKey('@only:x')).rejects.toThrow();
		await expect(loadOnlyCopyRecoveryKey('@only:x')).resolves.toBe(
			'ONLY COPY'
		);
		await expect(loadOnlyCopyRecoveryKey('@copy:x')).resolves.toBeNull();
		await expect(loadOnlyCopyRecoveryKey('@none:x')).resolves.toBeNull();
	});

	it('drops password-protected copies on logout but keeps RECOVERY_KEY-mode keys', async () => {
		savePendingRecoveryKey(USER, KEY);
		savePendingRecoveryKey(OTHER_USER, 'other key');
		markPendingRecoveryKeyPasswordProtected(OTHER_USER);
		await pendingRecoveryKeyPersisted();

		purgeParkedRecoveryKeys('passwordProtected');

		expect(getPendingRecoveryKey(OTHER_USER)).toBeNull();
		expect(getPendingRecoveryKey(USER)).toBe(KEY);
		reload();
		expect(await loadPendingRecoveryKey(OTHER_USER)).toBeNull();
		expect(await loadPendingRecoveryKey(USER)).toBe(KEY);
	});

	it('lets the first caller take the setup lock and refuses the second', () => {
		expect(beginRecoverySetup(USER)).toBeTruthy();
		expect(beginRecoverySetup(USER)).toBeNull();
	});

	it('frees the lock again when the flow finishes', () => {
		const owner = beginRecoverySetup(USER);
		endRecoverySetup(USER, owner);

		expect(beginRecoverySetup(USER)).toBeTruthy();
	});

	it('breaks a lock left behind by a tab that never finished', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-08-12T10:00:00Z'));
		beginRecoverySetup(USER);

		vi.setSystemTime(new Date('2026-08-12T10:03:00Z'));

		expect(beginRecoverySetup(USER)).toBeTruthy();
	});

	it('keeps locks per user', () => {
		beginRecoverySetup(USER);

		expect(beginRecoverySetup(OTHER_USER)).toBeTruthy();
	});

	it('never lets a superseded owner release the new owner’s lock', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-08-12T10:00:00Z'));
		const stale = beginRecoverySetup(USER);

		// The first tab froze; its lock expires and a second tab takes over.
		vi.setSystemTime(new Date('2026-08-12T10:03:00Z'));
		const fresh = beginRecoverySetup(USER);

		// The first tab finally finishes and tries to clean up after itself.
		endRecoverySetup(USER, stale);

		expect(beginRecoverySetup(USER)).toBeNull();
		expect(refreshRecoverySetup(USER, stale)).toBe(false);
		expect(refreshRecoverySetup(USER, fresh)).toBe(true);
	});

	it('holds the lock for the whole setup, however long it takes', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-08-12T10:00:00Z'));
		let finish: () => void = () => undefined;
		const slowSetup = withRecoverySetupLock(
			USER,
			() =>
				new Promise<string>((resolve) => {
					finish = () => resolve('done');
				})
		);

		// Well past the TTL — the heartbeat has to keep the lock alive.
		await vi.advanceTimersByTimeAsync(3 * 60 * 1000);
		expect(beginRecoverySetup(USER)).toBeNull();

		finish();
		await expect(slowSetup).resolves.toBe('done');
		expect(beginRecoverySetup(USER)).toBeTruthy();
	});

	it('turns a busy lock into a typed error the caller can react to', async () => {
		beginRecoverySetup(USER);

		await expect(
			withRecoverySetupLock(USER, async () => 'never runs')
		).rejects.toBeInstanceOf(RecoverySetupBusyError);
	});

	it('releases the lock when the setup throws', async () => {
		await expect(
			withRecoverySetupLock(USER, async () => {
				throw new Error('UIA rejected');
			})
		).rejects.toThrow('UIA rejected');

		expect(beginRecoverySetup(USER)).toBeTruthy();
	});

	it('releases the lock when the page goes away before the setup ends', () => {
		void withRecoverySetupLock(USER, () => new Promise(() => undefined));
		expect(beginRecoverySetup(USER)).toBeNull();

		window.dispatchEvent(new Event('pagehide'));

		expect(beginRecoverySetup(USER)).toBeTruthy();
	});

	it('stays silent when localStorage is unavailable', () => {
		const getItem = vi
			.spyOn(Storage.prototype, 'getItem')
			.mockImplementation(() => {
				throw new Error('localStorage disabled');
			});
		const setItem = vi
			.spyOn(Storage.prototype, 'setItem')
			.mockImplementation(() => {
				throw new Error('localStorage disabled');
			});

		expect(() => savePendingRecoveryKey(USER, KEY)).not.toThrow();
		// Held in memory for this document; nothing reaches disk.
		expect(getPendingRecoveryKey(USER)).toBe(KEY);
		// Without storage we cannot coordinate tabs — do not block the setup.
		expect(beginRecoverySetup(USER)).toBeTruthy();

		getItem.mockRestore();
		setItem.mockRestore();
	});
});

it('rejects immediately when another browser tab holds the Web Lock', async () => {
	const run = vi.fn();
	const request = vi.fn(async (_name, options, callback) => {
		expect(options).toEqual({ ifAvailable: true });
		return callback(null);
	});
	vi.stubGlobal('navigator', { locks: { request } });
	try {
		await expect(
			withRecoverySetupLock('@busy:test', run)
		).rejects.toBeInstanceOf(RecoverySetupBusyError);
		expect(run).not.toHaveBeenCalled();
	} finally {
		vi.unstubAllGlobals();
	}
});
