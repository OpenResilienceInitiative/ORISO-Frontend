/* How long after it was sent a first answer still counts as arriving. Long
   enough for a slow connection, short enough that reopening the chat later
   shows the answer at once instead of replaying the entrance. */
export const JUST_ARRIVED_MS = 60_000;

/**
 * True when the first answer was sent within the last minute, so the person is
 * watching it arrive and the dots-morph entrance plays. History re-renders and
 * every later visit draw it as one block (Frank, 2026-10-14). `messageTime` is
 * the timeline's epoch-milliseconds string; anything unreadable counts as old.
 */
export const isJustArrived = (
	messageTime: string | undefined,
	now: number = Date.now()
): boolean => {
	const sentAt = Number.parseInt(messageTime ?? '', 10);
	if (!Number.isFinite(sentAt)) return false;
	const age = now - sentAt;
	return age >= 0 && age < JUST_ARRIVED_MS;
};

/* Answers whose entrance has already played on this page. Kept outside React
   so it survives the chat being closed and opened again. */
const entrancePlayed = new Set<string>();

/**
 * The entrance of an answer plays on its first display only (#2838 review):
 * reopening the chat within the minute must show the answer as one block, not
 * replay the dots. Returns `true` once per message id; an answer without an id
 * (a story, a preview) always plays.
 */
export const claimErstantwortEntrance = (messageId?: string): boolean => {
	if (!messageId) return true;
	if (entrancePlayed.has(messageId)) return false;
	entrancePlayed.add(messageId);
	return true;
};
