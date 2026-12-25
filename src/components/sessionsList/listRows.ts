import type {
	DeletedAskerPlacement,
	DeletedAskerRow
} from './deletedAskerRows';

/** Where a card sits in the grouped list: flush with its neighbours. */
export interface ListGroupEdges {
	isGroupStart: boolean;
	isGroupEnd: boolean;
	isBeforeActive: boolean;
	isAfterActive: boolean;
}

/** A standalone card: corners on both ends, no active neighbour. */
export const STANDALONE_EDGES: ListGroupEdges = {
	isGroupStart: true,
	isGroupEnd: true,
	isBeforeActive: false,
	isAfterActive: false
};

interface RowBase {
	key: string;
	active: boolean;
	edges: ListGroupEdges;
}

/** One row of the conversation list, in the order it is drawn. */
export type ListRow<Session, Draft> =
	| (RowBase & { kind: 'session'; index: number; session: Session })
	| (RowBase & { kind: 'deletedAsker'; row: DeletedAskerRow })
	| (RowBase & { kind: 'draft'; draft: Draft });

/**
 * Every row of the counsellor's conversation list — conversations, the
 * deleted-asker cards between them, and draft rows — in drawing order, each
 * with its place in the one outline (ORISO-Frontend#2598, Frank 2026-11-25:
 * "der Scroller ordentlich, nicht zerhackt"). The outline breaks only around
 * the active card; every other row kind joins it, so a new kind cannot open
 * a gap by forgetting to.
 *
 * `showTrailing: false` leaves out the deleted cards older than every loaded
 * conversation while the list cannot know they really are the oldest.
 */
export const buildListRows = <Session, Draft = never>({
	sessions,
	sessionKey,
	isSessionActive,
	placement,
	isDeletedActive = () => false,
	drafts = [],
	draftKey = () => '',
	showTrailing = true
}: {
	sessions: Session[];
	sessionKey: (session: Session, index: number) => string;
	isSessionActive: (session: Session, index: number) => boolean;
	placement: DeletedAskerPlacement;
	isDeletedActive?: (row: DeletedAskerRow) => boolean;
	drafts?: Draft[];
	draftKey?: (draft: Draft) => string;
	showTrailing?: boolean;
}): ListRow<Session, Draft>[] => {
	type Unplaced =
		| {
				kind: 'session';
				key: string;
				active: boolean;
				index: number;
				session: Session;
		  }
		| {
				kind: 'deletedAsker';
				key: string;
				active: boolean;
				row: DeletedAskerRow;
		  }
		| { kind: 'draft'; key: string; active: boolean; draft: Draft };
	const unplaced: Unplaced[] = [];
	const pushDeleted = (row: DeletedAskerRow) =>
		unplaced.push({
			kind: 'deletedAsker',
			key: row.key,
			active: isDeletedActive(row),
			row
		});
	sessions.forEach((session, index) => {
		(placement.before[index] ?? []).forEach(pushDeleted);
		unplaced.push({
			kind: 'session',
			key: sessionKey(session, index),
			active: isSessionActive(session, index),
			index,
			session
		});
	});
	if (showTrailing) placement.trailing.forEach(pushDeleted);
	drafts.forEach((draft) =>
		unplaced.push({
			kind: 'draft',
			key: draftKey(draft),
			active: false,
			draft
		})
	);
	return unplaced.map((row, index) => {
		const previous = unplaced[index - 1];
		const next = unplaced[index + 1];
		return {
			...row,
			edges: {
				isGroupStart: !previous || previous.active,
				isGroupEnd: !next || next.active,
				isBeforeActive: !!next?.active,
				isAfterActive: !!previous?.active
			}
		};
	});
};
