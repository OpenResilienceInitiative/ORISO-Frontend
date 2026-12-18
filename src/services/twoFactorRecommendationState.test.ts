// @vitest-environment oriso-jsdom
import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
	dismissTwoFactorRecommendation,
	hasSentEnquirySinceSignIn,
	isTwoFactorRecommendationDismissed,
	markEnquirySentSinceSignIn,
	markRegistrationSignIn,
	startTwoFactorRecommendationSignIn
} from './twoFactorRecommendationState';
import { purgeAppWebStorage } from './clientStorageHygiene';

describe('twoFactorRecommendationState (ADR-047)', () => {
	beforeEach(() => {
		localStorage.clear();
		sessionStorage.clear();
	});

	it('remembers per account that an enquiry was sent, across tabs', () => {
		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(false);

		markEnquirySentSinceSignIn('asker-a');

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(true);
		expect(hasSentEnquirySinceSignIn('asker-b')).toBe(false);
		// localStorage, not sessionStorage: a new tab sees it too.
		expect(
			Object.keys(localStorage).some((key) => key.includes('asker-a'))
		).toBe(true);
	});

	it('forgets it at sign-out, so the next sign-in counts as a later visit', () => {
		markEnquirySentSinceSignIn('asker-a');

		purgeAppWebStorage();

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(false);
	});

	it('ignores an unknown account', () => {
		markEnquirySentSinceSignIn('');

		expect(localStorage.length).toBe(0);
	});

	it('starts every sign-in fresh, also after the browser was closed without signing out', () => {
		markEnquirySentSinceSignIn('asker-a');
		dismissTwoFactorRecommendation('asker-a');
		localStorage.setItem('oriso.keepMe', '1');

		startTwoFactorRecommendationSignIn();

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(false);
		expect(isTwoFactorRecommendationDismissed('asker-a')).toBe(false);
		expect(localStorage.getItem('oriso.keepMe')).toBe('1');
	});

	it('remembers "Später" per account for every tab of the sign-in', () => {
		dismissTwoFactorRecommendation('asker-a');

		expect(isTwoFactorRecommendationDismissed('asker-a')).toBe(true);
		expect(isTwoFactorRecommendationDismissed('asker-b')).toBe(false);
		expect(
			Object.keys(localStorage).some((key) => key.includes('asker-a'))
		).toBe(true);
	});

	it('counts the sign-in of a registration as the enquiry sign-in, for whichever account it becomes', () => {
		// A direct-link registration has its conversation before any send.
		markRegistrationSignIn();

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(true);
		expect(hasSentEnquirySinceSignIn('')).toBe(false);

		startTwoFactorRecommendationSignIn();

		expect(hasSentEnquirySinceSignIn('asker-a')).toBe(false);
	});
});
