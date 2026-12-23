import { Pseudonym } from '../../../utils/anonName/engine';
import { USERNAME_MAX_LENGTH } from '../registrationDataValidation';
import { slugifyNameFragment } from '../../../utils/askerName';
import { LANGUAGE_DATA } from '../../../utils/anonName/data';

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
	`${usernameBase(identity)}_${identity.suffix ?? Math.floor(SUFFIX_MIN + Math.random() * SUFFIX_SPAN)}`;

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

/** Each generator label → its artwork's stem, e.g. "Ласточка" → "swallow". */
const ARTWORK_STEM_OF_LABEL = new Map(
	Object.values(LANGUAGE_DATA).flatMap((lang) =>
		lang.groups.flatMap((group) =>
			group.animals.map(
				(animal) =>
					[animal.label, animal.svg.replace(/\.svg$/i, '')] as const
			)
		)
	)
);

/**
 * The animal as the username spells it. A label the slug cannot spell
 * (Cyrillic: "Ласточка") would vanish and leave a name without an animal,
 * so every surface would draw one derived from the id instead (#1849). The
 * artwork's own stem ("swallow") is what `animalFileOfAskerName` reads for
 * such scripts. It comes from the label, never from the avatar, which a
 * typed User-ID can change.
 */
const animalWordOf = (identity: Pseudonym): string | undefined => {
	const label = identity.animalLabel;
	if (!label || slugify(label)) return label;
	return ARTWORK_STEM_OF_LABEL.get(label) ?? label;
};

/**
 * Cyrillic → Latin, for the given name in the User-ID only (Frank, 14 Dec):
 * "Женя" stays as typed in the optional display name, while the User-ID
 * carries "zhenya" plus the number, so it stays Latin and unique. Russian
 * spelling, plus the Ukrainian letters (і, ї, є, ґ).
 */
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
	а: 'a',
	б: 'b',
	в: 'v',
	г: 'g',
	ґ: 'g',
	д: 'd',
	е: 'e',
	ё: 'yo',
	є: 'ye',
	ж: 'zh',
	з: 'z',
	и: 'i',
	і: 'i',
	ї: 'yi',
	й: 'y',
	к: 'k',
	л: 'l',
	м: 'm',
	н: 'n',
	о: 'o',
	п: 'p',
	р: 'r',
	с: 's',
	т: 't',
	у: 'u',
	ф: 'f',
	х: 'kh',
	ц: 'ts',
	ч: 'ch',
	ш: 'sh',
	щ: 'shch',
	ъ: '',
	ы: 'y',
	ь: '',
	э: 'e',
	ю: 'yu',
	я: 'ya'
};

const latinGivenName = (name: string): string =>
	name.replace(/[\u0400-\u04ff]/g, (char) => {
		const lower = char.toLowerCase();
		return CYRILLIC_TO_LATIN[lower] ?? lower;
	});

const usernameBase = (identity: Pseudonym): string => {
	// The geometry set names colour + shape (ORISO-Admin#1527): "blau_kreis".
	// Geometry: colour + shape ("blau_kreis"); persons: colour + given name.
	const words = identity.usernameWords?.length
		? identity.usernameWords.map(latinGivenName)
		: [animalWordOf(identity), latinGivenName(identity.name ?? '')];
	const fromParts = slugify(words.filter(Boolean).join(' '));
	const base = fromParts || slugify(identity.displayName) || 'oriso';
	// "_" plus the always four-digit suffix.
	const maxBaseLength = USERNAME_MAX_LENGTH - 5;

	// Truncate to the budget, then drop any trailing underscore the cut may have
	// left so we never emit "..._" before the numeric suffix.
	return base.slice(0, maxBaseLength).replace(/_+$/, '') || 'oriso';
};
