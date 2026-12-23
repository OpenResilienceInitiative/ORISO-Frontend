import type { UserDataInterface } from '../globalState/interfaces';
import {
	getModalityIfKnown,
	Modality
} from '../components/session/getModality';

/**
 * Whether this account belongs to a live-chat guest: an advice seeker whose
 * only conversations are live chats.
 *
 * A guest holds a normal account with the role `user` and a rolled name
 * (ADR-038, ADR-041), so neither a role nor the name tells them apart. The
 * server's list of the account's own conversations does (#3081). Someone who
 * also has written counselling is not a guest, and neither is an account
 * without conversations.
 */
export const isLiveChatGuest = (
	userData?: Pick<UserDataInterface, 'sessions'> | null
): boolean =>
	Boolean(userData?.sessions?.length) &&
	userData.sessions.every(
		(session) =>
			getModalityIfKnown({ item: session as never }) ===
			Modality.LIVE_CHAT
	);
