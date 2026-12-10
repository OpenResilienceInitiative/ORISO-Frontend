import type { TypingUser } from './SessionItemComponent';

/**
 * The typing list SessionStream keeps after a refresh (#2860, call performance).
 *
 * The typing list is rebuilt on every `RoomMember.typing` event in the room,
 * one's own typing included. Handing React a new, equal array re-rendered the
 * whole open chat (SessionStream, SessionItemComponent and every message),
 * also under a running call, whose Element Call iframe shares this main
 * thread. Returning the previous array when nothing changed lets React skip
 * the render.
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
