/**
 * The id to ask `GET /sessions/{id}/supervisors` with, or `undefined` when the
 * open conversation has no supervision.
 *
 * Supervision (ADR-008) belongs to a 1:1 case and is keyed by its SESSION id.
 * A group chat's `item.id` is a CHAT id from a separate sequence: the same
 * number can name an unrelated case. Asking with it made a group chat adopt
 * that case's supervision side room whenever the counsellor also worked on
 * the case with the same number — its asides were loaded into the group
 * timeline and narrowed sends were routed into that room.
 *
 * Fails closed: only a conversation flagged as a session (`isSession`, set by
 * `buildExtendedSession` for a 1:1 case and never for a group chat) yields an
 * id. Practice cases use negative ids (`PRACTICE_ENQUIRY_SESSION_ID = -1`),
 * so any non-zero integer counts.
 */
export const supervisionSessionIdOf = (
	activeSession:
		| {
				isGroup?: boolean;
				isSession?: boolean;
				item?: { id?: number | string | null } | null;
		  }
		| null
		| undefined
): number | undefined => {
	if (!activeSession?.isSession || activeSession.isGroup) {
		return undefined;
	}
	const id = Number(activeSession.item?.id);
	return Number.isInteger(id) && id !== 0 ? id : undefined;
};
