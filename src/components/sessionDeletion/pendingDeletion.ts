/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: a chat waits read-only in the archive
 * after the advice seeker deleted it (`SessionDTO.deletionDueAt`) or deleted
 * their whole account (`SessionUserDTO.isDeleted`). During that window the
 * counsellor keeps reading it, nobody writes, and only the advice seeker can
 * undo a chat deletion.
 */
export type PendingDeletionKind = 'chat' | 'account';

export interface PendingDeletion {
	kind: PendingDeletionKind;
	/** End of the read window (ISO); null when the server sends no date. */
	dueAt: string | null;
}

interface SessionLike {
	isGroup?: boolean;
	item?: {
		deletionDueAt?: string | null;
		deletionRequestedBy?: string | null;
		liveChatDeletionDate?: string | null;
	} | null;
	user?: { deleted?: boolean } | null;
}

/** The pending deletion of a 1:1 chat, or null when nothing is pending. */
export const pendingDeletionOf = (
	session: SessionLike | null | undefined
): PendingDeletion | null => {
	if (!session || session.isGroup) return null;
	const dueAt = session.item?.deletionDueAt || null;
	if (session.user?.deleted === true) {
		// A deleted live-chat guest: the live-chat clean-up date is the end.
		return {
			kind: 'account',
			dueAt: dueAt || session.item?.liveChatDeletionDate || null
		};
	}
	if (dueAt) return { kind: 'chat', dueAt };
	return null;
};

/**
 * D3: the advice seeker undoes their own chat deletion while the account
 * exists and the window runs. Once the due time has passed the server refuses
 * (409) until its purge runs, so the undo goes.
 */
export const canUndoDeletion = (
	pending: PendingDeletion | null,
	now: number = Date.now()
): boolean =>
	pending?.kind === 'chat' &&
	(pending.dueAt === null || !(Date.parse(pending.dueAt) <= now));
