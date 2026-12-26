import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Text } from '../text/Text';
import { deletionWindowPhrase } from './deletionWindow';

/**
 * ORISO-Frontend#2974, ADR-044/049: the sentence the live-chat guest reads in
 * "Konto löschen" before ending the chat: how long the counsellor can still
 * read it. No date: the window starts only when the guest confirms. No
 * password here; a live-chat guest may not have one.
 */
export const LiveChatDeletionWindowNote = ({
	windowMs
}: {
	windowMs: number;
}) => {
	const { t: translate } = useTranslation();
	return (
		<div data-cy="live-chat-deletion-window">
			<Text
				text={translate('sessionDeletion.liveChat.window', {
					window: deletionWindowPhrase(windowMs, translate)
				})}
				type="standard"
			/>
		</div>
	);
};
