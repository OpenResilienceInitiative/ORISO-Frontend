import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
	DeclineReply,
	declineReplyText
} from '../call/declineReply/declineReply';
import { ChatSystemMessageCard } from './ChatSystemMessageCard';

export interface DeclineReplyMessageProps {
	reply: DeclineReply;
	/** Who could not talk; shown to everybody else. */
	byName?: string;
	isMyMessage?: boolean;
	/** The writer's avatar: this is their message, not the platform's. */
	authorAvatar?: React.ReactNode;
	/** "11:17" */
	timestamp?: string;
}

/**
 * "Ich kann gerade nicht sprechen" in the chat (FE#2584): what a counsellor
 * answered to a call, in the reader's own language.
 */
export const DeclineReplyMessage = ({
	reply,
	byName,
	isMyMessage = false,
	authorAvatar,
	timestamp
}: DeclineReplyMessageProps) => {
	const { t, i18n } = useTranslation();
	return (
		<ChatSystemMessageCard
			title={t('calls.declineReply.cardTitle')}
			subtitle={isMyMessage ? undefined : byName}
			isMyMessage={isMyMessage}
			avatar={authorAvatar}
			timestamp={timestamp}
			dataCy="decline-reply-message"
		>
			<p style={{ margin: 0 }}>
				{declineReplyText(t, i18n?.language, reply)}
			</p>
		</ChatSystemMessageCard>
	);
};
