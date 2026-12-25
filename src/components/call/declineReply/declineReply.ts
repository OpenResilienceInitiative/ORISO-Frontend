/**
 * Quick replies when a counsellor cannot talk right now (FE#2584): one of
 * three ready-made sentences and, if wanted, a time to talk instead. Only the
 * code and the time travel; every reader sees the sentence in their own
 * language. Mirrors UserService `CallDeclineReplyCode`.
 *
 * Turning down a knock sends the reply with the refusal, so the guest reads it
 * where they wait. A call in a conversation has no such answer: there it goes
 * as a `[SYSTEM_NOTIFICATION]` chat message of the counsellor's own.
 */
import type { TFunction } from 'i18next';
import { isString } from 'lodash';
import { normalizeTimelineLocale } from '../../sessionsList/futureTimelineTime';

export const DECLINE_REPLY_CODES = [
	'CANNOT_TALK',
	'IN_MEETING',
	'CALL_LATER'
] as const;

export type DeclineReplyCode = (typeof DECLINE_REPLY_CODES)[number];

export interface DeclineReply {
	code: DeclineReplyCode;
	/** When to talk instead (ms); `null`: no time given. */
	callBackAt: number | null;
}

export const SYSTEM_NOTIFICATION_DECLINE_REPLY = 'CALL_DECLINE_REPLY';

const isCode = (value: unknown): value is DeclineReplyCode =>
	(DECLINE_REPLY_CODES as readonly unknown[]).includes(value);

const toTime = (value: unknown): number | null => {
	const at = isString(value) ? Date.parse(value) : Number.NaN;
	return Number.isNaN(at) ? null : at;
};

/** The reply on a knock or in a chat message; `null` for none or an unknown one. */
export const declineReplyFrom = (
	source: { replyCode?: unknown; callBackAt?: unknown } | null | undefined
): DeclineReply | null =>
	source && isCode(source.replyCode)
		? { code: source.replyCode, callBackAt: toTime(source.callBackAt) }
		: null;

/** The two fields as the server and the chat message carry them. */
export const declineReplyFields = ({ code, callBackAt }: DeclineReply) => ({
	replyCode: code,
	...(callBackAt !== null && {
		callBackAt: new Date(callBackAt).toISOString()
	})
});

export type DeclineReplyFields = ReturnType<typeof declineReplyFields>;

/* ---------- "Rückruf um" ---------- */

const MINUTE = 60_000;
export const CALL_BACK_STEP_MS = 15 * MINUTE;

const dayStart = (ms: number, plusDays = 0) => {
	const at = new Date(ms);
	return new Date(
		at.getFullYear(),
		at.getMonth(),
		at.getDate() + plusDays
	).getTime();
};

/** The last quarter of an hour on offer: tomorrow, 23:45. */
const lastCallBack = (now: number) => dayStart(now, 2) - CALL_BACK_STEP_MS;

/** The next full quarter of an hour, at least five minutes away. */
const firstCallBack = (now: number) =>
	Math.ceil((now + 5 * MINUTE) / CALL_BACK_STEP_MS) * CALL_BACK_STEP_MS;

/** − and +: quarters of an hour; below the first one there is no time. */
export const stepCallBack = (
	value: number | null,
	direction: 'up' | 'down',
	now: number
): number | null => {
	const first = firstCallBack(now);
	if (value === null) return direction === 'up' ? first : null;
	if (direction === 'down')
		return value - CALL_BACK_STEP_MS < first
			? null
			: value - CALL_BACK_STEP_MS;
	return Math.min(value + CALL_BACK_STEP_MS, lastCallBack(now));
};

/**
 * The list between − and +: no time, the next two hours in quarters, then
 * full hours until this evening, and tomorrow from eight to six.
 */
export const callBackChoices = (now: number): (number | null)[] => {
	const first = firstCallBack(now);
	const quarters = Array.from(
		{ length: 8 },
		(_, index) => first + index * CALL_BACK_STEP_MS
	);
	const hour = (day: number, hours: number) => {
		const at = new Date(dayStart(now, day));
		at.setHours(hours);
		return at.getTime();
	};
	const hours = (day: number, from: number, to: number) =>
		Array.from({ length: to - from + 1 }, (_, index) =>
			hour(day, from + index)
		);
	return [
		null,
		...new Set(
			[
				...quarters,
				...hours(0, 0, 20).filter((at) => at > quarters[7]),
				...hours(1, 8, 18)
			].sort((a, b) => a - b)
		)
	];
};

/* ---------- wording ---------- */

/** "15:30" today; any other day comes with its date. */
export const callBackTime = (
	at: number,
	locale: string | undefined,
	now = Date.now()
): string =>
	new Intl.DateTimeFormat(normalizeTimelineLocale(locale), {
		...(dayStart(at) !== dayStart(now) && {
			weekday: 'short',
			day: 'numeric',
			month: 'short'
		}),
		hour: '2-digit',
		minute: '2-digit'
	}).format(at);

/** The whole reply in the reader's language: the sentence, then the time. */
export const declineReplyText = (
	t: TFunction,
	locale: string | undefined,
	{ code, callBackAt }: DeclineReply,
	now?: number
): string =>
	[
		t(`calls.declineReply.${code}`),
		callBackAt === null
			? ''
			: t('calls.declineReply.suggestion', {
					time: callBackTime(callBackAt, locale, now)
				})
	]
		.filter(Boolean)
		.join(' ');

/* ---------- chat message ---------- */

/** The `[SYSTEM_NOTIFICATION]` JSON; `description` is what previews show. */
export const buildDeclineReplyPayload = (
	reply: DeclineReply,
	description: string
): string =>
	JSON.stringify({
		type: SYSTEM_NOTIFICATION_DECLINE_REPLY,
		description,
		declineReply: declineReplyFields(reply)
	});

/** From the parsed JSON; `null` for any other notice. */
export const parseDeclineReplyPayload = (
	payload: unknown
): DeclineReply | null => {
	const parsed = payload as {
		type?: unknown;
		declineReply?: { replyCode?: unknown; callBackAt?: unknown };
	} | null;
	return parsed?.type === SYSTEM_NOTIFICATION_DECLINE_REPLY
		? declineReplyFrom(parsed.declineReply)
		: null;
};
