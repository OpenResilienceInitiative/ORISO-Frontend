import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from '../text/Text';
import { dueAtFrom, formatDeletionDueAt } from './deletionWindow';

/**
 * ORISO-Frontend#2974, ADR-044/049: the sentence the live-chat guest reads in
 * "Konto löschen" before ending the chat: until when the counsellor can still
 * read it. No password here; a live-chat guest may not have one.
 */
export const LiveChatDeletionWindowNote = ({
	windowMs,
	now
}: {
	windowMs: number;
	/** The moment the dialog opened; defaults to now. */
	now?: number;
}) => {
	const { t: translate, i18n } = useTranslation();
	const [openedAt] = useState(() => now ?? Date.now());
	const dueAt = formatDeletionDueAt(
		dueAtFrom(openedAt, windowMs),
		i18n.language,
		translate
	);
	if (!dueAt) return null;
	return (
		<div data-cy="live-chat-deletion-window">
			<Text
				text={translate('sessionDeletion.liveChat.window', { dueAt })}
				type="standard"
			/>
		</div>
	);
};
