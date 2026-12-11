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
 */
export const supervisionSessionIdOf = (
	activeSession:
		| {
				isGroup?: boolean;
				item?: { id?: number | string | null } | null;
		  }
		| null
		| undefined
): number | undefined => {
	if (!activeSession || activeSession.isGroup) {
		return undefined;
	}
	const id = Number(activeSession.item?.id);
	return Number.isFinite(id) && id > 0 ? id : undefined;
};
