/**
 * The advice seeker's picture under the admin-chosen set (ORISO-Admin#1527,
 * slice 5, Frank 19 Dec 2026, "Variante 1").
 *
 * Under the animal and persons sets the User-ID is animal + given name +
 * number. Under the geometry set it is colour + shape + number (Frank,
 * 23 Dec 2026: "wie Admin Vorschau", `anonName/setNames`): the name decides
 * the colour and the shape, and only the drawing's variant is stored.
 * Under the geometry or persons set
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
import {
	generateGeometryPseudonym,
	generatePersonsPseudonym,
	geometryAvatarColours,
	personsOfAskerName,
	geometryFilesOfFigure,
	geometryOfAskerName,
	figureStemOfFile,
	offeredFilesOfFigure
} from './anonName/setNames';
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

/** Whether an identity is named colour + shape (the geometry set). */
/**
 * The set a name belongs to: colour + shape (geometry), colour + given name
 * (persons) or animal + given name (animals).
 */
export const namingSetOf = (identity: Pseudonym): AskerAvatarSetId => {
	if (!identity.usernameWords?.length) return 'animals';
	return identity.name ? 'persons' : 'geometry';
};

const generateInSet = (set: 'geometry' | 'persons', lang: string): Pseudonym =>
	set === 'geometry'
		? generateGeometryPseudonym(lang)
		: generatePersonsPseudonym(lang);

/** A fresh identity for registration or a guest, named and drawn for the set. */
export const newAskerIdentity = (
	lang: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Pseudonym =>
	set === 'animals' ? generatePseudonym(lang) : generateInSet(set, lang);

/** "New User-ID": a new name, and a new picture of the set with it. */
export const nextAskerIdentity = (
	current: Pseudonym | undefined,
	lang: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Pseudonym => {
	if (set === 'animals')
		return inSet(regeneratePseudonym(current, lang), set);
	let next = generateInSet(set, lang);
	for (let i = 0; i < 8 && next.displayName === current?.displayName; i++)
		next = generateInSet(set, lang);
	return next;
};

/**
 * A draft restored from before the admin switched the set: the same name,
 * with a picture of the current set.
 */
export const askerIdentityInSet = (
	identity: Pseudonym,
	set: AskerAvatarSetId = activeAskerAvatarSet(),
	lang = 'de'
): Pseudonym => {
	// A colour + shape or colour + given name is never taken back to an
	// animal: every view draws it under any set, and sign-in or a remount
	// drops the tenant for a moment, which reads as animals. Under geometry
	// or persons any other name becomes one of that set.
	const named = namingSetOf(identity);
	if (set !== 'animals')
		return named === set ? inSet(identity, set) : generateInSet(set, lang);
	if (named !== 'animals') return identity;
	if (avatarSetOfFile(identity.avatar.file) === 'animals') return identity;
	// Back to animals: the picture is the animal the User-ID names again
	// (ADR "One name for the advice seeker"), never a shape or a person.
	const file =
		animalFileOfAskerName(toRegistrationUsername(identity)) ??
		generatePseudonym().avatar.file;
	return { ...identity, avatar: { ...identity.avatar, file } };
};

/**
 * "Avatar": under animals new colours for the animal the User-ID names (ADR
 * "One name for the advice seeker"); under geometry another drawing of the
 * same shape in the same colour, since the name decides both; under persons
 * another person, since the name does not decide it.
 */
export const nextAskerPicture = (
	avatar: Avatar,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): Avatar => {
	const others = (files: readonly string[]) =>
		files.filter((file) => file !== avatar.file);
	// A shape: colour and shape are in the name, under any set; only the
	// variant may change.
	const stem = figureStemOfFile(avatar.file);
	if (stem) {
		const variants = others(offeredFilesOfFigure(stem));
		return variants.length
			? { ...avatar, file: randomOf(variants) }
			: avatar;
	}
	// A person, or any picture under persons or geometry: the colour stays
	// (it is in the name), the drawing comes from that set.
	const pictureSet =
		avatarSetOfFile(avatar.file) === 'persons' ? 'persons' : set;
	if (pictureSet === 'animals') return recolourAvatar(avatar);
	const pick = others(avatarFilesOfSet(pictureSet));
	return pick.length ? { ...avatar, file: randomOf(pick) } : avatar;
};

/**
 * Whether "Avatar" can show another picture. Under geometry it changes only
 * the variant, and some shapes (arch, heart, polygon, rectangle) have one
 * drawing and the triangle offers none; there the button is not offered.
 */
export const askerPictureCanChange = (avatar: Avatar): boolean => {
	const stem = figureStemOfFile(avatar.file);
	return stem ? offeredFilesOfFigure(stem).length > 1 : true;
};

/**
 * A typed User-ID draws what it names, so the preview matches every view
 * after registration (`askerAvatarOf`): the animal under animals, and a
 * colour + shape name its colour under every set and its shape wherever the
 * name decides the picture (geometry, or animals when it names no animal).
 * Under persons the stored person stays.
 */
export const withTypedAskerName = <T extends { avatar: Avatar }>(
	identity: T,
	typed: string,
	set: AskerAvatarSetId = activeAskerAvatarSet()
): T => {
	const named = geometryOfAskerName(typed);
	if (!named) {
		if (set === 'animals') return withAnimalOfName(identity, typed);
		const person =
			set === 'persons' ? personsOfAskerName(typed) : undefined;
		if (!person) return identity;
		const colours = geometryAvatarColours(person.colour);
		// The colour belongs to a person: an animal picture becomes one, so no
		// later "Avatar" under a fallback can recolour it as an animal.
		const file =
			avatarSetOfFile(identity.avatar.file) === 'persons'
				? identity.avatar.file
				: randomOf(avatarFilesOfSet('persons'));
		return colours.bg === identity.avatar.bg &&
			file === identity.avatar.file
			? identity
			: { ...identity, avatar: { ...identity.avatar, file, ...colours } };
	}
	const colours = geometryAvatarColours(named.colour);
	// Every view draws the shape the name says, so the preview does too.
	const keepsFile =
		figureStemOfFile(identity.avatar.file) === named.figure.stem;
	const file = keepsFile
		? identity.avatar.file
		: geometryFilesOfFigure(named.figure.stem)[0];
	if (file === identity.avatar.file && colours.bg === identity.avatar.bg)
		return identity;
	return { ...identity, avatar: { ...identity.avatar, file, ...colours } };
};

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
