import {
	formatGroupChatInviteId,
	GROUP_CHAT_INVITE_QUERY_KEY,
	takeGroupChatInviteFromUrl
} from './groupChatInviteLink';
import { rememberGroupInviteToken } from './groupInviteTokenMemory';

/**
 * Keep the token of the invite in `href` for this tab and answer the address
 * to show instead, or null when `href` carries no invite token. When the tab
 * cannot keep it across a document load (storage blocked), the address keeps
 * it in `gcid` as an old link did, so login and registration still work.
 */
const keepInviteToken = (href: string): string | null => {
	const invite = takeGroupChatInviteFromUrl(href);
	if (!invite) return null;
	if (rememberGroupInviteToken(invite.seriesId, invite.inviteToken)) {
		return invite.url;
	}
	const url = new URL(invite.url);
	url.searchParams.set(
		GROUP_CHAT_INVITE_QUERY_KEY,
		formatGroupChatInviteId(invite.seriesId, invite.inviteToken)
	);
	return url.toString();
};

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
		const url = keepInviteToken(window.location.href);
		if (url) window.history.replaceState(window.history.state, '', url);
	} catch {
		/* Never let the clean-up stop the app from starting. */
	}
};

/**
 * An invite link that differs from the open page only by its fragment does
 * not load the page again, so `captureGroupChatInvite` never sees it. Take
 * the token then and load the cleaned address, which names the group in the
 * query and so is read by the app like any other invite. Returns the stop.
 */
export const watchGroupChatInviteFragment = (
	load: (url: string) => void = (url) => window.location.replace(url)
): (() => void) => {
	const onHashChange = () => {
		try {
			const url = keepInviteToken(window.location.href);
			if (url) load(url);
		} catch {
			/* The page stays as it is. */
		}
	};
	window.addEventListener('hashchange', onHashChange);
	return () => window.removeEventListener('hashchange', onHashChange);
};
