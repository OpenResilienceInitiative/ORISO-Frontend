import * as React from 'react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { logout } from '../logout/logout';
import type { ChatEndedBy } from '../message/messageConstants';

/**
 * The guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo). A hard dialog: it cannot be closed and the composer behind
 * it is locked.
 *
 * The guest's account went with the chat — the finish deactivated it on the
 * server, whether the guest deleted it ("Konto löschen") or the counsellor
 * ended the chat. The dialog says so: the account is deleted, removed for
 * good after 48 hours, and the counselling is archived with the counsellor.
 * The one way on is to sign out.
 */
export const LiveChatEndedDialog = ({
	endedBy
}: {
	endedBy: ChatEndedBy | null;
}) => {
	const { t: translate } = useTranslation();
	const [signingOut, setSigningOut] = useState(false);

	const byGuest = endedBy === 'ADVICE_SEEKER';
	const reason =
		endedBy === 'CONSULTANT'
			? 'liveChat.ended.byCounsellor'
			: byGuest
				? 'liveChat.ended.deletedByGuest'
				: 'liveChat.ended.description';

	return (
		<M3Dialog
			title={translate(
				byGuest ? 'liveChat.ended.deletedTitle' : 'liveChat.ended.title'
			)}
			description={translate(reason)}
			closable={false}
			// Only signing out closes it.
			onClose={() => undefined}
			actions={[
				{
					label: translate('liveChat.ended.logout'),
					onClick: () => {
						if (signingOut) return;
						setSigningOut(true);
						// The account is deleted, so there is no recovery key to
						// show (#1096 D5): forget the device without asking.
						// A failed sign-out must not leave the button dead.
						Promise.resolve(
							logout(true, undefined, undefined, 'forget')
						).catch(() => setSigningOut(false));
					},
					primary: true,
					disabled: signingOut
				}
			]}
		>
			<p>{translate('liveChat.ended.deletionNotice')}</p>
		</M3Dialog>
	);
};
