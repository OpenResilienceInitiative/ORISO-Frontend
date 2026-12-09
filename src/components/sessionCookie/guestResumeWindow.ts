import { useEffect } from 'react';
import { getValueFromCookie, setValueInCookie } from './accessSessionCookie';
import {
	removeGuestResumeWindow,
	subOfAccessToken,
	writeGuestResumeWindow
} from './guestResumeStorage';

export { guestResumeMaxAgeSeconds } from './guestResumeStorage';

/**
 * A live-chat guest who closes the browser comes back into the same chat,
 * with the same user name and the same place in the queue, within 15 minutes
 * (product owner, 3 Dec 2026, after the Staging demo).
 *
 * The sign-in lives in cookies that normally end with the browser (FE-H01
 * hardening: on a shared device the next person cannot open the chat). While
 * a guest's live chat is open, the window is kept open: the sign-in cookies
 * get a lifetime of 15 minutes from the guest's last sign of life, so a closed
 * browser keeps them that long and no longer. The end of the chat and every
 * sign-out close the window again.
 */
export const GUEST_RESUME_WINDOW_MS = 15 * 60 * 1000;

const SIGN_IN_COOKIES = ['keycloak', 'refreshToken'] as const;

const rewriteSignInCookies = () => {
	for (const name of SIGN_IN_COOKIES) {
		const value = getValueFromCookie(name);
		if (value) setValueInCookie(name, value);
	}
};

/** The guest is here now: their sign-in survives a closed browser 15 minutes. */
export const keepGuestResumeWindowOpen = (now: number = Date.now()): void => {
	// For the guest who is signed in now, and nobody else.
	const sub = subOfAccessToken(getValueFromCookie('keycloak'));
	if (sub === null) return;
	try {
		writeGuestResumeWindow(now + GUEST_RESUME_WINDOW_MS, sub);
	} catch {
		return;
	}
	rewriteSignInCookies();
};

/** Ended, signed out or no longer a guest: cookies end with the browser again. */
export const closeGuestResumeWindow = (): void => {
	if (removeGuestResumeWindow()) rewriteSignInCookies();
};

/** How often an open guest view moves the window on. */
const KEEP_OPEN_EVERY_MS = 60 * 1000;

/**
 * Keeps the window open while `active` (a guest's live chat is on screen):
 * now and every minute, so it ends 15 minutes after the guest was last seen.
 * Turning inactive (the chat ended, a converted account) closes it. Leaving
 * the page does not: that is exactly what the window is for.
 */
export const useGuestResumeWindow = (active: boolean): void => {
	useEffect(() => {
		if (!active) {
			closeGuestResumeWindow();
			return undefined;
		}
		keepGuestResumeWindowOpen();
		const timer = window.setInterval(
			() => keepGuestResumeWindowOpen(),
			KEEP_OPEN_EVERY_MS
		);
		return () => window.clearInterval(timer);
	}, [active]);
};
