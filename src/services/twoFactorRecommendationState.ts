import { useSyncExternalStore } from 'react';

/**
 * ADR-047, option C: the 2FA recommendation for advice seekers never appears
 * in the sign-in during which the enquiry was sent — the first answer stays
 * free of the 2FA invitation (product owner, 14 Oct 2026). This marks that
 * sign-in per backend account.
 *
 * localStorage, so that every tab of the sign-in sees it; inside the `oriso.`
 * namespace, so `purgeAppWebStorage` drops it at sign-out and the next sign-in
 * is the "later visit" that may show the recommendation.
 */
const ROOT = 'oriso.twoFactorRecommendation.';
const PREFIX = `${ROOT}enquirySent.`;
const DISMISSED = `${ROOT}dismissed.`;
// The sign-in of a registration, whichever account it becomes: a direct-link
// registration has its conversation before anything is sent.
const REGISTRATION = `${ROOT}registrationSignIn`;

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void): (() => void) => {
	listeners.add(listener);
	const onStorage = (event: StorageEvent) => {
		if (event.key === null || event.key.startsWith(ROOT)) listener();
	};
	if (typeof window !== 'undefined')
		window.addEventListener('storage', onStorage);
	return () => {
		listeners.delete(listener);
		if (typeof window !== 'undefined')
			window.removeEventListener('storage', onStorage);
	};
};

export const hasSentEnquirySinceSignIn = (userId: string): boolean => {
	if (!userId) return false;
	try {
		return (
			localStorage.getItem(PREFIX + userId) === '1' ||
			localStorage.getItem(REGISTRATION) === '1'
		);
	} catch {
		return false;
	}
};

/** The sign-in that follows a registration is never the "later visit". */
export const markRegistrationSignIn = (): void => {
	try {
		localStorage.setItem(REGISTRATION, '1');
	} catch {
		// Storage unavailable: at worst the recommendation shows once early.
	}
	notify();
};

export const markEnquirySentSinceSignIn = (userId: string): void => {
	if (!userId) return;
	try {
		localStorage.setItem(PREFIX + userId, '1');
	} catch {
		// Storage unavailable: at worst the recommendation shows once early.
	}
	notify();
};

export const useEnquirySentSinceSignIn = (userId: string): boolean =>
	useSyncExternalStore(
		subscribe,
		() => hasSentEnquirySinceSignIn(userId),
		() => false
	);

/** "Später": hidden for this account in every tab until the next sign-in. */
export const dismissTwoFactorRecommendation = (userId: string): void => {
	if (!userId) return;
	try {
		localStorage.setItem(DISMISSED + userId, '1');
	} catch {
		// The caller keeps its own in-memory dismissal for this tab.
	}
	notify();
};

export const isTwoFactorRecommendationDismissed = (userId: string): boolean => {
	if (!userId) return false;
	try {
		return localStorage.getItem(DISMISSED + userId) === '1';
	} catch {
		return false;
	}
};

export const useTwoFactorRecommendationDismissed = (userId: string): boolean =>
	useSyncExternalStore(
		subscribe,
		() => isTwoFactorRecommendationDismissed(userId),
		() => false
	);

/**
 * Every sign-in starts fresh. Sign-out already sweeps these keys, but a
 * browser closed without signing out keeps localStorage while the session
 * cookies are gone; the next sign-in is still a "later visit".
 */
export const startTwoFactorRecommendationSignIn = (): void => {
	try {
		const doomed: string[] = [];
		for (let index = 0; index < localStorage.length; index++) {
			const key = localStorage.key(index);
			if (key?.startsWith(ROOT)) doomed.push(key);
		}
		doomed.forEach((key) => localStorage.removeItem(key));
	} catch {
		// Storage unavailable: nothing was kept.
	}
	notify();
};
