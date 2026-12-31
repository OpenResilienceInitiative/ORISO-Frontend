import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';

const key = vi.hoisted(() => ({ current: null as string | null }));
vi.mock('./pendingRecoveryKeyStore', () => ({
	loadOnlyCopyRecoveryKey: vi.fn(async () => {
		if (key.current === 'unreadable') throw new Error(key.current);
		return key.current;
	})
}));
vi.mock('./matrixAccountStorage', () => ({
	captureMatrixAccountForDeletion: () => ({ userId: '@a:x' })
}));

const flush = async () => {
	for (let i = 0; i < 5; i++) await Promise.resolve();
};

// #1096 D5: an only-copy recovery key is shown once before an explicit logout.
describe('decideForgetDevice', () => {
	beforeEach(() => {
		vi.resetModules();
		key.current = null;
	});

	it('forgets the device straight away without an only-copy key', async () => {
		const review = await import('./logoutRecoveryKeyReview');
		await expect(review.decideForgetDevice()).resolves.toBe('forget');
	});

	it('keeps the key when no dialog can show it', async () => {
		key.current = 'EsTc key';
		const review = await import('./logoutRecoveryKeyReview');
		await expect(review.decideForgetDevice()).resolves.toBe(
			'forget-keep-key'
		);
	});

	it('keeps a key that cannot be read now', async () => {
		key.current = 'unreadable';
		const review = await import('./logoutRecoveryKeyReview');
		const unregister = review.registerLogoutRecoveryKeyHost();
		await expect(review.decideForgetDevice()).resolves.toBe(
			'forget-keep-key'
		);
		unregister();
	});

	it.each([
		[true, 'forget'],
		[false, 'cancel']
	])('after the dialog (saved: %s) decides %s', async (saved, expected) => {
		key.current = 'EsTc key';
		const review = await import('./logoutRecoveryKeyReview');
		const unregister = review.registerLogoutRecoveryKeyHost();
		const first = review.decideForgetDevice();
		// A second click while the key is on screen joins the same decision.
		expect(review.decideForgetDevice()).toBe(first);
		await flush();
		review.settleLogoutRecoveryKeyReview(saved);
		await expect(first).resolves.toBe(expected);
		unregister();
	});

	it('stays signed in when the dialog unmounts mid-review', async () => {
		key.current = 'EsTc key';
		const review = await import('./logoutRecoveryKeyReview');
		const unregister = review.registerLogoutRecoveryKeyHost();
		const decision = review.decideForgetDevice();
		await flush();
		unregister();
		await expect(decision).resolves.toBe('cancel');
	});
});
