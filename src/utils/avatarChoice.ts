import { ALL_ANIMAL_FILES, type Avatar } from './pseudonymGenerator';
import { askerAvatarOf } from './askerName';
import {
	activeCounsellorAvatarSet,
	allAvatarFiles,
	avatarFilesOfSet,
	RETIRED_GEOMETRY_FILES,
	type AvatarSetId
} from './avatarSets';

/** The id the backend and Admin store: the lower-case file stem, e.g. `magpie`. */
export const avatarIdOfFile = (file: string): string =>
	file.replace(/\.svg$/i, '').toLowerCase();

/**
 * The app's file for a stored id, or null when the app ships no such drawing.
 * Any set's drawing resolves (ORISO-Admin#1527): a person keeps the picture
 * they were given even after an admin switched the set.
 */
export const avatarFileOfId = (id?: string | null): string | null =>
	(id &&
		allAvatarFiles().find(
			(file) => avatarIdOfFile(file) === id.toLowerCase()
		)) ||
	null;

/** Admin's counsellor motif set (#1046) is the app's animals without the crane. */
export const COUNSELLOR_MOTIF_FILES = ALL_ANIMAL_FILES.filter(
	(file) => avatarIdOfFile(file) !== 'crane'
);

/**
 * The motifs a counsellor may pick under the admin-chosen set
 * (ORISO-Admin#1527). Animals keep the Admin motif set; initials offer none.
 */
export const counsellorMotifFilesOf = (set: AvatarSetId): readonly string[] =>
	set === 'animals' ? COUNSELLOR_MOTIF_FILES : avatarFilesOfSet(set);

/**
 * The drawings a picker shows: those on offer, plus the person's own current
 * picture when it is a retired one, so their profile shows what they have.
 */
export const withOwnRetiredFile = (
	offered: readonly string[],
	own?: string | null
): readonly string[] =>
	own && RETIRED_GEOMETRY_FILES.includes(own) ? [own, ...offered] : offered;

export interface AvatarIdentity {
	avatarKind?: string | null;
	avatarId?: string | null;
}

export type AvatarChoice =
	| { kind: 'animal'; file: string }
	| { kind: 'motif'; file: string }
	| { kind: 'initials' };

/** Resolve stored avatar metadata once for own and recipient surfaces. */
export const chosenAvatarOf = (
	identity?: AvatarIdentity | null
): AvatarChoice | null => {
	if (identity?.avatarKind === 'INITIALS') return { kind: 'initials' };
	if (identity?.avatarKind === 'ICON') {
		const file = avatarFileOfId(identity.avatarId);
		return file ? { kind: 'motif', file } : { kind: 'initials' };
	}
	if (identity?.avatarKind) return null;
	const file = avatarFileOfId(identity?.avatarId);
	return file ? { kind: 'animal', file } : null;
};

/**
 * Counsellors always render on the Träger's raw brand pair (Figma: counsellor
 * circle is the primary colour). A pick becomes a motif, anything else initials,
 * so the derived animal palette is reserved for advice seekers.
 */
export const counsellorChoiceOf = (
	choice?: AvatarChoice | null,
	set: AvatarSetId = activeCounsellorAvatarSet()
): Exclude<AvatarChoice, { kind: 'animal' }> => {
	if (choice?.kind === 'initials') return choice;
	// ORISO-Admin#1527: a motif outside the admin-chosen set is shown as
	// initials until the counsellor picks again in their profile. The stored
	// pick is kept, so switching the set back brings it back. A retired
	// geometry drawing they already have still belongs to its set.
	if (
		(choice?.kind === 'motif' || choice?.kind === 'animal') &&
		(counsellorMotifFilesOf(set).includes(choice.file) ||
			(set === 'geometry' &&
				RETIRED_GEOMETRY_FILES.includes(choice.file)))
	)
		return { kind: 'motif', file: choice.file };
	return { kind: 'initials' };
};

/**
 * The one rule for any person (Frank, 2026-12-01): a counsellor (or other
 * staff) who never chose shows their initials; only advice seekers fall back
 * to the animal derived from their id. A counsellor's pick goes through the
 * admin-chosen counsellor set (ORISO-Admin#1527).
 */
export const personAvatarChoiceOf = (
	identity: AvatarIdentity | null | undefined,
	isCounsellor: boolean
): AvatarChoice | null =>
	isCounsellor
		? counsellorChoiceOf(chosenAvatarOf(identity))
		: chosenAvatarOf(identity);

/**
 * An advice seeker's own animal: the stored pick, on the palette derived from
 * `seed` as everywhere else. Without a usable pick, the animal the username
 * names (ADR "One name for the advice seeker"), and only for a legacy name
 * without one, the animal derived from the id.
 * FE#2209: a surface that derives the animal from the id alone shows a
 * different animal than the one the person chose.
 */
export const ownAskerAvatar = (
	seed: string,
	identity?: AvatarIdentity | null,
	username?: string | null
): Avatar =>
	askerAvatarOf({ seed, username, choice: chosenAvatarOf(identity) });
