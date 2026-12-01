import { ALL_ANIMAL_FILES, type Avatar } from './pseudonymGenerator';
import { askerAvatarOf } from './askerName';

/** The id the backend and Admin store: the lower-case file stem, e.g. `magpie`. */
export const avatarIdOfFile = (file: string): string =>
	file.replace(/\.svg$/i, '').toLowerCase();

/** The app's file for a stored id, or null when the app ships no such animal. */
export const avatarFileOfId = (id?: string | null): string | null =>
	(id &&
		ALL_ANIMAL_FILES.find(
			(file) => avatarIdOfFile(file) === id.toLowerCase()
		)) ||
	null;

/** Admin's counsellor motif set (#1046) is the app's animals without the crane. */
export const COUNSELLOR_MOTIF_FILES = ALL_ANIMAL_FILES.filter(
	(file) => avatarIdOfFile(file) !== 'crane'
);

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
	choice?: AvatarChoice | null
): Exclude<AvatarChoice, { kind: 'animal' }> => {
	if (choice?.kind === 'motif' || choice?.kind === 'initials') return choice;
	if (choice?.kind === 'animal' && avatarIdOfFile(choice.file) !== 'crane')
		return { kind: 'motif', file: choice.file };
	return { kind: 'initials' };
};

/**
 * The one rule for any person (Frank, 2026-12-01): a counsellor (or other
 * staff) who never chose shows their initials; only advice seekers fall back
 * to the animal derived from their id.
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
