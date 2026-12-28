/**
 * What the call is told about a person, and who decides it.
 *
 * The handoff's first rule is that identity in the call is inherited, never
 * derived: the same animal, the same circle colour and the same ink a person
 * carries everywhere else in ORISO. The call surface gets no vote.
 *
 *   "Du musst einfach die Icons, wie sie sind, reinladen. Das heisst, nicht
 *    du definierst die im Call. Du bist da immer quasi der, der das erbt."
 *
 * The fork cannot work this out for itself. The animal is a stored choice
 * (`avatarKind` / `avatarId`, from the userservice), the colours for an
 * advice seeker come from the user id through the anonymous-name engine, and
 * a counsellor's are the Träger's configured brand, taken raw and the same
 * in every mode (`utils/avatarColours.ts`). None of that is visible from
 * inside the iframe.
 *
 * So ORISO publishes it. One small ENCRYPTED TIMELINE EVENT per person per
 * room, sent by that person's own client and read by everybody, keyed on the
 * other side by its sender. Not room state, which was the second plan: state
 * events are not encrypted even in an encrypted room, so an identity in state
 * is a record the homeserver and every server it federates to can read — on
 * this platform, which advice seeker chose which animal. Not the MatrixRTC
 * membership either, which was the first plan and does not work:
 * `MembershipManager.makeMyMembership` in matrix-js-sdk is `protected` and
 * builds its content from a fixed literal, and `joinRoomSession` constructs
 * the manager itself, so there is no hook for an extra field short of
 * patching the SDK.
 *
 * This module is the pure half: one function from what ORISO knows to what
 * travels. The sending lives next door.
 */
import {
	type AvatarChoice,
	chosenAvatarOf,
	counsellorChoiceOf
} from '../../utils/avatarChoice';
import { generateAvatarForUser } from '../../utils/pseudonymGenerator';
import { counsellorInitials } from '../../utils/counsellorAvatar';
import {
	type CounsellorAvatarColours,
	DEFAULT_COUNSELLOR_AVATAR_COLOURS
} from '../../utils/avatarColours';
import { LANGUAGE_DATA } from '../../utils/anonName/data';
import { isLegacyGuestLoginLabel } from '../../utils/anonymousChatDisplayName';
import {
	animalFileOfAskerName,
	askerNameOf,
	geometryColoursOfAskerName,
	geometryFileOfAskerName,
	namedColoursOfAskerName,
	personsFileOfAskerName,
	storedFileFor
} from '../../utils/askerName';

/** The timeline event that carries it. Mirrored in the fork. */
export const CALL_IDENTITY_EVENT_TYPE = 'org.oriso.call.identity';

export interface CallIdentity {
	/** `animal` and `motif` carry artwork; `initials` carries letters. */
	kind: 'animal' | 'motif' | 'initials';
	/** The artwork's file name, e.g. `fox.svg`. Absent for initials. */
	file?: string;
	/** The circle's colour, as a hex literal. */
	bg: string;
	/** The colour the artwork is painted in, as a hex literal. */
	ink: string;
	/** One or two letters, for the initials kind. */
	initials?: string;
	/**
	 * What this person is CALLED, by the name the chat already uses.
	 *
	 * Inherited for the same reason the animal is, and for a reason of its
	 * own: the call has no other source for a name. Element Call reads
	 * `RoomMember.name`, matrix-js-sdk answers that with the user id for a
	 * profile that has none, and an ORISO account has none — the pseudonym
	 * lives in the userservice and is never written to the homeserver. So
	 * every tile in the live walkthrough of 22 October was labelled
	 * `@cyrus:oriso.org`.
	 *
	 * Writing it to the Matrix profile instead would have been the smaller
	 * change and the wrong one: a profile display name is server-visible and
	 * federates, so it would publish the pseudonym permanently in order to
	 * close the leak temporarily. This event is already encrypted and already
	 * carries exactly this kind of fact.
	 *
	 * Composed by `formatMessagePersonName` with NO legal name supplied —
	 * ADR-002 §2 and `resolveIncomingConsultantNameForAsker`: a counsellor's
	 * real name is staff data, and the advice seeker is in this call.
	 *
	 * A counsellor without a public display name is called by their role,
	 * never by their login name (call design S1): Element Call otherwise
	 * falls back to the local part of the Matrix id, which on dev read
	 * `krusty.clown_at_openresilience.cc`.
	 *
	 * An advice seeker is called by their ONE name, the generated username
	 * the chat shows (`wolf_sandy_6095`), never by the animal on its own
	 * (Frank, 1 Dec 2026, ADR "One name for the advice seeker"). The animal
	 * label remains only for a legacy account with no usable username.
	 */
	name?: string;
	/**
	 * Which side of the counselling this person is on (call design S1).
	 *
	 * Lets the call label a counsellor by role and an advice seeker as
	 * anonymous without ever reading a username. The fork ignores fields it
	 * does not know, so an older call keeps working.
	 */
	role?: CallIdentityRole;
}

export type CallIdentityRole = 'counsellor' | 'asker';

/** What a counsellor without a public display name is called in the call. */
export const DEFAULT_COUNSELLOR_ROLE_NAME = 'Beratung';

export interface IdentitySource {
	/** The id the palette is derived from — the Matrix user id in practice. */
	userId: string;
	/** Stored avatar metadata, plus whatever the initials are built from. */
	userData: Parameters<typeof chosenAvatarOf>[0] & {
		displayName?: string;
		firstName?: string;
		lastName?: string;
		userName?: string;
	};
	isConsultant: boolean;
	/**
	 * A counsellor's avatar pair: the Träger's raw brand as the app paints it
	 * (`counsellorAvatarColoursFrom`), never the per-mode `--m3-primary`.
	 * Defaults to ORISO's compiled pair.
	 */
	counsellorColours?: CounsellorAvatarColours;
	/** The role name for a counsellor without a public name; defaults to "Beratung". */
	counsellorRoleName?: string;
}

/**
 * A value that is an account handle rather than a name: a Matrix id, an
 * e-mail address, its `_at_` Matrix spelling, an encoded anonymous name or
 * a historical guest login. None of these may reach a tile. Label filter
 * only — it never decides who is a guest (ORISO-Frontend#2347).
 */
const LOGIN_LIKE = /@|_at_|^enc\./i;

/** The public display name, or '' when there is none worth showing. */
export const cleanCallDisplayName = (raw?: string | null): string => {
	const value = (raw ?? '').replace(/\s+/g, ' ').trim();
	if (!value || LOGIN_LIKE.test(value) || isLegacyGuestLoginLabel(value))
		return '';
	return value;
};

/** `fox.svg` → `Fuchs`, from the German word table the pseudonyms come from. */
const GERMAN_ANIMAL_LABELS: ReadonlyMap<string, string> = new Map(
	(LANGUAGE_DATA.de?.groups ?? [])
		.flatMap((group) => group.animals)
		.map((animal) => [animal.svg, animal.label] as const)
);

/** The animal's name for an artwork file; '' when the file is unknown. */
export const animalNameOf = (file: string | undefined): string =>
	(file && GERMAN_ANIMAL_LABELS.get(file)) || '';

/**
 * One person's identity, composed exactly as the chat composes it.
 *
 * The three branches mirror `UserAvatar` and `CounsellorAvatar`: a
 * counsellor's pick becomes a motif on the raw brand pair, a counsellor
 * without a pick becomes initials on the same pair, and an advice seeker gets
 * their animal on the palette colour their user id derives. A seeker who
 * picked an animal keeps the derived colours and only swaps the file —
 * `UserAvatar` does the same, and it matters: the colour is what makes the
 * same person recognisable across screens.
 *
 * Pure. The counsellor pair is passed in, already raw: the per-mode
 * `--m3-primary` depends on the sender's scheme and contrast, and an avatar
 * must look the same to everybody in the call (Frank, 2026-12-01).
 */
export function ownCallIdentity({
	userId,
	userData,
	isConsultant,
	counsellorColours = DEFAULT_COUNSELLOR_AVATAR_COLOURS,
	counsellorRoleName
}: IdentitySource): CallIdentity {
	const stored = chosenAvatarOf(userData);
	const choice: AvatarChoice | null = isConsultant
		? counsellorChoiceOf(stored)
		: stored;

	/*
	 * The published name, and only the published name: never the legal
	 * name (ADR-002 §2, the advice seeker is in this call).
	 */
	/*
	 * Call design S1: the login name is no longer a fallback. It used to be
	 * the second argument here, and a counsellor without a public name went
	 * into the call as `krusty.clown_at_openresilience.cc`. Now the public
	 * name is the only name taken from a counsellor's profile; without one
	 * a counsellor is called by their role.
	 *
	 * An advice seeker's username is not a login name in that sense: it is
	 * the generated pseudonym, and it is the name the chat shows. So the
	 * asker is called exactly that (Frank, 1 Dec 2026). Mail-like and
	 * Matrix-id values are still refused by `askerNameOf`.
	 */
	const publicName = cleanCallDisplayName(userData.displayName);
	const role: CallIdentityRole = isConsultant ? 'counsellor' : 'asker';
	const counsellorName = (): { name?: string; role: CallIdentityRole } => ({
		name:
			publicName ||
			cleanCallDisplayName(counsellorRoleName) ||
			DEFAULT_COUNSELLOR_ROLE_NAME,
		role
	});
	const askerName = (
		file: string | undefined
	): { name?: string; role: CallIdentityRole } => {
		const name =
			publicName || askerNameOf(userData.userName) || animalNameOf(file);
		return name ? { name, role } : { role };
	};

	const nameFor = (file: string | undefined) =>
		isConsultant ? counsellorName() : askerName(file);

	const derived = isConsultant
		? generateAvatarForUser(userId)
		: {
				...generateAvatarForUser(userId),
				...geometryColoursOfAskerName(userData.userName)
			};

	if (choice?.kind === 'motif')
		return {
			kind: 'motif',
			file: choice.file,
			bg: counsellorColours.bg,
			ink: counsellorColours.ink,
			...nameFor(choice.file)
		};

	if (choice?.kind === 'initials')
		return {
			kind: 'initials',
			bg: counsellorColours.bg,
			ink: counsellorColours.ink,
			initials: counsellorInitials({
				displayName: userData.displayName,
				firstName: userData.firstName,
				lastName: userData.lastName,
				username: userData.userName
			}),
			...nameFor(undefined)
		};

	// The animal the username names; the hash-derived one only for a legacy
	// name that names none (ADR "One name for the advice seeker").
	const file =
		storedFileFor(userData.userName, choice) ??
		animalFileOfAskerName(userData.userName) ??
		geometryFileOfAskerName(userData.userName) ??
		personsFileOfAskerName(userData.userName, userId) ??
		derived.file;
	// A persons name ("blau_mika_4821") colours its person (ORISO-Admin#1527).
	const named = isConsultant
		? undefined
		: namedColoursOfAskerName(userData.userName, file);
	return {
		kind: 'animal',
		file,
		bg: named?.bg ?? derived.bg,
		ink: named?.iconColor ?? derived.iconColor,
		...nameFor(file)
	};
}

/** True when two records say the same thing, so an unchanged one is not resent. */
export function sameCallIdentity(
	a: CallIdentity | null | undefined,
	b: CallIdentity | null | undefined
): boolean {
	if (!a || !b) return a === b;
	return (
		a.kind === b.kind &&
		a.file === b.file &&
		a.bg === b.bg &&
		a.ink === b.ink &&
		a.initials === b.initials &&
		// Without this a renamed person kept the old tag for the rest of the
		// call: the publisher skips an identity it considers unchanged.
		a.name === b.name
	);
}
