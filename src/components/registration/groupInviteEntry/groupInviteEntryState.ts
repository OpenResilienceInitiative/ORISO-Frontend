import {
	parseGroupChatInviteId,
	resolveGroupChatInvite
} from '../../groupChat/groupChatInviteLink';
import { getCounsellingDpaFailure } from '../../../api/counsellingDpaFailure';
/**
 * Self-help group invite entry (#1499, FE#1289): `/login?gcid=<id>&aid=<agency>`
 * brings a newcomer to the designed entry screen (Storybook "0a — Eintritt:
 * ohne Konto") instead of topic → postcode → agency. The link already names
 * the agency; the topic follows from it when the agency has exactly one.
 */

/** Steps the entry screen covers: the link answers the first three. */
const INVITE_ENTRY_STEP_NAMES = [
	'topic-selection',
	'zipcode',
	'agency-selection',
	'account-data'
];

/** Router state of the entry's "Einloggen": show the form, do not bounce back. */
export const INVITE_LOGIN_STATE = { inviteLogin: true } as const;

export const getGroupInviteLoginProps = (
	gcid?: string | null,
	aid?: string | null
) => {
	const inviteId = gcid?.trim();
	if (!inviteId || !parseGroupChatInviteId(inviteId)) return {};

	const params = new URLSearchParams({ gcid: inviteId });
	const agencyId = aid?.trim();
	if (agencyId) params.set('aid', agencyId);

	return { loginParams: params.toString(), loginState: INVITE_LOGIN_STATE };
};

export const isInviteLoginState = (state: unknown): boolean =>
	Boolean(
		state &&
			typeof state === 'object' &&
			(state as { inviteLogin?: unknown }).inviteLogin === true
	);

const present = (value?: string | null) => Boolean(value?.trim());

export const shouldOpenGroupInviteEntry = ({
	gcid,
	aid,
	hasSession,
	loginChosen
}: {
	gcid?: string | null;
	aid?: string | null;
	hasSession: boolean;
	loginChosen: boolean;
}): boolean => present(gcid) && present(aid) && !hasSession && !loginChosen;

export const buildGroupInviteEntryPath = (gcid: string, aid: string) =>
	`/registration/account-data?${new URLSearchParams({
		gcid: gcid.trim(),
		aid: aid.trim()
	}).toString()}`;

export const getGroupInviteTopicId = (
	agency?: { topicIds?: number[] | null } | null
): number | null => {
	const ids = Array.from(new Set(agency?.topicIds ?? []));
	return ids.length === 1 ? ids[0] : null;
};

export type GroupInviteEntryState =
	| 'none'
	| 'invalid'
	| 'pending'
	| 'entry'
	| 'steps';

export const resolveGroupInviteEntry = ({
	gcid,
	aid,
	agency,
	mainTopic,
	stepNames,
	consultingTypeReady
}: {
	gcid?: string | null;
	aid?: string | null;
	agency?: { id?: number; topicIds?: number[] | null } | null;
	mainTopic?: { id?: number } | null;
	stepNames: string[];
	consultingTypeReady: boolean;
}): GroupInviteEntryState => {
	if (!present(gcid) || !present(aid)) {
		return 'none';
	}
	// Otherwise the join would register an ordinary account with a password nobody saw (#921).
	if (!parseGroupChatInviteId(gcid)) {
		return 'invalid';
	}
	if (!agency) {
		return 'steps';
	}
	if (!consultingTypeReady) {
		return 'pending';
	}
	// Age or state asked by the consulting type: only the steps can collect them.
	if (stepNames.some((name) => !INVITE_ENTRY_STEP_NAMES.includes(name))) {
		return 'steps';
	}
	const topicId = getGroupInviteTopicId(agency);
	if (topicId == null) {
		return 'steps';
	}
	return mainTopic?.id === topicId ? 'entry' : 'pending';
};

/**
 * The group a registration joins instead of opening a counselling enquiry
 * (#1499), with the invite token its link carries (ORISO-UserService#1237):
 * kept for this tab since the first load took it out of the address (#1684),
 * or still in an old `gcid=<id>.<token>`. Only when the person registers at the agency the
 * link names; an agency picked in the steps is an ordinary counselling
 * registration.
 */
export const getGroupJoin = ({
	gcid,
	aid,
	agencyId
}: {
	gcid?: string | null;
	aid?: string | null;
	agencyId?: string | number | null;
}): { chatId: number; inviteToken?: string } | undefined => {
	const invite = resolveGroupChatInvite(gcid);
	if (!invite || !present(aid) || String(agencyId ?? '') !== aid.trim()) {
		return undefined;
	}
	return invite.inviteToken
		? { chatId: Number(invite.seriesId), inviteToken: invite.inviteToken }
		: { chatId: Number(invite.seriesId) };
};

/**
 * The server refused the group the registration names: 403 wrong invite token,
 * 404 unknown group (UserService `GroupInviteRegistration`). A 400 counts only
 * with its reason, because plain validation errors are 400 too.
 */
export const GROUP_INVITE_INVALID_REASON = 'GROUP_INVITE_INVALID';

export const isGroupInviteRefusal = (error: unknown): boolean => {
	if (!(error instanceof Response) || getCounsellingDpaFailure(error)) {
		return false;
	}
	if (error.status === 400) {
		return error.headers.get('X-Reason') === GROUP_INVITE_INVALID_REASON;
	}
	return error.status === 403 || error.status === 404;
};
