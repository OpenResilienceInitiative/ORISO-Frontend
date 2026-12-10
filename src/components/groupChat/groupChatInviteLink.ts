import { groupInviteTokenFor } from './groupInviteTokenMemory';

/**
 * `aid` is the group's Beratungsstelle. Before login a newcomer cannot look the
 * group up, so without it registration falls back to topic → postcode → agency,
 * where the group's own agency is often not listed (#1499, gcid=19 on dev).
 */
/**
 * An invite id is `<seriesId>.<inviteToken>` (ORISO-UserService#1237). The
 * number alone is guessable, so the server only lets someone join who also
 * holds the token.
 *
 * #1684: the token is never in a URL a server sees. A new link carries the id
 * in the fragment (`#gc=<seriesId>.<token>`), which the browser does not send;
 * the first load (`captureGroupChatInvite`) keeps the token for the tab and
 * leaves only `?gcid=<seriesId>` in the address, which login, registration and
 * the post-login redirect pass along as before. Old `?gcid=<n>.<token>` links
 * are read the same way.
 */
export const formatGroupChatInviteId = (
	seriesId: number | string,
	inviteToken?: string | null
) => (inviteToken ? `${seriesId}.${inviteToken}` : String(seriesId));

const INVITE_ID = /^(\d+)(?:\.([A-Za-z0-9_-]+))?$/;

/** The query key that names the group (number only after the first load). */
export const GROUP_CHAT_INVITE_QUERY_KEY = 'gcid';
/** The fragment key a new link carries the invite id in (#1684). */
export const GROUP_CHAT_INVITE_FRAGMENT_KEY = 'gc';

/** The group number and token of a `gcid`, or null when it is not one. */
export const parseGroupChatInviteId = (
	gcid?: string | null
): { seriesId: string; inviteToken?: string } | null => {
	const match = INVITE_ID.exec(gcid?.trim() ?? '');
	if (!match) {
		return null;
	}
	return match[2]
		? { seriesId: match[1], inviteToken: match[2] }
		: { seriesId: match[1] };
};

/**
 * The invite id with its token: the one it carries itself, or else the one
 * this tab kept when the link was opened (#1684).
 */
export const resolveGroupChatInvite = (
	gcid?: string | null
): { seriesId: string; inviteToken?: string } | null => {
	const invite = parseGroupChatInviteId(gcid);
	if (!invite || invite.inviteToken) {
		return invite;
	}
	const inviteToken = groupInviteTokenFor(invite.seriesId);
	return inviteToken ? { ...invite, inviteToken } : invite;
};

/**
 * The invite a page address carries (`#gc=` or an old `?gcid=<n>.<token>`),
 * with the address it should show instead: the token gone, the group named by
 * `?gcid=<n>`, everything else kept. Null when the address carries no token.
 */
export const takeGroupChatInviteFromUrl = (
	href: string
): { seriesId: string; inviteToken: string; url: string } | null => {
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	/* Split by hand so the rest of the fragment stays byte for byte. */
	const fragment = url.hash.replace(/^#/, '').split('&');
	const isInvitePart = (part: string) =>
		part.startsWith(`${GROUP_CHAT_INVITE_FRAGMENT_KEY}=`);
	const fromFragment = parseGroupChatInviteId(
		fragment
			.find(isInvitePart)
			?.slice(GROUP_CHAT_INVITE_FRAGMENT_KEY.length + 1)
	);
	const fromQuery = parseGroupChatInviteId(
		url.searchParams.get(GROUP_CHAT_INVITE_QUERY_KEY)
	);
	const invite = fromFragment?.inviteToken ? fromFragment : fromQuery;
	if (!invite?.inviteToken) {
		return null;
	}
	url.searchParams.set(GROUP_CHAT_INVITE_QUERY_KEY, invite.seriesId);
	if (fragment.some(isInvitePart)) {
		const rest = fragment.filter((part) => !isInvitePart(part)).join('&');
		url.hash = rest ? `#${rest}` : '';
	}
	return {
		seriesId: invite.seriesId,
		inviteToken: invite.inviteToken,
		url: url.toString()
	};
};

/**
 * The invite link, or null while the group has no invite token: the server
 * rejects a number-only join (ORISO-UserService#1248), so such a link could
 * only lead to an error. Old number-only links are still parsed above.
 */
export const buildGroupChatInviteLink = (
	loginUrl: string,
	seriesId: number,
	agencyId?: number | null,
	inviteToken?: string | null
): string | null => {
	if (!inviteToken) {
		return null;
	}
	const url = new URL(loginUrl);
	if (agencyId != null) {
		url.searchParams.set('aid', String(agencyId));
	}
	url.hash = `${GROUP_CHAT_INVITE_FRAGMENT_KEY}=${formatGroupChatInviteId(
		seriesId,
		inviteToken
	)}`;
	return url.toString();
};

/**
 * The invite link for the host the app is running on right now (#1499).
 *
 * The origin is passed in (the caller gives `window.location.origin`) instead
 * of coming from configuration: invite mails pointed at the production host from a
 * dev host last week because a configured production URL won. A link shared
 * from dev, pre-dev or a Träger's own domain must lead back to that host.
 */
export const buildGroupChatInviteLinkForOrigin = (
	origin: string,
	seriesId: number,
	agencyId?: number | null,
	inviteToken?: string | null
): string | null =>
	buildGroupChatInviteLink(
		`${origin.replace(/\/+$/, '')}/login`,
		seriesId,
		agencyId,
		inviteToken
	);

export const currentHostGroupChatInviteLink = (
	seriesId: number,
	agencyId?: number | null,
	inviteToken?: string | null
): string | null =>
	buildGroupChatInviteLinkForOrigin(
		window.location.origin,
		seriesId,
		agencyId,
		inviteToken
	);
