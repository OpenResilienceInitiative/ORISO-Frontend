import type {
	SessionConsultantInterface,
	SessionUserInterface
} from '../../globalState/interfaces';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { searchTermsOf } from './selectionSearchQuery';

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
	/** Empty when a name is withheld. Only the UI adds a translated label. */
	name: string;
}

interface SessionLike {
	item?: { id?: number; askerMatrixUserId?: string | null } | null;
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
		const key = [
			consultant?.id,
			consultant?.consultantId,
			consultant?.username
		].find((value) => value?.trim());
		if (!key) return undefined;
		const name =
			consultant?.displayName?.trim() ||
			[consultant?.firstName?.trim(), consultant?.lastName?.trim()]
				.filter(Boolean)
				.join(' ') ||
			consultant?.username?.trim() ||
			'';
		return { key, name: decodeUsernameSafely(name).trim() };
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

/**
 * Which person on a found case the search was about (Frank, 2 Dec 2026): the
 * card shows both roles and makes this one stand out. A counsellor picked as
 * a person, or typed text that names only the counsellor, points at the
 * counsellor; everything else at the advice seeker.
 *
 * Picked people are keys `role:userId:agencyId` (sessionSearchPeople); the
 * user id may itself contain colons (Matrix ids).
 */
export const caseHandoverMatchedRole = (
	session: SessionLike | null | undefined,
	search: { selectedPersonIds?: readonly string[]; query?: string }
): CaseHandoverPersonKind => {
	if (!session) return 'asker';
	const picked = (role: string, ids: (string | null | undefined)[]) =>
		(search.selectedPersonIds ?? []).some((key) => {
			const [keyRole] = key.split(':', 1);
			const userId = key.slice(keyRole.length + 1, key.lastIndexOf(':'));
			return keyRole === role && ids.includes(userId);
		});
	const consultant = session.consultant;
	const counsellorPicked = picked('consultant', [
		consultant?.consultantId,
		consultant?.id,
		consultant?.username
	]);
	const askerPicked = picked('asker', [
		session.item?.askerMatrixUserId,
		session.user?.username
	]);
	if (askerPicked) return 'asker';
	if (counsellorPicked) return 'counsellor';
	// FE#2718: a refined search is about the term added last.
	const query = searchTermsOf(search.query ?? '')
		.at(-1)
		?.toLowerCase();
	if (!query) return 'asker';
	const nameOf = (kind: CaseHandoverPersonKind) =>
		caseHandoverPersonOf(session, kind)?.name.toLowerCase() ?? '';
	return nameOf('counsellor').includes(query) &&
		!nameOf('asker').includes(query)
		? 'counsellor'
		: 'asker';
};
