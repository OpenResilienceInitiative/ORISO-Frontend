import { isPublishableCounsellorName } from '../components/session/assignedConsultantLabel';

/**
 * The neutral label per card language. The same words UserService writes
 * into new cards (`CaseHandoverService.NEUTRAL_ADVISOR_LABEL`), so old and
 * new cards read alike.
 */
const NEUTRAL_ADVISOR_LABEL: Record<string, string> = {
	de: 'Eine andere Beratungsperson',
	en: 'Another counsellor',
	fr: 'Une autre personne consultante',
	ru: 'Другой консультант',
	tr: 'Başka bir danışman',
	uk: 'Інший консультант',
	ti: 'ካልእ ኣማኻሪ'
};

/*
 * A login inside running text: a Matrix ID ("@x_at_y.de:server"), the
 * encoded login ("x_at_y.de") or a plain e-mail address ("x@y.de"). Trailing
 * sentence punctuation is not part of the token.
 */
const LOGIN_TOKEN =
	/@[^\s@:"'()]+:[^\s,;!?"'()]+[^\s.,;:!?"'()]|[^\s@"'()]+(?:@|_at_)[^\s@."'()]+(?:\.[^\s@.,;:!?"'()]+)+/gi;

const startsSentence = (text: string, index: number) =>
	/(^|[.!?]\s+|\n\s*)$/.test(text.slice(0, index));

const lowerFirst = (value: string) =>
	value ? value.charAt(0).toLocaleLowerCase() + value.slice(1) : value;

const normalized = (value?: string | null) =>
	(value ?? '').trim().toLowerCase().replace(/^@/, '').split(':')[0];

export interface KnownCounsellor {
	username?: string | null;
	displayName?: string | null;
}

/**
 * ORISO-Frontend#2934 (Frank, 11 Dec): handover cards stored before the fix
 * name the counsellor by login. For the advice seeker the login is replaced
 * at render time: by the counsellor's public display name when the login is
 * a known counsellor's, otherwise by the neutral label in the card's
 * language. Stored messages are not changed.
 */
export const maskCounsellorLogins = (
	text: string,
	{
		language,
		knownCounsellors = []
	}: {
		/** The card's (session's) language; German when unknown. */
		language?: string | null;
		knownCounsellors?: readonly KnownCounsellor[];
	}
): string => {
	if (!text) return text;
	const neutral =
		NEUTRAL_ADVISOR_LABEL[(language ?? '').slice(0, 2).toLowerCase()] ??
		NEUTRAL_ADVISOR_LABEL.de;
	return text.replace(LOGIN_TOKEN, (token, offset: number) => {
		const known = knownCounsellors.find(
			({ username }) =>
				username && normalized(username) === normalized(token)
		);
		const displayName = known?.displayName?.trim();
		if (
			displayName &&
			isPublishableCounsellorName(displayName) &&
			normalized(displayName) !== normalized(token)
		) {
			return displayName;
		}
		return startsSentence(text, offset) ? neutral : lowerFirst(neutral);
	});
};
