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
import { askerNameOf } from './askerHandle';
import { LANGUAGE_DATA } from './anonName/data';
import { activeAskerAvatarSet, avatarFilesOfSet } from './avatarSets';
import { type Avatar, generateAvatarForUser } from './pseudonymGenerator';
import type { AvatarChoice } from './avatarChoice';
import {
	geometryAvatarColours,
	figureStemOfFile,
	geometryFilesOfFigure,
	geometryOfAskerName,
	personsOfAskerName
} from './anonName/setNames';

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

export { askerNameOf };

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
 * An advice seeker's avatar: the colours derived from `seed` (or, for a
 * geometry name, the colour it names), and the picture of a profile pick,
 * else the animal or shape the username names, else (legacy names without
 * either) the one derived from `seed`.
 */
export const askerAvatarOf = ({
	seed,
	username,
	choice
}: AskerAvatarSource): Avatar => {
	const file =
		storedFileFor(username, choice) ??
		animalFileOfAskerName(username) ??
		geometryFileOfAskerName(username) ??
		personsFileOfAskerName(username, seed);
	const derived = {
		...generateAvatarForUser(seed),
		...namedColoursOfAskerName(username, file)
	};
	return file ? { ...derived, file } : derived;
};

/**
 * The colours a geometry User-ID names ("blau_kreis_4821" → blue), so every
 * view draws the circle on the colour the name says (ORISO-Admin#1527).
 * Nothing for any other name: those keep the colours derived from the id.
 */
export const geometryColoursOfAskerName = (
	raw?: string | null
): Pick<Avatar, 'bg' | 'iconColor'> | undefined => {
	const named = geometryOfAskerName(askerNameOf(raw));
	return named ? geometryAvatarColours(named.colour) : undefined;
};

/**
 * The stored pick, where it may decide the picture: for a colour + shape
 * name only a drawing of that shape (the name decides the shape, the pick
 * only the variant), so no view shows a square for "blau_kreis_4821".
 */
export const storedFileFor = (
	username: string | null | undefined,
	choice: AvatarChoice | null | undefined
): string | undefined => {
	if (choice?.kind !== 'animal') return undefined;
	const named = geometryOfAskerName(askerNameOf(username));
	if (!named) return choice.file;
	// A picked animal stays: only a shape of another figure gives way to the
	// one the name says (an older typed ID like `blue_star_1234`, #3104).
	if (figureStemOfFile(choice.file) === undefined) return choice.file;
	return figureStemOfFile(choice.file) === named.figure.stem
		? choice.file
		: undefined;
};

/**
 * A person for a persons name ("blau_mika_4821") whose pick was never saved,
 * under the persons set only: the same person for the same id everywhere.
 * Under any other set a typed ID that merely looks like one keeps its animal.
 */
export const personsFileOfAskerName = (
	raw: string | null | undefined,
	seed: string
): string | undefined => {
	if (activeAskerAvatarSet() !== 'persons') return undefined;
	if (!personsOfAskerName(askerNameOf(raw))) return undefined;
	const people = avatarFilesOfSet('persons');
	let hash = 0;
	for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return people[hash % people.length];
};

/**
 * The colours a set name says: colour + shape for any picture, colour +
 * given name ("blau_mika_4821") only on a person, so an animal or a typed
 * name that happens to start with a colour word keeps its own colours.
 */
export const namedColoursOfAskerName = (
	raw: string | null | undefined,
	file: string | undefined
): Pick<Avatar, 'bg' | 'iconColor'> | undefined => {
	const geometry = geometryColoursOfAskerName(raw);
	if (geometry || !file?.startsWith('person-')) return geometry;
	const person = personsOfAskerName(askerNameOf(raw));
	return person ? geometryAvatarColours(person.colour) : undefined;
};

/** The first drawing of the shape a geometry User-ID names; a stored pick refines it. */
export const geometryFileOfAskerName = (
	raw?: string | null
): string | undefined => {
	const named = geometryOfAskerName(askerNameOf(raw));
	return named ? geometryFilesOfFigure(named.figure.stem)[0] : undefined;
};
