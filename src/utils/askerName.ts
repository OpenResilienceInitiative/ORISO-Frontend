/**
 * An advice seeker's ONE name, and the animal read from it.
 *
 * Decision (Frank, product owner, 1 Dec 2026; ADR in docs/adr): the generated
 * username IS the advice seeker's name — `wolf_sandy_6095` in the chat, the
 * session list, the call and everywhere else. There is no second "animal
 * name". The animal avatar is read FROM that name (`wolf_…` → wolf), never
 * generated beside it and never shown as a name of its own.
 *
 * Before this module the two came from different places: the registration
 * generated an animal for the preview and threw it away, every later surface
 * derived an unrelated animal from a hash of the user id, and the call named
 * the advice seeker after that hashed animal ("Yak"). Every asker surface now
 * asks this module instead.
 */
import { decodeUsernameSafely } from './encryptionHelpers';
import { LANGUAGE_DATA } from './anonName/data';
import { type Avatar, generateAvatarForUser } from './pseudonymGenerator';
import type { AvatarChoice } from './avatarChoice';

/* German spells its umlauts out when it cannot draw the dots: Löwe becomes
   loewe, not lowe (Frank, 2026-09-10). This map runs BEFORE the diacritic
   strip, which then only catches the rest (é, ñ, å). */
const UMLAUTS = {
	ä: 'ae',
	ö: 'oe',
	ü: 'ue',
	Ä: 'ae',
	Ö: 'oe',
	Ü: 'ue',
	ß: 'ss'
} as const satisfies Record<string, string>;
const UMLAUT_SPELLING = new Map<string, string>(Object.entries(UMLAUTS));

/** Slugify a name fragment the way the username generator writes it. */
export const slugifyNameFragment = (value: string): string =>
	value
		.replace(/[äöüÄÖÜß]/g, (char) => UMLAUT_SPELLING.get(char) ?? char)
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.replace(/_{2,}/g, '_');

/**
 * Every spelling an animal can start a username with → its artwork: the
 * slugged label in each language, plus the artwork's own stem (which covers
 * scripts the slug cannot spell, e.g. Cyrillic). Longest first, so
 * `guinea_pig_…` is not read as something shorter.
 */
const ANIMAL_PREFIXES: ReadonlyArray<readonly [string, string]> = (() => {
	const prefixes = new Map<string, string>();
	for (const lang of Object.values(LANGUAGE_DATA)) {
		for (const group of lang.groups) {
			for (const animal of group.animals) {
				const stem = slugifyNameFragment(
					animal.svg.replace(/\.svg$/i, '')
				);
				for (const key of [slugifyNameFragment(animal.label), stem]) {
					if (key && !prefixes.has(key))
						prefixes.set(key, animal.svg);
				}
			}
		}
	}
	return [...prefixes.entries()].sort((a, b) => b[0].length - a[0].length);
})();

/** A control character or the replacement character: bytes, not text. */
const isNotText = (char: string): boolean => {
	const code = char.codePointAt(0) ?? 0;
	return code < 0x20 || code === 0x7f || code === 0xfffd;
};

/** The username as people read it: decoded, or '' for a login handle. */
export const askerNameOf = (raw?: string | null): string => {
	const value = decodeUsernameSafely((raw ?? '').trim()).trim();
	// A Matrix id or a mail address is an account handle, not a name; so is
	// an enc. value that did not decode, or bytes that are not text.
	if (
		!value ||
		value.includes('@') ||
		/_at_/i.test(value) ||
		/^enc\./i.test(value) ||
		[...value].some(isNotText)
	)
		return '';
	return value;
};

/** The artwork of the animal a username starts with, if it starts with one. */
export const animalFileOfAskerName = (
	raw?: string | null
): string | undefined => {
	const slug = slugifyNameFragment(askerNameOf(raw));
	if (!slug) return undefined;
	const hit = ANIMAL_PREFIXES.find(
		([prefix]) => slug === prefix || slug.startsWith(`${prefix}_`)
	);
	return hit?.[1];
};

/**
 * The identity with the animal the username names: for a User-ID the person
 * typed or one the generator suggested. A name that names no animal keeps
 * the current one; the same identity object comes back when nothing changes.
 */
export const withAnimalOfName = <T extends { avatar: Avatar }>(
	identity: T,
	username: string
): T => {
	const file = animalFileOfAskerName(username);
	if (!file || file === identity.avatar.file) return identity;
	return { ...identity, avatar: { ...identity.avatar, file } };
};

export interface AskerAvatarSource {
	/** The id the circle's colours are derived from (the Matrix id in practice). */
	seed: string;
	/** The advice seeker's one name. */
	username?: string | null;
	/** An animal the person picked in their profile (#1240), if any. */
	choice?: AvatarChoice | null;
}

/**
 * An advice seeker's avatar: the colours derived from `seed`, and the animal
 * of a profile pick, else the animal the username names, else (legacy names
 * without an animal) the one derived from `seed`.
 */
export const askerAvatarOf = ({
	seed,
	username,
	choice
}: AskerAvatarSource): Avatar => {
	const derived = generateAvatarForUser(seed);
	const file =
		(choice?.kind === 'animal' ? choice.file : undefined) ??
		animalFileOfAskerName(username);
	return file ? { ...derived, file } : derived;
};
