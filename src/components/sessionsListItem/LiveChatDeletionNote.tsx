import * as React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * When the server removes a live chat from the archive at the latest. The
 * server sends it (`liveChatDeletionDate`) for a live chat that ended or that
 * the counsellor archived: its anonymous clean-up runs hourly and takes the
 * chat 47 hours after its last status change, so at the latest after 48 hours.
 */
export const DELETED_WITHIN_MS = 48 * 60 * 60 * 1000;

export const deletionDeadlineOf = (
	deletionDate: string | null | undefined,
	endedAtSeconds?: number | string | null
): number | null => {
	const due = deletionDate ? Date.parse(deletionDate) : NaN;
	if (Number.isFinite(due)) return due;
	// Older backends send no date: an ended chat's last message (the end
	// notice, filled in from Matrix) plus 48 hours.
	const endedAt = Number(endedAtSeconds);
	return Number.isFinite(endedAt) && endedAt > 0
		? endedAt * 1000 + DELETED_WITHIN_MS
		: null;
};

/**
 * The chip on a list card that says until when an archived chat stays
 * readable. A live chat's clean-up (below) and a chat the advice seeker
 * deleted (FE#2974, `PendingDeletionListNote`) share it.
 */
export const DeletionDeadlineChip = ({
	children,
	testId
}: {
	/** Already translated. */
	children: React.ReactNode;
	testId?: string;
}) => (
	<span className="sessionsListItem__liveChatDeletion" data-cy={testId}>
		{children}
	</span>
);

/**
 * A live chat in the counsellor's archive stays readable until its clean-up
 * (product decision, Dec 2026). The card says by when.
 */
export const LiveChatDeletionNote = ({
	deletionDate,
	endedAtSeconds
}: {
	deletionDate: string | null | undefined;
	/** Fallback for an ended live chat while the server sends no date. */
	endedAtSeconds?: number | string | null;
}) => {
	const { t: translate, i18n } = useTranslation();
	const deadline = deletionDeadlineOf(deletionDate, endedAtSeconds);
	if (deadline === null) return null;
	const date = new Date(deadline).toLocaleString(
		i18n?.language?.split('@')[0] || 'de',
		{
			weekday: 'short',
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		}
	);
	return (
		<DeletionDeadlineChip>
			{translate('liveChat.archive.deletedBy', { date })}
		</DeletionDeadlineChip>
	);
};
