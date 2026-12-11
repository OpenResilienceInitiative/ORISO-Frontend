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

/* Characters that end a token: space, brackets, quotes (also „“‚‘«»). */
const STOP = `\\s()\\[\\]<>"'„“”‚‘’«»`;

/*
 * A token ends only where a word ends: at the end, a space, a bracket or
 * quote, or punctuation followed by one of those. "x_at_y.de+tag@z.org" and
 * "login.tag@z.org" are addresses, not logins.
 */
const TOKEN_END = `(?=$|[${STOP}]|[.,;:!?](?:$|[${STOP}]))`;

/*
 * A counsellor login inside running text: a Matrix ID ("@x_at_y.de:server",
 * the "@" included) or the Keycloak login ("x_at_y.de"). A plain e-mail
 * address is not a login: it may be the agency's contact for the seeker.
 * Trailing sentence punctuation is not part of the token.
 */
const LOGIN_TOKEN_SOURCE =
	`(?<![\\w@.\\-])(?:` +
	// A Matrix ID on a real server ("@karina.p:oriso.invalid"); "@10:30" has
	// no dotted server and stays.
	`@[^${STOP}@:]+:[a-z0-9-]+(?:\\.[a-z0-9-]+)*\\.[a-z]{2,}` +
	// A login-shaped Matrix ID ("@mona_at_x.de:server") on any server.
	`|@[^${STOP}@:]*_at_[^${STOP}@:]+:[a-z0-9.-]*[a-z0-9]` +
	// The Keycloak login ("x_at_y.de"), never part of an e-mail address.
	`|[^${STOP}@]+_at_[^${STOP}@.]+(?:\\.[^${STOP}@.,;:!?]+)+` +
	`)${TOKEN_END}`;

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
	// A known counsellor's plain login ("beraterin1") is a token as well.
	const plainLogins = knownCounsellors
		.map(({ username }) => username?.trim())
		.filter(
			(username): username is string =>
				!!username &&
				username.length > 2 &&
				!username.startsWith('enc.') &&
				!/[\s@]/.test(username)
		)
		.map(escapeRegExp);
	const pattern = new RegExp(
		plainLogins.length
			? `${LOGIN_TOKEN_SOURCE}|(?<![^${STOP}])(?:${plainLogins.join('|')})${TOKEN_END}`
			: LOGIN_TOKEN_SOURCE,
		'gi'
	);

	return text.replace(pattern, (token: string, offset: number) => {
		// Exact identity only: "mona_at_beta.org" is not "mona_at_alpha.org".
		const identity = fullLoginIdentity(token);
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
		return startsSentence(text, offset) ? neutral : lowerFirst(neutral);
	});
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
