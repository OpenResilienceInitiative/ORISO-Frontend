import { parseJwt } from '../../utils/parseJWT';

/**
 * Until when, and for whom, a live-chat guest's sign-in may survive a closed
 * browser (`guestResumeWindow`). Kept apart so the cookie writer can read it
 * without importing the window logic that writes cookies itself.
 */
export const GUEST_RESUME_UNTIL_KEY = 'oriso.liveChat.resumeUntil';

interface ResumeWindow {
	until: number;
	/** The guest's user id (`sub`): only their sign-in is stretched. */
	sub: string;
	/** Where the guest came in (`/invite/<token>`): where they start again. */
	origin?: string;
}

export const subOfAccessToken = (
	accessToken: string | null | undefined
): string | null => {
	const sub = String(parseJwt(accessToken ?? '')?.sub ?? '');
	return sub === '' ? null : sub;
};

const readWindow = (): ResumeWindow | null => {
	try {
		const raw = window.localStorage.getItem(GUEST_RESUME_UNTIL_KEY);
		if (raw === null) return null;
		// SAFETY: every field is type-checked below before it is used.
		const parsed = JSON.parse(raw) as Partial<ResumeWindow> | null;
		const until = Number(parsed?.until);
		const sub = String(parsed?.sub ?? '');
		const rawOrigin = String(parsed?.origin ?? '');
		const origin = rawOrigin.startsWith('/invite/') ? rawOrigin : undefined;
		return Number.isFinite(until) && sub !== ''
			? { until, sub, ...(origin && { origin }) }
			: null;
	} catch {
		return null;
	}
};

export const writeGuestResumeWindow = (
	until: number,
	sub: string,
	origin?: string
): void => {
	// The link the guest came through outlives the switch to the chat view.
	const kept = origin ?? readWindow()?.origin;
	window.localStorage.setItem(
		GUEST_RESUME_UNTIL_KEY,
		JSON.stringify({ until, sub, ...(kept && { origin: kept }) })
	);
};

/**
 * The window ran out: the guest showed no sign of life for 15 minutes. The
 * record stays until the sign-out, so nothing can quietly reopen it. With
 * `sub`, only for that user: someone else's sign-in is not this window's.
 */
export const guestResumeWindowExpired = (
	now: number = Date.now(),
	sub?: string
): boolean => {
	const open = readWindow();
	if (open === null || (sub !== undefined && open.sub !== sub)) return false;
	return open.until <= now;
};

/** When this guest's window ends, if one is open for them. */
export const guestResumeUntil = (sub: string): number | null => {
	const open = readWindow();
	return open !== null && open.sub === sub ? open.until : null;
};

/**
 * How long the sign-in cookies outlive the window. The sign-out at its end
 * runs up to a check later (longer in a throttled background tab) and needs
 * the tokens to end the session on the server and finish the enquiry.
 */
export const GUEST_SIGN_IN_GRACE_SECONDS = 2 * 60;

/** Where the guest whose window this is came in, if known. */
export const guestResumeOrigin = (): string | null =>
	readWindow()?.origin ?? null;

export const removeGuestResumeWindow = (): boolean => {
	try {
		if (window.localStorage.getItem(GUEST_RESUME_UNTIL_KEY) === null)
			return false;
		window.localStorage.removeItem(GUEST_RESUME_UNTIL_KEY);
		return true;
	} catch {
		return false;
	}
};

/** Seconds the sign-in cookies may outlive the browser; null = session cookie. */
export const guestResumeMaxAgeSeconds = (
	now: number = Date.now()
): number | null => {
	const open = readWindow();
	if (open === null || open.until <= now) return null;
	return Math.ceil((open.until - now) / 1000);
};

/**
 * Seconds a sign-in cookie may outlive the browser, for the sign-in that
 * `accessToken` belongs to. Only the guest the window was opened for is
 * stretched: anyone else who signs in on this browser while it is still open
 * (a counsellor or another asker on a shared PC) shuts it instead.
 */
export const guestSignInMaxAgeSeconds = (
	accessToken: string | null | undefined,
	now: number = Date.now()
): number | null => {
	const open = readWindow();
	if (open === null) return null;
	const sameGuest = subOfAccessToken(accessToken) === open.sub;
	if (open.until > now && sameGuest) {
		return (
			Math.ceil((open.until - now) / 1000) + GUEST_SIGN_IN_GRACE_SECONDS
		);
	}
	// The guest's own window ran out: keep the record, so the sign-out that
	// follows (`useGuestResumeWindow`, `resolveReusableInviteSession`) still
	// sees it. Anyone else signing in here shuts it.
	if (!sameGuest) removeGuestResumeWindow();
	return null;
};
