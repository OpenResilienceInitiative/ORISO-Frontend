import * as React from 'react';
import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { logout } from '../logout/logout';
import { UserDataContext } from '../../globalState';
import { useLiveChatAccount } from '../liveChatConversion/lastingLiveChatAccount';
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
 * Then the one way on is to sign out.
 *
 * FE#2798: where the tenant lets guests keep their account, the server offers
 * the conversion and the dialog adds "keep my user name" next to signing out.
 */
export const LiveChatEndedDialog = ({
	endedBy,
	topicId
}: {
	endedBy: ChatEndedBy | null;
	/** The chat's topic, so a kept account starts on it. */
	topicId?: number;
}) => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const userId = useContext(UserDataContext)?.userData?.userId;
	const [signingOut, setSigningOut] = useState(false);

	const byGuest = endedBy === 'ADVICE_SEEKER';
	// Whoever deleted the account themselves is not asked to keep it.
	const account = useLiveChatAccount(!byGuest, userId);
	const offered = account.conversionOffered;
	const reason = offered
		? endedBy === 'CONSULTANT'
			? 'liveChat.ended.keepByCounsellor'
			: 'liveChat.ended.keepDescription'
		: endedBy === 'CONSULTANT'
			? 'liveChat.ended.byCounsellor'
			: byGuest
				? 'liveChat.ended.deletedByGuest'
				: 'liveChat.ended.description';

	// A hard dialog must not change its words while someone reads them.
	if (!byGuest && userId && !account.answered) return null;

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
						// A failed sign-out must not leave the button dead.
						Promise.resolve(logout()).catch(() =>
							setSigningOut(false)
						);
					},
					primary: !offered,
					disabled: signingOut
				},
				...(offered
					? [
							{
								label: translate('liveChat.ended.continue'),
								onClick: () =>
									navigate('/live-chat/convert', {
										state: { topicId }
									}),
								primary: true,
								disabled: signingOut
							}
						]
					: [])
			]}
		>
			<p>
				{translate(
					offered
						? 'liveChat.ended.keepNotice'
						: 'liveChat.ended.deletionNotice'
				)}
			</p>
		</M3Dialog>
	);
};
