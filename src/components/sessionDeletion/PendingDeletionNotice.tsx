import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { ChatSystemMessageCard } from '../message/ChatSystemMessageCard';
import { formatDeletionDueAt } from './deletionWindow';
import { PendingDeletion } from './pendingDeletion';
import './sessionDeletion.styles.scss';

export interface PendingDeletionNoticeProps {
	pending: PendingDeletion;
	/** The advice seeker's display name, never the login; empty means unknown. */
	name?: string | null;
}

/**
 * ORISO-Frontend#2974, ADR-049 D1: the counsellor's notice at the top of a
 * chat the advice seeker deleted (or whose account they deleted). The chat
 * stays readable until the window ends; the notice says until when. In a
 * deleted Gesprächskreis everybody reads it (#2730).
 */
export const PendingDeletionNotice = ({
	pending,
	name
}: PendingDeletionNoticeProps) => {
	const { t: translate, i18n } = useTranslation();
	const who = name?.trim() || translate('sessionDeletion.counsellor.someone');
	const dueAt = formatDeletionDueAt(pending.dueAt, i18n.language, translate);
	if (pending.kind === 'circle') {
		return (
			<div className="pendingDeletionNotice">
				<ChatSystemMessageCard
					title={translate('sessionDeletion.circle.title')}
					dataCy="pending-deletion-notice"
					testId="pending-deletion-notice"
				>
					<p className="pendingDeletionNotice__text">
						{translate('sessionDeletion.circle.readableUntil', {
							dueAt: dueAt ?? ''
						})}
					</p>
				</ChatSystemMessageCard>
			</div>
		);
	}
	return (
		<div className="pendingDeletionNotice">
			<ChatSystemMessageCard
				title={translate(
					pending.kind === 'account'
						? 'sessionDeletion.counsellor.accountTitle'
						: 'sessionDeletion.counsellor.chatTitle',
					{ name: who }
				)}
				dataCy="pending-deletion-notice"
				testId="pending-deletion-notice"
			>
				<p className="pendingDeletionNotice__text">
					{dueAt
						? translate(
								'sessionDeletion.counsellor.readableUntil',
								{
									dueAt
								}
							)
						: translate(
								'sessionDeletion.counsellor.readableForNow'
							)}
				</p>
			</ChatSystemMessageCard>
		</div>
	);
};
