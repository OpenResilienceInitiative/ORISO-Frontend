import type { TypingUser } from './SessionItemComponent';

/**
 * The typing list SessionStream keeps after a refresh (B8, call performance).
 *
 * The typing indicator is refreshed every second so a stale "is typing" entry
 * expires. Handing React a new, equal array each time re-rendered the whole
 * open chat (SessionStream, SessionItemComponent and every message) once a
 * second, also under a running call, whose Element Call iframe shares this
 * main thread. Returning the previous array when nothing changed lets React
 * skip the render.
 */
export const nextTypingUsersState = (
	previous: TypingUser[],
	next: TypingUser[]
): TypingUser[] => {
	if (previous === next) return previous;
	if (previous.length !== next.length) return next;
	for (let index = 0; index < next.length; index += 1) {
		if (
			previous[index].userId !== next[index].userId ||
			previous[index].name !== next[index].name
		) {
			return next;
		}
	}
	return previous;
};
