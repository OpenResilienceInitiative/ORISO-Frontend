/**
 * Keeps the unlocked draft keys across a page load (#3140).
 *
 * The keys are unlocked with the login password, which only exists during
 * sign-in. Without this store a reload locked drafts until the next sign-in.
 * IndexedDB keeps a non-extractable CryptoKey: page code can use it but never
 * read it. One slot, bound to the App login that unlocked it, deleted when
 * that login ends and never used past `expiresAt`.
 */
const DATABASE = 'oriso-draft-key';
const STORE = 'key';
const SLOT = 'current';
/** A browser closed without sign-out leaves the slot; this bounds its life. */
export const DRAFT_KEY_LIFETIME_MS = 24 * 60 * 60 * 1000;

export type StoredDraftKeys = {
	userId: string;
	appIdentity: string;
	rootId: string;
	expiresAt: number;
	keys: { scope: CryptoKey; envelope: CryptoKey };
};

const open = (): Promise<IDBDatabase> =>
	new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});

const transact = async <T>(
	mode: IDBTransactionMode,
	act: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> => {
	const database = await open();
	try {
		return await new Promise<T>((resolve, reject) => {
			const transaction = database.transaction(STORE, mode);
			const request = act(transaction.objectStore(STORE));
			transaction.oncomplete = () => resolve(request.result);
			transaction.onerror = () => reject(transaction.error);
			transaction.onabort = () => reject(transaction.error);
		});
	} finally {
		database.close();
	}
};

// Queued, so a clear at sign-out cannot be overtaken by an earlier put.
let queue: Promise<unknown> = Promise.resolve();
const run = <T>(
	mode: IDBTransactionMode,
	act: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | undefined> => {
	const next = queue.then(() =>
		typeof indexedDB === 'undefined' ? undefined : transact(mode, act)
	);
	queue = next.catch(() => undefined);
	// A browser that refuses storage keeps the old behaviour: keys in memory.
	return next.catch(() => undefined);
};

export const putStoredDraftKeys = async (
	entry: StoredDraftKeys
): Promise<void> => {
	await run('readwrite', (store) => store.put(entry, SLOT));
};

export const getStoredDraftKeys = (): Promise<StoredDraftKeys | undefined> =>
	run<StoredDraftKeys | undefined>('readonly', (store) => store.get(SLOT));

/**
 * Deletes the slot, or only the entry `matches` picks. The check and the delete
 * share one transaction, so a tab cannot delete a key another tab just wrote.
 */
export const clearStoredDraftKeys = async (
	matches: (entry: StoredDraftKeys) => boolean = () => true
): Promise<void> => {
	await run('readwrite', (store) => {
		const request = store.openCursor();
		request.onsuccess = () => {
			const cursor = request.result;
			// SAFETY: only putStoredDraftKeys writes this store.
			if (cursor && matches(cursor.value as StoredDraftKeys))
				cursor.delete();
		};
		return request;
	});
};
