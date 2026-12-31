import { useEffect, useSyncExternalStore } from 'react';
import {
	notifyRecoveryState,
	subscribeRecoveryState
} from './recoveryReminderState';
import {
	addHandoffKey,
	deleteHandoffKey,
	dropHandoffKey,
	putHandoffKey,
	readHandoffKey
} from './loginHandoffKeyStore';
/**
 * Silent key-backup setup (#839 follow-up): the app bootstraps the Tresor
 * right after login without asking, so the generated recovery key has no
 * dialog to be shown in. It is parked here — per user — until the Sicherheit
 * panel has shown it and the user confirmed they wrote it down.
 *
 * At rest the key is only ever AES-GCM ciphertext, sealed like the login
 * handoff: its non-extractable CryptoKey sits in `loginHandoffKeyStore`
 * (IndexedDB), so a copy of Web Storage alone reveals nothing. Reads go through an in-memory cache, filled by
 * `loadPendingRecoveryKey`. Without IndexedDB/WebCrypto the key stays in
 * memory only — never plaintext on disk.
 *
 * A key the login password already protects (LOGIN_PASSWORD mode) is a
 * convenience copy: it expires after a week and is dropped on logout. A key
 * from RECOVERY_KEY mode is the only copy and is kept until confirmed (#1071).
 */

const PENDING_KEY_PREFIX = 'oriso.pendingRecoveryKey.';
const SETUP_LOCK_PREFIX = 'oriso.recoverySetupInFlight.';
export const PASSWORD_PROTECTED_KEY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const sealId = (userId: string) => `pendingRecoveryKey:${userId}`;
const sealKeyId = (userId: string, kid?: string) =>
	kid ? `${sealId(userId)}:${kid}` : sealId(userId);
/** Keys the login password does not protect never expire in the key store. */
const NO_EXPIRY = Number.MAX_SAFE_INTEGER;

/**
 * Each replacement and legacy migration may reserve a named seal slot
 * (`kid`) while the default slot is occupied. Prefer the default for a
 * first write so readers from before the v2 kid migration can open it.
 */
type Envelope = { v: 2; iv: string; ct: string; exp?: number; kid?: string };
type Entry = { key: string; exp?: number };

/**
 * A tab that dies mid-bootstrap must not block the next one forever, so the
 * lock expires — but a live owner keeps it alive by heartbeat, so the TTL only
 * ever fires for a tab that is actually gone.
 */
const SETUP_LOCK_TTL_MS = 60 * 1000;
const SETUP_LOCK_HEARTBEAT_MS = 20 * 1000;

export class RecoverySetupBusyError extends Error {
	constructor() {
		super('Another tab is already setting the Tresor up');
		this.name = 'RecoverySetupBusyError';
	}
}

const readItem = (key: string): string | null => {
	try {
		return localStorage.getItem(key);
	} catch {
		// Private mode / disabled storage — behave like "nothing stored".
		return null;
	}
};

const writeItem = (key: string, value: string): boolean => {
	try {
		localStorage.setItem(key, value);
		return true;
	} catch {
		return false;
	}
};

const removeItem = (key: string): void => {
	try {
		localStorage.removeItem(key);
	} catch {
		// Nothing to clean up when storage is unavailable.
	}
};

const canSeal = (): boolean =>
	typeof indexedDB !== 'undefined' && !!globalThis.crypto?.subtle;

const toBase64 = (bytes: ArrayBuffer | Uint8Array): string =>
	btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text: string): Uint8Array<ArrayBuffer> =>
	Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
const aad = (userId: string) => new TextEncoder().encode(userId);

const parseEnvelope = (raw: string): Envelope | null => {
	try {
		const value = JSON.parse(raw);
		return value?.v === 2 &&
			typeof value.iv === 'string' &&
			typeof value.ct === 'string'
			? value
			: null;
	} catch {
		return null;
	}
};

/** Seal-key id of the envelope currently stored for the user. */
const storedKid = (userId: string): string | undefined =>
	parseEnvelope(readItem(`${PENDING_KEY_PREFIX}${userId}`) ?? '')?.kid;

const cache = new Map<string, Entry>();
const hydrations = new Map<string, Promise<string | null>>();
const generations = new Map<string, number>();
const bump = (userId: string): number => {
	const next = (generations.get(userId) ?? 0) + 1;
	generations.set(userId, next);
	return next;
};
const isExpired = (exp?: number): boolean =>
	exp !== undefined && exp <= Date.now();

const openEnvelope = async (
	userId: string,
	envelope: Envelope,
	key: CryptoKey
): Promise<string> => {
	const plain = await crypto.subtle.decrypt(
		{
			name: 'AES-GCM',
			iv: fromBase64(envelope.iv),
			additionalData: aad(userId)
		},
		key,
		fromBase64(envelope.ct)
	);
	return new TextDecoder().decode(plain);
};

/**
 * A failed rewrite must not destroy the only copy of the same key. A
 * superseded key, however, must never be shown as the current backup key on
 * reload. Also do not leave a password-protected copy without its expiry.
 * An unavailable key store is not evidence that an old copy is obsolete.
 */
const discardObsoleteCopy = async (
	userId: string,
	entry: Entry,
	generation: number,
	raw: string
): Promise<void> => {
	const old = parseEnvelope(raw);
	const id = sealKeyId(userId, old?.kid);
	let previous = raw;
	if (old) {
		const key = await readHandoffKey(id);
		if (!key) return;
		previous = await openEnvelope(userId, old, key);
	}
	if (
		previous === entry.key &&
		(entry.exp === undefined
			? old?.exp === undefined
			: old?.exp !== undefined && old.exp <= entry.exp)
	)
		return;
	const storageKey = PENDING_KEY_PREFIX + userId;
	if (generations.get(userId) !== generation || readItem(storageKey) !== raw)
		return;
	removeItem(storageKey);
	if (old) dropHandoffKey(id);
};

const persist = async (
	userId: string,
	entry: Entry,
	generation: number,
	initialRaw: string | null
): Promise<void> => {
	if (!canSeal()) return;
	const key = await crypto.subtle.generateKey(
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt']
	);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const ct = await crypto.subtle.encrypt(
		{ name: 'AES-GCM', iv, additionalData: aad(userId) },
		key,
		new TextEncoder().encode(entry.key)
	);
	// First writes, including legacy plaintext, prefer the default slot.
	// Replacements reserve a separate slot until publication succeeds.
	if (generations.get(userId) !== generation) return;
	const envelope: Envelope = { v: 2, iv: toBase64(iv), ct: toBase64(ct) };
	if (entry.exp !== undefined) envelope.exp = entry.exp;
	const expiry = entry.exp ?? NO_EXPIRY;
	const owner = newOwnerToken();
	let candidate: string | undefined;
	let published = false;
	try {
		if (
			!parseEnvelope(initialRaw ?? '') &&
			(await addHandoffKey(sealId(userId), key, expiry, owner))
		) {
			candidate = sealId(userId);
		} else {
			if (generations.get(userId) !== generation) return;
			envelope.kid = owner;
			const id = sealKeyId(userId, owner);
			if (!(await addHandoffKey(id, key, expiry, owner))) return;
			candidate = id;
		}
		if (generations.get(userId) !== generation) return;
		const storageKey = PENDING_KEY_PREFIX + userId;
		// Read directly here: unavailable storage is different from deletion.
		const raw = localStorage.getItem(storageKey);
		if (initialRaw !== null && raw === null) {
			// A clear from a different tab can precede its storage event.
			cache.delete(userId);
			bump(userId);
			notifyRecoveryState();
			return;
		}
		published = writeItem(storageKey, JSON.stringify(envelope));
		if (published && raw) {
			const old = parseEnvelope(raw);
			if (old) {
				const replaced = sealKeyId(userId, old.kid);
				if (candidate !== replaced) dropHandoffKey(replaced);
			}
		}
	} finally {
		// Includes failed IndexedDB reservations. Never invalidate a different
		// envelope published while we were waiting for IndexedDB.
		if (!published) {
			if (candidate) await deleteHandoffKey(candidate, owner);
			if (
				initialRaw &&
				generations.get(userId) === generation &&
				readItem(PENDING_KEY_PREFIX + userId) === initialRaw
			)
				await discardObsoleteCopy(
					userId,
					entry,
					generation,
					initialRaw
				);
		}
	}
};

let persisting: Promise<void> = Promise.resolve();
/**
 * Users with a save this tab has not written yet. Another tab's write must not
 * discard it (see the `storage` listener): the newer save in this tab wins.
 */
const unsaved = new Map<string, number>();
const store = (userId: string, entry: Entry): void => {
	const initialRaw = readItem(PENDING_KEY_PREFIX + userId);
	cache.set(userId, entry);
	const generation = bump(userId);
	unsaved.set(userId, generation);
	notifyRecoveryState();
	// Sealing is async; readers use the cache, so callers need not wait.
	persisting = persisting
		.then(() => persist(userId, entry, generation, initialRaw))
		.catch(() => {})
		.finally(() => {
			if (unsaved.get(userId) === generation) unsaved.delete(userId);
		});
};
/** Tests reset Web Storage between cases; the decrypted cache must follow. */
export const resetPendingRecoveryKeyCacheForTests = (): void => {
	cache.clear();
	generations.clear();
	unsaved.clear();
	hydrations.clear();
};
/** Resolves once every save so far has reached storage (or given up). */
export const pendingRecoveryKeyPersisted = (): Promise<void> => persisting;

export const savePendingRecoveryKey = (
	userId: string,
	encodedRecoveryKey: string,
	options: { protectedByPassword?: boolean } = {}
): void =>
	store(userId, {
		key: encodedRecoveryKey,
		exp: options.protectedByPassword
			? Date.now() + PASSWORD_PROTECTED_KEY_TTL_MS
			: undefined
	});

/** The login password now guards the key: the parked copy may expire. */
export const markPendingRecoveryKeyPasswordProtected = (
	userId: string
): void => {
	const entry = cache.get(userId);
	if (!entry || entry.exp !== undefined) return;
	savePendingRecoveryKey(userId, entry.key, {
		protectedByPassword: true
	});
};

const forget = (userId: string): void => {
	const kid = storedKid(userId);
	cache.delete(userId);
	bump(userId);
	removeItem(`${PENDING_KEY_PREFIX}${userId}`);
	dropHandoffKey(sealId(userId));
	if (kid) dropHandoffKey(sealKeyId(userId, kid));
};

export const getPendingRecoveryKey = (userId: string): string | null => {
	const entry = cache.get(userId);
	if (!entry) return null;
	if (isExpired(entry.exp)) {
		forget(userId);
		return null;
	}
	return entry.key;
};

const hydrate = async (
	userId: string,
	retry = true
): Promise<string | null> => {
	const generation = generations.get(userId);
	const storageKey = `${PENDING_KEY_PREFIX}${userId}`;
	const raw = readItem(storageKey);
	if (!raw) return null;
	const envelope = parseEnvelope(raw);
	if (!envelope) {
		// Plaintext from an older build: adopt it and re-store it encrypted.
		if (generations.get(userId) === generation) store(userId, { key: raw });
		return getPendingRecoveryKey(userId);
	}
	if (isExpired(envelope.exp)) {
		forget(userId);
		return null;
	}
	if (!canSeal()) return null;
	let key: CryptoKey | null;
	try {
		key = await readHandoffKey(sealKeyId(userId, envelope.kid));
	} catch {
		// IndexedDB did not answer (busy, backing store error). That says
		// nothing about the seal key: keep what may be the only copy.
		return getPendingRecoveryKey(userId);
	}
	try {
		if (!key) throw new Error('seal key gone');
		const plain = await openEnvelope(userId, envelope, key);
		if (generations.get(userId) !== generation)
			return getPendingRecoveryKey(userId);
		cache.set(userId, {
			key: plain,
			exp: envelope.exp
		});
		notifyRecoveryState();
	} catch {
		if (generations.get(userId) !== generation)
			return getPendingRecoveryKey(userId);
		// Another tab replaced the entry (and dropped its seal key) meanwhile:
		// read the new one instead of deleting it.
		if (readItem(storageKey) !== raw)
			return retry ? hydrate(userId, false) : null;
		// Seal key is gone (site data partly cleared): unreadable for good.
		forget(userId);
	}
	return getPendingRecoveryKey(userId);
};

/** Resolves the parked key, decrypting it from storage on first use. */
export const loadPendingRecoveryKey = (
	userId: string
): Promise<string | null> => {
	if (cache.has(userId))
		return Promise.resolve(getPendingRecoveryKey(userId));
	let pending = hydrations.get(userId);
	if (!pending) {
		pending = hydrate(userId).finally(() => hydrations.delete(userId));
		hydrations.set(userId, pending);
	}
	return pending;
};

/**
 * The parked key when it is the only copy (RECOVERY_KEY mode: no expiry, not
 * yet confirmed). A password-protected convenience copy returns null. Rejects
 * when such a key is stored but cannot be read now, so nobody deletes it unseen.
 */
export const loadOnlyCopyRecoveryKey = async (
	userId: string
): Promise<string | null> => {
	const key = await loadPendingRecoveryKey(userId);
	if (key) return cache.get(userId)?.exp === undefined ? key : null;
	const raw = readItem(`${PENDING_KEY_PREFIX}${userId}`);
	if (raw && parseEnvelope(raw)?.exp === undefined)
		throw new Error('the only copy of the recovery key is unreadable');
	return null;
};

export const usePendingRecoveryKey = (userId: string): string | null => {
	useEffect(() => {
		if (userId) void loadPendingRecoveryKey(userId);
	}, [userId]);
	return useSyncExternalStore(
		subscribeRecoveryState,
		() => (userId ? getPendingRecoveryKey(userId) : null),
		() => null
	);
};

export const clearPendingRecoveryKey = (userId: string): void => {
	forget(userId);
	notifyRecoveryState();
};

/** Account deletion waits for the sealing-key transaction and reports storage errors. */
export const clearDeletedAccountRecoveryKey = async (
	userId: string
): Promise<boolean> => {
	const kid = storedKid(userId);
	cache.delete(userId);
	bump(userId);
	let envelopeRemoved = true;
	try {
		localStorage.removeItem(`${PENDING_KEY_PREFIX}${userId}`);
	} catch {
		envelopeRemoved = false;
	}
	try {
		notifyRecoveryState();
	} finally {
		await deleteHandoffKey(sealId(userId));
		if (kid) await deleteHandoffKey(sealKeyId(userId, kid));
	}
	return envelopeRemoved;
};

/**
 * Logout/startup sweep: drops password-protected copies (after logout) or
 * only expired ones, and never a RECOVERY_KEY-mode key — that is the only copy.
 */
export const purgeParkedRecoveryKeys = (
	scope: 'expired' | 'passwordProtected'
): void => {
	const doomed: string[] = [];
	try {
		for (let index = 0; index < localStorage.length; index++) {
			const storageKey = localStorage.key(index);
			if (!storageKey?.startsWith(PENDING_KEY_PREFIX)) continue;
			const exp = parseEnvelope(readItem(storageKey) ?? '')?.exp;
			if (
				exp !== undefined &&
				(scope === 'passwordProtected' || isExpired(exp))
			)
				doomed.push(storageKey);
		}
	} catch {
		// Storage unavailable: nothing parked there.
	}
	cache.forEach((entry, userId) => {
		if (
			entry.exp !== undefined &&
			(scope === 'passwordProtected' || isExpired(entry.exp))
		)
			doomed.push(`${PENDING_KEY_PREFIX}${userId}`);
	});
	if (!doomed.length) return;
	new Set(doomed).forEach((storageKey) =>
		forget(storageKey.slice(PENDING_KEY_PREFIX.length))
	);
	notifyRecoveryState();
};

const newOwnerToken = (): string =>
	typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
		? crypto.randomUUID()
		: `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Security finding "recovery keys left in browser storage after logout":
 * builds before the seal (Aug–Sep 2026) parked the recovery key in plaintext.
 * `hydrate` only re-seals an entry when that same account opens the app
 * again, so the keys of everyone who has not come back stayed plaintext —
 * and the logout sweep skips them, because they carry no expiry.
 *
 * This seals every such entry in place, for all accounts on the device, at
 * startup (relied on) and on logout (best effort, not awaited). It does not
 * delete them: a RECOVERY_KEY-mode key may be the only copy (#1071 D5).
 * Without IndexedDB/WebCrypto it changes nothing. The entry is sealed with
 * the account's usual seal key when that slot is free, so a tab still running
 * the previous build (or a rollback) can open it; otherwise with a seal key
 * of its own (`kid`). It is written only if the plaintext is still there and
 * this tab has no save of its own in flight; a concurrent save in another tab
 * overwrites it (see `unsaved`).
 *
 * Limits: like every sealed entry, the seal key lives in the same browser
 * profile. This protects copies of the storage files, not a person using the
 * same profile with devtools — that part is decision D5 on #1071. And the
 * browser may keep the overwritten plaintext in its storage files until it
 * compacts them, so a copy taken right after the migration can still hold it.
 */
export const sealLegacyParkedRecoveryKeys = async (): Promise<void> => {
	if (!canSeal()) return;
	const legacy: Array<[string, string]> = [];
	try {
		for (let index = 0; index < localStorage.length; index++) {
			const storageKey = localStorage.key(index);
			if (!storageKey?.startsWith(PENDING_KEY_PREFIX)) continue;
			const raw = readItem(storageKey);
			if (raw && !parseEnvelope(raw)) legacy.push([storageKey, raw]);
		}
	} catch {
		return;
	}
	for (const [storageKey, raw] of legacy) {
		const userId = storageKey.slice(PENDING_KEY_PREFIX.length);
		let kid: string | undefined;
		try {
			const key = await crypto.subtle.generateKey(
				{ name: 'AES-GCM', length: 256 },
				false,
				['encrypt', 'decrypt']
			);
			const iv = crypto.getRandomValues(new Uint8Array(12));
			const ct = await crypto.subtle.encrypt(
				{ name: 'AES-GCM', iv, additionalData: aad(userId) },
				key,
				new TextEncoder().encode(raw)
			);
			// The usual slot keeps the entry readable for older builds. If it is
			// taken, a save may be using it: never replace that key.
			if (!(await addHandoffKey(sealId(userId), key, NO_EXPIRY))) {
				kid = newOwnerToken();
				await putHandoffKey(sealKeyId(userId, kid), key, NO_EXPIRY);
			}
			// Check and write with no await in between: only the plaintext
			// this pass read may be replaced, and a save in flight in this tab
			// seals the entry itself. In the usual slot a concurrent save may
			// have replaced our key already, so only a `kid` key is dropped.
			if (readItem(storageKey) !== raw || unsaved.has(userId)) {
				if (kid) dropHandoffKey(sealKeyId(userId, kid));
				continue;
			}
			const envelope: Envelope = {
				v: 2,
				iv: toBase64(iv),
				ct: toBase64(ct)
			};
			if (kid) envelope.kid = kid;
			const sealed = JSON.stringify(envelope);
			writeItem(storageKey, sealed);
			// A full or blocked storage swallows the write: drop a `kid` key too.
			if (readItem(storageKey) !== sealed && kid)
				dropHandoffKey(sealKeyId(userId, kid));
		} catch {
			// Leave the entry as it was; the next start or sign-in retries.
			if (kid) dropHandoffKey(sealKeyId(userId, kid));
		}
	}
};

if (typeof window !== 'undefined')
	window.addEventListener('storage', (event) => {
		if (!event.key?.startsWith(PENDING_KEY_PREFIX)) return;
		// Another tab saved or cleared: our decrypted copy is stale.
		const userId = event.key.slice(PENDING_KEY_PREFIX.length);
		// This tab's own newer save is still being written: it overwrites the
		// other tab's value (and drops a replaced migration seal key) itself.
		// A deletion from another tab (key confirmed, expired, signed out,
		// account deleted) cancels it: removing a key always wins over saving.
		if (event.newValue && unsaved.has(userId)) return;
		unsaved.delete(userId);
		cache.delete(userId);
		bump(userId);
		if (event.newValue) void loadPendingRecoveryKey(userId);
		else notifyRecoveryState();
	});

const readLock = (userId: string): { owner: string; heldAt: number } | null => {
	const raw = readItem(`${SETUP_LOCK_PREFIX}${userId}`);
	if (!raw) {
		return null;
	}
	const separator = raw.lastIndexOf(':');
	const heldAt = Number(raw.slice(separator + 1));
	if (separator < 0 || !heldAt) {
		return null;
	}
	return { owner: raw.slice(0, separator), heldAt };
};

/**
 * Take the per-user bootstrap lock. Two tabs bootstrapping at once would
 * create two recovery keys and leave the loser's backup unreadable, so only
 * the caller that gets a token back may run `setUpRecovery`.
 */
export const beginRecoverySetup = (userId: string): string | null => {
	const held = readLock(userId);
	if (held && Date.now() - held.heldAt < SETUP_LOCK_TTL_MS) {
		return null;
	}
	const owner = newOwnerToken();
	writeItem(`${SETUP_LOCK_PREFIX}${userId}`, `${owner}:${Date.now()}`);
	return owner;
};

/**
 * Keep the lock alive while the setup runs. Returns false once the lock is
 * gone or has been taken over — the caller has lost it and must stop
 * heartbeating so it never stamps its token over the new owner's.
 */
export const refreshRecoverySetup = (
	userId: string,
	owner: string
): boolean => {
	if (readLock(userId)?.owner !== owner) {
		return false;
	}
	writeItem(`${SETUP_LOCK_PREFIX}${userId}`, `${owner}:${Date.now()}`);
	return true;
};

/** Release the lock — but only ever our own. */
export const endRecoverySetup = (userId: string, owner: string): void => {
	if (readLock(userId)?.owner === owner) {
		removeItem(`${SETUP_LOCK_PREFIX}${userId}`);
	}
};

/**
 * Run `setUpRecovery` (or any other bootstrap) under the cross-tab lock, held
 * for the whole call and released only by its owner. Throws
 * `RecoverySetupBusyError` when someone else is already at it.
 */
const withStorageRecoverySetupLock = async <T>(
	userId: string,
	run: () => Promise<T>
): Promise<T> => {
	const owner = beginRecoverySetup(userId);
	if (!owner) {
		throw new RecoverySetupBusyError();
	}
	const heartbeat = setInterval(() => {
		if (!refreshRecoverySetup(userId, owner)) {
			clearInterval(heartbeat);
		}
	}, SETUP_LOCK_HEARTBEAT_MS);
	const release = () => {
		clearInterval(heartbeat);
		endRecoverySetup(userId, owner);
	};
	// Log out leaves the page before `finally` can run. A lock left behind
	// keeps the whole history locked for the next sign-in.
	window.addEventListener('pagehide', release);
	try {
		return await run();
	} finally {
		window.removeEventListener('pagehide', release);
		release();
	}
};

/** Browser Web Locks serialize the entire operation, including its server recheck. */
export const withRecoverySetupLock = async <T>(
	userId: string,
	run: () => Promise<T>
): Promise<T> => {
	if (typeof navigator !== 'undefined' && navigator.locks) {
		return navigator.locks.request(
			`oriso.recovery.${userId}`,
			{ ifAvailable: true },
			(lock) => {
				if (!lock) throw new RecoverySetupBusyError();
				return withStorageRecoverySetupLock(userId, run);
			}
		);
	}
	return withStorageRecoverySetupLock(userId, run);
};
