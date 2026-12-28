import { getModality, Modality } from '../session/getModality';
import type { ExtendedSessionInterface } from '../../globalState/helpers/stateHelpers';

interface GroupChatAuthorizationSession {
	consultant?: { id?: string };
	item?: { moderators?: string[] };
}

interface GroupChatAuthorizationUser {
	userId?: string;
}

interface V2GroupChatSession {
	isGroup?: boolean;
	item?: {
		modality?: string;
		consultingType?: number;
	};
}

export const isV2GroupChatSession = ({
	isGroup,
	item
}: V2GroupChatSession): boolean =>
	Boolean(
		isGroup && ['TEXT', 'AUDIO', 'VIDEO'].includes(item?.modality || '')
	);

export const isGroupChatOwner = (
	activeSession: GroupChatAuthorizationSession,
	userData?: GroupChatAuthorizationUser
) => {
	if (activeSession.consultant?.id && userData?.userId) {
		return activeSession.consultant.id === userData.userId;
	} else {
		return false;
	}
};

/**
 * The public name of whoever leads the group now, for every participant
 * (#2974). The server's participant list already applies the naming rule of
 * the chat; a name it cannot resolve comes as the plain id and is left out.
 */
export const groupChatLeadName = (item?: {
	participants?: {
		consultantId?: string;
		role?: string;
		displayName?: string;
	}[];
}): string | undefined => {
	const lead = item?.participants?.find(({ role }) => role === 'OWNER');
	const name = lead?.displayName?.trim();
	return name && name !== lead?.consultantId ? name : undefined;
};

export const canEditGroupChatSettings = (
	activeSession: ExtendedSessionInterface,
	userData?: GroupChatAuthorizationUser
): boolean =>
	activeSession.isGroup === true &&
	activeSession.item?.active === false &&
	// FE#2730: a deleted circle waits read-only in the archive.
	!activeSession.item?.deletionDueAt &&
	getModality(activeSession) === Modality.SELF_HELP &&
	isGroupChatOwner(activeSession, userData);

/** FE#2730: only the owner deletes a self-help circle, running or not. */
export const canDeleteCircle = (
	activeSession: ExtendedSessionInterface,
	userData?: GroupChatAuthorizationUser
): boolean =>
	activeSession.isGroup === true &&
	!activeSession.item?.deletionDueAt &&
	getModality(activeSession) === Modality.SELF_HELP &&
	isGroupChatOwner(activeSession, userData);

export const canModerateGroupChat = (
	activeSession: GroupChatAuthorizationSession,
	userData?: GroupChatAuthorizationUser
): boolean =>
	Boolean(
		userData?.userId &&
			(isGroupChatOwner(activeSession, userData) ||
				activeSession.item?.moderators?.includes(userData.userId))
	);

interface GroupChatJoinViewOptions {
	isGroup: boolean;
	active?: boolean;
	subscribed?: boolean;
	isBanned: boolean;
	/** FE#2730: deleted and readable in the archive; there is no start to wait for. */
	isDeleted?: boolean;
}

export const shouldShowGroupChatJoinView = ({
	isGroup,
	active,
	subscribed,
	isBanned,
	isDeleted = false
}: GroupChatJoinViewOptions): boolean =>
	isGroup && ((!active && !isDeleted) || !subscribed || isBanned);

type ModalitySession = Parameters<typeof getModality>[0];

export interface GroupChatWaitingAreaVisibility {
	/** The countdown clock ("Ihr Gruppen-Chat beginnt …") plus its calendar slot. */
	showCountdown: boolean;
	/** The cycling netiquette rules. */
	showRules: boolean;
	/** The standalone `"Spielregeln" des Chats` headline above the rules. */
	showRulesHeadline: boolean;
}

/**
 * Which parts of the group-chat waiting area a join view may render.
 *
 * The waiting area — countdown clock, "add to calendar", the netiquette
 * spotlight and the asker-facing "Die Moderation öffnet die Gruppe gleich" copy —
 * belongs to *scheduled* group chats with askers (self-help circles). Internal
 * team chats (ADR-006 `Modality.INTERNAL_GROUP`) are persistent rooms for
 * colleagues: there is no session to wait for, so counting down to one is
 * meaningless there and is not rendered at all (#979). The join/start button
 * itself stays — the room still has to be opened server-side before messages
 * can flow.
 */
export const getGroupChatWaitingAreaVisibility = (
	session: ModalitySession,
	plannedStart: Date | null
): GroupChatWaitingAreaVisibility => {
	if (getModality(session) === Modality.INTERNAL_GROUP) {
		return {
			showCountdown: false,
			showRules: false,
			showRulesHeadline: false
		};
	}

	const showCountdown = Boolean(plannedStart);
	return {
		showCountdown,
		showRules: true,
		// The countdown carries its own headline; a second static one above it
		// would just repeat the frame.
		showRulesHeadline: !showCountdown
	};
};

export interface StoppedGroupChatItem {
	id?: number;
	matrixRoomId?: string | null;
	repetitive?: boolean;
}

/**
 * The session ids to drop from the list once a group chat was stopped: a single
 * chat is deleted and goes now; a series rolls on to its next room and stays (null).
 */
export const getStoppedGroupChatRemovalIds = (
	item: StoppedGroupChatItem
): string[] | number[] | null => {
	if (item.repetitive) return null;
	if (item.matrixRoomId) return [item.matrixRoomId];
	return item.id === undefined ? null : [item.id];
};
