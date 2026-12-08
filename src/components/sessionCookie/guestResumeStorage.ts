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
		return Number.isFinite(until) && sub !== '' ? { until, sub } : null;
	} catch {
		return null;
	}
};

export const writeGuestResumeWindow = (until: number, sub: string): void => {
	window.localStorage.setItem(
		GUEST_RESUME_UNTIL_KEY,
		JSON.stringify({ until, sub })
	);
};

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
	if (open.until > now && subOfAccessToken(accessToken) === open.sub) {
		return Math.ceil((open.until - now) / 1000);
	}
	removeGuestResumeWindow();
	return null;
};
