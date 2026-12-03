import * as React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { logout } from '../logout/logout';
import type { ChatEndedBy } from '../message/messageConstants';

/** The existing conversion page: keep the user name, register. */
const CONVERSION_PATH = '/live-chat/convert';

/**
 * The guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo). A hard dialog: it cannot be closed, the composer behind it
 * is locked, and the guest chooses what happens to their access:
 *
 * - **Mit meinem Benutzernamen weitermachen**: the conversion page, which
 *   keeps the rolled user name for a lasting account (e.g. another
 *   counselling centre).
 * - **Zugang löschen**: two steps, as leaving the queue (#893): an anonymous
 *   account has no e-mail and no recovery. The finish already deactivated it
 *   on the server; this signs the guest out, and the chat is deleted with
 *   the server's clean-up.
 */
export const LiveChatEndedDialog = ({
	endedBy,
	topicId
}: {
	endedBy: ChatEndedBy | null;
	/** The chat's topic, so the new account starts on it. */
	topicId?: number;
}) => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [deleting, setDeleting] = useState(false);

	const reason =
		endedBy === 'CONSULTANT'
			? 'liveChat.ended.byCounsellor'
			: 'liveChat.ended.description';

	const actions = confirmDelete
		? [
				{
					label: translate('liveChat.ended.deleteBack'),
					onClick: () => setConfirmDelete(false),
					disabled: deleting
				},
				{
					label: translate('liveChat.ended.deleteConfirm'),
					onClick: () => {
						if (deleting) return;
						setDeleting(true);
						// A failed sign-out must not leave both buttons dead.
						Promise.resolve(logout()).catch(() =>
							setDeleting(false)
						);
					},
					primary: true,
					disabled: deleting
				}
			]
		: [
				{
					label: translate('liveChat.ended.delete'),
					onClick: () => setConfirmDelete(true)
				},
				{
					label: translate('liveChat.ended.continue'),
					onClick: () =>
						navigate(CONVERSION_PATH, { state: { topicId } }),
					primary: true
				}
			];

	return (
		<M3Dialog
			title={translate('liveChat.ended.title')}
			description={translate(reason)}
			closable={false}
			// Only a choice closes it.
			onClose={() => undefined}
			severity={confirmDelete ? 'error' : undefined}
			actions={actions}
		>
			<p>
				{translate(
					confirmDelete
						? 'liveChat.ended.deleteConfirmText'
						: 'liveChat.ended.deletionNotice'
				)}
			</p>
		</M3Dialog>
	);
};
