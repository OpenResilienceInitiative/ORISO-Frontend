import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { callLockName, holdCallLock } from './callTabLock';

/** The browser's Web Locks, reduced to what `ifAvailable` needs. */
const fakeLocks = () => {
	const held = new Set<string>();
	return {
		held,
		request: (
			name: string,
			_options: { ifAvailable: boolean },
			callback: (
				lock: { name: string } | null
			) => Promise<void> | undefined
		) => {
			if (held.has(name)) return Promise.resolve(callback(null));
			held.add(name);
			return Promise.resolve(callback({ name })).finally(() =>
				held.delete(name)
			);
		}
	};
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const NAME = callLockName('@seeker:example', 'DEVICE');

describe('one call per Matrix device across the tabs of a browser', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('refuses a tab while another tab of the device holds a call', async () => {
		const locks = fakeLocks();
		locks.held.add(NAME); // the other tab
		vi.stubGlobal('navigator', { locks });

		const lock = holdCallLock(NAME);

		await expect(lock.granted).resolves.toBe(false);
		lock.release();
	});

	it('keeps the lock through a re-preparation in the same tab, and frees it when the call ends', async () => {
		const locks = fakeLocks();
		vi.stubGlobal('navigator', { locks });

		const first = holdCallLock(NAME);
		await expect(first.granted).resolves.toBe(true);
		// A client refresh: the cleanup and the next preparation in one commit.
		first.release();
		const again = holdCallLock(NAME);
		await expect(again.granted).resolves.toBe(true);
		await tick();
		expect(locks.held.has(NAME)).toBe(true);

		again.release();
		await tick();
		await tick();
		expect(locks.held.has(NAME)).toBe(false);
	});

	it('asks again after a refusal, so a call opens once the other tab is done', async () => {
		const locks = fakeLocks();
		locks.held.add(NAME);
		vi.stubGlobal('navigator', { locks });
		const refused = holdCallLock(NAME);
		await expect(refused.granted).resolves.toBe(false);
		refused.release();
		await tick();

		locks.held.delete(NAME); // the other tab left its call
		const later = holdCallLock(NAME);

		await expect(later.granted).resolves.toBe(true);
		later.release();
		await tick();
	});

	it('opens the call as before where the browser has no Web Locks', async () => {
		vi.stubGlobal('navigator', {});
		const lock = holdCallLock(NAME);
		await expect(lock.granted).resolves.toBe(true);
		lock.release();
		await tick();
	});
});
