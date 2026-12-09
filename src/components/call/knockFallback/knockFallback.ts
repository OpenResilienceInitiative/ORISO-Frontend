import type { KnockWaitPhase } from '../../knockWaitDialog/knockWaitPhase';
import { getMatrixClientService } from '../../../services/matrixClientRegistry';

/**
 * B14 (Frank, 8 Dec 2026): advice seekers knock, they do not call. A knock
 * nobody answers, or one the counsellor turns down, must never end in a dead
 * end: the person's own conversation with the counsellor already exists, and
 * "Nachricht hinterlassen" leads there.
 *
 * - `waiting`: from the first second of the knock.
 * - `declined`: the counsellor dismissed it ("Ablehnen" alone is only a
 *   dismissal: a click can be a mistake).
 * - `blocked`: the counsellor chose "Störungen verhindern" for a while; the
 *   person cannot knock again until then and is told so.
 */
export type MessageOffer = 'waiting' | 'declined' | 'blocked' | null;

export interface MessageOfferInput {
	phase: KnockWaitPhase;
	/** Until when the counsellor blocked new knocks, `null` when not. */
	blockedUntilMs: number | null;
	nowMs: number;
}

export const messageOffer = ({
	phase,
	blockedUntilMs,
	nowMs
}: MessageOfferInput): MessageOffer => {
	if (phase === 'waiting') return 'waiting';
	if (phase !== 'declined') return null;
	return blockedUntilMs !== null && blockedUntilMs > nowMs
		? 'blocked'
		: 'declined';
};

/** "14:30": the time of day a block ends, in the viewer's own clock. */
export const clockTime = (ms: number): string => {
	const at = new Date(ms);
	return `${String(at.getHours()).padStart(2, '0')}:${String(
		at.getMinutes()
	).padStart(2, '0')}`;
};

/* ---------- "Störungen verhindern" ---------- */

/** Minutes, or the rest of today. `0` is "Aus": a plain dismissal. */
export type QuietChoice = number | 'today';

/** The list between − and + (the validity stepper's pattern, #2252). */
export const QUIET_CHOICES: readonly QuietChoice[] = [
	0,
	10,
	15,
	30,
	60,
	120,
	'today'
];

const minutesOf = (choice: QuietChoice): number =>
	choice === 'today' ? Number.POSITIVE_INFINITY : choice;

/** − and + step to the neighbouring entry; a typed value steps to its neighbours. */
export const stepQuietChoice = (
	choice: QuietChoice,
	direction: 'up' | 'down'
): QuietChoice => {
	const at = minutesOf(choice);
	if (direction === 'up')
		return (
			QUIET_CHOICES.find((option) => minutesOf(option) > at) ?? 'today'
		);
	const lower = QUIET_CHOICES.filter((option) => minutesOf(option) < at);
	return lower.length ? lower[lower.length - 1] : 0;
};

/**
 * When a block chosen at `nowMs` ends; `null` for "Aus". Never beyond
 * midnight (Frank, 8 Dec 2026): "heute nicht mehr" is the longest.
 */
export const quietUntil = (
	choice: QuietChoice,
	nowMs: number
): number | null => {
	const midnight = new Date(nowMs);
	midnight.setHours(24, 0, 0, 0);
	if (choice === 'today') return midnight.getTime();
	return choice > 0
		? Math.min(nowMs + choice * 60_000, midnight.getTime())
		: null;
};

/* ---------- The block, on this device ---------- */

/**
 * Blocked conversations, per signed-in account, ON THIS DEVICE. The server
 * is the authority once UserService keeps the block (decline with a
 * duration); until then this memory keeps a repeat knock silent at the
 * counsellor and tells the person on their own device. sessionStorage, so a
 * reload in the same tab keeps it and closing the tab forgets it — the same
 * pattern as `settledCalls.ts`.
 */
const KEY = 'oriso.knockBlocks';

/** Used when sessionStorage is blocked: covers this page, not a reload. */
let memory = new Map<string, number>();

const keyOf = (account: string, sessionId: number) =>
	JSON.stringify([account, sessionId]);

/** Stored as one "<until> <key>" line per block; a key holds no line break. */
const read = (now: number): Map<string, number> => {
	const all = new Map(memory);
	try {
		(window.sessionStorage.getItem(KEY) ?? '')
			.split('\n')
			.forEach((line) => {
				const [until, ...rest] = line.split(' ');
				const key = rest.join(' ');
				if (key && !all.has(key)) all.set(key, Number(until));
			});
	} catch {
		// Storage blocked: the in-memory copy answers.
	}
	// An unreadable time is NaN and fails the comparison: the line goes.
	return new Map([...all].filter(([, until]) => until > now));
};

/**
 * The account the memory is kept for: the signed-in Matrix account, the
 * same identity `settledCalls` uses, so the knock notice and the feed's
 * ring agree. `null` while nobody is signed in: then nothing is blocked.
 */
export const signedInAccount = (): string | null =>
	getMatrixClientService()?.getClient?.()?.getUserId?.() ?? null;

/** Stores `memory`; when storage is blocked the in-memory copy still covers this page. */
const write = (): void => {
	try {
		window.sessionStorage.setItem(
			KEY,
			[...memory].map(([key, until]) => `${until} ${key}`).join('\n')
		);
	} catch {
		// Storage blocked.
	}
};

/** This account blocked knocks in conversation `sessionId` until `untilMs`. */
export const rememberKnockBlock = (
	account: string | null | undefined,
	sessionId: number | null | undefined,
	untilMs: number,
	now = Date.now()
): void => {
	if (!account || sessionId === null || sessionId === undefined) return;
	memory = read(now).set(keyOf(account, sessionId), untilMs);
	write();
};

/** Until when knocks in `sessionId` are blocked for this account, or `null`. */
export const knockBlockedUntil = (
	account: string | null | undefined,
	sessionId: number | null | undefined,
	now = Date.now()
): number | null => {
	if (!account || sessionId === null || sessionId === undefined) return null;
	return read(now).get(keyOf(account, sessionId)) ?? null;
};

/** "Aufheben" (Frank, 8 Dec 2026): the counsellor lifts a block early. */
export const liftKnockBlock = (
	account: string | null | undefined,
	sessionId: number | null | undefined,
	now = Date.now()
): void => {
	if (!account || sessionId === null || sessionId === undefined) return;
	memory = read(now);
	memory.delete(keyOf(account, sessionId));
	write();
};

/** Sign-out (`logout.ts`, clearTabSessionRuntime) and tests. */
export const forgetKnockBlocks = (): void => {
	memory = new Map();
	try {
		window.sessionStorage.removeItem(KEY);
	} catch {
		// Nothing was stored.
	}
};

/* ---------- The counsellor's last decline ---------- */

/**
 * What the counsellor wrote and chose the last time (Frank: "man speichert
 * immer den letzten Text"). localStorage, per account, on this device only:
 * it is the counsellor's own short text such as "Bin in 10 Minuten da", and
 * it never leaves the device except as the chat message they send.
 */
export interface DeclinePreference {
	message: string;
	choice: QuietChoice;
	/**
	 * Send the emergency numbers along (Frank, 8 Dec 2026: a small box under
	 * the message, never ticked by default, the last setting kept).
	 */
	emergency: boolean;
}

const PREFERENCE_KEY = 'oriso.knockDeclinePreference';
const NO_PREFERENCE: DeclinePreference = {
	message: '',
	choice: 0,
	emergency: false
};

/** Stored as two plain values: the text, and "today" or whole minutes. */
const parseChoice = (text: string | null): QuietChoice => {
	if (text === 'today') return 'today';
	const minutes = Number.parseInt(text ?? '', 10);
	return Number.isInteger(minutes) && minutes >= 0 ? minutes : 0;
};

const stored = (account: string, field: string): string | null =>
	window.localStorage.getItem(`${PREFERENCE_KEY}:${account}:${field}`);

export const readDeclinePreference = (
	account: string | null | undefined
): DeclinePreference => {
	if (!account) return NO_PREFERENCE;
	try {
		return {
			message: stored(account, 'message') ?? '',
			choice: parseChoice(stored(account, 'choice')),
			emergency: stored(account, 'emergency') === 'true'
		};
	} catch {
		return NO_PREFERENCE;
	}
};

export const rememberDeclinePreference = (
	account: string | null | undefined,
	preference: DeclinePreference
): void => {
	if (!account) return;
	try {
		const keep = (field: string, value: string) =>
			window.localStorage.setItem(
				`${PREFERENCE_KEY}:${account}:${field}`,
				value
			);
		keep('message', preference.message);
		keep('choice', String(preference.choice));
		keep('emergency', String(preference.emergency));
	} catch {
		// Storage blocked: next time starts empty.
	}
};

/**
 * B14, fail closed (Frank, 9 Dec 2026): a message, the emergency note and a
 * quiet time only when exactly one person knocks and the server confirms
 * the conversation is NOT shared (`appointmentConversation === false`,
 * ORISO-UserService#1891). The block and the message belong to the
 * conversation, so in a shared appointment conversation (#2252) or with
 * several people knocking they would reach, or silence, somebody else.
 * Until #1891 sends the flag, "Ablehnen" is a plain decline everywhere.
 */
export const canDeclineWithMessage = (
	knocks: ReadonlyArray<{ appointmentConversation?: boolean | null }>
): boolean =>
	knocks.length === 1 && knocks[0].appointmentConversation === false;
