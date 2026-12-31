import { useGuestResumeWindow } from '../sessionCookie/guestResumeWindow';
import {
	useQueueInactivityWarning,
	queueIdleSeconds,
	useQueueReadyAnnouncement
} from '../anonymousChat/queuePresence/useQueueInactivityWarning';
import { QueueIdleNotice } from '../anonymousChat/queuePresence/QueueIdleNotice';
import {
	acceptedWhileAway,
	startQueueGuestPoll
} from '../anonymousChat/queuePresence/queueGuestPoll';
import {
	isQueueGone,
	leaveExpiredQueue
} from '../anonymousChat/queuePresence/queueExpiry';
import { useGuestLiveChatEnd } from './guestLiveChatEnd';
import { LiveChatEndedDialog } from './LiveChatEndedDialog';
import { isAskerDisplayNameTypingAllowed } from '../../utils/askerAccountPolicy';
import { acceptSupervisionHistory } from '../supervisionPanel/supervisionHistoryKeys';
import { useFrozenPhoneLayout } from '../../utils/embeddedComposerFullscreen';
import { useConversationFeatureSettings } from '../../hooks/useConversationFeatureSettings';
import { isSupervisionEnabledForChat } from '../../utils/conversationFeatureSettings';
import { useDelayedSessionRefresh } from './useDelayedSessionRefresh';
import { useChatHistoryPagination } from './useChatHistoryPagination';
import { forwardComposerWheel } from './composerWheel';
import { useThreadRouteHistory } from './useThreadRouteHistory';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	Suspense
} from 'react';
import { ResizeObserverImpl as ResizeObserver } from '../../utils/resizeObserver';
import { lazyWithReload } from '../../utils/chunkLoadRecovery';
import {
	requiresAnonymousInquiryConsent as requiresAnonymousInquiryConsentFor,
	shouldBlockAnonymousInquiryChat as shouldBlockAnonymousInquiryChatFor
} from './anonymousConsentInvariant';
import clsx from 'clsx';
import {
	appendTeamArchivedNotice,
	buildSupervisionTimeline,
	scrollToEnd,
	isMyMessage,
	SESSION_LIST_TYPES
} from './sessionHelpers';
import { getModality, getModalityIfKnown, Modality } from './getModality';
import { canForwardFromConversation } from '../messageForward/forwardRules';
import { mayHoldPicture } from '../messageForward/forwardableMessage';
import { useForwardSelection } from '../messageForward/useForwardSelection';
import { MessageForwarding } from '../messageForward/MessageForwarding';
import { composerPlaceholderKey } from './composerPlaceholder';
import {
	isComposerBusy,
	isTimelineAtBottom,
	shouldClearAtBottomAfterSuppressedFollow,
	shouldFollowNewMessage,
	shouldFollowUnlockedRows,
	unreadCountAfterArrival
} from '../messageSubmitInterface/timelineFollow';
import { hasMediaUploadFeature } from '../../utils/mediaUploadHelpers';
import {
	isMatrixRoom,
	isMatrixRoomIdHeuristic
} from '../../utils/matrixRoomUtils';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import { MessageItem } from '../message/MessageItemComponent';
import { MessageTimeline } from './MessageTimeline';
import { newMessageAnnouncement } from './newMessageAnnouncement';
import { newMessageSenderName } from './newMessageSenderName';
import { viewerRecipientIds } from '../message/messageRecipients';
import { useThreadFocusReturn } from './useThreadFocusReturn';
import { useMatrixDecryptionFailures } from '../../hooks/useMatrixDecryptionFailures';
import { useMatrixRoomUsers } from '../../hooks/useMatrixRoomUsers';
import {
	FailedSend,
	FailedSendTimelineEntry
} from '../message/FailedSendTimelineEntry';
import { failedSendBelongsTo } from '../message/failedSendTarget';
import {
	type ChatStageOpenPanel,
	useReportChatStagePanel
} from '../chatStage/ChatStagePanelContext';
import {
	ReactionEvent,
	AggregatedReaction,
	aggregateReactions
} from '../../utils/messageRelations';
import { chatTransportService } from '../../services/chatTransportService';
import {
	SupervisionPanelContext,
	SupervisionPanelContextValue
} from '../supervisionPanel/SupervisionPanelContext';
import {
	countUnreadSideRoomMessages,
	excludeSideRoomMessages,
	findUnseenMessages
} from '../supervisionPanel/supervisionPanelState';
// B2: the stage composition (chatStage/) wired 1:1 — same DOM, same classes.
import { SidePanel, InfoBanner } from '../chatStage/SidePanel';
import {
	formatSupervisionReason,
	supervisionPanelChrome
} from '../supervisionPanel/supervisionReason';
import { teamCopy } from '../chatStage/teamChannelCopy';
import { TeamPanelBanner } from '../chatStage/TeamPanelBanner';
import {
	isTeamRoomListed,
	resolveTeamPanelNotice
} from '../chatStage/teamPanelState';
import { PanelHeader } from '../chatStage/PanelHeader';
import { useSideChatIntroDismissed } from '../chatStage/sideChatIntroPreference';
import { resolveEnquiryTeamChatState } from '../teamDiscussion/enquiryTeamChatState';
import { Button, BUTTON_TYPES } from '../button/Button';
import { ChannelSwitcherFab } from '../chatStage/ChannelSwitcherFab';
import {
	resolveChannelLabel,
	type SecondaryChannel
} from '../chatStage/channelSwitcherState';
import {
	clampPanelWidth,
	readPanelWidth,
	STAGE_LAYOUT,
	writePanelWidth
} from '../chatStage/stageLayout';
import { useDockedComposerOffset } from '../chatStage/useDockedComposerOffset';
import { useComposerFocus } from '../chatStage/useComposerFocus';
import { ResizableHandle } from '../sessionsList/ResizableHandle';
import { useResponsive } from '../../hooks/useResponsive';
import { KeyBackupRecoveryNoticeSlot } from '../E2EEncryptionSupportBanner/KeyBackupRecoveryPrompt';
import { usePersonalDisplay } from '../../features/personal-display/PersonalDisplayProvider';
import {
	buildSessionChannelPath,
	channelFromId,
	channelId,
	normalizeLegacyChannelSearch,
	parseChannel,
	decideAutoOpen,
	readLastChannel,
	stripAtParam,
	safeChannelStorage,
	stripChannelParams,
	withChannel,
	writeLastChannel,
	type SessionChannel
} from '../../utils/channelRoute';
import {
	seedLastActivity,
	toStackParticipants
} from '../sessionHeader/headerParticipants';
import type { StackParticipant } from '../message/participantStack';
import {
	buildVisibleParticipantRules,
	filterVisibleParticipants
} from '../message/visibleParticipants';
import { isTechnicalMatrixUser } from '../../utils/systemMatrixUsers';
import '../chatStage/chatStage.styles.scss';
import {
	getSupervisorDisplayNames,
	isActiveSupervisorOf
} from '../sessionsListItem/supervisionListState';
import {
	pickDisplayOrUsername,
	pickAppointmentSupervisor,
	pickSupervisionCounterpartName,
	CounterpartNameSource
} from '../supervisionPanel/supervisionCounterpart';
import { enrichSupervisionParticipants } from '../supervisionPanel/supervisionPeople';
import { SupervisionPeopleContext } from '../supervisionPanel/SupervisionPeopleContext';
import { useSupervisionPeople } from '../supervisionPanel/useSupervisionPeople';
import { SupervisionHistoryPanel } from '../supervisionPanel/SupervisionHistoryPanel';
import { useSupervisionHistory } from '../supervisionPanel/useSupervisionHistory';
import { apiGetConsultant } from '../../api/apiGetConsultant';
import {
	computeThreadSummaries,
	formatThreadEntryPreview
} from '../../utils/threadSummaries';
import { toMessagePreviewText } from '../../utils/messagePreviewText';
import {
	getThreadLastReadTs,
	markThreadRead,
	isThreadUnread
} from '../../utils/threadUnread';
import type { ThreadPennantItem } from '../threadPennants/ThreadPennants';
import { numberThreads } from '../chatStage/channelMenuModel';
import { SessionHeaderComponent } from '../sessionHeader/SessionHeaderComponent';
import {
	PanelCallActions,
	type PanelMenuItem
} from '../chatStage/PanelCallActions';
import {
	type CallFeatureGates,
	resolveSupervisionCallFeatureGates
} from '../call/callFeatureGates';
import { startRoomCall } from '../call/startRoomCall';
import {
	AUTHORITIES,
	getContact,
	hasUserAuthority,
	NotificationsContext,
	NOTIFICATION_TYPE_INFO,
	UserDataContext,
	SessionTypeContext,
	useTenant,
	ActiveSessionContext,
	LocaleContext
} from '../../globalState';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import {
	STATUS_EMPTY,
	STATUS_ENQUIRY,
	STATUS_FINISHED,
	STATUS_REJECTED
} from '../../globalState/interfaces/SessionsDataInterface';
import { useNavigate, useLocation } from 'react-router-dom';
import './session.styles';
import { focusSessionChromeOnPointerDown } from './focusSessionChrome';
import { useDebouncedCallback } from 'use-debounce';
import {
	CarimatMessageFrame,
	CarimatMessageBubble
} from '../carimat/CarimatMessageFrame';
import smoothScroll from './smoothScrollHelper';
import { DragAndDropArea } from '../dragAndDropArea/DragAndDropArea';
import useMeasure from 'react-use-measure';
import { AcceptAssign } from './AcceptAssign';
import { EnquiryTakenNotice } from './EnquiryTakenNotice';
import { isEnquiryTakenByColleague } from './enquiryTakenByColleague';
import { useTranslation } from 'react-i18next';
import useDebounceCallback from '../../hooks/useDebounceCallback';
import { apiPostError, TError } from '../../api/apiPostError';
import { useE2EE } from '../../hooks/useE2EE';
import { MessageSubmitInterfaceSkeleton } from '../messageSubmitInterface/messageSubmitInterfaceSkeleton';
import { MessageSubmitErrorBoundary } from '../messageSubmitInterface/MessageSubmitErrorBoundary';
import { buildReplyQuotePreview } from './replyQuote';
import { clientRoomActionsFor } from './clientRoomActions';
import { isReadOnlyLiveChat } from '../sessionsList/finishedLiveChat';
import { EncryptionBanner } from './EncryptionBanner';
import {
	apiGetSessionSupervisors,
	type SessionSupervisor
} from '../../api/apiGetSessionSupervisors';
import {
	roomIdForActiveSession,
	type SupervisionRoomLookup
} from './supervisionRoomLookup';
import { supervisionSessionIdOf } from './supervisionSessionId';
import { apiPatchNotificationActiveView } from '../../api/apiPatchNotificationActiveView';
import {
	isNotificationActiveViewRoute,
	reportShownChannel
} from './notificationActiveView';
import { apiRegisterMatrixRoomForSync } from '../../api/apiMatrixSyncRegister';
import { apiPatchUserData } from '../../api/apiPatchUserData';
import { apiPutSessionData } from '../../api/apiPutSessionData';
import { apiGetUserData } from '../../api/apiGetUserData';
import { apiGetAnonymousEnquiryDetails } from '../../api/apiGetAnonymousEnquiryDetails';
import {
	ensureAnonymousChatPreLogoutCleanup,
	registerAnonymousChatSessionForCleanup
} from '../../utils/anonymousChatSessionCleanup';
import { useLastingLiveChatAccount } from '../liveChatConversion/lastingLiveChatAccount';
import { liveChatGuestGates } from './liveChatGuestGates';
import { parseMessagePrefixes } from '../message/messageConstants';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { PseudonymCard } from '../pseudonym/PseudonymCard';
import { readConfirmedEntryName } from '../anonymousChat/entryRoom/entryRoomIdentity';
import { PseudonymActionBar } from '../pseudonym/PseudonymActionBar';
import { PrivacyMessageCard } from '../pseudonym/PrivacyMessageCard';
import { WaitingQueueActionBar } from '../pseudonym/WaitingQueueActionBar';
import { LeaveQueueDialog } from '../pseudonym/LeaveQueueDialog';
import {
	createSingleFlightPoll,
	isNobodyLiveConfirmed,
	nextUnavailablePollCount
} from '../anonymousChat/entryRoom/liveChatAvailability';
import { performLeaveQueueDelete } from '../pseudonym/leaveQueueDelete';
import { ConsultantAcceptedActionBar } from '../pseudonym/ConsultantAcceptedActionBar';
import { BreathingCompanionHost } from '../pseudonym/breathingCompanion/BreathingCompanionHost';
import { AnonymousConsentGate } from '../pseudonym/AnonymousConsentGate';
import { GroupConsentGate } from '../groupChat/consent/GroupConsentGate';
import {
	generatePseudonym,
	regeneratePseudonym,
	type Pseudonym
} from '../../utils/pseudonymGenerator';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import LegalLinks from '../legalLinks/LegalLinks';
import { renderToString } from 'react-dom/server';
import { mobileListView } from '../app/navigationHandler';
import { InlineTypingIndicator } from './InlineTypingIndicator';
import {
	pickPersonName,
	resolvePersonName,
	resolveAssignedAskerDisplayName
} from '../../utils/anonymousChatDisplayName';
import { resolveIncomingConsultantNameForAsker } from '../message/messageNameUtils';
import {
	isPublishableCounsellorName,
	publishableCounsellorTitle
} from './assignedConsultantLabel';
import { directAvatarChoice } from '../../utils/sessionAvatarChoice';
import { counsellorChoiceOf } from '../../utils/avatarChoice';
import {
	Dialog,
	Box as MuiBox,
	Typography as MuiTypography,
	Button as MuiButton
} from '@mui/material';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { LIVE_CHAT_OPENING_HOURS } from '../anonymousChat/liveChatOpeningHours';
import liveChatClosedIllustration from '../../resources/img/illustrations/live-chat-closed.svg';
import NorthEastIcon from '@mui/icons-material/NorthEast';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { ReactComponent as CloseIcon } from '../../resources/img/icons/close.svg';
import { ReactComponent as CalendarPlusIcon } from '../../resources/img/icons/calendar-plus.svg';
import { AppointmentPennant } from '../sessionsList/timeline/AppointmentPennant';
import { useSupervisorPennant } from '../sessionsList/timeline/useSupervisorPennant';
import { SupervisorAppointmentDialogWired } from '../supervisionPanel/SupervisorAppointmentDialog';
import {
	parseAddonPanel,
	useOpenAddonPanel,
	withAddonPanel
} from '../../addons/addonPanel';
import { AddonSessionPanel } from '../../addons/AddonSessionPanel';
import {
	canRenderClientComposer,
	canWriteInThread,
	shouldHideHeaderBackOnPhone
} from './clientComposerPolicy';
import {
	SelectionReplyLayer,
	type SideRoomReply,
	type SideRoomTarget
} from '../selectionReply/SelectionReplyLayer';
import { useSessionPassageReplies } from '../selectionReply/useSessionPassageReplies';
import { useReopenArchivedAfterSend } from '../messageSubmitInterface/useReopenArchivedAfterSend';
import {
	findMessageBubble,
	jumpToPassage
} from '../selectionReply/passageRange';
import { PanelSelectionReply } from '../selectionReply/PanelSelectionReply';
import { shareRecorder } from '../selectionReply/sharedRecorder';
import { useThreadPassageReplies } from '../selectionReply/useThreadPassageReplies';
import { passageAuthorLookup } from '../selectionReply/passageAuthorLookup';
import type { PassageReply } from '../selectionReply/PassageReplyBlocks';
import { useSessionPassageBlur } from '../selectionReply/useSessionPassageBlur';
import {
	isCaseHandoverCoAccess,
	isTeamCounsellingReader
} from './caseHandoverHelpers';
import { CaseHandoverReadOnlyNotice } from './CaseHandoverReadOnlyNotice';
import {
	isGuestAccessExpired,
	pendingDeletionOf
} from '../sessionDeletion/pendingDeletion';
import { PendingDeletionNotice } from '../sessionDeletion/PendingDeletionNotice';
import { DeletionLockedComposerNotice } from '../sessionDeletion/DeletionLockedComposerNotice';
import { GuestAccessExpiredNotice } from './GuestAccessExpiredNotice';
import {
	conversationActionsResetKey,
	useConversationActions
} from './useConversationActions';
import { anonymousGateKeys } from './anonymousGateStorage';
import { useMatrixTyping } from './useMatrixTyping';
import type { CaseHandoverStatus } from '../../api/apiCaseHandover';
import { useTeamTakeover } from '../caseHandover/useTeamTakeover';
import type { TeamDiscussionStatus } from '../../api/apiTeamDiscussion';
import {
	getPracticeSnapshot,
	PRACTICE_SUPERVISION_TOUR_ID,
	simulatePracticeCallStart,
	usePracticeActive,
	usePracticeSupervisorsRevision
} from '../../practice';
import { useSessionSupervisorsRevision } from './sessionSupervisorsRefresh';
import { loadMessageComposer } from '../app/appChunks';
const MessageSubmitInterfaceComponent = lazyWithReload(loadMessageComposer);

/** Someone typing in the room right now (#2387). */
export interface TypingUser {
	/** Matrix user id: picks the same name and avatar as their messages. */
	userId: string;
	/** Matrix member name, for when the session knows no better one. */
	name: string;
}

interface SessionItemProps {
	/**
	 * Phone: a side panel (thread, supervision, team) fills the screen instead
	 * of the main chat. Read receipts wait while it is hidden (FE#1802).
	 */
	onMainChatHiddenChange?: (hidden: boolean) => void;
	/** Current-session Carimat continuation inside the main scrolling timeline. */
	mainTimelineSupplement?: React.ReactNode;
	mainTimelineSupplementTime?: number;
	isTyping?: Function;
	messages?: MessageItem[];
	/** Reactions (m.annotation, #435): raw reaction events for the loaded window. */
	reactionEvents?: ReactionEvent[];
	/** Moderator blurs (#2229): blur event id → Matrix id of who blurred. */
	passageBlurSenders?: Map<string, string>;
	/**
	 * WP-B2 (ADR-008): the supervision side room's own timeline. Never part
	 * of `messages`; rendered in the SupervisionPanel next to the chat.
	 */
	supervisionMessages?: MessageItem[];
	/**
	 * Teamberatung (Frank, 09.09.; FE#514 / ADR-016): the team side room's
	 * own timeline — the third channel, built one-to-one like supervision.
	 * Never part of `messages`; the advice seeker is never a member.
	 */
	teamMessages?: MessageItem[];
	/** Matrix room id of that team room (`apiGetTeamDiscussion`). */
	teamRoomId?: string;
	/** Existing room or an eligible enquiry where opening may create it. */
	teamDiscussionAvailable?: boolean;
	teamDiscussionStatus?: TeamDiscussionStatus;
	/** When the team room was archived (ADR-016) — shown in its notice. */
	teamDiscussionArchiveDate?: string | null;
	/**
	 * The viewer is a joined member and the team room holds no message
	 * (`isTeamRoomKnownEmpty`). An ARCHIVED room like that is not listed.
	 */
	teamDiscussionKnownEmpty?: boolean;
	teamDiscussionResolved?: boolean;
	teamDiscussionError?: boolean;
	/**
	 * FE#2491: switch the team chat of an OPEN enquiry on (POST — creates or
	 * reopens a CLOSED one) or off (DELETE — CLOSED, read-only for all).
	 * Absent for accepted cases: after accept it is archived (ADR-016).
	 */
	onSwitchTeamDiscussionOn?: () => Promise<void>;
	onSwitchTeamDiscussionOff?: () => Promise<void>;
	teamDiscussionToggling?: 'on' | 'off' | null;
	typingUsers: TypingUser[];
	hasUserInitiatedStopOrLeaveRequest: React.MutableRefObject<boolean>;
	bannedUsers: string[];
	refreshMessages?: () => void;
	onLoadEarlierMessages?: () => Promise<boolean>;
	/** The viewer's case-handover grant; a CO_ACCESS grant is read-only (#200). */
	caseHandoverStatus?: CaseHandoverStatus | null;
	onCaseHandoverStatusChange?: (status: CaseHandoverStatus) => void;
}

let initMessageCount: number;

const ROBOT_MESSAGE_REVEAL_GAP_MS = 3500;

/** The Teamberatung exercise can showcase both simulated call controls. */
const TEAM_PRACTICE_CALL_GATES: CallFeatureGates = {
	audio: true,
	video: true
};

export const SessionItemComponent = (props: SessionItemProps) => {
	const { t: translate } = useTranslation();
	const tenantData = useTenant();
	const effectiveFeatures = useConversationFeatureSettings(
		tenantData?.settings
	);

	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext);
	const nameEditable = isAskerDisplayNameTypingAllowed(
		tenantData?.settings,
		getModalityIfKnown(activeSession)
	);
	const { userData, setUserData } = useContext(UserDataContext);
	const { addEventNotification } = useContext(NotificationsContext);
	const { type, path: listPath } = useContext(SessionTypeContext);
	const { locale } = useContext(LocaleContext);
	const legalLinks = useContext(LegalLinksContext);
	const { matrixClientService } = useMatrixClient();
	const location = useLocation();
	const navigate = useNavigate();
	const isEmbeddedNotificationsView =
		new URLSearchParams(location.search).get('embeddedNotifications') ===
		'1';
	const [isSupervisor, setIsSupervisor] = useState(false);
	const isSupervisorView =
		isSupervisor || isActiveSupervisorOf(activeSession, userData?.userId);
	const isCoAccessViewer = isCaseHandoverCoAccess(props.caseHandoverStatus);
	// FE#2494 *4: a Teamberatung colleague reads the case like a co-access
	// viewer, without expiry; only the assigned counsellor writes.
	const isTeamReader =
		!isCoAccessViewer &&
		isTeamCounsellingReader({ activeSession, userData, type });
	// FE#2974, ADR-049 D1: a chat the advice seeker deleted (or whose account
	// they deleted) waits read-only in the archive until it is purged.
	const pendingDeletion = useMemo(
		() => pendingDeletionOf(activeSession),
		[activeSession]
	);
	const isDeletionLocked = pendingDeletion !== null;
	// Frank, 23 Dec 2026: the direct-link guest is gone and reads no answer.
	const isGuestExpired = isGuestAccessExpired(activeSession);
	const isReadOnlyViewer =
		isCoAccessViewer || isTeamReader || isDeletionLocked || isGuestExpired;
	// FE#2494 *4 (Frank, 30.11.2026): the reading colleague takes the case
	// over from the header "+"; the advice seeker has to agree first.
	const teamTakeover = useTeamTakeover({
		enabled: isTeamReader,
		sessionId: activeSession.item?.id,
		actorId: userData?.userId,
		status: props.caseHandoverStatus,
		onStatusChange: props.onCaseHandoverStatusChange
	});
	// ADR-008: per-session supervision side room id (shared by all supervisor
	// entries). Aside sends are routed here so the client never receives them.
	const [supervisionRoomLookup, setSupervisionRoomLookup] =
		useState<SupervisionRoomLookup | null>(null);
	// ADR-008: supervision is per 1:1 case. A group chat's id is a chat id
	// from another sequence and may name an unrelated case.
	const supervisionLookupSessionId = supervisionSessionIdOf(activeSession);
	const supervisionRoomId = roomIdForActiveSession(
		supervisionRoomLookup,
		supervisionLookupSessionId
	);
	// Hydrate and observe the side room independently of message arrivals.
	const { users: supervisionRoomUsers } = useMatrixRoomUsers(
		supervisionRoomId ?? null
	);
	// WP-B2: the supervisor rows from the same call — identities for the
	// participant stacks (`buildVisibleParticipantRules`) and, as usernames,
	// the counterpart name for the consultant when the list DTO has no
	// display names.
	const [sessionSupervisors, setSessionSupervisors] = useState<
		SessionSupervisor[]
	>([]);
	const supervisorUsernames = useMemo(
		() =>
			sessionSupervisors.map((s) => s.supervisorUsername).filter(Boolean),
		[sessionSupervisors]
	);
	// WP-B2 (#996): the supervisor's counterpart is the responsible
	// consultant, but the consultant session-list DTO carries only
	// `{ id, firstName, lastName }` — no display name, no username. Resolved
	// by id via the public consultant endpoint; keyed so a stale response
	// for a previous session can never name the current one.
	const [resolvedCounterpartConsultant, setResolvedCounterpartConsultant] =
		useState<{ id: string; name: CounterpartNameSource } | null>(null);
	const [showWaitingMiniGame, setShowWaitingMiniGame] = useState(false);
	/**
	 * Initial values for the consent/pseudonym gates are read synchronously
	 * from sessionStorage on mount. Without this, the first render always
	 * starts at `false` and the typing animation replays on every reload even
	 * when the user already confirmed earlier in the session.
	 */
	const [
		anonymousInquiryConsentAccepted,
		setAnonymousInquiryConsentAccepted
	] = useState(() => {
		try {
			return (
				sessionStorage.getItem(
					anonymousGateKeys(activeSession.item.id).consent
				) === '1'
			);
		} catch {
			return false;
		}
	});
	const [pseudonymConfirmed, setPseudonymConfirmed] = useState(() => {
		try {
			return (
				sessionStorage.getItem(
					anonymousGateKeys(activeSession.item.id).pseudonym
				) === '1'
			);
		} catch {
			return false;
		}
	});
	const aliasView = useRef({
		active: true,
		sessionId: activeSession.item.id,
		generation: 0
	});
	// Returning to the same session starts a new view lifetime (A → B → A).
	if (aliasView.current.sessionId !== activeSession.item.id) {
		aliasView.current.sessionId = activeSession.item.id;
		aliasView.current.generation += 1;
	}
	useEffect(() => {
		const view = aliasView.current;
		view.active = true;
		return () => {
			view.active = false;
		};
	}, []);
	const savingAliasRequest = useRef<{
		sessionId: number;
		generation: number;
	} | null>(null);
	const [pendingAliasRequest, setPendingAliasRequest] =
		useState<typeof savingAliasRequest.current>(null);
	const pseudonymSaving =
		pendingAliasRequest?.sessionId === activeSession.item.id &&
		pendingAliasRequest?.generation === aliasView.current.generation;
	const [queuePeopleAhead, setQueuePeopleAhead] = useState<number | null>(
		null
	);
	const [consultantAccepted, setConsultantAccepted] = useState(false);
	const [isLeaveQueueDialogOpen, setIsLeaveQueueDialogOpen] = useState(false);
	const [isLeavingQueue, setIsLeavingQueue] = useState(false);
	const [leaveQueueFailed, setLeaveQueueFailed] = useState(false);
	/**
	 * The anonymous enquiry was finished server-side (asker logout, backend
	 * expiry workflow, admin cleanup) while this tab was still on the
	 * waiting screen. Waiting longer is pointless — no consultant can see
	 * a finished enquiry — so the queue UI switches to a closed notice.
	 */
	const [enquiryClosed, setEnquiryClosed] = useState(false);
	/**
	 * Live count of consultants currently available for this anonymous
	 * enquiry, fed by the `apiGetAnonymousEnquiryDetails` poll. `null` while
	 * unknown. When this drops to 0 the "Live-Chat ist zurzeit leider
	 * geschlossen" modal is shown; it auto-closes once a consultant becomes
	 * available again.
	 */
	const [numAvailableConsultants, setNumAvailableConsultants] = useState<
		number | null
	>(null);
	/**
	 * Consecutive answered zeros of that poll. The endpoint reports its own
	 * failed availability lookup as zero, so the dialog needs the same
	 * confirmation the entry room uses (`isNobodyLiveConfirmed`, #1270).
	 */
	const [consecutiveUnavailablePolls, setConsecutiveUnavailablePolls] =
		useState(0);
	/**
	 * Set when the asker manually dismisses the no-availability modal while
	 * the count is still 0, so the poll doesn't immediately reopen it. Reset
	 * automatically as soon as a consultant becomes available again.
	 */
	const [liveChatClosedDismissed, setLiveChatClosedDismissed] =
		useState(false);
	const [liveChatClosedHintOpen, setLiveChatClosedHintOpen] = useState(false);
	/**
	 * Persist the "Jetzt Chat starten" dismissal in sessionStorage so a
	 * reload after the asker has already unlocked the composer doesn't
	 * throw them back to the waiting-queue screen. Keyed per session so
	 * switching sessions keeps its own state.
	 */
	const [waitingGateDismissed, setWaitingGateDismissedState] = useState(
		() => {
			try {
				return (
					sessionStorage.getItem(
						anonymousGateKeys(activeSession.item.id)
							.waitingDismissed
					) === '1'
				);
			} catch {
				return false;
			}
		}
	);
	const setWaitingGateDismissed = useCallback(
		(value: boolean) => {
			setWaitingGateDismissedState(value);
			try {
				const key = anonymousGateKeys(
					activeSession.item.id
				).waitingDismissed;
				if (value) {
					sessionStorage.setItem(key, '1');
				} else {
					sessionStorage.removeItem(key);
				}
			} catch {
				/* storage errors are non-fatal — state still lives in memory */
			}
		},
		[activeSession.item.id]
	);
	const [currentPseudonym, setCurrentPseudonym] = useState<Pseudonym>(() =>
		generatePseudonym(locale)
	);
	const [customPseudonymName, setCustomPseudonymName] = useState<{
		sessionId: number;
		value: string;
	} | null>(null);
	const selectedPseudonym = useMemo(
		() =>
			nameEditable &&
			customPseudonymName?.sessionId === activeSession.item.id
				? {
						...currentPseudonym,
						displayName: customPseudonymName.value
					}
				: currentPseudonym,
		[
			nameEditable,
			customPseudonymName,
			activeSession.item.id,
			currentPseudonym
		]
	);
	const confirmedPseudonymName = pseudonymConfirmed
		? (activeSession.user?.displayName ??
			readConfirmedEntryName(activeSession.item.id))
		: null;
	const handleRegeneratePseudonym = useCallback(() => {
		setCustomPseudonymName(null);
		setCurrentPseudonym((prev) => ({
			...regeneratePseudonym(prev, locale),
			avatar: prev.avatar
		}));
	}, [locale]);
	const [robotSequenceVisibleCount, setRobotSequenceVisibleCount] =
		useState(0);

	// Threads/supervision toggles: effective platform -> Traeger -> agency result.
	// Master switch disables for all chat types; per-chat-type switches refine it.
	const conversationFeatures =
		useConversationFeatureSettings(getTenantSettings());
	const {
		featureThreadsEnabled = true,
		featureThreadsAnonymousChatsEnabled = true,
		featureThreadsGroupChatsEnabled = true,
		featureThreadsOneOnOneEnabled = true,
		featureThreadsSupervisionChatsEnabled = true
	} = conversationFeatures;
	const contact = getContact(activeSession);
	const isAnonymousChat = getModality(activeSession) === Modality.LIVE_CHAT;
	const chatType: 'anonymous' | 'oneOnOne' | 'group' | 'supervision' =
		isSupervisor
			? 'supervision'
			: activeSession.isGroup
				? 'group'
				: isAnonymousChat
					? 'anonymous'
					: 'oneOnOne';
	const isConsultantUser =
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('CONSULTANT');
	const isAskerUser =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('USER');
	const isAnonymousAskerExperience =
		isAnonymousChat && isAskerUser && !isConsultantUser;
	/* US#1601 (FE#2330): a guest who converted to a lasting account signs in
	   again with an empty sessionStorage. The guest gates below must not come
	   back for them: they hid the history (with no way out once the chat was
	   finished) and stored a new random display name. */
	const lastingLiveChatAnswer = useLastingLiveChatAccount(
		isAnonymousAskerExperience,
		userData?.userId
	);
	const isLastingLiveChatAccount = lastingLiveChatAnswer === true;
	const guestGates = liveChatGuestGates({
		inLiveChatAsAsker: isAnonymousAskerExperience,
		lasting: lastingLiveChatAnswer
	});
	const isAnonymousBreathingGameAvailable = isAnonymousAskerExperience;
	const sessionStatusNum = Number(activeSession.item?.status);
	const isRejectedSession = sessionStatusNum === STATUS_REJECTED;
	/* FE#2330: a converted account sees its finished Live Chat without the
	   guest gates, so the closed state has to be said here: no composer, the
	   closed notice and the way on to mail counselling. */
	const isFinishedLiveChatOfLastingAccount =
		isLastingLiveChatAccount && sessionStatusNum === STATUS_FINISHED;
	const privacyAcceptanceRecorded = Boolean(
		userData?.dataPrivacyConfirmation &&
			String(userData.dataPrivacyConfirmation).trim() !== ''
	);
	const isAnonymousEnquiryPhaseSession =
		sessionStatusNum === STATUS_EMPTY ||
		sessionStatusNum === STATUS_ENQUIRY;
	/* ORISO-UserService#927: the Eingabesperre lives in one pure predicate now,
	   pinned by `anonymousConsentInvariant.test.ts`. It used to be assembled
	   inline here, which meant the consent guarantee for §11 KDG special-category
	   data was emergent from three booleans and asserted nowhere. */
	const requiresAnonymousInquiryConsent = requiresAnonymousInquiryConsentFor({
		isAnonymousAskerExperience,
		sessionStatus: activeSession.item?.status,
		dataPrivacyConfirmation: userData?.dataPrivacyConfirmation
	});
	const anonymousInquiryConsentStorageKey = useMemo(
		() => anonymousGateKeys(activeSession.item.id).consent,
		[activeSession.item.id]
	);
	const robotSequenceStorageKey = useMemo(
		() => `anonymous-robot-sequence-${activeSession.item.id}`,
		[activeSession.item.id]
	);
	const pseudonymStorageKey = useMemo(
		() => anonymousGateKeys(activeSession.item.id).pseudonym,
		[activeSession.item.id]
	);
	const requiresPseudonymConfirmation =
		isAnonymousAskerExperience && !pseudonymConfirmed;
	/**
	 * Once the user picks a pseudonym we stay in the "waiting queue" phase
	 * for the rest of this session — the pseudonym card stays visible, the
	 * privacy/encryption message joins it, and the composer is replaced by
	 * the WaitingQueueActionBar. The phase naturally ends when the session
	 * is no longer an anonymous-asker experience (component remounts for a
	 * different session), so it shows for the entire anonymous enquiry no
	 * matter what session status the backend reports.
	 */
	const isInAnonymousWaitingQueuePhase =
		isAnonymousAskerExperience &&
		pseudonymConfirmed &&
		!waitingGateDismissed;
	/**
	 * Show the "Live-Chat ist zurzeit leider geschlossen" modal while the
	 * anonymous asker is waiting and no consultant is currently available.
	 * Auto-opens when the live count is 0, auto-closes when it rises above 0,
	 * and stays closed if the asker dismissed it manually (until availability
	 * recovers, which resets the dismissal above).
	 */
	const liveChatClosedModalOpen =
		isInAnonymousWaitingQueuePhase &&
		!consultantAccepted &&
		!enquiryClosed &&
		isNobodyLiveConfirmed(
			numAvailableConsultants,
			consecutiveUnavailablePolls
		) &&
		!liveChatClosedDismissed;
	/**
	 * "Come back later" only dismisses the dialog; the asker stays in the
	 * queue, so say — without blocking anything — that nobody is live right
	 * now. Gone as soon as somebody is (the dismissal resets then).
	 */
	const showNobodyLiveNote =
		isInAnonymousWaitingQueuePhase &&
		!consultantAccepted &&
		!enquiryClosed &&
		isNobodyLiveConfirmed(
			numAvailableConsultants,
			consecutiveUnavailablePolls
		) &&
		liveChatClosedDismissed;
	const robotIncomingUsername = useMemo(() => {
		/* FE#2346: the person's username, never a Matrix id or mail handle. */
		const resolved = pickPersonName([
			contact?.displayName,
			contact?.username,
			userData?.displayName,
			userData?.userName,
			activeSession.user?.username
		]);
		if (!resolved || resolved.toLowerCase() === 'system') {
			return translate('session.waitingMiniGame.robotUsernameFallback');
		}
		return resolved;
	}, [
		activeSession.user?.username,
		contact?.displayName,
		contact?.username,
		userData?.displayName,
		userData?.userName,
		translate
	]);
	const robotSystemCards = useMemo<
		Array<{
			_id: string;
			title: string;
			description: string;
			cta?: string;
			playLabel?: string;
		}>
	>(
		() => [
			{
				_id: 'robot-system-1',
				title: translate('session.waitingMiniGame.robotCard1Title'),
				description: translate('session.waitingMiniGame.robotCard1Body')
			},
			{
				_id: 'robot-system-2',
				title: `${translate('session.waitingMiniGame.robotCard2TitlePrefix')} ${robotIncomingUsername}`,
				description: translate('session.waitingMiniGame.robotCard2Body')
			},
			{
				_id: 'robot-system-3',
				title: translate('session.waitingMiniGame.robotCard3Title'),
				description: translate(
					'session.waitingMiniGame.robotCard3Body'
				),
				cta: translate('session.waitingMiniGame.robotCard3Cta')
			},
			{
				_id: 'robot-system-4',
				title: translate('session.waitingMiniGame.robotCard4Title'),
				description: translate(
					'session.waitingMiniGame.robotCard4Body'
				),
				playLabel: translate('session.waitingMiniGame.robotCard4Play')
			}
		],
		[robotIncomingUsername, translate]
	);
	/* The retired waiting mini-game took the whole session column over for its
	   practice and game rounds; that takeover is what dimmed the session chrome
	   and locked the scroll. The breathing companion renders inline in the
	   content column instead and never takes over, so both flags stay wired to
	   their classNames but are not engaged by anything today. */
	const shouldLockScroll = false;
	const shouldFadeSessionChrome = false;
	const shouldShowConsentGate =
		requiresAnonymousInquiryConsent && !anonymousInquiryConsentAccepted;
	/* ADR-022 gate 2 in a self-help group (#1499): the group's Beratungsstelle
	   statement, before the first message, for a client whose agreement is not
	   on record. Decided by the recorded state, never by guessing whether the
	   account is temporary — a group join records none at registration. */
	const [groupConsentAccepted, setGroupConsentAccepted] = useState(false);
	const shouldShowGroupConsentGate =
		Boolean(activeSession.isGroup) &&
		isAskerUser &&
		!isConsultantUser &&
		!privacyAcceptanceRecorded &&
		!groupConsentAccepted;
	const shouldShowPseudonymGate =
		!shouldShowConsentGate &&
		(requiresPseudonymConfirmation || isInAnonymousWaitingQueuePhase);
	/* The runtime lock goes through the same predicate the invariant test pins.
	   Recomposing it locally left `anonymousConsentInvariant.test.ts` asserting a
	   copy of the rule while the composer obeyed a different one — the test would
	   have stayed green through exactly the regression it exists to catch. */
	const shouldBlockAnonymousInquiryChat = shouldBlockAnonymousInquiryChatFor({
		isAnonymousAskerExperience,
		sessionStatus: activeSession.item?.status,
		dataPrivacyConfirmation: userData?.dataPrivacyConfirmation,
		consentAcceptedInSession: anonymousInquiryConsentAccepted,
		requiresPseudonymConfirmation,
		isInAnonymousWaitingQueuePhase
	});
	/* Either gate hides the conversation and the composer until it is passed. */
	const blocksConversation =
		shouldBlockAnonymousInquiryChat || shouldShowGroupConsentGate;
	/**
	 * The four system-notification "robot" cards
	 * ("Bitte haben Sie etwas Geduld", "Ihr Benutzername lautet…",
	 *  "Sie benötigen nicht sofort eine Antwort?", "Wollen Sie die Wartezeit…")
	 * were the pre-Carimat onboarding for anonymous askers. The new
	 * pseudonym + privacy + waiting-queue flow replaces them end-to-end, so
	 * once the asker has confirmed their pseudonym they should never see
	 * the old cards again — not before they start typing, not after the
	 * green "Jetzt Chat starten" closes the gate.
	 */
	const shouldShowRobotMessages =
		isAnonymousBreathingGameAvailable &&
		!shouldBlockAnonymousInquiryChat &&
		!(isAnonymousAskerExperience && pseudonymConfirmed);
	const anonymousInquiryConsentLabel = useMemo(
		() =>
			translate('anonymousConsent.label.text', {
				interpolation: { escapeValue: false },
				legal_links: renderToString(
					<LegalLinks
						legalLinks={legalLinks}
						filter={(legalLink) => legalLink.registration}
					/>
				)
			}),
		[legalLinks, translate]
	);
	const areRobotMessagesComplete =
		!shouldShowRobotMessages ||
		robotSequenceVisibleCount >= robotSystemCards.length;
	const shouldShowRobotTypingIndicator =
		shouldShowRobotMessages && !areRobotMessagesComplete;
	// The same name and avatar as the person's messages (#2387): Matrix only
	// knows the login, so the asker's session alias wins over it.
	// #3161: an advice seeker never reads a counsellor's login. The owner of
	// the case is named as in the header, anyone else as on their messages.
	const otherTypingUsers = useMemo(() => {
		const viewerReadsAsAsker =
			hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
			(userData?.userRoles || []).includes('USER');
		const counsellorTypingName = (user: TypingUser) => {
			const ownerId = activeSession.item?.consultantMatrixUserId;
			const isOwner = ownerId
				? user.userId === ownerId
				: !activeSession.isGroup;
			if (isOwner && activeSession.consultant) {
				return publishableCounsellorTitle(
					activeSession.consultant,
					translate
				);
			}
			return resolveIncomingConsultantNameForAsker({
				senderIsAssignedConsultant: false,
				isPublishableName: isPublishableCounsellorName,
				neutralLabel: translate('consultant.label'),
				matrixDisplayName: user.name,
				senderMatrixUserId: user.userId
			}).displayName;
		};
		return (props.typingUsers || []).map((user) => {
			const isSessionAsker =
				user.userId === activeSession.item?.askerMatrixUserId;
			// Like MessageItem's isUserMessage: group members who are not
			// moderators are advice seekers too.
			const isAsker =
				isSessionAsker ||
				(activeSession.isGroup &&
					!activeSession.item?.moderators?.includes(user.userId));
			const choice = activeSession.isGroup
				? null
				: directAvatarChoice(user.userId, activeSession);
			const alias = isSessionAsker
				? resolveAssignedAskerDisplayName(activeSession.user)
				: null;
			return {
				userId: user.userId,
				name:
					alias ||
					(isAsker || !viewerReadsAsAsker
						? user.name
						: counsellorTypingName(user)),
				choice: isAsker ? choice : counsellorChoiceOf(choice)
			};
		});
	}, [props.typingUsers, activeSession, userData, translate]);
	const shouldShowInlineTypingIndicator = otherTypingUsers.length > 0;
	const typingIndicatorLabel = useMemo(() => {
		if (otherTypingUsers.length === 1) {
			return `${otherTypingUsers[0].name} ${translate(
				'typingIndicator.singleUser.typing'
			)}`;
		}
		if (otherTypingUsers.length === 2) {
			return `${otherTypingUsers[0].name} & ${otherTypingUsers[1].name} ${translate(
				'typingIndicator.twoUsers.typing'
			)}`;
		}
		return `${otherTypingUsers.length} ${translate(
			'typingIndicator.multipleUsers.typing'
		)}`;
	}, [otherTypingUsers, translate]);
	const primaryTypingUser = otherTypingUsers[0];
	const visibleRobotCards = useMemo(
		() => robotSystemCards.slice(0, Math.max(0, robotSequenceVisibleCount)),
		[robotSequenceVisibleCount, robotSystemCards]
	);

	const isThreadsEnabled =
		featureThreadsEnabled !== false &&
		(chatType === 'group'
			? featureThreadsGroupChatsEnabled !== false
			: chatType === 'anonymous'
				? featureThreadsAnonymousChatsEnabled !== false
				: chatType === 'supervision'
					? featureThreadsSupervisionChatsEnabled !== false
					: featureThreadsOneOnOneEnabled !== false);
	const isSupervisionEnabledForCurrentChat = isSupervisionEnabledForChat(
		conversationFeatures,
		isAnonymousChat
	);

	// WP-B2 safety net: the client-facing timeline never carries side-room
	// items, whatever SessionStream handed over.
	const messages = useMemo(
		() =>
			props.messages
				? excludeSideRoomMessages(props.messages, [
						supervisionRoomId,
						props.teamRoomId
					])
				: props.messages,
		[props.messages, supervisionRoomId, props.teamRoomId]
	);
	/* 3 Dec 2026: a guest whose live chat ended sees it at once, cannot write
	   any more, and chooses what happens to their access (LiveChatEndedDialog). */
	const guestLiveChatEnd = useGuestLiveChatEnd({
		isGuest: guestGates.guestEndState,
		sessionId: activeSession.item?.id,
		messages,
		status: activeSession.item?.status
	});
	/* 3 Dec 2026: a guest who closes the browser comes back into this chat
	   within 15 minutes; the end of the chat closes that window. */
	useGuestResumeWindow(guestGates.resumeWindow && !guestLiveChatEnd);
	const resolvedMatrixRoomId = isMatrixRoom(activeSession.rid)
		? activeSession.rid
		: activeSession.item?.matrixRoomId || activeSession.rid;
	// "Encryption broke" delivery status: event ids in this room whose Megolm
	// decryption permanently failed, so the affected message can show the red
	// cross (Figma 7086-57415). Keyed by event id === message._id.
	const decryptionFailures =
		useMatrixDecryptionFailures(resolvedMatrixRoomId);
	// Reactions (m.annotation, #435).
	const reactionEvents = useMemo(
		() => props.reactionEvents || [],
		[props.reactionEvents]
	);
	const ownMatrixUserId = matrixClientService?.getClient?.()?.getUserId?.();
	const getReactionsFor = useCallback(
		(messageId: string): AggregatedReaction[] =>
			aggregateReactions(
				reactionEvents,
				messageId,
				ownMatrixUserId || ''
			),
		[reactionEvents, ownMatrixUserId]
	);
	// #1824 S1: the room's message actions, shared with the Activity Timeline
	// preview. A reply or edit context never survives a conversation switch.
	// A rejected session takes no reactions or deletions: without a room the
	// actions do nothing.
	const {
		handleReact,
		handleUnreact,
		handleDeleteDirect,
		replyTo,
		handleReplyDirect,
		handleCancelReply,
		editingMessage,
		handleEditDirect,
		handleCancelEdit
	} = useConversationActions({
		roomId: isRejectedSession ? null : resolvedMatrixRoomId,
		resetKey: conversationActionsResetKey(activeSession)
	});
	const [initialScrollCompleted, setInitialScrollCompleted] = useState(false);
	const scrollContainerRef = React.useRef<HTMLDivElement>(null);
	// Room state in the synced window (a case handover) may have pushed the
	// first message out of it: ask for one older page when the chat opens.
	const historyWindowMayEndShort = useCallback(
		() =>
			Boolean(
				resolvedMatrixRoomId &&
					chatTransportService.matrixRoomWindowHoldsStateBeforeMoreHistory?.(
						resolvedMatrixRoomId
					)
			),
		[resolvedMatrixRoomId]
	);
	const loadEarlierMessages = useChatHistoryPagination(
		scrollContainerRef,
		activeSession.item.id,
		props.messages?.length,
		props.onLoadEarlierMessages,
		historyWindowMayEndShort
	);
	// WCAG 4.1.3: one hidden status line tells screen readers about each
	// message that arrives. Fed only by the arrival effect below, so the
	// history a chat opens on, older pages, toolbars and cards inside the
	// timeline are never read out as news.
	const [arrivalAnnouncement, setArrivalAnnouncement] = useState<{
		id: string;
		text: string;
		/** The message as announced, to notice an edit. */
		message: string;
	} | null>(null);
	// The reader's identities, for messages addressed only to some people,
	// and whether they read as an advice seeker (the bubble's isAskerViewer).
	const announcementViewerIds = useMemo(
		() =>
			viewerRecipientIds([
				getCurrentMatrixUserId(),
				userData?.userName,
				userData?.displayName
			]),
		[userData?.displayName, userData?.userName]
	);
	const isAnnouncementViewerAsker =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('USER');
	// Cleared once spoken, so a reader browsing the page later does not meet
	// an old "new message" line.
	useEffect(() => {
		if (!arrivalAnnouncement) return undefined;
		const timer = window.setTimeout(
			() => setArrivalAnnouncement(null),
			8000
		);
		return () => window.clearTimeout(timer);
	}, [arrivalAnnouncement]);
	// A moderator may blur part of the message right after it was read
	// out, or the sender may delete or edit it: the words must not stay in
	// the page (review, 11 Dec).
	useEffect(() => {
		if (!arrivalAnnouncement) return;
		const announcedRow = messages?.find(
			(message) => message._id === arrivalAnnouncement.id
		);
		if (
			!announcedRow ||
			announcedRow.t ||
			announcedRow.passageBlurs?.length ||
			announcedRow.message !== arrivalAnnouncement.message
		) {
			setArrivalAnnouncement(null);
		}
	}, [messages, arrivalAnnouncement]);
	const previousTimelineTail = useRef<{
		sessionId: number;
		id?: string;
		count: number;
		/** Every row the reader has had, to tell arrivals from history. */
		ids: Set<string>;
	} | null>(null);

	const [isScrolledToBottom, setIsScrolledToBottom] = useState(true);
	const [draggedFile, setDraggedFile] = useState<File | null>(null);
	const [isDragOverDropArea, setDragOverDropArea] = useState(false);
	const [isDragging, setIsDragging] = useState(false);
	const dragCancelRef = useRef<NodeJS.Timeout | null>(null);
	const [newMessages, setNewMessages] = useState(0);
	const [canWriteMessage, setCanWriteMessage] = useState(false);
	const [composerRemountKey, setComposerRemountKey] = useState(0);
	// B2 / T24: the open side channel is DERIVED from the URL
	// (`?channel=thread:<root>` / `?channel=supervision`, `channelRoute.ts`),
	// never a `useState` beside it. Reload, timeline, e-mail and the panel
	// header's menu all use the same parameter.
	const { channel: routeChannel, at: routeAt } = useMemo(
		() => parseChannel(location.search),
		[location.search]
	);
	const rememberThreadOpener = useThreadFocusReturn({
		channel: routeChannel,
		sessionId: activeSession.item.id,
		timelineRef: scrollContainerRef
	});
	// A gate hides threads too: the panel has its own timeline and composer.
	const activeThreadRootId =
		isThreadsEnabled &&
		!blocksConversation &&
		routeChannel?.kind === 'thread'
			? routeChannel.rootId
			: null;
	const activeThreadRootMessage = useMemo<MessageItem | null>(
		() =>
			activeThreadRootId
				? (messages || []).find(
						(message) => message._id === activeThreadRootId
					) || null
				: null,
		[messages, activeThreadRootId]
	);
	const threadRouteHistory = useThreadRouteHistory({
		scope: `${activeSession.item.id}:${resolvedMatrixRoomId}`,
		rootId: isRejectedSession ? null : activeThreadRootId,
		hasRoot: activeThreadRootMessage !== null,
		historyReady: messages !== undefined,
		loadEarlier: props.onLoadEarlierMessages
	});
	const knownMessageIdsRef = useRef<Set<string>>(new Set());
	// Thread-panel-UX (#435): pure summary computation (unit-tested).
	const threadSummariesRaw = useMemo(
		() => computeThreadSummaries(messages || []),
		[messages]
	);
	const threadSummaries = useMemo(() => {
		const map = new Map<
			string,
			{ replyCount: number; lastReplyText: string }
		>();
		threadSummariesRaw.forEach((summary, rootId) => {
			map.set(rootId, {
				replyCount: summary.replyCount,
				// T21: "Autor: letzte Nachricht" on the thread entry.
				lastReplyText: formatThreadEntryPreview(summary)
			});
		});
		return map;
	}, [threadSummariesRaw]);
	// Per-thread unread (#435): device-local approximation, bumped whenever
	// a thread is opened (markThreadRead) so the derived map recomputes.
	const [threadReadVersion, setThreadReadVersion] = useState(0);
	const threadUnreadByRoot = useMemo(() => {
		const map = new Map<string, boolean>();
		if (!resolvedMatrixRoomId) {
			return map;
		}
		threadSummariesRaw.forEach((summary, rootId) => {
			const lastReadTs = getThreadLastReadTs(
				resolvedMatrixRoomId,
				rootId
			);
			map.set(rootId, isThreadUnread(summary.lastReplyTs, lastReadTs));
		});
		return map;
		// threadReadVersion is a change signal only (localStorage isn't reactive).
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [threadSummariesRaw, resolvedMatrixRoomId, threadReadVersion]);
	const [headerRef, headerBounds] = useMeasure({ polyfill: ResizeObserver });
	const { ready, key, keyID, encrypted, subscriptionKeyLost } = useE2EE(
		activeSession.rid
	);

	// MATRIX MIGRATION: Create Matrix-aware isMyMessage function
	const isMyMessageMatrix = useCallback(
		(messageUserId: string) => {
			const normalizeMatrixId = (value?: string | null) => {
				const raw = `${value || ''}`.trim().toLowerCase();
				if (!raw) {
					return { full: '', atUser: '', user: '' };
				}
				const withAt = raw.startsWith('@') ? raw : `@${raw}`;
				const withoutAt = withAt.substring(1);
				const usernameOnly = withoutAt.split(':')[0];
				return {
					full: withAt,
					atUser: `@${usernameOnly}`,
					user: usernameOnly
				};
			};

			const isMatrixSession = Boolean(
				isMatrixRoom(activeSession.rid) ||
					activeSession.item?.matrixRoomId ||
					messageUserId?.includes('@')
			);

			if (isMatrixSession) {
				const matrixClientUserId = matrixClientService
					?.getClient?.()
					?.getUserId?.();
				const myMatrixUserId =
					matrixClientUserId ||
					getCurrentMatrixUserId() ||
					userData?.userName;

				const mine = normalizeMatrixId(myMatrixUserId);
				const sender = normalizeMatrixId(messageUserId);

				return Boolean(
					mine.full &&
						(sender.full === mine.full ||
							sender.full === mine.atUser ||
							sender.atUser === mine.atUser ||
							sender.user === mine.user)
				);
			}
			// Standard check for sessions that have a group id
			return isMyMessage(messageUserId);
		},
		[
			activeSession.rid,
			activeSession.item?.matrixRoomId,
			userData?.userName,
			matrixClientService
		]
	);

	// Practice only: bumps when the learner adds a supervisor under this case.
	const practiceSupervisorsRevision = usePracticeSupervisorsRevision();
	// #2386: bumps when accepting this enquiry attached a standing supervisor.
	const sessionSupervisorsRevision = useSessionSupervisorsRevision(
		activeSession.item?.id
	);
	// Check if current user is a supervisor. The response stays tied to the
	// session that requested it: a late lookup must never expose the previous
	// case's side room to the new session.
	useEffect(() => {
		let cancelled = false;
		const lookupSessionId = supervisionLookupSessionId;
		if (!isSupervisionEnabledForCurrentChat) {
			setIsSupervisor(false);
			setSupervisionRoomLookup(null);
			setSessionSupervisors([]);
			return () => {
				cancelled = true;
			};
		}
		if (isConsultantUser && lookupSessionId) {
			apiGetSessionSupervisors(lookupSessionId)
				.then((supervisors) => {
					if (cancelled) {
						return;
					}
					const isCurrentUserSupervisor = supervisors.some(
						(s) => s.supervisorConsultantId === userData.userId
					);
					setIsSupervisor(isCurrentUserSupervisor);
					// ADR-008: all supervisor entries share the one per-session
					// supervision side room id — take it from any entry.
					const sideRoomId = supervisors.find(
						(s) => s.matrixRoomId
					)?.matrixRoomId;
					setSupervisionRoomLookup({
						sessionId: lookupSessionId,
						roomId: sideRoomId || undefined
					});
					setSessionSupervisors(supervisors);
				})
				.catch((error) => {
					if (cancelled) {
						return;
					}
					setIsSupervisor(false);
					setSupervisionRoomLookup({
						sessionId: lookupSessionId,
						roomId: undefined
					});
					setSessionSupervisors([]);
				});
		} else {
			setIsSupervisor(false);
			setSupervisionRoomLookup(null);
			setSessionSupervisors([]);
		}
		return () => {
			cancelled = true;
		};
	}, [
		supervisionLookupSessionId,
		isConsultantUser,
		isSupervisionEnabledForCurrentChat,
		userData.userId,
		practiceSupervisorsRevision,
		sessionSupervisorsRevision
	]);

	// #2494 *6: a supervisor who took over continues the side room; import the
	// history keys the counsellor sent (once per room and page load).
	const supervisionSideRoomId = supervisionRoomLookup?.roomId;
	const counsellorMatrixUserId = activeSession.item?.consultantMatrixUserId;
	useEffect(() => {
		if (!isSupervisor || !supervisionSideRoomId) return;
		void acceptSupervisionHistory(
			matrixClientService?.getClient?.(),
			supervisionSideRoomId,
			counsellorMatrixUserId
		);
	}, [
		isSupervisor,
		supervisionSideRoomId,
		counsellorMatrixUserId,
		matrixClientService
	]);

	// WP-B2 (#996): resolve the responsible consultant's display name for the
	// supervisor view. First choice is the marker's `counsellorDisplayName`
	// (backend-resolved, never a real name); the by-id lookup stays as the
	// fallback for backends that do not send it yet.
	const counterpartConsultantId = activeSession.consultant?.id;
	const markerCounsellorDisplayName = (
		activeSession.item?.supervision?.counsellorDisplayName ?? ''
	).trim();
	const listDtoHasCounterpartName = Boolean(
		markerCounsellorDisplayName ||
			pickDisplayOrUsername(activeSession.consultant)
	);
	useEffect(() => {
		if (
			!isSupervisor ||
			!counterpartConsultantId ||
			listDtoHasCounterpartName
		) {
			return;
		}
		let cancelled = false;
		apiGetConsultant(counterpartConsultantId, false, true)
			.then((consultant) => {
				if (cancelled || !consultant) {
					return;
				}
				setResolvedCounterpartConsultant({
					id: counterpartConsultantId,
					name: {
						displayName: consultant.displayName,
						username: (consultant as CounterpartNameSource)
							.username,
						userName: consultant.userName
					}
				});
			})
			.catch(() => {
				// Fallback label stays; the panel is still usable.
			});
		return () => {
			cancelled = true;
		};
	}, [isSupervisor, counterpartConsultantId, listDtoHasCounterpartName]);

	useEffect(() => {
		const canWrite =
			!isRejectedSession &&
			!isReadOnlyViewer &&
			(type !== SESSION_LIST_TYPES.ENQUIRY ||
				(isAnonymousAskerExperience && waitingGateDismissed));
		setCanWriteMessage(canWrite);
	}, [
		isReadOnlyViewer,
		type,
		isRejectedSession,
		isAnonymousAskerExperience,
		waitingGateDismissed,
		userData,
		activeSession,
		activeSession.isGroup,
		isSupervisor
	]);

	useEffect(() => {
		if (!isAnonymousBreathingGameAvailable) {
			setShowWaitingMiniGame(false);
		}
	}, [isAnonymousBreathingGameAvailable]);

	useEffect(() => {
		if (!requiresAnonymousInquiryConsent) {
			setAnonymousInquiryConsentAccepted(true);
			try {
				if (privacyAcceptanceRecorded) {
					sessionStorage.setItem(
						anonymousInquiryConsentStorageKey,
						'1'
					);
				}
			} catch {
				/* ignore */
			}
			return;
		}
		try {
			setAnonymousInquiryConsentAccepted(
				sessionStorage.getItem(anonymousInquiryConsentStorageKey) ===
					'1'
			);
		} catch {
			setAnonymousInquiryConsentAccepted(false);
		}
	}, [
		anonymousInquiryConsentStorageKey,
		requiresAnonymousInquiryConsent,
		privacyAcceptanceRecorded
	]);

	useEffect(() => {
		setShowWaitingMiniGame(false);
	}, [activeSession.item.id]);

	const handleAnonymousInquiryConsentAccept = useCallback(() => {
		apiPatchUserData({
			dataPrivacyConfirmation: true,
			termsAndConditionsConfirmation: true
		})
			.then(() => {
				setAnonymousInquiryConsentAccepted(true);
				try {
					sessionStorage.setItem(
						anonymousInquiryConsentStorageKey,
						'1'
					);
				} catch {
					// Ignore storage errors and still unblock current session view.
				}
				return apiGetUserData().then((fresh) => setUserData(fresh));
			})
			.catch(() => {
				/* keep gate visible on failure */
			});
	}, [anonymousInquiryConsentStorageKey, setUserData]);

	/**
	 * Load the cached pseudonym-confirmed flag when entering the session.
	 * If the user is not an anonymous asker, treat the gate as already passed
	 * so the regular waiting room renders for everyone else unchanged.
	 */
	useEffect(() => {
		if (!isAnonymousAskerExperience) {
			setPseudonymConfirmed(true);
			return;
		}
		try {
			setPseudonymConfirmed(
				sessionStorage.getItem(pseudonymStorageKey) === '1'
			);
		} catch {
			setPseudonymConfirmed(false);
		}
	}, [isAnonymousAskerExperience, pseudonymStorageKey]);

	/* Declared after the sessionStorage read above so it wins on a session
	   switch: a lasting account has passed the guest gates for good. */
	useEffect(() => {
		if (!isLastingLiveChatAccount) return;
		setPseudonymConfirmed(true);
		setWaitingGateDismissed(true);
	}, [
		isLastingLiveChatAccount,
		activeSession.item.id,
		setWaitingGateDismissed
	]);

	/**
	 * Confirm the chosen display-name pseudonym for this live-chat session.
	 * The login User-ID is left unchanged so room membership and keys stay intact.
	 */
	const handleConfirmPseudonym = useCallback(() => {
		const alias = selectedPseudonym.displayName.trim();
		const sessionId = activeSession.item.id;
		if (
			(savingAliasRequest.current?.generation ===
				aliasView.current.generation &&
				savingAliasRequest.current?.sessionId === sessionId) ||
			!alias ||
			alias.length > 255
		)
			return;
		const request = { sessionId, generation: aliasView.current.generation };
		savingAliasRequest.current = request;
		setPendingAliasRequest(request);
		const isCurrentView = () =>
			aliasView.current.active &&
			aliasView.current.sessionId === sessionId &&
			aliasView.current.generation === request.generation;
		apiPutSessionData(sessionId, { displayName: alias })
			.then(() => (isCurrentView() ? reloadActiveSession?.() : undefined))
			.then(() => {
				if (!isCurrentView()) return;
				setPseudonymConfirmed(true);
				try {
					sessionStorage.setItem(pseudonymStorageKey, '1');
					sessionStorage.setItem(
						`anonymous-pseudonym-name-${sessionId}`,
						alias
					);
				} catch {
					/* ignore storage errors */
				}
			})
			.catch(() => {
				/* keep card visible on failure so user can retry */
			})
			.finally(() => {
				if (savingAliasRequest.current !== request) return;
				savingAliasRequest.current = null;
				if (aliasView.current.active) setPendingAliasRequest(null);
			});
	}, [
		activeSession.item.id,
		selectedPseudonym,
		reloadActiveSession,
		pseudonymStorageKey
	]);

	const queueInactivity = useQueueInactivityWarning(
		isInAnonymousWaitingQueuePhase &&
			Boolean(activeSession.item?.id) &&
			!enquiryClosed &&
			!consultantAccepted
	);
	useQueueReadyAnnouncement(consultantAccepted);

	/**
	 * Poll the live anonymous-enquiry details while the asker is in the
	 * waiting-queue phase. Feeds `queuePeopleAhead` into WaitingQueueActionBar
	 * so "N Personen vor Ihnen" reflects the actual number of anonymous
	 * enquiries queued ahead for the same consulting type.
	 */
	useEffect(() => {
		if (
			!isInAnonymousWaitingQueuePhase ||
			!activeSession.item?.id ||
			enquiryClosed
		) {
			return;
		}

		let cancelled = false;
		const sessionId = activeSession.item.id;
		const hasMatrixRoom = Boolean(activeSession.item?.matrixRoomId);
		/* A request may outlive the 4 s interval and overlapping answers can
		   land out of order, so only one poll is in flight: the zeros below
		   are counted in the order they were asked (#1270). A hung request is
		   aborted after 15 s and the next tick goes out normally. */
		const pollOnce = createSingleFlightPoll();

		const fetchPoll = (signal: AbortSignal) => {
			return apiGetAnonymousEnquiryDetails(
				sessionId,
				signal,
				queueIdleSeconds()
			)
				.then((details) => {
					/* A poll given up on after 15 s is stale: keep the last
					   known state. */
					if (cancelled || signal.aborted) return;
					// Too long inactive: thrown out, back to the start.
					if (isQueueGone({ answer: details })) {
						cancelled = true;
						void leaveExpiredQueue(sessionId);
						return;
					}
					/* DONE/IN_ARCHIVE: the enquiry was finished server-side.
					   Consultants can never see or accept it — stop polling
					   and show the closed notice instead of queue position
					   and availability, which would suggest it is still
					   waiting. */
					if (
						details?.status === 'DONE' ||
						details?.status === 'IN_ARCHIVE'
					) {
						setEnquiryClosed(true);
						return;
					}
					if (typeof details?.peopleAhead === 'number') {
						setQueuePeopleAhead(details.peopleAhead);
					}
					const polledAvailable =
						typeof details?.numAvailableConsultants === 'number'
							? details.numAvailableConsultants
							: null;
					setNumAvailableConsultants(polledAvailable);
					setConsecutiveUnavailablePolls((previous) =>
						nextUnavailablePollCount(previous, polledAvailable)
					);
					/* Only IN_PROGRESS means a consultant is handling this
					   enquiry. DONE/IN_ARCHIVE must NOT flip the bar — a
					   finished session would otherwise show "Start chat
					   now" over a chat that can never connect. */
					if (details?.status === 'IN_PROGRESS') {
						setConsultantAccepted(true);
						/* Accepting provisions the Matrix room server-side,
						   but the session in memory was loaded before that
						   and still has no matrixRoomId — without it the
						   chat never connects. Reload the session on every
						   poll tick until the room id arrives (acceptance
						   can race the room creation by a moment). */
						if (!hasMatrixRoom) {
							reloadActiveSession?.();
						}
					}
				})
				.catch((error: Error) => {
					/* The access is deleted: the place ran out meanwhile.
					   Anything else: swallow — UI falls back to "Wird
					   verbunden …" */
					if (cancelled || !isQueueGone({ error })) return;
					cancelled = true;
					void leaveExpiredQueue(sessionId);
				});
		};
		/* Poll every 4s so acceptance feels real-time without reload. Hidden
		   page: no sign of life, so the server calls the guest asleep after
		   15 seconds and the warning tells them (Staging demo, Dec 2026). */
		const stopPolling = startQueueGuestPoll({
			poll: () => pollOnce(fetchPoll),
			intervalMs: 4000,
			checkWhileAway: () =>
				void acceptedWhileAway(sessionId).then((yes) => {
					if (yes && !cancelled) pollOnce(fetchPoll);
				})
		});

		return () => {
			cancelled = true;
			stopPolling();
		};
	}, [
		isInAnonymousWaitingQueuePhase,
		activeSession.item?.id,
		activeSession.item?.matrixRoomId,
		reloadActiveSession,
		enquiryClosed
	]);

	/**
	 * When an anonymous asker logs out, finish the session so the waiting
	 * queue count drops for everyone else.
	 *
	 * Deliberately NOT bound to pagehide/unload: pagehide also fires on a
	 * plain page refresh or navigation, and finishing there sets the session
	 * to DONE and deactivates the anonymous Keycloak user — permanently
	 * removing the enquiry from the consultant queue while the asker is
	 * still waiting. Abandoned sessions are expired server-side by the
	 * anonymous deactivate workflow instead.
	 */
	useEffect(() => {
		ensureAnonymousChatPreLogoutCleanup();

		if (
			!isAnonymousAskerExperience ||
			isLastingLiveChatAccount ||
			!activeSession.item?.id
		) {
			registerAnonymousChatSessionForCleanup(null);
			return;
		}

		registerAnonymousChatSessionForCleanup(
			activeSession.item.id,
			activeSession.item.status,
			isMatrixRoomIdHeuristic(activeSession.rid)
				? activeSession.rid
				: activeSession.item?.matrixRoomId,
			userData?.userName
		);
	}, [
		isAnonymousAskerExperience,
		isLastingLiveChatAccount,
		activeSession.item?.id,
		activeSession.item?.status,
		activeSession.item?.matrixRoomId,
		activeSession.rid,
		userData?.userName
	]);

	/**
	 * As soon as at least one consultant is available again, clear any manual
	 * dismissal so the no-availability modal can auto-reopen if the count
	 * later drops back to 0.
	 */
	useEffect(() => {
		if (
			typeof numAvailableConsultants === 'number' &&
			numAvailableConsultants > 0
		) {
			setLiveChatClosedDismissed(false);
		}
	}, [numAvailableConsultants]);

	/* Once the backend session status moves past enquiry phase we also treat
	   that as "consultant accepted" — belt-and-braces signal in case the
	   anonymous-enquiry poll hasn't fired yet. */
	useEffect(() => {
		if (
			isAnonymousAskerExperience &&
			pseudonymConfirmed &&
			!isAnonymousEnquiryPhaseSession
		) {
			setConsultantAccepted(true);
		}
	}, [
		isAnonymousAskerExperience,
		pseudonymConfirmed,
		isAnonymousEnquiryPhaseSession
	]);

	useEffect(() => {
		if (
			shouldShowPseudonymGate &&
			pseudonymConfirmed &&
			consultantAccepted
		) {
			void loadMessageComposer();
		}
	}, [consultantAccepted, pseudonymConfirmed, shouldShowPseudonymGate]);

	/* Closing the companion unmounts whatever had focus, and focus would fall
	   back to the document — a keyboard user lost their place in the room. So
	   the control that opened it gets it back (the action bar outlives the
	   companion; a robot card's button does not, hence the `isConnected`
	   check). */
	const companionOpenerRef = useRef<HTMLElement | null>(null);

	const handleOpenCalmCompanion = useCallback(() => {
		companionOpenerRef.current =
			document.activeElement instanceof HTMLElement
				? document.activeElement
				: null;
		setShowWaitingMiniGame(true);
	}, []);

	const handleCloseCalmCompanion = useCallback(() => {
		setShowWaitingMiniGame(false);
		const opener = companionOpenerRef.current;
		companionOpenerRef.current = null;
		window.requestAnimationFrame(() => {
			if (opener?.isConnected) {
				opener.focus();
				return;
			}
			const fallback = document.querySelector<HTMLElement>(
				'.waitingQueueActionBar__smiley'
			);
			fallback?.focus();
		});
	}, []);

	const handleDismissConsultantAccepted = useCallback(() => {
		setConsultantAccepted(false);
	}, []);

	/**
	 * Leaving the waiting queue (#893). See `performLeaveQueueDelete` for why
	 * this goes through `finishConversation` and why signing out only happens
	 * once the conversation was really finished.
	 */
	const handleLeaveQueueDelete = useCallback(() => {
		if (isLeavingQueue) {
			return;
		}
		setIsLeavingQueue(true);
		void performLeaveQueueDelete(activeSession.item?.id, {
			onFailure: () => {
				setIsLeavingQueue(false);
				setLeaveQueueFailed(true);
			}
		});
	}, [activeSession.item?.id, isLeavingQueue]);

	const handleStartAcceptedChat = useCallback(() => {
		/* Safety net: if the accepted session still lacks its Matrix room
		   id (reload raced the room provisioning), fetch it again now so
		   the unlocked composer can actually send. */
		if (!activeSession.item?.matrixRoomId) {
			reloadActiveSession?.();
		}
		void import('../messageSubmitInterface/messageSubmitInterfaceComponent')
			.then(() => setWaitingGateDismissed(true))
			.catch(() => setWaitingGateDismissed(true));
	}, [
		activeSession.item?.matrixRoomId,
		reloadActiveSession,
		setWaitingGateDismissed
	]);

	useEffect(() => {
		if (!shouldShowRobotMessages) {
			setRobotSequenceVisibleCount(robotSystemCards.length);
			return;
		}
		try {
			const stored = sessionStorage.getItem(robotSequenceStorageKey);
			const parsed = stored ? Number(stored) : 1;
			setRobotSequenceVisibleCount(
				Number.isFinite(parsed)
					? Math.max(0, Math.min(robotSystemCards.length, parsed))
					: 1
			);
		} catch {
			setRobotSequenceVisibleCount(1);
		}
	}, [
		robotSequenceStorageKey,
		robotSystemCards.length,
		shouldShowRobotMessages
	]);

	useEffect(() => {
		if (!shouldShowRobotMessages) {
			return;
		}
		try {
			sessionStorage.setItem(
				robotSequenceStorageKey,
				String(
					Math.max(
						0,
						Math.min(
							robotSystemCards.length,
							robotSequenceVisibleCount
						)
					)
				)
			);
		} catch {
			// Ignore storage errors.
		}
	}, [
		robotSequenceStorageKey,
		robotSequenceVisibleCount,
		robotSystemCards.length,
		shouldShowRobotMessages
	]);

	useEffect(() => {
		if (
			!shouldShowRobotMessages ||
			robotSequenceVisibleCount >= robotSystemCards.length
		) {
			return;
		}
		const timer = window.setTimeout(() => {
			setRobotSequenceVisibleCount((prev) =>
				Math.min(robotSystemCards.length, prev + 1)
			);
		}, ROBOT_MESSAGE_REVEAL_GAP_MS);
		return () => window.clearTimeout(timer);
	}, [
		robotSequenceVisibleCount,
		robotSystemCards.length,
		shouldShowRobotMessages
	]);

	useEffect(() => {
		if (messages && messages.length > 0 && !initialScrollCompleted) {
			enableInitialScroll();
		}
		// enableInitialScroll is a plain function re-created every render;
		// including it would run this effect on each render instead of on
		// message/scroll-state changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [messages, initialScrollCompleted]);

	useEffect(() => {
		knownMessageIdsRef.current = new Set(
			(messages || []).map((m) => m._id)
		);
	}, [activeSession.item.id]); // eslint-disable-line react-hooks/exhaustive-deps

	useEffect(() => {
		if (!messages || messages.length === 0 || !isThreadsEnabled) {
			return;
		}

		if (knownMessageIdsRef.current.size === 0) {
			knownMessageIdsRef.current = new Set(messages.map((m) => m._id));
			return;
		}

		const contactName =
			resolvePersonName(getContact(activeSession)) ||
			translate('sessionList.user.consultantUnknown');
		// Backfilled replies precede the newest event already observed. Only
		// replies appended after that boundary are new-arrival notifications.
		const newestKnownIndex = messages.reduce(
			(index, message, candidate) =>
				knownMessageIdsRef.current.has(message._id) ? candidate : index,
			-1
		);
		const newThreadReplies = messages.filter((message, index) => {
			if (
				index <= newestKnownIndex ||
				knownMessageIdsRef.current.has(message._id)
			) {
				return false;
			}
			// ADR-017 hard cut: thread identity is the m.thread relation only.
			const rootId = message.threadRootEventId;
			if (!rootId) {
				return false;
			}
			if (activeThreadRootId === rootId) {
				return false;
			}
			if (isMyMessageMatrix(message.userId)) {
				return false;
			}
			return true;
		});

		newThreadReplies.forEach((message) => {
			const parsed = parseMessagePrefixes(message.message);
			const rootId = message.threadRootEventId;
			const actionPath = buildSessionChannelPath(
				`${location.pathname}${stripChannelParams(location.search)}`,
				rootId ? { kind: 'thread', rootId } : null,
				message._id
			);
			const snippet = (parsed.cleanedMessage || '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 120);
			addEventNotification({
				type: NOTIFICATION_TYPE_INFO,
				eventType: 'thread.reply.new',
				title: translate('notifications.threadReply.title'),
				text: `${contactName}: ${snippet || translate('notifications.events.threadReplyNew.text')}`,
				actionPath,
				actionLabel: translate('notifications.center.open'),
				sourceSessionId: activeSession.item.id,
				category: 'message'
			});
		});

		messages.forEach((message) =>
			knownMessageIdsRef.current.add(message._id)
		);
	}, [
		messages,
		isThreadsEnabled,
		activeThreadRootId,
		location.pathname,
		location.search,
		addEventNotification,
		activeSession,
		isMyMessageMatrix,
		translate
	]);

	// Hard cut for the legacy `threadRootId` / `threadMessageId` pair
	// (Frank, 05.09.): mapped ONCE to `channel=` / `at=` on entry, never
	// written again.
	useEffect(() => {
		const normalized = normalizeLegacyChannelSearch(location.search);
		if (normalized !== null) {
			navigate(
				{ pathname: location.pathname, search: normalized },
				{ replace: true }
			);
		}
	}, [location.pathname, location.search, navigate]);

	const resetUnreadCount = () => {
		setNewMessages(0);
		initMessageCount = messages?.length;
		// The card is unmounted while the phone shows a side panel full-screen.
		scrollContainerRef.current
			?.querySelectorAll('.messageItem__divider--lastRead')
			.forEach((e) => e.remove());
	};

	useEffect(() => {
		const enableDraggingOnWindow = () => {
			window.ondragover = (ev: any) => {
				setIsDragging(true);
				cancelDraggingOnOutsideWindow();

				const isOutsideDropZone =
					!ev.target.classList.contains('dragAndDropArea');
				if (isOutsideDropZone) {
					ev.preventDefault();
					ev.dataTransfer.dropEffect = 'none';
					ev.dataTransfer.effectAllowed = 'none';
				}
			};
			window.ondragleave = () => onDragLeave();
			window.ondragend = window.ondrop = () => setIsDragging(false);
		};

		if (!canWriteMessage) {
			return;
		}

		enableDraggingOnWindow();
		return () => disableDraggingOnWindow();
	}, [canWriteMessage]);

	useEffect(() => {
		if (scrollContainerRef.current) {
			resetUnreadCount();
		}
	}, [scrollContainerRef]); // eslint-disable-line

	useEffect(() => {
		if (!messages) {
			return;
		}

		const lastId = messages[messages.length - 1]?._id;
		const previous = previousTimelineTail.current;
		previousTimelineTail.current = {
			sessionId: activeSession.item.id,
			id: lastId,
			count: messages.length,
			ids: new Set(messages.map((message) => message._id))
		};
		if (
			previous?.sessionId === activeSession.item.id &&
			previous.id === lastId
		) {
			initMessageCount += Math.max(0, messages.length - previous.count);
			return; // Older history is not a new arrival or an unread message.
		}

		const isOwnMessage = isMyMessageMatrix(
			messages[messages.length - 1]?.userId
		);
		// Announce the newest message from someone else among the rows that
		// just arrived; several can land in one update (review, 11 Dec). An
		// empty chat counts as opened, so its first message is announced too.
		// Nothing is read out while a consent or pseudonym gate hides the
		// chat; the tail above still moves, so passing the gate stays silent.
		const sameSession = previous?.sessionId === activeSession.item.id;
		// Another chat's line must not stay in this one.
		if (!sameSession) setArrivalAnnouncement(null);
		const chatWasOpen =
			!blocksConversation &&
			(initialScrollCompleted || (sameSession && previous?.count === 0));
		// Rows after the last row the reader already had are new, even when
		// older history was loaded in the same update or the reader's own
		// message swapped its local ID for the server's (review, 11 Dec).
		let lastKnownIndex = -1;
		if (sameSession && previous) {
			for (let index = messages.length - 1; index >= 0; index--) {
				if (previous.ids.has(messages[index]._id)) {
					lastKnownIndex = index;
					break;
				}
			}
		}
		const firstNewIndex = !sameSession
			? messages.length
			: lastKnownIndex >= 0
				? lastKnownIndex + 1
				: previous?.count === 0
					? 0
					: // Nothing the reader had is left: not news, a new window.
						messages.length;
		const newRows = chatWasOpen ? messages.slice(firstNewIndex) : [];
		// The newest row that has something to read out wins; a redacted
		// or system row after a reply must not silence the reply.
		for (let index = newRows.length - 1; index >= 0; index--) {
			const arrived = newRows[index];
			if (isMyMessageMatrix(arrived.userId)) continue;
			// The main chat hides thread replies; the thread toast tells.
			if (isThreadsEnabled && arrived.threadRootEventId) continue;
			// The same name as on the message (ADR-002: never a login).
			const senderName = newMessageSenderName({
				sender: arrived,
				session: activeSession,
				viewerIsAsker: isAnnouncementViewerAsker,
				askerDeleted:
					activeSession.user?.deleted === true ||
					// Like the bubble's isDeletedGuest.
					Boolean(activeSession.user?.temporaryAccount?.deleted),
				translate
			});
			const text = newMessageAnnouncement(
				arrived,
				senderName,
				translate,
				announcementViewerIds
			);
			if (text) {
				setArrivalAnnouncement({
					id: arrived._id,
					text,
					message: arrived.message
				});
				break;
			}
		}
		// Frank (14.09.): a reader who is not writing gets carried to the
		// newest message; a reader who IS writing keeps their place and the
		// composer's arrow lights up instead.
		const composing = isComposerBusy(
			scrollContainerRef.current
				?.closest('.session')
				?.querySelector('.textarea__wrapper-send-message') ?? null,
			document.activeElement
		);

		if (initialScrollCompleted && isOwnMessage) {
			resetUnreadCount();
			scrollToEnd(0, true);
		} else {
			// if first unread message -> prepend element
			if (newMessages === 0 && !isScrolledToBottom) {
				const scrollContainer = scrollContainerRef.current;
				if (scrollContainer) {
					const firstUnreadItem = Array.from(
						scrollContainer.querySelectorAll('.messageItem')
					).pop() as HTMLElement | undefined;
					if (firstUnreadItem) {
						const lastReadDivider = document.createElement('div');
						lastReadDivider.innerHTML = translate(
							'session.divider.lastRead'
						);
						lastReadDivider.className =
							'messageItem__divider messageItem__divider--lastRead';
						firstUnreadItem.prepend(lastReadDivider);
					}
				}
			}

			const shouldFollow =
				initialScrollCompleted &&
				shouldFollowNewMessage({
					isOwnMessage,
					atBottom: isScrolledToBottom,
					isComposing: composing
				});
			if (shouldFollow) {
				resetUnreadCount();
				scrollToEnd(0, true);
			} else if (
				shouldClearAtBottomAfterSuppressedFollow({
					initialScrollCompleted,
					followed: shouldFollow,
					atBottom: isScrolledToBottom
				})
			) {
				// Review (CodeRabbit): appending a row fires no scroll event,
				// so the flag would still say "at the bottom" although the
				// newest message now sits below the fold. The composer-resize
				// observer reads that flag — a writer whose composer grows one
				// line would be scrolled to the newest message after all,
				// which is exactly what declining to follow avoided. Do not
				// clear during the first paint: the first remote message on
				// an empty timeline would then stop later arrivals following.
				setIsScrolledToBottom(false);
			}

			setNewMessages(
				unreadCountAfterArrival(
					messages.length,
					initMessageCount,
					initialScrollCompleted
				)
			);
		}
	}, [messages?.length]); // eslint-disable-line

	const lockedRowCount =
		messages?.filter((message) => message.isLocked).length ?? 0;
	const previousLockedRows = React.useRef({
		sessionId: activeSession.item.id,
		count: lockedRowCount
	});
	useEffect(() => {
		const previous = previousLockedRows.current;
		previousLockedRows.current = {
			sessionId: activeSession.item.id,
			count: lockedRowCount
		};
		if (previous.sessionId !== activeSession.item.id) {
			return;
		}
		const composing = isComposerBusy(
			scrollContainerRef.current
				?.closest('.session')
				?.querySelector('.textarea__wrapper-send-message') ?? null,
			document.activeElement
		);
		if (
			shouldFollowUnlockedRows({
				previousLocked: previous.count,
				locked: lockedRowCount,
				initialScrollCompleted,
				atBottom: isScrolledToBottom,
				isComposing: composing
			})
		) {
			resetUnreadCount();
			scrollToEnd(0, false);
		} else if (
			composing &&
			shouldClearAtBottomAfterSuppressedFollow({
				initialScrollCompleted,
				followed: false,
				atBottom: isScrolledToBottom
			}) &&
			lockedRowCount < previous.count
		) {
			// As for a new row: a growing composer must not scroll a writer.
			setIsScrolledToBottom(false);
		}
	}, [lockedRowCount, activeSession.item.id]); // eslint-disable-line

	// The row that says somebody is writing makes the chat longer, too.
	useEffect(() => {
		const composing = isComposerBusy(
			scrollContainerRef.current
				?.closest('.session')
				?.querySelector('.textarea__wrapper-send-message') ?? null,
			document.activeElement
		);
		if (
			shouldShowInlineTypingIndicator &&
			initialScrollCompleted &&
			isScrolledToBottom &&
			!composing
		) {
			scrollToEnd(0, false);
		}
	}, [shouldShowInlineTypingIndicator]); // eslint-disable-line

	useEffect(() => {
		if (!isScrolledToBottom) {
			return;
		}
		// …unless the reader is writing: then the badge on the composer's
		// arrow is the only signal they get (Frank, 14.09.).
		const composing = isComposerBusy(
			scrollContainerRef.current
				?.closest('.session')
				?.querySelector('.textarea__wrapper-send-message') ?? null,
			document.activeElement
		);
		if (!composing) {
			resetUnreadCount();
		}
	}, [isScrolledToBottom]); // eslint-disable-line

	const getPlaceholder = () =>
		translate(
			composerPlaceholderKey({
				activeSession,
				isAsker: hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData),
				isConsultant: hasUserAuthority(
					AUTHORITIES.CONSULTANT_DEFAULT,
					userData
				)
			})
		);

	/* eslint-disable */
	const loadEarlierMessagesAfterScroll = useDebouncedCallback(() => {
		if (initialScrollCompleted) loadEarlierMessages();
	}, 100);
	/* eslint-enable */

	// Only the reader leaves the end, by scrolling up. Everything else that puts
	// the end further away is no movement of theirs: a row that opens, older
	// messages above, somebody who starts writing, a composer resize (T41).
	// Rows above that get shorter lower `scrollTop` too, but also the height.
	const lastScroll = useRef({ top: 0, height: 0 });
	const trackReader = (timeline: HTMLElement) => {
		const { scrollTop, scrollHeight } = timeline;
		const { top, height } = lastScroll.current;
		lastScroll.current = { top: scrollTop, height: scrollHeight };
		if (isTimelineAtBottom(timeline)) {
			setIsScrolledToBottom(true);
		} else if (scrollTop < top && scrollHeight >= height) {
			setIsScrolledToBottom(false);
		}
	};

	/**
	 * T41: the composer is absolutely positioned over the timeline and the
	 * timeline reserves its measured height at the bottom. When it grows —
	 * auto-grow while typing, the drag handle, an info bar — that reservation
	 * grows with it, which pushes the last message up and out of sight for a
	 * reader who was resting at the end. Follow the composer instead.
	 */
	const isScrolledToBottomRef = useRef(isScrolledToBottom);
	isScrolledToBottomRef.current = isScrolledToBottom;
	useEffect(() => {
		const container = scrollContainerRef.current;
		const dock = container
			?.closest('.session')
			?.querySelector<HTMLElement>('.messageSubmit__wrapper');
		if (!container || !dock || typeof ResizeObserver === 'undefined') {
			return undefined;
		}
		let previousHeight = dock.getBoundingClientRect().height;
		const observer = new ResizeObserver(() => {
			const height = dock.getBoundingClientRect().height;
			const grew = height > previousHeight;
			previousHeight = height;
			if (grew && isScrolledToBottomRef.current) {
				container.scrollTop = container.scrollHeight;
			}
		});
		observer.observe(dock);
		return () => observer.disconnect();
	}, [activeSession?.rid]); // eslint-disable-line
	// A bar appearing above the timeline (the header's appointment) shrinks it
	// without any scroll event: a reader at the newest message stays there.
	useEffect(() => {
		const container = scrollContainerRef.current;
		if (!container || typeof ResizeObserver === 'undefined') {
			return undefined;
		}
		let previousHeight = container.clientHeight;
		const observer = new ResizeObserver(() => {
			const height = container.clientHeight;
			const shrank = height < previousHeight;
			previousHeight = height;
			if (shrank && isScrolledToBottomRef.current) {
				container.scrollTop = container.scrollHeight;
			}
		});
		observer.observe(container);
		return () => observer.disconnect();
	}, [activeSession?.rid]); // eslint-disable-line

	const handleScrollToBottomButtonClick = () => {
		const scrollContainer = scrollContainerRef.current;
		if (newMessages > 0 && scrollContainer) {
			const sessionHeader =
				scrollContainer.parentElement?.getElementsByClassName(
					'sessionInfo'
				)[0] as HTMLElement | undefined;
			const messageItems = scrollContainer.querySelectorAll(
				'.messageItem:not(.messageItem--right)'
			);
			const firstUnreadItem = messageItems[
				messageItems.length - newMessages
			] as HTMLElement | undefined;

			if (firstUnreadItem && sessionHeader) {
				const firstUnreadItemOffet =
					firstUnreadItem.offsetTop - sessionHeader.offsetHeight;

				if (scrollContainer.scrollTop < firstUnreadItemOffet) {
					smoothScroll({
						duration: 1000,
						element: scrollContainer,
						to: firstUnreadItemOffet
					});
				} else {
					scrollToEnd(0, true);
				}
			} else {
				scrollToEnd(0, true);
			}
		} else {
			scrollToEnd(0, true);
		}
	};
	const handleMobileNavigateStepDownClick = () => {
		const scrollContainer = scrollContainerRef.current;
		if (!scrollContainer) {
			return;
		}
		smoothScroll({
			duration: 500,
			element: scrollContainer,
			to: Math.min(
				scrollContainer.scrollHeight,
				scrollContainer.scrollTop +
					Math.round(scrollContainer.clientHeight * 0.6)
			)
		});
	};

	const enableInitialScroll = () => {
		if (!initialScrollCompleted) {
			setInitialScrollCompleted(true);
			// Initial open should snap only the message container, without animated jumps.
			scrollToEnd(0, false);
			// Review (CodeRabbit): the first remote row can land before this
			// flag flips, and the arrival effect would leave an unread count
			// on a view that is about to jump to that message.
			resetUnreadCount();
		}
	};

	const isOnlyEnquiry = type === SESSION_LIST_TYPES.ENQUIRY;
	// cancels dragging automatically if user drags outside the
	// browser window (there is no build-in mechanic for that)
	const cancelDraggingOnOutsideWindow = () => {
		if (dragCancelRef.current) {
			clearTimeout(dragCancelRef.current);
		}

		dragCancelRef.current = setTimeout(() => {
			setIsDragging(false);
		}, 300);
	};

	const disableDraggingOnWindow = () => {
		setIsDragging(false);
		window.ondrag = undefined;
	};

	const onDragEnter = () => setDragOverDropArea(true);
	const onDragLeave = () => setDragOverDropArea(false);

	const onFileDragged = (file: File) => {
		setDraggedFile(file);
		onDragLeave();
	};

	// "Sending message failed" notifications (Figma 7086-57415): a send that
	// never reached the server surfaces a card at the bottom of the timeline.
	// They are cleared once a later send succeeds. A user-triggered retry is
	// routed through the same composer send pipeline and never loops by itself.
	const [failedSends, setFailedSends] = useState<FailedSend[]>([]);
	const failedSendSequenceRef = useRef(0);
	const activeSessionIdentity = `${activeSession?.rid || 'no-room'}:${
		activeSession?.item?.id || 'no-session'
	}`;
	const activeSessionIdentityRef = useRef(activeSessionIdentity);
	activeSessionIdentityRef.current = activeSessionIdentity;
	const scheduleMessageRefresh = useDelayedSessionRefresh(
		activeSessionIdentity,
		props.refreshMessages
	);
	const [retryRequest, setRetryRequest] = useState<{
		requestId: string;
		failedSendId: string;
		message: string;
		threadRootId?: string | null;
		sessionIdentity: string;
		transportMessage: string;
		isAside: boolean;
		replyToEventId?: string | null;
		mentionedUserIds: string[];
		targetRoomId?: string | null;
		feedbackMailIntent?: boolean;
	} | null>(null);
	// Read the live retry request inside the (non-memoised) success handler,
	// which the composer may invoke from a closure captured a render earlier.
	const retryRequestRef = useRef(retryRequest);
	retryRequestRef.current = retryRequest;
	const handleSendError = useCallback(
		(
			message: string,
			ts: number,
			retryOfId?: string,
			threadRootId?: string | null,
			sessionIdentity?: string,
			transportMessage = message,
			isAside = false,
			replyToEventId?: string | null,
			mentionedUserIds: string[] = [],
			targetRoomId: string | null = null,
			feedbackMailIntent = false
		) => {
			if (
				sessionIdentity &&
				sessionIdentity !== activeSessionIdentityRef.current
			) {
				return;
			}
			failedSendSequenceRef.current += 1;
			const nextFailureId = `send-failed-${ts}-${failedSendSequenceRef.current}`;
			setFailedSends((previous) => {
				if (retryOfId) {
					const retryTargetExists = previous.some(
						(failed) => failed.id === retryOfId
					);
					if (retryTargetExists) {
						return previous.map((failed) =>
							failed.id === retryOfId
								? {
										...failed,
										message,
										ts,
										transportMessage,
										isAside,
										replyToEventId,
										mentionedUserIds,
										targetRoomId,
										feedbackMailIntent
									}
								: failed
						);
					}
				}
				return [
					...previous,
					{
						id: nextFailureId,
						message,
						ts,
						threadRootId: threadRootId || null,
						transportMessage,
						isAside,
						replyToEventId: replyToEventId || null,
						mentionedUserIds,
						targetRoomId: targetRoomId || null,
						feedbackMailIntent
					}
				];
			});
		},
		[]
	);
	const handleRetryFailedSend = useCallback(
		(failedSendId: string) => {
			if (isRejectedSession) return;
			setRetryRequest((current) => {
				if (current) {
					return current;
				}
				const failed = failedSends.find(
					(entry) => entry.id === failedSendId
				);
				return failed
					? {
							requestId: `retry-${failedSendId}-${Date.now()}`,
							failedSendId,
							message: failed.message,
							threadRootId: failed.threadRootId || null,
							sessionIdentity: activeSessionIdentityRef.current,
							transportMessage: failed.transportMessage,
							isAside: failed.isAside,
							replyToEventId: failed.replyToEventId || null,
							mentionedUserIds: failed.mentionedUserIds,
							targetRoomId: failed.targetRoomId || null,
							feedbackMailIntent: failed.feedbackMailIntent
						}
					: null;
			});
		},
		[failedSends, isRejectedSession]
	);
	const handleRetrySettled = useCallback(
		(requestId: string, sessionIdentity: string) => {
			if (sessionIdentity !== activeSessionIdentityRef.current) {
				return;
			}
			setRetryRequest((current) =>
				current?.requestId === requestId ? null : current
			);
		},
		[]
	);
	const handleComposerSendError = useCallback(
		(
			message: string,
			ts: number,
			retryOfId?: string,
			threadRootId?: string | null,
			transportMessage?: string,
			isAside?: boolean,
			replyToEventId?: string | null,
			mentionedUserIds?: string[],
			targetRoomId?: string | null,
			feedbackMailIntent?: boolean
		) =>
			handleSendError(
				message,
				ts,
				retryOfId,
				threadRootId,
				activeSessionIdentity,
				transportMessage,
				isAside,
				replyToEventId,
				mentionedUserIds,
				targetRoomId ?? null,
				feedbackMailIntent
			),
		[activeSessionIdentity, handleSendError]
	);
	const handleComposerRetrySettled = useCallback(
		(requestId: string) =>
			handleRetrySettled(requestId, activeSessionIdentity),
		[activeSessionIdentity, handleRetrySettled]
	);

	const mainFailedSends = failedSends.filter((failed) =>
		failedSendBelongsTo(failed, {
			kind: 'main',
			clientRoomId: resolvedMatrixRoomId
		})
	);
	// The card is added below the newest message: bring it into view like any
	// own message (the side panels do this in `useTimelineFollow`).
	const mainFailedSendCount = mainFailedSends.length;
	const previousMainFailedSendCount = useRef(0);
	useEffect(() => {
		if (mainFailedSendCount > previousMainFailedSendCount.current) {
			scrollToEnd(0, true);
		}
		previousMainFailedSendCount.current = mainFailedSendCount;
	}, [mainFailedSendCount]);

	// Drop stale failure cards when the conversation changes.
	useEffect(() => {
		setFailedSends([]);
		setRetryRequest(null);
	}, [activeSessionIdentity]);

	const handleMessageSendSuccess = (
		sessionIdentity = activeSessionIdentity
	) => {
		if (sessionIdentity !== activeSessionIdentityRef.current) {
			return;
		}
		setDraggedFile(null);
		// A retry that succeeded resolves only its own card; a fresh successful
		// send must leave any other preserved failure cards intact — each holds
		// the sole copy of an un-sent message the user may still want to retry.
		const resolvedRetry = retryRequestRef.current;
		if (resolvedRetry) {
			setFailedSends((previous) =>
				previous.filter(
					(failed) => failed.id !== resolvedRetry.failedSendId
				)
			);
		}
		setRetryRequest(null);

		scheduleMessageRefresh(sessionIdentity);
	};

	// Route writer (B2 / T24): opening a channel PUSHES a history entry
	// (browser Back closes the panel), switching REPLACES it, closing
	// removes the param. The last open channel is remembered per session.
	const locationRef = useRef(location);
	locationRef.current = location;
	const sessionIdForChannelMemory = activeSession.item?.id;
	const sessionIdRef = useRef(sessionIdForChannelMemory);
	sessionIdRef.current = sessionIdForChannelMemory;
	const setChannelRoute = useCallback(
		(channel: SessionChannel | null, mode: 'push' | 'replace') => {
			const current = locationRef.current;
			const search = withChannel(current.search, channel);
			writeLastChannel(
				safeChannelStorage(),
				sessionIdForChannelMemory,
				channel
			);
			if (search === (current.search || '')) {
				return;
			}
			navigate(
				{ pathname: current.pathname, search },
				{ replace: mode === 'replace' }
			);
		},
		[navigate, sessionIdForChannelMemory]
	);
	// Review v6: a pick from the FAB hands focus to the panel header's
	// channel button (the FAB unmounts with the pick).
	const [focusPanelHeader, setFocusPanelHeader] = useState(false);
	const openChannel = useCallback(
		(channel: SessionChannel, source: 'fab' | 'header' = 'header') => {
			setFocusPanelHeader(source === 'fab');
			setChannelRoute(channel, routeChannel ? 'replace' : 'push');
		},
		[setChannelRoute, routeChannel]
	);
	const closeChannel = useCallback(() => {
		setFocusPanelHeader(false);
		setChannelRoute(null, 'replace');
	}, [setChannelRoute]);
	const selectChannelFromHeader = useCallback(
		(id: string) => openChannel(channelFromId(id), 'header'),
		[openChannel]
	);
	const selectChannelFromFab = useCallback(
		(id: string) => openChannel(channelFromId(id), 'fab'),
		[openChannel]
	);

	// Opens a thread in the side room and, per-thread unread (#435), marks
	// it read up to its current last reply. Every way of opening a thread
	// goes through here, so the unread dot cannot outlive the open.
	const openThreadByRootId = useCallback(
		(rootId: string, opener?: HTMLElement) => {
			rememberThreadOpener(rootId, opener);
			openChannel({ kind: 'thread', rootId }, 'header');
			const summary = threadSummariesRaw.get(rootId);
			if (resolvedMatrixRoomId && summary) {
				markThreadRead(
					resolvedMatrixRoomId,
					rootId,
					summary.lastReplyTs
				);
				setThreadReadVersion((version) => version + 1);
			}
		},
		[
			threadSummariesRaw,
			resolvedMatrixRoomId,
			openChannel,
			rememberThreadOpener
		]
	);

	const handleOpenThread = useCallback(
		(message: MessageItem, opener?: HTMLElement) =>
			openThreadByRootId(message._id, opener),
		[openThreadByRootId]
	);

	const handleCloseThread = useCallback(() => {
		closeChannel();
	}, [closeChannel]);

	// ------------------------------------------------------------------
	// B2: side channels (supervision side room + native threads) — the
	// stage composition (`chatStage/__storybook__/ConsultantSessionStage`)
	// wired to real data. One `SidePanel` for both, one URL param as truth.
	// ------------------------------------------------------------------
	const supervisionMessages = props.supervisionMessages;
	// Consultants and supervisors only — an asker is never a member of the
	// side room and never gets the supervision channel, whatever the props
	// say (checklist 9: wiring rule, no component guard).
	const isSupervisionPanelViewer =
		isConsultantUser &&
		!isAskerUser &&
		!activeSession.isGroup &&
		!isEmbeddedNotificationsView;
	const hasSupervisionSideRoom =
		isSupervisionPanelViewer && !!supervisionRoomId;
	// FE#2974: the ended supervisions of the case stay readable for the
	// counsellor, beside a running one or without any.
	const supervisionHistory = useSupervisionHistory({
		sessionId: isSupervisionPanelViewer
			? supervisionLookupSessionId
			: undefined,
		open: routeChannel?.kind === 'supervision-history',
		revision: `${supervisionRoomId ?? ''}:${sessionSupervisorsRevision}`
	});
	const hasSupervisionHistory =
		isSupervisionPanelViewer && supervisionHistory.available;
	// Teamberatung: the SAME viewer rule as supervision — consultants, never
	// an asker, never a group, never the embedded notifications view — plus a
	// resolved room id. `SessionStream` only resolves that id for consultants
	// of the enquiry's agency, so this is a second lock on the same door.
	const teamRoomId = props.teamRoomId;
	const teamMessages = props.teamMessages;
	const hasTeamSideRoom = isSupervisionPanelViewer && !!teamRoomId;
	// #1472: the notice covers the panel, so nothing in it counts as seen.
	const isTakenByColleague = isEnquiryTakenByColleague(
		type,
		activeSession,
		userData?.userId
	);
	// Creation is initiated by the list/deep-link contract, which first resolves
	// the POST and then supplies this id. Do not expose an in-stage channel item
	// until it can resolve to a real room, except for an eligible enquiry where
	// selecting the item is what initiates that POST.
	// Frank (01.12.): an archived Teamberatung without any message is not
	// offered at all — only real correspondence earns the entry.
	const canOpenTeamSideRoom =
		isSupervisionPanelViewer &&
		(hasTeamSideRoom || props.teamDiscussionAvailable === true) &&
		isTeamRoomListed({
			status: props.teamDiscussionStatus,
			knownEmpty: props.teamDiscussionKnownEmpty === true
		});
	// A stale/unauthorised `?channel=team` route must not leave a panel that
	// can fall back to another room. Consume it only after lookup settles.
	useEffect(() => {
		if (
			routeChannel?.kind === 'team' &&
			props.teamDiscussionResolved &&
			!props.teamDiscussionError &&
			!hasTeamSideRoom
		) {
			closeChannel();
		}
	}, [
		closeChannel,
		hasTeamSideRoom,
		props.teamDiscussionError,
		props.teamDiscussionResolved,
		routeChannel?.kind
	]);

	// ONE breakpoint source for the phone layout (checklist 5): the app's
	// `fromL` (900 px) = `STAGE_LAYOUT.DESKTOP_MIN_WIDTH`.
	const { fromL, untilXS } = useResponsive();
	/* At a larger personal text size the floating recovery notice keeps its
	   344 px width and grows upwards over the conversation (400 px tall at
	   150 %), so it joins the timeline as it does in a narrow chat. */
	const personalDisplay = usePersonalDisplay();
	const enlargedText =
		personalDisplay.available && personalDisplay.preferences.textSize > 100;
	const isPhoneLayout = useFrozenPhoneLayout(!fromL);
	// The panel the URL asks for, resolved against what exists. A thread
	// whose root is not in the loaded history keeps the main chat open
	// while its authorized history is loading.
	const openAddonPanel = useOpenAddonPanel(
		location.search,
		{
			agencyId: activeSession.item?.agencyId,
			sessionId: activeSession.item?.id
		},
		isConsultantUser ? 'consultant' : 'asker'
	);
	const openPanel: ChatStageOpenPanel =
		routeChannel?.kind === 'supervision'
			? hasSupervisionSideRoom
				? 'supervision'
				: null
			: routeChannel?.kind === 'supervision-history'
				? hasSupervisionHistory
					? 'supervision-history'
					: null
				: routeChannel?.kind === 'team'
					? hasTeamSideRoom
						? 'team'
						: null
					: activeThreadRootId && activeThreadRootMessage
						? 'thread'
						: openAddonPanel
							? 'addon'
							: null;
	const sideTypingRoomId =
		openPanel === 'supervision'
			? supervisionRoomId
			: openPanel === 'team' && props.teamDiscussionStatus === 'OPEN'
				? teamRoomId
				: null;
	const handleSideRoomTyping = useMatrixTyping(sideTypingRoomId);
	const shownChannelId =
		openPanel === 'supervision'
			? channelId({ kind: 'supervision' })
			: openPanel === 'team' || openPanel === 'supervision-history'
				? channelId({ kind: openPanel })
				: openPanel === 'thread' && activeThreadRootId
					? activeThreadRootId
					: undefined;
	// The list column snaps to the rail for the pane that is REALLY open
	// (review D-4) — report the resolved pane, clear it on unmount.
	const reportChatStagePanel = useReportChatStagePanel();
	useEffect(() => {
		reportChatStagePanel(openPanel);
		reportShownChannel(
			openPanel === 'thread' && activeThreadRootId
				? { kind: 'thread', rootId: activeThreadRootId }
				: openPanel && openPanel !== 'addon' && openPanel !== 'thread'
					? { kind: openPanel }
					: null
		);
		return () => {
			reportChatStagePanel(null);
			reportShownChannel(null);
		};
	}, [activeThreadRootId, openPanel, reportChatStagePanel]);

	// `?at=<eventId>` (review D-6): once the bubble is in the DOM — main
	// chat or the open pane — scroll it into view and consume the param
	// (`replace`, the channel stays). Best effort: an event that is not in
	// the loaded history is simply left alone, no error; a later timeline
	// change retries until the param is gone.
	const consumedAtRef = useRef<string | null>(null);
	useEffect(() => {
		if (!routeAt || consumedAtRef.current === routeAt) {
			return;
		}
		const card =
			scrollContainerRef.current?.closest<HTMLElement>('.session') ??
			null;
		const scope: ParentNode = card ?? document;
		const target = Array.from(
			scope.querySelectorAll<HTMLElement>('[data-message-id]')
		).find((element) => element.dataset.messageId === routeAt);
		if (!target) {
			return;
		}
		consumedAtRef.current = routeAt;
		target.scrollIntoView?.({ block: 'center' });
		const current = locationRef.current;
		navigate(
			{
				pathname: current.pathname,
				search: stripAtParam(current.search)
			},
			{ replace: true }
		);
		// The message lists and openPanel are the retry triggers:
		// they change when the bubble may have appeared.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		routeAt,
		messages,
		supervisionMessages,
		supervisionHistory.messages,
		openPanel,
		navigate
	]);

	// No param on entry: reopen the last channel of this session; a
	// remembered close stays closed; nothing remembered → the side room
	// auto-opens once (today's behaviour), never for askers. Entering WITH
	// a param (deep link) settles the session at once, so browser Back
	// lands on the closed main chat instead of re-opening (review D-3).
	// The decision itself is pure: `decideAutoOpen` (channelRoute.ts).
	const autoOpenedForSessionRef = useRef<string | number | null>(null);
	// Practice (FE#1622): the tour teaches opening the team discussion; a panel
	// opening by itself would remove the button its step points at.
	const isPracticing = usePracticeActive();
	const addonPanelRequested = parseAddonPanel(location.search) !== null;
	useEffect(() => {
		const sessionId = activeSession.item?.id;
		if (!sessionId || !isSupervisionPanelViewer) {
			return;
		}
		const remembered = readLastChannel(safeChannelStorage(), sessionId);
		// Do not pick supervision while a first-visit enquiry is still checking
		// whether its existing team room should take precedence.
		if (
			activeSession.isEnquiry &&
			!props.teamDiscussionResolved &&
			!routeChannel &&
			!addonPanelRequested &&
			remembered === undefined &&
			!isPracticing
		) {
			return;
		}
		const decision = decideAutoOpen({
			routeChannel,
			alreadySettled: autoOpenedForSessionRef.current === sessionId,
			remembered,
			loadedRootIds: messages
				? messages.map((message) => message._id)
				: null,
			hasSupervisionSideRoom,
			hasTeamSideRoom,
			teamDiscussionResolved: props.teamDiscussionResolved,
			// A switched-off (CLOSED) team chat never opens by itself.
			canStartTeamDiscussion:
				Boolean(activeSession.isEnquiry) &&
				hasTeamSideRoom &&
				props.teamDiscussionStatus !== 'CLOSED' &&
				!isPracticing,
			addonPanelRequested
		});
		if (decision.settle) {
			autoOpenedForSessionRef.current = sessionId;
		}
		// Practice (FE#2545): the Supervision tour teaches opening the side
		// room from the list row; the standing supervisor the accept brings
		// must not open it by itself (the replace would also race the
		// accept's redirect). A new supervisor message still opens it below.
		const keepClosedForPractice =
			isPracticing &&
			decision.open?.kind === 'supervision' &&
			getPracticeSnapshot().session?.tourId ===
				PRACTICE_SUPERVISION_TOUR_ID;
		if (decision.open && !keepClosedForPractice) {
			setChannelRoute(decision.open, 'replace');
		}
	}, [
		activeSession.item?.id,
		routeChannel,
		isSupervisionPanelViewer,
		hasSupervisionSideRoom,
		hasTeamSideRoom,
		props.teamDiscussionResolved,
		props.teamDiscussionStatus,
		activeSession.isEnquiry,
		canOpenTeamSideRoom,
		isPracticing,
		messages,
		setChannelRoute,
		addonPanelRequested
	]);

	// Unread side-room messages: foreign items newer than the last time the
	// supervision channel was on screen; 0 while it is.
	const [supervisionSeenAt, setSupervisionSeenAt] = useState(0);
	useEffect(() => {
		if (hasSupervisionSideRoom && !isTakenByColleague) {
			setSupervisionSeenAt(Date.now());
		}
	}, [hasSupervisionSideRoom, activeSession.item?.id, isTakenByColleague]);
	useEffect(() => {
		if (openPanel === 'supervision' && !isTakenByColleague) {
			setSupervisionSeenAt(Date.now());
			if (supervisionRoomId) {
				void chatTransportService.markRoomAsRead(supervisionRoomId);
			}
		}
	}, [openPanel, supervisionMessages, supervisionRoomId, isTakenByColleague]);
	const supervisionUnreadCount = useMemo(
		() =>
			countUnreadSideRoomMessages(
				supervisionMessages,
				{
					status:
						openPanel === 'supervision' ? 'expanded' : 'collapsed',
					lastExpandedAt: supervisionSeenAt
				},
				isMyMessageMatrix
			),
		[supervisionMessages, openPanel, supervisionSeenAt, isMyMessageMatrix]
	);

	// The same three steps for the team room — one counter each, so an
	// unread badge on one channel never silences the other.
	const [teamSeenAt, setTeamSeenAt] = useState(0);
	useEffect(() => {
		setTeamSeenAt(0);
	}, [activeSession.item?.id]);
	useEffect(() => {
		if (hasTeamSideRoom && !isTakenByColleague) {
			setTeamSeenAt(Date.now());
		}
	}, [hasTeamSideRoom, activeSession.item?.id, isTakenByColleague]);
	useEffect(() => {
		if (openPanel === 'team' && !isTakenByColleague) {
			setTeamSeenAt(Date.now());
			if (teamRoomId) {
				void chatTransportService.markRoomAsRead(teamRoomId);
			}
		}
	}, [openPanel, teamMessages, teamRoomId, isTakenByColleague]);
	const teamUnreadCount = useMemo(
		() =>
			countUnreadSideRoomMessages(
				teamMessages,
				{
					status: openPanel === 'team' ? 'expanded' : 'collapsed',
					lastExpandedAt: teamSeenAt
				},
				isMyMessageMatrix
			),
		[teamMessages, openPanel, teamSeenAt, isMyMessageMatrix]
	);

	// FE#2491: the team chat is switched on and off like supervision —
	// "Weitere Funktionen" carries the switch, the header the indication. One
	// state, read by every entry point. Switchable on an open enquiry, and in
	// an accepted case only with "Team-Chat nach Annahme" on (the stream
	// hands the switch over only then); otherwise accepted cases keep the
	// read-only archive (ADR-016).
	const teamChatState = resolveEnquiryTeamChatState({
		eligible:
			canOpenTeamSideRoom &&
			!isRejectedSession &&
			!!props.onSwitchTeamDiscussionOn,
		resolved: props.teamDiscussionResolved === true,
		hasRoom: hasTeamSideRoom,
		status: props.teamDiscussionStatus
	});
	const openTeamChat = useCallback(
		() => selectChannelFromFab(channelId({ kind: 'team' })),
		[selectChannelFromFab]
	);
	const onSwitchTeamDiscussionOn = props.onSwitchTeamDiscussionOn;
	const switchTeamChatOn = useCallback(async () => {
		// No room yet: opening the team route creates it (the long-standing
		// enquiry contract). CLOSED: only this explicit POST reopens it.
		if (props.teamDiscussionStatus === 'CLOSED') {
			const requestedSessionId = sessionIdForChannelMemory;
			try {
				await onSwitchTeamDiscussionOn?.();
			} catch {
				return;
			}
			// The user left this case while it reopened: never route the next
			// case to its team chat (that could create a room there).
			if (sessionIdRef.current !== requestedSessionId) return;
		}
		openTeamChat();
	}, [
		onSwitchTeamDiscussionOn,
		openTeamChat,
		props.teamDiscussionStatus,
		sessionIdForChannelMemory
	]);
	const onSwitchTeamDiscussionOff = props.onSwitchTeamDiscussionOff;
	const switchTeamChatOff = useCallback(async () => {
		try {
			await onSwitchTeamDiscussionOff?.();
		} catch {
			// The stream shows the error; the state stays OPEN.
		}
	}, [onSwitchTeamDiscussionOff]);

	// New side-room message from someone else while no panel is open:
	// desktop re-opens the supervision channel (auto re-open); the phone
	// only lets the FAB show the unread badge. History arriving on
	// hydration is not "new" — the first list seeds the known ids.
	const knownSideRoomIdsRef = useRef<Set<string> | null>(null);
	useEffect(() => {
		if (!hasSupervisionSideRoom) {
			knownSideRoomIdsRef.current = null;
			return;
		}
		const list = supervisionMessages || [];
		if (knownSideRoomIdsRef.current === null) {
			knownSideRoomIdsRef.current = new Set(list.map((m) => m._id));
			return;
		}
		const unseen = findUnseenMessages(list, knownSideRoomIdsRef.current);
		if (unseen.length === 0) {
			return;
		}
		unseen.forEach((m) => knownSideRoomIdsRef.current?.add(m._id));
		const fresh = unseen.filter(
			(m) =>
				Number(m.messageTime) > supervisionSeenAt &&
				!isMyMessageMatrix(m.userId)
		);
		if (fresh.length === 0 || openPanel !== null || isPhoneLayout) {
			return;
		}
		setChannelRoute({ kind: 'supervision' }, 'replace');
		// supervisionSeenAt / openPanel are read, not reacted to: a change of
		// them must not re-run the new-message detection.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		supervisionMessages,
		hasSupervisionSideRoom,
		isMyMessageMatrix,
		isPhoneLayout,
		setChannelRoute
	]);

	// Counterpart: the supervisor for the consultant (list DTO display name,
	// else the username from the supervisors call); the responsible
	// consultant for the supervisor (marker counsellorDisplayName, else the
	// list DTO name, else the by-id lookup).
	const supervisionCounterpartName = useMemo(() => {
		if (isSupervisor) {
			const resolved =
				resolvedCounterpartConsultant?.id === counterpartConsultantId
					? resolvedCounterpartConsultant.name
					: null;
			return pickSupervisionCounterpartName({
				role: 'supervisor',
				counsellorDisplayName: markerCounsellorDisplayName,
				consultant: pickDisplayOrUsername(activeSession.consultant)
					? activeSession.consultant
					: resolved,
				fallback: translate('sessionList.user.consultantUnknown')
			});
		}
		return pickSupervisionCounterpartName({
			role: 'consultant',
			supervisorDisplayNames: getSupervisorDisplayNames(activeSession),
			supervisorUsernames,
			fallback: translate('supervision.panel.title')
		});
	}, [
		activeSession,
		isSupervisor,
		supervisorUsernames,
		resolvedCounterpartConsultant,
		counterpartConsultantId,
		markerCounsellorDisplayName,
		translate
	]);

	// The name the chat header shows: the asker's alias, not the login (#2387).
	const clientDisplayName =
		resolvePersonName(getContact(activeSession)) ||
		translate('sessionList.user.consultantUnknown');

	// Teamberatung words (Frank, 09.09.). The i18n catalogue is on a drift
	// budget of 0, so the German originals travel with the call through the
	// copy map and `translate(key, fallback)` — no locale file is touched.
	const teamText = teamCopy(translate);
	const teamChannelTitle = teamText('chatStage.panel.team.title');

	// T20: the newest message of a channel — orders the menu, feeds the
	// "Author: text…" preview.
	const lastMessageOf = useCallback((list: MessageItem[] | undefined) => {
		const last = list?.[list.length - 1];
		if (!last) {
			return undefined;
		}
		return {
			author: last.displayName || last.username || '',
			text: toMessagePreviewText(last.message),
			ts: Number(last.messageTime)
		};
	}, []);

	// Secondary channels of this session — the supervision side room (for
	// consultants and supervisors only) and every native thread
	// (`computeThreadSummaries`: root creation ts, last reply author/text).
	const secondaryChannels = useMemo<SecondaryChannel[]>(() => {
		const threads: SecondaryChannel[] = isThreadsEnabled
			? Array.from(threadSummariesRaw.values()).map((summary) => {
					const root = (messages || []).find(
						(message) => message._id === summary.rootId
					);
					const topic = summary.rootPreview
						? `${summary.rootPreview.slice(0, 28)}…`
						: translate('chatStage.panel.thread.title');
					return {
						id: summary.rootId,
						kind: 'thread' as const,
						label: resolveChannelLabel(
							{
								kind: 'thread',
								topic,
								person: root?.displayName || root?.username
							},
							'person'
						),
						unread:
							threadUnreadByRoot.get(summary.rootId) === true
								? 1
								: 0,
						createdTs: root ? Number(root.messageTime) : undefined,
						lastMessage: summary.lastReplyTs
							? {
									author: summary.lastReplyAuthor,
									text: summary.lastReplyPreview,
									ts: summary.lastReplyTs
								}
							: undefined
					};
				})
			: [];
		const sideRooms: SecondaryChannel[] = [];
		if (hasSupervisionSideRoom) {
			sideRooms.push({
				id: channelId({ kind: 'supervision' }),
				kind: 'supervision' as const,
				label: resolveChannelLabel(
					{
						kind: 'supervision',
						topic: translate('supervision.panel.title'),
						person: supervisionCounterpartName
					},
					'person'
				),
				unread: supervisionUnreadCount,
				lastMessage: lastMessageOf(supervisionMessages)
			});
		}
		if (canOpenTeamSideRoom) {
			// The team room has no single counterpart — it is the team. So
			// the label is the topic word, not a person (the same
			// `resolveChannelLabel` seam, the other mode).
			sideRooms.push({
				id: channelId({ kind: 'team' }),
				kind: 'team' as const,
				label: resolveChannelLabel(
					{ kind: 'team', topic: teamChannelTitle },
					'topic'
				),
				unread: teamUnreadCount,
				lastMessage: lastMessageOf(teamMessages)
			});
		}
		if (hasSupervisionHistory) {
			sideRooms.push({
				id: channelId({ kind: 'supervision-history' }),
				kind: 'supervision-history' as const,
				label: translate('supervision.history.title'),
				lastMessage: lastMessageOf(supervisionHistory.messages)
			});
		}
		return [...threads, ...sideRooms];
	}, [
		isThreadsEnabled,
		threadSummariesRaw,
		messages,
		threadUnreadByRoot,
		hasSupervisionSideRoom,
		supervisionCounterpartName,
		supervisionUnreadCount,
		supervisionMessages,
		canOpenTeamSideRoom,
		teamChannelTitle,
		teamUnreadCount,
		teamMessages,
		hasSupervisionHistory,
		supervisionHistory.messages,
		lastMessageOf,
		translate
	]);
	// Channels not on screen — the desktop FAB (while no panel is open)
	// offers these; the panel header's menu lists all of them (T15).
	const mainSwitcherChannels = useMemo(
		() =>
			secondaryChannels.filter(
				(channel) =>
					channel.kind !== 'team' ||
					(Boolean(activeSession.isEnquiry) &&
						type !== SESSION_LIST_TYPES.ENQUIRY &&
						(hasTeamSideRoom ||
							!props.teamDiscussionResolved ||
							props.teamDiscussionError))
			),
		[
			secondaryChannels,
			activeSession.isEnquiry,
			type,
			hasTeamSideRoom,
			props.teamDiscussionResolved,
			props.teamDiscussionError
		]
	);
	const otherChannels = useMemo(
		() =>
			mainSwitcherChannels.filter(
				(channel) => channel.id !== shownChannelId
			),
		[mainSwitcherChannels, shownChannelId]
	);

	// Room participants for the panel headers (the same avatar stack the
	// session header renders, `headerParticipants.ts`).
	// ADR-002 silent membership: the rooms list every counsellor of the
	// agency; the panels show only the asker, the assigned consultant and
	// the active supervisors (thread = main room) or the counterpart and me
	// (supervision room). Silent members never appear, "+N" counts only
	// visible people (`visibleParticipants.ts`).
	const supervisionMarker = activeSession.item?.supervision;
	const stackParticipantsOf = useCallback(
		(
			roomId: string | null | undefined,
			mode: 'session' | 'supervision' | 'team'
		): StackParticipant[] => {
			const client = matrixClientService?.getClient?.();
			const room = roomId ? client?.getRoom?.(roomId) : null;
			if (!room) {
				return [];
			}
			const lastActivity = seedLastActivity(
				room.getLiveTimeline?.()?.getEvents?.() ?? []
			);
			const members = toStackParticipants(
				room.getJoinedMembers?.() ?? [],
				lastActivity,
				{
					askerMatrixUserId: activeSession.item?.askerMatrixUserId,
					askerDisplayName: clientDisplayName,
					// The username names the animal, as in the header (#2346).
					askerUsername:
						activeSession.user?.username ||
						(isAskerUser ? userData?.userName : undefined),
					isSystemUser: isTechnicalMatrixUser,
					isGroup: Boolean(activeSession.isGroup),
					moderatorIds: activeSession.item?.moderators
				}
			);
			return filterVisibleParticipants(
				members,
				buildVisibleParticipantRules({
					mode,
					isGroup: activeSession.isGroup,
					marker: supervisionMarker,
					supervisors: sessionSupervisors,
					selfIsSupervisor: isSupervisor,
					askerIds: [
						activeSession.item?.askerMatrixUserId,
						activeSession.user?.username
					],
					consultant: activeSession.consultant,
					consultantMatrixUserId:
						activeSession.item?.consultantMatrixUserId,
					self: {
						ids: [
							userData?.userName,
							userData?.userId,
							client?.getUserId?.(),
							getCurrentMatrixUserId()
						],
						displayName: userData?.displayName || undefined
					}
				})
			);
		},
		[
			matrixClientService,
			activeSession.item?.askerMatrixUserId,
			activeSession.item?.consultantMatrixUserId,
			activeSession.user?.username,
			activeSession.consultant,
			activeSession.isGroup,
			activeSession.item?.moderators,
			supervisionMarker,
			sessionSupervisors,
			isSupervisor,
			isAskerUser,
			userData,
			clientDisplayName
		]
	);
	const threadParticipants = useMemo(
		() => stackParticipantsOf(resolvedMatrixRoomId, 'session'),
		// messages: re-read the room members whenever the timeline changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[stackParticipantsOf, resolvedMatrixRoomId, messages]
	);
	const supervisionRoomParticipants = useMemo(
		() => stackParticipantsOf(supervisionRoomId, 'supervision'),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			stackParticipantsOf,
			supervisionRoomId,
			supervisionMessages,
			supervisionRoomUsers
		]
	);
	// FE#2344: the side room's people — name, role and avatar — resolved once
	// for the header and the side-room messages, so both show each person the
	// same way (`supervisionPeople.ts`).
	const supervisionPeopleConsultant = useMemo(
		() => ({
			id: activeSession.consultant?.id,
			matrixUserId: activeSession.item?.consultantMatrixUserId,
			internalName: markerCounsellorDisplayName,
			identity: activeSession.consultant
		}),
		[
			activeSession.consultant,
			activeSession.item?.consultantMatrixUserId,
			markerCounsellorDisplayName
		]
	);
	const supervisionPeopleSelf = useMemo(
		() => ({ userId: userData?.userId, identity: userData }),
		[userData]
	);
	const supervisionPeople = useSupervisionPeople({
		enabled: hasSupervisionSideRoom,
		agencyId: activeSession.item?.agencyId,
		consultant: supervisionPeopleConsultant,
		supervisors: sessionSupervisors,
		marker: supervisionMarker,
		self: supervisionPeopleSelf
	});
	// FE#2974: the ended supervisions name their people the same way.
	const supervisionHistoryAuthors = useMemo(
		() =>
			Array.from(
				new Set(
					supervisionHistory.messages.flatMap(
						({ userId, callLifecycle: call }) => [
							userId,
							call?.actorUserId,
							...(call?.participants ?? []).map(
								(participant) => participant.userId
							)
						]
					)
				)
			).filter(
				(userId): userId is string =>
					Boolean(userId) && !isMyMessageMatrix(userId)
			),
		[supervisionHistory.messages, isMyMessageMatrix]
	);
	const supervisionHistoryPeople = useSupervisionPeople({
		enabled: hasSupervisionHistory && openPanel === 'supervision-history',
		agencyId: activeSession.item?.agencyId,
		consultant: supervisionPeopleConsultant,
		supervisors: sessionSupervisors,
		marker: supervisionMarker,
		self: supervisionPeopleSelf,
		formerAuthors: supervisionHistoryAuthors
	});
	const supervisionParticipants = useMemo(
		() =>
			enrichSupervisionParticipants(
				supervisionRoomParticipants,
				supervisionPeople,
				{
					consultant: translate(
						'groupChat.info.subscribers.role.consultant'
					),
					supervisor: translate(
						'groupChat.info.subscribers.role.supervisor'
					)
				}
			),
		[supervisionRoomParticipants, supervisionPeople, translate]
	);
	// The counterpart as the header names it: the person, then their role.
	const supervisionCounterpartPerson = useMemo(() => {
		const people = Array.from(supervisionPeople.values());
		const ownMatrixIds = new Set(
			[
				matrixClientService?.getClient?.()?.getUserId?.(),
				getCurrentMatrixUserId()
			].filter(Boolean)
		);
		const wanted = isSupervisor ? 'consultant' : 'supervisor';
		return (
			people.find(
				(person) =>
					person.role === wanted &&
					!ownMatrixIds.has(person.matrixUserId)
			) ?? null
		);
	}, [supervisionPeople, isSupervisor, matrixClientService]);
	const supervisionHeaderName =
		supervisionCounterpartPerson?.name || supervisionCounterpartName;
	const supervisionHeaderRole = supervisionCounterpartPerson
		? translate(
				supervisionCounterpartPerson.role === 'supervisor'
					? 'groupChat.info.subscribers.role.supervisor'
					: 'groupChat.info.subscribers.role.consultant'
			)
		: undefined;
	// Teamberatung: the room's own members ARE the team — the `team` rule
	// shows them all and drops only the advice seeker, who is never invited
	// (`visibleParticipants.ts`).
	const teamParticipants = useMemo(
		() => stackParticipantsOf(teamRoomId, 'team'),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[stackParticipantsOf, teamRoomId, teamMessages]
	);

	// Use the same trigger and tenant gate as the main chat
	// (`call/callFeatureGates.ts`) — only the room differs: the call goes to
	// the SIDE room, so its Element Call room is created from
	// `supervisionRoomId` and admits exactly that room's members.
	const supervisionCallGates =
		resolveSupervisionCallFeatureGates(conversationFeatures);
	const teamCallGates = isPracticing
		? TEAM_PRACTICE_CALL_GATES
		: supervisionCallGates;
	// Role/session eligibility is separate from the feature-policy helper.
	// Supervision intentionally does not inherit the client-facing consulting-
	// type gate; it is an internal room with dedicated tenant flags.
	const mayCallInSideRoom =
		isConsultantUser && !isOnlyEnquiry && !activeSession.isEnquiry;
	// FE#2494: the counsellor books an appointment with the supervisor from
	// the Supervision ⋮ (the calendar's colleague appointment as a popup).
	// The supervisor side has nobody fixed to book: no entry there.
	// Id and name from the same supervisor (`pickAppointmentSupervisor`).
	// In practice too (FE#2545, Supervision tour): the fake backend answers
	// the booking and the notice stays in the practice room.
	const appointmentSupervisor = useMemo(
		() =>
			isSupervisor || !isConsultantUser
				? undefined
				: pickAppointmentSupervisor(
						sessionSupervisors,
						userData?.userId,
						supervisionPeople
					),
		[
			isSupervisor,
			isConsultantUser,
			sessionSupervisors,
			userData?.userId,
			supervisionPeople
		]
	);
	// FE#2494: the next appointment with the supervisor hangs from the
	// Supervision panel's hairline, as the main chat's pennants do.
	const supervisorPennant = useSupervisorPennant(appointmentSupervisor?.id);
	const [bookingSupervisor, setBookingSupervisor] = useState(false);
	const supervisionMenuItems: PanelMenuItem[] = appointmentSupervisor
		? [
				{
					'id': 'appointment',
					'icon': <CalendarPlusIcon aria-hidden />,
					'title': translate('supervision.panel.bookAppointment'),
					'onClick': () => setBookingSupervisor(true),
					'data-cy': 'panel-menu-book-appointment',
					'tourTarget': 'supervision-book-appointment'
				}
			]
		: [];
	const startSupervisionCall = useCallback(
		(isVideo: boolean) => {
			// Practice: nobody real to call, no camera, no microphone.
			if (isPracticing) {
				if (
					isVideo
						? supervisionCallGates.video
						: supervisionCallGates.audio
				) {
					simulatePracticeCallStart(isVideo ? 'video' : 'audio');
				}
				return;
			}
			startRoomCall({
				roomId: supervisionRoomId,
				isVideo,
				// Consultant + supervisor is a 1:1 call; a second supervisor
				// makes it a group one. Never `undefined`: the CallManager's
				// auto-detection filters power-level-10 members — the
				// supervisors — out of its own head count.
				isGroup: supervisionParticipants.length > 2
			});
		},
		[
			supervisionRoomId,
			supervisionParticipants.length,
			isPracticing,
			supervisionCallGates.audio,
			supervisionCallGates.video
		]
	);

	// FE#2494 *7: the team panel starts a call in the TEAM room, the same
	// way supervision does in its own. Teamberatung is internal as well, so
	// it shares supervision's tenant call flags; more than two people make
	// it a group call.
	// Teamberatung also runs on open enquiries (the team is consulted
	// before someone takes the case), so it does not share supervision's
	// enquiry exclusion; OPEN, rejected and the tenant flags are checked
	// where the buttons render. Practice (the Teamberatung tour): the
	// buttons show as in Supervision, and a click opens the practice dialog
	// instead of a call: nobody real to call, no camera, no microphone.
	const mayCallInTeamRoom = isConsultantUser;
	const startTeamCall = useCallback(
		(isVideo: boolean) => {
			if (isPracticing) {
				simulatePracticeCallStart(isVideo ? 'video' : 'audio');
				return;
			}
			if (!teamRoomId) {
				return;
			}
			startRoomCall({
				roomId: teamRoomId,
				isVideo,
				// Read at the click: someone may have joined the team room
				// without writing, which the memoised header list misses.
				isGroup: stackParticipantsOf(teamRoomId, 'team').length > 2
			});
		},
		[teamRoomId, stackParticipantsOf, isPracticing]
	);

	// "Nicht mehr einblenden": a counsellor who dismissed a side chat's
	// intro notice starts that room with its first message.
	const [supervisionIntroDismissed] =
		useSideChatIntroDismissed('supervision');
	const [teamIntroDismissed] = useSideChatIntroDismissed('team');

	// T7: the side room opens with the system notice "Supervision durch
	// {name} ist aktiv …" as its first item (frontend-rendered, exactly as
	// on the stage; never counted as unread).
	const supervisionTimelineMessages = useMemo<MessageItem[]>(() => {
		if (!hasSupervisionSideRoom) {
			return [];
		}
		// FE#2344: the supervisor as the header names them.
		const supervisorPerson = Array.from(supervisionPeople.values()).find(
			(person) => person.role === 'supervisor'
		);
		const supervisorName =
			supervisorPerson?.name ||
			(isSupervisor
				? userData?.displayName || userData?.userName || ''
				: supervisionCounterpartName);
		return buildSupervisionTimeline(supervisionMessages, {
			roomId: supervisionRoomId || '',
			title: translate('supervision.panel.title'),
			description: translate('supervision.panel.systemNotice', {
				name: supervisorName
			}),
			askerMatrixUserId: activeSession.item?.askerMatrixUserId,
			dismissKind: 'supervision',
			dismissed: supervisionIntroDismissed
		});
	}, [
		supervisionIntroDismissed,
		hasSupervisionSideRoom,
		supervisionMessages,
		supervisionRoomId,
		isSupervisor,
		userData?.displayName,
		userData?.userName,
		supervisionCounterpartName,
		supervisionPeople,
		activeSession.item?.askerMatrixUserId,
		translate
	]);

	// T7, for the team room: the same builder, the same system-notice
	// organism — only the words differ. Nothing new was invented for it.
	const teamTimelineMessages = useMemo<MessageItem[]>(() => {
		if (!hasTeamSideRoom) {
			return [];
		}
		const opened = buildSupervisionTimeline(teamMessages, {
			roomId: teamRoomId || '',
			title: teamChannelTitle,
			description: teamText('chatStage.panel.team.systemNotice'),
			askerMatrixUserId: activeSession.item?.askerMatrixUserId,
			dismissKind: 'team',
			dismissed: teamIntroDismissed
		});
		// Frank (01.12.): an archived room ends with a system message that
		// the enquiry was accepted and the Teamberatung is closed.
		return props.teamDiscussionStatus === 'ARCHIVED' &&
			teamMessages &&
			teamMessages.length > 0
			? appendTeamArchivedNotice(opened, {
					roomId: teamRoomId || '',
					archiveDate: props.teamDiscussionArchiveDate,
					askerMatrixUserId: activeSession.item?.askerMatrixUserId
				})
			: opened;
		// teamText is rebuilt each render from `translate` (stable per locale).
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		teamIntroDismissed,
		hasTeamSideRoom,
		teamMessages,
		teamRoomId,
		teamChannelTitle,
		activeSession.item?.askerMatrixUserId,
		props.teamDiscussionStatus,
		props.teamDiscussionArchiveDate,
		translate
	]);

	// T2: the side panel's width — dragged, clamped to both panes' floor,
	// persisted (`chatStage_panelWidth`, like the list's `sessionsList_width`).
	const [cardRef, cardBounds] = useMeasure({ polyfill: ResizeObserver });
	const cardWidth = Math.round(cardBounds.width);
	const [panelWidthRaw, setPanelWidthRaw] = useState(() =>
		readPanelWidth(STAGE_LAYOUT.MIN_PANE_WIDTH)
	);
	const panelWidth =
		cardWidth > 0
			? clampPanelWidth(panelWidthRaw, cardWidth)
			: panelWidthRaw;
	const handlePanelResize = useCallback(
		(requested: number) => {
			const next =
				cardWidth > 0
					? clampPanelWidth(requested, cardWidth)
					: requested;
			setPanelWidthRaw(next);
			writePanelWidth(next);
		},
		[cardWidth]
	);

	// Main pane: the FAB clears the docked composer; on the phone it steps
	// back while the composer has focus (T10).
	const mainPaneRef = useRef<HTMLDivElement | null>(null);
	// The pane node itself, so listeners follow it: on the phone a side
	// panel replaces the main pane without unmounting this component, and
	// closing the panel renders a new pane node.
	const [mainPane, setMainPane] = useState<HTMLDivElement | null>(null);
	const bindMainPane = useCallback((node: HTMLDivElement | null) => {
		mainPaneRef.current = node;
		setMainPane(node);
	}, []);
	const fabOffset = useDockedComposerOffset(mainPaneRef);
	const composing = useComposerFocus(mainPaneRef);
	// #2513: the composer dock sits over the timeline, so a scroll over it
	// never reached the timeline — on a laptop that is half of the chat. An
	// upward scroll there also loads older messages, as the timeline's own
	// `onWheel` does.
	useEffect(() => {
		if (!mainPane) {
			return undefined;
		}
		const onWheel = (event: WheelEvent) =>
			forwardComposerWheel(
				event,
				mainPane,
				scrollContainerRef.current,
				loadEarlierMessages
			);
		mainPane.addEventListener('wheel', onWheel, { passive: false });
		return () => mainPane.removeEventListener('wheel', onWheel);
	}, [mainPane, loadEarlierMessages]);

	// D7 (phone): the composer's back arrow does what the header's Link
	// did — list route AND `mobileListView()`.
	const sessionListTabParam = new URLSearchParams(location.search).get(
		'sessionListTab'
	);
	const handleMobileNavigateToList = useCallback(() => {
		navigate(
			listPath +
				(sessionListTabParam
					? `?sessionListTab=${sessionListTabParam}`
					: '')
		);
		mobileListView();
	}, [navigate, listPath, sessionListTabParam]);

	const supervisionPanelContextValue = useMemo<SupervisionPanelContextValue>(
		() => ({
			visible: isSupervisionPanelViewer,
			available: hasSupervisionSideRoom || hasSupervisionHistory,
			isExpanded:
				openPanel === 'supervision' ||
				(!hasSupervisionSideRoom &&
					openPanel === 'supervision-history'),
			unreadCount: supervisionUnreadCount,
			expand: () =>
				openChannel(
					{
						kind:
							hasSupervisionSideRoom || !hasSupervisionHistory
								? 'supervision'
								: 'supervision-history'
					},
					'header'
				),
			collapse: closeChannel,
			teamExpanded: openPanel === 'team'
		}),
		[
			isSupervisionPanelViewer,
			hasSupervisionSideRoom,
			hasSupervisionHistory,
			openPanel,
			supervisionUnreadCount,
			openChannel,
			closeChannel
		]
	);

	// Frank, 2026-12-04: each thread hangs as its own pennant in the header
	// row (replaces the "Threads (n)" button). Numbered and ordered by the
	// root's creation, as the side panel names them, so nothing jumps.
	const threadPennantItems = useMemo<ThreadPennantItem[]>(() => {
		if (!isThreadsEnabled || threadSummariesRaw.size === 0) return [];
		const numbers = numberThreads(secondaryChannels);
		return Array.from(threadSummariesRaw.values())
			.map((summary) => ({
				summary,
				number: numbers.get(summary.rootId) ?? 0,
				unread: threadUnreadByRoot.get(summary.rootId) === true
			}))
			.filter((item) => item.number > 0)
			.sort((a, b) => a.number - b.number);
	}, [
		isThreadsEnabled,
		threadSummariesRaw,
		secondaryChannels,
		threadUnreadByRoot
	]);
	// The root need not be loaded: the thread route loads its history.
	const openThreadFromPennant = openThreadByRootId;

	// Delete = Matrix redaction of the event in ITS room. The timeline only
	// offers it on the viewer's own messages; the main chat and the
	// Teamberatung panel share this one path.
	const redactMessageInRoom = useCallback(
		(matrixRoomId: string | undefined, message: MessageItem) => {
			if (isRejectedSession || !matrixRoomId || !message?._id) {
				return;
			}
			chatTransportService
				.redactMessage({
					matrixRoomId,
					targetEventId: message._id
				})
				.catch(() => undefined);
		},
		[isRejectedSession]
	);
	const handleDeleteTeamMessage = useCallback(
		(message: MessageItem) => redactMessageInRoom(teamRoomId, message),
		[redactMessageInRoom, teamRoomId]
	);

	// Resolve the quote of a replied-to message from the loaded timeline; a
	// reply whose target is outside the loaded window degrades to a generic
	// quote label inside the item.
	const resolveReplyQuote = useCallback(
		(replyToEventId?: string | null) => {
			if (!replyToEventId) {
				return null;
			}
			const target = (messages || []).find(
				(candidate: MessageItem) => candidate._id === replyToEventId
			);
			if (!target) {
				return null;
			}
			const quote = buildReplyQuotePreview(target);
			// A blurred passage (#2229) must not come back in a quote.
			return target.passageBlurs?.length
				? {
						...quote,
						text: translate('message.selectionReply.blurredLabel')
					}
				: quote;
		},
		[messages, translate]
	);

	// Selection reply (#2202): mark a passage in a message, answer it, and
	// send the collected answers as one message. Only where this person can
	// write in the conversation: never for supervisors or a read-only
	// co-access view.
	// FE#2321: starting or answering a thread is writing in this chat.
	const canWriteThreads = canWriteInThread({
		isSupervisor: isSupervisorView,
		isReadOnlyViewer,
		isRejectedSession
	});
	// Frank, 11 Dec 2026: an ended or archived live chat is read-only; its
	// client room takes nothing more (side rooms decide their own).
	const clientRoomActions = clientRoomActionsFor({
		isRejectedSession,
		isReadOnlyViewer,
		isReadOnlyLiveChat: isReadOnlyLiveChat(activeSession),
		isDeletionLocked,
		isGuestExpired,
		canWriteThreads,
		canReplyToPassages:
			canWriteThreads &&
			canRenderClientComposer({
				canWriteMessage,
				isSupervisor: isSupervisorView,
				shouldBlockAnonymousInquiryChat: blocksConversation
			})
	});
	const canReplyToPassages = clientRoomActions.passageReply;
	const senderDisplayName =
		userData?.displayName || userData?.userName || null;
	// #2345: answers to passages reach the client room without the composer's
	// send; they re-open a case this tab missed being archived, too.
	const reopenIfArchivedAfterSend = useReopenArchivedAfterSend({
		toSideRoom: Boolean(isSupervisor)
	});
	const onPassageRepliesSent = useCallback(
		() => reopenIfArchivedAfterSend(),
		[reopenIfArchivedAfterSend]
	);
	const passageReplies = useSessionPassageReplies({
		matrixRoomId: resolvedMatrixRoomId,
		canReply: canReplyToPassages,
		isSupervisor,
		senderDisplayName,
		onSent: onPassageRepliesSent
	});
	// The thread panel has the same bar (#2841): a passage marked there
	// collects in the thread's composer and leaves into that thread. Shares
	// the main recorder like the side rooms below.
	const threadPassageReplies = useThreadPassageReplies({
		matrixRoomId: resolvedMatrixRoomId,
		openThreadRootId: activeThreadRootId,
		canReply: canReplyToPassages && !guestLiveChatEnd,
		isSupervisor,
		senderDisplayName,
		sharedVoice: passageReplies.voice,
		onSent: onPassageRepliesSent
	});
	// One microphone for the client chat's bar and a side panel's bar: a
	// take running in one is never cancelled by the other.
	const recorderForLayer = useMemo(
		() => shareRecorder(passageReplies.recorder),
		[passageReplies.recorder]
	);
	const mainLayerRecorder = useMemo(
		() => recorderForLayer('main'),
		[recorderForLayer]
	);
	const panelLayerRecorder = useMemo(
		() => recorderForLayer('panel'),
		[recorderForLayer]
	);
	// FE#2494 *7: "In Supervision antworten" / "Im Team-Chat antworten".
	// The answer to a passage marked in the main chat collects in the side
	// chat's own reply field and leaves only from there. Both side hooks
	// share the main recorder, so a voice answer survives the hop.
	const supervisionPassageReplies = useSessionPassageReplies({
		matrixRoomId: hasSupervisionSideRoom ? supervisionRoomId : null,
		canReply: hasSupervisionSideRoom && !isRejectedSession,
		isSupervisor,
		senderDisplayName,
		sharedVoice: passageReplies.voice,
		// The supervision composer sets `feedbackMailIntent`; answers to
		// marked passages take the same protected mail path.
		feedbackMailIntent: true
	});
	const teamPassageReplies = useSessionPassageReplies({
		matrixRoomId: hasTeamSideRoom ? teamRoomId : null,
		canReply:
			hasTeamSideRoom &&
			props.teamDiscussionStatus === 'OPEN' &&
			!isRejectedSession,
		senderDisplayName,
		sharedVoice: passageReplies.voice,
		teamDiscussion: true
	});
	const {
		enabled: supervisionReplyEnabled,
		collect: collectForSupervision,
		sendNow: sendNowToSupervision
	} = supervisionPassageReplies;
	const {
		enabled: teamReplyEnabled,
		collect: collectForTeam,
		sendNow: sendNowToTeam
	} = teamPassageReplies;
	const replyInSideRoom = useMemo(() => {
		const handlers: Partial<Record<SideRoomTarget, SideRoomReply>> = {};
		if (supervisionReplyEnabled) {
			handlers.supervision = {
				onCollect: (answer) => {
					collectForSupervision(answer);
					openChannel({ kind: 'supervision' });
				},
				onSend: sendNowToSupervision
			};
		}
		if (teamReplyEnabled) {
			handlers.team = {
				onCollect: (answer) => {
					collectForTeam(answer);
					openChannel({ kind: 'team' });
				},
				onSend: sendNowToTeam
			};
		}
		return Object.keys(handlers).length ? handlers : undefined;
	}, [
		supervisionReplyEnabled,
		collectForSupervision,
		sendNowToSupervision,
		teamReplyEnabled,
		collectForTeam,
		sendNowToTeam,
		openChannel
	]);
	const collectedPassageCount = useCallback(
		(target: SideRoomTarget | null) =>
			(target === 'supervision'
				? supervisionPassageReplies
				: target === 'team'
					? teamPassageReplies
					: passageReplies
			).pending.length,
		[passageReplies, supervisionPassageReplies, teamPassageReplies]
	);
	const authorForPassage = useMemo(
		() => passageAuthorLookup(messages),
		[messages]
	);
	const authorForSupervisionPassage = useMemo(
		() => passageAuthorLookup(supervisionTimelineMessages),
		[supervisionTimelineMessages]
	);
	const authorForTeamPassage = useMemo(
		() => passageAuthorLookup(teamTimelineMessages),
		[teamTimelineMessages]
	);
	const handleJumpToPassage = useCallback((reply: PassageReply) => {
		if (scrollContainerRef.current) {
			jumpToPassage(
				scrollContainerRef.current,
				reply.eventId,
				reply.excerpt,
				reply.start
			);
		}
	}, []);
	// P1 v2.0.21 (FE#2926, Frank 11 Dec 2026): forwarding exists only from
	// one internal group chat to another; a seeker's message never leaves
	// its case, so every other conversation offers no forward at all.
	const forwardSelection = useForwardSelection();
	const canForward =
		Boolean(resolvedMatrixRoomId) &&
		!isRejectedSession &&
		!isReadOnlyViewer &&
		!isSupervisorView &&
		canForwardFromConversation(activeSession, {
			isConsultant: isConsultantUser
		});
	const { clear: clearForwardSelection } = forwardSelection;
	useEffect(() => {
		clearForwardSelection();
	}, [resolvedMatrixRoomId, clearForwardSelection]);
	const handleForwardMessage = useCallback(
		(message: MessageItem) => forwardSelection.start(message._id),
		[forwardSelection]
	);
	// Moderator blur (#2229): only the room's moderators blur a passage or
	// lift a blur; everyone in the chat sees it.
	const passageBlur = useSessionPassageBlur({
		matrixRoomId: resolvedMatrixRoomId,
		blurSenders: props.passageBlurSenders,
		activeSession,
		userData,
		isConsultant: isConsultantUser,
		isSupervisorView,
		isReadOnly: isRejectedSession || isReadOnlyViewer
	});
	const handleThreadFromPassage = useCallback(
		(passage: { eventId: string }) => {
			const root = (messages || []).find(
				(candidate: MessageItem) => candidate._id === passage.eventId
			);
			if (root) {
				handleOpenThread(root);
			}
		},
		[messages, handleOpenThread]
	);

	// If threads become disabled while a thread panel is open, close it immediately.
	useEffect(() => {
		if (!isThreadsEnabled && activeThreadRootId) {
			handleCloseThread();
		}
	}, [isThreadsEnabled, activeThreadRootId, handleCloseThread]);

	// Register the session's Matrix room with the backend event listener
	// (fire-and-forget, deduped per app lifetime). The listener syncs as its
	// technical admin and only sees rooms it has joined — the backend heals
	// that membership on registration, which is what makes message
	// notifications work for this session at all.
	useEffect(() => {
		const sessionId = activeSession.item?.id;
		if (!sessionId || activeSession.isGroup) {
			return;
		}
		apiRegisterMatrixRoomForSync(sessionId);
	}, [activeSession.item?.id, activeSession.isGroup]);

	// Phone: a side panel fills the screen instead of the main chat.
	// The same guard that renders the main composer below; it carries the
	// phone's back arrow (D7), so the header only drops its own then.
	const mainComposerShown =
		!shouldShowGroupConsentGate &&
		!isRejectedSession &&
		!isGuestExpired &&
		!isFinishedLiveChatOfLastingAccount &&
		!guestLiveChatEnd &&
		areRobotMessagesComplete &&
		canRenderClientComposer({
			canWriteMessage,
			isSupervisor: isSupervisorView,
			shouldBlockAnonymousInquiryChat: blocksConversation
		});
	const mainChatHidden = isPhoneLayout && openPanel !== null;
	const { onMainChatHiddenChange } = props;
	useEffect(() => {
		onMainChatHiddenChange?.(mainChatHidden);
	}, [mainChatHidden, onMainChatHiddenChange]);
	const shownThreadRootId =
		openPanel === 'thread' ? activeThreadRootId : null;
	useEffect(() => {
		if (isAskerUser && !isConsultantUser) {
			return;
		}
		if (
			!isNotificationActiveViewRoute(location.pathname, location.search)
		) {
			return;
		}
		const roomId =
			(isMatrixRoom(activeSession.rid)
				? activeSession.rid
				: activeSession.item?.matrixRoomId ||
					activeSession.rid ||
					null) || null;
		if (!roomId) {
			return;
		}

		let disposed = false;
		const updateActiveView = () => {
			// clearInterval cannot cancel a callback that is already queued. The
			// guard prevents that stale heartbeat from racing after cleanup and
			// re-enabling suppression while the user is on Notifications.
			if (disposed) {
				return;
			}
			const active =
				document.visibilityState === 'visible' && document.hasFocus();
			apiPatchNotificationActiveView({
				roomId,
				threadRootId: active ? shownThreadRootId : null,
				active,
				mainChatHidden: (active && mainChatHidden) || undefined
			}).catch(() => undefined);
		};

		updateActiveView();
		document.addEventListener('visibilitychange', updateActiveView);
		window.addEventListener('focus', updateActiveView);
		window.addEventListener('blur', updateActiveView);

		const heartbeat = window.setInterval(() => {
			updateActiveView();
		}, 10000);

		return () => {
			disposed = true;
			window.clearInterval(heartbeat);
			document.removeEventListener('visibilitychange', updateActiveView);
			window.removeEventListener('focus', updateActiveView);
			window.removeEventListener('blur', updateActiveView);
			apiPatchNotificationActiveView({
				roomId,
				threadRootId: null,
				active: false
			}).catch(() => undefined);
		};
	}, [
		activeSession.rid,
		activeSession.item?.matrixRoomId,
		isAskerUser,
		isConsultantUser,
		location.pathname,
		location.search,
		mainChatHidden,
		shownThreadRootId
	]);

	// Track the decryption success because we have a short timing issue when
	// message is send before the room encryption
	const decryptionSuccess = useRef([]);
	const handleDecryptionSuccess = useCallback((id: string) => {
		if (decryptionSuccess.current.includes(id)) {
			return;
		}

		decryptionSuccess.current.push(id);
	}, []);
	const lastDecryptionError = useRef(0);
	const handleDecryptionErrors = useDebounceCallback(
		useCallback((collectedErrors: [[string, number, TError]]) => {
			Promise.all(
				collectedErrors
					// Filter already tracked error messages
					.filter(([, ts]) => ts > lastDecryptionError.current)
					.filter(([id]) => !decryptionSuccess.current.includes(id))
					// Keep only last error of one type
					.reduce((acc, [, timestamp, collectedError], i) => {
						const trackedErrorIndex = acc.findIndex(
							([, accError]) =>
								accError.message === collectedError.message
						);
						if (
							trackedErrorIndex >= 0 &&
							acc[trackedErrorIndex][1].message ===
								collectedError.message
						) {
							if (timestamp > acc[trackedErrorIndex][0]) {
								acc.splice(
									trackedErrorIndex,
									1,
									collectedErrors[i]
								);
							}
						} else {
							acc.push(collectedErrors[i]);
						}
						return acc;
					}, [])
					.map(([, timestamp, collectedError]) => {
						lastDecryptionError.current =
							timestamp > lastDecryptionError.current
								? timestamp
								: lastDecryptionError.current;

						return apiPostError(collectedError);
					})
			).then((a) => {
				if (a.length > 0) {
					// console.log(`${a.length} error(s) reported.`);
				}
			});
		}, []),
		1000,
		true
	);

	const desktopPanelOpen = !isPhoneLayout && openPanel !== null;
	// B2: the stage's main pane — header · timeline · composer · FAB — its
	// own positioning context, so the composer docks to the pane. The card
	// (`.session.chatStage__card`) wraps it together with the side panel
	// below (`cardWithPanel`).
	const sessionCard = (
		<>
			<div
				className="chatStage__mainPane"
				ref={bindMainPane}
				data-cy="stage-main"
			>
				<div
					ref={headerRef}
					style={
						isEmbeddedNotificationsView
							? { display: 'none' }
							: undefined
					}
				>
					{!isEmbeddedNotificationsView && (
						<SessionHeaderComponent
							teamTakeover={teamTakeover}
							consultantAbsent={
								activeSession.consultant &&
								activeSession.consultant.absent
									? activeSession.consultant
									: null
							}
							hasUserInitiatedStopOrLeaveRequest={
								props.hasUserInitiatedStopOrLeaveRequest
							}
							bannedUsers={props.bannedUsers}
							// D7: the composer carries the phone's back arrow. Where
							// no main composer renders (enquiry, read-only, closed,
							// group privacy gate) the header keeps it.
							hideBackButton={shouldHideHeaderBackOnPhone({
								isPhoneLayout,
								mainComposerShown
							})}
							callsInMenu={isPhoneLayout}
							hideGroupTopic={shouldShowGroupConsentGate}
							teamChatUnreadCount={teamUnreadCount}
							onOpenTeamChat={
								teamChatState === 'unavailable'
									? // Accepted case, setting off: the
										// archived history, read-only.
										!activeSession.isEnquiry &&
										canOpenTeamSideRoom
										? openTeamChat
										: undefined
									: teamChatState === 'on' ||
										  teamChatState === 'closed' ||
										  teamChatState === 'archived'
										? openTeamChat
										: undefined
							}
							onSwitchTeamChatOn={
								teamChatState === 'off' ||
								teamChatState === 'closed'
									? switchTeamChatOn
									: undefined
							}
							onSwitchTeamChatOff={
								teamChatState === 'on' &&
								props.onSwitchTeamDiscussionOff
									? switchTeamChatOff
									: undefined
							}
							teamChatToggling={props.teamDiscussionToggling}
							sideRoomIds={{
								supervision: hasSupervisionSideRoom
									? supervisionRoomId
									: undefined,
								team: hasTeamSideRoom ? teamRoomId : undefined
							}}
							teamChatIndicator={
								teamChatState === 'on'
									? {
											active: openPanel === 'team',
											onOpen: openTeamChat
										}
									: undefined
							}
							threadPennants={
								!blocksConversation &&
								threadPennantItems.length > 0
									? {
											threads: threadPennantItems,
											activeRootId:
												openPanel === 'thread'
													? activeThreadRootId
													: null,
											onOpen: openThreadFromPennant
										}
									: undefined
							}
						/>
					)}
				</div>

				<output
					className="sr-only"
					aria-live="polite"
					aria-atomic="true"
					data-testid="new-message-announcement"
				>
					{!blocksConversation && arrivalAnnouncement && (
						<span key={arrivalAnnouncement.id}>
							{arrivalAnnouncement.text}
						</span>
					)}
				</output>
				<div
					id="session-scroll-container"
					className={clsx(
						'session__content',
						isDragging && 'drag-in-progress',
						shouldLockScroll && 'session__content--gameLockScroll',
						shouldFadeSessionChrome &&
							'session__content--gameFocus',
						shouldShowConsentGate &&
							'session__content--consentGate',
						shouldShowGroupConsentGate &&
							'session__content--groupConsentGate',
						shouldShowPseudonymGate &&
							'session__content--pseudonymGate',
						canForward &&
							forwardSelection.active &&
							'session__content--forwarding'
					)}
					ref={scrollContainerRef}
					/* Keyboard users scroll the history even when no row has a
					   control (a read-only or rejected case has no menus). The
					   lint rule cannot see that this region scrolls, as in
					   M3Dialog's body. */
					// eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
					tabIndex={0}
					onScroll={(e) => {
						trackReader(e.currentTarget);
						loadEarlierMessagesAfterScroll();
					}}
					onWheel={loadEarlierMessages}
					onDragEnter={onDragEnter}
				>
					{shouldShowConsentGate && (
						<AnonymousConsentGate
							consentLabelHtml={anonymousInquiryConsentLabel}
							onAccept={handleAnonymousInquiryConsentAccept}
						/>
					)}
					{shouldShowGroupConsentGate && (
						<GroupConsentGate
							agencyId={
								activeSession.item?.assignedAgencies?.[0]?.id
							}
							agencyName={
								activeSession.item?.assignedAgencies?.[0]?.name
							}
							onAccepted={() => {
								setGroupConsentAccepted(true);
								apiGetUserData()
									.then((fresh) => setUserData(fresh))
									.catch(() => undefined);
							}}
						/>
					)}
					{shouldShowPseudonymGate && (
						<div className="session__pseudonymGate">
							<PseudonymCard
								pseudonym={
									confirmedPseudonymName
										? {
												...selectedPseudonym,
												displayName:
													confirmedPseudonymName
											}
										: selectedPseudonym
								}
								editable={nameEditable && !pseudonymConfirmed}
								disabled={pseudonymSaving || pseudonymConfirmed}
								onNameChange={(value) => {
									if (nameEditable)
										setCustomPseudonymName({
											sessionId: activeSession.item.id,
											value
										});
								}}
								skipTyping={pseudonymConfirmed}
							/>
							{pseudonymConfirmed && <PrivacyMessageCard />}
						</div>
					)}
					{!blocksConversation && (
						<div className="session__gameChromeFadeTarget">
							<EncryptionBanner />
						</div>
					)}
					{pendingDeletion &&
						(isConsultantUser ||
							pendingDeletion.kind === 'circle') && (
							<PendingDeletionNotice
								pending={pendingDeletion}
								name={resolveAssignedAskerDisplayName(
									activeSession.user
								)}
							/>
						)}
					{!blocksConversation && (untilXS || enlargedText) && (
						<KeyBackupRecoveryNoticeSlot />
					)}
					{(!shouldBlockAnonymousInquiryChat ||
						isInAnonymousWaitingQueuePhase) &&
						isAnonymousBreathingGameAvailable &&
						!consultantAccepted &&
						showWaitingMiniGame && (
							<div
								className="session__waitingCompanionInline"
								role="region"
								aria-label={translate(
									'liveChat.breathing.title'
								)}
							>
								{/* The breathing companion (single-file handoff, 2026-09-06)
								    replaced the level-and-briefing mini game that used to live
								    here; the mini game's state, effects and copy are gone.
								    `isAnonymousBreathingGameAvailable` is derived from modality
								    and roles alone, so it stays true after a counsellor accepts —
								    `!consultantAccepted` is what honours the companion's host
								    contract ("When counselling starts, UNMOUNT the component"),
								    releasing its audio and animation frames. Same condition the
								    live chat entry room uses: `companion && !accepted`.
								    It renders inline in the white session content column (no
								    backdrop, no modal) and takes the place of the robot cards. */}
								<BreathingCompanionHost
									onClose={handleCloseCalmCompanion}
								/>
							</div>
						)}
					{!blocksConversation && (
						<div className={'message-holder'}>
							{shouldShowRobotMessages &&
								!showWaitingMiniGame &&
								visibleRobotCards.length > 0 && (
									<CarimatMessageFrame
										subtitle={translate(
											'message.systemNotification'
										)}
									>
										{visibleRobotCards.map((card) => (
											<CarimatMessageBubble
												key={card._id}
												topic={card.title}
											>
												{card.playLabel ? (
													<div className="session__robotSystemActionRow">
														<div className="messageItem__systemNotificationDescription">
															{card.description}
														</div>
														<button
															type="button"
															className="session__robotSystemInlinePlayButton"
															onClick={(
																event
															) => {
																event.preventDefault();
																event.stopPropagation();
																setShowWaitingMiniGame(
																	true
																);
															}}
														>
															{card.playLabel}
														</button>
													</div>
												) : (
													<div className="messageItem__systemNotificationDescription">
														{card.description}
													</div>
												)}
												{card.cta && (
													<button
														type="button"
														className="session__robotSystemRegistrationLink"
														onClick={(event) => {
															event.preventDefault();
															event.stopPropagation();
															navigate(
																isAnonymousAskerExperience
																	? '/live-chat/convert'
																	: '/registration',
																{
																	state: {
																		topicId:
																			activeSession
																				.item
																				.mainTopicId
																	}
																}
															);
														}}
													>
														{card.cta}
													</button>
												)}
											</CarimatMessageBubble>
										))}
									</CarimatMessageFrame>
								)}
							{shouldShowRobotTypingIndicator && (
								<div className="messageItem session__robotTypingIndicator">
									<div className="messageItem__messageWrap">
										<div
											className="session__robotIncomingAvatarSpacer"
											aria-hidden="true"
										/>
										<div className="messageItem__content">
											<div
												className="session__robotTypingDots"
												aria-hidden="true"
											>
												<span />
												<span />
												<span />
											</div>
										</div>
									</div>
								</div>
							)}
							{threadRouteHistory && (
								<div className="messageItem" role="status">
									{translate(
										threadRouteHistory === 'loading'
											? 'notifications.center.preview.loadingOlder'
											: threadRouteHistory === 'error'
												? 'notifications.center.preview.loadOlderFailed'
												: 'notifications.center.preview.eventUnavailable'
									)}
								</div>
							)}
							{!messages && props.mainTimelineSupplement}
							{/* MATRIX MIGRATION: For Matrix sessions (no rid), skip E2EE ready check */}
							{messages && (ready || !activeSession.rid) && (
								<SelectionReplyLayer
									enabled={
										passageReplies.enabled ||
										passageBlur.canBlur ||
										!!replyInSideRoom
									}
									authorFor={authorForPassage}
									onAddToComposer={passageReplies.collect}
									onSendNow={passageReplies.sendNow}
									onReplyInSideRoom={replyInSideRoom}
									canReplyHere={passageReplies.enabled}
									collectedCount={collectedPassageCount}
									onStartThread={
										isThreadsEnabled
											? handleThreadFromPassage
											: undefined
									}
									recorder={mainLayerRecorder}
									onBlurPassage={passageBlur.onBlurPassage}
									onRemoveBlur={passageBlur.onRemoveBlur}
									blurredByFor={passageBlur.blurredByFor}
								>
									<MessageTimeline
										messages={messages}
										renderMode="main"
										supplement={
											props.mainTimelineSupplement
										}
										supplementTime={
											props.mainTimelineSupplementTime
										}
										clientName={
											getContact(activeSession)
												?.username ||
											translate(
												'sessionList.user.consultantUnknown'
											)
										}
										askerMatrixUserIdFor={() =>
											activeSession.item.askerMatrixUserId
										}
										isOnlyEnquiry={isOnlyEnquiry}
										hideSystemMessages={
											isConsultantUser &&
											(isOnlyEnquiry ||
												Boolean(
													activeSession.isEnquiry
												))
										}
										showFullContent={
											isOnlyEnquiry ||
											Boolean(activeSession.isEnquiry)
										}
										isMyMessage={isMyMessageMatrix}
										isUserBanned={(username) =>
											props.bannedUsers.includes(username)
										}
										handleDecryptionErrors={
											handleDecryptionErrors
										}
										handleDecryptionSuccess={
											handleDecryptionSuccess
										}
										e2eeParams={{
											key,
											keyID,
											encrypted,
											subscriptionKeyLost
										}}
										decryptionFailures={decryptionFailures}
										showDecryptionCardFor={(message) =>
											!isThreadsEnabled ||
											!message.threadRootEventId
										}
										threadsEnabled={isThreadsEnabled}
										threadSummaryFor={(id) =>
											threadSummaries.get(id)
										}
										onOpenThread={
											isThreadsEnabled
												? handleOpenThread
												: undefined
										}
										canReplyInThread={
											clientRoomActions.threadReply
										}
										resolveReplyQuote={resolveReplyQuote}
										onReplyDirect={
											clientRoomActions.reply
												? handleReplyDirect
												: undefined
										}
										onEditDirect={
											clientRoomActions.edit
												? handleEditDirect
												: undefined
										}
										onDeleteDirect={
											clientRoomActions.delete
												? handleDeleteDirect
												: undefined
										}
										reactionsFor={getReactionsFor}
										onReact={
											clientRoomActions.react
												? handleReact
												: undefined
										}
										onUnreact={
											clientRoomActions.react
												? handleUnreact
												: undefined
										}
										onJumpToPassage={handleJumpToPassage}
										canRemovePassageBlur={
											passageBlur.canBlur
										}
										onForward={
											canForward
												? handleForwardMessage
												: undefined
										}
										forwardSelection={
											canForward
												? forwardSelection
												: undefined
										}
									/>
								</SelectionReplyLayer>
							)}
							{/* "Sending message failed" cards for sends that never
						    reached the server (Figma 7086-57415). */}
							{mainFailedSends.map((failed) => (
								<FailedSendTimelineEntry
									key={failed.id}
									failed={failed}
									messageProps={{
										clientName:
											getContact(activeSession)
												?.username ||
											translate(
												'sessionList.user.consultantUnknown'
											),
										isMyMessage: true,
										isUserBanned: false,
										handleDecryptionErrors,
										handleDecryptionSuccess,
										e2eeParams: {
											key,
											keyID,
											encrypted,
											subscriptionKeyLost
										},
										renderMode: 'main',
										threadsEnabled: false,
										forceShow: true,
										displayName:
											userData?.displayName ||
											userData?.userName ||
											'',
										username: userData?.userName || '',
										userId:
											userData?.userId ||
											userData?.userName ||
											'local-user',
										isNotRead: false,
										t: null,
										rid: resolvedMatrixRoomId || ''
									}}
									onRetry={handleRetryFailedSend}
									retryPending={
										retryRequest?.failedSendId === failed.id
									}
									retryDisabled={
										!clientRoomActions.retry ||
										Boolean(
											retryRequest &&
												retryRequest.failedSendId !==
													failed.id
										)
									}
								/>
							))}
							{shouldShowInlineTypingIndicator && (
								<InlineTypingIndicator
									name={primaryTypingUser.name}
									userId={primaryTypingUser.userId}
									choice={primaryTypingUser.choice}
									label={typingIndicatorLabel}
								/>
							)}
						</div>
					)}
				</div>

				{isRejectedSession && (
					<div className="messageItem" role="status">
						{translate('enquiry.rejection.closed')}
					</div>
				)}
				{type === SESSION_LIST_TYPES.ENQUIRY &&
					(activeSession.isEnquiry || isRejectedSession) &&
					!shouldBlockAnonymousInquiryChat &&
					!isAnonymousAskerExperience && (
						// FE#2491 (Frank, 23 Nov): no team-chat button beside
						// "Annehmen" — the team chat is reached through
						// "Weitere Funktionen" and the header chip only.
						<AcceptAssign btnLabel={'enquiry.acceptButton.known'} />
					)}

				{shouldShowPseudonymGate && !pseudonymConfirmed && (
					<div className="session__pseudonymActionBarSlot">
						<PseudonymActionBar
							onRegenerate={handleRegeneratePseudonym}
							onConfirm={handleConfirmPseudonym}
							disabled={pseudonymSaving}
							confirmDisabled={
								!selectedPseudonym.displayName.trim()
							}
						/>
					</div>
				)}

				{/* A converted, lasting account: the guest dialog does not apply. */}
				{isAnonymousAskerExperience &&
					sessionStatusNum === 3 &&
					!guestLiveChatEnd && (
						<div className="session__pseudonymActionBarSlot">
							<MuiButton
								variant="contained"
								onClick={() =>
									navigate('/live-chat/convert', {
										state: {
											topicId:
												activeSession.item.mainTopicId
										}
									})
								}
							>
								{translate(
									'anonymousChat.noAvailability.startMailCounseling'
								)}
							</MuiButton>
						</div>
					)}

				{guestLiveChatEnd && (
					<LiveChatEndedDialog endedBy={guestLiveChatEnd.endedBy} />
				)}
				{isFinishedLiveChatOfLastingAccount && (
					<div className="session__pseudonymActionBarSlot">
						<div
							className="session__anonymousEnquiryClosedNote"
							role="status"
						>
							{translate('anonymousChat.enquiryClosed')}
						</div>
					</div>
				)}

				{shouldShowPseudonymGate &&
					pseudonymConfirmed &&
					enquiryClosed && (
						<div className="session__pseudonymActionBarSlot">
							<div
								className="session__anonymousEnquiryClosedNote"
								role="status"
							>
								{translate('anonymousChat.enquiryClosed')}
							</div>
						</div>
					)}

				{shouldShowPseudonymGate &&
					pseudonymConfirmed &&
					!enquiryClosed &&
					!consultantAccepted && (
						<div className="session__pseudonymActionBarSlot">
							{showNobodyLiveNote && (
								<div
									className="session__nobodyLiveNote"
									role="status"
								>
									{translate(
										'anonymousChat.noAvailability.laterNotice'
									)}
								</div>
							)}
							<QueueIdleNotice
								notice={queueInactivity.notice}
								minutesLeft={queueInactivity.minutesLeft}
								muted={queueInactivity.muted}
								onClose={queueInactivity.dismissNotice}
								onToggleMute={queueInactivity.toggleMute}
							/>
							<WaitingQueueActionBar
								queuePosition={queuePeopleAhead}
								onOpenCalmCompanion={handleOpenCalmCompanion}
								onLeaveQueue={() => {
									setLeaveQueueFailed(false);
									setIsLeaveQueueDialogOpen(true);
								}}
							/>
						</div>
					)}

				{/*
				 * The exit from the waiting queue (#893). Mounted for the whole
				 * queue phase rather than inside the action bar, so it survives the
				 * bar swapping to `ConsultantAcceptedActionBar` the moment somebody
				 * accepts — an overlay that unmounts under the user is exactly the
				 * trap that bit us before.
				 */}
				{shouldShowPseudonymGate &&
					pseudonymConfirmed &&
					!enquiryClosed && (
						<LeaveQueueDialog
							open={isLeaveQueueDialogOpen}
							canStartChat={consultantAccepted}
							busy={isLeavingQueue}
							onStay={() => setIsLeaveQueueDialogOpen(false)}
							onStartChat={() => {
								setIsLeaveQueueDialogOpen(false);
								handleStartAcceptedChat();
							}}
							onDeleteAccess={handleLeaveQueueDelete}
							errorMessage={
								leaveQueueFailed
									? translate(
											'anonymousChat.leaveQueue.error'
										)
									: undefined
							}
						/>
					)}

				{shouldShowPseudonymGate &&
					pseudonymConfirmed &&
					!enquiryClosed &&
					consultantAccepted && (
						<div className="session__pseudonymActionBarSlot">
							<ConsultantAcceptedActionBar
								onDismiss={handleDismissConsultantAccepted}
								onStartChat={handleStartAcceptedChat}
							/>
						</div>
					)}

				{pendingDeletion && (
					<DeletionLockedComposerNotice
						pending={pendingDeletion}
						viewer={isConsultantUser ? 'counsellor' : 'seeker'}
						sessionId={activeSession.item?.id}
						onUndone={async () => {
							await reloadActiveSession?.();
						}}
					/>
				)}
				{/* A co-access or Teamberatung reader keeps their own notice. */}
				{isGuestExpired &&
					!pendingDeletion &&
					!isCoAccessViewer &&
					!isTeamReader && <GuestAccessExpiredNotice />}
				{isCoAccessViewer && !pendingDeletion && (
					<CaseHandoverReadOnlyNotice
						expiresAt={props.caseHandoverStatus?.expiresAt}
						sessionId={activeSession.item?.id}
						canExtend={props.caseHandoverStatus?.canExtend}
						onStatusChange={props.onCaseHandoverStatusChange}
					/>
				)}
				{isTeamReader && !pendingDeletion && (
					<CaseHandoverReadOnlyNotice
						sessionId={activeSession.item?.id}
						ownerName={pickDisplayOrUsername(
							activeSession.consultant
						)}
						takeoverPending={teamTakeover?.pending}
						takeoverFailed={teamTakeover?.failed}
					/>
				)}
				{canForward &&
					forwardSelection.active &&
					resolvedMatrixRoomId && (
						<div className="session__forwardBar">
							<MessageForwarding
								selection={forwardSelection}
								sourceRoomId={resolvedMatrixRoomId}
								mayHoldPicture={(eventIds) =>
									mayHoldPicture(props.messages, eventIds)
								}
							/>
						</div>
					)}
				{!isRejectedSession &&
					!isDeletionLocked &&
					!isGuestExpired &&
					!isFinishedLiveChatOfLastingAccount &&
					!guestLiveChatEnd &&
					canRenderClientComposer({
						canWriteMessage,
						isSupervisor: isSupervisorView,
						shouldBlockAnonymousInquiryChat: blocksConversation
					}) && (
						<div
							className={clsx(
								'session__gameInputFadeTarget',
								areRobotMessagesComplete &&
									'session__gameInputFadeTarget--reveal',
								!areRobotMessagesComplete &&
									'session__gameInputFadeTarget--hidden'
							)}
						>
							{areRobotMessagesComplete && (
								<Suspense
									fallback={
										<MessageSubmitInterfaceSkeleton
											placeholder={getPlaceholder()}
											className={clsx(
												'session__submit-interface'
											)}
										/>
									}
								>
									<MessageSubmitErrorBoundary
										onRetry={() =>
											setComposerRemountKey(
												(key) => key + 1
											)
										}
									>
										<MessageSubmitInterfaceComponent
											key={composerRemountKey}
											isAnonymousLiveChat={
												isAnonymousAskerExperience &&
												waitingGateDismissed
											}
											isTyping={props.isTyping}
											className={clsx(
												'session__submit-interface',
												!isScrolledToBottom &&
													'session__submit-interface--scrolled-up'
											)}
											placeholder={getPlaceholder()}
											preselectedFile={draggedFile}
											handleMessageSendSuccess={
												handleMessageSendSuccess
											}
											onSendError={
												handleComposerSendError
											}
											retryRequest={
												retryRequest &&
												failedSendBelongsTo(
													retryRequest,
													{
														kind: 'main',
														clientRoomId:
															resolvedMatrixRoomId
													}
												)
													? retryRequest
													: null
											}
											onRetrySettled={
												handleComposerRetrySettled
											}
											isSupervisor={isSupervisor}
											supervisionRoomId={
												supervisionRoomId
											}
											hideSupervisorAudience={
												hasSupervisionSideRoom
											}
											replyTo={replyTo}
											onCancelReply={handleCancelReply}
											pendingQuotes={
												passageReplies.enabled
													? passageReplies.pending
													: undefined
											}
											onRemovePendingQuote={
												passageReplies.remove
											}
											onSendPendingQuotes={
												passageReplies.enabled
													? passageReplies.sendCollected
													: undefined
											}
											editingMessage={editingMessage}
											onCancelEdit={handleCancelEdit}
											mobileUnreadCount={newMessages}
											mobileIsScrolledToBottom={
												isScrolledToBottom
											}
											flushCorner={
												desktopPanelOpen
													? 'bottom-left'
													: undefined
											}
											onMobileNavigateBack={
												handleMobileNavigateToList
											}
											onMobileNavigateDown={
												handleMobileNavigateStepDownClick
											}
											onMobileNavigateBottom={
												handleScrollToBottomButtonClick
											}
											messages={messages}
											onCloseThread={handleCloseThread}
											isOwnMessage={isMyMessageMatrix}
										/>
									</MessageSubmitErrorBoundary>
								</Suspense>
							)}
							{areRobotMessagesComplete &&
								// Practice: no attachments; an upload would leave the page.
								!isPracticing &&
								hasMediaUploadFeature(
									effectiveFeatures,
									chatType
								) && (
									<DragAndDropArea
										onFileDragged={onFileDragged}
										isDragging={isDragging}
										canDrop={isDragOverDropArea}
										onDragLeave={onDragLeave}
										styleOverride={{
											top: headerBounds.height + 'px'
										}}
									/>
								)}
						</div>
					)}

				{/* T1/T15: the channel switcher FAB — every secondary channel not
			    on screen; hidden while a panel is open (its header offers the
			    channels) and, on the phone, while the composer has focus. */}
				{otherChannels.length > 0 && (
					<ChannelSwitcherFab
						channels={mainSwitcherChannels}
						activeChannelId={shownChannelId}
						onSelect={selectChannelFromFab}
						bottomOffset={fabOffset}
						fabHidden={
							openPanel !== null || (isPhoneLayout && composing)
						}
					/>
				)}
			</div>

			<Dialog
				open={liveChatClosedModalOpen}
				aria-labelledby="live-chat-closed-title"
				aria-describedby="live-chat-closed-subtitle"
				/* No `onClose`: a click beside the dialog or Esc must not walk
				   the asker past "nobody is live" (#1270). Only its own buttons
				   ("back", "come back later") and availability returning close it. */
				fullWidth
				maxWidth={false}
				PaperProps={{
					sx: {
						width: '100%',
						maxWidth: '600px',
						m: { xs: '16px', sm: '32px' },
						borderRadius: '24px'
					}
				}}
			>
				<MuiBox
					sx={{
						p: { xs: '20px', md: '24px' },
						borderRadius: '24px'
					}}
				>
					<MuiBox
						sx={{
							display: 'flex',
							alignItems: 'center',
							gap: '12px',
							mb: '16px'
						}}
					>
						<MuiBox
							component="img"
							src={liveChatClosedIllustration}
							alt=""
							sx={{
								width: 72,
								height: 72,
								flexShrink: 0,
								display: 'block'
							}}
						/>
						<MuiTypography
							id="live-chat-closed-title"
							variant="h4"
							sx={{ fontWeight: 700, lineHeight: 1.2 }}
						>
							{translate('anonymousChat.noAvailability.title')}
						</MuiTypography>
					</MuiBox>

					<MuiTypography
						id="live-chat-closed-subtitle"
						variant="body1"
						sx={{ mb: '16px' }}
					>
						{translate('anonymousChat.noAvailability.subtitle')}
					</MuiTypography>

					<MuiBox
						sx={{
							border: '1px solid #DAE3F0',
							borderRadius: '12px',
							p: '8px',
							mb: '16px'
						}}
					>
						<MuiBox
							onClick={() =>
								setLiveChatClosedHintOpen((prev) => !prev)
							}
							sx={{
								display: 'flex',
								alignItems: 'center',
								justifyContent: 'space-between',
								p: '6px',
								cursor: 'pointer'
							}}
						>
							<MuiBox
								sx={{
									display: 'flex',
									alignItems: 'center',
									gap: '4px'
								}}
							>
								<AccessTimeOutlinedIcon
									sx={{ fontSize: 16, color: '#4C555F' }}
								/>
								<MuiTypography
									sx={{
										color: '#4C555F',
										fontSize: '12px',
										lineHeight: '14px'
									}}
								>
									{translate(
										'anonymousChat.noAvailability.openingHours'
									)}
								</MuiTypography>
							</MuiBox>
							<KeyboardArrowDownIcon
								sx={{
									color: '#4C555F',
									fontSize: 16,
									transform: liveChatClosedHintOpen
										? 'rotate(180deg)'
										: 'none',
									transition: 'transform 0.2s'
								}}
							/>
						</MuiBox>

						{liveChatClosedHintOpen &&
							LIVE_CHAT_OPENING_HOURS.map((entry, index) => (
								<MuiBox
									key={`live-chat-opening-hours-${index}`}
									sx={{
										display: 'flex',
										alignItems: 'center',
										justifyContent: 'space-between',
										px: '16px',
										py: '8px'
									}}
								>
									<MuiTypography
										sx={{
											color: '#4C555F',
											fontSize: '12px',
											lineHeight: '14px'
										}}
									>
										{translate(
											`anonymousChat.noAvailability.weekdays.${entry.dayKey}`
										)}
									</MuiTypography>
									<MuiTypography
										sx={{
											color: '#4C555F',
											fontSize: '12px',
											lineHeight: '14px'
										}}
									>
										{entry.time}
									</MuiTypography>
								</MuiBox>
							))}
					</MuiBox>

					<MuiTypography variant="body1" sx={{ mb: '8px' }}>
						{translate('anonymousChat.noAvailability.mailHint')}
					</MuiTypography>

					<MuiTypography
						variant="body2"
						sx={{ fontWeight: 700, mb: '16px' }}
					>
						{translate('anonymousChat.noAvailability.tip')}
					</MuiTypography>

					<MuiButton
						fullWidth
						variant="contained"
						onClick={() =>
							navigate('/live-chat/convert', {
								state: {
									topicId: activeSession.item.mainTopicId
								}
							})
						}
						sx={{
							mb: '8px',
							borderRadius: '999px',
							py: '14px',
							backgroundColor: '#A5000A'
						}}
						startIcon={<NorthEastIcon />}
					>
						{translate(
							'anonymousChat.noAvailability.startMailCounseling'
						)}
					</MuiButton>

					<MuiTypography
						variant="body2"
						sx={{
							textAlign: 'center',
							color: '#4C555F',
							fontWeight: 600,
							mb: '16px'
						}}
					>
						{translate('anonymousChat.noAvailability.responseTime')}
					</MuiTypography>

					<MuiBox sx={{ display: 'flex', gap: '10px' }}>
						<MuiButton
							fullWidth
							variant="outlined"
							onClick={() => navigate(-1)}
							startIcon={<ArrowBackIcon />}
							sx={{
								borderRadius: '24px',
								borderColor: 'transparent',
								backgroundColor: '#F0EDEE',
								color: '#4C555F'
							}}
						>
							{translate('anonymousChat.noAvailability.back')}
						</MuiButton>
						<MuiButton
							fullWidth
							variant="outlined"
							onClick={() => setLiveChatClosedDismissed(true)}
							startIcon={
								<CloseIcon width={20} height={20} aria-hidden />
							}
							sx={{
								borderRadius: '8px',
								borderColor: '#FFE2DE',
								backgroundColor: '#FFE2DE',
								color: '#A5000A'
							}}
						>
							{translate('anonymousChat.noAvailability.later')}
						</MuiButton>
					</MuiBox>
				</MuiBox>
			</Dialog>
		</>
	);

	// B2: the side panel — ONE `SidePanel` for the supervision side room
	// and for a native thread (stage `SupervisionRoom` / `ThreadRoom`).
	const panelVariant = isPhoneLayout ? 'fullscreen' : 'inside';
	const panelHeaderNav = {
		channels: secondaryChannels,
		activeChannelId: shownChannelId,
		onSelectChannel: selectChannelFromHeader,
		autoFocusChannelButton: focusPanelHeader,
		onBack: isPhoneLayout ? closeChannel : undefined,
		hideBackButton: isPhoneLayout,
		onClose: isPhoneLayout ? undefined : closeChannel
	};
	// Phone, inside a side room: the FAB switches back (and offers the rest).
	const phoneBackFab = isPhoneLayout ? (
		<ChannelSwitcherFab
			channels={secondaryChannels}
			activeChannelId={shownChannelId}
			onSelect={selectChannelFromFab}
			onBack={closeChannel}
		/>
	) : undefined;
	// Assignment can change; a former consultant is never proof of asker identity.
	const askerMatrixUserIdFor = () => activeSession.item.askerMatrixUserId;
	const e2eeParams = { key, keyID, encrypted, subscriptionKeyLost };
	const panelComposerFlush = desktopPanelOpen ? 'bottom-right' : undefined;

	// FE#2494 *7: a quote in a side chat points into the client chat. On a
	// phone the panel covers it, so close the panel first and jump once
	// the main timeline is back on screen. A quote of a message shown in
	// the open panel itself (thread, supervision) jumps inside the panel.
	const handleJumpFromSideRoom = useCallback(
		(reply: PassageReply) => {
			const panelTimeline = document.querySelector(
				'[data-cy="stage-panel"] [data-cy="side-panel-timeline"]'
			);
			if (
				panelTimeline &&
				findMessageBubble(panelTimeline, reply.eventId)
			) {
				jumpToPassage(
					panelTimeline,
					reply.eventId,
					reply.excerpt,
					reply.start
				);
				return;
			}
			if (isPhoneLayout) {
				closeChannel();
				window.requestAnimationFrame(() => handleJumpToPassage(reply));
				return;
			}
			handleJumpToPassage(reply);
		},
		[isPhoneLayout, closeChannel, handleJumpToPassage]
	);

	const threadPanel =
		openPanel === 'thread' &&
		activeThreadRootId &&
		activeThreadRootMessage ? (
			<SidePanel
				timelineKey={activeThreadRootId}
				variant={panelVariant}
				className={`chatStage__panel--${panelVariant}`}
				label={translate('chatStage.panel.region', {
					title: translate('chatStage.panel.thread.title')
				})}
				data-cy="stage-panel"
				header={
					<PanelHeader
						kind="thread"
						title={translate('chatStage.panel.thread.title')}
						name={clientDisplayName}
						participants={threadParticipants}
						{...panelHeaderNav}
					/>
				}
				timeline={
					<>
						<PanelSelectionReply
							// A new thread is a new target: never carry an
							// open answer field over to it.
							key={`thread-${resolvedMatrixRoomId}-${activeThreadRootId}`}
							replies={threadPassageReplies}
							recorder={panelLayerRecorder}
							authorFor={authorForPassage}
							onReplyInSideRoom={replyInSideRoom}
							sideRoomCount={collectedPassageCount}
							onBlurPassage={passageBlur.onBlurPassage}
							onRemoveBlur={passageBlur.onRemoveBlur}
							blurredByFor={passageBlur.blurredByFor}
						>
							<MessageTimeline
								keyPrefix="thread-"
								messages={[
									activeThreadRootMessage,
									...(messages || []).filter(
										(message) =>
											message.threadRootEventId ===
											activeThreadRootId
									)
								]}
								renderMode="thread"
								threadsEnabled
								threadRootId={activeThreadRootId}
								forceShow
								clientName={clientDisplayName}
								askerMatrixUserIdFor={askerMatrixUserIdFor}
								isOnlyEnquiry={isOnlyEnquiry}
								isMyMessage={isMyMessageMatrix}
								isUserBanned={(username) =>
									props.bannedUsers.includes(username)
								}
								handleDecryptionErrors={handleDecryptionErrors}
								handleDecryptionSuccess={
									handleDecryptionSuccess
								}
								e2eeParams={e2eeParams}
								decryptionFailures={decryptionFailures}
								reactionsFor={getReactionsFor}
								// A thread lives in the client room: an
								// ended or archived live chat takes no
								// reaction here either.
								onReact={
									clientRoomActions.react
										? handleReact
										: undefined
								}
								onUnreact={
									clientRoomActions.react
										? handleUnreact
										: undefined
								}
								onJumpToPassage={handleJumpFromSideRoom}
								canRemovePassageBlur={passageBlur.canBlur}
							/>
						</PanelSelectionReply>
						{failedSends
							.filter((failed) =>
								failedSendBelongsTo(failed, {
									kind: 'thread',
									rootId: activeThreadRootId,
									clientRoomId: resolvedMatrixRoomId
								})
							)
							.map((failed) => (
								<FailedSendTimelineEntry
									key={failed.id}
									failed={failed}
									messageProps={{
										clientName: clientDisplayName,
										isMyMessage: true,
										isUserBanned: false,
										handleDecryptionErrors,
										handleDecryptionSuccess,
										e2eeParams,
										renderMode: 'thread',
										threadsEnabled: false,
										threadRootId: activeThreadRootId,
										forceShow: true,
										displayName:
											userData?.displayName ||
											userData?.userName ||
											'',
										username: userData?.userName || '',
										userId:
											userData?.userId ||
											userData?.userName ||
											'local-user',
										isNotRead: false,
										t: null,
										rid: resolvedMatrixRoomId || ''
									}}
									onRetry={handleRetryFailedSend}
									retryPending={
										retryRequest?.failedSendId === failed.id
									}
									retryDisabled={
										!clientRoomActions.retry ||
										Boolean(
											retryRequest &&
												retryRequest.failedSendId !==
													failed.id
										)
									}
								/>
							))}
					</>
				}
				composer={
					clientRoomActions.threadReply &&
					!guestLiveChatEnd && (
						<MessageSubmitInterfaceComponent
							isTyping={props.isTyping}
							placeholder={translate(
								'message.thread.placeholder'
							)}
							handleMessageSendSuccess={handleMessageSendSuccess}
							onSendError={handleComposerSendError}
							retryRequest={
								retryRequest &&
								failedSendBelongsTo(retryRequest, {
									kind: 'thread',
									rootId: activeThreadRootId,
									clientRoomId: resolvedMatrixRoomId
								})
									? retryRequest
									: null
							}
							onRetrySettled={handleComposerRetrySettled}
							isSupervisor={isSupervisor}
							supervisionRoomId={supervisionRoomId}
							hideSupervisorAudience={hasSupervisionSideRoom}
							threadRootId={activeThreadRootId}
							threadParentPreview={toMessagePreviewText(
								activeThreadRootMessage.message
							)}
							autoFocusEditor={!focusPanelHeader}
							flushCorner={panelComposerFlush}
							onMobileNavigateBack={
								isPhoneLayout ? closeChannel : undefined
							}
							messages={messages}
							onCloseThread={handleCloseThread}
							isOwnMessage={isMyMessageMatrix}
							pendingQuotes={
								threadPassageReplies.enabled
									? threadPassageReplies.pending
									: undefined
							}
							onRemovePendingQuote={threadPassageReplies.remove}
							onSendPendingQuotes={
								threadPassageReplies.enabled
									? threadPassageReplies.sendCollected
									: undefined
							}
						/>
					)
				}
				switcher={phoneBackFab}
			/>
		) : null;

	// ADR-008: why a supervisor sits on this case — a record, shown in the
	// supervision pennant's details, never as a banner in the chat
	// (FE#2843). Supervisor-only, as before: counsellors see no reason.
	const supervisionChrome = supervisionPanelChrome({
		supervisors: sessionSupervisors,
		supervisorsSessionId: supervisionRoomLookup?.sessionId,
		activeSessionId: supervisionLookupSessionId,
		viewerUserId: userData?.userId,
		isSupervisor,
		messageCount: supervisionMessages?.length ?? 0
	});
	const supervisionReasonText = formatSupervisionReason(
		supervisionChrome.reason,
		(key) => translate(key)
	);
	const supervisionPanel =
		openPanel === 'supervision' ? (
			<SidePanel
				timelineKey="supervision"
				variant={panelVariant}
				className={`chatStage__panel--${panelVariant}`}
				label={translate('chatStage.panel.region', {
					title: translate('supervision.panel.title')
				})}
				data-cy="stage-panel"
				data-tour-target="supervision-panel"
				header={
					<PanelHeader
						kind="supervision"
						title={translate('supervision.panel.title')}
						kindDetails={
							supervisionReasonText
								? {
										title: translate(
											'supervision.reason.label'
										),
										text: supervisionReasonText
									}
								: undefined
						}
						name={supervisionHeaderName}
						subtitle={supervisionHeaderRole}
						participants={supervisionParticipants}
						unreadCount={supervisionUnreadCount}
						appointments={
							supervisorPennant && (
								<AppointmentPennant
									entry={supervisorPennant.entry}
									role="counsellor"
									menuItems={supervisorPennant.menuItems}
									onAction={supervisorPennant.onAction}
								/>
							)
						}
						actions={
							mayCallInSideRoom ||
							supervisionMenuItems.length > 0 ? (
								<>
									<PanelCallActions
										menuItems={supervisionMenuItems}
										menuTourTarget="supervision-panel-menu"
										callsTourTarget="supervision-panel-calls"
										onStartCall={startSupervisionCall}
										audioEnabled={
											mayCallInSideRoom &&
											supervisionCallGates.audio
										}
										videoEnabled={
											mayCallInSideRoom &&
											supervisionCallGates.video
										}
										participantCount={
											supervisionParticipants.length
										}
										// The panel fills the screen on the phone;
										// on the desktop it is as wide as the drag
										// left it.
										width={
											isPhoneLayout ? null : panelWidth
										}
										phone={isPhoneLayout}
										copy={{
											video: translate(
												'videoCall.button.startVideoCall'
											),
											audio: translate(
												'videoCall.button.startCall'
											),
											menu: translate('app.menu'),
											participants: translate(
												'chatStage.panel.participantCount',
												{
													count: supervisionParticipants.length
												}
											)
										}}
									/>
									{bookingSupervisor &&
										appointmentSupervisor && (
											<SupervisorAppointmentDialogWired
												supervisor={
													appointmentSupervisor
												}
												ownerId={userData?.userId ?? ''}
												callGates={supervisionCallGates}
												fullScreen={isPhoneLayout}
												supervisionRoom={
													supervisionRoomId
														? {
																sessionId:
																	activeSession
																		.item
																		.id,
																matrixRoomId:
																	supervisionRoomId
															}
														: undefined
												}
												onClose={() =>
													setBookingSupervisor(false)
												}
											/>
										)}
								</>
							) : undefined
						}
						{...panelHeaderNav}
					/>
				}
				banner={
					supervisionChrome.banner === 'startChat' ? (
						<InfoBanner
							title={translate(
								'session.supervisor.startChat.title'
							)}
							text={translate(
								'session.supervisor.startChat.hint'
							)}
						/>
					) : undefined
				}
				timeline={
					<SupervisionPeopleContext.Provider
						value={supervisionPeople}
					>
						<PanelSelectionReply
							// A room change remounts the layer: no open answer
							// carries over to another conversation's room.
							key={`supervision-${supervisionRoomId}`}
							replies={supervisionPassageReplies}
							recorder={panelLayerRecorder}
							authorFor={authorForSupervisionPassage}
						>
							<MessageTimeline
								sideRoom="supervision"
								keyPrefix="supervision-"
								onJumpToPassage={handleJumpFromSideRoom}
								messages={supervisionTimelineMessages}
								renderMode="main"
								threadsEnabled={false}
								clientName={supervisionCounterpartName}
								askerMatrixUserIdFor={() =>
									activeSession.item?.askerMatrixUserId
								}
								isOnlyEnquiry={isOnlyEnquiry}
								isMyMessage={isMyMessageMatrix}
								handleDecryptionErrors={handleDecryptionErrors}
								handleDecryptionSuccess={
									handleDecryptionSuccess
								}
								e2eeParams={e2eeParams}
								decryptionFailures={decryptionFailures}
							/>
						</PanelSelectionReply>
						{/* Side-room sends that never reached the server: same
						    card + retry as the client chat (review B2 D-2). */}
						{failedSends
							.filter((failed) =>
								failedSendBelongsTo(failed, {
									kind: 'room',
									roomId: supervisionRoomId
								})
							)
							.map((failed) => (
								<FailedSendTimelineEntry
									key={failed.id}
									failed={failed}
									messageProps={{
										clientName: supervisionCounterpartName,
										isMyMessage: true,
										isUserBanned: false,
										handleDecryptionErrors,
										handleDecryptionSuccess,
										e2eeParams,
										renderMode: 'main',
										threadsEnabled: false,
										forceShow: true,
										displayName:
											userData?.displayName ||
											userData?.userName ||
											'',
										username: userData?.userName || '',
										userId:
											userData?.userId ||
											userData?.userName ||
											'local-user',
										isNotRead: false,
										t: null,
										rid: supervisionRoomId
									}}
									onRetry={handleRetryFailedSend}
									retryPending={
										retryRequest?.failedSendId === failed.id
									}
									retryDisabled={Boolean(
										retryRequest &&
											retryRequest.failedSendId !==
												failed.id
									)}
								/>
							))}
					</SupervisionPeopleContext.Provider>
				}
				composer={
					<MessageSubmitInterfaceComponent
						isTyping={handleSideRoomTyping}
						placeholder={translate(
							'supervision.panel.composer.placeholder',
							{ name: supervisionHeaderName }
						)}
						handleMessageSendSuccess={handleMessageSendSuccess}
						onSendError={handleComposerSendError}
						retryRequest={
							retryRequest &&
							failedSendBelongsTo(retryRequest, {
								kind: 'room',
								roomId: supervisionRoomId
							})
								? retryRequest
								: null
						}
						onRetrySettled={handleComposerRetrySettled}
						targetRoomId={supervisionRoomId}
						isSupervisor={isSupervisor}
						supervisionRoomId={supervisionRoomId}
						hideSupervisorAudience
						autoFocusEditor={!focusPanelHeader}
						flushCorner={panelComposerFlush}
						feedbackMailIntent
						accent="supervision"
						onMobileNavigateBack={
							isPhoneLayout ? closeChannel : undefined
						}
						messages={supervisionMessages}
						isOwnMessage={isMyMessageMatrix}
						pendingQuotes={
							supervisionPassageReplies.enabled
								? supervisionPassageReplies.pending
								: undefined
						}
						onRemovePendingQuote={supervisionPassageReplies.remove}
						onSendPendingQuotes={
							supervisionPassageReplies.enabled
								? supervisionPassageReplies.sendCollected
								: undefined
						}
					/>
				}
				switcher={phoneBackFab}
			/>
		) : null;

	const supervisionHistoryPanel =
		openPanel === 'supervision-history' ? (
			<SupervisionHistoryPanel
				variant={panelVariant}
				className={`chatStage__panel--${panelVariant}`}
				failed={supervisionHistory.failed}
				incomplete={supervisionHistory.incomplete}
				onRetry={supervisionHistory.retry}
				people={supervisionHistoryPeople}
				headerNav={panelHeaderNav}
				switcher={phoneBackFab}
				timeline={{
					messages: supervisionHistory.messages,
					clientName: clientDisplayName,
					askerMatrixUserIdFor,
					isMyMessage: isMyMessageMatrix,
					handleDecryptionErrors,
					handleDecryptionSuccess,
					e2eeParams,
					decryptionFailures
				}}
			/>
		) : null;

	// Teamberatung (Frank, 09.09.): "eins zu eins diese Gruppen genau wie bei
	// der Supervision … nur steht dann einfach Teamberatung". Same organism,
	// same header nav, same composer — its own room, words and members.
	const teamPanel =
		openPanel === 'team' ? (
			<SidePanel
				timelineKey="team"
				variant={panelVariant}
				className={`chatStage__panel--${panelVariant}`}
				label={translate('chatStage.panel.region', {
					title: teamChannelTitle
				})}
				data-cy="stage-panel"
				data-tour-target="team-discussion-panel"
				header={
					<PanelHeader
						kind="team"
						title={teamChannelTitle}
						// Frank (01.12.): it must be unmistakable WHICH
						// conversation this panel is. "Teamberatung" is the
						// heading; the case it is about — the same pseudonym
						// the chat beside it carries — is the quieter second
						// line. Not a leak: everyone in this room may already
						// see the enquiry.
						name={teamChannelTitle}
						subtitle={clientDisplayName}
						// ADR-016 §6 asks for a permanent "team only" marker.
						chip={teamText('chatStage.panel.team.onlyMarker')}
						statusChip={
							props.teamDiscussionStatus === 'ARCHIVED'
								? translate('teamDiscussion.archivedChip')
								: undefined
						}
						participants={teamParticipants}
						participantsTourTarget="team-panel-participants"
						unreadCount={teamUnreadCount}
						actions={
							mayCallInTeamRoom &&
							props.teamDiscussionStatus === 'OPEN' &&
							!isRejectedSession ? (
								<PanelCallActions
									callsTourTarget="team-panel-calls"
									onStartCall={startTeamCall}
									audioEnabled={teamCallGates.audio}
									videoEnabled={teamCallGates.video}
									participantCount={teamParticipants.length}
									width={isPhoneLayout ? null : panelWidth}
									phone={isPhoneLayout}
									copy={{
										video: translate(
											'videoCall.button.startVideoCall'
										),
										audio: translate(
											'videoCall.button.startCall'
										),
										menu: translate('app.menu'),
										participants: translate(
											'chatStage.panel.participantCount',
											{
												count: teamParticipants.length
											}
										)
									}}
								/>
							) : undefined
						}
						{...panelHeaderNav}
					/>
				}
				banner={
					<TeamPanelBanner
						notice={resolveTeamPanelNotice({
							status: props.teamDiscussionStatus,
							hasMessages: Boolean(
								teamMessages && teamMessages.length > 0
							),
							rejected: isRejectedSession
						})}
						archiveDate={props.teamDiscussionArchiveDate}
					/>
				}
				timeline={
					<>
						<PanelSelectionReply
							key={`team-${teamRoomId}`}
							replies={teamPassageReplies}
							recorder={panelLayerRecorder}
							authorFor={authorForTeamPassage}
						>
							<MessageTimeline
								sideRoom="team"
								keyPrefix="team-"
								onJumpToPassage={handleJumpFromSideRoom}
								messages={teamTimelineMessages}
								renderMode="main"
								threadsEnabled={false}
								clientName={clientDisplayName}
								askerMatrixUserIdFor={() =>
									activeSession.item?.askerMatrixUserId
								}
								isOnlyEnquiry={isOnlyEnquiry}
								isMyMessage={isMyMessageMatrix}
								handleDecryptionErrors={handleDecryptionErrors}
								handleDecryptionSuccess={
									handleDecryptionSuccess
								}
								e2eeParams={e2eeParams}
								decryptionFailures={decryptionFailures}
								// An archived discussion is read-only in Matrix (ADR-016): a
								// redaction there is refused, so it offers no delete either.
								onDeleteDirect={
									props.teamDiscussionStatus === 'OPEN' &&
									!isRejectedSession
										? handleDeleteTeamMessage
										: undefined
								}
							/>
						</PanelSelectionReply>
						{failedSends
							.filter((failed) =>
								failedSendBelongsTo(failed, {
									kind: 'room',
									roomId: teamRoomId
								})
							)
							.map((failed) => (
								<FailedSendTimelineEntry
									key={failed.id}
									failed={failed}
									messageProps={{
										clientName: clientDisplayName,
										isMyMessage: true,
										isUserBanned: false,
										handleDecryptionErrors,
										handleDecryptionSuccess,
										e2eeParams,
										renderMode: 'main',
										threadsEnabled: false,
										forceShow: true,
										displayName:
											userData?.displayName ||
											userData?.userName ||
											'',
										username: userData?.userName || '',
										userId:
											userData?.userId ||
											userData?.userName ||
											'local-user',
										isNotRead: false,
										t: null,
										rid: teamRoomId
									}}
									onRetry={handleRetryFailedSend}
									retryPending={
										retryRequest?.failedSendId === failed.id
									}
									retryDisabled={
										isRejectedSession ||
										props.teamDiscussionStatus !== 'OPEN' ||
										Boolean(
											retryRequest &&
												retryRequest.failedSendId !==
													failed.id
										)
									}
								/>
							))}
					</>
				}
				composer={
					props.teamDiscussionStatus === 'CLOSED' &&
					teamChatState === 'closed' ? (
						<div className="session__teamChatSwitchOn">
							<Button
								item={{
									type: BUTTON_TYPES.SECONDARY,
									label: 'teamDiscussion.switchOn.again',
									disabled:
										props.teamDiscussionToggling === 'on'
								}}
								testingAttribute="team-chat-switch-on-again"
								buttonHandle={switchTeamChatOn}
							/>
						</div>
					) : props.teamDiscussionStatus === 'OPEN' &&
					  !isRejectedSession ? (
						<MessageSubmitInterfaceComponent
							isTyping={handleSideRoomTyping}
							placeholder={teamText(
								'chatStage.panel.team.composer.placeholder'
							)}
							handleMessageSendSuccess={handleMessageSendSuccess}
							onSendError={handleComposerSendError}
							retryRequest={
								retryRequest &&
								failedSendBelongsTo(retryRequest, {
									kind: 'room',
									roomId: teamRoomId
								})
									? retryRequest
									: null
							}
							onRetrySettled={handleComposerRetrySettled}
							targetRoomId={teamRoomId}
							targetChannelKind="team"
							teamDiscussion
							hideSupervisorAudience
							flushCorner={panelComposerFlush}
							accent="team"
							onMobileNavigateBack={
								isPhoneLayout ? closeChannel : undefined
							}
							messages={teamMessages}
							isOwnMessage={isMyMessageMatrix}
							pendingQuotes={
								teamPassageReplies.enabled
									? teamPassageReplies.pending
									: undefined
							}
							onRemovePendingQuote={teamPassageReplies.remove}
							onSendPendingQuotes={
								teamPassageReplies.enabled
									? teamPassageReplies.sendCollected
									: undefined
							}
						/>
					) : undefined
				}
				switcher={phoneBackFab}
			/>
		) : null;

	const addonPanel =
		openPanel === 'addon' && openAddonPanel ? (
			<AddonSessionPanel
				{...openAddonPanel}
				variant={panelVariant}
				className={`chatStage__panel--${panelVariant}`}
				agencyId={activeSession.item?.agencyId}
				sessionId={activeSession.item?.id}
				onClose={() =>
					navigate({
						pathname: location.pathname,
						search: withAddonPanel(location.search, null)
					})
				}
			/>
		) : null;

	const sidePanel =
		threadPanel ??
		supervisionPanel ??
		supervisionHistoryPanel ??
		teamPanel ??
		addonPanel;

	// Desktop: the panel joins the card (`.chatStage__card--split`) behind
	// the real `ResizableHandle` (T2). Phone: the panel fills the screen
	// instead of the card (stage `single` mode).
	const cardWithPanel = (
		<div
			ref={cardRef}
			className={clsx(
				'session',
				'chatStage__card',
				desktopPanelOpen && 'chatStage__card--split',
				shouldFadeSessionChrome && 'session--gameFocus'
			)}
			tabIndex={-1}
			onMouseDown={focusSessionChromeOnPointerDown}
		>
			{sessionCard}
			{desktopPanelOpen && sidePanel && (
				<div
					className="chatStage__panel"
					style={{ width: panelWidth }}
					data-cy="stage-panel-slot"
				>
					<ResizableHandle
						anchor="start"
						snapping={false}
						currentWidth={panelWidth}
						onResize={handlePanelResize}
						minWidth={STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH}
						maxWidth={Math.max(
							STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH,
							cardWidth - STAGE_LAYOUT.MIN_PANE_DRAG_WIDTH
						)}
						ariaLabel={translate('supervision.panel.stage.divider')}
						className="chatStage__panelHandle"
						data-cy="stage-panel-handle"
					/>
					{sidePanel}
				</div>
			)}
		</div>
	);

	return (
		<SupervisionPanelContext.Provider value={supervisionPanelContextValue}>
			{isPhoneLayout && sidePanel ? sidePanel : cardWithPanel}
			{/* Outside the phone switch: a full-screen panel hides the card. */}
			{isTakenByColleague && <EnquiryTakenNotice />}
		</SupervisionPanelContext.Provider>
	);
};
