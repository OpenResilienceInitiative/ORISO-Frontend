import {
	CHANNEL_PARAM,
	SUPERVISION_CHANNEL_ID
} from '../../utils/channelRoute';
/**
 * FE#781 — visibility rules for the session-list "Chatroom Settings" menu.
 *
 * Kept free of React/API imports so the whole matrix stays unit-testable, in
 * the same spirit as `sessionNavigationPath` and `teamDiscussionHelpers`.
 *
 * The menu only renders actions that resolve to a real handler. Mute, Invite
 * More People and Summarize Chat deliberately have no flag here: no shipped
 * feature backs them yet (per-conversation mute is still open in FE#420, no
 * add-participant flow exists, no summarization workflow exists), so they are
 * absent rather than permanently disabled stubs.
 */
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { isTeamDiscussionAvailable } from '../teamDiscussion/teamDiscussionHelpers';

export interface ChatroomSettingsMenuInput {
	isAsker: boolean;
	isConsultant: boolean;
	/** Consultant viewing a colleague's session (read-only observer). */
	isSupervisorView: boolean;
	isSession: boolean;
	isEnquiry: boolean;
	isGroup: boolean;
	listType: SESSION_LIST_TYPES;
	isArchiveTab: boolean;
	/** In the archive by itself, read-only: neither archive nor dearchive. */
	isFinishedLiveChat: boolean;
	/**
	 * FE#2974, ADR-049 D3: the advice seeker deleted the chat or the account;
	 * it waits in the archive and only the advice seeker brings it back.
	 */
	isPendingDeletion?: boolean;
	isAgencyCounselling: boolean;
	teamDiscussionFeatureEnabled: boolean;
	hasExistingTeamDiscussion: boolean;
	/** Eligibility for the same editor the header menu opens. */
	canEditGroupChatSettings: boolean;
	/** The group chat is currently running (`session.item.active`). */
	isGroupChatActive: boolean;
	/** A materialized Matrix room exists, so the settings route is reachable. */
	hasMatrixRoom: boolean;
	/** The caller has joined the group (`session.item.subscribed`). */
	isGroupChatSubscribed: boolean;
	/** Owner or moderator of the group (`canModerateGroupChat`). */
	canModerateGroupChat: boolean;
	/** `session.item.moderators.length`; a sole moderator must not leave. */
	groupModeratorCount: number;
}

export interface ChatroomSettingsMenuVisibility {
	showArchive: boolean;
	showDearchive: boolean;
	showRequestHelp: boolean;
	showChatSettings: boolean;
	showLeaveGroup: boolean;
	/** Counsellor group cards: "Informationen & Einstellungen" (members). */
	showGroupInfo: boolean;
	/** Counsellor group cards: "Chat beenden", moderators only. */
	showStopGroup: boolean;
}

export const getChatroomSettingsMenuVisibility = ({
	isAsker,
	isConsultant,
	isSupervisorView,
	isSession,
	isEnquiry,
	isGroup,
	listType,
	isArchiveTab,
	isFinishedLiveChat,
	isPendingDeletion = false,
	isAgencyCounselling,
	teamDiscussionFeatureEnabled,
	hasExistingTeamDiscussion,
	canEditGroupChatSettings,
	isGroupChatActive,
	hasMatrixRoom,
	isGroupChatSubscribed,
	canModerateGroupChat,
	groupModeratorCount
}: ChatroomSettingsMenuInput): ChatroomSettingsMenuVisibility => {
	// Mirrors the header menu's gates in SessionMenu.tsx so both entry points
	// stay in lockstep. A supervisor only observes a colleague's session, so it
	// is not theirs to archive (SessionMenu gates archive on
	// `!props.isSupervisor` too). There is no delete: it removed the chat for
	// the advice seeker too (ORISO-Admin#1518); counsellors archive instead.
	const isOwnEditableSession =
		!isAsker &&
		listType !== SESSION_LIST_TYPES.ENQUIRY &&
		isSession &&
		!isSupervisorView;

	// ADR-016: the Team-Besprechung is an agency-counselling, consultant-only
	// side room. Creating one is only possible while the enquiry is open; after
	// acceptance the entry point survives solely as read-only archive access.
	const showRequestHelp =
		isAgencyCounselling &&
		isTeamDiscussionAvailable({
			isConsultant: isConsultant && !isAsker,
			isEnquiry,
			isGroup,
			// Anonymous modalities are already excluded by the guard above —
			// agency counselling is never anonymous.
			isAnonymous: false,
			featureEnabled: teamDiscussionFeatureEnabled,
			hasExistingDiscussion: hasExistingTeamDiscussion
		});

	// #1189: both the row and header open the same room-scoped editor.
	const showChatSettings =
		!isAsker && isGroup && canEditGroupChatSettings && hasMatrixRoom;

	// The group entries below mirror the room header (SessionMenuFlyoutGroup
	// in SessionMenu.tsx), so a counsellor's group card — Interna above all —
	// never stands without a menu (P0, 1 Dec 2026).
	const isCounsellorGroup = !isAsker && isConsultant && isGroup;
	const isJoinedRunningGroup =
		isGroup && isGroupChatActive && isGroupChatSubscribed;

	// #1923: askers may always leave; a sole moderator must not orphan the
	// group, so a counsellor leaves only while another moderator stays.
	const showLeaveGroup =
		isJoinedRunningGroup && (isAsker || groupModeratorCount > 1);

	// The info route is keyed by the Matrix room id.
	const showGroupInfo = isCounsellorGroup && hasMatrixRoom;
	const showStopGroup =
		isCounsellorGroup && isJoinedRunningGroup && canModerateGroupChat;

	return {
		showArchive:
			isOwnEditableSession &&
			!isArchiveTab &&
			!isFinishedLiveChat &&
			!isPendingDeletion,
		showDearchive:
			isOwnEditableSession &&
			isArchiveTab &&
			!isFinishedLiveChat &&
			!isPendingDeletion,
		showRequestHelp,
		showChatSettings,
		showLeaveGroup,
		showGroupInfo,
		showStopGroup
	};
};

/**
 * SessionStream opens the Team-Besprechung panel expanded when the route
 * carries `teamDiscussion=1`; the list menu reuses that contract instead of
 * introducing a second way to open the panel.
 */
export const withTeamDiscussionParam = (path: string): string =>
	withQueryParam(path, 'teamDiscussion', '1');

/**
 * #2494 *5: the list row's Supervision icon opens the side panel through the
 * channel route (`?channel=supervision`, utils/channelRoute) — the same
 * contract notifications use, so there is one way to open the panel.
 */
export const withSupervisionChannelParam = (path: string): string =>
	withQueryParam(path, CHANNEL_PARAM, SUPERVISION_CHANNEL_ID);

const withQueryParam = (path: string, key: string, value: string): string => {
	// Split the fragment off first: it always trails the query, so parsing the
	// other way round would either encode `#x` into a param value or emit a
	// query *after* the fragment, where it stops being a query at all.
	const fragmentAt = path.indexOf('#');
	const fragment = fragmentAt === -1 ? '' : path.substring(fragmentAt);
	const withoutFragment =
		fragmentAt === -1 ? path : path.substring(0, fragmentAt);

	const queryAt = withoutFragment.indexOf('?');
	const pathname =
		queryAt === -1
			? withoutFragment
			: withoutFragment.substring(0, queryAt);
	const query = queryAt === -1 ? '' : withoutFragment.substring(queryAt + 1);

	const params = new URLSearchParams(query);
	params.set(key, value);
	return `${pathname}?${params.toString()}${fragment}`;
};
