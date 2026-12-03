/**
 * Until when a live-chat guest's sign-in may survive a closed browser
 * (`guestResumeWindow`). Kept apart so the cookie writer can read it without
 * importing the window logic that writes cookies itself.
 */
export const GUEST_RESUME_UNTIL_KEY = 'oriso.liveChat.resumeUntil';

export const readGuestResumeUntil = (): number | null => {
	try {
		const raw = window.localStorage.getItem(GUEST_RESUME_UNTIL_KEY);
		const until = raw === null ? NaN : Number(raw);
		return Number.isFinite(until) ? until : null;
	} catch {
		return null;
	}
};

/** Seconds the sign-in cookies may outlive the browser; null = session cookie. */
export const guestResumeMaxAgeSeconds = (
	now: number = Date.now()
): number | null => {
	const until = readGuestResumeUntil();
	if (until === null || until <= now) return null;
	return Math.ceil((until - now) / 1000);
};
