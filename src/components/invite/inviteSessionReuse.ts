import { FETCH_ERRORS } from '../../api/fetchData';
import { apiGetAnonymousEnquiryDetails } from '../../api/apiGetAnonymousEnquiryDetails';
import { getValueFromCookie } from '../sessionCookie/accessSessionCookie';
import {
	guestResumeWindowExpired,
	subOfAccessToken
} from '../sessionCookie/guestResumeStorage';
import { logout } from '../logout/logout';
import {
	ensureAnonymousChatPreLogoutCleanup,
	registerAnonymousChatSessionForCleanup
} from '../../utils/anonymousChatSessionCleanup';

export class InviteSessionResumeError extends Error {}

/**
 * Remember which anonymous session an invite link already produced, so a
 * second visit through the same link does not mint a second one.
 *
 * A Live Chat invite link is reusable by design: every redeem creates a fresh
 * anonymous account and a fresh session in the topic queue. That is right for
 * two different guests and wrong for one guest who reloads — the abandoned
 * session stays in the queue, and the guest ends up counted as a person
 * waiting ahead of themselves (#1404).
 *
 * Nothing new about the guest is stored: the tokens for that very session are
 * already in the browser (`setTokens`), this only records which session they
 * belong to. Cleared as soon as the session turns out to be gone.
 */
const STORAGE_PREFIX = 'oriso.invite.session.';

const storageKey = (token: string): string => `${STORAGE_PREFIX}${token}`;

/** Storage access throws in private modes and with site data blocked. */
const safely = <T>(read: () => T, fallback: T): T => {
	try {
		return read();
	} catch {
		return fallback;
	}
};

export const rememberInviteSession = (
	token: string,
	sessionId: number
): void => {
	safely(
		() => localStorage.setItem(storageKey(token), String(sessionId)),
		undefined
	);
};

export const forgetInviteSession = (token: string): void => {
	safely(() => localStorage.removeItem(storageKey(token)), undefined);
};

export const readRememberedInviteSession = (token: string): number | null => {
	const raw = safely(() => localStorage.getItem(storageKey(token)), null);
	if (!raw) {
		return null;
	}
	const sessionId = Number(raw);
	return Number.isInteger(sessionId) && sessionId > 0 ? sessionId : null;
};

/**
 * The session this link already opened, if it is still usable — otherwise
 * `null`, and the caller redeems a fresh one.
 *
 * "Still usable" is answered by the server, not by what the browser remembers:
 * the details endpoint only answers for the session's own advice seeker, so a
 * reply at all proves the stored credentials still belong to this session.
 * DONE and IN_ARCHIVE mean the conversation is over — a new one is what the
 * guest wants. A confirmed access failure or missing session allows a fresh redeem.
 * Transient failures preserve the session and reject so the caller can offer
 * a read retry without creating another account.
 */
export const resolveReusableInviteSession = async (
	token: string
): Promise<number | null> => {
	const sessionId = readRememberedInviteSession(token);

	/* The guest showed no sign of life for 15 minutes (`guestResumeWindow`),
	   but this browser still holds the sign-in, for example because the tab
	   stayed open. The window decides, not the cookie, on every link: end
	   that sign-in, on the server too, and let them in as a new guest
	   (Frank, 9 Dec 2026). */
	const signedIn = subOfAccessToken(getValueFromCookie('keycloak'));
	if (signedIn !== null && guestResumeWindowExpired(Date.now(), signedIn)) {
		if (sessionId !== null) {
			// The old enquiry leaves the queue with the sign-out.
			ensureAnonymousChatPreLogoutCleanup();
			registerAnonymousChatSessionForCleanup(sessionId);
		}
		await logout(false);
		/* `logout` can return without ending anything (another sign-out
		   runs). Redeeming now would put a new guest next to the old
		   sign-in: offer a retry instead. */
		if (
			getValueFromCookie('keycloak') ||
			getValueFromCookie('refreshToken')
		)
			throw new InviteSessionResumeError(
				'the run-out sign-in is still here'
			);
		forgetInviteSession(token);
		return null;
	}

	if (sessionId === null) {
		return null;
	}
	/* No sign-in left (the guest came back after the 15-minute resume
	   window, `guestResumeWindow`): that session cannot be resumed from this
	   browser. Asking anyway ended on an error page; let them in anew. */
	if (
		!getValueFromCookie('keycloak') &&
		!getValueFromCookie('refreshToken')
	) {
		forgetInviteSession(token);
		return null;
	}

	try {
		const details = await apiGetAnonymousEnquiryDetails(sessionId);
		if (details?.status === 'DONE' || details?.status === 'IN_ARCHIVE') {
			forgetInviteSession(token);
			return null;
		}
		return sessionId;
	} catch (error) {
		if (
			error instanceof Error &&
			[
				FETCH_ERRORS.UNAUTHORIZED,
				FETCH_ERRORS.FORBIDDEN,
				FETCH_ERRORS.NO_MATCH
			].includes(error.message)
		) {
			forgetInviteSession(token);
			return null;
		}
		throw new InviteSessionResumeError('Session could not be checked');
	}
};
