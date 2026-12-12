import { AUTHORITIES, hasUserAuthority } from '../globalState';
import type { UserDataInterface } from '../globalState/interfaces';
import { isPublishableCounsellorName } from '../components/session/assignedConsultantLabel';
import { decodeUsernameSafely } from './encryptionHelpers';

/**
 * The neutral label per card language. The same words UserService writes
 * into new cards (`CaseHandoverService.NEUTRAL_ADVISOR_LABEL`), so old and
 * new cards read alike.
 */
const NEUTRAL_ADVISOR_LABEL = {
	de: 'Eine andere Beratungsperson',
	en: 'Another counsellor',
	fr: 'Une autre personne consultante',
	ru: 'Другой консультант',
	tr: 'Başka bir danışman',
	uk: 'Інший консультант',
	ti: 'ካልእ ኣማኻሪ'
} as const satisfies Record<string, string>;

const NEUTRAL_BY_LANGUAGE = new Map(Object.entries(NEUTRAL_ADVISOR_LABEL));

const neutralLabelFor = (language?: string | null): string =>
	NEUTRAL_BY_LANGUAGE.get((language ?? '').slice(0, 2).toLowerCase()) ??
	NEUTRAL_ADVISOR_LABEL.de;

/* Characters that end a word: space, brackets, quotes (also „“‚‘«»). */
const STOP = `\\s()\\[\\]<>"'„“”‚‘’«»`;

/* A run of text between two such characters. */
const RUN = new RegExp(`[^${STOP}]+`, 'g');

/*
 * A run longer than any login is not searched: it keeps the matching cheap
 * on a crafted notice. Keycloak usernames are at most 255 characters.
 */
const MAX_RUN_LENGTH = 512;

/* Characters a login is made of. */
const LOGIN_CHAR = '[\\w.+=/-]';

/*
 * Nothing that could be part of an e-mail address right before the token,
 * so "x@help_at_home.team" stays whole. A "/" or "=" (a link) may precede it.
 */
const TOKEN_START = '(?<![\\w@.+-])';

/*
 * A token ends only where the login ends: not before another login
 * character or "@", and not before a dot that goes on with one.
 * "x_at_y.de+tag@z.org" and "login.tag@z.org" are addresses, not logins.
 */
const TOKEN_END = '(?![\\w@+-]|\\.[\\w@+-])';

/*
 * A counsellor login inside running text: a Matrix ID ("@x_at_y.de:server",
 * the "@" included) or the Keycloak login ("x_at_y.de"). A Matrix ID is
 * masked only when it is login-shaped or a known counsellor's (see below),
 * so "@10:30" or the seeker's own ID stay. A plain e-mail address is not a
 * login: it may be the agency's contact for the seeker.
 */
const MATRIX_ID_SOURCE = `@${LOGIN_CHAR}+:[\\w-]+(?:\\.[\\w-]+)*(?::\\d+)?`;
const KEYCLOAK_LOGIN_SOURCE = `[\\w.+-]*?_at_[\\w-]+(?:\\.[\\w-]+)+`;

const escapeRegExp = (value: string) =>
	value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const startsSentence = (text: string, index: number) =>
	/(^|[.!?]\s+|\n\s*)["'„“‚‘«]?$/.test(text.slice(0, index));

const lowerFirst = (value: string) =>
	value ? value.charAt(0).toLocaleLowerCase() + value.slice(1) : value;

/**
 * One spelling of a login: decoded `enc.`, without the Matrix "@" and
 * server, `_at_` as "@", lower case. "enc.NVXW…", "@mona_at_x.de:server" and
 * "mona@x.de" all read "mona@x.de".
 */
const fullLoginIdentity = (value?: string | null): string => {
	let login = (value ?? '').trim();
	if (login.toLowerCase().startsWith('enc.')) {
		login = decodeUsernameSafely(login);
	}
	return login
		.toLowerCase()
		.replace(/^@/, '')
		.split(':')[0]
		.replace(/_at_/g, '@');
};

/** The login and its local part: a name equal to either gives the login away. */
const loginKeys = (value?: string | null): Set<string> => {
	const full = fullLoginIdentity(value);
	const keys = new Set<string>();
	if (full) keys.add(full);
	if (full.includes('@')) keys.add(full.split('@')[0]);
	return keys;
};

/**
 * The ways a login can be written in a stored notice: as stored, decoded,
 * with "@" or "_at_", and its local part.
 */
const loginSpellings = (value?: string | null): string[] => {
	const raw = (value ?? '').trim();
	if (!raw) return [];
	const full = fullLoginIdentity(raw);
	const spellings = new Set<string>([full, full.replace(/@/g, '_at_')]);
	if (!raw.toLowerCase().startsWith('enc.') && !raw.startsWith('@')) {
		spellings.add(raw);
	}
	if (full.includes('@')) spellings.add(full.split('@')[0]);
	return [...spellings].filter(
		(spelling) => spelling && !/\s/.test(spelling)
	);
};

const sharesKey = (a: Set<string>, b: Set<string>) =>
	[...a].some((key) => b.has(key));

export interface KnownCounsellor {
	username?: string | null;
	displayName?: string | null;
	matrixUserId?: string | null;
}

export interface CounsellorLoginMask {
	/** The card's (session's) language; German when unknown. */
	language?: string | null;
	/** Counsellors whose public display name may replace their login. */
	knownCounsellors?: readonly KnownCounsellor[];
}

/**
 * Whether the viewer is an advice seeker: the chat's own test
 * (`isAskerViewer`), which also covers live-chat guests.
 */
export const isAdviceSeekerViewer = (
	userData?: UserDataInterface | null
): boolean =>
	!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
	(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		hasUserAuthority(AUTHORITIES.ANONYMOUS_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('USER') ||
		(userData?.userRoles || []).includes('ANONYMOUS'));

/** The mask for one session: its language and its counsellor. */
export const counsellorLoginMaskFor = (
	session?: {
		consultant?: {
			username?: string | null;
			displayName?: string | null;
		} | null;
		item?: {
			language?: string | null;
			consultantMatrixUserId?: string | null;
		} | null;
	} | null
): CounsellorLoginMask => ({
	language: session?.item?.language,
	knownCounsellors: session?.consultant
		? [
				{
					username: session.consultant.username,
					displayName: session.consultant.displayName,
					matrixUserId: session.item?.consultantMatrixUserId
				}
			]
		: []
});

/**
 * ORISO-Frontend#2934 (Frank, 11 Dec): handover cards stored before the fix
 * name the counsellor by login. For the advice seeker the login is replaced
 * at render time: by the counsellor's public display name when the login is
 * a known counsellor's, otherwise by the neutral label in the card's
 * language. Stored messages are not changed.
 */
export const maskCounsellorLogins = (
	text: string,
	{ language, knownCounsellors = [] }: CounsellorLoginMask
): string => {
	if (!text) return text;
	const neutral = neutralLabelFor(language);
	// Every spelling of a known counsellor's login is a token as well:
	// "beraterin1", "karina.p" for "karina.p@oriso.invalid" (also encoded or
	// known only from the Matrix ID), and the literal e-mail login.
	const knownLogins = [
		...new Set(
			knownCounsellors.flatMap(({ username, matrixUserId }) =>
				[username, matrixUserId].flatMap(loginSpellings)
			)
		)
	]
		.filter((login) => login.length > 2)
		// The longest first, so "mona@x.de" wins over its local part "mona".
		.sort((a, b) => b.length - a.length)
		.map(escapeRegExp);
	const pattern = new RegExp(
		`${TOKEN_START}(?:${[
			MATRIX_ID_SOURCE,
			KEYCLOAK_LOGIN_SOURCE,
			...knownLogins
		].join('|')})${TOKEN_END}`,
		// Case-sensitive: "Berater" is a word, the login "berater" is not.
		'g'
	);
	const knownIdentities = new Set(
		knownCounsellors.flatMap(({ username, matrixUserId }) =>
			[username, matrixUserId].flatMap((login) => [...loginKeys(login)])
		)
	);

	return text.replace(RUN, (run: string, runOffset: number) =>
		run.length > MAX_RUN_LENGTH
			? run
			: run.replace(pattern, (token: string, offset: number) => {
					const identity = fullLoginIdentity(token);
					if (
						token.startsWith('@') &&
						!identity.includes('@') &&
						!knownIdentities.has(identity)
					) {
						// A Matrix ID, but neither login-shaped nor the counsellor's.
						return token;
					}
					// Exact identity only: "mona_at_beta.org" is not "mona_at_alpha.org".
					const counsellor = knownCounsellors.find(
						({ username, matrixUserId }) =>
							fullLoginIdentity(username) === identity ||
							fullLoginIdentity(matrixUserId) === identity
					);
					const displayName = counsellor?.displayName?.trim();
					if (
						displayName &&
						isPublishableCounsellorName(displayName) &&
						!sharesKey(loginKeys(displayName), loginKeys(token))
					) {
						return displayName;
					}
					return startsSentence(text, runOffset + offset)
						? neutral
						: lowerFirst(neutral);
				})
	);
};

/**
 * Whether `name` gives a known counsellor's login away: the login itself, in
 * any spelling, or its local part ("karina.p" for "karina.p@oriso.invalid").
 * A pattern check cannot see a plain login such as "beratung42".
 */
export const isCounsellorLogin = (
	name: string | null | undefined,
	{ knownCounsellors = [] }: CounsellorLoginMask
): boolean => {
	const keys = loginKeys(name);
	return knownCounsellors.some(
		({ username, matrixUserId }) =>
			sharesKey(keys, loginKeys(username)) ||
			sharesKey(keys, loginKeys(matrixUserId))
	);
};

/** For a directory entry: is its display name the login (also encoded)? */
export const isLoginName = (
	name: string | null | undefined,
	username: string | null | undefined
): boolean => sharesKey(loginKeys(name), loginKeys(username));
