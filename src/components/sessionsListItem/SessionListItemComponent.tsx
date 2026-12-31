import { isFinishedLiveChat } from '../sessionsList/finishedLiveChat';
import {
	counsellorLoginMaskFor,
	isAdviceSeekerViewer,
	maskCounsellorLogins
} from '../../utils/maskCounsellorLogins';
import { toMessagePreviewText } from '../../utils/messagePreviewText';
import type { CaseHandoverPersonKind } from '../sessionsList/caseHandoverSelectAll';
import { useCaseHandoverCard } from './useCaseHandoverCard';
import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import { isDeletedGuest } from '../temporaryAccount/temporaryAccountStore';
import * as React from 'react';
import { useHoldLoginHandover } from '../app/loginHandover';
import { useContext, useEffect, useId, useMemo, useState } from 'react';
import { generatePath, useLocation, useNavigate } from 'react-router-dom';
import { useActiveListItem } from '../../hooks/useActiveListItem';
import { getDisplayablePostcode } from '../sessionsList/sessionClassification';
import { useSessionListRail } from '../sessionsList/SessionListRailContext';
import { SessionRailPill } from '../sessionsList/SessionRailPill';
import { getSessionRailMarks } from '../sessionsList/sessionRailState';
import { archiveSession, endsChatForGuest } from '../session/archiveSession';
import { getModality, Modality } from '../session/getModality';
import {
	getGroupCircleEnd,
	isGroupCircleOver
} from '../groupChat/entryRoom/groupWaitingRoomData';
import { useRefreshListWhenLiveChatEnds } from '../sessionsList/endedLiveChatRefresh';
import { LiveChatQueueSleepBadge } from './LiveChatQueueSleepBadge';
import { LiveChatDeletionNote } from './LiveChatDeletionNote';
import { pendingDeletionOf } from '../sessionDeletion/pendingDeletion';
import { PendingDeletionListNote } from '../sessionDeletion/PendingDeletionListNote';
import {
	RestoreRefusal,
	restoreRefusalOf
} from '../sessionDeletion/restoreRefusal';
import { RestoreRefusedDialog } from '../sessionDeletion/RestoreRefusedDialog';
import {
	directLinkLabelKey,
	getDirectLinkMedium,
	type DirectLinkMedium
} from '../session/directLinkOrigin';
import { DirectLinkGlyph } from '../session/DirectLinkGlyph';
import {
	convertISO8601ToMSSinceEpoch,
	getPrettyDateFromMessageDate,
	MILLISECONDS_PER_SECOND
} from '../../utils/dateHelpers';
import { isMatrixRoomIdHeuristic } from '../../utils/matrixRoomUtils';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import {
	getRoomUnreadCount,
	isChatItemUnread,
	isRoomUnread
} from '../../utils/sessionUnread';
import { useUnreadVersion } from '../../hooks/useUnreadVersion';
import { resolvePersonName } from '../../utils/anonymousChatDisplayName';
import { chosenAvatarOf, counsellorChoiceOf } from '../../utils/avatarChoice';
import { UserAvatar } from '../message/UserAvatar';
import {
	GroupCardParticipants,
	GROUP_CARD_OVERLAP,
	groupCardStackWidth
} from './GroupCardParticipants';
import { groupCardParticipants } from './groupCardMemberParticipants';
import { useGroupCardMembers } from '../../hooks/useGroupCardMembers';
import { SESSION_CARD_GEOMETRY } from './SessionCardBody/sessionCardGeometry';
import { MessageAvatar } from '../message/MessageAvatar';
import { publishableCounsellorTitle } from '../session/assignedConsultantLabel';
import { ConsultantSearchLoader } from '../sessionHeader/ConsultantSearchLoader';
import { ShowPasswordIcon } from '../../resources/img/icons';
import { config } from '../../resources/scripts/config';
import { ReactComponent as TextModalityIcon } from '../../resources/img/icons/chat.svg';
import { ReactComponent as AudioModalityIcon } from '../../resources/img/icons/call.svg';
import { ReactComponent as VideoModalityIcon } from '../../resources/img/icons/video-call.svg';
import mailConversationIcon from '../../resources/img/icons/chatroom/nearby_counselling_200_32.svg';
import mailConversationHoverIcon from '../../resources/img/icons/chatroom/nearby_counselling_400_32.svg';
import internalConversationIcon from '../../resources/img/icons/chatroom/internal_conversation_200_32.svg';
import internalConversationHoverIcon from '../../resources/img/icons/chatroom/internal_conversation_400_24.svg';
import selfHelpHoverIcon from '../../resources/img/icons/chatroom/self_help_group_400_24.svg';
import { SupervisionIconButton } from './SupervisionIconButton';
import { ReactComponent as SupervisionIcon } from '../../resources/img/icons/supervision_circ_400_24px.svg';
// Self-help consulting-type icon (not the supervision marker).
import selfHelpIcon from '../../resources/img/icons/chatroom/self_help_group_200_32.svg';
import teamImage from '../../resources/img/illustrations/Team.svg';
import {
	SESSION_LIST_TAB,
	SESSION_LIST_TAB_ARCHIVE
} from '../session/sessionHelpers';
import {
	AUTHORITIES,
	E2EEContext,
	hasUserAuthority,
	SessionTypeContext,
	useConsultingType,
	UserDataContext,
	ActiveSessionContext,
	useTopic,
	SessionsDataContext,
	REMOVE_SESSIONS
} from '../../globalState';
import { TopicSessionInterface } from '../../globalState/interfaces';
import { markdownToDraft } from 'markdown-draft-js';
import { convertFromRaw } from 'draft-js';
import './sessionsListItem.styles';
import { SessionListItemVideoCall } from './SessionListItemVideoCall';
import { InfoMark } from '../mark/InfoMark';
import { SessionListItemRunningCall } from './SessionListItemRunningCall';
import { useRunningCall } from './runningCall';
import { SessionListItemAttachment } from './SessionListItemAttachment';
import clsx from 'clsx';
import {
	isTeamDiscussionEnabled,
	resolveConversationFeatureSettings
} from '../../utils/conversationFeatureSettings';
import {
	TeamDiscussionBadge,
	getCachedTeamDiscussion
} from '../teamDiscussion/TeamDiscussionBadge';
import {
	decryptText,
	MissingKeyError,
	WrongKeyError
} from '../../utils/encryptionHelpers';
import { parseMessagePrefixes } from '../message/messageConstants';
import { useE2EE } from '../../hooks/useE2EE';
import { useSearchParam } from '../../hooks/useSearchParams';
import { SessionListItemLastMessage } from './SessionListItemLastMessage';
import type { CandidateRowStatus } from '../sessionsList/caseHandoverRowStatuses';
import { useSessionCaseHandoverStatus } from './useSessionCaseHandoverStatus';
import { getSessionNavigationPath } from './sessionsListItemHelpers';
import {
	getChatroomSettingsMenuVisibility,
	withSupervisionChannelParam,
	withTeamDiscussionParam
} from './chatroomSettingsMenu';
import { SessionListItemMenu } from './SessionListItemMenu';
import {
	canEditGroupChatSettings,
	canModerateGroupChat,
	getStoppedGroupChatRemovalIds
} from '../groupChat/groupChatHelpers';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { ALIAS_MESSAGE_TYPES } from '../../api/apiSendAliasMessage';
import { useTranslation } from 'react-i18next';
import {
	apiPutDearchive,
	apiPutGroupChat,
	GROUP_CHAT_API,
	FETCH_ERRORS
} from '../../api';
import { Overlay, OVERLAY_FUNCTIONS } from '../overlay/Overlay';
import {
	ARCHIVE_RUNNING_LIVE_CHAT,
	archiveLiveChatConfirmOverlayItem,
	archiveSessionSuccessOverlayItem,
	groupChatErrorOverlayItem,
	leaveGroupChatSecurityOverlayItem,
	leaveGroupChatSuccessOverlayItem,
	stopGroupChatSuccessOverlayItem
} from '../sessionMenu/sessionMenuHelpers';
import {
	stopGroupChat,
	stopGroupChatConfirmation
} from '../groupChat/groupChatStop';
import { getGroupChatInfoLink } from '../groupChat/groupChatInfoLink';
import { internalGroupTag } from './internalGroupTag';
import { directInvitationTooltip } from './directInvitationMark';
import { logoutAndForgetDevice } from '../logout/logout';
import { clearSelfLeave, markSelfLeave } from '../groupChat/selfLeaveGuard';
import { mobileListView } from '../app/navigationHandler';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { useTenant } from '../../globalState/provider/TenantProvider';
import {
	AGENCY_LINK_LABEL_KEY,
	showsAgencyLinkLabel
} from '../sessionsList/agencyLinkLabel';
import { LegalLinkModal } from '../legalLinks/LegalLinkModal';
import { getSessionMenuLegalDepartment } from '../sessionMenu/sessionMenuAgency';
import { TopicTag } from '../topicTag/TopicTag';
import { UpcomingAppointmentClock } from './UpcomingAppointmentClock';
import type { EntryModality } from '../sessionsList/timeline/timelineModel';
import { useMatrixSessionEvents } from '../../hooks/useMatrixSessionPreview';
import { chatTransportService } from '../../services/chatTransportService';
import {
	filterVisibleMatrixPreviewEvents,
	getLatestMatrixRoomPreview,
	getLatestTimedMatrixRoomPreview,
	getPreviewLastMessageType,
	getRoomPreviewsByChannel,
	type PreviewTranslate,
	TimedRoomPreview,
	toListPreviewLine,
	toPreviewKindText
} from './matrixRoomPreview';
import { SessionCardBody } from './SessionCardBody/SessionCardBody';
import { SessionFallbackAvatar } from './SessionFallbackAvatar';
import { ParticipantAvatarStack } from '../message/ParticipantAvatarStack';
import { supervisionRowPeople } from './supervisionRowPeople';
import { getEnquiryWaitingTime } from './enquiryWaitingTime';
import { useMinuteClock } from '../../hooks/useMinuteClock';
import {
	isCaseHandoverAccessControlled,
	isCaseHandoverCandidate
} from '../session/caseHandoverHelpers';
import {
	getOtherSupervisorNames,
	getSupervisionListState,
	getSupervisorDisplayNames
} from './supervisionListState';
import { CaseHandoverActionButton } from './CaseHandoverActionButton';
import { CaseHandoverWhoIsWho } from './CaseHandoverWhoIsWho';
import { ListCard, listCardClassName } from '../sessionsList/ListCard';

/**
 * A control inside the card keeps its clicks and keys: the card itself opens
 * the room, the control (an appointment button, a dialog) must not do that twice.
 */
const CardOwnControls = ({
	className,
	dataCy,
	children
}: {
	className?: string;
	dataCy?: string;
	children: React.ReactNode;
}) => (
	<div
		className={className}
		data-cy={dataCy}
		onClick={(e) => e.stopPropagation()}
		onKeyDown={(e) => e.stopPropagation()}
	>
		{children}
	</div>
);

/** What a card hands its appointment row (ADR-021). */
export interface SessionCardAppointmentContext {
	openRoom: () => void;
	active: boolean;
	/** Outlined (ADR-024): a found case shows its appointment as information. */
	quiet?: boolean;
}

export interface SessionListItemProps {
	defaultLanguage: string;
	itemRef?: any;
	handleKeyDownLisItemContent?: Function;
	index: number;
	isBeforeActive?: boolean;
	isAfterActive?: boolean;
	/** Card sits in the grouped list (`SessionsList`): flush with its
	 * neighbours, rounded only at the group ends. */
	grouped?: boolean;
	/** First card of a group: top of the list or right below the active card. */
	isGroupStart?: boolean;
	/** Last card of a group: end of the list or right above the active card. */
	isGroupEnd?: boolean;
	caseHandoverRowStatus?: CandidateRowStatus;
	caseHandoverBatchMode?: boolean;
	caseHandoverSelected?: boolean;
	onCaseHandoverSelect?: (sessionId: number) => void;
	/** Batch mode: whether this card can be selected, for "Alle Fälle von …". */
	onCaseHandoverSelectable?: (sessionId: number, selectable: boolean) => void;
	/** Batch mode menu: select every loaded case of this card's person. */
	onCaseHandoverSelectAllOf?: (kind: CaseHandoverPersonKind) => void;
	/** Batch mode menu: "Auswahl aufheben". */
	onCaseHandoverClearSelection?: () => void;
	/** Pending request menu (ADR-024): take the own request back. */
	onCaseHandoverWithdraw?: (sessionId: number) => Promise<void>;
	/** Selection mode: the role the search was about; it stands out. */
	caseHandoverMatchedRole?: CaseHandoverPersonKind;
	/**
	 * Label of the room's next appointment (ADR-021). Set: a grey clock circle
	 * joins the avatar stack. Timeline prototype only until it ships.
	 */
	upcomingAppointment?: string;
	/** What kind that appointment is: the symbol shows it where the date has no room. */
	upcomingAppointmentModality?: EntryModality;
	/**
	 * The room's next appointment as a row below the card's text, in full
	 * width (ADR-021). Above it the clock circle stays hidden; a card too narrow
	 * for the row (<= 340px) shows the circle instead.
	 */
	appointmentAction?: (
		card: SessionCardAppointmentContext
	) => React.ReactNode;
	/**
	 * Where a conversation card shows its date (ADR-021 display setting):
	 * `corner` as on dev, `tag` as a segment of the topic tag, `line` in its
	 * own line below the tag, `off` not at all.
	 */
	datePlacement?: SessionCardDatePlacement;
}

export type SessionCardDatePlacement = 'corner' | 'line' | 'off';

/**
 * The card's kind icon, worn as a mask so CSS colours it per card state; a
 * hovered card shows the heavier asset. The visible word next to it is the name.
 */
const ConsultingKindIcon = ({
	src,
	hoverSrc
}: {
	src: string;
	hoverSrc: string;
}) => (
	<span
		className="sessionsListItem__consultingTypeIcon--kindIcon"
		aria-hidden="true"
		style={
			{
				'--kind-icon-url': `url("${src}")`,
				'--kind-icon-hover-url': `url("${hoverSrc}")`
			} as React.CSSProperties
		}
	/>
);

const EMPTY_PREVIEW_EVENTS: readonly unknown[] = [];

const MENU_ENTRY_SELECTOR =
	'button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard walk through the card's ⋮ menu (review on PR #2644): the arrow keys
 * cycle through the entries, Tab/Shift+Tab step through them and leave the
 * menu past either end (null: close and return focus to the trigger).
 */
const nextMenuEntry = (
	menu: HTMLElement | null,
	current: Node | null,
	key: string,
	shiftKey: boolean
): HTMLElement | null => {
	const entries = Array.from(
		menu?.querySelectorAll<HTMLElement>(MENU_ENTRY_SELECTOR) ?? []
	);
	if (entries.length === 0) return null;
	const index = entries.findIndex((entry) => entry === current);
	const back = key === 'ArrowUp' || (key === 'Tab' && shiftKey);
	if (index === -1) return back ? entries[entries.length - 1] : entries[0];
	const target = index + (back ? -1 : 1);
	if (key === 'Tab') return entries[target] ?? null;
	return entries[(target + entries.length) % entries.length];
};

const MENU_NAVIGATION_KEYS = ['Tab', 'ArrowDown', 'ArrowUp'];

export const SessionListItemComponent = ({
	defaultLanguage,
	itemRef,
	handleKeyDownLisItemContent,
	index,
	isBeforeActive = false,
	isAfterActive = false,
	grouped = false,
	isGroupStart = true,
	isGroupEnd = true,
	caseHandoverRowStatus,
	caseHandoverBatchMode = false,
	caseHandoverSelected = false,
	onCaseHandoverSelect,
	onCaseHandoverSelectable,
	onCaseHandoverSelectAllOf,
	onCaseHandoverClearSelection,
	onCaseHandoverWithdraw,
	caseHandoverMatchedRole,
	upcomingAppointment,
	upcomingAppointmentModality,
	appointmentAction,
	datePlacement = 'corner'
}: SessionListItemProps) => {
	const { t: translate } = useTranslation(['common']);
	/** FE#2546: "Direkteinladung · Video", the one name of the channel. */
	const directInvitationVia = (medium: DirectLinkMedium) =>
		translate('sessionList.item.sessionType.directInvitationVia', {
			medium: translate(directLinkLabelKey(medium))
		});
	const location = useLocation();
	// WP-06 Slice 0b: route-derived single source of truth for the active item
	// (replaces the per-component rid/sessionId comparison below).
	const { isActive } = useActiveListItem();
	// Names the case for its selection checkbox (FE#1725 US27).
	const caseNameId = useId();
	const navigate = useNavigate();

	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const getSessionListTab = () =>
		`${sessionListTab ? `?sessionListTab=${sessionListTab}` : ''}`;
	const { userData } = useContext(UserDataContext);
	const { path: listPath, type } = useContext(SessionTypeContext);
	const { isE2eeEnabled } = useContext(E2EEContext);
	// True while the list column is collapsed to `STAGE_LAYOUT.RAIL_WIDTH`
	// (a side pane is open). The rail renders a different row, not a
	// CSS-hidden version of this one — see the early return below.
	const isRail = useSessionListRail();
	const activeSessionContext = useContext(ActiveSessionContext);
	const activeSession = activeSessionContext?.activeSession;
	const GroupModalityIcon =
		activeSession?.item?.modality === 'VIDEO'
			? VideoModalityIcon
			: activeSession?.item?.modality === 'AUDIO'
				? AudioModalityIcon
				: TextModalityIcon;
	const reloadActiveSession = activeSessionContext?.reloadActiveSession;
	const sessionItem = activeSession?.item;
	// Unread axis (#1147): derived from the Matrix room, NOT from the DTO's
	// `messagesRead` (hard-coded true by the backend). `unreadVersion` bumps
	// on notification-count/receipt changes so the styling stays live.
	const unreadVersion = useUnreadVersion();

	const { dispatch: sessionsDispatch } = useContext(SessionsDataContext);
	const legalLinks = useContext(LegalLinksContext);
	const tenant = useTenant();

	// Dropdown menu state
	const [flyoutOpen, setFlyoutOpen] = useState(false);
	// `itemRef` is optional, but the menu always needs the card it must not cover.
	const cardRef = React.useRef<HTMLDivElement>(null);
	const setCardRef = React.useCallback(
		(node: HTMLDivElement | null) => {
			cardRef.current = node;
			if (typeof itemRef === 'function') {
				itemRef(node);
			} else if (itemRef) {
				itemRef.current = node;
			}
		},
		[itemRef]
	);
	const menuIconRef = React.useRef<HTMLButtonElement>(null);
	const dropdownRef = React.useRef<HTMLDivElement>(null);
	const dropdownId = `session-list-item-menu-${sessionItem?.id ?? 'inactive'}`;
	const dropdownLabel = translate('groupChat.info.settings.headline');
	const [overlayItem, setOverlayItem] = useState(null);
	const [overlayActive, setOverlayActive] = useState(false);
	const [legalModal, setLegalModal] = useState<{
		title: string;
		url: string;
	} | null>(null);
	const [isRequestInProgress, setIsRequestInProgress] = useState(false);
	/* #3068: the card menu opens the centre's own Impressum and
	   Datenschutzerklärung, as the menu inside the conversation does
	   (ORISO-Admin#1490). Tenant text only when no department is known. */
	const legalDepartment = activeSession
		? getSessionMenuLegalDepartment(activeSession)
		: null;
	// FE#781: after acceptance the Team-Besprechung entry point only survives
	// as read-only archive access, so the menu must know whether a discussion
	// exists. Resolved lazily on menu open (cached per session by the badge
	// helper) rather than eagerly for every list item.
	const [hasExistingTeamDiscussion, setHasExistingTeamDiscussion] =
		useState(false);

	useEffect(() => {
		setFlyoutOpen(false);
	}, [sessionItem?.id, location.pathname, location.search]);

	// Is List Item active
	const isChatActive = activeSession
		? isActive({
				groupId: sessionItem?.matrixRoomId,
				rid: activeSession.rid,
				sessionId: sessionItem?.id,
				chatId: activeSession.isGroup ? sessionItem?.id : undefined
			})
		: false;

	const language = sessionItem?.language || defaultLanguage;
	const consultingType = useConsultingType(sessionItem?.consultingType);
	const topicId = (sessionItem?.topic as TopicSessionInterface)?.id || null;
	const topic = useTopic(topicId);
	const autoSelectPostcode =
		consultingType?.registration?.autoSelectPostcode ??
		config.registration.consultingTypeDefaults.autoSelectPostcode;

	const { key, keyID, encrypted, ready } = useE2EE(
		sessionItem?.matrixRoomId || null,
		sessionItem?.lastMessageType === ALIAS_MESSAGE_TYPES.MASTER_KEY_LOST
	);
	const isMatrixBackedSession =
		isMatrixRoomIdHeuristic(sessionItem?.matrixRoomId) ||
		isMatrixRoomIdHeuristic(sessionItem?.matrixRoomId);
	const [plainTextLastMessage, setPlainTextLastMessage] = useState<
		string | null
	>(null);
	// #2934: whether the Matrix preview text above is a system notice.
	const [plainTextIsSystemNotice, setPlainTextIsSystemNotice] =
		useState(false);
	const matrixRoomId = isMatrixRoomIdHeuristic(sessionItem?.matrixRoomId)
		? sessionItem?.matrixRoomId
		: null;
	const caseHandoverAccessControlled = isCaseHandoverAccessControlled({
		activeSession,
		userData,
		type
	});
	const caseHandoverCandidate = isCaseHandoverCandidate({
		activeSession,
		userData,
		type,
		sessionListTab
	});
	const { status: caseHandoverStatus, loading: caseHandoverStatusLoading } =
		useSessionCaseHandoverStatus({
			accessControlled: caseHandoverAccessControlled,
			actorId: userData.userId,
			listScope: sessionListTab,
			sessionId: sessionItem?.id,
			candidateStatus: caseHandoverRowStatus
		});
	const caseHandoverContentLocked =
		caseHandoverAccessControlled && !caseHandoverStatus?.canViewContent;
	const matrixPreviewEvents = useMatrixSessionEvents(
		matrixRoomId,
		isMatrixBackedSession && !caseHandoverContentLocked
	);
	// The card's text wraps the group's stack, so it needs the stack's width.
	const groupCardMembers = useGroupCardMembers(
		matrixRoomId,
		Boolean(activeSession?.isGroup) && !isRail
	);
	const groupParticipantCount =
		groupCardMembers.status === 'ready'
			? groupCardParticipants(groupCardMembers.members).length
			: 1;
	const visibleMatrixPreviewEvents = useMemo(
		() =>
			filterVisibleMatrixPreviewEvents(matrixPreviewEvents, [
				getCurrentMatrixUserId(),
				userData?.userName
			]),
		[matrixPreviewEvents, userData?.userName]
	);
	// Call design S10: a running call shows on the list, not only in the chat.
	const runningCall = useRunningCall(
		caseHandoverContentLocked ? EMPTY_PREVIEW_EVENTS : matrixPreviewEvents,
		matrixRoomId
	);
	const matrixSessionPreview = useMemo(
		() => getLatestMatrixRoomPreview(visibleMatrixPreviewEvents),
		[visibleMatrixPreviewEvents]
	);
	// Both previews are selectors over ONE loaded timeline. The rail-only
	// split is not even computed while the expanded list is visible.
	const railChannelPreviews = useMemo(
		() =>
			isRail
				? getRoomPreviewsByChannel(visibleMatrixPreviewEvents)
				: null,
		[isRail, visibleMatrixPreviewEvents]
	);
	const supervisionSideRoomId = sessionItem?.supervision?.sideRoomId ?? null;
	const supervisionPreviewEvents = useMatrixSessionEvents(
		supervisionSideRoomId,
		isRail && Boolean(supervisionSideRoomId) && !caseHandoverContentLocked
	);
	const visibleSupervisionPreviewEvents = useMemo(
		() =>
			filterVisibleMatrixPreviewEvents(supervisionPreviewEvents, [
				getCurrentMatrixUserId(),
				userData?.userName
			]),
		[supervisionPreviewEvents, userData?.userName]
	);
	const railSupervisionPreview = useMemo(
		() => getLatestTimedMatrixRoomPreview(visibleSupervisionPreviewEvents),
		[visibleSupervisionPreviewEvents]
	);

	const isConsultantViewer = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	/* #2346: a left-chat line names only this card's own advice seeker,
	   as the card title names them (never a group, never a deleted guest). */
	const leftChatAsker = activeSession?.isGroup ? null : activeSession?.user;
	const matrixPreviewLine = useMemo(
		() =>
			isMatrixBackedSession
				? toListPreviewLine(
						matrixSessionPreview,
						translate as PreviewTranslate,
						isConsultantViewer,
						{
							roomLoaded:
								matrixPreviewEvents.length > 0 ||
								!chatTransportService.isMatrixRoomPending(
									matrixRoomId
								),
							asker: leftChatAsker
						}
					)
				: null,
		[
			isMatrixBackedSession,
			matrixSessionPreview,
			translate,
			isConsultantViewer,
			matrixPreviewEvents,
			matrixRoomId,
			leftChatAsker
		]
	);
	// The guest ended or left their live chat: the list drops it at once.
	useRefreshListWhenLiveChatEnds({
		enabled:
			isConsultantViewer &&
			!activeSession.isGroup &&
			getModality(activeSession) === Modality.LIVE_CHAT,
		sessionId: activeSession.item?.id,
		ended: matrixSessionPreview?.kind === 'user_left_chat'
	});

	// The login curtain stays closed until the card's last message is read
	// (#2774): nothing should load in after it opens. "encrypted" is a
	// message still being decrypted; one that failed is skipped by the
	// preview, so it never holds.
	const previewHoldId = useId();
	const previewWait =
		!isMatrixBackedSession || caseHandoverContentLocked
			? null
			: matrixPreviewEvents.length === 0 &&
				  chatTransportService.isMatrixRoomPending(matrixRoomId)
				? 'room'
				: matrixSessionPreview?.kind === 'encrypted'
					? 'decrypting'
					: null;
	useHoldLoginHandover(
		`sessionPreview:${previewWait}:${previewHoldId}`,
		previewWait !== null
	);

	useEffect(() => {
		if (caseHandoverContentLocked) {
			setPlainTextLastMessage(
				translate('caseHandover.list.hiddenPreview')
			);
			setPlainTextIsSystemNotice(false);
			return;
		}

		if (matrixPreviewLine) {
			setPlainTextLastMessage(matrixPreviewLine.text);
			// Set with its text, so mask and text change in the same render.
			setPlainTextIsSystemNotice(
				Boolean(matrixPreviewLine.isSystemNotice)
			);
		}
	}, [caseHandoverContentLocked, matrixPreviewLine, translate]);

	useEffect(() => {
		if (caseHandoverContentLocked || isMatrixBackedSession) {
			return;
		}

		if (!ready) {
			return;
		}

		if (!sessionItem) {
			return;
		}

		if (isE2eeEnabled) {
			if (!sessionItem.e2eLastMessage) return;
			decryptText(
				sessionItem.e2eLastMessage.msg,
				keyID,
				key,
				encrypted,
				sessionItem.e2eLastMessage.t === 'e2e'
			)
				.catch((e): string =>
					translate(
						e instanceof MissingKeyError ||
							e instanceof WrongKeyError
							? e.message
							: 'e2ee.message.encryption.error'
					)
				)
				.then((message) => {
					const rawMessageObject = markdownToDraft(message);
					const contentStateMessage =
						convertFromRaw(rawMessageObject);
					setPlainTextLastMessage(contentStateMessage.getPlainText());
				});
		} else {
			if (
				sessionItem.e2eLastMessage &&
				sessionItem.e2eLastMessage.t === 'e2e'
			) {
				setPlainTextLastMessage(
					translate('e2ee.message.encryption.text')
				);
			} else {
				const rawMessageObject = markdownToDraft(
					sessionItem.lastMessage
				);
				const contentStateMessage = convertFromRaw(rawMessageObject);
				setPlainTextLastMessage(contentStateMessage.getPlainText());
			}
		}
	}, [
		isE2eeEnabled,
		key,
		keyID,
		encrypted,
		sessionItem,
		isMatrixBackedSession,
		caseHandoverContentLocked,
		translate,
		ready
	]);

	const isAsker = hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData);
	// Non-owner consultant view: drives the read-only menu (no archive/delete).
	// Both a silent member and an assigned supervisor are non-owners here.
	const isSupervisorView =
		!isAsker &&
		!!activeSession?.consultant?.id &&
		activeSession.consultant.id !== userData.userId;
	// ADR-008 list marker: only the backend knows who actually supervises.
	// Without the marker (older backend) this is 'none' and the row keeps the
	// silent-member eye for every non-owner, as before.
	const supervisionState = getSupervisionListState(
		activeSession,
		userData?.userId
	);
	const isSupervisedByMe = supervisionState === 'supervisedByMe';
	const isItemUnread = useMemo(
		() =>
			isChatItemUnread(sessionItem) ||
			(isSupervisedByMe &&
				isRoomUnread(sessionItem?.supervision?.sideRoomId)),
		// Matrix receipt updates must refresh the expanded row as well as the rail.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[sessionItem, isSupervisedByMe, unreadVersion]
	);
	// Frank (2 Dec 2026): a locked case found in the handover search is an
	// ordinary card with the person's own avatar; the eye (labelled
	// "Supervision") says nothing true about it. Only that card — a case the
	// counsellor can already read keeps its eye in the same list (Shazia).
	const showSilentMemberEye =
		isSupervisorView &&
		!isSupervisedByMe &&
		!(caseHandoverBatchMode && caseHandoverContentLocked);
	// Frank, 7 Dec 2026 (variant F): the supervisor's row shows the two
	// people the case is about — counsellor first, advice seeker second.
	const supervisionPeople = isSupervisedByMe
		? supervisionRowPeople(activeSession ?? {}, {
				counsellor: translate(
					'sessionList.toolbar.search.role.consultant'
				),
				asker: translate('sessionList.toolbar.search.role.asker'),
				deletedGuest: translate('temporaryAccount.deletedGuest')
			})
		: null;
	// ADR-008: the owner sees who supervises. The supervisor keeps the same
	// icon on every supervised row (it opens the supervision side room); it
	// names the other supervisors, never the viewer.
	const supervisorNames =
		!isAsker &&
		!isSupervisorView &&
		supervisionState === 'supervisedByOthers'
			? getSupervisorDisplayNames(activeSession)
			: isSupervisedByMe
				? getOtherSupervisorNames(activeSession, userData?.userId)
				: [];
	const showSupervisionIcon = supervisorNames.length > 0 || isSupervisedByMe;

	// FE#781 — Chatroom Settings menu, see chatroomSettingsMenu.ts.
	// FE#2491: the effective team-chat policy, never the raw tenant value —
	// resolved with this row's own agency policy when the list carries it.
	// Without one this is the platform/Träger cap; a Beratungsstelle that has
	// it off answers 403, which reads as "none".
	const featureTeamDiscussionEnabled = isTeamDiscussionEnabled(
		resolveConversationFeatureSettings(
			getTenantSettings(),
			activeSession?.agency?.settings
		)
	);
	const isAgencyCounselling =
		!!activeSession &&
		getModality(activeSession) === Modality.AGENCY_COUNSELLING;
	// FE#2974, ADR-049: a chat the advice seeker deleted, waiting in the archive.
	const pendingDeletion = pendingDeletionOf(activeSession);
	const chatroomSettingsMenu = getChatroomSettingsMenuVisibility({
		isAsker,
		isConsultant: hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		),
		isSupervisorView,
		isSession: !!activeSession?.isSession,
		isEnquiry: !!activeSession?.isEnquiry,
		isGroup: !!activeSession?.isGroup,
		listType: type,
		isArchiveTab: sessionListTab === SESSION_LIST_TAB_ARCHIVE,
		isFinishedLiveChat: isFinishedLiveChat(activeSession),
		isPendingDeletion: pendingDeletion !== null,
		isAgencyCounselling,
		teamDiscussionFeatureEnabled: featureTeamDiscussionEnabled,
		hasExistingTeamDiscussion,
		canEditGroupChatSettings:
			!!activeSession &&
			canEditGroupChatSettings(activeSession, userData),
		isGroupChatActive: !!activeSession?.item?.active,
		hasMatrixRoom: !!activeSession?.item?.matrixRoomId,
		isGroupChatSubscribed: !!activeSession?.item?.subscribed,
		canModerateGroupChat:
			!!activeSession?.isGroup &&
			canModerateGroupChat(activeSession, userData),
		groupModeratorCount: activeSession?.item?.moderators?.length ?? 0
	});
	// Every flag below requires `!isAsker`, so this stays false for askers —
	// their menu is gated separately on the legal-links branch.
	const hasChatroomSettingsActions =
		chatroomSettingsMenu.showArchive ||
		chatroomSettingsMenu.showDearchive ||
		chatroomSettingsMenu.showRequestHelp ||
		chatroomSettingsMenu.showChatSettings ||
		chatroomSettingsMenu.showGroupInfo ||
		chatroomSettingsMenu.showStopGroup;

	// Only an accepted session needs the lookup — an open enquiry always allows
	// starting a discussion, so its availability is already decided above.
	const needsTeamDiscussionLookup =
		flyoutOpen &&
		!isAsker &&
		featureTeamDiscussionEnabled &&
		isAgencyCounselling &&
		!activeSession?.isGroup &&
		!activeSession?.isEnquiry &&
		!!sessionItem?.id;

	useEffect(() => {
		// Reset first: list items are reused across sessions, and a stale `true`
		// would offer a Team-Besprechung that this session does not have.
		setHasExistingTeamDiscussion(false);
		if (!needsTeamDiscussionLookup) {
			return;
		}
		let cancelled = false;
		getCachedTeamDiscussion(sessionItem.id).then((discussion) => {
			if (!cancelled) {
				setHasExistingTeamDiscussion(!!discussion);
			}
		});
		return () => {
			cancelled = true;
		};
	}, [needsTeamDiscussionLookup, sessionItem?.id]);

	// ADR-024: state, placement and menus of the handover control.
	const handover = useCaseHandoverCard({
		candidate: Boolean(caseHandoverCandidate),
		status: caseHandoverStatus ?? null,
		loading: caseHandoverStatusLoading,
		batchMode: caseHandoverBatchMode,
		session: activeSession,
		sessionId: sessionItem?.id,
		translate,
		onSelectable: onCaseHandoverSelectable,
		onSelectAllOf: onCaseHandoverSelectAllOf,
		onClearSelection: onCaseHandoverClearSelection,
		onWithdraw: onCaseHandoverWithdraw,
		matchedRole: caseHandoverMatchedRole,
		onOpenCase: () => handleOnClick()
	});
	const caseHandoverActionState = handover.actionState;
	// Only a case whose messages stay hidden says who is who instead.
	const whoIsWho = caseHandoverContentLocked ? handover.whoIsWho : undefined;
	const canShowCaseHandoverAction = handover.showsAction;

	const displayLastMessage = useMemo(() => {
		if (!plainTextLastMessage) return plainTextLastMessage;
		const parsed = parseMessagePrefixes(plainTextLastMessage);
		const normalizeIds = (rawValue?: string | null) => {
			const compact = (rawValue || '').trim().toLowerCase();
			if (!compact) {
				return [];
			}
			if (compact.startsWith('@')) {
				const username = compact.slice(1).split(':')[0];
				return [compact, username, `@${username}`].filter(Boolean);
			}
			return [compact, `@${compact}`];
		};
		const matrixUserIdFromSession = getCurrentMatrixUserId();
		const currentUserIds = new Set<string>([
			...normalizeIds(matrixUserIdFromSession),
			...normalizeIds(userData?.userName)
		]);
		if (parsed.visibleToUserIds?.length) {
			const isVisible = parsed.visibleToUserIds.some((entry) =>
				normalizeIds(entry).some((normalizedEntry) =>
					currentUserIds.has(normalizedEntry)
				)
			);
			if (!isVisible) {
				return '';
			}
		}
		return parsed.cleanedMessage;
	}, [plainTextLastMessage, userData?.userName]);

	// #2934: old handover notices may carry a counsellor login (Frank, 11 Dec:
	// replaced on display for the advice seeker; the stored data stays). Only
	// system notices: a seeker's own message may hold any address they typed.
	const viewerIsAdviceSeeker = isAdviceSeekerViewer(userData);
	const lastMessageIsSystemNotice = isMatrixBackedSession
		? plainTextIsSystemNotice
		: parseMessagePrefixes(plainTextLastMessage).isSystemNotification;
	const maskLoginsFor = useMemo(
		() =>
			viewerIsAdviceSeeker && lastMessageIsSystemNotice
				? counsellorLoginMaskFor(activeSession)
				: undefined,
		[viewerIsAdviceSeeker, lastMessageIsSystemNotice, activeSession]
	);

	// Close dropdown when clicking outside
	useEffect(() => {
		const handleClickOutside = (e: MouseEvent) => {
			if (flyoutOpen) {
				const target = e.target as HTMLElement;
				if (
					!target.closest('.sessionsListItem__menuIcon') &&
					!target.closest('.sessionsListItem__dropdown')
				) {
					setFlyoutOpen(false);
				}
			}
		};
		document.addEventListener('mousedown', handleClickOutside);
		return () => {
			document.removeEventListener('mousedown', handleClickOutside);
		};
	}, [flyoutOpen]);

	useEffect(() => {
		if (!flyoutOpen) {
			return undefined;
		}

		const animationFrame = window.requestAnimationFrame(() => {
			const firstFocusable =
				dropdownRef.current?.querySelector<HTMLElement>(
					MENU_ENTRY_SELECTOR
				);
			firstFocusable?.focus();
		});

		const handleMenuDocumentKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				setFlyoutOpen(false);
				menuIconRef.current?.focus();
			}

			if (
				!e.defaultPrevented &&
				MENU_NAVIGATION_KEYS.includes(e.key) &&
				e.target instanceof Node &&
				dropdownRef.current?.contains(e.target)
			) {
				e.preventDefault();
				const next = nextMenuEntry(
					dropdownRef.current,
					e.target,
					e.key,
					e.shiftKey
				);
				if (next) {
					next.focus();
				} else {
					setFlyoutOpen(false);
					menuIconRef.current?.focus();
				}
			}
		};

		document.addEventListener('keydown', handleMenuDocumentKeyDown);
		return () => {
			window.cancelAnimationFrame(animationFrame);
			document.removeEventListener('keydown', handleMenuDocumentKeyDown);
		};
	}, [flyoutOpen]);

	// FE#2183: an open enquiry tells the counsellor how long the person has
	// waited instead of the date; the clock only ticks for those cards.
	const showsWaitingTime = !isAsker && !!activeSession?.isEnquiry;
	// A circle whose last date is over says so on its row (Frank, 4 Dec
	// 2026). Interna have no dates to end. A date still on the timeline
	// (a moved one the chat's own fields do not know) keeps the row quiet.
	const circleEnd =
		activeSession?.isGroup &&
		getModality(activeSession) !== Modality.INTERNAL_GROUP
			? getGroupCircleEnd(activeSession.item)
			: null;
	// The clock also ticks for a circle with an end, so the mark appears
	// without a reload.
	const now = useMinuteClock(showsWaitingTime || Boolean(circleEnd));
	const circleEnded =
		!upcomingAppointment &&
		isGroupCircleOver(
			{ active: activeSession?.item?.active, endsAt: circleEnd },
			now
		);

	const cardEdges = {
		isGroupStart,
		isGroupEnd,
		isBeforeActive,
		isAfterActive
	};

	// FE#2974: before the early returns, so the hook order never changes.
	const [restoreRefusal, setRestoreRefusal] = useState<RestoreRefusal | null>(
		null
	);

	if (!activeSession) {
		return null;
	}

	// MATRIX MIGRATION: a session whose consulting type the list does not know
	// gets a reduced card: the same card as every conversation (chip row, avatar,
	// name, one line), without the menu and marks that need the type. It joins
	// the list's outline like every other row (FE#2598, *6).
	if (!consultingType) {
		const openFallback = () =>
			navigate(
				`/sessions/consultant/sessionView/${activeSession.item.id}`
			);
		const fallbackName =
			resolvePersonName(activeSession.user) ||
			translate('sessionList.user.unknown');
		const fallbackTopic =
			// SAFETY: a string topic has no `name`, so it falls through to the label.
			(activeSession.item.topic as TopicSessionInterface)?.name ||
			translate('sessionList.fallback.topic');
		const fallbackTime = activeSession.item.messageDate
			? activeSession.item.messageDate * 1000
			: Date.parse(activeSession.item.createDate ?? '');
		const fallbackDate = Number.isFinite(fallbackTime)
			? new Date(fallbackTime).toLocaleDateString(
					defaultLanguage.split('@')[0]
				)
			: '';
		return (
			<ListCard
				edges={cardEdges}
				grouped={grouped}
				active={Boolean(isChatActive)}
				className={clsx(
					!isChatActive && 'sessionsListItem--read',
					'sessionsListItem--fallback'
				)}
				data-cy="session-list-item-fallback"
			>
				<div
					className="sessionsListItem__content sessionsListItem__content--flow"
					role="listitem"
					tabIndex={0}
					aria-label={`${fallbackName}, ${fallbackDate}`}
					aria-current={isChatActive ? 'true' : undefined}
					onClick={openFallback}
					onKeyDown={(event) => {
						if (event.key === 'Enter' || event.key === ' ') {
							event.preventDefault();
							openFallback();
						}
					}}
				>
					<div className="sessionsListItem__row">
						<div className="sessionsListItem__rowLeft">
							<TopicTag
								className="sessionsListItem__topic"
								title={fallbackTopic}
							>
								{fallbackTopic}
							</TopicTag>
						</div>
						<div className="sessionsListItem__rowRight">
							<div className="sessionsListItem__date">
								{fallbackDate}
							</div>
						</div>
					</div>
					<SessionCardBody
						avatar={
							<div className="sessionsListItem__icon">
								<SessionFallbackAvatar />
							</div>
						}
						name={
							<div className="sessionsListItem__username">
								{fallbackName}
							</div>
						}
						preview={
							<span className="sessionsListItem__subject">
								{translate('sessionList.fallback.preview')}
							</span>
						}
					/>
				</div>
			</ListCard>
		);
	}

	// Single source of truth for this item's route — the card click and the
	// menu's Request Help entry must never drift apart.
	const getSessionPath = () =>
		getSessionNavigationPath({
			listPath,
			sessionId: activeSession.item.id,
			groupId: activeSession.item.matrixRoomId,
			rid: activeSession.rid,
			isGroup: activeSession.isGroup,
			isAsker,
			isEmptyEnquiry: activeSession.isEmptyEnquiry,
			isLiveChat: getModality(activeSession) === Modality.LIVE_CHAT,
			tabSuffix: getSessionListTab()
		});

	const handleOnClick = () => {
		if (activeSession.item.id !== undefined) {
			navigate(getSessionPath());
		}
	};

	const isMenuInteractionTarget = (target: EventTarget | null) =>
		target instanceof HTMLElement &&
		Boolean(
			target.closest(
				'.sessionsListItem__menuIcon, .sessionsListItem__dropdown'
			)
		);

	const handleKeyDownListItem = (e: React.KeyboardEvent<HTMLElement>) => {
		if (isMenuInteractionTarget(e.target)) {
			return;
		}

		handleKeyDownLisItemContent?.(e);
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			handleOnClick();
		}
	};

	// Dropdown menu handlers
	const handleMenuClick = (e: React.MouseEvent) => {
		e.stopPropagation(); // Prevent card click
		const newState = !flyoutOpen;

		setFlyoutOpen(newState);
	};

	const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
		e.stopPropagation();

		if (e.key === 'Escape' && flyoutOpen) {
			setFlyoutOpen(false);
			e.currentTarget.focus();
		}
	};

	const closeFlyoutAndReturnFocus = () => {
		setFlyoutOpen(false);
		menuIconRef.current?.focus();
	};

	const handleDropdownKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
		if (MENU_NAVIGATION_KEYS.includes(e.key)) {
			e.preventDefault();
			e.stopPropagation();
			const next = nextMenuEntry(
				dropdownRef.current,
				document.activeElement,
				e.key,
				e.shiftKey
			);
			if (next) {
				next.focus();
			} else {
				closeFlyoutAndReturnFocus();
			}
			return;
		}

		if (e.key === 'Escape') {
			e.stopPropagation();
			closeFlyoutAndReturnFocus();
		}
	};

	const handleArchiveSession = () => {
		setFlyoutOpen(false);
		if (isRequestInProgress) return;
		if (endsChatForGuest(activeSession)) {
			menuIconRef.current?.focus();
			setOverlayItem(archiveLiveChatConfirmOverlayItem);
			setOverlayActive(true);
			return;
		}
		archiveCardSession();
	};

	// The "archived" confirmation is shown only once the server accepted; a
	// refusal shows the error and leaves the chat where it is.
	const archiveCardSession = () => {
		setIsRequestInProgress(true);
		archiveSession(activeSession)
			.then(() => {
				// The overlay lives in this card: removing the card now would
				// unmount it before the confirmation is ever seen.
				setOverlayItem(archiveSessionSuccessOverlayItem);
			})
			.catch(() => setOverlayItem(groupChatErrorOverlayItem))
			.finally(() => {
				setOverlayActive(true);
				setIsRequestInProgress(false);
			});
	};

	const handleDearchiveSession = () => {
		setFlyoutOpen(false);
		apiPutDearchive(activeSession.item.id, [
			FETCH_ERRORS.CONFLICT_WITH_RESPONSE,
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		])
			.then(() => {
				reloadActiveSession?.();
				setTimeout(() => {
					if (window.innerWidth >= 900) {
						navigate(
							`${listPath}/${activeSession.item.matrixRoomId}/${activeSession.item.id}${getSessionListTab()}`
						);
					} else {
						mobileListView();
						navigate(listPath);
					}
				}, 1000);
			})
			.catch((error) => {
				// ADR-049 D3: the advice seeker deleted the chat or the account.
				const refusal = restoreRefusalOf(error);
				if (refusal) {
					setRestoreRefusal(refusal);
					return;
				}
				setOverlayItem(groupChatErrorOverlayItem);
				setOverlayActive(true);
			});
	};

	// #1923: the asker confirms first; the overlay offers Leave and Cancel.
	// The confirmations open with focus back on the ⋮ trigger: the menu entry
	// unmounts, so the overlay's focus trap restores focus there on cancel.
	const handleLeaveGroup = () => {
		closeFlyoutAndReturnFocus();
		setOverlayItem(leaveGroupChatSecurityOverlayItem);
		setOverlayActive(true);
	};

	// Interna P0: the same "Informationen & Einstellungen" route as the header.
	const handleGroupInfo = () => {
		setFlyoutOpen(false);
		navigate(
			getGroupChatInfoLink(
				listPath,
				activeSession.item.matrixRoomId,
				activeSession.item.id,
				getSessionListTab()
			)
		);
	};

	// Interna P0: "Chat beenden" from the card, with the header's confirmation.
	const handleStopGroup = () => {
		closeFlyoutAndReturnFocus();
		setOverlayItem(stopGroupChatConfirmation(activeSession, translate));
		setOverlayActive(true);
	};

	// FE#781 / ADR-016: reuses SessionStream's `teamDiscussion=1` contract so
	// the list menu opens the very same Team-Besprechung panel, expanded.
	const handleRequestHelp = () => {
		setFlyoutOpen(false);
		navigate(withTeamDiscussionParam(getSessionPath()));
	};

	// #1189: same destination and router state as the header menu's entry
	// (SessionMenu.tsx). `isEditMode` is what makes CreateConversationView open
	// the existing chat instead of a blank create form.
	const handleChatSettings = () => {
		setFlyoutOpen(false);
		navigate(
			generatePath(
				`${listPath}/:groupId/:id/:subRoute?/:extraPath?${getSessionListTab()}`,
				{
					groupId: activeSession.item.matrixRoomId,
					id: String(activeSession.item.id),
					subRoute: 'editGroupChat'
				}
			),
			{ state: { isEditMode: true, prevIsInfoPage: false } }
		);
	};

	const removeArchivedSession = () =>
		sessionsDispatch({
			type: REMOVE_SESSIONS,
			ids: activeSession.item.matrixRoomId
				? [activeSession.item.matrixRoomId]
				: [activeSession.item.id]
		});

	const handleOverlayAction = (buttonFunction: string) => {
		if (isRequestInProgress) {
			return null;
		}
		setIsRequestInProgress(true);
		if (buttonFunction === OVERLAY_FUNCTIONS.CLOSE) {
			const wasArchived =
				overlayItem === archiveSessionSuccessOverlayItem;
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
			// Dismissing the confirmation must not leave the archived chat listed.
			if (wasArchived) removeArchivedSession();
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LEAVE_GROUP_CHAT) {
			const roomId = activeSession.item.matrixRoomId;
			if (roomId) markSelfLeave(roomId);
			apiPutGroupChat(activeSession.item.id, GROUP_CHAT_API.LEAVE)
				.then(() => setOverlayItem(leaveGroupChatSuccessOverlayItem))
				.catch(() => {
					if (roomId) clearSelfLeave(roomId);
					setOverlayItem(groupChatErrorOverlayItem);
				})
				.finally(() => setIsRequestInProgress(false));
		} else if (buttonFunction === OVERLAY_FUNCTIONS.STOP_GROUP_CHAT) {
			// Same transition as the chat header (groupChatStop.ts). The card's
			// overlay unmounts with the card, so the list update waits for REDIRECT.
			// The stopper needs no "this group was stopped" notice from Matrix.
			stopGroupChat(activeSession.item, { guardSelfLeave: true })
				.then(() => setOverlayItem(stopGroupChatSuccessOverlayItem))
				.catch(() => setOverlayItem(groupChatErrorOverlayItem))
				.finally(() => setIsRequestInProgress(false));
		} else if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			// A repeating group survives being stopped; everything else leaves
			// the list (same rule as the header, getStoppedGroupChatRemovalIds).
			const removalIds =
				overlayItem === stopGroupChatSuccessOverlayItem
					? getStoppedGroupChatRemovalIds(activeSession.item)
					: activeSession.item.matrixRoomId
						? [activeSession.item.matrixRoomId]
						: [activeSession.item.id];
			// Removing the card unmounts this overlay, so it is the last step.
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
			if (removalIds) {
				sessionsDispatch({
					type: REMOVE_SESSIONS,
					isGroup: activeSession.isGroup,
					ids: removalIds
				});
			}
			mobileListView();
			navigate(listPath + getSessionListTab());
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LOGOUT) {
			logoutAndForgetDevice();
		} else if (buttonFunction === ARCHIVE_RUNNING_LIVE_CHAT) {
			archiveCardSession();
		} else if (buttonFunction === OVERLAY_FUNCTIONS.ARCHIVE) {
			// The request already succeeded; this only leaves the archived chat.
			// Removing the card unmounts this overlay, so it is the last step.
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
			setFlyoutOpen(false);
			mobileListView();
			navigate(listPath);
			removeArchivedSession();
		}
	};

	const prettyPrintDate = (
		messageDate: number, // seconds since epoch
		createDate: string // ISO8601 string
	) => {
		// Prioritize messageDate (last message) over createDate
		const dateToUse =
			messageDate && messageDate > 0
				? messageDate * MILLISECONDS_PER_SECOND
				: convertISO8601ToMSSinceEpoch(createDate);

		const prettyDate = getPrettyDateFromMessageDate(
			dateToUse / MILLISECONDS_PER_SECOND
		);

		return prettyDate.str ? translate(prettyDate.str) : prettyDate.date;
	};

	// Hoisted above the group branch (rail work, 09.09.2026): the collapsed
	// 80 px rail renders ONE pill for both branches, so the row's display name
	// has to exist before the branch does. Pure string work — no hook, no
	// behaviour change for the card list.
	const hasConsultantData = !!activeSession.consultant;
	// An unwritten enquiry is not searched for yet, so the magnet rests.
	const isSearchingForConsultant =
		isAsker && !hasConsultantData && !activeSession.isEmptyEnquiry;
	let sessionTopic = '';

	// Card title:
	// - Consultant seen by an asker: the same name pipeline the chat messages
	//   use — the display name, else the User-ID exactly as the bubble shows
	//   it (#1494).
	// - Asker seen by a consultant: the anonymous User-ID is the platform's
	//   read-only identity anchor (#1209). Never humanize it — dropping
	//   underscores and the trailing digit block produces a different name
	//   than the chat header shows for the same user, so a card title of
	//   "hundchen zuri" would not match a header of "hundchen_zuri_3168".
	//   Match the header exactly.
	if (isAsker) {
		if (hasConsultantData) {
			// #2934: like the chat header, never the counsellor's login.
			sessionTopic = publishableCounsellorTitle(
				activeSession.consultant,
				translate
			);
		} else if (activeSession.isEmptyEnquiry) {
			sessionTopic = translate('sessionList.user.writeEnquiry');
		} else {
			sessionTopic = translate('sessionList.user.consultantUnknown');
		}
	} else if (
		!activeSession.isGroup &&
		isDeletedGuest(activeSession.user?.temporaryAccount)
	) {
		// ORISO-UserService#1486: the guest's temporary account is gone.
		sessionTopic = translate('temporaryAccount.deletedGuest');
	} else {
		/* FE#2346: an advice seeker known only by an account handle (mail,
		   Matrix id) is named by role, as in the chat header — never the
		   handle, never a blank title. */
		sessionTopic =
			resolvePersonName(activeSession.user) ||
			translate('groupChat.info.subscribers.role.asker');
	}

	// -------------------------------------------------------------------
	// Collapsed rail — Frank, 09.09.2026 (*2)
	// -------------------------------------------------------------------
	// "Die Kreise … sind … bisschen eiförmig. Ich würde mir wünschen, wir
	// hätten da mehr Infos drin … wir machen daraus hochförmige Pillen und
	// können dann unten Icons und Details hinzufügen … Und wir sollten
	// diesen Abstand auch halten."
	//
	// Until now the rail was THIS card with every field hidden by
	// `sessionsList__wrapper--iconOnly` and the remains rounded with
	// `border-radius: 50%` on a 48 × 50 px box — the egg. The rail row is
	// now its own thing: a portrait pill with the state marks the list
	// already knows. Each mark's source is documented in
	// `sessionsList/sessionRailState.ts`; none is invented here.
	//
	// The labels are existing catalogue keys — the i18n guard runs at drift
	// budget 0, so this change adds none.
	if (isRail) {
		const railName = activeSession.isGroup
			? typeof activeSession.item.topic === 'string'
				? activeSession.item.topic
				: activeSession.item.topic?.name ||
					translate('groupChat.noTopicSpecified')
			: sessionTopic;
		// The rail's tooltips. Every string is built here and handed over
		// ready — `SessionRailPill` translates nothing and fetches nothing.
		const previewBody = (preview: TimedRoomPreview | null) => {
			if (!preview || preview.kind === 'encrypted') {
				return undefined;
			}
			return preview.kind === 'text'
				? (preview.isSystemNotice &&
					viewerIsAdviceSeeker &&
					preview.text
						? maskCounsellorLogins(
								preview.text,
								counsellorLoginMaskFor(activeSession)
							)
						: preview.text) || undefined
				: toPreviewKindText(
						preview.kind,
						translate as PreviewTranslate,
						isConsultantViewer,
						preview.endedBy,
						preview.username,
						leftChatAsker
					);
		};
		const previewWhen = (preview: TimedRoomPreview | null) =>
			preview
				? prettyPrintDate(
						Math.round(preview.ts / MILLISECONDS_PER_SECOND),
						activeSession.item.createDate
					)
				: undefined;
		const mainUnreadCount = getRoomUnreadCount(
			activeSession.item.matrixRoomId
		);
		const supervisionUnreadCount = supervisionSideRoomId
			? getRoomUnreadCount(supervisionSideRoomId)
			: 0;
		const railUnreadCount = mainUnreadCount + supervisionUnreadCount;
		const railMainTooltip = {
			body: previewBody(railChannelPreviews?.main ?? null),
			meta: previewWhen(railChannelPreviews?.main ?? null)
		};
		const railTooltips = {
			pill: {
				title: railName,
				body: isMatrixBackedSession
					? previewBody(railChannelPreviews?.main ?? null)
					: (maskLoginsFor && displayLastMessage
							? maskCounsellorLogins(
									toMessagePreviewText(displayLastMessage),
									maskLoginsFor
								)
							: displayLastMessage) || undefined,
				meta: prettyPrintDate(
					activeSession.item.messageDate,
					activeSession.item.createDate
				)
			},
			marks: {
				thread: {
					body: previewBody(railChannelPreviews?.thread ?? null),
					meta: previewWhen(railChannelPreviews?.thread ?? null)
				},
				mail: railMainTooltip,
				// FE#1952: a direct-link conversation's origin mark stands in the
				// mail's slot and previews the same main channel.
				videoCall: railMainTooltip,
				audioCall: railMainTooltip,
				directLink: railMainTooltip,
				supervision: {
					body: previewBody(railSupervisionPreview),
					meta: previewWhen(railSupervisionPreview)
				},
				unread:
					railUnreadCount > 0
						? {
								body: translate(
									'sessionList.rail.unreadCount',
									{ count: railUnreadCount }
								)
							}
						: undefined
			}
		};
		const railAvatar = activeSession.isGroup ? (
			<UserAvatar
				chatOutline
				username={activeSession.item.matrixRoomId || 'group'}
				displayName={railName}
				userId={
					activeSession.item.matrixRoomId ||
					String(activeSession.item.id ?? 'group')
				}
				size={AVATAR_SIZES.session}
				ring={false}
			/>
		) : !isAsker ? (
			<MessageAvatar
				isGroup={false}
				isSystemNotification={false}
				userId={
					activeSession.item.askerMatrixUserId ||
					activeSession.user?.username ||
					'unknown'
				}
				username={activeSession.user?.username || ''}
				displayName={railName}
				choice={chosenAvatarOf(activeSession.user)}
				size={AVATAR_SIZES.session}
			/>
		) : (
			<UserAvatar
				chatOutline
				username={activeSession.consultant?.username || 'User'}
				displayName={railName}
				userId={
					activeSession.item.consultantMatrixUserId ||
					activeSession.consultant?.id ||
					activeSession.consultant?.consultantId ||
					'unknown'
				}
				choice={counsellorChoiceOf(
					chosenAvatarOf(activeSession.consultant)
				)}
				avatarDisplayName={activeSession.consultant?.displayName}
				pictureOwnerId={
					activeSession.consultant?.id ||
					activeSession.consultant?.consultantId
				}
				size={AVATAR_SIZES.session}
				ring={false}
			/>
		);
		return (
			<div
				onClick={handleOnClick}
				className={clsx(
					'sessionsListItem',
					'sessionsListItem--rail',
					isChatActive && 'sessionsListItem--active',
					!isChatActive && !isItemUnread && 'sessionsListItem--read'
				)}
				data-group-id={
					activeSession.isGroup
						? activeSession.rid || ''
						: activeSession.item.matrixRoomId
				}
				data-cy="session-list-item"
				data-search-keep-open
			>
				<SessionRailPill
					name={railName}
					avatar={railAvatar}
					marks={getSessionRailMarks({
						previewChannel: matrixSessionPreview?.channel,
						supervisionState,
						modality: getModality(activeSession),
						directLinkMedium: getDirectLinkMedium(activeSession),
						appointment: Boolean(upcomingAppointment),
						unread: isItemUnread || supervisionUnreadCount > 0
					})}
					markLabels={{
						thread: translate('chatStage.switcher.kind.thread'),
						supervision: translate(
							'sessionList.toolbar.chips.supervision'
						),
						mail: translate('sessionList.toolbar.chips.nearby'),
						videoCall: directInvitationVia('VIDEO'),
						audioCall: directInvitationVia('AUDIO'),
						directLink: directInvitationVia('CHAT'),
						appointment:
							upcomingAppointment ||
							translate('sessionList.timeline.upcoming'),
						unread: translate('sessionList.toolbar.chips.unread')
					}}
					appointmentModality={upcomingAppointmentModality}
					tooltips={railTooltips}
					unreadCount={railUnreadCount}
					active={isChatActive}
					// The click bubbles to the row (which navigates); Enter and
					// Space are handled — and default-prevented — by the row's
					// key handler, so nothing fires twice.
					onKeyDown={(event) => {
						if (!event.defaultPrevented) {
							handleKeyDownListItem(event);
						}
					}}
					buttonRef={itemRef}
					role="tab"
					aria-selected={isChatActive}
					tabIndex={index === 0 ? 0 : -1}
				/>
			</div>
		);
	}

	// FE#1725 batch mode: the case's own row below the text, like the
	// appointment row. Beside Mail/Video the "Select" label was cut short.
	const caseHandoverAction = (inRow = false) => (
		<CaseHandoverActionButton
			size={inRow ? 'xsmall' : 'compact'}
			labels={{
				requestAccess: translate('caseHandover.list.requestAccess'),
				awaitingApproval: translate(
					'caseHandover.list.awaitingApproval'
				),
				awaitingApprovalShort: translate(
					'caseHandover.list.awaitingApprovalShort'
				),
				accessGranted: translate('caseHandover.list.accessGranted'),
				accessDenied: translate('caseHandover.list.accessDenied'),
				selectCase: translate('caseHandover.batch.selectCase'),
				menuLabel: translate('caseHandover.menu.label')
			}}
			state={caseHandoverActionState}
			describedBy={caseNameId}
			surfaceRef={cardRef}
			batchMode={caseHandoverBatchMode}
			selected={caseHandoverSelected}
			disabled={caseHandoverBatchMode && !handover.selectable}
			onRequestAccess={handleOnClick}
			tourTarget={
				index === 0 ? 'case-handover-request-access' : undefined
			}
			onToggleSelect={() => onCaseHandoverSelect?.(activeSession.item.id)}
			batchMenuItems={handover.selectMenuItems}
			statusMenuItems={handover.statusMenuItems}
		/>
	);
	// Selection mode: the select split button has its own row below the text
	// (ADR-024); the appointment moves into the message line.
	const caseHandoverInRow = handover.inRow;
	const caseHandoverActionInPreview = handover.inPreview;
	// The appointment sits in the Mail row, the select row stacked below it
	// (FE#2716): the row starts at the card's edge and sits closer.
	const appointmentInMailRow = Boolean(
		!(canShowCaseHandoverAction && !caseHandoverBatchMode) &&
			caseHandoverInRow &&
			appointmentAction
	);
	const caseHandoverRow = caseHandoverInRow && (
		<div
			className="sessionsListItem__appointment sessionsListItem__appointment--select"
			data-cy="session-card-handover-select-row"
		>
			<div className="sessionsListItem__appointmentButton">
				{caseHandoverAction(true)}
			</div>
		</div>
	);

	// Its own keys and clicks: only the main part opens the room.
	const appointmentRowWith = (kind?: React.ReactNode) =>
		appointmentAction && (
			<div
				className="sessionsListItem__appointment"
				data-cy="session-card-appointment"
				onClick={(e) => e.stopPropagation()}
				onKeyDown={(e) => e.stopPropagation()}
			>
				<div className="sessionsListItem__appointmentButton">
					{appointmentAction({
						openRoom: handleOnClick,
						active: Boolean(isChatActive)
					})}
				</div>
				{kind && (
					<div
						className="sessionsListItem__appointmentKind"
						data-cy="session-card-appointment-kind"
					>
						{kind}
					</div>
				)}
			</div>
		);

	if (activeSession.isGroup) {
		const isMyChat = () =>
			activeSession.consultant &&
			userData.userId === activeSession.consultant.id;
		const defaultSubjectText = isMyChat()
			? translate('groupChat.listItem.subjectEmpty.self')
			: translate('groupChat.listItem.subjectEmpty.other');
		const groupModality = getModality(activeSession);
		const groupCardDate = prettyPrintDate(
			activeSession.item.messageDate,
			activeSession.item.createdAt
		);
		// Interna: the tag source lives in internalGroupTag.ts (Frank, 1 Dec 2026).
		const interna =
			groupModality === Modality.INTERNAL_GROUP
				? internalGroupTag(
						{
							agencyNames: (
								activeSession.item.assignedAgencies || []
							).map((agency) => agency?.name || ''),
							creatorName:
								activeSession.consultant?.displayName ||
								activeSession.consultant?.firstName ||
								activeSession.consultant?.username ||
								'',
							isMine: Boolean(isMyChat())
						},
						translate
					)
				: null;
		// A group stores only `topic`; for a Gesprächskreis it is the chosen topic.
		const groupName =
			typeof activeSession.item.topic === 'string'
				? activeSession.item.topic
				: activeSession.item.topic?.name || '';
		const groupKind = (
			<>
				{groupModality === Modality.INTERNAL_GROUP && (
					<div
						className={clsx(
							'sessionsListItem__consultingTypeIcon',
							'sessionsListItem__consultingTypeIcon--internal'
						)}
					>
						<ConsultingKindIcon
							src={internalConversationIcon}
							hoverSrc={internalConversationHoverIcon}
						/>
						<span className="sessionsListItem__consultingTypeIcon--internalLabel">
							{translate('sessionList.item.sessionType.internal')}
						</span>
					</div>
				)}
				{groupModality === Modality.SELF_HELP && (
					<div
						className={clsx(
							'sessionsListItem__consultingTypeIcon',
							'sessionsListItem__consultingTypeIcon--selfHelp'
						)}
					>
						<ConsultingKindIcon
							src={selfHelpIcon}
							hoverSrc={selfHelpHoverIcon}
						/>
						<span className="sessionsListItem__consultingTypeIcon--selfHelpLabel">
							{translate('sessionList.item.sessionType.selfHelp')}
						</span>
					</div>
				)}
				{groupModality !== Modality.INTERNAL_GROUP &&
					groupModality !== Modality.SELF_HELP && (
						<div className="sessionsListItem__consultingTypeIcon">
							<img
								src={teamImage}
								alt={translate(
									'sessionList.item.sessionType.team'
								)}
								className="sessionsListItem__consultingTypeIcon--team"
							/>
						</div>
					)}
			</>
		);

		return (
			<>
				<div
					onClick={handleOnClick}
					className={clsx(
						listCardClassName({
							edges: cardEdges,
							active: isChatActive,
							grouped
						}),
						'sessionsListItem--groupChat',
						appointmentAction &&
							'sessionsListItem--withAppointment',
						appointmentAction && 'sessionsListItem--kindInRow',
						flyoutOpen && 'sessionsListItem--menuOpen',
						!isChatActive &&
							!isItemUnread &&
							'sessionsListItem--read'
					)}
					data-group-id={activeSession.rid ? activeSession.rid : ''}
					data-cy="session-list-item"
					data-search-keep-open
					// The first group row: the circle of the practice flow
					// (FE#2545); harmless on a real list.
					data-tour-target={
						index === 0 ? 'groupchat-list-item' : undefined
					}
				>
					<div
						className={clsx(
							'sessionsListItem__content',
							'sessionsListItem__content--flow',
							isChatActive && 'sessionsListItem__content--active'
						)}
						onKeyDown={(e) => handleKeyDownListItem(e)}
						ref={setCardRef}
						tabIndex={index === 0 ? 0 : -1}
						role="listitem"
						aria-current={isChatActive ? 'true' : undefined}
					>
						<div className="sessionsListItem__row">
							<div className="sessionsListItem__rowLeft">
								{interna &&
									(interna.detail ? (
										<div className="sessionsListItem__topicPostcodeGroup">
											<TopicTag
												className="sessionsListItem__topic"
												title={interna.label}
											>
												{interna.label}
											</TopicTag>
											<div className="sessionsListItem__postcode">
												{interna.detail}
											</div>
										</div>
									) : (
										<TopicTag
											className="sessionsListItem__topic"
											title={interna.label}
										>
											{interna.label}
										</TopicTag>
									))}
								{groupModality !== Modality.INTERNAL_GROUP && (
									<TopicTag className="sessionsListItem__topic">
										{(groupModality ===
											Modality.SELF_HELP &&
											groupName) ||
											translate(
												'groupChat.noTopicSpecified'
											)}
									</TopicTag>
								)}
							</div>
							<div className="sessionsListItem__rowRight">
								{groupModality === Modality.INTERNAL_GROUP &&
									datePlacement === 'corner' && (
										<div className="sessionsListItem__date">
											{groupCardDate}
										</div>
									)}
								{/*
								 * Only `showChatSettings` can be true here: the other
								 * flags need `isSession`, which `buildExtendedSession`
								 * never sets alongside `isGroup`. That invariant is
								 * load-bearing — Overlay and LegalLinkModal live in
								 * the main return below, so an archive entry surfacing
								 * on a group row would fire with no confirmation
								 * behind it. Widen the helper
								 * for group chats only together with those.
								 */}
								{(hasChatroomSettingsActions ||
									chatroomSettingsMenu.showLeaveGroup) && (
									<SessionListItemMenu
										flyoutOpen={flyoutOpen}
										menuIconRef={menuIconRef}
										surfaceRef={cardRef}
										dropdownRef={dropdownRef}
										dropdownId={dropdownId}
										dropdownLabel={dropdownLabel}
										translate={translate}
										onMenuClick={handleMenuClick}
										onClose={() => setFlyoutOpen(false)}
										onMenuKeyDown={handleMenuKeyDown}
										onDropdownKeyDown={
											handleDropdownKeyDown
										}
										isAsker={isAsker}
										visibility={chatroomSettingsMenu}
										onChatSettings={handleChatSettings}
										onArchive={handleArchiveSession}
										onDearchive={handleDearchiveSession}
										onRequestHelp={handleRequestHelp}
										onLeaveGroup={handleLeaveGroup}
										onGroupInfo={handleGroupInfo}
										onStopGroup={handleStopGroup}
										legalLinks={legalLinks}
										agencyId={activeSession?.agency?.id}
										onLegalLinkClick={(title, url) => {
											setFlyoutOpen(false);
											setLegalModal({ title, url });
										}}
									/>
								)}
							</div>
						</div>
						{groupModality === Modality.INTERNAL_GROUP &&
							datePlacement === 'line' && (
								<div
									className="sessionsListItem__dateLine"
									data-cy="session-card-date-line"
								>
									{groupCardDate}
								</div>
							)}
						<SessionCardBody
							geometry={{
								...SESSION_CARD_GEOMETRY,
								avatarWidth: groupCardStackWidth(
									groupParticipantCount
								)
							}}
							name={
								<div
									className={clsx(
										'sessionsListItem__username',
										!isItemUnread &&
											'sessionsListItem__username--readLabel'
									)}
								>
									{groupName}
								</div>
							}
							avatar={
								<div className="sessionsListItem__participants">
									<GroupCardParticipants
										roomId={matrixRoomId}
										enabled={
											Boolean(activeSession?.isGroup) &&
											!caseHandoverContentLocked
										}
									/>
									{upcomingAppointment && (
										<UpcomingAppointmentClock
											label={upcomingAppointment}
											modality={
												upcomingAppointmentModality
											}
											overlay
										/>
									)}
								</div>
							}
							preview={
								<>
									{runningCall ? (
										<SessionListItemRunningCall
											call={runningCall}
										/>
									) : (
										<SessionListItemLastMessage
											maskLoginsFor={maskLoginsFor}
											lastMessage={
												displayLastMessage
													? displayLastMessage
													: defaultSubjectText
											}
										/>
									)}
									{activeSession.item.attachment && (
										<SessionListItemAttachment
											attachment={
												activeSession.item.attachment
											}
										/>
									)}
								</>
							}
							trailing={
								<>
									{pendingDeletion && (
										<PendingDeletionListNote
											pending={pendingDeletion}
											viewer={
												isAsker
													? 'seeker'
													: 'counsellor'
											}
										/>
									)}
									{circleEnded && (
										<span
											className="sessionsListItem__circleEnded"
											data-testid="group-circle-ended"
										>
											{translate(
												'groupChat.listItem.endedLabel'
											)}
										</span>
									)}
									{groupKind}
								</>
							}
						/>
						{appointmentRowWith(groupKind)}
					</div>
				</div>
				{/* Siblings of the card, so overlay clicks never open the group. */}
				{overlayActive && overlayItem && (
					<Overlay
						item={overlayItem}
						handleOverlay={handleOverlayAction}
					/>
				)}
				<RestoreRefusedDialog
					reason={restoreRefusal}
					onClose={() => setRestoreRefusal(null)}
				/>
				{legalModal && (
					<LegalLinkModal
						title={legalModal.title}
						url={legalModal.url}
						onClose={() => setLegalModal(null)}
						{...(legalDepartment
							? { scope: 'agency' as const, ...legalDepartment }
							: {})}
					/>
				)}
			</>
		);
	}

	const postcodeLabel = getDisplayablePostcode(activeSession.item.postcode);
	const modality = getModality(activeSession);
	// FE#2546 (Frank, 2026-11-25): a conversation opened through a
	// Direkteinladung is Mail-Beratung; the card says "Mail" and adds the
	// channel (Video / Audio / Chat) as a tag.
	const directLinkMedium = getDirectLinkMedium(activeSession);
	// FE#1870: an Erstanfrage from the agency link says so, unless the Träger
	// switched the label off.
	const agencyLinkLabel =
		!isAsker &&
		!!activeSession?.isEnquiry &&
		modality === Modality.AGENCY_COUNSELLING &&
		!directLinkMedium &&
		showsAgencyLinkLabel(activeSession.item, tenant?.settings);
	const isAnonymousChat = getModality(activeSession) === Modality.LIVE_CHAT;
	const shouldShowPostcode =
		!isAsker &&
		!autoSelectPostcode &&
		!isAnonymousChat &&
		Boolean(postcodeLabel);
	const waitingTime = showsWaitingTime
		? getEnquiryWaitingTime(
				convertISO8601ToMSSinceEpoch(activeSession.item.createDate),
				now
			)
		: null;
	const cardDate = waitingTime
		? translate(`sessionList.item.waiting.${waitingTime.unit}`, {
				count: waitingTime.count
			})
		: prettyPrintDate(
				activeSession.item.messageDate,
				activeSession.item.createDate
			);
	// FE#2182: nothing written yet → the body centres the name on the avatar.
	const hasCardPreview =
		canShowCaseHandoverAction ||
		caseHandoverContentLocked ||
		(!activeSession.isEmptyEnquiry &&
			Boolean(
				displayLastMessage ||
					activeSession.item.lastMessageType ||
					matrixPreviewLine?.glyphs?.length
			)) ||
		!!activeSession.item.attachment ||
		!!activeSession.item.videoCallMessageDTO;

	return (
		<div
			onClick={handleOnClick}
			className={clsx(
				listCardClassName({
					edges: cardEdges,
					active: isChatActive,
					grouped
				}),
				appointmentAction && 'sessionsListItem--withAppointment',
				appointmentInMailRow &&
					'sessionsListItem--appointmentInMailRow',
				flyoutOpen && 'sessionsListItem--menuOpen',
				isAnonymousChat && `sessionsListItem--anonymous`,
				!isChatActive && !isItemUnread && 'sessionsListItem--read'
			)}
			data-group-id={activeSession.item.matrixRoomId}
			data-cy="session-list-item"
			data-search-keep-open
			// The first enquiry card: the only case of the practice flow, and
			// harmless on a real list (the tour never targets it there).
			data-tour-target={
				index === 0 && activeSession.isEnquiry
					? 'enquiry-list-item'
					: undefined
			}
		>
			<div
				className={clsx(
					'sessionsListItem__content',
					'sessionsListItem__content--flow',
					isAnonymousChat && 'sessionsListItem__content--anonymous',
					/* The whole card, not the glyph, replays the magnet on hover. */
					isSearchingForConsultant && 'consultantSearchLoaderHost'
				)}
				onKeyDown={(e) => handleKeyDownListItem(e)}
				ref={setCardRef}
				tabIndex={index === 0 ? 0 : -1}
				role="listitem"
				aria-current={isChatActive ? 'true' : undefined}
			>
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__rowLeft">
						{isAnonymousChat ? (
							<>
								{/* Anonymous live-chat askers usually don't
								   pick a topic. Fall back to the "No topic
								   specified" chip used by group-chat cards
								   so the topic column is never empty. */}
								<TopicTag
									className="sessionsListItem__topic"
									title={
										topic?.name ||
										translate('groupChat.noTopicSpecified')
									}
								>
									{topic?.name ||
										translate('groupChat.noTopicSpecified')}
								</TopicTag>
								<div className="sessionsListItem__consultingType" />
							</>
						) : shouldShowPostcode && topic?.name ? (
							<div className="sessionsListItem__topicPostcodeGroup">
								<TopicTag
									className="sessionsListItem__topic"
									title={topic.name}
								>
									{topic.name}
								</TopicTag>
								<div className="sessionsListItem__postcode">
									{postcodeLabel}
								</div>
							</div>
						) : (
							<>
								{topic?.name && (
									<TopicTag
										className="sessionsListItem__topic"
										title={topic.name}
									>
										{topic.name}
									</TopicTag>
								)}
								<div className="sessionsListItem__consultingType">
									{shouldShowPostcode ? (
										<div
											className={clsx(
												'sessionsListItem__postcode',
												'sessionsListItem__postcode--standalone'
											)}
										>
											{postcodeLabel}
										</div>
									) : null}
								</div>
							</>
						)}
					</div>
					<div
						className={clsx(
							'sessionsListItem__rowRight',
							waitingTime && 'sessionsListItem__rowRight--waiting'
						)}
					>
						{datePlacement === 'corner' && (
							<div
								className={clsx(
									'sessionsListItem__date',
									waitingTime &&
										'sessionsListItem__date--waiting'
								)}
							>
								{cardDate}
							</div>
						)}
						{(isAsker || hasChatroomSettingsActions) && (
							<SessionListItemMenu
								flyoutOpen={flyoutOpen}
								menuIconRef={menuIconRef}
								surfaceRef={cardRef}
								dropdownRef={dropdownRef}
								dropdownId={dropdownId}
								dropdownLabel={dropdownLabel}
								translate={translate}
								onMenuClick={handleMenuClick}
								onClose={() => setFlyoutOpen(false)}
								onMenuKeyDown={handleMenuKeyDown}
								onDropdownKeyDown={handleDropdownKeyDown}
								isAsker={isAsker}
								visibility={chatroomSettingsMenu}
								onChatSettings={handleChatSettings}
								onArchive={handleArchiveSession}
								archiveDescriptionKey={
									modality === Modality.LIVE_CHAT
										? 'chatFlyout.archiveLiveChatDescription'
										: undefined
								}
								onDearchive={handleDearchiveSession}
								onRequestHelp={handleRequestHelp}
								legalLinks={legalLinks}
								agencyId={activeSession?.agency?.id}
								onLegalLinkClick={(title, url) => {
									setFlyoutOpen(false);
									setLegalModal({ title, url });
								}}
							/>
						)}
					</div>
				</div>
				{datePlacement === 'line' && (
					<div
						className={clsx(
							'sessionsListItem__dateLine',
							waitingTime && 'sessionsListItem__dateLine--waiting'
						)}
						data-cy="session-card-date-line"
					>
						{cardDate}
					</div>
				)}
				{/* Storybook: https://dev.oriso.org/storybook-frontend/?path=/story/components-session-list-sessionlistitem--card-layout */}
				<SessionCardBody
					// Who is who (two lines) beside an appointment: one more
					// line, so the 32 px date sits level with Mail and below
					// "Berater:in" instead of on it (Frank, 2 Dec 2026).
					geometry={
						whoIsWho && caseHandoverInRow && appointmentAction
							? {
									...SESSION_CARD_GEOMETRY,
									previewLines:
										SESSION_CARD_GEOMETRY.previewLines + 1
								}
							: supervisionPeople
								? {
										...SESSION_CARD_GEOMETRY,
										avatarWidth: groupCardStackWidth(2)
									}
								: undefined
					}
					name={
						<div
							id={caseNameId}
							className={clsx(
								'sessionsListItem__username',
								!isItemUnread &&
									'sessionsListItem__username--readLabel',
								supervisionPeople &&
									'sessionsListItem__username--people'
							)}
						>
							{activeSession.isGroup &&
								activeSession.item.modality && (
									<GroupModalityIcon
										className="sessionsListItem__groupModalityIcon"
										aria-label={translate(
											`groupChat.create.modality.options.${activeSession.item.modality.toLowerCase()}`
										)}
									/>
								)}
							{supervisionPeople ? (
								<>
									<span className="sessionsListItem__personName">
										{
											supervisionPeople.counsellor
												.displayName
										}
									</span>
									{supervisionPeople.counsellor.roleLabel && (
										<span className="sessionsListItem__personRole">
											{
												supervisionPeople.counsellor
													.roleLabel
											}
										</span>
									)}
								</>
							) : (
								sessionTopic
							)}
						</div>
					}
					avatar={
						<div className="sessionsListItem__icon">
							{supervisionPeople ? (
								// The faces repeat the names written beside them:
								// no extra tab stops, read once (review on #2853).
								<div
									className="sessionsListItem__participants"
									inert
								>
									<ParticipantAvatarStack
										participants={
											supervisionPeople.participants
										}
										size={AVATAR_SIZES.message}
										overlap={GROUP_CARD_OVERLAP}
										maxVisible={2}
										order="given"
										data-cy="supervision-people"
									/>
								</div>
							) : isSupervisedByMe ? (
								<div
									className="sessionsListItem__supervisionBadge"
									data-testid="supervision-badge"
									role="img"
									title={translate(
										'sessionList.supervision.badge'
									)}
									aria-label={translate(
										'sessionList.supervision.badge'
									)}
								>
									<SupervisionIcon
										aria-hidden="true"
										focusable="false"
									/>
								</div>
							) : showSilentMemberEye ? (
								/* ADR-023 rule 3: every mark has a name. */
								<div
									role="img"
									aria-label={translate(
										'sessionList.supervision.badge'
									)}
									title={translate(
										'sessionList.supervision.badge'
									)}
									className="sessionsListItem__silentMemberEye"
								>
									<ShowPasswordIcon aria-hidden="true" />
								</div>
							) : isAsker && !hasConsultantData ? (
								/* Points right, into the card's width, so the card's corner clip never cuts the beam. */
								<ConsultantSearchLoader
									size="40px"
									animated={isSearchingForConsultant}
								/>
							) : !isAsker ? (
								// Restored username+icon linkage: the asker card
								// shows the SAME animal avatar the chat derives
								// from the rc user id (generateAvatarForUser).
								<MessageAvatar
									isGroup={!!activeSession.isGroup}
									isSystemNotification={false}
									userId={
										activeSession.item.askerMatrixUserId ||
										activeSession.user?.username ||
										'unknown'
									}
									username={
										activeSession.user?.username || ''
									}
									displayName={sessionTopic}
									choice={chosenAvatarOf(activeSession.user)}
									size={48}
									outline={false}
								/>
							) : (
								<UserAvatar
									chatOutline
									username={
										activeSession.consultant?.username ||
										'User'
									}
									displayName={sessionTopic}
									userId={
										activeSession.item
											.consultantMatrixUserId ||
										activeSession.consultant?.id ||
										activeSession.consultant
											?.consultantId ||
										'unknown'
									}
									choice={counsellorChoiceOf(
										chosenAvatarOf(activeSession.consultant)
									)}
									avatarDisplayName={
										activeSession.consultant?.displayName
									}
									pictureOwnerId={
										activeSession.consultant?.id ||
										activeSession.consultant?.consultantId
									}
									size="48px"
									ring={false}
									outline={false}
								/>
							)}
							{upcomingAppointment && !caseHandoverInRow && (
								<UpcomingAppointmentClock
									label={upcomingAppointment}
									modality={upcomingAppointmentModality}
									overlay
								/>
							)}
						</div>
					}
					preview={
						hasCardPreview || supervisionPeople ? (
							<>
								{supervisionPeople && (
									<div
										className={clsx(
											'sessionsListItem__supervisionAsker',
											!isItemUnread &&
												'sessionsListItem__supervisionAsker--read'
										)}
										data-testid="supervision-asker"
									>
										<span className="sessionsListItem__personName">
											{
												supervisionPeople.asker
													.displayName
											}
										</span>
										{supervisionPeople.asker.roleLabel && (
											<span className="sessionsListItem__personRole">
												{
													supervisionPeople.asker
														.roleLabel
												}
											</span>
										)}
									</div>
								)}
								{/* Figma nodes 115/1139/312: when the case-handover action
							    button is shown it takes the place of the last-message
							    preview (the text sits "under" the button). Without a
							    button the normal last message is shown. */}
								{!caseHandoverActionInPreview &&
									runningCall && (
										<SessionListItemRunningCall
											call={runningCall}
										/>
									)}
								{/* Frank (2 Dec 2026): a locked case found in the
								    search says who is who; the hint fills the
								    Mail row unless an appointment sits there. */}
								{!caseHandoverActionInPreview &&
									!runningCall &&
									whoIsWho && (
										<CaseHandoverWhoIsWho
											lines={whoIsWho}
											hint={
												caseHandoverInRow &&
												appointmentAction
													? undefined
													: translate(
															'caseHandover.list.hiddenPreview'
														)
											}
										/>
									)}
								{!caseHandoverActionInPreview &&
									!runningCall &&
									!whoIsWho &&
									caseHandoverInRow &&
									appointmentAction && (
										// The appointment sits in the Mail row; the
										// message keeps its first line.
										<div className="sessionsListItem__previewOneLine">
											<SessionListItemLastMessage
												maskLoginsFor={maskLoginsFor}
												lastMessage={displayLastMessage}
												lastMessageType={null}
												language={language}
											/>
										</div>
									)}
								{!caseHandoverActionInPreview &&
									!runningCall &&
									!whoIsWho &&
									!(
										caseHandoverInRow && appointmentAction
									) && (
										<SessionListItemLastMessage
											maskLoginsFor={maskLoginsFor}
											lastMessage={
												caseHandoverContentLocked
													? translate(
															'caseHandover.list.hiddenPreview'
														)
													: displayLastMessage
											}
											glyphs={
												caseHandoverContentLocked
													? undefined
													: matrixPreviewLine?.glyphs
											}
											lastMessageType={
												caseHandoverContentLocked
													? null
													: getPreviewLastMessageType(
															isMatrixBackedSession,
															activeSession.item
																.lastMessageType
														)
											}
											language={language}
											showLanguage={
												language &&
												activeSession.isEnquiry &&
												!activeSession.isEmptyEnquiry
											}
											showSpan={
												activeSession.isEmptyEnquiry
											}
										/>
									)}
								{!caseHandoverContentLocked &&
									activeSession.item.attachment && (
										<SessionListItemAttachment
											attachment={
												activeSession.item.attachment
											}
										/>
									)}
								{!caseHandoverContentLocked &&
									activeSession.item.videoCallMessageDTO && (
										<SessionListItemVideoCall
											videoCallMessage={
												activeSession.item
													.videoCallMessageDTO
											}
											listItemUsername={
												activeSession.user?.username ||
												activeSession.consultant
													?.username
											}
											listItemAskerRcId={
												activeSession.item
													.askerMatrixUserId
											}
										/>
									)}
							</>
						) : undefined
					}
					action={
						canShowCaseHandoverAction && !caseHandoverBatchMode ? (
							caseHandoverAction()
						) : appointmentInMailRow ? (
							<CardOwnControls
								className="sessionsListItem__previewAppointment"
								dataCy="session-card-preview-appointment"
							>
								{appointmentAction({
									openRoom: handleOnClick,
									active: false,
									quiet: true
								})}
							</CardOwnControls>
						) : undefined
					}
					trailing={
						<>
							{/* ADR-008: the owning consultant sees who supervises the
						    session (supervisor sits read-only in the room). */}
							{showSupervisionIcon && (
								<SupervisionIconButton
									supervisorNames={supervisorNames}
									label={
										supervisorNames.length === 0
											? translate(
													'sessionList.supervision.badge'
												)
											: undefined
									}
									onOpen={() =>
										navigate(
											withSupervisionChannelParam(
												getSessionPath()
											)
										)
									}
								/>
							)}
							{/* Frank (1 Dec 2026): nothing sits right of the kind
							    (Mail / Interna); the channel of a Direkteinladung
							    is a round icon before it, its hover says since when. */}
							{directLinkMedium && (
								<InfoMark
									label={directInvitationTooltip(
										directLinkMedium,
										activeSession.item.createDate,
										translate
									)}
									testId="direct-link-channel"
									data-medium={directLinkMedium}
								>
									<DirectLinkGlyph
										medium={directLinkMedium}
									/>
								</InfoMark>
							)}
							{agencyLinkLabel && (
								<span
									className="sessionsListItem__agencyLinkLabel"
									data-testid="agency-link-label"
								>
									{translate(AGENCY_LINK_LABEL_KEY)}
								</span>
							)}
							{/* Consulting-type modality icon (Mail / Live Chat / Interna
						    / Gesprächskreis) — always shown, including alongside the
						    case-handover action button (Figma node 115). */}
							{/* Frank, 7 Dec 2026: a supervised row keeps its kind
							    (Mail …); the supervision icon above says the rest. */}
							<>
								{activeSession.isEnquiry && (
									<LiveChatQueueSleepBadge
										presence={activeSession.queuePresence}
									/>
								)}
								{pendingDeletion && (
									<PendingDeletionListNote
										pending={pendingDeletion}
										viewer={
											isAsker ? 'seeker' : 'counsellor'
										}
									/>
								)}
								{!pendingDeletion &&
									sessionListTab ===
										SESSION_LIST_TAB_ARCHIVE && (
										<LiveChatDeletionNote
											deletionDate={
												activeSession.item
													?.liveChatDeletionDate
											}
											endedAtSeconds={
												isFinishedLiveChat(
													activeSession
												)
													? activeSession.item
															?.messageDate
													: undefined
											}
										/>
									)}
								{modality === Modality.LIVE_CHAT && (
									<div
										className={clsx(
											'sessionsListItem__consultingTypeIcon',
											'sessionsListItem__consultingTypeIcon--liveChat'
										)}
									>
										<svg
											width="22"
											height="19"
											viewBox="0 0 22 19"
											fill="none"
											xmlns="http://www.w3.org/2000/svg"
											aria-hidden="true"
										>
											<path
												d="M0 18V6L8 0L14.95 5.19175C14.55 5.20842 14.1639 5.25008 13.7917 5.31675C13.4194 5.38342 13.0527 5.47783 12.6917 5.6L8 2.08325L1.66675 6.83325V16.3333H8.11675C8.25558 16.6444 8.41525 16.9361 8.59575 17.2083C8.77642 17.4806 8.97225 17.7445 9.18325 18H0ZM10.8333 17.5833C10.2056 16.9832 9.71533 16.2847 9.3625 15.4875C9.00967 14.6903 8.83325 13.8612 8.83325 13C8.83325 11.2278 9.44992 9.72925 10.6832 8.50425C11.9166 7.27925 13.4111 6.66675 15.1667 6.66675C16.9389 6.66675 18.4375 7.27925 19.6625 8.50425C20.8875 9.72925 21.5 11.2278 21.5 13C21.5 13.8612 21.3306 14.6876 20.9918 15.4792C20.6528 16.2709 20.1638 16.9639 19.525 17.5583L18.7 16.7332C19.2388 16.2499 19.6458 15.6861 19.9207 15.0418C20.1957 14.3973 20.3333 13.7167 20.3333 13C20.3333 11.5555 19.8333 10.3332 18.8333 9.33325C17.8333 8.33325 16.6111 7.83325 15.1667 7.83325C13.7389 7.83325 12.5208 8.33325 11.5125 9.33325C10.5042 10.3332 10 11.5555 10 13C10 13.7167 10.1431 14.3986 10.4292 15.0457C10.7153 15.6931 11.1249 16.2584 11.6582 16.7417L10.8333 17.5833ZM12.6083 15.7917C12.2083 15.4306 11.8958 15.0083 11.6708 14.525C11.4458 14.0417 11.3333 13.5333 11.3333 13C11.3333 11.9278 11.7083 11.0209 12.4583 10.2793C13.2083 9.53758 14.1111 9.16675 15.1667 9.16675C16.2389 9.16675 17.1458 9.53758 17.8875 10.2793C18.6292 11.0209 19 11.9278 19 13C19 13.5278 18.8958 14.0362 18.6875 14.525C18.4792 15.0138 18.1722 15.4388 17.7667 15.8L16.925 14.9832C17.2138 14.7277 17.4374 14.4277 17.5958 14.0832C17.7541 13.7389 17.8333 13.3778 17.8333 13C17.8333 12.2555 17.5749 11.6249 17.0583 11.1082C16.5416 10.5916 15.9111 10.3333 15.1667 10.3333C14.4334 10.3333 13.8056 10.5916 13.2833 11.1082C12.7611 11.6249 12.5 12.2555 12.5 13C12.5 13.3778 12.5833 13.7362 12.75 14.075C12.9167 14.4138 13.1389 14.7111 13.4167 14.9668L12.6083 15.7917ZM14.5833 19V13.9168C14.4332 13.8056 14.3124 13.6708 14.2208 13.5125C14.1291 13.3542 14.0833 13.1833 14.0833 13C14.0833 12.6945 14.1888 12.4376 14.4 12.2292C14.6112 12.0209 14.8667 11.9167 15.1667 11.9167C15.4722 11.9167 15.7292 12.0209 15.9375 12.2292C16.1458 12.4376 16.25 12.6945 16.25 13C16.25 13.1833 16.2097 13.3556 16.1292 13.5168C16.0486 13.6778 15.9222 13.8111 15.75 13.9168V19H14.5833Z"
												fill="#4B515A"
											/>
										</svg>
										<span className="sessionsListItem__consultingTypeIcon--liveChatLabel">
											{translate(
												'sessionList.item.sessionType.liveChat'
											)}
										</span>
									</div>
								)}
								{modality === Modality.AGENCY_COUNSELLING && (
									<div
										className={clsx(
											'sessionsListItem__consultingTypeIcon',
											'sessionsListItem__consultingTypeIcon--nearby'
										)}
									>
										<ConsultingKindIcon
											src={mailConversationIcon}
											hoverSrc={mailConversationHoverIcon}
										/>
										<span className="sessionsListItem__consultingTypeIcon--nearbyLabel">
											{translate(
												'sessionList.toolbar.chips.nearby'
											)}
										</span>
									</div>
								)}
								{modality === Modality.INTERNAL_GROUP && (
									<div
										className={clsx(
											'sessionsListItem__consultingTypeIcon',
											'sessionsListItem__consultingTypeIcon--internal'
										)}
									>
										<ConsultingKindIcon
											src={internalConversationIcon}
											hoverSrc={
												internalConversationHoverIcon
											}
										/>
										<span className="sessionsListItem__consultingTypeIcon--internalLabel">
											{translate(
												'sessionList.item.sessionType.internal'
											)}
										</span>
									</div>
								)}
								{modality === Modality.SELF_HELP && (
									<div
										className={clsx(
											'sessionsListItem__consultingTypeIcon',
											'sessionsListItem__consultingTypeIcon--selfHelp'
										)}
									>
										<ConsultingKindIcon
											src={selfHelpIcon}
											hoverSrc={selfHelpHoverIcon}
										/>
										<span className="sessionsListItem__consultingTypeIcon--selfHelpLabel">
											{translate(
												'sessionList.item.sessionType.selfHelp'
											)}
										</span>
									</div>
								)}
							</>
							{/* FE#514: team-only discussion exists on this
								    enquiry (consultants only, ADR-016). */}
							{!isAsker &&
								featureTeamDiscussionEnabled &&
								activeSession.isEnquiry &&
								modality === Modality.AGENCY_COUNSELLING &&
								activeSession.item?.id && (
									<TeamDiscussionBadge
										sessionId={activeSession.item.id}
										onOpen={
											!isSupervisedByMe &&
											chatroomSettingsMenu.showRequestHelp
												? handleRequestHelp
												: undefined
										}
									/>
								)}
						</>
					}
				/>
				{caseHandoverRow}
				{!caseHandoverInRow && appointmentRowWith()}
			</div>
			{overlayActive && overlayItem && (
				<Overlay
					item={overlayItem}
					handleOverlay={handleOverlayAction}
				/>
			)}
			{/* React passes a dialog's events to the card although it is drawn
			    outside of it; closing it must not open the chat. */}
			{restoreRefusal && (
				<CardOwnControls>
					<RestoreRefusedDialog
						reason={restoreRefusal}
						onClose={() => setRestoreRefusal(null)}
					/>
				</CardOwnControls>
			)}
			{legalModal && (
				<LegalLinkModal
					title={legalModal.title}
					url={legalModal.url}
					onClose={() => setLegalModal(null)}
					{...(legalDepartment
						? { scope: 'agency' as const, ...legalDepartment }
						: {})}
				/>
			)}
		</div>
	);
};
