import { useSyncExternalStore } from 'react';
import { captureMatrixAccountForDeletion } from './matrixAccountStorage';
import { loadOnlyCopyRecoveryKey } from './pendingRecoveryKeyStore';

/**
 * #1096 D5: an explicit logout forgets the device, and with it a recovery key
 * that is still the only copy. The key is shown once first; the person can
 * also stay signed in. LogoutRecoveryKeyDialog renders the request.
 */
export type ForgetDeviceDecision = 'cancel' | 'forget' | 'forget-keep-key';

type Review = { key: string; settle: (saved: boolean) => void };

let review: Review | null = null;
let pendingDecision: Promise<ForgetDeviceDecision> | null = null;
let hosts = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Mounted dialogs register here; without one the key cannot be shown. */
export const registerLogoutRecoveryKeyHost = (): (() => void) => {
	hosts++;
	return () => {
		hosts--;
		// A dialog that unmounts mid-review must not leave logout waiting.
		if (hosts === 0) review?.settle(false);
	};
};

export const settleLogoutRecoveryKeyReview = (saved: boolean): void =>
	review?.settle(saved);

const subscribe = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

export const useLogoutRecoveryKeyReview = (): string | null =>
	useSyncExternalStore(
		subscribe,
		() => review?.key ?? null,
		() => null
	);

/** Shows the key in the mounted dialog; true once the person saved it. */
export const requestLogoutRecoveryKeyReview = (key: string): Promise<boolean> =>
	new Promise((resolve) => {
		review = {
			key,
			settle: (value) => {
				review = null;
				notify();
				resolve(value);
			}
		};
		notify();
	});

const decide = async (): Promise<ForgetDeviceDecision> => {
	// The same account the logout will wipe, also before its client has started.
	const { userId } = captureMatrixAccountForDeletion();
	const key = userId ? await loadOnlyCopyRecoveryKey(userId) : null;
	if (!key) return 'forget';
	// Without a dialog, keep the key: losing it locks the history for good.
	if (hosts === 0) return 'forget-keep-key';
	return (await requestLogoutRecoveryKeyReview(key)) ? 'forget' : 'cancel';
};

/** Before an explicit logout: show an unsaved only-copy recovery key once. */
export const decideForgetDevice = (): Promise<ForgetDeviceDecision> => {
	// A second click while the key is on screen joins the same decision.
	if (!pendingDecision) {
		pendingDecision = decide()
			.catch((): ForgetDeviceDecision => 'forget-keep-key')
			.finally(() => {
				pendingDecision = null;
			});
	}
	return pendingDecision;
};
