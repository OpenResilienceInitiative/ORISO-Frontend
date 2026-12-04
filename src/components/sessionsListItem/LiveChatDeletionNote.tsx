import * as React from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The server deletes a finished anonymous chat after 2820 minutes, checked
 * hourly (`user.anonymous.deleteworkflow`): at the latest 48 hours.
 */
const DELETED_WITHIN_MS = 48 * 60 * 60 * 1000;

/** When the chat is gone at the latest; its last message is the end notice. */
export const deletionDeadlineOf = (
	endedAtSeconds: number | string | null | undefined
): number | null => {
	const endedAt = Number(endedAtSeconds);
	return Number.isFinite(endedAt) && endedAt > 0
		? endedAt * 1000 + DELETED_WITHIN_MS
		: null;
};

/**
 * A finished live chat is in the counsellor's archive by itself, read-only,
 * until its clean-up (Staging demo, Dec 2026). The card says by when.
 */
export const LiveChatDeletionNote = ({
	endedAtSeconds
}: {
	endedAtSeconds: number | string | null | undefined;
}) => {
	const { t: translate, i18n } = useTranslation();
	const deadline = deletionDeadlineOf(endedAtSeconds);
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
		<span className="sessionsListItem__liveChatDeletion">
			{translate('liveChat.archive.deletedBy', { date })}
		</span>
	);
};
