import { takeGroupChatInviteFromUrl } from './groupChatInviteLink';
import { rememberGroupInviteToken } from './groupInviteTokenMemory';

/**
 * #1684: an invite link's token must not stay in the address bar, the
 * back-button history or a screenshot. Run once on the first load, before the
 * router reads the address: keep the token for this tab and replace the
 * current history entry with an address that only names the group. Old
 * `?gcid=<n>.<token>` links are cleaned the same way; their first request has
 * reached the server already and cannot be undone.
 */
export const captureGroupChatInvite = (): void => {
	try {
		const invite = takeGroupChatInviteFromUrl(window.location.href);
		if (!invite) return;
		rememberGroupInviteToken(invite.seriesId, invite.inviteToken);
		window.history.replaceState(window.history.state, '', invite.url);
	} catch {
		/* Never let the clean-up stop the app from starting. */
	}
};
