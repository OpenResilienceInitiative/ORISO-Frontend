import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { formatDeletionDay } from './deletionWindow';
import { PendingDeletion } from './pendingDeletion';

/**
 * ORISO-Frontend#2974: the line on a list card of a chat that waits for its
 * deletion. The counsellor reads "Noch lesbar bis 25.12.", the advice seeker
 * "Wird am 25.12. gelöscht". Same chip as the live-chat deletion note.
 */
export const PendingDeletionListNote = ({
	pending,
	viewer
}: {
	pending: PendingDeletion;
	viewer: 'counsellor' | 'seeker';
}) => {
	const { t: translate, i18n } = useTranslation();
	const day = formatDeletionDay(pending.dueAt, i18n.language);
	const base = `sessionDeletion.${viewer}`;
	return (
		<span
			className="sessionsListItem__liveChatDeletion"
			data-cy="pending-deletion-list-note"
		>
			{day
				? translate(`${base}.listNote`, { day })
				: translate(`${base}.listNoteUnknown`)}
		</span>
	);
};
