import type { KnockWaitPhase } from '../../knockWaitDialog/knockWaitPhase';
import { getMatrixClientService } from '../../../services/matrixClientRegistry';

/**
 * Why the knock dialog offers "Nachricht hinterlassen" (B14, Frank,
 * 8 Dec 2026): a knock that nobody answers or that the counsellor turned
 * down must never end in a dead end. The person's own conversation with the
 * counsellor already exists; the message goes there.
 *
 * - `declined`: the counsellor pressed "Ablehnen".
 * - `unanswered`: the knock has waited a minute without an answer.
 * - `quiet`: the person knocks again right after the counsellor declined
 *   this conversation; the counsellor gets it without sound, so the
 *   person is told at once that the counsellor cannot talk now.
 */
export type MessageOffer = 'declined' | 'unanswered' | 'quiet' | null;

/**
 * As long as an incoming call rings (`CALL_INVITE_LIFETIME_MS`): after that
 * a phone would stop ringing too, so the person is offered the message.
 */
export const KNOCK_UNANSWERED_AFTER_MS = 60_000;

export interface MessageOfferInput {
	phase: KnockWaitPhase;
	/** How long this knock has waited, `null` when unknown. */
	waitedMs: number | null;
	/** This conversation was declined on this device a moment ago. */
	quiet: boolean;
}

export const messageOffer = ({
	phase,
	waitedMs,
	quiet
}: MessageOfferInput): MessageOffer => {
	if (phase === 'declined') return 'declined';
	if (phase !== 'waiting') return null;
	if (quiet) return 'quiet';
	if (waitedMs !== null && waitedMs >= KNOCK_UNANSWERED_AFTER_MS)
		return 'unanswered';
	return null;
};

/**
 * How long a conversation stays quiet after "Ablehnen" (B14, recommended
 * 10 min, open for Frank). Many people knock again at once; within this
 * time their knock reaches the counsellor without any sound.
 */
export const QUIET_AFTER_DECLINE_MS = 10 * 60_000;

/**
 * Declined knocks, per signed-in account and conversation, ON THIS DEVICE
 * ONLY. Nothing goes to the server. Kept in sessionStorage so a reload in
 * the same tab keeps the quiet; closing the tab or signing out forgets it.
 * The same pattern as `settledCalls.ts`.
 */
const KEY = 'oriso.knockDeclines';

/** Used when sessionStorage is blocked: covers this page, not a reload. */
let memory = new Map<string, number>();

const keyOf = (account: string, sessionId: number) =>
	JSON.stringify([account, sessionId]);

/** Stored as one "<time> <key>" line per decline; a key holds no line break. */
const read = (now: number): Map<string, number> => {
	const all = new Map(memory);
	try {
		(window.sessionStorage.getItem(KEY) ?? '')
			.split('\n')
			.forEach((line) => {
				const [at, ...rest] = line.split(' ');
				const key = rest.join(' ');
				if (key && !all.has(key)) all.set(key, Number(at));
			});
	} catch {
		// Storage blocked: the in-memory copy answers.
	}
	// An unreadable time is NaN and fails the comparison: the line goes.
	return new Map(
		[...all].filter(([, at]) => now - at <= QUIET_AFTER_DECLINE_MS)
	);
};

/**
 * The account the memory is kept for: the signed-in Matrix account, the
 * same identity `settledCalls` uses, so the knock notice and the feed's
 * ring agree. `null` while nobody is signed in: then nothing is quiet.
 */
export const signedInAccount = (): string | null =>
	getMatrixClientService()?.getClient?.()?.getUserId?.() ?? null;

/** This account declined a knock in conversation `sessionId` at `now`. */
export const rememberKnockDecline = (
	account: string | null | undefined,
	sessionId: number | null | undefined,
	now = Date.now()
): void => {
	if (!account || sessionId === null || sessionId === undefined) return;
	memory = read(now).set(keyOf(account, sessionId), now);
	try {
		window.sessionStorage.setItem(
			KEY,
			[...memory].map(([key, at]) => `${at} ${key}`).join('\n')
		);
	} catch {
		// Storage blocked: the in-memory copy still covers this page.
	}
};

/** Whether a knock in `sessionId` comes right after this account declined one. */
export const isQuietAfterDecline = (
	account: string | null | undefined,
	sessionId: number | null | undefined,
	now = Date.now()
): boolean =>
	!!account &&
	sessionId !== null &&
	sessionId !== undefined &&
	read(now).has(keyOf(account, sessionId));

/** Tests and sign-out. */
export const forgetKnockDeclines = (): void => {
	memory = new Map();
	try {
		window.sessionStorage.removeItem(KEY);
	} catch {
		// Nothing was stored.
	}
};
