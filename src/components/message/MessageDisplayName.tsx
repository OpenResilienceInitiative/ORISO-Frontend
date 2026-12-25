import * as React from 'react';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { AgencyLine } from './AgencyLine';
import {
	type AgencyLineParts,
	formatMessagePersonName
} from './messageNameUtils';

interface MessageDisplayNameProps {
	isUser: Boolean;
	isMyMessage: Boolean;
	type: 'user' | 'consultant' | 'self' | 'system';
	userId: string;
	username: string;
	displayName?: string;
	/** Canonical session alias; retain its exact spelling and numeric suffix. */
	resolvedDisplayName?: string;
	firstName?: string;
	lastName?: string;
	/**
	 * Quiet second line under the name — the counselling centre and its
	 * postcode for messages written by a counsellor (Figma "Message Recipient
	 * Header", App.Oriso 9229:24595). Missing renders nothing at all, so the
	 * header keeps its single-line height everywhere else.
	 */
	agency?: AgencyLineParts | null;
}

export const MessageDisplayName = ({
	type,
	username,
	displayName,
	resolvedDisplayName,
	firstName,
	lastName,
	agency
}: MessageDisplayNameProps) => {
	const { t: translate } = useTranslation();

	const getUsernameWithPrefix = useCallback(() => {
		if (type === 'system') {
			return translate('message.systemNotification');
		} else {
			return formatMessagePersonName(
				displayName,
				username,
				firstName,
				lastName
			);
		}
	}, [displayName, firstName, lastName, type, translate, username]);

	return (
		<div className="messageItem__nameBlock">
			<div
				className={`messageItem__username messageItem__username--${type}`}
			>
				{resolvedDisplayName ?? getUsernameWithPrefix()}
			</div>
			{agency && (
				<AgencyLine
					agency={agency}
					side="incoming"
					className="messageItem__usernameSubtitle"
					iconClassName="messageItem__usernameSubtitleIcon"
				/>
			)}
		</div>
	);
};
