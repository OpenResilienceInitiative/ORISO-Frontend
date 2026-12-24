import { askerNameOf } from './askerName';

/**
 * Resolves the visible name of a person (asker or guest).
 * Historical Matrix usernames were "Anonymous-<timestamp>" and later anon_N;
 * new guests get an animal User-ID (ORISO-Frontend#2346). The chosen
 * display name lives in displayName after the asker confirms it.
 */

const LEGACY_GUEST_LOGIN = /^(?:Anonymous-|anon_)/;

/**
 * Whether a label is a raw historical guest login ("Anonymous-<ts>", anon_N)
 * that should not be shown when a better name exists.
 *
 * LABEL ONLY. This never says whether a person is an anonymous guest — that
 * is the session's registration type (`getModality`) or `isLiveChatGuest`
 * (ORISO-Frontend#2347, #3081). It is the one place in src/ allowed to look at the
 * prefix; see scripts/contracts/guest-prefix-allowlist.txt.
 */
export const isLegacyGuestLoginLabel = (label?: string | null): boolean =>
	LEGACY_GUEST_LOGIN.test((label || '').trim());

type NameSource = {
	username?: string;
	displayName?: string;
};

/**
 * The first readable name among candidates, in order: account handles and
 * empty values drop out, a historical guest login loses to any other name
 * and is kept only when it is all there is.
 */
export const pickPersonName = (
	candidates: ReadonlyArray<string | null | undefined>
): string | null => {
	const names = candidates.flatMap((raw) => {
		const value = askerNameOf(raw);
		return value ? [value] : [];
	});
	return (
		names.find((value) => !isLegacyGuestLoginLabel(value)) ||
		names[0] ||
		null
	);
};

/**
 * The name a person is shown by, everywhere: chat header, session list,
 * call, supervision, notifications.
 *
 * Frank, 4 Dec 2026 (ADR-039 follow-up): no "Anon" placeholder anywhere.
 * The username — the User-ID handle such as `robbe_aven_9676` — is the
 * name. A chosen display name may stand over it; a historical guest login
 * (anon_N, Anonymous-<ts>) only loses to a better label, and is shown as it
 * is when it is all there is. Returns null only when there is no name at
 * all, or only an account handle (mail address, Matrix id).
 */
export const resolvePersonName = (
	participant?: NameSource | null,
	fallbackDisplayName?: string
): string | null =>
	pickPersonName([
		participant?.displayName,
		fallbackDisplayName,
		participant?.username
	]);

/** A saved session alias is literal text, not a Matrix/login identifier. */
export const resolveAssignedAskerDisplayName = (
	participant?: NameSource | null
): string | null => participant?.displayName?.trim() || null;
