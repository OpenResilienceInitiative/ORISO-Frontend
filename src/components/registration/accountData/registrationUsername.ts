import { Pseudonym } from '../../../utils/anonName/engine';
import { USERNAME_MAX_LENGTH } from '../registrationDataValidation';
import { slugifyNameFragment } from '../../../utils/askerName';

const slugify = slugifyNameFragment;

// A 4-digit suffix (1000–9999) keeps the total length predictable (always 5
// characters incl. the separator) and adds ~9k variants on top of the
// animal×name space, so username collisions stay rare. The registration flow
// still verifies availability against the backend as the real uniqueness gate.
const SUFFIX_MIN = 1000;
const SUFFIX_SPAN = 9000;

/**
 * Build the login username from a generated pseudonym.
 *
 * The username is the asker's login credential AND is capped at
 * {@link USERNAME_MAX_LENGTH} (30) by the backend. To stay within that budget we
 * drop the (long) adjective and build the handle from `animal + name` only, e.g.
 * "freundliche Katze Mika" → "katze_mika_1234". Legacy drafts that predate the
 * structured `animalLabel`/`name` fields fall back to the full display name so
 * the result is still valid (just possibly truncated).
 */
export const toRegistrationUsername = (identity: Pseudonym): string =>
	`${usernameBase(identity)}_${Math.floor(SUFFIX_MIN + Math.random() * SUFFIX_SPAN)}`;

/** Whether `username` is a suggestion {@link toRegistrationUsername} makes for `identity`. */
export const isRegistrationUsernameOf = (
	identity: Pseudonym,
	username: string
): boolean => {
	const base = usernameBase(identity);
	return (
		username.startsWith(`${base}_`) &&
		/^[1-9]\d{3}$/.test(username.slice(base.length + 1))
	);
};

/**
 * The animal as the username spells it. A label the slug cannot spell
 * (Cyrillic: "Ласточка") would vanish and leave a name without an animal,
 * so every surface would draw one derived from the id instead (#1849). The
 * artwork's own stem ("swallow") is what `animalFileOfAskerName` reads for
 * such scripts.
 */
const animalWordOf = (identity: Pseudonym): string | undefined =>
	slugify(identity.animalLabel ?? '')
		? identity.animalLabel
		: identity.animalLabel && identity.avatar?.file
			? identity.avatar.file.replace(/\.svg$/i, '')
			: identity.animalLabel;

const usernameBase = (identity: Pseudonym): string => {
	const fromParts = slugify(
		[animalWordOf(identity), identity.name].filter(Boolean).join(' ')
	);
	const base = fromParts || slugify(identity.displayName) || 'oriso';
	// "_" plus the always four-digit suffix.
	const maxBaseLength = USERNAME_MAX_LENGTH - 5;

	// Truncate to the budget, then drop any trailing underscore the cut may have
	// left so we never emit "..._" before the numeric suffix.
	return base.slice(0, maxBaseLength).replace(/_+$/, '') || 'oriso';
};
