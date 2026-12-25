import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { formatDeletionDay, formatDeletionMoment } from './deletionWindow';
import { PendingDeletion } from './pendingDeletion';
import { DeletionDeadlineChip } from '../sessionsListItem/LiveChatDeletionNote';

/**
 * ORISO-Frontend#2974: the line on a list card of a chat that waits for its
 * deletion, on the live-chat deletion chip. The counsellor reads "Noch
 * lesbar bis 25.12.", the advice seeker "Wird am 25.12. gelöscht".
 */
export const PendingDeletionListNote = ({
	pending,
	viewer
}: {
	pending: PendingDeletion;
	viewer: 'counsellor' | 'seeker';
}) => {
	const { t: translate, i18n } = useTranslation();
	// #3120: the advice seeker also reads the time when the end is near.
	const day =
		viewer === 'seeker'
			? formatDeletionMoment(pending.dueAt, i18n.language, translate)
			: formatDeletionDay(pending.dueAt, i18n.language);
	const base = `sessionDeletion.${viewer}`;
	return (
		<DeletionDeadlineChip testId="pending-deletion-list-note">
			{day
				? translate(`${base}.listNote`, { day })
				: translate(`${base}.listNoteUnknown`)}
		</DeletionDeadlineChip>
	);
};
