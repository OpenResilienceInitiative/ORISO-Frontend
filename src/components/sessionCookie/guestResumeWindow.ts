import { useEffect } from 'react';
import { currentSession, syncGuestReturn } from './protectedSession';
import { getValueFromCookie, setValueInCookie } from './accessSessionCookie';
import {
	guestResumeOrigin,
	guestResumeUntil,
	guestResumeWindowExpired,
	removeGuestResumeWindow,
	subOfAccessToken,
	writeGuestResumeWindow
} from './guestResumeStorage';
import { logout } from '../logout/logout';
import { appConfig } from '../../utils/appConfig';
import {
	QUEUE_EXPIRED_NOTICE,
	QUEUE_NOTICE_PARAM
} from '../anonymousChat/queuePresence/queueExpiry';
import { stopOrisoTones } from '../../utils/sound/orisoTones';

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
 *
 * A sign of life is the guest using the shown page (touch, click, typing,
 * scrolling), coming back to it, or being in a call. An open tab alone is
 * not one: after 15 minutes without a sign of life the guest is signed out,
 * also with the tab still open, and starts again at their link (Frank,
 * 9 Dec 2026).
 */
export const GUEST_RESUME_WINDOW_MS = 15 * 60 * 1000;

const SIGN_IN_COOKIES = ['keycloak', 'refreshToken'] as const;

const rewriteSignInCookies = (until: number) => {
	if (currentSession()) {
		void syncGuestReturn(until);
		return;
	}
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
	// The waiting room runs on the link itself; the chat view keeps it.
	const path = window.location.pathname;
	const origin = path.startsWith('/invite/') ? path : undefined;
	try {
		writeGuestResumeWindow(now + GUEST_RESUME_WINDOW_MS, sub, origin);
	} catch {
		return;
	}
	rewriteSignInCookies(now + GUEST_RESUME_WINDOW_MS);
};

/**
 * Ended, signed out or no longer a guest: cookies end with the browser again.
 * A window that already ran out stays until the sign-out, so a view that
 * closes it before it knows who is signed in cannot hand the old session back.
 */
export const closeGuestResumeWindow = (): void => {
	if (guestResumeWindowExpired()) return;
	if (removeGuestResumeWindow()) rewriteSignInCookies(0);
};

/** Same prefix `inviteSessionReuse` records the invite link's session under. */
const INVITE_SESSION_PREFIX = 'oriso.invite.session.';

/**
 * The link this browser's guest came through, from `inviteSessionReuse`.
 * Only when one link is remembered: with links of earlier visits as well,
 * the entry page is safer than another service's link.
 */
const rememberedInviteLink = (): string | null => {
	const links: string[] = [];
	try {
		for (let index = 0; index < localStorage.length; index += 1) {
			const key = localStorage.key(index);
			if (key?.startsWith(INVITE_SESSION_PREFIX))
				links.push(
					`/invite/${key.slice(INVITE_SESSION_PREFIX.length)}`
				);
		}
	} catch {
		// Storage blocked: the entry page instead.
	}
	return links.length === 1 ? links[0] : null;
};

/**
 * The window ran out: sign the guest out and open the start of their link,
 * where they begin again as a new guest, or the closed page if nobody is
 * live then. The old sign-in ends on the server too (`logout`).
 */
export const signOutExpiredGuest = async (): Promise<void> => {
	stopOrisoTones();
	const start =
		guestResumeOrigin() ??
		rememberedInviteLink() ??
		appConfig?.urls?.toEntry ??
		'/';
	const glue = start.includes('?') ? '&' : '?';
	await logout(
		true,
		`${start}${glue}${QUEUE_NOTICE_PARAM}=${QUEUE_EXPIRED_NOTICE}`
	);
};

/** The sign-in this browser holds; gone once a sign-out really ended it. */
const isSignedIn = (): boolean =>
	SIGN_IN_COOKIES.some((name) => Boolean(getValueFromCookie(name)));

/**
 * The guest is in a call. Element Call runs in a frame (`GroupCallWidget`),
 * so their input there never reaches this page. A focused frame alone is
 * not enough: it keeps the focus when the guest walks away.
 */
const inACall = (): boolean =>
	document.querySelector('iframe.element-call-iframe') !== null;

/** How often an open guest view looks whether the window ran out. */
const CHECK_EVERY_MS = 15 * 1000;
/** A sign of life moves the window on at most this often. */
const MOVE_ON_EVERY_MS = 15 * 1000;
/**
 * The guest using the page. Not `scroll`: the chat scrolls by itself when a
 * message arrives; a person scrolling shows as wheel, touch or keys.
 */
const SIGN_OF_LIFE_EVENTS = [
	'pointerdown',
	'pointermove',
	'keydown',
	'wheel',
	'touchstart'
] as const;

/**
 * While `active` (a guest's live chat is on screen) the window ends 15
 * minutes after the guest's last sign of life; then the guest is signed out
 * (`signOutExpiredGuest`), also when the tab stays open or the computer
 * slept; a sign-out that ended nothing is tried again. Turning inactive (the
 * chat ended, a converted account) closes it. Leaving the page does not:
 * that is exactly what the window is for.
 */
export const useGuestResumeWindow = (active: boolean): void => {
	useEffect(() => {
		if (!active) {
			closeGuestResumeWindow();
			return undefined;
		}
		/* Set while a sign-out runs. `logout` can return without ending
		   anything (another sign-out runs, a handler cancels it): then the
		   sign-in is still here, and the next check tries again. */
		let signingOut = false;
		const endIfExpired = (): boolean => {
			if (signingOut) return true;
			if (!guestResumeWindowExpired()) return false;
			signingOut = true;
			void signOutExpiredGuest().finally(() => {
				signingOut = !isSignedIn();
			});
			return true;
		};
		/* Opening the view is not a sign of life: a window already open for
		   this guest keeps its end. Back after the 15 minutes (a reopened tab,
		   a woken computer): no revival, and the checks below retry the
		   sign-out until it worked. */
		let movedAt = Date.now();
		if (!endIfExpired()) {
			const sub = subOfAccessToken(getValueFromCookie('keycloak'));
			const until = sub === null ? null : guestResumeUntil(sub);
			if (until !== null && until > movedAt)
				movedAt = until - GUEST_RESUME_WINDOW_MS;
			keepGuestResumeWindowOpen(movedAt);
		}
		const moveOn = () => {
			const now = Date.now();
			if (now - movedAt < MOVE_ON_EVERY_MS) return;
			movedAt = now;
			keepGuestResumeWindowOpen(now);
		};
		const onSignOfLife = () => {
			if (endIfExpired() || document.hidden) return;
			moveOn();
		};
		const check = () => {
			if (endIfExpired()) return;
			if (inACall()) moveOn();
		};
		// Capture phase: a handler that stops propagation still counts.
		const listening = { capture: true, passive: true } as const;
		SIGN_OF_LIFE_EVENTS.forEach((name) =>
			document.addEventListener(name, onSignOfLife, listening)
		);
		document.addEventListener('visibilitychange', onSignOfLife);
		const timer = window.setInterval(check, CHECK_EVERY_MS);
		return () => {
			window.clearInterval(timer);
			SIGN_OF_LIFE_EVENTS.forEach((name) =>
				document.removeEventListener(name, onSignOfLife, listening)
			);
			document.removeEventListener('visibilitychange', onSignOfLife);
		};
	}, [active]);
};
