/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: a chat waits read-only in the archive
 * after the advice seeker deleted it (`SessionDTO.deletionDueAt`) or deleted
 * their whole account (`SessionUserDTO.isDeleted`). During that window the
 * counsellor keeps reading it, nobody writes, and only the advice seeker can
 * undo a chat deletion. A deleted Gesprächskreis (ORISO-Frontend#2730) waits
 * the same way (`UserChatDTO.deletionDueAt`); nobody can undo that, because its
 * dates are cancelled.
 *
 * An expired direct-link guest also arrives as deleted
 * (`TemporaryAccountDTO.deleted`), but only the guest's account is gone: the
 * chat stays with the counsellor (ADR-029 §5), so nothing is pending there. It
 * is read-only all the same, see `isGuestAccessExpired`.
 */
export type PendingDeletionKind = 'chat' | 'account' | 'circle';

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
	user?: {
		deleted?: boolean;
		temporaryAccount?: { deleted?: boolean } | null;
	} | null;
}

/**
 * The access of a direct-link guest ran out and their account is gone (product
 * decision of 23 Dec 2026, FE#2974): the counsellor still reads and archives
 * the chat, but writes nothing more into it, because nobody would read it.
 */
export const isGuestAccessExpired = (
	session: SessionLike | null | undefined
): boolean =>
	!session?.isGroup && session?.user?.temporaryAccount?.deleted === true;

/** The pending deletion of a chat or circle, or null when nothing is pending. */
export const pendingDeletionOf = (
	session: SessionLike | null | undefined
): PendingDeletion | null => {
	if (!session) return null;
	const dueAt = session.item?.deletionDueAt || null;
	if (session.isGroup) return dueAt ? { kind: 'circle', dueAt } : null;
	if (session.user?.deleted === true && !isGuestAccessExpired(session)) {
		// The account deletion takes all chats after its own window, whatever
		// date a chat deletion had set, and the server does not send that end.
		// A deleted live-chat guest: the live-chat clean-up date is the end.
		return {
			kind: 'account',
			dueAt: session.item?.liveChatDeletionDate || null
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
