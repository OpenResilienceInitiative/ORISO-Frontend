/**
 * Matrix user IDs that must be filtered out of user-facing member lists.
 *
 * The client filters two classes of non-human account before rendering
 * recipients or member lists:
 *
 * 1. `@system` — the app's own system-notice sender across every deployment.
 * 2. `@notification:caritas.local` — the notification sender of the
 *    pre-ADR-005 homeserver, which survives in older-provisioned rooms.
 *    Only that account is filtered, not the whole `caritas.local` server:
 *    Staging still runs that `server_name`, so its counsellors, supervisors
 *    and advice seekers carry the same suffix and must stay visible
 *    (ORISO-Frontend#2830; history in #968 remnant 4).
 *
 * People lists, including the header and side-panel participant stacks,
 * use the additive `isTechnicalMatrixUser` predicate below for reserved
 * group/agency service identities.
 */

/**
 * Matches Matrix accounts on the legacy Caritas homeserver (pre-ADR-005).
 * A Matrix ID is `@localpart:homeserver`, so the homeserver appears after a
 * colon — the previous inline checks looked for `@caritas.local` and therefore
 * never matched a real legacy ID like `@notification:caritas.local`.
 */
export const LEGACY_MATRIX_HOMESERVER_SUFFIX = ':caritas.local';

const LEGACY_NOTIFICATION_USER = `@notification${LEGACY_MATRIX_HOMESERVER_SUFFIX}`;

/**
 * True for Matrix system accounts (`@system`) and the legacy notification
 * sender. Never true for a human counsellor or advice seeker, on any
 * homeserver — including one still named `caritas.local`.
 */
export const isSystemMatrixUser = (
	userId: string | null | undefined
): boolean => {
	if (!userId) {
		return false;
	}
	return userId.includes('@system') || userId === LEGACY_NOTIFICATION_USER;
};

/**
 * The account that owns the technical session behind every group chat of a
 * Träger (`group-chat-system[-<tenant>|-default]`, UserService
 * `CreateChatFacade`), as a Matrix ID or a bare username. Never a person.
 */
export const isGroupChatSystemUser = (
	userId: string | null | undefined
): boolean =>
	/^@?group-chat-system(?:-(?:\d+|default))?(?::|$)/.test(userId || '');

/**
 * Technical provisioning identities are never people in headers or recipients.
 * `group-chat-system[-<tenant>|-default]` also arrives as a bare username from
 * the session DTO, so the leading `@` and the homeserver part are optional.
 */
export const isTechnicalMatrixUser = (
	userId: string | null | undefined
): boolean =>
	isSystemMatrixUser(userId) ||
	isGroupChatSystemUser(userId) ||
	/^@?agency-\d+-service(?::|$)/.test(userId || '');
