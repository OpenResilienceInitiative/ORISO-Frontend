import { useConversationFeatureSettings } from '../../hooks/useConversationFeatureSettings';
import { useMediaAiScan } from '../../hooks/useMediaAiScan';
import { useSenderAiConsent } from '../../hooks/useSenderAiConsent';
import { CarimatMessageContainer } from '../carimat/CarimatMessageContainer';
import { AcceptanceAccessNotice } from '../caseHandover/AcceptanceAccessNotice';
import { TemporaryMessageMarker } from '../temporaryAccount/TemporaryMessageMarker';
import {
	isDeletedGuest,
	retentionOf,
	useOwnTemporaryAccount
} from '../temporaryAccount/temporaryAccountStore';
import { NotificationSetupMessage } from '../erstantwort/NotificationSetupMessage';
import { emailCollectionSetupPolicy } from '../erstantwort/notificationChannelPolicy';
import { CaseHandoverInformationalBody } from '../caseHandover/CaseHandoverInformationalBody';
import { notificationConversationType } from '../erstantwort/notificationConversationType';
import { AVATAR_SIZES } from '../pseudonym/avatarSizes';
import {
	ChatMenuDropdown,
	ChatMenuDropdownItem
} from '../chatMenuDropdown/ChatMenuDropdown';
import { MenuBackdrop } from '../chatMenuDropdown/MenuBackdrop';
import { useMenuEffects } from '../../features/menu-effects/useMenuEffects';
import * as React from 'react';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import sanitizeHtml from 'sanitize-html';
import { nameTaskListCheckboxes } from './nameTaskListCheckboxes';
import { PrettyDate } from '../../utils/dateHelpers';
import { getMatrixClientLogger } from '../../utils/matrixLogging';
import {
	UserDataContext,
	hasUserAuthority,
	AUTHORITIES,
	E2EEContext,
	ServerSettingsContext,
	ActiveSessionContext,
	useTenant
} from '../../globalState';
import { STATUS_ARCHIVED } from '../../globalState/interfaces';
import { MessageDisplayName } from './MessageDisplayName';
import { formatShortLocalDate, formatToHHMM } from '../../utils/dateHelpers';
import type { ForwardOrigin } from '../messageForward/forwardContent';
import { markdownToDraft } from 'markdown-draft-js';
import { stateToHTML } from 'draft-js-export-html';
import { convertFromRaw } from 'draft-js';
import {
	IMAGE_PLACEHOLDER_CLASS,
	markdownToDraftDefaultOptions,
	normalizeHighlightColor,
	sanitizeHtmlDefaultOptions,
	urlifyLinksInText
} from '../messageSubmitInterface/richtextHelpers';
import { VideoCallMessage } from './VideoCallMessage';
import type { CallLifecycleMessage } from '../../utils/callLifecycleMessage';
import { shouldShowDeviceCheck } from '../call/prejoin/callPrejoin';
import type { CallJoinHooks } from '../directLinkEntry/callMessageKnock';
import { CallTimelineMessage } from './CallTimelineMessage';
import { AppointmentNoticeCard } from './AppointmentNoticeMessage';
import { ChatSystemMessageCard } from './ChatSystemMessageCard';
import {
	SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE,
	supervisionActiveNoticeText
} from './supervisionActiveNotice';
import { BLUR_REMOVED_MESSAGE_TYPE } from '../../utils/matrixTimelineEventFormatter';
import {
	TEAM_ARCHIVED_MESSAGE_TYPE,
	teamArchivedNoticeText
} from './teamArchivedNotice';
import { recognizeLegacyAppointmentNotice } from './appointmentNotice';
import { apiCallStateRead } from '../../api/apiCallState';
import { callManager } from '../../services/CallManager';
import {
	callCardMayKnock,
	joinOrKnock
} from '../directLinkEntry/callMessageKnock';
import {
	shouldAutoJoinCall,
	takeCallAutoJoin
} from '../groupChat/waitingAdmission/callAutoJoin';
import { ErstantwortMessage } from '../erstantwort/ErstantwortMessage';
import { isJustArrived } from '../erstantwort/erstantwortJustArrived';
import { SideChatIntroDismissButton } from '../chatStage/SideChatIntroDismissButton';
import { ErstantwortSequence } from '../erstantwort/ErstantwortSequence';
import { isErstantwortMessage } from '../erstantwort/erstantwortPayload';
import { getErstantwortRenderModeForSession } from '../erstantwort/erstantwortRoomGate';
import { MessageAttachment } from './MessageAttachment';
import { MessageHtml } from './MessageHtml';
import type { MediaCheckState } from './MessageAttachment';
import { passageReplyAudioAttachment } from '../../utils/matrixTimelineEventFormatter';
import type { ChatAttachment, ChatFile } from './chatAttachmentTypes';
import { AiImageCheckBadge, type AiImageCheckState } from './AiImageCheckBadge';
import { getModality, Modality } from '../session/getModality';
import {
	isPublishableCounsellorName,
	publicCounsellorName
} from '../session/assignedConsultantLabel';
import {
	hasMediaInlineDisplayFeature,
	type MediaChatType
} from '../../utils/mediaUploadHelpers';
import './message.styles';
import { Appointment } from './Appointment';
import { decryptText, MissingKeyError } from '../../utils/encryptionHelpers';
import { e2eeParams } from '../../hooks/useE2EE';
import { E2EEActivatedMessage } from './E2EEActivatedMessage';
import { HistoricalReassignMessage } from './ReassignMessage';

import { MasterKeyLostMessage } from './MasterKeyLostMessage';
import { ALIAS_MESSAGE_TYPES } from '../../api/apiSendAliasMessage';
import { useTranslation } from 'react-i18next';
import {
	consultantRenamedNoticeText,
	SYSTEM_NOTIFICATION_CONSULTANT_RENAMED
} from './consultantRenamedNotice';
import { supervisorReplacedNoticeText } from './supervisorReplacedNotice';
import { directInvitationRenewedNoticeText } from './directInvitationRenewedNotice';
import { ERROR_LEVEL_WARN, TError } from '../../api/apiPostError';
import { ReactComponent as DeletedIcon } from '../../resources/img/icons/deleted.svg';
import { AgencyLine } from './AgencyLine';
import {
	IBooleanSetting,
	SETTING_MESSAGE_ALLOWDELETING
} from '../../api/apiMatrixSettingsPublic';
import { Overlay, OVERLAY_FUNCTIONS, OverlayItem } from '../overlay/Overlay';
import { ReactComponent as XIllustration } from '../../resources/img/illustrations/x.svg';
import { BUTTON_TYPES } from '../button/Button';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import { useChatMessageDisplayConfig } from './chatMessageConfig';
import { VideoChatDetails, VideoChatDetailsAlias } from './VideoChatDetails';
import { MessageAvatar } from './MessageAvatar';
import { useSupervisionPerson } from '../supervisionPanel/SupervisionPeopleContext';
import { ReactComponent as SupervisionGlyph } from '../../resources/img/icons/supervision_nocirc_400_24px.svg';
import clsx from 'clsx';
import { ReactComponent as ThreadEntryIcon } from '../../resources/img/icons/fab-menu-thread.svg';
import { ReactComponent as ArrowForwardIcon } from '../../resources/img/icons/arrow-forward.svg';
import { ReactComponent as PenIcon } from '../../resources/img/icons/pen.svg';
import { ReactComponent as TrashIcon } from '../../resources/img/icons/trash.svg';
import { ReactComponent as PersonsIcon } from '../../resources/img/icons/persons-two-google.svg';
import { ReactComponent as PersonCircleIcon } from '../../resources/img/icons/person-circle.svg';
import { ReactComponent as ShieldPersonIcon } from '../../resources/img/icons/timeline-shield-person.svg';
import { ReactComponent as KeyboardArrowUpIcon } from '../../resources/img/icons/keyboard_arrow_up.svg';
import {
	chatEndedText,
	isClientWordedHandBack,
	isClientWordedTakeover,
	parseMessagePrefixes,
	SYSTEM_NOTIFICATION_USER_LEFT_CHAT,
	SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED,
	SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED,
	SYSTEM_NOTIFICATION_SUPERVISION_NOTICE
} from './messageConstants';
import { CaseHandoverSystemMessageBody } from '../caseHandover/CaseHandoverClientCards';
import { FurtherCounsellingNoticeBody } from '../furtherCounselling/FurtherCounsellingNoticeBody';
import {
	FURTHER_COUNSELLING_RECOMMENDED,
	TOPIC_DUPLICATE_STARTED
} from '../furtherCounselling/furtherCounsellingNotices';
import { isTrustedRecommendationSender } from '../furtherCounselling/furtherCounsellingRules';
import { resolveAssignedAskerDisplayName } from '../../utils/anonymousChatDisplayName';
import { getVisibleCaseHandoverInternalDetailsForViewer } from '../caseHandover/caseHandoverPrivacy';
import { neutralLegacyReasonLabel } from '../caseHandover/caseHandoverReasons';
import { createPortal } from 'react-dom';
import {
	autoUpdate,
	computePosition,
	flip,
	offset,
	shift
} from '@floating-ui/dom';
import type { Placement, VirtualElement } from '@floating-ui/dom';
import { ReactComponent as StackVerticalIcon } from '../../resources/img/icons/stack-vertical.svg';
import {
	formatMessagePersonName,
	agencyLinePartsWithI18n,
	resolveCaseCardAdvisorName,
	resolveIncomingConsultantNameForAsker,
	resolveOwnConsultantName
} from './messageNameUtils';
import { isVisibleToViewer, viewerRecipientIds } from './messageRecipients';
import { useMatrixRoomUsers } from '../../hooks/useMatrixRoomUsers';
import {
	counsellorLoginMaskFor,
	isAdviceSeekerViewer,
	isCounsellorLogin,
	maskCounsellorLogins
} from '../../utils/maskCounsellorLogins';
import { ConsultantListContext } from '../../globalState/provider/ConsultantListProvider';
import { AggregatedReaction } from '../../utils/messageRelations';
import { ReactComponent as DeliverySentIcon } from '../../resources/img/icons/delivery-sent.svg';
import { ReactComponent as DeliveryReadIcon } from '../../resources/img/icons/delivery-read.svg';
import { ReactComponent as DeliveryFailedIcon } from '../../resources/img/icons/delivery-failed.svg';
import {
	CarimatAvatar,
	CarimatHeader,
	CarimatMessageBubble
} from '../carimat/CarimatMessageFrame';
import { ReactComponent as HandoverTopicIcon } from '../../resources/img/icons/case-handover/case-handover.svg';
import { ReactComponent as AcceptanceTopicIcon } from '../../resources/img/icons/case-handover/case-accepted.svg';
import { MessageDateDivider } from './MessageDateDivider';
import AddReactionOutlinedIcon from '@mui/icons-material/AddReactionOutlined';
import { EmojiPickerPopup } from '../messageSubmitInterface/inputField/EmojiPickerPopup';
import { getQuickEmojis, rememberEmoji } from '../../utils/recentEmojis';
import {
	directAvatarChoice,
	memberAvatarChoice
} from '../../utils/sessionAvatarChoice';
import { chosenAvatarOf, counsellorChoiceOf } from '../../utils/avatarChoice';
import {
	PassageReplyBlocks,
	type PassageReply
} from '../selectionReply/PassageReplyBlocks';
import {
	applyPassageBlursToHtml,
	type PassageBlur
} from '../selectionReply/passageBlur';
import { isReadOnlyLiveChat } from '../sessionsList/finishedLiveChat';

// Slack-style long-press on the bubble opens the message action menu.
const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

const logger = getMatrixClientLogger();

/**
 * The body a message starts its very first render with.
 *
 * `null` means "not known yet" and is only correct while a decryption is
 * genuinely pending. Anything that needs no decryption is resolved immediately,
 * because the alternative — filling it from an effect — draws the bubble, the
 * timestamp and the read receipts one tick before the text exists (#1253).
 */
export const initialDecryptedBody = (
	isE2eeEnabled: boolean,
	message?: string
): string | null | undefined => (isE2eeEnabled && message ? null : message);

// Open state (Figma 666:25242): the library kebab on a primary-container pill.
const ActiveKebabIcon = () => (
	<span className="messageItem__kebabIconActive" aria-hidden>
		<StackVerticalIcon />
	</span>
);

const MenuReplyDirectIcon = () => (
	<svg width="18" height="14" viewBox="0 0 18 14" fill="none" aria-hidden>
		<path
			d="M16 14V10C16 9.16667 15.7083 8.45833 15.125 7.875C14.5417 7.29167 13.8333 7 13 7H3.825L7.425 10.6L6 12L0 6L6 0L7.425 1.4L3.825 5H13C14.3833 5 15.5625 5.4875 16.5375 6.4625C17.5125 7.4375 18 8.61667 18 10V14H16Z"
			fill="#4B515A"
		/>
	</svg>
);
const MenuReplyThreadIcon = () => <ThreadEntryIcon aria-hidden />;
const MenuForwardIcon = () => <ArrowForwardIcon aria-hidden />;
const MenuEditIcon = () => <PenIcon aria-hidden />;
const MenuDeleteIcon = () => <TrashIcon aria-hidden />;

const VisibilityPeopleIcon = () => <PersonsIcon aria-hidden />;

const VisibilityClientIcon = () => <PersonCircleIcon aria-hidden />;

const VisibilityCounsellorIcon = () => (
	<svg
		width="9"
		height="14"
		viewBox="0 0 9 14"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<path
			d="M4.33333 0C4.88889 0 5.36111 0.194444 5.75 0.583333C6.13889 0.972222 6.33333 1.44444 6.33333 2C6.33333 2.55556 6.13889 3.02778 5.75 3.41667C5.36111 3.80556 4.88889 4 4.33333 4C3.77778 4 3.30556 3.80556 2.91667 3.41667C2.52778 3.02778 2.33333 2.55556 2.33333 2C2.33333 1.44444 2.52778 0.972222 2.91667 0.583333C3.30556 0.194444 3.77778 0 4.33333 0ZM4.33333 4.66667C4.85556 4.66667 5.37222 4.72778 5.88333 4.85C6.39444 4.97222 6.85556 5.14444 7.26667 5.36667C7.68889 5.57778 8.02778 5.82778 8.28333 6.11667C8.53889 6.40556 8.66667 6.72222 8.66667 7.06667V10.9333C8.66667 11.1222 8.62222 11.3083 8.53333 11.4917C8.44444 11.675 8.32222 11.8444 8.16667 12C8.01111 12.1556 7.83056 12.3 7.625 12.4333C7.41944 12.5667 7.18889 12.6889 6.93333 12.8V11.3C6.93333 10.8778 6.64167 10.5333 6.05833 10.2667C5.475 10 4.9 9.86667 4.33333 9.86667C3.77778 9.86667 3.24167 9.98056 2.725 10.2083C2.20833 10.4361 1.88889 10.7333 1.76667 11.1C2.18889 11.2667 2.62222 11.3833 3.06667 11.45C3.51111 11.5167 3.96667 11.5556 4.43333 11.5667H5V13.3C4.92222 13.3222 4.84167 13.3333 4.75833 13.3333H4.5C4.1 13.3333 3.64167 13.2889 3.125 13.2C2.60833 13.1111 2.11667 12.9722 1.65 12.7833C1.18333 12.5944 0.791667 12.3472 0.475 12.0417C0.158333 11.7361 0 11.3667 0 10.9333V7.06667C0 6.72222 0.127778 6.40556 0.383333 6.11667C0.638889 5.82778 0.972222 5.57778 1.38333 5.36667C1.80556 5.14444 2.27222 4.97222 2.78333 4.85C3.29444 4.72778 3.81111 4.66667 4.33333 4.66667ZM4.33333 8.66667C4.7 8.66667 5.01389 8.53611 5.275 8.275C5.53611 8.01389 5.66667 7.7 5.66667 7.33333C5.66667 6.96667 5.53611 6.65278 5.275 6.39167C5.01389 6.13056 4.7 6 4.33333 6C3.96667 6 3.65278 6.13056 3.39167 6.39167C3.13056 6.65278 3 6.96667 3 7.33333C3 7.7 3.13056 8.01389 3.39167 8.275C3.65278 8.53611 3.96667 8.66667 4.33333 8.66667Z"
			fill="#4C555F"
		/>
	</svg>
);

const VisibilityModeratorIcon = () => <ShieldPersonIcon aria-hidden />;

const ChevronIcon = ({ className }: { className?: string }) => (
	<KeyboardArrowUpIcon className={className} aria-hidden />
);

export interface VideoCallMessageDTO {
	eventType: 'IGNORED_CALL';
	initiatorMatrixUserId: string;
	initiatorUserName: string;
}

export interface MessageItem {
	_id: string;
	message: string;
	messageDate: PrettyDate;
	messageTime: string;
	displayName: string;
	username: string;
	askerMatrixUserId?: string;
	userId: string;
	consultant?: {
		username: string;
	};
	groupId?: string;
	isNotRead: boolean;
	alias?: {
		videoCallMessageDTO?: VideoCallMessageDTO;
		content?: string;
		messageType: ALIAS_MESSAGE_TYPES;
	};
	attachments?: ChatAttachment[];
	/**
	 * Set only in rooms where the AI image check applies (ADR-019, Träger ×
	 * chat type): shows the safety mark next to the delivery checks.
	 */
	aiImageCheck?: AiImageCheckState;
	file?: ChatFile;
	t:
		| null
		| 'e2e'
		| 'rm'
		| 'room-removed-read-only'
		| 'room-set-read-only'
		| 'blur-removed'
		/* Frontend-rendered: archived Teamberatung (teamArchivedNotice.ts). */
		| 'team-archived';
	/**
	 * `team-archived` only: the server's archive date, or null when unknown.
	 * Kept apart from `messageTime`, which may be a synthetic ordering time.
	 */
	teamArchiveDate?: string | null;
	rid: string;
	isVideoActive?: boolean;
	callLifecycle?: CallLifecycleMessage;
	/** Relations foundation (#435): id of the replied-to event, if a reply. */
	replyToEventId?: string | null;
	/**
	 * Selection reply: the passage of the replied-to message the sender
	 * marked. When set, the in-bubble quote shows this passage instead of the
	 * start of the whole message.
	 */
	replyExcerpt?: string | null;
	/**
	 * Selection reply: several marked passages answered in this one message,
	 * each with its own comment (text or voice note).
	 */
	passageReplies?: PassageReply[] | null;
	/**
	 * #2494 *9: this row is the notice that a blur was lifted (`t` is
	 * `blur-removed`); whose message is readable again.
	 */
	blurRemoved?: {
		targetEventId?: string | null;
		/** Matrix ID of that message's sender: the session alias applies. */
		targetSenderId?: string | null;
		targetSenderName?: string;
	};
	/**
	 * Passages a moderator blurred: shown as blurred random characters for
	 * everyone. Positions only, never the hidden text.
	 */
	passageBlurs?: PassageBlur[] | null;
	/** MSC3440: thread root event id when the message is a thread reply. */
	threadRootEventId?: string | null;
	/** Editing (m.replace, #435): true when a later m.replace was applied. */
	isEdited?: boolean;
	/** An `m.notice` (bot or server notice); never forwarded. */
	isNotice?: boolean;
	/** P1 v2.0.21 (FE#2926): this message is a forwarded copy. */
	forwarded?: ForwardOrigin | null;
	/** The text cannot be read yet: still being opened, or without a key. */
	isLocked?: boolean;
	/**
	 * #2976: Matrix id of the message a forwarded copy was made from; `null`
	 * when the copy does not say, not set when this is no copy.
	 */
	forwardOriginEventId?: string | null;
	/** #1827: this device has no room key for the message (not an error). */
	undecryptableReason?: 'missing-key';
	/** #1869: sent by a temporary account and deleted together with it. */
	isTemporary?: boolean;
}

interface MessageItemComponentProps extends MessageItem {
	isOnlyEnquiry?: boolean;
	/** Keep the complete enquiry visible while deciding whether to accept it. */
	showFullContent?: boolean;
	hideSystemMessages?: boolean;
	isMyMessage: boolean;
	clientName: string;
	isUserBanned: boolean;
	renderMode?: 'main' | 'thread';
	threadsEnabled?: boolean;
	threadRootId?: string | null;
	forceShow?: boolean;
	threadSummary?: {
		replyCount: number;
		lastReplyText: string;
	};
	onOpenThread?: (opener?: HTMLElement) => void;
	/**
	 * FE#2321: false for a supervisor or read-only viewer. They may still
	 * open an existing thread to read it, but get no "Reply in thread".
	 */
	canReplyInThread?: boolean;
	/** Relations foundation (#435): this message replies to that event. */
	replyToEventId?: string | null;
	/** Resolved quote of the replied-to message (author + text), if known. */
	replyQuote?: { author: string; text: string } | null;
	/**
	 * Selection reply: jump back to the quoted passage. When set, the
	 * in-bubble quote is a button.
	 */
	onJumpToReplyQuote?: () => void;
	/** Selection reply: back from one of `passageReplies` to its passage. */
	onJumpToPassage?: (reply: PassageReply) => void;
	/** Moderators: blurred passages are buttons that offer "Remove blur". */
	canRemovePassageBlur?: boolean;
	/** Start a direct reply to THIS message (wires the composer). */
	onReplyDirect?: () => void;
	/** Start editing THIS message (wires the composer, own messages only). */
	onEditDirect?: () => void;
	/** Delete THIS message via Matrix redact (own messages only, #827). */
	onDeleteDirect?: () => void;
	/** Reactions (m.annotation, #435): aggregated pills for this message. */
	reactions?: AggregatedReaction[];
	/** Add own reaction with the given emoji key. */
	onReact?: (key: string) => void;
	/** Remove own reaction by redacting the given reaction event id. */
	onUnreact?: (reactionEventId: string) => void;
	/** Send failure: cross instead of checkmarks in the bubble time rail. */
	sendFailed?: boolean;
	/**
	 * This client could not decrypt the Matrix event (UTD). Rendered with the
	 * failure cross while the adjacent decryption card explains that the
	 * incoming message is unavailable.
	 */
	encryptionBroke?: boolean;
	handleDecryptionErrors: (
		id: string,
		messageTime: string,
		error: TError
	) => void;
	handleDecryptionSuccess: (id: string) => void;
	e2eeParams: e2eeParams & { subscriptionKeyLost: boolean };
	/**
	 * The row is shown in the Activity Timeline preview, outside its
	 * conversation (#420 / #1824). Undefined in the chat.
	 * - `read`: nothing in the row may write — no action menu, no reacting,
	 *   no joining a call, no consent or notification setup. Reading stays.
	 * - `interactive`: the message actions whose handlers are wired (reply,
	 *   edit, delete, react, open thread) work as in the chat, but nothing
	 *   that leaves the Timeline is offered — no call join, no consent or
	 *   notification setup, no Erstantwort actions, no menu entry without a
	 *   handler here.
	 */
	previewMode?: 'read' | 'interactive';
	/**
	 * P1 v2.0.21 (FE#2926): "Nachricht weiterleiten" starts the selection
	 * with this message. Only wired in internal group chats
	 * (`messageForward/forwardRules.ts`); without it the entry is not offered.
	 */
	onForward?: () => void;
	/** While messages are picked for forwarding the row has no menu. */
	selectionMode?: boolean;
	/**
	 * #2976: the row sits in a side room (supervision or the team chat), so
	 * the AI image check follows that chat type's switch, as uploads do.
	 */
	sideRoom?: 'supervision' | 'team';
}

export const MessageItemComponent = ({
	_id,
	alias,
	userId,
	message,
	messageDate,
	messageTime,
	isMyMessage: isOwnEvent,
	showFullContent = false,
	hideSystemMessages = false,
	displayName,
	username,
	askerMatrixUserId,
	attachments,
	aiImageCheck,
	file,
	isNotRead,
	t,
	teamArchiveDate,
	rid,
	handleDecryptionErrors,
	handleDecryptionSuccess,
	e2eeParams,
	isVideoActive,
	isUserBanned,
	callLifecycle,
	renderMode = 'main',
	threadsEnabled = true,
	threadRootId,
	forceShow = false,
	threadSummary,
	onOpenThread,
	canReplyInThread = true,
	replyToEventId,
	threadRootEventId,
	isEdited,
	isTemporary,
	replyQuote,
	replyExcerpt,
	onJumpToReplyQuote,
	onJumpToPassage,
	passageReplies,
	blurRemoved,
	passageBlurs,
	canRemovePassageBlur,
	onReplyDirect,
	onEditDirect,
	onDeleteDirect,
	reactions,
	onReact,
	onUnreact,
	sendFailed,
	encryptionBroke,
	previewMode,
	onForward,
	selectionMode = false,
	forwarded,
	forwardOriginEventId,
	sideRoom
}: MessageItemComponentProps) => {
	const { t: translate, i18n } = useTranslation();
	const inPreview = previewMode !== undefined;
	const readOnly = previewMode === 'read';
	// Nothing in the preview may lead out of the Timeline (#1824).
	const blocksLeavingActions = inPreview;
	const {
		activeSession,
		reloadActiveSession,
		avatarMembers = []
	} = useContext(ActiveSessionContext);
	const { userData } = useContext(UserDataContext);
	const { getSetting } = useContext(ServerSettingsContext);
	const tenant = useTenant();
	const matrixRoomUsersContext = useMatrixRoomUsers();
	const [showGrantNotifications, setShowGrantNotifications] = useState(false);
	const [deleteOverlay, setDeleteOverlay] = useState(false);
	const [isDeleteRequestInProgress, setIsDeleteRequestInProgress] =
		useState(false);
	const consultantContext = useContext(ConsultantListContext);
	// FE#2344: inside the supervision side room the author is shown exactly
	// as the panel header shows them (name, role-neutral avatar).
	const supervisionPerson = useSupervisionPerson(userId);
	const currentRecipientIdentifiers = useMemo(
		() =>
			viewerRecipientIds([
				getCurrentMatrixUserId(),
				userData?.userName,
				userData?.displayName
			]),
		[userData?.displayName, userData?.userName]
	);

	const [isExpanded, setIsExpanded] = useState(false);
	const { motionEnabled } = useMenuEffects();
	const [isActionMenuOpen, setIsActionMenuOpen] = useState(false);
	const [actionMenuPosition, setActionMenuPosition] = useState<{
		top: number;
		left: number;
	} | null>(null);
	const actionMenuRef = React.useRef<HTMLDivElement | null>(null);
	// #1081: both menus are anchored with floating-ui instead of a one-shot
	// calculation, so they follow their message while the timeline scrolls and
	// stay on screen at any menu length. The anchor is either the trigger
	// button or — for a long-press — a virtual element at the press point.
	const [actionMenuAnchor, setActionMenuAnchor] = useState<
		Element | VirtualElement | null
	>(null);
	const [actionMenuPlacement, setActionMenuPlacement] =
		useState<Placement>('right-start');
	const [actionMenuOrigin, setActionMenuOrigin] = useState('left top');
	// Quick-reaction row: the user's own recent picks, refreshed every time the
	// menu opens, plus the "more" button that hands over to the full picker.
	const [quickEmojis, setQuickEmojis] = useState<string[]>(getQuickEmojis);
	const [isQuickEmojiPickerOpen, setIsQuickEmojiPickerOpen] = useState(false);
	const quickEmojiMoreRef = React.useRef<HTMLButtonElement | null>(null);
	const [isVisibilityMenuOpen, setIsVisibilityMenuOpen] = useState(false);
	const [visibilityMenuPosition, setVisibilityMenuPosition] = useState<{
		top: number;
		left: number;
	} | null>(null);
	const visibilityMenuRef = React.useRef<HTMLDivElement | null>(null);
	const [visibilityMenuAnchor, setVisibilityMenuAnchor] =
		useState<Element | null>(null);
	const [visibilityMenuPlacement, setVisibilityMenuPlacement] =
		useState<Placement>('right-start');
	const [visibilityMenuOrigin, setVisibilityMenuOrigin] =
		useState('left top');
	const resetMessageMenus = useCallback(() => {
		setIsActionMenuOpen(false);
		setIsVisibilityMenuOpen(false);
		setActionMenuPosition(null);
		setVisibilityMenuPosition(null);
	}, []);
	const closeMessageMenus = useCallback(() => {
		const anchor = isActionMenuOpen
			? actionMenuAnchor
			: visibilityMenuAnchor;
		resetMessageMenus();
		if (anchor instanceof HTMLElement) anchor.focus();
	}, [
		isActionMenuOpen,
		actionMenuAnchor,
		visibilityMenuAnchor,
		resetMessageMenus
	]);
	useEffect(() => {
		if (!isActionMenuOpen && !isVisibilityMenuOpen) return;
		const onKey = (event: KeyboardEvent) => {
			const menu = isActionMenuOpen
				? actionMenuRef.current
				: visibilityMenuRef.current;
			if (
				menu?.contains(event.target as Node) &&
				['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
			) {
				const items = Array.from(
					menu.querySelectorAll<HTMLElement>(
						'button:not(:disabled), a[href]'
					)
				);
				const index = items.indexOf(
					document.activeElement as HTMLElement
				);
				const next =
					event.key === 'Home'
						? 0
						: event.key === 'End'
							? items.length - 1
							: (index +
									(event.key === 'ArrowDown' ? 1 : -1) +
									items.length) %
								items.length;
				event.preventDefault();
				items[next]?.focus();
			}

			if (
				event.key === 'Escape' &&
				!event.defaultPrevented &&
				!isQuickEmojiPickerOpen
			) {
				event.preventDefault();
				closeMessageMenus();
			}
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	}, [
		isActionMenuOpen,
		isVisibilityMenuOpen,
		isQuickEmojiPickerOpen,
		closeMessageMenus
	]);
	const actionMenuReady = isActionMenuOpen && Boolean(actionMenuPosition);
	const visibilityMenuReady =
		isVisibilityMenuOpen && Boolean(visibilityMenuPosition);
	useEffect(() => {
		const menu = actionMenuReady
			? actionMenuRef.current
			: visibilityMenuReady
				? visibilityMenuRef.current
				: null;
		menu?.querySelector<HTMLElement>(
			'button:not(:disabled), a[href]'
		)?.focus();
	}, [actionMenuReady, visibilityMenuReady]);
	// Slack-style long-press on the bubble opens the action menu (mobile).
	const longPressTimerRef = React.useRef<number | null>(null);
	const longPressStartRef = React.useRef<{ x: number; y: number } | null>(
		null
	);
	const longPressFiredRef = React.useRef(false);
	const [expandedVisibilitySections, setExpandedVisibilitySections] =
		useState<{
			clients: boolean;
			counsellors: boolean;
			moderators: boolean;
		}>({
			clients: true,
			counsellors: true,
			moderators: true
		});

	const { isE2eeEnabled } = useContext(E2EEContext);

	const [decryptedMessage, setDecryptedMessage] = useState<
		string | null | undefined
	>(() => initialDecryptedBody(isE2eeEnabled, message));

	// Character limit for collapsing messages; 0 from the platform setting means
	// never, which no text length can exceed.
	const { collapseThreshold, widthStyle: messageWidthStyle } =
		useChatMessageDisplayConfig();
	const MESSAGE_CHAR_LIMIT = collapseThreshold || Infinity;

	// Reset expanded state only when message ID changes (not when message content changes)
	useEffect(() => {
		setIsExpanded(false);
	}, [_id]);

	useEffect(() => {
		if (isActionMenuOpen) {
			// Re-read on open: an emoji picked in the composer (or on another
			// message) must show up here without a reload.
			setQuickEmojis(getQuickEmojis());
			return;
		}
		setIsQuickEmojiPickerOpen(false);
	}, [isActionMenuOpen, closeMessageMenus, actionMenuAnchor]);

	/** React with `emoji` and promote it to the front of the recent list. */
	const applyQuickReaction = useCallback(
		(emoji: string) => {
			rememberEmoji(emoji);
			setQuickEmojis(getQuickEmojis());
			onReact?.(emoji);
			setIsQuickEmojiPickerOpen(false);
			closeMessageMenus();
		},
		[onReact, closeMessageMenus]
	);

	useEffect(() => {
		if (!isActionMenuOpen) {
			return;
		}
		const handleOutsideClick = (event: MouseEvent) => {
			const target = event.target as Node | null;
			if (!target) {
				return;
			}
			// The full emoji picker portals to <body>, so it sits outside the
			// menu element. Without this exemption picking an emoji from it
			// would close the menu (and unmount the picker) on mousedown,
			// before the click that selects the emoji ever lands.
			if (
				target instanceof Element &&
				target.closest('[data-testid="emoji-picker-popup"]')
			) {
				return;
			}
			if (
				!actionMenuRef.current?.contains(target) &&
				!(
					actionMenuAnchor instanceof HTMLElement &&
					actionMenuAnchor.contains(target)
				)
			) {
				event.preventDefault();
				closeMessageMenus();
			}
		};
		document.addEventListener('mousedown', handleOutsideClick);
		return () =>
			document.removeEventListener('mousedown', handleOutsideClick);
	}, [isActionMenuOpen, closeMessageMenus, actionMenuAnchor]);

	useEffect(() => {
		if (!isVisibilityMenuOpen) {
			return;
		}
		const handleOutsideClick = (event: MouseEvent) => {
			const target = event.target as Node | null;
			if (!target) {
				return;
			}
			if (
				!visibilityMenuRef.current?.contains(target) &&
				!visibilityMenuAnchor?.contains(target)
			) {
				event.preventDefault();
				closeMessageMenus();
				setVisibilityMenuPosition(null);
			}
		};
		document.addEventListener('mousedown', handleOutsideClick);
		return () =>
			document.removeEventListener('mousedown', handleOutsideClick);
	}, [isVisibilityMenuOpen, closeMessageMenus, visibilityMenuAnchor]);

	useEffect(
		() => () => {
			if (longPressTimerRef.current !== null) {
				window.clearTimeout(longPressTimerRef.current);
			}
		},
		[]
	);

	useEffect((): (() => void) | void => {
		if (!isE2eeEnabled || !message) {
			setDecryptedMessage(message);
			return;
		}

		/* A decryption that resolves late must not overwrite the body of the
		   message that replaced it. Without this, a slow result can land after
		   the component has already moved on (#1253). */
		let cancelled = false;

		decryptText(
			message,
			e2eeParams.keyID,
			e2eeParams.key,
			e2eeParams.encrypted,
			t === 'e2e'
		)
			.catch((e) => {
				if (!(e instanceof MissingKeyError)) {
					handleDecryptionErrors(_id, messageTime, {
						name: e.name,
						message: e.message,
						stack: e.stack,
						level: ERROR_LEVEL_WARN
					});
				}

				return translate('e2ee.message.encryption.text');
			})
			.then((text) => {
				if (cancelled) {
					return;
				}
				setDecryptedMessage(text);
				handleDecryptionSuccess(_id);
			});

		return () => {
			cancelled = true;
		};
	}, [
		translate,
		message,
		t,
		isE2eeEnabled,
		handleDecryptionErrors,
		e2eeParams.keyID,
		e2eeParams.key,
		e2eeParams.encrypted,
		messageTime,
		_id,
		handleDecryptionSuccess
	]);

	// Text that needs no decryption is shown in the update that brings it. The
	// state above follows one render later, and the row would grow after the
	// chat has already scrolled to its end.
	const messageBody = isE2eeEnabled ? decryptedMessage : message;

	const parsedMessage = useMemo(
		() => parseMessagePrefixes(messageBody),
		[messageBody]
	);
	/* #1188: a system notice belongs to the conversation, not to the account
	   that happened to post it. Laid out as "mine", the takeover notice lost
	   its header and sat on the right for the counsellor who took the case. */
	/* Frank, 2 Dec 2026: the further-counselling recommendation is the
	   counsellor's own act, so it is drawn as their message (right for them,
	   left with their name for the asker), not as a Carimat platform notice.
	   Only from the assigned counsellor; anything else stays a notice. */
	const isCounsellorRecommendation =
		parsedMessage.systemNotificationFurtherCounselling?.type ===
			FURTHER_COUNSELLING_RECOMMENDED &&
		isTrustedRecommendationSender({
			senderId: userId,
			consultantMatrixUserId: activeSession?.item?.consultantMatrixUserId
		});
	const rendersInCarimatFrame =
		parsedMessage.isSystemNotification && !isCounsellorRecommendation;
	const isMyMessage = isOwnEvent && !rendersInCarimatFrame;
	/* #1869 / ORISO-UserService#1486: messages that go with a temporary
	   account carry the "Temporär" pill — the guest's own, and on the
	   counsellor's side the guest's in a 1:1 conversation. */
	const viewerIsAsker = hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData);
	const { account: ownTemporaryAccount } = useOwnTemporaryAccount(
		viewerIsAsker && !activeSession?.isGroup
	);
	const showTemporaryMarker =
		Boolean(isTemporary) ||
		(!parsedMessage.isSystemNotification &&
			!activeSession?.isGroup &&
			(isMyMessage
				? viewerIsAsker && retentionOf(ownTemporaryAccount) === 'delete'
				: !viewerIsAsker &&
					retentionOf(activeSession?.user?.temporaryAccount) ===
						'delete'));
	const roomUser = useMemo(() => {
		if (!matrixRoomUsersContext?.users?.length) {
			return null;
		}
		return (
			matrixRoomUsersContext.users.find(
				(entry) => entry?._id === userId
			) ||
			matrixRoomUsersContext.users.find(
				(entry) => entry?.username === username
			) ||
			null
		);
	}, [matrixRoomUsersContext?.users, userId, username]);
	const consultantMatch = useMemo(() => {
		const consultantList = consultantContext?.consultantList || [];
		if (!consultantList.length) {
			return null;
		}
		const normalize = (value?: string) =>
			(value || '').trim().toLowerCase().replace(/^@/, '').split(':')[0];
		const targetUsername = normalize(username);
		const targetDisplayName = normalize(displayName);
		return (
			consultantList.find(
				(entry) => normalize(entry?.username) === targetUsername
			) ||
			consultantList.find(
				(entry) => normalize(entry?.rawUsername) === targetUsername
			) ||
			consultantList.find(
				(entry) =>
					normalize(entry?.consultantDisplayName) ===
					targetDisplayName
			) ||
			consultantList.find((entry) => entry?.value === userId) ||
			null
		);
	}, [consultantContext?.consultantList, displayName, userId, username]);
	const normalizeAudienceLabel = useCallback(
		(rawValue: string) => {
			const trimmed = (rawValue || '').trim();
			if (!trimmed) {
				return '';
			}
			if (trimmed.toLowerCase() === '__all__') {
				return translate('message.audience.all');
			}
			let normalized = trimmed;
			if (normalized.startsWith('@')) {
				normalized = normalized.slice(1);
			}
			if (normalized.includes(':')) {
				normalized = normalized.split(':')[0];
			}
			normalized = normalized.replace(/[_-]+/g, ' ').trim();
			const roleSplitMatch = normalized.match(
				/^(.*?)(consultant|user|supervisor|moderator)(\d*)$/i
			);
			if (roleSplitMatch?.[1] && roleSplitMatch?.[2]) {
				normalized = `${roleSplitMatch[1]} ${roleSplitMatch[2]}${
					roleSplitMatch[3] || ''
				}`;
			}
			return normalized || trimmed;
		},
		[translate]
	);
	const makeComparableAudienceLabel = useCallback(
		(value: string) =>
			`${value || ''}`
				.toLowerCase()
				.replace(/\s+/g, '')
				.replace(/[^a-z0-9]/gi, ''),
		[]
	);
	const senderComparableLabels = useMemo(() => {
		const values = [displayName, username, userId];
		return new Set(
			values
				.map((value) => normalizeAudienceLabel(`${value || ''}`))
				.filter(Boolean)
				.map((value) => makeComparableAudienceLabel(value))
				.filter(Boolean)
		);
	}, [
		displayName,
		makeComparableAudienceLabel,
		normalizeAudienceLabel,
		userId,
		username
	]);
	const rawVisibleAudienceLabels = useMemo(() => {
		return parsedMessage.visibleToUserIds
			.map((entry) => normalizeAudienceLabel(entry))
			.filter(Boolean);
	}, [normalizeAudienceLabel, parsedMessage.visibleToUserIds]);
	const visibleAudienceLabels = useMemo(() => {
		return rawVisibleAudienceLabels
			.filter(
				(label) =>
					!(
						isMyMessage &&
						senderComparableLabels.has(
							makeComparableAudienceLabel(label)
						)
					)
			)
			.filter(Boolean);
	}, [
		isMyMessage,
		makeComparableAudienceLabel,
		rawVisibleAudienceLabels,
		senderComparableLabels
	]);
	const getAudienceRoleFromLabel = useCallback(
		(rawLabel: string): 'clients' | 'counsellors' | 'moderators' => {
			const normalized = `${rawLabel || ''}`.toLowerCase();
			if (
				normalized.includes('moderator') ||
				normalized.includes('supervisor')
			) {
				return 'moderators';
			}
			if (
				normalized.includes('counsellor') ||
				normalized.includes('counselor') ||
				normalized.includes('consultant') ||
				normalized.includes('berater')
			) {
				return 'counsellors';
			}
			return 'clients';
		},
		[]
	);
	/**
	 * Whether this message goes to *everyone* in the room.
	 *
	 * Lifted out of `visibilityGroups` so the render condition can read it too:
	 * the visibility chip exists to mark a message only **some** participants
	 * can see, so showing it with the label "Alle" states the opposite of what
	 * the chip means.
	 *
	 * `__all__` is the explicit marker; an empty recipient list in a group is
	 * the implicit one (nothing was restricted, so everyone is addressed).
	 */
	const isAllAudienceSelected = useMemo(() => {
		const includesAllAudience = parsedMessage.visibleToUserIds.some(
			(entry) => `${entry || ''}`.trim().toLowerCase() === '__all__'
		);
		const assumeAllAudienceByDefault =
			parsedMessage.visibleToUserIds.length === 0 &&
			!!activeSession?.isGroup;
		return includesAllAudience || assumeAllAudienceByDefault;
	}, [parsedMessage.visibleToUserIds, activeSession?.isGroup]);
	const visibilityGroups = useMemo(() => {
		const selectedComparableLabels = new Set(
			visibleAudienceLabels.map((entry) =>
				makeComparableAudienceLabel(entry)
			)
		);
		const allCandidates = new Map<string, string>();
		const addCandidate = (rawValue?: string | null) => {
			const label = normalizeAudienceLabel(`${rawValue || ''}`);
			if (!label) {
				return;
			}
			const compact = label.trim();
			const compactLower = compact.toLowerCase();
			if (
				compactLower === 'all' ||
				compactLower.startsWith('enc.') ||
				compactLower.includes('.onugc')
			) {
				return;
			}
			const key = makeComparableAudienceLabel(compact);
			if (!key) {
				return;
			}
			if (senderComparableLabels.has(key)) {
				return;
			}
			const existing = allCandidates.get(key);
			if (!existing) {
				allCandidates.set(key, compact);
				return;
			}
			const shouldReplace =
				(/\s/.test(compact) && !/\s/.test(existing)) ||
				compact.length > existing.length;
			if (shouldReplace) {
				allCandidates.set(key, compact);
			}
		};

		visibleAudienceLabels.forEach((label) => addCandidate(label));
		addCandidate(activeSession?.user?.username);
		addCandidate(activeSession?.consultant?.displayName);
		addCandidate(activeSession?.consultant?.username);

		(activeSession?.item?.moderators || []).forEach((moderatorId) => {
			const roomMatch = (matrixRoomUsersContext?.users || []).find(
				(entry) => entry?._id === moderatorId
			);
			addCandidate(
				roomMatch?.displayName || roomMatch?.username || moderatorId
			);
		});

		(consultantContext?.consultantList || []).forEach((entry) => {
			addCandidate(entry?.consultantDisplayName);
		});

		type AudienceChipEntry = { label: string; selected: boolean };
		const clients: AudienceChipEntry[] = [];
		const counsellors: AudienceChipEntry[] = [];
		const moderators: AudienceChipEntry[] = [];

		Array.from(allCandidates.values())
			.sort((a, b) => a.localeCompare(b))
			.forEach((label) => {
				const role = getAudienceRoleFromLabel(label);
				const isSelected =
					isAllAudienceSelected ||
					selectedComparableLabels.has(
						makeComparableAudienceLabel(label)
					);
				const chip = { label, selected: isSelected };
				if (role === 'moderators') {
					moderators.push(chip);
					return;
				}
				if (role === 'counsellors') {
					counsellors.push(chip);
					return;
				}
				clients.push(chip);
			});

		return {
			clients,
			counsellors,
			moderators
		};
	}, [
		activeSession?.consultant?.displayName,
		activeSession?.consultant?.username,
		activeSession?.item?.moderators,
		activeSession?.user?.username,
		consultantContext?.consultantList,
		makeComparableAudienceLabel,
		getAudienceRoleFromLabel,
		normalizeAudienceLabel,
		matrixRoomUsersContext?.users,
		senderComparableLabels,
		visibleAudienceLabels,
		// `parsedMessage.visibleToUserIds` and `activeSession?.isGroup` moved out
		// with `isAllAudienceSelected`; this memo now depends on the derived
		// value instead of on both inputs.
		isAllAudienceSelected
	]);
	const visibleAudienceSummaryLabels = useMemo(() => {
		const sourceLabels =
			visibleAudienceLabels.length > 0
				? visibleAudienceLabels
				: rawVisibleAudienceLabels;
		const grouped = {
			clients: [] as string[],
			counsellors: [] as string[],
			moderators: [] as string[]
		};
		sourceLabels.forEach((label) => {
			const role = getAudienceRoleFromLabel(label);
			grouped[role].push(label);
		});
		const summary: string[] = [];
		(['clients', 'counsellors', 'moderators'] as const).forEach((role) => {
			const entries = grouped[role];
			if (entries.length === 0) {
				return;
			}
			if (entries.length === 1) {
				summary.push(entries[0]);
				return;
			}
			const roleLabel =
				role === 'clients'
					? translate('message.audience.clients')
					: role === 'counsellors'
						? translate('message.audience.counsellors')
						: translate('message.audience.moderators');
			summary.push(`${entries.length} ${roleLabel}`);
		});
		if (
			summary.length === 0 &&
			rawVisibleAudienceLabels.length === 0 &&
			activeSession?.isGroup
		) {
			summary.push(translate('message.audience.all'));
		}
		return summary;
	}, [
		activeSession?.isGroup,
		getAudienceRoleFromLabel,
		rawVisibleAudienceLabels,
		translate,
		visibleAudienceLabels
	]);

	/**
	 * The rendered body is a pure function of the decrypted text, so it is
	 * derived here rather than pushed into state by an effect. As state it
	 * needed a second tick after decryption before the body existed, which is
	 * the window the empty bubble was drawn in (#1253).
	 *
	 * An `[image: <url>]` marker (the composer's "Add image" button) is left as
	 * the text the sender wrote and never becomes an `<img>` (#1085): the URL
	 * names an arbitrary host, so rendering it made every reader's browser
	 * report IP address and read time to that host from an end-to-end-encrypted
	 * chat, past the media scanner (ADR-019). Pictures arrive as attachments.
	 * The text is wrapped in an escaped placeholder span so it takes the same
	 * route through this function as the old `<img>` did and adds no
	 * characters to stored passage-blur offsets.
	 */
	const renderedMessage = useMemo<string | null>((): string | null => {
		const escapeHtmlText = (content: string) =>
			content
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;');
		const renderImageMarkers = (content: string) =>
			content.replace(
				/\[image:\s*(https?:\/\/[^\]\s]+)\s*\]/gi,
				(_match, imageUrl: string) =>
					`<span class="${IMAGE_PLACEHOLDER_CLASS}">[image: ${escapeHtmlText(imageUrl)}]</span>`
			);
		const decodeHtmlEntities = (content: string) => {
			if (!content || !content.includes('&')) {
				return content;
			}
			const textarea = document.createElement('textarea');
			textarea.innerHTML = content;
			return textarea.value;
		};
		const normalizeMarkTagsToHighlightTokens = (content: string) =>
			content.replace(
				/<mark([^>]*)>([\s\S]*?)<\/mark>/gi,
				(_match, attrs: string, inner: string) => {
					const styleMatch = attrs.match(
						/style\s*=\s*["']([^"']*)["']/i
					);
					const dataColorMatch = attrs.match(
						/data-color\s*=\s*["']([^"']+)["']/i
					);
					const styleColorMatch = styleMatch?.[1]?.match(
						/background-color\s*:\s*([^;]+)/i
					);
					const color =
						normalizeHighlightColor(dataColorMatch?.[1] || '') ||
						normalizeHighlightColor(styleColorMatch?.[1] || '') ||
						normalizeHighlightColor(attrs || '');
					if (!color) {
						return `<mark>${inner}</mark>`;
					}
					return `[[hl:${color}]]${inner}[[/hl]]`;
				}
			);
		const renderHighlightTokens = (content: string) =>
			content.replace(
				/\[\[hl:([^\]]+)\]\]([\s\S]*?)\[\[\/hl\]\]|\[hl:([^\]]+)\]([\s\S]*?)\[\/hl\]/gi,
				(
					_match,
					doubleBracketColorRaw: string,
					doubleBracketInner: string,
					legacyColorRaw: string,
					legacyInner: string
				) => {
					const colorRaw = doubleBracketColorRaw || legacyColorRaw;
					const inner = doubleBracketInner ?? legacyInner;
					const color = normalizeHighlightColor(colorRaw);
					if (!color) {
						return `<mark>${inner}</mark>`;
					}
					return `<span class="messageItem__highlight" data-color="${color}">${inner}</span>`;
				}
			);
		const renderAlignmentTokens = (content: string) =>
			content.replace(
				/\[\[align:(left|center|right)\]\]([\s\S]*?)\[\[\/align\]\]/gi,
				(_match, alignRaw: string, inner: string) => {
					const align = alignRaw.toLowerCase();
					if (!['left', 'center', 'right'].includes(align)) {
						return inner;
					}
					return `<div class="messageItem__align messageItem__align--${align}">${inner}</div>`;
				}
			);

		const decodedMessage = decodeHtmlEntities(
			parsedMessage.cleanedMessage || ''
		);
		const preparedMessage = renderAlignmentTokens(
			renderHighlightTokens(
				renderImageMarkers(
					normalizeMarkTagsToHighlightTokens(decodedMessage)
				)
			)
		);
		const hasRichHtml =
			/<(p|h[1-6]|strong|em|u|mark|span|blockquote|ul|ol|li|a|br|hr|img|sup|sub|code|pre)\b/i.test(
				preparedMessage
			);
		if (hasRichHtml) {
			return nameTaskListCheckboxes(
				sanitizeHtml(preparedMessage, sanitizeHtmlDefaultOptions)
			);
		}

		try {
			const rawMessageObject = markdownToDraft(
				preparedMessage,
				markdownToDraftDefaultOptions
			);
			const contentStateMessage = convertFromRaw(rawMessageObject);

			return contentStateMessage.hasText()
				? sanitizeHtml(
						renderHighlightTokens(
							urlifyLinksInText(stateToHTML(contentStateMessage))
						),
						sanitizeHtmlDefaultOptions
					)
				: '';
		} catch (error) {
			// Markdown parsing failed; fall back to the sanitized raw message.
			logger.debug(
				'Message markdown render failed, using raw text',
				error
			);
			return sanitizeHtml(preparedMessage, sanitizeHtmlDefaultOptions);
		}
		// `parsedMessage` is itself memoized on `messageBody`, so this one
		// dependency already tracks every change to the decrypted body.
	}, [parsedMessage.cleanedMessage]);

	const isSupervisorFeedback = parsedMessage.isSupervisorFeedback;
	const isSystemNotification = parsedMessage.isSystemNotification;
	const persistedHandoverGrant =
		parsedMessage.systemNotificationHandoverGrant;
	const isPersistedGrantForAsker =
		Boolean(persistedHandoverGrant) &&
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		!activeSession.isGroup &&
		notificationConversationType(activeSession) === 'AGENCY_COUNSELLING';
	const persistedAcceptance = parsedMessage.systemNotificationAcceptance;
	const isAcceptedNoticeForAsker =
		persistedAcceptance?.sessionId === activeSession.item.id &&
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		!activeSession.isGroup &&
		notificationConversationType(activeSession) === 'AGENCY_COUNSELLING';
	/* ADR-018 / ORISO-Frontend#772. Keyed off the raw body rather than off
	   `parsedMessage.systemNotificationType`, because the payload version has to
	   be inspected too: an event from a newer server must render nothing at all
	   rather than fall through to the generic system-notification chrome, which
	   would show a raw JSON blob. */
	const isErstantwortEvent = useMemo(
		() => isErstantwortMessage(messageBody),
		[messageBody]
	);
	const erstantwortModality = useMemo(
		() => notificationConversationType(activeSession),
		[activeSession]
	);
	const grantNotificationPolicy = emailCollectionSetupPolicy(
		tenant?.settings,
		erstantwortModality,
		userData
	);
	useEffect(
		() => setShowGrantNotifications(false),
		[activeSession.item.id, userData?.userId, tenant?.id, _id]
	);
	/* An Erstantwort in an internal counsellor room would be a category error —
	   INTERNAL_GROUP has no advice seeker to greet — and the catalogue silently
	   resolves anything unknown to Agency Counselling, so it would render the
	   wrong sequence rather than none. Such an event renders one neutral line
	   instead of falling through to the generic chrome (raw JSON payload).
	   Decision lives in erstantwortRoomGate.ts. */
	const erstantwortRenderMode = getErstantwortRenderModeForSession(
		isErstantwortEvent,
		activeSession,
		{
			viewerIsCounsellor: hasUserAuthority(
				AUTHORITIES.CONSULTANT_DEFAULT,
				userData
			)
		}
	);
	const isUserLeftChatEvent =
		parsedMessage.systemNotificationType ===
		SYSTEM_NOTIFICATION_USER_LEFT_CHAT;
	const isInquiryAcceptedEvent =
		parsedMessage.systemNotificationType ===
		SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED;
	const isCaseHandoverGrantedEvent =
		parsedMessage.systemNotificationType ===
		SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED;
	/* FE#1876. The recommendation card carries a button, so it is drawn only
	   for the assigned counsellor's event; anything else renders nothing. The two
	   same-topic notices are plain text for everyone. */
	const furtherCounsellingNotice =
		parsedMessage.systemNotificationFurtherCounselling;
	const isFurtherCounsellingNotice = Boolean(furtherCounsellingNotice);
	const isUntrustedRecommendation =
		furtherCounsellingNotice?.type === FURTHER_COUNSELLING_RECOMMENDED &&
		!isTrustedRecommendationSender({
			senderId: userId,
			consultantMatrixUserId: activeSession?.item?.consultantMatrixUserId
		});
	const furtherCounsellingTitle = furtherCounsellingNotice
		? translate(
				furtherCounsellingNotice.type ===
					FURTHER_COUNSELLING_RECOMMENDED
					? 'furtherCounselling.card.title'
					: furtherCounsellingNotice.type === TOPIC_DUPLICATE_STARTED
						? 'furtherCounselling.duplicate.startedTitle'
						: 'furtherCounselling.duplicate.endedTitle'
			)
		: '';
	/* T49: the supervision side room's notice is drawn with the SAME organism
	   as the main chat's Carimat message (ErstantwortSequence → pseudonymCard),
	   under the room's name — never with the generic chrome below. */
	const isSupervisionNoticeEvent =
		parsedMessage.systemNotificationType ===
		SYSTEM_NOTIFICATION_SUPERVISION_NOTICE;
	/* #2346: names only this session's own advice seeker, as the header
	   does; never in a group, never once the account is deleted. */
	const userLeftChatEventText = isUserLeftChatEvent
		? chatEndedText(
				translate,
				parsedMessage.systemNotificationEndedBy,
				hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData),
				parsedMessage.systemNotificationUsername,
				activeSession?.isGroup ? null : activeSession?.user
			)
		: '';
	/* OBP 2.1 #119: the rename notice carries names only; it is worded here,
	   in the reader's language, and then drawn by the generic chrome. */
	const consultantRenamedText =
		parsedMessage.systemNotificationConsultantRenamed
			? consultantRenamedNoticeText(
					parsedMessage.systemNotificationConsultantRenamed,
					translate
				)
			: null;
	/* #2494 *6: the swap notice carries names and the reason only; it is
	   worded here, in the reader's language, and drawn by the generic chrome. */
	const supervisorReplacedText =
		parsedMessage.systemNotificationSupervisorReplaced
			? supervisorReplacedNoticeText(
					parsedMessage.systemNotificationSupervisorReplaced,
					translate
				)
			: null;
	/* A rename event the parser rejected (blank or unchanged names) draws
	   nothing — the generic chrome would otherwise show its raw JSON. */
	const isRejectedConsultantRenamedEvent =
		parsedMessage.systemNotificationType ===
			SYSTEM_NOTIFICATION_CONSULTANT_RENAMED && !consultantRenamedText;
	/* #2252: the "new link" notice carries the link and its end only; it is
	   worded here and drawn as a notice card with the link. */
	const parsedRenewedNotice =
		parsedMessage.systemNotificationDirectInvitationRenewed;
	/* The backend posts it as the conversation's counsellor; from anyone
	   else it would be a system-styled card with a foreign link. */
	const isUntrustedRenewedNotice =
		Boolean(parsedRenewedNotice) &&
		!isTrustedRecommendationSender({
			senderId: userId,
			consultantMatrixUserId: activeSession?.item?.consultantMatrixUserId
		});
	const renewedNotice = isUntrustedRenewedNotice
		? undefined
		: parsedRenewedNotice;
	const renewedText = renewedNotice
		? directInvitationRenewedNoticeText(
				renewedNotice,
				translate,
				i18n?.language || 'de'
			)
		: null;
	const renewedBody =
		renewedNotice && renewedText ? (
			<>
				{renewedText.description}{' '}
				{/* A Timeline preview opens nothing: the link is plain text there. */}
				{blocksLeavingActions ? (
					<span>{renewedNotice.url}</span>
				) : (
					<a
						href={renewedNotice.url}
						target="_blank"
						rel="noopener noreferrer"
					>
						{renewedNotice.url}
					</a>
				)}
			</>
		) : null;
	/* #2934 (Frank, 11 Dec): notices stored before the fix may name a
	   counsellor by login. The advice seeker reads the display name or the
	   neutral label instead; the stored message stays as it is. Only the
	   server's stored text is masked, in the session language it was written
	   in; text worded here never carries a login. */
	const viewerIsAdviceSeeker = isAdviceSeekerViewer(userData);
	const storedForAdviceSeeker = (text?: string | null) =>
		text && viewerIsAdviceSeeker && isSystemNotification
			? maskCounsellorLogins(text, counsellorLoginMaskFor(activeSession))
			: text;
	/* For the advice seeker a card name that is a login in any spelling
	   (also the session counsellor's plain login) is no name at all;
	   resolveCaseCardAdvisorName then keeps only the case owner's display
	   name. */
	const cardAdvisorName =
		viewerIsAdviceSeeker &&
		parsedMessage.systemNotificationUsername &&
		(!isPublishableCounsellorName(
			parsedMessage.systemNotificationUsername
		) ||
			isCounsellorLogin(
				parsedMessage.systemNotificationUsername,
				counsellorLoginMaskFor(activeSession)
			))
			? undefined
			: parsedMessage.systemNotificationUsername;
	const systemNotificationTitle =
		renewedText?.title ||
		consultantRenamedText?.title ||
		supervisorReplacedText?.title ||
		storedForAdviceSeeker(parsedMessage.systemNotificationTitle) ||
		translate('message.systemNotificationTitle');
	const systemNotificationDescription =
		renewedText?.description ||
		consultantRenamedText?.description ||
		supervisorReplacedText?.description ||
		storedForAdviceSeeker(
			parsedMessage.systemNotificationDescription ||
				parsedMessage.cleanedMessage
		);
	const systemNotificationReasonLabel = neutralLegacyReasonLabel(
		translate,
		parsedMessage.systemNotificationReasonLabel
	);
	const systemNotificationExplanation =
		parsedMessage.systemNotificationExplanation;
	const visibleCaseHandoverInternalDetails =
		getVisibleCaseHandoverInternalDetailsForViewer(
			userData?.grantedAuthorities,
			{
				reasonLabel: systemNotificationReasonLabel,
				explanation: systemNotificationExplanation
			}
		);
	/* The stored description is frozen in the server's language; the header is
	   translated here, so the body must be too or the bubble mixes languages.
	   That holds for the counsellor's view as well (#1844). */
	const acceptedDescription = translate(
		'notifications.events.inquiryAccepted.text'
	);
	/* A takeover's stored description is the client-safe text the admin
	   configured for the reason (UserService resolves it in the session
	   language; never the internal reason or explanation). It is what the
	   advice seeker is meant to read, so the generic client wording only fills
	   in when the server sent none. */
	const caseCardAdvisorName = resolveCaseCardAdvisorName({
		cardName: cardAdvisorName,
		caseOwnerPublicName: publicCounsellorName(activeSession?.consultant),
		viewerIsCounsellor: hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		)
	});
	const systemNotificationBody = isInquiryAcceptedEvent
		? acceptedDescription
		: isClientWordedHandBack(parsedMessage)
			? caseCardAdvisorName
				? translate('caseHandover.systemMessage.handBackBody', {
						advisor: caseCardAdvisorName
					})
				: translate('caseHandover.systemMessage.handBackBodyNoName')
			: isClientWordedTakeover(parsedMessage) &&
				  !parsedMessage.systemNotificationDescription?.trim()
				? translate('caseHandover.systemMessage.tookOverBody', {
						advisor:
							caseCardAdvisorName ??
							translate('consultant.assignedLabel')
					})
				: storedForAdviceSeeker(
						parsedMessage.systemNotificationDescription
					);
	const renderedMessageWithoutPrefix =
		renderedMessage && passageBlurs?.length
			? applyPassageBlursToHtml(renderedMessage, passageBlurs, {
					label: translate('message.selectionReply.blurredLabel'),
					removeLabel: canRemovePassageBlur
						? translate('message.selectionReply.removeBlurLabel')
						: undefined,
					seed: _id
				})
			: renderedMessage;

	const hasRenderedMessage =
		renderedMessageWithoutPrefix && renderedMessageWithoutPrefix.length > 0;

	/**
	 * Two different things used to look identical here (#1253): `null` means the
	 * body is not known yet — a decryption is still in flight — while `''` means
	 * it is known and genuinely empty. Only the first must never be dressed up
	 * as a finished message.
	 */
	const isBodyResolved = messageBody !== null && messageBody !== undefined;

	const getMessageDate = () => {
		// Defence in depth (N-2): a message without a date must never send
		// the whole conversation to the error page.
		const label = messageDate?.str || messageDate?.date;
		if (label) {
			return <MessageDateDivider label={translate(label)} />;
		}
		return null;
	};

	/**
	 * The counselling centre line under the sender name (#895). Shown for
	 * messages a counsellor wrote — both to the advice seeker, who chose that
	 * agency by postcode during registration, and to the counsellor, whose own
	 * messages carry the same professional identity.
	 *
	 * Live Chat is cross-agency and registrationless, so `activeSession.agency`
	 * is simply absent until a counsellor picks the conversation up; the line
	 * then stays away rather than rendering an empty row.
	 */
	const agencyLine = useMemo(
		() => agencyLinePartsWithI18n(activeSession?.agency, translate),
		[activeSession?.agency, translate]
	);

	const getUsernameType = () => {
		if (isMyMessage) {
			return 'self';
		}
		if (displayName === 'system' || rendersInCarimatFrame) {
			return 'system';
		}
		if (isUserMessage()) {
			return 'user';
		}
		return 'consultant';
	};

	const isUserMessage = () =>
		userId === askerMatrixUserId ||
		(activeSession.isGroup &&
			!activeSession.item.moderators?.includes(userId));

	// WP-4 media check (epic ORISO-Admin#366): images from anonymous live-chat
	// guests render blurred until the counsellor reveals them (phase 1: the
	// human is the check); inline display is a per-chat-type tenant switch.
	const isLiveChatModality =
		getModality(activeSession) === Modality.LIVE_CHAT;
	const mediaChatType: MediaChatType = activeSession?.isGroup
		? 'group'
		: isLiveChatModality
			? 'anonymous'
			: 'oneOnOne';
	const getAttachmentMediaCheckState = (
		attachment: ChatAttachment
	): MediaCheckState => {
		const scannerState = attachment.mediaCheckState;
		if (scannerState === 'blocked') {
			return 'blocked';
		}
		return isLiveChatModality && !isMyMessage && isUserMessage()
			? 'unchecked'
			: 'safe';
	};
	const effectiveFeatures = useConversationFeatureSettings(tenant?.settings);
	const attachmentInlineDisplayEnabled = hasMediaInlineDisplayFeature(
		effectiveFeatures,
		mediaChatType
	);
	// #2976: the recipient's client picks the check path per room, from the
	// Träger × chat type switch — mapped like media upload, side rooms
	// included. The attachment reports the real outcome for the mark.
	const aiImageScan = useMediaAiScan(
		tenant?.settings,
		sideRoom ?? mediaChatType
	);
	const aiImageCheckActive = aiImageScan.state === 'on';
	// The AI only gets a picture whose sender allowed it when sending and has
	// not revoked since (product decision, 30 Dec 2026). For a forwarded one
	// that also goes for its first sender (31 Dec 2026).
	const encryptedPicture = attachments?.find(
		(attachment) =>
			attachment.encryptedFile &&
			(attachment.type === 'image' || file?.type?.startsWith('image/'))
	)?.encryptedFile;
	const senderAiConsent = useSenderAiConsent(
		aiImageCheckActive && !sendFailed && Boolean(encryptedPicture),
		{
			roomId: rid,
			senderId: userId,
			messageTime,
			eventId: _id,
			contentUri: encryptedPicture?.url,
			forwardOriginEventId
		}
	);
	const [aiImageCheckOutcome, setAiImageCheckOutcome] =
		useState<AiImageCheckState | null>(null);
	// An outcome counts only while the check applies to this picture.
	const aiImageCheckMark =
		aiImageCheck ??
		(senderAiConsent.state === 'given' ? aiImageCheckOutcome : null) ??
		undefined;

	const videoCallMessage: VideoCallMessageDTO = alias?.videoCallMessageDTO;
	/* ADR-018 retires the FURTHER_STEPS renderer together with the alias path
	   it keyed off: no Matrix code path produces an `alias` object, so this
	   branch never fired. `UPDATE_SESSION_DATA` shared the same renderer and is
	   still discarded below, where it always was. */
	const isUpdateSessionDataMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.UPDATE_SESSION_DATA;
	const isVideoCallMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.VIDEOCALL;
	const isUserMutedMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.USER_MUTED;
	const isE2EEActivatedMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.E2EE_ACTIVATED;
	const isReassignmentMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.REASSIGN_CONSULTANT;
	const isMasterKeyLostMessage =
		alias?.messageType === ALIAS_MESSAGE_TYPES.MASTER_KEY_LOST;
	const isAppointmentDefined =
		alias?.messageType === ALIAS_MESSAGE_TYPES.INITIAL_APPOINTMENT_DEFINED;
	const isFullWidthMessage =
		isVideoCallMessage && !videoCallMessage?.eventType;
	// Archived (as before), or a row of the client room of an ended live
	// chat (Frank, 11 Dec 2026): read-only. Its side rooms stay writable.
	const isClientRoomRow =
		Boolean(rid) &&
		(rid === activeSession?.rid ||
			rid === activeSession?.item?.matrixRoomId);
	const isReadOnlySession =
		Number(activeSession?.item?.status) === STATUS_ARCHIVED ||
		(isClientRoomRow && isReadOnlyLiveChat(activeSession));
	const canDeleteMessage =
		Boolean(onDeleteDirect) &&
		!isReadOnlySession &&
		Boolean(
			getSetting<IBooleanSetting>(SETTING_MESSAGE_ALLOWDELETING)?.value
		);
	const actionMenuItems = useMemo(
		() => [
			// Relations foundation (#435): only offer direct reply where a
			// handler is wired (main timeline; not the thread panel).
			...(onReplyDirect
				? [
						{
							key: 'reply-direct',
							label: translate('message.menu.replyDirect'),
							icon: <MenuReplyDirectIcon />
						}
					]
				: []),
			...((!inPreview || onOpenThread) && canReplyInThread
				? [
						{
							key: 'reply-thread',
							label: translate('message.menu.replyThread'),
							icon: <MenuReplyThreadIcon />
						}
					]
				: []),
			// Editing (m.replace, #435): own messages only, where a handler
			// is wired (main timeline; not the thread panel).
			...(onEditDirect
				? [
						{
							key: 'edit',
							label: translate('message.menu.edit'),
							icon: <MenuEditIcon />
						}
					]
				: []),
			// P1 v2.0.21 (FE#2926): only where a handler is wired — internal
			// group chats; a seeker's message never leaves its case.
			...(onForward && !inPreview
				? [
						{
							key: 'forward',
							label: translate('message.menu.forward'),
							icon: <MenuForwardIcon />
						}
					]
				: []),
			// Delete (#827): Matrix redact handler + allow-deleting + not archived.
			...(canDeleteMessage
				? [
						{
							key: 'delete',
							label: translate('message.menu.delete'),
							icon: <MenuDeleteIcon />
						}
					]
				: [])
		],
		[
			translate,
			onReplyDirect,
			onEditDirect,
			canDeleteMessage,
			inPreview,
			onOpenThread,
			canReplyInThread,
			onForward
		]
	);

	// #1824: the menu also carries the quick reactions, so a row whose only
	// action is reacting (a supervisor in the preview) still gets it; a row
	// with nothing to do shows no menu button and no long-press.
	const hasMenuActions =
		!readOnly &&
		!selectionMode &&
		(actionMenuItems.length > 0 || Boolean(onReact));

	const handleActionMenuItemClick = useCallback(
		(actionKey: string) => {
			closeMessageMenus();
			if (actionKey === 'reply-thread' && onOpenThread) {
				onOpenThread();
			}
			// Relations foundation (#435): direct reply finally has a handler.
			if (actionKey === 'reply-direct' && onReplyDirect) {
				onReplyDirect();
			}
			if (actionKey === 'edit' && onEditDirect) {
				onEditDirect();
			}
			if (actionKey === 'forward' && onForward) {
				onForward();
			}
			if (actionKey === 'delete' && onDeleteDirect) {
				setDeleteOverlay(true);
			}
		},
		[
			onOpenThread,
			onReplyDirect,
			onEditDirect,
			onDeleteDirect,
			onForward,
			closeMessageMenus
		]
	);

	const confirmDeleteMessage = useCallback(() => {
		if (!onDeleteDirect || isDeleteRequestInProgress) {
			return;
		}
		setIsDeleteRequestInProgress(true);
		try {
			onDeleteDirect();
			setDeleteOverlay(false);
		} finally {
			setIsDeleteRequestInProgress(false);
		}
	}, [onDeleteDirect, isDeleteRequestInProgress]);

	const deleteOverlayItem: OverlayItem = useMemo(
		() => ({
			headline: translate('message.delete.overlay.headline'),
			copy: translate('message.delete.overlay.copy'),
			svg: XIllustration,
			illustrationBackground: 'neutral',
			buttonSet: [
				{
					label: translate('message.delete.overlay.cancel'),
					function: OVERLAY_FUNCTIONS.CLOSE,
					type: BUTTON_TYPES.SECONDARY,
					disabled: isDeleteRequestInProgress
				},
				{
					label: translate('message.delete.overlay.confirm'),
					function: 'CONFIRM',
					type: BUTTON_TYPES.PRIMARY,
					disabled: isDeleteRequestInProgress
				}
			],
			handleOverlay: (functionName) => {
				if (functionName === 'CONFIRM') {
					confirmDeleteMessage();
					return;
				}
				setDeleteOverlay(false);
			}
		}),
		[confirmDeleteMessage, isDeleteRequestInProgress, translate]
	);

	/**
	 * Opens the menu against a fixed point — the long-press position. floating-ui
	 * takes a virtual element, so the same positioning path serves both the
	 * point and the button anchor below.
	 */
	const openActionMenuAt = useCallback((clientX: number, clientY: number) => {
		setIsVisibilityMenuOpen(false);
		setVisibilityMenuPosition(null);
		setVisibilityMenuAnchor(null);
		setActionMenuPlacement('right-start');
		setActionMenuAnchor({
			getBoundingClientRect: () =>
				({
					width: 0,
					height: 0,
					x: clientX,
					y: clientY,
					top: clientY,
					left: clientX,
					right: clientX,
					bottom: clientY
				}) as DOMRect
		});
		setIsActionMenuOpen(true);
	}, []);

	const toggleActionMenu = useCallback(
		(
			event: React.MouseEvent<HTMLButtonElement>,
			side: 'left' | 'right'
		) => {
			event.preventDefault();
			event.stopPropagation();
			// The trigger keeps focus, so reset without the closer's focus move.
			resetMessageMenus();
			if (isActionMenuOpen) {
				setActionMenuAnchor(null);
				return;
			}
			setVisibilityMenuAnchor(null);
			// The kebab sits outside the bubble, so the menu opens away from it:
			// to the right on the incoming side, to the left on the outgoing one.
			setActionMenuPlacement(
				side === 'left' ? 'right-start' : 'left-start'
			);
			setActionMenuAnchor(event.currentTarget);
			setIsActionMenuOpen(true);
		},
		[isActionMenuOpen, resetMessageMenus]
	);

	// Keeps the action menu on its anchor across scroll, resize and any change
	// in menu height — replacing a one-shot calculation that assumed a fixed
	// 300px menu and never ran again.
	useEffect(() => {
		const menuEl = actionMenuRef.current;
		if (!isActionMenuOpen || !actionMenuAnchor || !menuEl) {
			return undefined;
		}
		return autoUpdate(actionMenuAnchor, menuEl, () => {
			computePosition(actionMenuAnchor, menuEl, {
				strategy: 'fixed',
				placement: actionMenuPlacement,
				middleware: [
					offset(10),
					flip({
						padding: 12,
						fallbackPlacements: actionMenuPlacement.startsWith(
							'left'
						)
							? ['right-start', 'bottom-end', 'top-end']
							: ['left-start', 'bottom-start', 'top-start']
					}),
					shift({ padding: 12, crossAxis: true })
				]
			}).then(({ x, y, placement }) => {
				setActionMenuPosition({ left: x, top: y });
				setActionMenuOrigin(
					placement.startsWith('left')
						? 'right top'
						: placement.startsWith('top')
							? 'left bottom'
							: 'left top'
				);
			});
		});
	}, [isActionMenuOpen, actionMenuAnchor, actionMenuPlacement]);

	useEffect(() => {
		const menuEl = visibilityMenuRef.current;
		if (!isVisibilityMenuOpen || !visibilityMenuAnchor || !menuEl) {
			return undefined;
		}
		return autoUpdate(visibilityMenuAnchor, menuEl, () => {
			computePosition(visibilityMenuAnchor, menuEl, {
				strategy: 'fixed',
				placement: visibilityMenuPlacement,
				middleware: [offset(6), flip(), shift({ padding: 12 })]
			}).then(({ x, y, placement }) => {
				setVisibilityMenuPosition({ left: x, top: y });
				setVisibilityMenuOrigin(
					placement.startsWith('left') ? 'right top' : 'left top'
				);
			});
		});
	}, [isVisibilityMenuOpen, visibilityMenuAnchor, visibilityMenuPlacement]);

	// Slack-style long-press on the message bubble opens the action menu at
	// the press position (touch and mouse alike).
	const cancelLongPress = useCallback(() => {
		if (longPressTimerRef.current !== null) {
			window.clearTimeout(longPressTimerRef.current);
			longPressTimerRef.current = null;
		}
		longPressStartRef.current = null;
	}, []);

	const handleBubblePointerDown = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			if (
				isActionMenuOpen ||
				alias?.messageType ||
				isSystemNotification
			) {
				return;
			}
			const { clientX, clientY } = event;
			longPressFiredRef.current = false;
			longPressStartRef.current = { x: clientX, y: clientY };
			if (longPressTimerRef.current !== null) {
				window.clearTimeout(longPressTimerRef.current);
			}
			longPressTimerRef.current = window.setTimeout(() => {
				longPressTimerRef.current = null;
				longPressStartRef.current = null;
				longPressFiredRef.current = true;
				openActionMenuAt(clientX, clientY);
			}, LONG_PRESS_MS);
		},
		[
			isActionMenuOpen,
			alias?.messageType,
			isSystemNotification,
			openActionMenuAt
		]
	);

	const handleBubblePointerMove = useCallback(
		(event: React.PointerEvent<HTMLDivElement>) => {
			const start = longPressStartRef.current;
			if (!start) {
				return;
			}
			if (
				Math.abs(event.clientX - start.x) >
					LONG_PRESS_MOVE_TOLERANCE_PX ||
				Math.abs(event.clientY - start.y) > LONG_PRESS_MOVE_TOLERANCE_PX
			) {
				cancelLongPress();
			}
		},
		[cancelLongPress]
	);

	const handleBubbleContextMenu = useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			// Long-press on touch devices fires contextmenu; swallow it once
			// the menu has been opened via the long-press timer.
			if (longPressFiredRef.current || isActionMenuOpen) {
				event.preventDefault();
			}
		},
		[isActionMenuOpen]
	);

	const toggleVisibilityMenu = useCallback(
		(
			event: React.MouseEvent<HTMLButtonElement>,
			side: 'left' | 'right'
		) => {
			event.preventDefault();
			event.stopPropagation();
			resetMessageMenus();
			if (isVisibilityMenuOpen) {
				setVisibilityMenuAnchor(null);
				return;
			}
			setActionMenuAnchor(null);
			// Open beside the chip, then flip if the viewport edge requires it.
			setVisibilityMenuPlacement(
				side === 'left' ? 'right-start' : 'left-start'
			);
			setVisibilityMenuAnchor(event.currentTarget);
			setIsVisibilityMenuOpen(true);
		},
		[isVisibilityMenuOpen, resetMessageMenus]
	);
	const toggleVisibilitySection = useCallback(
		(section: 'clients' | 'counsellors' | 'moderators') => {
			setExpandedVisibilitySections((previous) => ({
				...previous,
				[section]: !previous[section]
			}));
		},
		[]
	);

	// WORKAROUND for reassignment last message bug
	// don't show this message in the session view
	if (
		alias?.messageType ===
		ALIAS_MESSAGE_TYPES.REASSIGN_CONSULTANT_RESET_LAST_MESSAGE
	) {
		return null;
	}

	const isMySession = activeSession?.consultant?.id === userData?.userId;
	const isAppointmentSet =
		alias?.messageType === ALIAS_MESSAGE_TYPES.APPOINTMENT_SET ||
		alias?.messageType === ALIAS_MESSAGE_TYPES.APPOINTMENT_RESCHEDULED ||
		alias?.messageType === ALIAS_MESSAGE_TYPES.APPOINTMENT_CANCELLED;
	const isDeleteMessage = t === 'rm';
	const isRoomRemovedReadOnly = t === 'room-removed-read-only';
	const isRoomSetReadOnly = t === 'room-set-read-only';
	const showVisibleAudience =
		visibleAudienceSummaryLabels.length > 0 &&
		// A restriction chip must only appear when the message is actually
		// restricted. Without this guard a normal group message renders
		// "visible only to: Alle", which says the opposite of what it means.
		!isAllAudienceSelected &&
		!isDeleteMessage &&
		!isSystemNotification &&
		!alias?.messageType;
	/**
	 * Who counts as an advice seeker reading this thread (#1486).
	 *
	 * A Live Chat guest holds the same `user` role as every advice seeker
	 * (#3081). Missing them here once showed the counsellor's legal name in
	 * the bubble. `SessionHeaderComponent` applies the same test.
	 */
	const isAskerViewer =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('USER');
	const resolvedIncomingAvatarChoice = activeSession?.isGroup
		? memberAvatarChoice(userId, avatarMembers)
		: activeSession
			? directAvatarChoice(userId, activeSession)
			: null;
	// A counsellor always sits on the Träger's raw brand pair, picked or not.
	const incomingAvatarChoice = isUserMessage()
		? resolvedIncomingAvatarChoice
		: counsellorChoiceOf(resolvedIncomingAvatarChoice);
	// Matrix profiles hold the login name, so after a reload the event only
	// carries the username. The group's member list has the public display
	// name for every participant (OBP 2.1 #12).
	const groupMemberDisplayName = activeSession?.isGroup
		? (
				avatarMembers.find((member) => member._id === userId)
					?.displayName || ''
			).trim() || undefined
		: undefined;
	// #2934: the session names the counsellor who owns the case now. Only
	// that counsellor's messages carry it; after a handover the previous
	// owner's messages keep their own name. Without the owner's Matrix ID a
	// one-to-one chat keeps the session name, as before.
	const assignedConsultantMatrixUserId =
		activeSession?.item?.consultantMatrixUserId;
	const senderIsAssignedConsultant = assignedConsultantMatrixUserId
		? userId === assignedConsultantMatrixUserId
		: !activeSession?.isGroup;
	// ORISO-UserService#1049: message senders are Matrix ids; the picture is
	// stored per account, which the session only names for its counsellor.
	const senderPictureOwnerId =
		assignedConsultantMatrixUserId &&
		userId === assignedConsultantMatrixUserId
			? activeSession?.consultant?.id ||
				activeSession?.consultant?.consultantId
			: undefined;
	const askerIncomingConsultantName =
		!isMyMessage && isAskerViewer && !isUserMessage()
			? resolveIncomingConsultantNameForAsker({
					sessionConsultantDisplayName: publicCounsellorName(
						activeSession?.consultant
					),
					senderIsAssignedConsultant,
					isPublishableName: isPublishableCounsellorName,
					neutralLabel: translate('consultant.label'),
					matrixDisplayName:
						groupMemberDisplayName ?? roomUser?.displayName,
					eventDisplayName: displayName,
					username,
					senderMatrixUserId: userId
				})
			: null;
	/**
	 * An incoming message is published under a display name or, failing that,
	 * the User-ID — never a real name (#1486).
	 *
	 * The bubble used to hand `consultantMatch.firstName`/`lastName` from the
	 * consultant list to `formatMessagePersonName`, which preferred them, so a
	 * counsellor's legal name appeared above their bubble and overrode the
	 * identity they publish. Display name + User-ID are the only two sources
	 * the bubble, the chat header and the session list have in common, so the
	 * bubble now uses exactly those and passes no name parts at all.
	 */
	// Session aliases belong only to the exact asker of this session. The
	// Matrix event can still contain the login or a previous session's name.
	const isSessionAsker = (senderId?: string | null) =>
		Boolean(activeSession?.item?.askerMatrixUserId) &&
		senderId === activeSession?.item?.askerMatrixUserId;
	const deletedGuestLabel = translate('temporaryAccount.deletedGuest');
	const sessionAskerDeleted =
		activeSession?.user?.deleted === true ||
		isDeletedGuest(activeSession?.user?.temporaryAccount);
	const sessionAskerName = (() => {
		if (!isSessionAsker(userId)) return null;
		if (sessionAskerDeleted) return deletedGuestLabel;
		// Preserve an already anonymized legacy event; it is never identity proof.
		// The stored session owner above is the only basis for applying this alias.
		if (username === deletedGuestLabel && displayName === deletedGuestLabel)
			return displayName;
		return resolveAssignedAskerDisplayName(activeSession.user);
	})();
	const resolvedIncomingDisplayName =
		sessionAskerName ??
		(askerIncomingConsultantName
			? askerIncomingConsultantName.displayName
			: !isMyMessage
				? consultantMatch?.consultantDisplayName ||
					groupMemberDisplayName ||
					roomUser?.displayName ||
					displayName
				: displayName);
	// A group viewer can still be a counsellor on their own message.
	const ownConsultantName =
		isMyMessage && (!isUserMessage() || !isAskerViewer)
			? resolveOwnConsultantName({
					displayName: userData?.displayName,
					firstName: userData?.firstName,
					lastName: userData?.lastName,
					username: userData?.userName || username
				})
			: null;
	const formattedName =
		supervisionPerson?.name ??
		sessionAskerName ??
		formatMessagePersonName(
			ownConsultantName?.displayName ?? resolvedIncomingDisplayName,
			username,
			// Own messages may still fall back to the viewer's own name — it is
			// their own screen. Incoming messages never carry one (#1486).
			ownConsultantName
				? ownConsultantName.firstName
				: isMyMessage
					? userData?.firstName
					: undefined,
			ownConsultantName
				? ownConsultantName.lastName
				: isMyMessage
					? userData?.lastName
					: undefined
		);
	/**
	 * Own counsellor messages render outside MessageDisplayName (that
	 * header is gated by !isMyMessage), so the agency line has to be
	 * supplied here. Advice-seeker own messages stay one-line.
	 * See OpenResilienceInitiative/ORISO-Frontend#895 / PR #949.
	 */
	const profileSubtitle = isMyMessage && !isUserMessage() ? agencyLine : null;
	const isRejectedCallInGroupChat =
		alias?.messageType === ALIAS_MESSAGE_TYPES.VIDEOCALL &&
		videoCallMessage?.eventType === 'IGNORED_CALL' &&
		activeSession?.isGroup;

	// Delivery status per Figma (node 7086-57415): the bubble time rail carries
	// one of three states for own messages —
	//   • Send Success    → single grey check (reached the server, not yet read)
	//   • Recipient Read   → double red check ("gelesen")
	//   • Encryption broke → red cross (the message never reached the server, or
	//     end-to-end encryption failed for the recipient).
	// `sendFailed` and `encryptionBroke` both resolve to the cross: to the user
	// they mean the same thing — "this did not get delivered, resend it".
	const deliveryState: 'failed' | 'read' | 'sent' =
		sendFailed || encryptionBroke ? 'failed' : isNotRead ? 'sent' : 'read';
	const deliveryStatusLabel =
		deliveryState === 'failed'
			? encryptionBroke
				? translate('message.encryptionBroke.status')
				: translate('message.sendFailed.status')
			: translate(
					deliveryState === 'sent' ? 'message.sent' : 'message.read'
				);
	// The delivery cross for a broken decryption belongs on the affected
	// message whether or not it is ours: you can always decrypt your own
	// sends, so `encryptionBroke` in practice flags an INCOMING message the
	// recipient's client could not decrypt. Own-message sent/read status stays
	// own-only as before.
	const deliveryStatusInBubble =
		t !== 'rm' && (isMyMessage || encryptionBroke) ? (
			<span
				className={clsx(
					'messageItem__deliveryStatus',
					`messageItem__deliveryStatus--${deliveryState}`
				)}
				role="img"
				aria-label={deliveryStatusLabel}
				title={deliveryStatusLabel}
			>
				{deliveryState === 'failed' ? (
					<DeliveryFailedIcon aria-hidden focusable="false" />
				) : deliveryState === 'sent' ? (
					<DeliverySentIcon aria-hidden focusable="false" />
				) : (
					<DeliveryReadIcon aria-hidden focusable="false" />
				)}
			</span>
		) : null;

	const messageTimeInBubble = messageTime ? (
		<span
			className={clsx(
				'messageItem__messageTime',
				isMyMessage && 'messageItem__messageTime--outgoing'
			)}
		>
			{formatToHHMM(messageTime)}
			{deliveryStatusInBubble}
			{aiImageCheckMark && t !== 'rm' && (
				<AiImageCheckBadge state={aiImageCheckMark} />
			)}
			{/* Editing (m.replace, #435): marker next to the bubble timestamp. */}
			{isEdited && (
				<span
					className="messageItem__editedMarker"
					title={translate('message.edit.markerTitle')}
				>
					{translate('message.edit.marker')}
				</span>
			)}
		</span>
	) : null;

	const threadEntryClassName = clsx(
		'messageItem__threadButton',
		isMyMessage && 'messageItem__threadButton--right'
	);
	const threadEntryContent = threadSummary ? (
		<>
			<ThreadEntryIcon
				className="messageItem__threadButtonIcon"
				aria-hidden="true"
			/>
			<span className="messageItem__threadButtonMain">
				{translate('message.thread.replies', {
					count: threadSummary.replyCount
				})}
			</span>
			{threadSummary.lastReplyText && (
				<span
					className="messageItem__threadButtonMeta"
					data-cy="thread-entry-preview"
				>
					{threadSummary.lastReplyText}
				</span>
			)}
		</>
	) : null;

	// Reactions (Figma 336-12244 / 336-12225): chips inside the bubble,
	// sharing one rail with the timestamp. Adding happens via the action menu.
	const reactionChips =
		reactions && reactions.length > 0 ? (
			<div
				className={clsx(
					'messageItem__reactions',
					isMyMessage && 'messageItem__reactions--right'
				)}
			>
				{reactions.map((reaction) => {
					const pillClassName = clsx(
						'messageItem__reactionPill',
						reaction.ownEventId && 'messageItem__reactionPill--mine'
					);
					const pillLabel = translate('message.reaction.count', {
						key: reaction.key,
						count: reaction.count
					});
					const pillContent = (
						<>
							<span aria-hidden>{reaction.key}</span>
							<span className="messageItem__reactionPillCount">
								{reaction.count}
							</span>
						</>
					);
					return readOnly ? (
						<span
							key={reaction.key}
							className={pillClassName}
							role="img"
							aria-label={pillLabel}
						>
							{pillContent}
						</span>
					) : (
						<button
							key={reaction.key}
							type="button"
							className={pillClassName}
							onClick={() =>
								reaction.ownEventId
									? onUnreact?.(reaction.ownEventId)
									: onReact?.(reaction.key)
							}
							aria-pressed={Boolean(reaction.ownEventId)}
							aria-label={pillLabel}
						>
							{pillContent}
						</button>
					);
				})}
			</div>
		) : null;

	// Desktop conditional width (Figma note): bubbles stay at 460px; texts
	// that would exceed ~4 lines at that width widen to 770px. Applied via
	// CSS only from the large breakpoint up. Measure the RENDERED text (like
	// the MESSAGE_CHAR_LIMIT truncation does) so markdown/HTML syntax does
	// not inflate the count; fall back to the raw source until rendered.
	const isWideMessage =
		(renderedMessage ?? message ?? '').replace(/<[^>]+>/g, '').length > 220;

	// "Time + Emoji Rail" (Figma): incoming = chips left / time right,
	// outgoing = time left / chips right.
	const timeRailInBubble = (
		<div
			className={clsx(
				'messageItem__timeRail',
				isMyMessage && 'messageItem__timeRail--outgoing'
			)}
		>
			{isSupervisorFeedback && (
				<div className="messageItem__feedbackTag">
					<SupervisionGlyph aria-hidden="true" focusable="false" />
					<span className="sr-only">
						{translate('supervision.panel.kind.supervision')}{' '}
					</span>
					{translate('message.feedbackTag')}
				</div>
			)}
			{!isMyMessage && reactionChips}
			{messageTimeInBubble}
			{isMyMessage && reactionChips}
		</div>
	);

	const MessageBubble = rendersInCarimatFrame ? CarimatMessageBubble : 'div';

	const assistantBubbleProps: React.ComponentProps<
		typeof CarimatMessageBubble
	> = rendersInCarimatFrame
		? {
				variant: 'notice',
				topic: isCaseHandoverGrantedEvent
					? translate(
							persistedHandoverGrant?.accessType === 'CO_ACCESS'
								? 'caseHandover.consent.info.noticeTitle'
								: isClientWordedHandBack(parsedMessage)
									? 'caseHandover.systemMessage.handBackTitle'
									: 'caseHandover.systemMessage.tookOverTitle'
						)
					: isInquiryAcceptedEvent
						? translate('caseHandover.accepted.title')
						: isFurtherCounsellingNotice
							? furtherCounsellingTitle
							: systemNotificationTitle,
				topicIcon: isCaseHandoverGrantedEvent ? (
					<HandoverTopicIcon />
				) : isInquiryAcceptedEvent ? (
					<AcceptanceTopicIcon />
				) : undefined
			}
		: {};

	const messageContent = (): React.ReactElement => {
		switch (true) {
			case isMasterKeyLostMessage:
				return (
					<MasterKeyLostMessage
						subscriptionKeyLost={e2eeParams.subscriptionKeyLost}
					/>
				);
			case isE2EEActivatedMessage:
				return <E2EEActivatedMessage />;
			case isReassignmentMessage:
				// `messageBody` is the plaintext in E2EE and plain rooms alike.
				return (
					<HistoricalReassignMessage
						message={messageBody || ''}
						// Includes anonymous guests: no legal-name lookup (#1486).
						isAsker={isAskerViewer}
						isMySession={isMySession}
					/>
				);
			case isAppointmentSet:
				return (
					<Appointment
						data={alias.content}
						messageType={alias.messageType}
						messageId={_id}
					/>
				);
			case isVideoCallMessage && !videoCallMessage?.eventType:
				const parsedMessage = JSON.parse(
					alias.content
				) as VideoChatDetailsAlias;
				return (
					<VideoChatDetails
						data={parsedMessage}
						isVideoActive={isVideoActive}
					/>
				);
			case isVideoCallMessage &&
				videoCallMessage?.eventType === 'IGNORED_CALL':
				return (
					<VideoCallMessage
						videoCallMessage={videoCallMessage}
						activeSessionUsername={
							activeSession.user?.username ||
							activeSession.consultant?.displayName ||
							activeSession.consultant?.username
						}
						activeSessionAskerRcId={
							activeSession.item.askerMatrixUserId
						}
					/>
				);
			case isDeleteMessage:
				return (
					<div className="messageItem__message messageItem__message--deleted">
						<div className="flex flex--ai-c">
							<div className="mr--1">
								<DeletedIcon
									width={14}
									height={14}
									aria-hidden="true"
									focusable="false"
								/>
							</div>
							<div>
								{translate(
									isMyMessage
										? 'message.delete.deleted.own'
										: 'message.delete.deleted.other'
								)}
							</div>
						</div>
						{timeRailInBubble}
					</div>
				);
			default:
				return (
					<>
						{!isMyMessage && (
							<div className="messageItem__header">
								{rendersInCarimatFrame ? (
									<CarimatHeader
										subtitle={
											isCaseHandoverGrantedEvent
												? translate(
														'caseHandover.systemMessage.noActionNeeded'
													)
												: translate(
														'message.systemNotification'
													)
										}
									/>
								) : (
									<MessageDisplayName
										isMyMessage={isMyMessage}
										isUser={isUserMessage()}
										resolvedDisplayName={
											supervisionPerson?.name ??
											sessionAskerName ??
											undefined
										}
										type={getUsernameType()}
										agency={
											getUsernameType() ===
												'consultant' ||
											(getUsernameType() === 'self' &&
												!isUserMessage())
												? agencyLine
												: null
										}
										userId={userId}
										username={username}
										displayName={
											resolvedIncomingDisplayName
										}
									/>
								)}
							</div>
						)}

						{showVisibleAudience && isMyMessage && (
							<div className="messageItem__visibleOnly">
								<span className="messageItem__visibleOnlyLabel">
									{translate('message.visibleOnlyTo')}
								</span>
								{visibleAudienceSummaryLabels.map(
									(label, index) => (
										<span
											key={`visible-to-right-${index}-${label}`}
											className="messageItem__visibleOnlyChip"
										>
											<span
												className="messageItem__visibleOnlyChipIcon"
												aria-hidden
											>
												{getAudienceRoleFromLabel(
													label
												) === 'moderators' ? (
													<VisibilityModeratorIcon />
												) : getAudienceRoleFromLabel(
														label
												  ) === 'counsellors' ? (
													<VisibilityCounsellorIcon />
												) : (
													<VisibilityClientIcon />
												)}
											</span>
											{label}
										</span>
									)
								)}
							</div>
						)}
						<MessageBubble
							{...assistantBubbleProps}
							className={`${
								isMyMessage
									? 'messageItem__message messageItem__message--myMessage'
									: 'messageItem__message'
							} ${rendersInCarimatFrame ? 'messageItem__message--systemNotification' : ''} ${isWideMessage ? 'messageItem__message--wide' : ''}`}
							{...(!hasMenuActions
								? {}
								: {
										onPointerDown: handleBubblePointerDown,
										onPointerMove: handleBubblePointerMove,
										onPointerUp: cancelLongPress,
										onPointerLeave: cancelLongPress,
										onPointerCancel: cancelLongPress,
										onContextMenu: handleBubbleContextMenu
									})}
						>
							{forwarded &&
								!isSystemNotification &&
								// Forwards exist only between internal group
								// chats; elsewhere the field is ignored so it
								// cannot be used to fake an origin.
								activeSession?.item?.conversationType ===
									'INTERNAL_GROUP' && (
									<span
										className="messageItem__forwarded"
										data-testid="message-forwarded"
									>
										<ArrowForwardIcon
											aria-hidden
											className="messageItem__forwardedIcon"
										/>
										<span className="messageItem__forwardedText">
											{translate(
												'message.forwarded.label',
												{
													name: forwarded.senderName,
													date: formatShortLocalDate(
														forwarded.ts,
														i18n.language
													),
													time: formatToHHMM(
														String(forwarded.ts)
													)
												}
											)}
										</span>
									</span>
								)}
							{isSystemNotification &&
								(isCaseHandoverGrantedEvent ||
									isInquiryAcceptedEvent) && (
									<CaseHandoverSystemMessageBody
										{...visibleCaseHandoverInternalDetails}
									>
										{isAcceptedNoticeForAsker ? (
											<AcceptanceAccessNotice
												key={`${activeSession.item.id}:${tenant?.id}:${userData?.userId}`}
												sessionId={
													activeSession.item.id
												}
												counsellor={
													activeSession.consultant
												}
												agency={activeSession.agency}
												topic={activeSession.item.topic}
												readOnly={blocksLeavingActions}
												onSetupNotifications={
													!blocksLeavingActions &&
													(grantNotificationPolicy.emailAllowed ||
														grantNotificationPolicy.browserAllowed)
														? () =>
																setShowGrantNotifications(
																	true
																)
														: undefined
												}
											/>
										) : isPersistedGrantForAsker ? (
											<CaseHandoverInformationalBody
												mode={
													persistedHandoverGrant.clientConsent
												}
												conversationType={
													erstantwortModality
												}
												key={`${activeSession.item.id}:${tenant?.id}:${userData?.userId}`}
												description={
													systemNotificationBody
												}
												sessionId={
													activeSession.item.id
												}
												readOnly={blocksLeavingActions}
												onSetupNotifications={
													!blocksLeavingActions &&
													(grantNotificationPolicy.emailAllowed ||
														grantNotificationPolicy.browserAllowed)
														? () =>
																setShowGrantNotifications(
																	true
																)
														: undefined
												}
											/>
										) : (
											systemNotificationBody && (
												<p className="messageItem__systemNotificationDescription">
													{renewedBody ??
														systemNotificationBody}
												</p>
											)
										)}
									</CaseHandoverSystemMessageBody>
								)}
							{/*
							 * The bubble carries the body only. Title and the
							 * "Systembenachrichtigung" qualifier live in the header,
							 * matching the shipped `MessageSendFailed` pattern and
							 * Figma App.Oriso 8607-28488. Previously all three sat
							 * here — a chip, a headline and a description — so one
							 * notice wore three labels. See ORISO-Frontend#892.
							 */}
							{isSystemNotification &&
								furtherCounsellingNotice && (
									<FurtherCounsellingNoticeBody
										notice={furtherCounsellingNotice}
										// As the counsellor's message the card names itself;
										// as a notice the Carimat header does.
										showTitle={isCounsellorRecommendation}
										viewerIsAsker={
											// The button opens a new enquiry, which leaves the
											// Timeline: never offered in a preview (#1824).
											!readOnly &&
											!blocksLeavingActions &&
											hasUserAuthority(
												AUTHORITIES.ASKER_DEFAULT,
												userData
											)
										}
										// FE#2251: a live-chat person converts the account first.
										// Decided by the conversation, as SessionItemComponent does:
										// a guest from a live chat link is a plain user
										// (ASKER_DEFAULT). An account that is already converted skips the form on the convert page.
										viewerIsAnonymous={isLiveChatModality}
										messageId={_id}
									/>
								)}
							{isSystemNotification &&
								!isCaseHandoverGrantedEvent &&
								!isInquiryAcceptedEvent &&
								!isFurtherCounsellingNotice &&
								systemNotificationDescription && (
									<div className="messageItem__systemNotificationDescription">
										{renewedBody ??
											systemNotificationDescription}
									</div>
								)}
							{Boolean(passageReplies?.length) &&
								!isSystemNotification && (
									<PassageReplyBlocks
										replies={passageReplies!}
										isMyMessage={isMyMessage}
										onJump={onJumpToPassage}
										renderAudio={(audio, index) => {
											const voice =
												passageReplyAudioAttachment(
													audio
												);
											return (
												<MessageAttachment
													key={`passage-audio-${index}`}
													attachment={
														voice.attachment
													}
													rid={rid}
													file={voice.file}
													t="matrix-e2e-file"
													hasRenderedMessage
													mediaCheckState={getAttachmentMediaCheckState(
														voice.attachment
													)}
													inlineDisplayEnabled={
														attachmentInlineDisplayEnabled
													}
													isOwnMessage={isMyMessage}
												/>
											);
										}}
									/>
								)}
							{/* Relations foundation (#435): quote of the replied-to
							    message, rendered from the m.in_reply_to relation. */}
							{replyToEventId &&
								!passageReplies?.length &&
								!isSystemNotification &&
								(() => {
									const quoteText =
										replyExcerpt || replyQuote?.text;
									const quoteClassName = clsx(
										'messageItem__replyQuote',
										isMyMessage &&
											'messageItem__replyQuote--myMessage',
										onJumpToReplyQuote &&
											'messageItem__replyQuote--jump'
									);
									const quoteBody = (
										<>
											<span className="messageItem__replyQuoteAuthor">
												{replyQuote?.author ||
													translate(
														'message.reply.quoteUnknown'
													)}
											</span>
											{quoteText && (
												<span className="messageItem__replyQuoteText">
													{replyExcerpt
														? `„${quoteText}“`
														: quoteText}
												</span>
											)}
										</>
									);
									return onJumpToReplyQuote ? (
										<button
											type="button"
											className={quoteClassName}
											data-cy="reply-quote-jump"
											aria-label={translate(
												'message.reply.jumpToQuote',
												{
													author:
														replyQuote?.author ||
														translate(
															'message.reply.quoteUnknown'
														)
												}
											)}
											onClick={(event) => {
												event.stopPropagation();
												onJumpToReplyQuote();
											}}
										>
											{quoteBody}
										</button>
									) : (
										<div
											className={quoteClassName}
											aria-label={translate(
												'message.reply.quoteLabel'
											)}
										>
											{quoteBody}
										</div>
									);
								})()}
							{!isSystemNotification &&
								renderedMessageWithoutPrefix &&
								!attachments &&
								(() => {
									// Check if message is long (strip HTML tags for accurate length)
									const textContent =
										renderedMessageWithoutPrefix.replace(
											/<[^>]*>/g,
											''
										);
									const isLongMessage =
										!showFullContent &&
										textContent.length > MESSAGE_CHAR_LIMIT;

									// Helper function to safely truncate HTML while preserving structure
									const truncateHtml = (
										html: string,
										maxLength: number
									): string => {
										// Check if we're in a browser environment
										if (typeof document === 'undefined') {
											// Fallback for SSR: simple truncation (may break HTML tags)
											const textContent = html.replace(
												/<[^>]*>/g,
												''
											);
											if (textContent.length <= maxLength)
												return html;
											const truncatedText =
												textContent.substring(
													0,
													maxLength
												);
											const lastSpace =
												truncatedText.lastIndexOf(' ');
											const cutPoint =
												lastSpace > maxLength * 0.8
													? lastSpace
													: maxLength;
											return (
												html.substring(
													0,
													Math.min(
														cutPoint,
														html.length
													)
												) + '...'
											);
										}

										// Create a temporary DOM element to parse HTML
										const tempDiv =
											document.createElement('div');
										tempDiv.innerHTML = html;

										// Get text content and find truncation point
										const text =
											tempDiv.textContent ||
											tempDiv.innerText ||
											'';
										if (text.length <= maxLength)
											return html;

										// Find a good word boundary
										let truncateAt = maxLength;
										const truncatedText = text.substring(
											0,
											maxLength
										);
										const lastSpace =
											truncatedText.lastIndexOf(' ');
										if (
											lastSpace > maxLength * 0.8 &&
											lastSpace > 0
										) {
											truncateAt = lastSpace;
										}

										// Walk through nodes and truncate at the right point
										let currentLength = 0;
										const walker =
											document.createTreeWalker(
												tempDiv,
												NodeFilter.SHOW_TEXT,
												null
											);

										let node;
										let targetNode = null;
										let targetRemaining = 0;

										while ((node = walker.nextNode())) {
											const nodeLength =
												node.textContent?.length || 0;
											if (
												currentLength + nodeLength >=
												truncateAt
											) {
												targetNode = node;
												targetRemaining =
													truncateAt - currentLength;
												break;
											}
											currentLength += nodeLength;
										}

										if (
											targetNode &&
											targetNode.textContent
										) {
											// Truncate the target node
											targetNode.textContent =
												targetNode.textContent.substring(
													0,
													targetRemaining
												) + '...';

											// Remove all following siblings of the target node's parent
											let parent = targetNode.parentNode;
											if (parent) {
												let sibling =
													targetNode.nextSibling;
												while (sibling) {
													const next =
														sibling.nextSibling;
													parent.removeChild(sibling);
													sibling = next;
												}
											}

											// Also remove any remaining text nodes via walker
											let nextNode;
											while (
												(nextNode = walker.nextNode())
											) {
												if (nextNode.parentNode) {
													nextNode.parentNode.removeChild(
														nextNode
													);
												}
											}
										}

										const result = tempDiv.innerHTML;
										// Verify truncation worked - if result is still too long, use simple fallback
										const resultText = result.replace(
											/<[^>]*>/g,
											''
										);
										if (
											resultText.length >
											maxLength + 50
										) {
											// Fallback: simple truncation.
											// `text` is decoded text, so it is
											// escaped back into HTML: escaped
											// `&lt;img …&gt;` in a message must
											// not come back as a live tag.
											const plain =
												document.createElement('div');
											plain.textContent =
												text.substring(0, truncateAt) +
												'...';
											return plain.innerHTML;
										}

										return result;
									};

									// Truncate message if not expanded
									const displayMessage =
										isLongMessage && !isExpanded
											? truncateHtml(
													renderedMessageWithoutPrefix,
													MESSAGE_CHAR_LIMIT
												)
											: renderedMessageWithoutPrefix;

									return (
										<>
											<MessageHtml
												html={displayMessage}
											/>
											{isLongMessage && (
												<button
													className={`messageItem__expandBtn ${isMyMessage ? 'messageItem__expandBtn--myMessage' : 'messageItem__expandBtn--incoming'}`}
													onClick={(e) => {
														e.preventDefault();
														e.stopPropagation();
														setIsExpanded(
															!isExpanded
														);
													}}
													type="button"
													aria-expanded={isExpanded}
												>
													{isExpanded
														? translate(
																'message.showLess'
															)
														: translate(
																'message.showMore'
															)}
												</button>
											)}
										</>
									);
								})()}
							{attachments &&
								attachments.map((attachment, key) => (
									<MessageAttachment
										key={key}
										attachment={attachment}
										rid={rid}
										file={file}
										t={t}
										hasRenderedMessage={hasRenderedMessage}
										mediaCheckState={getAttachmentMediaCheckState(
											attachment
										)}
										inlineDisplayEnabled={
											attachmentInlineDisplayEnabled
										}
										isOwnMessage={isMyMessage}
										aiImageCheckActive={aiImageCheckActive}
										aiImageCheckUnresolved={
											aiImageScan.state === 'loading' ||
											aiImageScan.state === 'unavailable'
												? aiImageScan.state
												: undefined
										}
										onRetryAiImageCheckPolicy={
											aiImageScan.retry
										}
										aiImageCheckConsent={
											senderAiConsent.state
										}
										onRecheckAiImageCheckConsent={
											senderAiConsent.recheck
										}
										onAiImageCheckChange={
											setAiImageCheckOutcome
										}
									/>
								))}
							{/* MSC2530: the text sent with the file, under it. */}
							{attachments?.some(
								(attachment) => attachment.hasCaption
							) &&
								renderedMessageWithoutPrefix && (
									<MessageHtml
										className="messageItem__attachmentCaption"
										html={renderedMessageWithoutPrefix}
									/>
								)}
							{/*
							 * Figma App.Oriso 8498-32373 shows the time rail on system
							 * notices too — they are messages, so they carry a timestamp
							 * like every other bubble in the stream.
							 */}
							{timeRailInBubble}
							{/* #1869: own row under the time, never in the time line. */}
							{showTemporaryMarker && <TemporaryMessageMarker />}
						</MessageBubble>
						{showVisibleAudience && !isMyMessage && (
							<div className="messageItem__visibleOnly">
								<span className="messageItem__visibleOnlyLabel">
									{translate('message.visibleOnlyTo')}
								</span>
								{visibleAudienceSummaryLabels.map(
									(label, index) => (
										<span
											key={`visible-to-left-${index}-${label}`}
											className="messageItem__visibleOnlyChip"
										>
											<span
												className="messageItem__visibleOnlyChipIcon"
												aria-hidden
											>
												{getAudienceRoleFromLabel(
													label
												) === 'moderators' ? (
													<VisibilityModeratorIcon />
												) : getAudienceRoleFromLabel(
														label
												  ) === 'counsellors' ? (
													<VisibilityCounsellorIcon />
												) : (
													<VisibilityClientIcon />
												)}
											</span>
											{label}
										</span>
									)
								)}
							</div>
						)}
					</>
				);
		}
	};

	if (
		isUserMutedMessage ||
		isAppointmentDefined ||
		isRoomRemovedReadOnly ||
		isRoomSetReadOnly
	)
		return null;

	if (isUpdateSessionDataMessage || isRejectedCallInGroupChat) {
		return null;
	}

	// Frontend-only recipient visibility: targeted messages are visible only to
	// selected recipients and the sender.
	if (
		!isMyMessage &&
		!isVisibleToViewer(
			parsedMessage.visibleToUserIds,
			currentRecipientIdentifiers
		)
	) {
		return null;
	}

	// MSC3440 (#435) / ADR-017 hard cut: thread membership comes ONLY from the
	// m.thread relation. Legacy [THREAD:...] prefix messages carry no thread
	// semantics anymore and render flat.
	const effectiveThreadRootId = threadRootEventId || null;
	const isThreadReply = Boolean(effectiveThreadRootId);
	if (!forceShow) {
		if (renderMode === 'main' && threadsEnabled && isThreadReply) {
			return null;
		}
		if (renderMode === 'thread') {
			if (!threadsEnabled) {
				return null;
			}
			if (!isThreadReply) {
				return null;
			}
			if (threadRootId && effectiveThreadRootId !== threadRootId) {
				return null;
			}
		}
	}

	if (
		hideSystemMessages &&
		(isSystemNotification ||
			Boolean(alias?.messageType) ||
			t === BLUR_REMOVED_MESSAGE_TYPE ||
			t === TEAM_ARCHIVED_MESSAGE_TYPE)
	) {
		return null;
	}

	/* Frank (01.12.): an archived Teamberatung ends with a platform notice —
	   the chat's info card, on the left, written by the platform. */
	if (t === TEAM_ARCHIVED_MESSAGE_TYPE) {
		const archived = teamArchivedNoticeText(
			teamArchiveDate,
			translate,
			i18n?.language || 'de'
		);
		return (
			<div className="messageItem" data-message-id={_id}>
				{getMessageDate()}
				<ChatSystemMessageCard
					title={archived.title}
					timestamp={
						teamArchiveDate ? formatToHHMM(messageTime) : undefined
					}
					dataCy="team-archived-notice"
				>
					<p>{archived.text}</p>
				</ChatSystemMessageCard>
			</div>
		);
	}

	/* ORISO-Frontend#1315: the advice seeker is told once that a supervisor
	   of the counselling centre reads along. A platform fact, so the chat's
	   info card — names the counselling centre only, never a person. */
	const supervisionActive = parsedMessage.systemNotificationSupervisionActive;
	if (
		parsedMessage.systemNotificationType ===
		SYSTEM_NOTIFICATION_SUPERVISION_ACTIVE
	) {
		/* UserService posts it as the counsellor into the 1:1 room. The same
		   card from the advice seeker, or in a group, is not the platform's;
		   a rejected payload would show raw JSON. Neither draws anything.
		   The advice seeker's own message is recognised even when the room
		   does not name her (askerMatrixUserId unset). The sender is not
		   pinned to the assigned counsellor: the notice is sent once, and a
		   later handover must not hide it from the advice seeker. */
		if (
			!supervisionActive ||
			activeSession?.isGroup ||
			isSessionAsker(userId) ||
			(viewerIsAsker && isOwnEvent)
		) {
			return null;
		}
		const supervisionActiveText = supervisionActiveNoticeText(
			supervisionActive,
			translate
		);
		return (
			<div className="messageItem" data-message-id={_id}>
				{getMessageDate()}
				<ChatSystemMessageCard
					title={supervisionActiveText.title}
					timestamp={
						messageTime ? formatToHHMM(messageTime) : undefined
					}
					dataCy="supervision-active-notice"
					testId="supervision-active-notice"
				>
					<p>{supervisionActiveText.description}</p>
				</ChatSystemMessageCard>
			</div>
		);
	}

	if (callLifecycle && callLifecycle.roomRef === rid) {
		/*
		 * The card's own answer first. `activeSession.isGroup` describes the
		 * CLIENT session, which is false for a supervision call inside a 1:1
		 * one — and a call rejoined as non-group is ended for everybody when
		 * one person leaves, because `endCall` publishes a remote hangup and
		 * finalises the lifecycle. The side that started the call wrote what
		 * it is; cards from before that field existed fall back to the old
		 * guess. A knock keeps this answer for a join after a reload.
		 */
		const callIsGroup =
			callLifecycle.isGroup ?? Boolean(activeSession?.isGroup);
		return (
			<div className="messageItem">
				{getMessageDate()}
				<CallTimelineMessage
					call={callLifecycle}
					loadState={apiCallStateRead}
					/* #2237: let in from the group's waiting room: straight in. */
					autoJoin={() => shouldAutoJoinCall(activeSession?.item?.id)}
					onAutoJoined={() =>
						takeCallAutoJoin(activeSession?.item?.id)
					}
					/* #2016: camera and microphone first, as guests get. */
					deviceCheck={() =>
						shouldShowDeviceCheck({
							surface: 'callMessage',
							mediaSupported: Boolean(
								navigator.mediaDevices?.getUserMedia
							),
							alreadyInCall: callManager.hasActiveCall()
						})
					}
					onJoin={
						blocksLeavingActions ||
						isUserBanned ||
						isReadOnlySession
							? undefined
							: (hooks?: CallJoinHooks) =>
									/* FE#1893: a direct-link call conversation knocks first;
									   #2016: the open device check waits for it. */
									joinOrKnock(
										activeSession?.item?.id,
										() =>
											callManager.joinExistingCall(
												callLifecycle,
												callIsGroup
											),
										{
											...hooks,
											call: callLifecycle,
											// Kept with the knock: a reload joins in the same mode.
											isGroup: callIsGroup,
											// Who the server can gate at all: an advice seeker in a 1:1.
											asker: callCardMayKnock({
												isAsker: hasUserAuthority(
													AUTHORITIES.ASKER_DEFAULT,
													userData
												),
												isGroup: Boolean(
													activeSession?.isGroup
												)
											})
										}
									)
					}
				/>
			</div>
		);
	}

	/* #2494 *9: a lifted blur is a platform notice, the chat's info card —
	   on my side when I lifted it, else on the left. */
	if (t === BLUR_REMOVED_MESSAGE_TYPE) {
		/* The same alias rules as a bubble (#1486): the session's asker shows
		   under the session alias or as deleted guest, never the Matrix
		   login or a previous session's name. */
		const targetName = isSessionAsker(blurRemoved?.targetSenderId)
			? sessionAskerDeleted
				? deletedGuestLabel
				: (resolveAssignedAskerDisplayName(activeSession?.user) ??
					undefined)
			: blurRemoved?.targetSenderName;
		return (
			<div className="messageItem" data-message-id={_id}>
				{getMessageDate()}
				<ChatSystemMessageCard
					isMyMessage={isOwnEvent}
					title={translate('message.blurRemoved.title')}
					subtitle={
						isOwnEvent
							? translate('message.blurRemoved.byMe')
							: translate('message.blurRemoved.by', {
									name:
										formattedName || displayName || username
								})
					}
					timestamp={
						messageTime ? formatToHHMM(messageTime) : undefined
					}
					dataCy="blur-removed-notice"
				>
					<p>
						{targetName
							? translate('message.blurRemoved.text', {
									name: targetName
								})
							: translate('message.blurRemoved.textAnonymous')}
					</p>
				</ChatSystemMessageCard>
			</div>
		);
	}

	/* A 1:1 appointment change (FE#1960 notice): its own card, booked / moved
	   / cancelled, with the shortcuts this viewer may use. Only from the
	   conversation's counsellor (or one's own as a counsellor): anyone else
	   writing the same words keeps an ordinary bubble. Notices from before the
	   payload are recognised by their sentence. */
	const appointmentNoticeTrusted =
		(isOwnEvent &&
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)) ||
		isTrustedRecommendationSender({
			senderId: userId,
			consultantMatrixUserId: activeSession?.item?.consultantMatrixUserId
		});
	const appointmentNotice = !appointmentNoticeTrusted
		? null
		: parsedMessage.isSystemNotification
			? parsedMessage.systemNotificationAppointment
			: attachments?.length
				? null
				: recognizeLegacyAppointmentNotice(
						parsedMessage.cleanedMessage
					);
	if (appointmentNotice) {
		/* #2733 (product owner, 2 Dec 2026): the counsellor sets the
		   appointment, so the card is their message — their avatar, their
		   side — not a platform notice with the info icon. */
		const ownAuthor = isOwnEvent
			? resolveOwnConsultantName({
					displayName: userData?.displayName,
					firstName: userData?.firstName,
					lastName: userData?.lastName,
					username: userData?.userName || username
				})
			: null;
		const appointmentAuthorAvatar = (
			<MessageAvatar
				isGroup={!!activeSession?.isGroup}
				isSystemNotification={false}
				userId={userId}
				username={username}
				displayName={
					ownAuthor?.displayName ?? resolvedIncomingDisplayName
				}
				firstName={ownAuthor?.firstName}
				lastName={ownAuthor?.lastName}
				pictureOwnerId={
					!ownAuthor
						? senderPictureOwnerId
						: isAskerViewer
							? undefined
							: userData?.userId
				}
				choice={
					ownAuthor
						? counsellorChoiceOf(chosenAvatarOf(userData))
						: counsellorChoiceOf(resolvedIncomingAvatarChoice)
				}
				size={AVATAR_SIZES.message}
			/>
		);
		return (
			<div className="messageItem" data-message-id={_id}>
				{getMessageDate()}
				<AppointmentNoticeCard
					notice={appointmentNotice}
					sessionId={
						activeSession?.isSession &&
						rid &&
						rid === activeSession.item?.matrixRoomId
							? activeSession.item.id
							: undefined
					}
					byName={formattedName || undefined}
					isMyMessage={isOwnEvent}
					authorAvatar={appointmentAuthorAvatar}
					timestamp={
						messageTime ? formatToHHMM(messageTime) : undefined
					}
					readOnly={blocksLeavingActions}
				/>
			</div>
		);
	}

	/* ADR-018: the Erstantwort is one persisted [SYSTEM_NOTIFICATION] event
	   carrying a versioned Baustein payload, not a message body. It returns
	   early — before the generic system-notification chrome — because it renders
	   as its own staged Carimat sequence, and the surrounding message frame
	   (avatar, meta line, reactions, delivery ticks) would duplicate what the
	   sequence already draws. */
	/* C-W3: the welcome is the advice seeker's; a counsellor sees none of it. */
	if (erstantwortRenderMode === 'hidden') {
		return null;
	}

	if (erstantwortRenderMode === 'sequence') {
		return (
			<div
				className="messageItem messageItem--erstantwort"
				data-message-id={_id}
			>
				{getMessageDate()}
				<ErstantwortMessage
					readOnly={blocksLeavingActions}
					rawMessage={messageBody}
					messageId={_id}
					conversationType={erstantwortModality}
					sessionId={activeSession?.item?.id}
					displayName={activeSession?.user?.displayName}
					onDisplayNameSaved={() => void reloadActiveSession?.()}
					isAskerEmailEnabled={
						tenant?.settings?.featureAskerEmailEnabled
					}
					skipAnimation={!isJustArrived(messageTime)}
				/>
			</div>
		);
	}

	if (erstantwortRenderMode === 'unavailable') {
		return (
			<div
				className="messageItem messageItem--chatEvent messageItem--erstantwortUnavailable"
				data-message-id={_id}
			>
				{getMessageDate()}
				<div
					className="messageItem__chatEvent"
					data-testid="erstantwort-unavailable"
				>
					{translate('erstantwort.unavailableInRoom')}
				</div>
			</div>
		);
	}

	if (isSupervisionNoticeEvent) {
		const dismissKind = parsedMessage.systemNotificationDismissKind;
		return (
			<div
				className="messageItem messageItem--erstantwort messageItem--supervisionNotice"
				data-message-id={_id}
			>
				{getMessageDate()}
				<ErstantwortSequence
					name={systemNotificationTitle}
					subtitle={translate('message.systemNotification')}
					bausteine={[
						{
							id: 'supervision-notice',
							body: systemNotificationDescription
						}
					]}
					slots={
						dismissKind && !blocksLeavingActions
							? {
									'supervision-notice': (
										<SideChatIntroDismissButton
											kind={dismissKind}
										/>
									)
								}
							: undefined
					}
					skipAnimation
				/>
			</div>
		);
	}

	if (
		isUntrustedRecommendation ||
		isRejectedConsultantRenamedEvent ||
		isUntrustedRenewedNotice
	) {
		return null;
	}

	if (isUserLeftChatEvent) {
		return (
			<div className="messageItem messageItem--chatEvent">
				{getMessageDate()}
				<div className="messageItem__chatEvent">
					{userLeftChatEventText}
				</div>
			</div>
		);
	}

	/* #1253: while the body is still unknown, draw nothing at all rather than a
	   convincing bubble with a timestamp and read receipts around an empty
	   middle. A message that carries an attachment or is a system notification
	   has content of its own and is unaffected. */
	if (!isBodyResolved && !isSystemNotification && !attachments) {
		return null;
	}

	const withGrantNotifications = (message: React.ReactNode) => (
		<>
			{rendersInCarimatFrame ? (
				<CarimatMessageContainer className="carimatPersistedEvent">
					{message}
				</CarimatMessageContainer>
			) : (
				message
			)}
			{showGrantNotifications &&
				(grantNotificationPolicy.emailAllowed ||
					grantNotificationPolicy.browserAllowed) && (
					<NotificationSetupMessage
						startOpen
						subtitle={translate('profile.notifications.title')}
						isEmailEnabled={grantNotificationPolicy.emailAllowed}
						isBrowserEnabled={
							grantNotificationPolicy.browserAllowed
						}
					/>
				)}
		</>
	);

	return withGrantNotifications(
		<div
			// Anchor for `?at=<eventId>` (channelRoute.ts): the card scrolls
			// this bubble into view after the history has loaded.
			data-message-id={_id}
			style={messageWidthStyle}
			className={`messageItem ${rendersInCarimatFrame ? 'carimatMessageFrame' : ''} ${
				isMyMessage ? 'messageItem--right' : ''
			} ${isFullWidthMessage ? 'messageItem--full' : ''} ${
				alias?.messageType &&
				`${alias?.messageType.toLowerCase()} systemMessage`
			} ${isSupervisorFeedback ? 'messageItem--feedback' : ''}`}
		>
			{getMessageDate()}
			<div
				className={`
				messageItem__messageWrap ${rendersInCarimatFrame ? 'carimatMessageFrame__row' : ''}
				${isMyMessage ? 'messageItem__messageWrap--right' : 'messageItem__messageWrap--left'}
				${
					isE2EEActivatedMessage
						? 'messageItem__messageWrap--e2eeActivatedMessage'
						: ''
				}
			`}
			>
				{!alias?.messageType &&
					!isMyMessage &&
					!rendersInCarimatFrame && (
						<div className="messageItem__sideColumn messageItem__sideColumn--left">
							<div className="messageItem__sideColumnGroup messageItem__sideColumnGroup--left">
								<div
									className={clsx(
										'messageItem__avatar',
										isSupervisorFeedback &&
											'messageItem__avatar--supervisor'
									)}
								>
									{supervisionPerson ? (
										// FE#2344: the same avatar as in the panel
										// header; the "Feedback" tag in the bubble
										// still marks the supervisor's message.
										<MessageAvatar
											isGroup={!!activeSession?.isGroup}
											isSystemNotification={false}
											userId={userId}
											username={username}
											choice={supervisionPerson.choice}
											displayName={supervisionPerson.name}
											firstName={
												supervisionPerson.firstName
											}
											lastName={
												supervisionPerson.lastName
											}
											size={AVATAR_SIZES.message}
										/>
									) : isSupervisorFeedback ? (
										// In supervision the role matters more than
										// the face. The name still stands above.
										<span className="messageItem__supervisionAvatar">
											<SupervisionGlyph
												aria-hidden="true"
												focusable="false"
											/>
										</span>
									) : (
										<MessageAvatar
											isGroup={!!activeSession?.isGroup}
											isSystemNotification={false}
											userId={userId}
											username={username}
											choice={incomingAvatarChoice}
											pictureOwnerId={
												senderPictureOwnerId
											}
											displayName={
												resolvedIncomingDisplayName
											}
											size={AVATAR_SIZES.message}
										/>
									)}
								</div>
								{hasMenuActions && (
									<button
										type="button"
										className="messageItem__kebabButton messageItem__kebabButton--left"
										aria-label={translate(
											'message.menu.open'
										)}
										onClick={(event) =>
											toggleActionMenu(event, 'left')
										}
									>
										{isActionMenuOpen ? (
											<ActiveKebabIcon />
										) : (
											<StackVerticalIcon className="messageItem__kebabIconDefault" />
										)}
									</button>
								)}
							</div>
							{showVisibleAudience && (
								<button
									type="button"
									className={clsx(
										'messageItem__visibilityChip',
										'messageItem__visibilityChip--incoming',
										isVisibilityMenuOpen &&
											'messageItem__visibilityChip--active'
									)}
									onClick={(event) =>
										toggleVisibilityMenu(event, 'left')
									}
									aria-label={translate(
										'message.visibility.open'
									)}
								>
									<span className="messageItem__visibilityChipCount">
										+
										{(visibleAudienceLabels.length > 0
											? visibleAudienceLabels.length
											: rawVisibleAudienceLabels.length) ||
											0}
									</span>
									<span className="messageItem__visibilityChipIcon">
										<VisibilityPeopleIcon />
									</span>
								</button>
							)}
						</div>
					)}
				{!alias?.messageType &&
					!isMyMessage &&
					rendersInCarimatFrame && (
						<CarimatAvatar
							menu={
								hasMenuActions && (
									<button
										type="button"
										className="messageItem__kebabButton messageItem__kebabButton--left"
										aria-label={translate(
											'message.menu.open'
										)}
										onClick={(event) =>
											toggleActionMenu(event, 'left')
										}
									>
										{isActionMenuOpen ? (
											<ActiveKebabIcon />
										) : (
											<StackVerticalIcon className="messageItem__kebabIconDefault" />
										)}
									</button>
								)
							}
						/>
					)}
				{!alias?.messageType &&
					isMyMessage &&
					!rendersInCarimatFrame && (
						<div className="messageItem__sideColumn messageItem__sideColumn--right">
							{showVisibleAudience && (
								<button
									type="button"
									className={clsx(
										'messageItem__visibilityChip',
										'messageItem__visibilityChip--outgoing',
										isVisibilityMenuOpen &&
											'messageItem__visibilityChip--active'
									)}
									onClick={(event) =>
										toggleVisibilityMenu(event, 'right')
									}
									aria-label={translate(
										'message.visibility.open'
									)}
								>
									<span className="messageItem__visibilityChipCount">
										+
										{(visibleAudienceLabels.length > 0
											? visibleAudienceLabels.length
											: rawVisibleAudienceLabels.length) ||
											0}
									</span>
									<span className="messageItem__visibilityChipIcon">
										<VisibilityPeopleIcon />
									</span>
								</button>
							)}
							<div className="messageItem__sideColumnGroup messageItem__sideColumnGroup--right">
								{hasMenuActions && (
									<button
										type="button"
										className="messageItem__kebabButton messageItem__kebabButton--right"
										aria-label={translate(
											'message.menu.open'
										)}
										onClick={(event) =>
											toggleActionMenu(event, 'right')
										}
									>
										{isActionMenuOpen ? (
											<ActiveKebabIcon />
										) : (
											<StackVerticalIcon className="messageItem__kebabIconDefault" />
										)}
									</button>
								)}
								<div className="messageItem__avatar">
									<MessageAvatar
										isGroup={!!activeSession?.isGroup}
										isSystemNotification={false}
										userId={userId}
										username={username}
										displayName={
											supervisionPerson?.name ??
											sessionAskerName ??
											ownConsultantName?.displayName ??
											displayName
										}
										firstName={
											supervisionPerson
												? supervisionPerson.firstName
												: ownConsultantName
													? ownConsultantName.firstName
													: userData?.firstName
										}
										lastName={
											supervisionPerson
												? supervisionPerson.lastName
												: ownConsultantName
													? ownConsultantName.lastName
													: userData?.lastName
										}
										// Only when the avatar shows the viewer as a counsellor
										// (#1049): not the asker or a supervisor.
										pictureOwnerId={
											ownConsultantName &&
											!isAskerViewer &&
											!supervisionPerson &&
											!sessionAskerName
												? userData?.userId
												: undefined
										}
										size={AVATAR_SIZES.message}
										choice={
											supervisionPerson
												? supervisionPerson.choice
												: isUserMessage()
													? chosenAvatarOf(userData)
													: counsellorChoiceOf(
															chosenAvatarOf(
																userData
															)
														)
										}
									/>
								</div>
							</div>
						</div>
					)}

				<div
					className={clsx(
						'messageItem__content',
						rendersInCarimatFrame && 'carimatMessageFrame__content'
					)}
				>
					{messageContent()}
					{isMyMessage && formattedName && !alias?.messageType && (
						<div className="messageItem__senderInfo">
							<div className="messageItem__senderInfoPrimary">
								<div className="messageItem__senderInfoName">
									{formattedName}
								</div>
							</div>
							{profileSubtitle ? (
								<AgencyLine
									agency={profileSubtitle}
									side="own"
									className="messageItem__senderInfoSubtitle"
									iconClassName="messageItem__senderInfoMetaIcon"
								/>
							) : null}
						</div>
					)}
					{/* T21: the thread entry under a root message — reply count
				    and "Author: last reply…" on one line, opens the thread. */}
					{renderMode === 'main' &&
						threadsEnabled &&
						!alias?.messageType &&
						(onOpenThread || inPreview) &&
						threadSummary &&
						threadSummary.replyCount > 0 &&
						(!onOpenThread || readOnly ? (
							// #420: the preview shows that a thread exists,
							// without opening it.
							<div
								className={clsx(
									threadEntryClassName,
									'messageItem__threadButton--static'
								)}
								data-cy="thread-entry"
								title={threadSummary.lastReplyText}
							>
								{threadEntryContent}
							</div>
						) : (
							<button
								type="button"
								className={threadEntryClassName}
								data-cy="thread-entry"
								aria-label={[
									translate('message.thread.open'),
									translate('message.thread.replies', {
										count: threadSummary.replyCount
									}),
									threadSummary.lastReplyText
								]
									.filter(Boolean)
									.join(' – ')}
								title={threadSummary.lastReplyText}
								onClick={(event) => {
									event.preventDefault();
									event.stopPropagation();
									onOpenThread?.(event.currentTarget);
								}}
							>
								{threadEntryContent}
							</button>
						))}
				</div>
			</div>
			{/* Mounted only while a menu is open: one per message would subscribe the whole timeline. */}
			{(isActionMenuOpen || isVisibilityMenuOpen) && (
				<MenuBackdrop open zIndex={8999} onClose={closeMessageMenus} />
			)}
			{isActionMenuOpen
				? createPortal(
						<ChatMenuDropdown
							density="compact"
							className="messageItem__actionMenu"
							ref={actionMenuRef}
							role="menu"
							style={{
								position: 'fixed',
								maxHeight: 'calc(100vh - 24px)',
								overflowY: 'auto',
								// Off-screen until floating-ui has measured the
								// rendered menu — it needs the real element, so
								// the first paint cannot already know where it
								// goes (same pattern as ToolbarMenu).
								animation:
									motionEnabled && actionMenuPosition
										? 'oriso-menu-reveal 160ms ease-out both'
										: 'none',
								transformOrigin: actionMenuOrigin,
								top: `${actionMenuPosition?.top ?? -9999}px`,
								left: `${actionMenuPosition?.left ?? -9999}px`,
								zIndex: 99999
							}}
						>
							{onReact && (
								<div
									className="messageItem__actionMenuReactions"
									role="group"
									aria-label={translate(
										'message.reaction.add'
									)}
								>
									{quickEmojis.map((emoji) => {
										const ownReaction = (
											reactions || []
										).find(
											(reaction) =>
												reaction.key === emoji &&
												reaction.ownEventId
										);
										return (
											<button
												key={emoji}
												type="button"
												role="menuitem"
												className={clsx(
													'messageItem__actionMenuReactionEmoji',
													ownReaction &&
														'messageItem__actionMenuReactionEmoji--mine'
												)}
												onClick={() => {
													if (
														ownReaction?.ownEventId
													) {
														onUnreact?.(
															ownReaction.ownEventId
														);
														closeMessageMenus();
														return;
													}
													applyQuickReaction(emoji);
												}}
											>
												{emoji}
											</button>
										);
									})}
									<button
										ref={quickEmojiMoreRef}
										type="button"
										role="menuitem"
										className="messageItem__actionMenuReactionMore"
										aria-haspopup="dialog"
										aria-expanded={isQuickEmojiPickerOpen}
										// Same exemption the composer's emoji
										// toggle uses: without it, the picker's
										// pointerdown-outside handler closes the
										// picker on this button, then the click
										// toggles it open again.
										data-emoji-picker-toggle=""
										aria-label={translate(
											'message.reaction.more'
										)}
										onClick={() =>
											setIsQuickEmojiPickerOpen(
												(open) => !open
											)
										}
									>
										<AddReactionOutlinedIcon fontSize="inherit" />
									</button>
									{isQuickEmojiPickerOpen && (
										<EmojiPickerPopup
											direction="down"
											// Beside the menu, not over it:
											// anchored to the menu itself so
											// the picker never covers "Reply
											// directly" & co.
											anchorEl={actionMenuRef.current}
											returnFocusEl={
												quickEmojiMoreRef.current
											}
											placement="right-start"
											onPick={applyQuickReaction}
											onClose={() =>
												setIsQuickEmojiPickerOpen(false)
											}
										/>
									)}
								</div>
							)}
							{actionMenuItems.map((item) => (
								<ChatMenuDropdownItem
									key={item.key}
									className="messageItem__actionMenuItem"
									role="menuitem"
									icon={item.icon}
									title={item.label}
									onClick={() =>
										handleActionMenuItemClick(item.key)
									}
								/>
							))}
						</ChatMenuDropdown>,
						document.body
					)
				: null}
			{isVisibilityMenuOpen
				? createPortal(
						<div
							className="messageItem__visibilityMenu"
							ref={visibilityMenuRef}
							role="menu"
							style={{
								position: 'fixed',
								maxHeight: 'calc(100vh - 24px)',
								overflowY: 'auto',
								animation:
									motionEnabled && visibilityMenuPosition
										? 'oriso-menu-reveal 160ms ease-out both'
										: 'none',
								transformOrigin: visibilityMenuOrigin,
								top: `${visibilityMenuPosition?.top ?? -9999}px`,
								left: `${visibilityMenuPosition?.left ?? -9999}px`,
								zIndex: 9000
							}}
						>
							<div className="messageItem__visibilityMenuSubheading">
								{translate('message.visibility.people')}
							</div>
							<div className="messageItem__visibilityMenuHeading">
								{translate('message.visibility.title')}
							</div>
							<div className="messageItem__visibilityMenuDivider" />
							<div className="messageItem__visibilityMenuSections">
								{(
									[
										{
											key: 'clients',
											title: translate(
												'message.audience.clients'
											),
											items: visibilityGroups.clients,
											role: 'clients' as const
										},
										{
											key: 'counsellors',
											title: translate(
												'message.audience.counsellors'
											),
											items: visibilityGroups.counsellors,
											role: 'counsellors' as const
										},
										{
											key: 'moderators',
											title: translate(
												'message.audience.moderators'
											),
											items: visibilityGroups.moderators,
											role: 'moderators' as const
										}
									] as const
								).map((section) => (
									<div
										key={section.key}
										className="messageItem__visibilityMenuSection"
									>
										<button
											type="button"
											className="messageItem__visibilityMenuSectionHeader"
											onClick={() =>
												toggleVisibilitySection(
													section.key
												)
											}
										>
											{(() => {
												const selectedCount =
													section.items.filter(
														(item) => item.selected
													).length;
												const hasAllSelected =
													section.items.length > 0 &&
													selectedCount ===
														section.items.length;
												const hasPartialSelected =
													selectedCount > 0 &&
													selectedCount <
														section.items.length;
												return (
													<span className="messageItem__visibilityMenuSectionTitleWrap">
														<span
															className={clsx(
																'messageItem__visibilityMenuSectionRadio',
																hasAllSelected &&
																	'messageItem__visibilityMenuSectionRadio--selected',
																hasPartialSelected &&
																	'messageItem__visibilityMenuSectionRadio--partial'
															)}
														/>
														<span className="messageItem__visibilityMenuSectionTitle">
															{section.title}
														</span>
													</span>
												);
											})()}
											<ChevronIcon
												className={clsx(
													'messageItem__visibilityMenuSectionChevronIcon',
													expandedVisibilitySections[
														section.key
													] &&
														'messageItem__visibilityMenuSectionChevronIcon--open'
												)}
											/>
										</button>
										<div
											className={clsx(
												'messageItem__visibilityMenuSectionBody',
												expandedVisibilitySections[
													section.key
												] &&
													'messageItem__visibilityMenuSectionBody--expanded'
											)}
										>
											<div className="messageItem__visibilityMenuPills">
												{section.items.length === 0 ? (
													<span className="messageItem__visibilityMenuEmpty">
														{section.key ===
														'clients'
															? translate(
																	'message.audience.clientsEmpty'
																)
															: section.key ===
																  'counsellors'
																? translate(
																		'message.audience.counsellorsEmpty'
																	)
																: translate(
																		'message.audience.moderatorsEmpty'
																	)}
													</span>
												) : (
													section.items.map(
														(item, index) => (
															<span
																key={`${section.key}-${item.label}-${index}`}
																className={clsx(
																	'messageItem__visibilityMenuPill',
																	item.selected &&
																		'messageItem__visibilityMenuPill--active'
																)}
															>
																<span
																	className={clsx(
																		'messageItem__visibilityMenuPillIcon',
																		section.role ===
																			'counsellors' &&
																			'messageItem__visibilityMenuPillIcon--counsellor'
																	)}
																	aria-hidden
																>
																	{section.role ===
																	'moderators' ? (
																		<VisibilityModeratorIcon />
																	) : section.role ===
																	  'counsellors' ? (
																		<VisibilityCounsellorIcon />
																	) : (
																		<VisibilityClientIcon />
																	)}
																</span>
																{item.label}
															</span>
														)
													)
												)}
											</div>
										</div>
									</div>
								))}
							</div>
						</div>,
						document.body
					)
				: null}
			{deleteOverlay && (
				<Overlay
					item={deleteOverlayItem}
					handleOverlayClose={() => {
						setDeleteOverlay(false);
					}}
				/>
			)}
		</div>
	);
};
