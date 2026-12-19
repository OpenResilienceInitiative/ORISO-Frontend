/**
 * The advice seeker's picture under the admin-chosen set (ORISO-Admin#1527,
 * slice 5, Frank 19 Dec 2026, "Variante 1").
 *
 * The User-ID stays animal + given name + number everywhere: only animals
 * have a word that leads to their drawing. Under the geometry or persons set
 * the picture is drawn from that set instead, and stored on the account
 * (`avatarId`) right after registration, because nothing in the name could
 * bring it back. Every surface already shows a stored pick before the animal
 * the name names (`askerAvatarOf`, `ownCallIdentity`).
 *
 * Without this, the set choice in Admin does nothing for advice seekers: the
 * registration rolls an animal and every view reads that animal from the
 * User-ID.
 */
import {
	generatePseudonym,
	recolourAvatar,
	regeneratePseudonym,
	type Avatar,
	type Pseudonym
} from './pseudonymGenerator';
import { animalFileOfAskerName, withAnimalOfName } from './askerName';
import { toRegistrationUsername } from '../components/registration/accountData/registrationUsername';
import { avatarIdOfFile } from './avatarChoice';
import {
	activeAskerAvatarSet,
	avatarFilesOfSet,
	avatarSetOfFile,
	type AskerAvatarSetId
} from './avatarSets';

const randomOf = (files: readonly string[]): string =>
	files[Math.floor(Math.random() * files.length)];

/** The identity with a picture of `set`; under animals it is left as rolled. */
const inSet = <T extends { avatar: Avatar }>(
	identity: T,
	set: AskerAvatarSetId
): T => {
	const files = avatarFilesOfSet(set);
	if (set === 'animals' || files.includes(identity.avatar.file))
		return identity;
	return {
		...identity,
		avatar: { ...identity.avatar, file: randomOf(files) }
	};
};

/** A fresh identity for registration or a guest: animal User-ID, picture of the set. */
export const newAskerIdentity = (
	lang: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Pseudonym => inSet(generatePseudonym(lang), set);

/** "New User-ID": a new name, and a new picture of the set with it. */
export const nextAskerIdentity = (
	current: Pseudonym | undefined,
	lang: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Pseudonym => inSet(regeneratePseudonym(current, lang), set);

/**
 * A draft restored from before the admin switched the set: the same name,
 * with a picture of the current set.
 */
export const askerIdentityInSet = (
	identity: Pseudonym,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Pseudonym => {
	if (
		set !== 'animals' ||
		avatarSetOfFile(identity.avatar.file) === 'animals'
	)
		return inSet(identity, set);
	// Back to animals: the picture is the animal the User-ID names again
	// (ADR "One name for the advice seeker"), never a shape or a person.
	const file =
		animalFileOfAskerName(toRegistrationUsername(identity)) ??
		generatePseudonym().avatar.file;
	return { ...identity, avatar: { ...identity.avatar, file } };
};

/**
 * "Avatar": under animals new colours for the animal the User-ID names (ADR
 * "One name for the advice seeker"); under any other set another picture of
 * that set, since the name does not decide it.
 */
export const nextAskerPicture = (
	avatar: Avatar,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Avatar => {
	const recoloured = recolourAvatar(avatar);
	if (set === 'animals') return recoloured;
	const others = avatarFilesOfSet(set).filter((file) => file !== avatar.file);
	return others.length
		? { ...recoloured, file: randomOf(others) }
		: recoloured;
};

/** A typed User-ID draws the animal it names, but only where the picture is the animal. */
export const withTypedAskerName = <T extends { avatar: Avatar }>(
	identity: T,
	typed: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): T => (set === 'animals' ? withAnimalOfName(identity, typed) : identity);

/**
 * The avatar id to store: a picture of the geometry or persons set, which
 * no User-ID can name, while that set is the active one. Null under the
 * animals set, for an animal, and for anything the app does not ship.
 */
export const askerPictureToStore = (
	avatar: Avatar | undefined,
	activeSet: AskerAvatarSetId = activeAskerAvatarSet()
): string | null => {
	if (!avatar?.file || activeSet === 'animals') return null;
	// Animals keep their behaviour before the sets: every view reads the
	// animal from the User-ID, and nothing is stored for them here.
	const set = avatarSetOfFile(avatar.file);
	if (!set || set === 'animals') return null;
	return avatarIdOfFile(avatar.file);
};

/** How long a fresh account waits for its picture to be saved. */
export const ASKER_PICTURE_SAVE_WAIT_MS = 5_000;

/**
 * Store the picture on the account that was just created. Best-effort and
 * bounded (FE#2209): without it the account shows the animal its name names,
 * which is no reason to keep anybody out of the app, and a stalled request
 * must not hold the person on the form. A save that lands later still counts.
 */
/** Stores an avatar id on the signed-in account. */
export type SaveAskerPicture = (avatarId: string) => Promise<void>;

export const keepAskerPicture = async (
	save: SaveAskerPicture,
	avatarId: string | null | undefined,
	waitMs: number = ASKER_PICTURE_SAVE_WAIT_MS
): Promise<void> => {
	if (!avatarId) return;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			save(avatarId),
			new Promise<void>((resolve) => {
				timer = setTimeout(resolve, waitMs);
			})
		]);
	} catch {
		// The animal the User-ID names stays; the person still gets in.
	} finally {
		clearTimeout(timer);
	}
};
