import type {
	SessionConsultantInterface,
	SessionUserInterface
} from '../../globalState/interfaces';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';

/**
 * Batch case handover, the select button's menu (Frank, 2 Dec 2026): after an
 * agency search the list holds many cases. "Alle Fälle von …" marks every
 * loaded case of the card's counsellor or advice seeker in one step, so
 * nobody has to tick twenty cards and guess who is who.
 *
 * Only cases already in the list are matched; the server is not asked for
 * more. Cases that cannot be selected (granted, pending) are left out by the
 * caller's set of selectable ids.
 */
export type CaseHandoverPersonKind = 'counsellor' | 'asker';

export interface CaseHandoverPerson {
	/** Stable identity used to match cases. */
	key: string;
	/** What the menu shows: never an `enc.` value, as in the people search. */
	name: string;
}

interface SessionLike {
	item?: { id?: number } | null;
	consultant?: Partial<SessionConsultantInterface> | null;
	user?: Partial<SessionUserInterface> | null;
}

export const caseHandoverPersonOf = (
	// A card renders once before its session exists; nobody to name yet.
	session: SessionLike | null | undefined,
	kind: CaseHandoverPersonKind
): CaseHandoverPerson | undefined => {
	if (kind === 'counsellor') {
		const consultant = session?.consultant;
		const key =
			consultant?.id || consultant?.consultantId || consultant?.username;
		if (!key) return undefined;
		const name =
			consultant?.displayName ||
			[consultant?.firstName, consultant?.lastName]
				.filter(Boolean)
				.join(' ') ||
			consultant?.username ||
			key;
		return { key, name: decodeUsernameSafely(name) };
	}
	const key = session?.user?.username;
	if (!key) return undefined;
	return {
		key,
		name: decodeUsernameSafely(session.user?.displayName || key)
	};
};

/** Ids of the loaded, selectable cases that share the reference's person, in list order. */
export const idsOfSamePerson = (
	sessions: readonly SessionLike[],
	reference: SessionLike,
	kind: CaseHandoverPersonKind,
	selectable: ReadonlySet<number>
): number[] => {
	const person = caseHandoverPersonOf(reference, kind);
	if (!person) return [];
	return sessions.flatMap((session) => {
		const id = session.item?.id;
		return id !== undefined &&
			selectable.has(id) &&
			caseHandoverPersonOf(session, kind)?.key === person.key
			? [id]
			: [];
	});
};
