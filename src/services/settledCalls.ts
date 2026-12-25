/**
 * Calls this person has already dealt with on this device: answered, joined,
 * declined or left.
 *
 * The live event bridge forgets which invitations it has rung for whenever
 * the Matrix client is replaced (token refresh, stale-device recovery) or
 * the page reloads. Inside an invitation's lifetime it then finds the
 * invitation again, sees somebody still in the call room, and rings: the
 * person who just left a call that one participant stayed in got an
 * "incoming call" nobody had started. A group call has no hangup event that
 * could say "this one is over for you", so the answer is kept here.
 *
 * Kept per account and call id in sessionStorage (it has to survive the
 * reload), only as long as an invitation could still ring. A new call has a
 * new call id and rings as before.
 */
const KEY = 'oriso.settledCalls';
/** Well beyond an invitation's lifetime (60 s); after that nothing rings. */
const KEEP_MS = 10 * 60_000;

/** Used when sessionStorage is blocked: covers a client swap, not a reload. */
let memory = new Map<string, number>();

const keyOf = (userId: string, callId: string) =>
	JSON.stringify([userId, callId]);

/** Stored as one "<time> <key>" line per call; a key holds no line break. */
const read = (now: number) => {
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
	return new Map([...all].filter(([, at]) => now - at <= KEEP_MS));
};

/** This account answered, joined, declined or left the call `callId`. */
export const rememberSettledCall = (
	userId: string | null | undefined,
	callId: string | null | undefined,
	now = Date.now()
): void => {
	if (!userId || !callId) return;
	memory = read(now).set(keyOf(userId, callId), now);
	try {
		window.sessionStorage.setItem(
			KEY,
			[...memory].map(([key, at]) => `${at} ${key}`).join('\n')
		);
	} catch {
		// Storage blocked: the in-memory copy still covers a client swap.
	}
};

/** Whether an invitation to `callId` must not ring for this account again. */
export const isSettledCall = (
	userId: string | null | undefined,
	callId: string | null | undefined,
	now = Date.now()
): boolean => !!userId && !!callId && read(now).has(keyOf(userId, callId));

/** Tests only. */
export const forgetSettledCalls = (): void => {
	memory = new Map();
	try {
		window.sessionStorage.removeItem(KEY);
	} catch {
		// Nothing was stored.
	}
};
