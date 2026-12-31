import { reportComposerExpanded } from '../../utils/embeddedComposerFullscreen';
import { useConversationFeatureSettings } from '../../hooks/useConversationFeatureSettings';
import { getCounsellingDpaFailure } from '../../api/counsellingDpaFailure';
import { reportCentreLegalBlock } from '../../utils/centreLegalBlockPopUp';
import { resolveFeedbackMailIntent } from './feedbackMailIntent';
import { markEnquiryFinalized } from '../../services/recoveryReminderState';
import { markEnquirySentSinceSignIn } from '../../services/twoFactorRecommendationState';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useId,
	useMemo,
	useRef,
	useState
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useLocation } from 'react-router-dom';

import { SendButton } from './inputField/SendButton';
import { hasMediaUploadFeature } from '../../utils/mediaUploadHelpers';
import { useMediaAiScan } from '../../hooks/useMediaAiScan';
import { useAiImageConsentGate } from '../aiImageConsent/useAiImageConsentGate';
import { simulatePracticeCallStart, usePracticeActive } from '../../practice';
import { isPracticeDraftScope } from '../../practice/practiceDraftScopes';
import { isOpaqueDraftScope } from '../../services/draftCryptography';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import { isMatrixRoomEncrypted } from '../../utils/matrixRoomEncryption';
import { apiGetSessionRoomBySessionId } from '../../api/apiGetSessionRooms';
import { useReopenArchivedAfterSend } from './useReopenArchivedAfterSend';
import { deriveSendButtonState } from './inputField/sendButtonState';
import { DragHandle } from './inputField/DragHandle';
import { scrollTimelineToNewest } from './scrollToNewest';
import { ComposerToolbar } from './inputField/ComposerToolbar';
import { DefaultActionBar } from './inputField/DefaultActionBar';
import {
	isFocusProtected,
	isTypingElsewhere,
	scheduleComposerAutoFocus
} from './focusGuards';
import {
	AUTO_FOCUS_ATTRIBUTE,
	focusComposerAutomatically
} from './timelineFollow';
import {
	buildSessionChannelPath,
	resolveComposerChannel,
	type SideRoomChannelKind
} from '../../utils/channelRoute';
import { EmojiPickerPopup } from './inputField/EmojiPickerPopup';
import { rememberEmoji } from '../../utils/recentEmojis';
import { composerHtmlToTransportMarkup } from './composerTransportEncoding';
import { RecipientSplitButton } from './inputField/RecipientSplitButton';
import { useAudienceMenuDismissal } from './inputField/useAudienceMenuDismissal';
import { CrossMarkIcon } from '../../resources/img/icons';
import { getMenuDirection } from './inputField/menuDirection';
import {
	calculateAutoComposerHeight,
	clampComposerHeight as clampComposerHeightPure,
	COMPOSER_MOBILE_BREAKPOINT,
	FLUSH_CONTEXT_BAR_RESERVE,
	getEffectiveComposerHeight,
	getComposerHeightBounds as getComposerHeightBoundsPure,
	stepComposerHeight
} from './inputField/composerResize';
import {
	getExplicitAudienceValues,
	retainsGroupAudienceSelection,
	shouldShowAudienceSelector
} from './audienceSelectorVisibility';
import { useComposerDock } from './useComposerDock';
import { useEditorResize } from './useEditorResize';
import {
	createEnquirySubmissionGuard,
	dispatchAskerMessageTransport,
	resolveAskerMessageTransport,
	resolveEnquiryMatrixRoom,
	sendEncryptedInitialEnquiry,
	sendInitialEnquiryMatrixEvent
} from './messageEncryptionMode';
import { resolveAsideTargetRoomId, resolvePrimaryRoomId } from './asideRouting';
import { useComposerVisit } from './useComposerVisit';
import { reloadSessionAfterSendIfNeeded } from './sessionRefreshAfterSend';
import { supervisionSessionIdOf } from '../session/supervisionSessionId';
import { chatTransportService } from '../../services/chatTransportService';
import { extractMentionedUserIds } from '../../utils/messageMentions';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import {
	getModality,
	getModalityIfKnown,
	Modality
} from '../session/getModality';
import { resolveAssignedConsultantLabel } from '../session/assignedConsultantLabel';
import { STATUS_ENQUIRY } from '../../globalState/interfaces/SessionsDataInterface';
import {
	AUDIENCE_ALL,
	buildAudienceRoster,
	buildAudienceOptions,
	classifyAudienceKind,
	unmatchedMemberKind,
	createAudienceCollector,
	createIdentityLookup,
	defaultAudienceSelection,
	reconcileAudienceSelection,
	restoreAudienceSelection,
	hasUnresolvedAudienceSelection,
	audienceOptionsReady,
	audienceSelectionStorageKeyFor,
	groupAudienceOptions,
	resolveMentionCandidates,
	conversationMentionCandidates,
	roomMentionMemberIds,
	roomMemberMentionDirectory,
	type AudienceKind,
	type AudienceOption
} from './audienceOptions';
import { mentionDirectorySource, mentionScope } from './mentionDirectorySource';
import {
	AUTHORITIES,
	getContact,
	hasUserAuthority,
	SessionTypeContext,
	useTenant,
	UserDataContext,
	ActiveSessionContext
} from '../../globalState';
import type { MentionDirectoryState } from './inputField/extensions/MentionList';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { STATUS_ARCHIVED } from '../../globalState/interfaces';
import { isReadOnlyLiveChat } from '../sessionsList/finishedLiveChat';
import {
	fetchAgencyConsultantList,
	FETCH_ERRORS,
	apiPutDearchive,
	apiGetSessionSupervisors,
	apiSendEnquiry,
	apiSendMatrixAttachmentMessage,
	apiSendMessage
} from '../../api';
import { ComposerContextBar } from './ComposerContextBar';
import {
	ComposerPendingQuotes,
	CONTEXT_BAR_STEP_PX,
	type ComposerPendingQuote
} from './ComposerPendingQuotes';
import {
	MessageSubmitInfo,
	MessageSubmitInfoInterface
} from './MessageSubmitInfo';
import {
	ATTACHMENT_MAX_SIZE_IN_MB,
	getAttachmentSizeMBForKB,
	isSupportedAttachment
} from './attachmentHelpers';
import { convertToRaw, type EditorState } from 'draft-js';
import { draftToMarkdown } from 'markdown-draft-js';
import { escapeMarkdownChars, INPUT_MAX_LENGTH } from './richtextHelpers';
import {
	composerDraftAfterSend,
	composerHtmlSentWithEnquiry,
	composerTextTypedDuringSend,
	resolveComposerMessageSnapshot,
	shouldPreserveComposerAfterRetry
} from './composerMessageSnapshot';
import './emojiPicker.styles';
import './messageSubmitInterface.styles';
import clsx from 'clsx';
import { mobileListView } from '../app/navigationHandler';
import { useTranslation } from 'react-i18next';
import {
	SUPERVISOR_FEEDBACK_PREFIX,
	buildVisibleToPrefix
} from '../message/messageConstants';
import { useE2EE } from '../../hooks/useE2EE';
import { useLoadRoomMembers } from '../../hooks/useLoadRoomMembers';
import { useRoomMembershipVersion } from '../../hooks/useRoomMembershipVersion';
import {
	apiPostError,
	ERROR_LEVEL_ERROR,
	ERROR_LEVEL_WARN
} from '../../api/apiPostError';
import { useE2EEViewElements } from '../../hooks/useE2EEViewElements';
import { Overlay } from '../overlay/Overlay';
import { useTimeoutOverlay } from '../../hooks/useTimeoutOverlay';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { SubscriptionKeyLost } from '../session/SubscriptionKeyLost';
import { RoomNotFound } from '../session/RoomNotFound';
import { useDraftMessage } from './useDraftMessage';
import {
	OVERLAY_E2EE,
	OVERLAY_REQUEST
} from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';
import { VoiceNoteRow } from '../voicePlayer/VoiceNoteRow';
import {
	createVoiceFile,
	pickVoiceMimeType
} from '../voicePlayer/voiceRecordingFile';
import {
	AttachmentFailureReason,
	attachmentFailureStatus,
	classifyAttachmentSendError
} from './attachmentSendFailure';
import {
	ComposerAttachmentCard,
	deriveComposerAttachmentStatus
} from './ComposerAttachmentCard';
import { hasMatrixSessionId, resolveMatrixSessionId } from './matrixSessionId';
import { TipTapComposer, TipTapComposerRef } from './TipTapComposer';
import { useImagePreviewUrl } from './useImagePreviewUrl';
import { HIGHLIGHT_SNIPPET_SELECTED_EVENT } from './highlightSnippetEvents';
import { isMyMessage } from '../session/sessionHelpers';
import { buildEditContext, type EditContext } from '../session/replyQuote';
import type { MessageItem } from '../message/MessageItemComponent';
import { useKeyboardShortcuts } from '../../features/keyboard-shortcuts/context/KeyboardShortcutsProvider';
import {
	hasOpenModalDialog,
	resolveEffectiveBinding
} from '../../features/keyboard-shortcuts/utils/resolveAction';
import {
	isImeComposing,
	matchesShortcut
} from '../../features/keyboard-shortcuts/utils/match';

import { useGuestRetentionGate } from '../temporaryAccount/useGuestRetentionGate';
import { M3Snackbar } from '../m3Snackbar/M3Snackbar';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

type AttachmentUploadControl = Pick<XMLHttpRequest, 'abort'>;
const VOICE_RECORDING_MAX_DURATION_SEC = 180;
const MESSAGE_LENGTH_WARNING_THRESHOLD = Math.floor(INPUT_MAX_LENGTH * 0.9);

const getPlainTextFromComposerValue = (rawMessage?: string | null): string => {
	const value = rawMessage || '';
	if (!value.trim()) {
		return '';
	}

	const normalizedValue = value
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h[1-6]|blockquote|pre)>/gi, '\n');

	if (typeof document !== 'undefined') {
		const container = document.createElement('div');
		container.innerHTML = normalizedValue;
		return (container.textContent || '')
			.replace(/\u00a0/g, ' ')
			.replace(/\u200b/g, '');
	}

	return normalizedValue
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&#160;/gi, ' ')
		.replace(/\u00a0/g, ' ')
		.replace(/\u200b/g, '');
};

const INFO_TYPES = {
	ABSENT: 'ABSENT',
	ARCHIVED: 'ARCHIVED',
	ATTACHMENT_SIZE_ERROR: 'ATTACHMENT_SIZE_ERROR',
	ATTACHMENT_FORMAT_ERROR: 'ATTACHMENT_FORMAT_ERROR',
	ATTACHMENT_QUOTA_REACHED_ERROR: 'ATTACHMENT_QUOTA_REACHED_ERROR',
	ATTACHMENT_OTHER_ERROR: 'ATTACHMENT_OTHER_ERROR',
	MESSAGE_SEND_ERROR: 'MESSAGE_SEND_ERROR',
	AUDIENCE_UNRESOLVED: 'AUDIENCE_UNRESOLVED',
	AUDIENCE_ATTACHMENT_BLOCKED: 'AUDIENCE_ATTACHMENT_BLOCKED',
	ENQUIRY_ROOM_UNAVAILABLE: 'ENQUIRY_ROOM_UNAVAILABLE',
	DPA_RESTRICTED: 'DPA_RESTRICTED',
	DPA_UNAVAILABLE: 'DPA_UNAVAILABLE',
	VOICE_RECORDING_ERROR: 'VOICE_RECORDING_ERROR'
};

/** #3068 goes to the app's error pop-up and leaves the composer without a note. */
const infoTypeOfDpaFailure = (
	failure: NonNullable<ReturnType<typeof getCounsellingDpaFailure>>,
	translate: (key: string) => string
) => {
	if (reportCentreLegalBlock(failure, translate)) return '';
	return failure.retryable
		? INFO_TYPES.DPA_UNAVAILABLE
		: INFO_TYPES.DPA_RESTRICTED;
};

export interface MessageSubmitInterfaceComponentProps {
	className?: string;
	onSendButton?: Function;
	isTyping?: Function;
	placeholder: string;
	language?: string;
	preselectedFile?: File;
	handleMessageSendSuccess?: Function;
	/** Anonymous enquiry after "Jetzt Chat starten" — use live chat send, not enquiry API. */
	isAnonymousLiveChat?: boolean;
	isSupervisor?: boolean;
	/** ADR-008: per-session supervision side room id; aside sends go here, never the client room. */
	supervisionRoomId?: string;
	/**
	 * WP-B2: the supervision parallel panel owns the side room, so the main
	 * composer no longer offers the supervisor as an audience in 1:1
	 * sessions. Group-chat audiences are untouched. `asideRouting` stays as
	 * the safety net for anything that still carries an aside.
	 */
	hideSupervisorAudience?: boolean;
	/**
	 * Side panel (supervision room, Figma "second Chat Room Desktop"): the
	 * room every send of THIS composer goes to. Overrides the active
	 * session's client room; aside routing (`asideRouting`) still applies on
	 * top. Unset = today's behaviour.
	 */
	targetRoomId?: string;
	/** URL/draft identity for targetRoomId; supervision remains the default. */
	targetChannelKind?: SideRoomChannelKind;
	/** Marks notifications from the internal ADR-016 team room. */
	teamDiscussion?: boolean;
	/** Set only by the dedicated protected feedback composer, never a generic aside. */
	feedbackMailIntent?: boolean;
	/**
	 * T35: dual mode (a side panel is open) — the composer rests at ONE
	 * line on the desktop as well and grows while typing (`composerResize`
	 * compact bounds). The phone rests at one line regardless.
	 */
	compactHeight?: boolean;
	/** Message list sharing vertical space with an in-flow composer, such as Activity preview. */
	inFlowTimelineRef?: React.RefObject<HTMLElement | null>;
	/**
	 * T40 (Frank, round 6): dual mode — the composer loses its outer
	 * frame (border + 24 px radius) and its 16 px inner inset; the field
	 * sits directly in the dock with 4 px corners, and only the card's
	 * OUTER bottom corner stays rounded: `bottom-left` for the main
	 * column, `bottom-right` for the side panel. Implies the one-line
	 * rule (`composerResize.ts` MIN_HEIGHT_FLUSH_DESKTOP = 106). Desktop
	 * only — the phone already runs edge to edge (T10/T31).
	 */
	flushCorner?: 'bottom-left' | 'bottom-right';
	/**
	 * T41: the supervision room's composer wears the supervision accent —
	 * `primary-fixed-dim` field border — so the channel is unmistakable
	 * while writing. Default: the neutral `primary-fixed` hairline.
	 */
	accent?: 'default' | 'supervision' | 'team';
	/**
	 * Whether this composer should claim focus after its draft is ready.
	 * Side panels set this to false when a channel-switch action has explicitly
	 * handed focus to the panel header.
	 */
	autoFocusEditor?: boolean;
	threadRootId?: string | null;
	threadParentPreview?: string | null;
	/**
	 * Relations foundation (#435): direct-reply context. When set, the next
	 * send carries an m.in_reply_to relation to this event and the composer
	 * shows a cancelable quote preview.
	 */
	replyTo?: { eventId: string; author: string; text: string } | null;
	onCancelReply?: () => void;
	/**
	 * Selection reply: answers to marked passages collected for the next send.
	 * Each one shows as its own numbered reply bar above the editor.
	 */
	pendingQuotes?: ComposerPendingQuote[];
	onRemovePendingQuote?: (id: string) => void;
	/**
	 * Selection reply: the composer's send while answers are collected. All
	 * collected passages and the typed text (markdown, '' when none) leave
	 * as ONE message; the send button is ready even while the editor is
	 * empty.
	 */
	onSendPendingQuotes?: (typedText: string) => void;
	/**
	 * Editing (m.replace, #435): when set, the composer prefills this
	 * message's text and the next send edits it in place instead of sending
	 * a new message.
	 */
	editingMessage?: EditContext | null;
	onCancelEdit?: () => void;
	mobileUnreadCount?: number;
	mobileIsScrolledToBottom?: boolean;
	onMobileNavigateBack?: () => void;
	onMobileNavigateDown?: () => void;
	onMobileNavigateBottom?: () => void;
	/** All messages in the current session — used to find the last own message for editing. */
	messages?: MessageItem[];
	/** Close the thread panel (for Escape shortcut). */
	onCloseThread?: () => void;
	/** Notify parent of a local optimistic edit (messageId → new text). */
	onLocalMessageEdit?: (messageId: string, newText: string) => void;
	/** Prefer Matrix-aware ownership from SessionItem when provided. */
	isOwnMessage?: (userId: string) => boolean;
	/**
	 * Called when a send attempt fails (the message never reached the server /
	 * encryption broke). The parent surfaces a "Sending message failed"
	 * notification in the timeline. The composer keeps the typed text so the
	 * user can simply resend.
	 */
	onSendError?: (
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
	) => void;
	/** A user-triggered retry. One request id is handled at most once. */
	retryRequest?: {
		requestId: string;
		failedSendId: string;
		message: string;
		threadRootId?: string | null;
		transportMessage: string;
		isAside: boolean;
		replyToEventId?: string | null;
		mentionedUserIds: string[];
		targetRoomId?: string | null;
		feedbackMailIntent?: boolean;
	} | null;
	onRetrySettled?: (requestId: string) => void;
	/**
	 * #1824: the conversation's own path, for a composer shown outside it
	 * (the Activity Timeline preview) — the draft then resumes in the
	 * conversation, not on the page the composer happened to be on.
	 */
	draftActionPath?: string | null;
	/**
	 * #1824: sending into an archived conversation re-opens it. The Timeline
	 * preview must never do that (it leaves the Timeline), so it passes false.
	 */
	allowDearchive?: boolean;
}

/*
 * Presentational glyphs for the composer, at module scope on purpose.
 *
 * They used to be declared inside the component body, which makes them a new
 * component *type* on every render: React cannot reconcile the old element
 * with the new one, so it unmounts and remounts the whole SVG subtree instead
 * of leaving it alone. This is the composer - it re-renders on every keystroke
 * - so that churn is not academic.
 *
 * None of them closes over anything from the component; the chevron takes the
 * only prop. Keep them here.
 */
const AudienceAllMultiIcon = () => (
	<svg
		width="19"
		height="14"
		viewBox="0 0 19 14"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<path
			d="M0 13.3333V11C0 10.5278 0.121528 10.0937 0.364583 9.69792C0.607639 9.30208 0.930556 9 1.33333 8.79167C2.19444 8.36111 3.06944 8.03819 3.95833 7.82292C4.84722 7.60764 5.75 7.5 6.66667 7.5C7.58333 7.5 8.48611 7.60764 9.375 7.82292C10.2639 8.03819 11.1389 8.36111 12 8.79167C12.4028 9 12.7257 9.30208 12.9688 9.69792C13.2118 10.0937 13.3333 10.5278 13.3333 11V13.3333H0ZM15 13.3333V10.8333C15 10.2222 14.8299 9.63542 14.4896 9.07292C14.1493 8.51042 13.6667 8.02778 13.0417 7.625C13.75 7.70833 14.4167 7.85069 15.0417 8.05208C15.6667 8.25347 16.25 8.5 16.7917 8.79167C17.2917 9.06944 17.6736 9.37847 17.9375 9.71875C18.2014 10.059 18.3333 10.4306 18.3333 10.8333V13.3333H15ZM6.66667 6.66667C5.75 6.66667 4.96528 6.34028 4.3125 5.6875C3.65972 5.03472 3.33333 4.25 3.33333 3.33333C3.33333 2.41667 3.65972 1.63194 4.3125 0.979167C4.96528 0.326389 5.75 0 6.66667 0C7.58333 0 8.36806 0.326389 9.02083 0.979167C9.67361 1.63194 10 2.41667 10 3.33333C10 4.25 9.67361 5.03472 9.02083 5.6875C8.36806 6.34028 7.58333 6.66667 6.66667 6.66667ZM15 3.33333C15 4.25 14.6736 5.03472 14.0208 5.6875C13.3681 6.34028 12.5833 6.66667 11.6667 6.66667C11.5139 6.66667 11.3194 6.6493 11.0833 6.61458C10.8472 6.57986 10.6528 6.54167 10.5 6.5C10.875 6.05556 11.1632 5.5625 11.3646 5.02083C11.566 4.47917 11.6667 3.91667 11.6667 3.33333C11.6667 2.75 11.566 2.1875 11.3646 1.64583C11.1632 1.10417 10.875 0.611111 10.5 0.166667C10.6944 0.0972222 10.8889 0.0520833 11.0833 0.03125C11.2778 0.0104167 11.4722 0 11.6667 0C12.5833 0 13.3681 0.326389 14.0208 0.979167C14.6736 1.63194 15 2.41667 15 3.33333Z"
			fill="currentColor"
		/>
	</svg>
);

const AudienceChipChevronIcon = ({ className }: { className?: string }) => (
	<svg
		width="11"
		height="7"
		viewBox="0 0 11 7"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		className={className}
		aria-hidden="true"
	>
		<path
			d="M5.5 2.56667L1.28333 6.78333L0 5.5L5.5 0L11 5.5L9.71667 6.78333L5.5 2.56667Z"
			fill="currentColor"
		/>
	</svg>
);

/*
 * All four glyphs inherit `currentColor` so they follow the chip's variant.
 * The consultant icon was hardcoded to #4C555F, which is near-invisible on
 * the accent fill — invisible in practice too, because the old label-string
 * icon picker almost never selected it. Now that the role decides
 * (#894 rule C), it shows up.
 */
const AudienceSingleUserIcon = () => (
	<svg
		width="14"
		height="14"
		viewBox="0 0 14 14"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<path
			d="M2.56667 10.0667C3.13333 9.63333 3.76667 9.29167 4.46667 9.04167C5.16667 8.79167 5.9 8.66667 6.66667 8.66667C7.43333 8.66667 8.16667 8.79167 8.86667 9.04167C9.56667 9.29167 10.2 9.63333 10.7667 10.0667C11.1556 9.61111 11.4583 9.09445 11.675 8.51667C11.8917 7.93889 12 7.32222 12 6.66667C12 5.18889 11.4806 3.93056 10.4417 2.89167C9.40278 1.85278 8.14444 1.33333 6.66667 1.33333C5.18889 1.33333 3.93056 1.85278 2.89167 2.89167C1.85278 3.93056 1.33333 5.18889 1.33333 6.66667C1.33333 7.32222 1.44167 7.93889 1.65833 8.51667C1.875 9.09445 2.17778 9.61111 2.56667 10.0667ZM6.66667 7.33333C6.01111 7.33333 5.45833 7.10833 5.00833 6.65833C4.55833 6.20833 4.33333 5.65556 4.33333 5C4.33333 4.34444 4.55833 3.79167 5.00833 3.34167C5.45833 2.89167 6.01111 2.66667 6.66667 2.66667C7.32222 2.66667 7.875 2.89167 8.325 3.34167C8.775 3.79167 9 4.34444 9 5C9 5.65556 8.775 6.20833 8.325 6.65833C7.875 7.10833 7.32222 7.33333 6.66667 7.33333ZM6.66667 13.3333C5.74444 13.3333 4.87778 13.1583 4.06667 12.8083C3.25556 12.4583 2.55 11.9833 1.95 11.3833C1.35 10.7833 0.875 10.0778 0.525 9.26667C0.175 8.45556 0 7.58889 0 6.66667C0 5.74444 0.175 4.87778 0.525 4.06667C0.875 3.25556 1.35 2.55 1.95 1.95C2.55 1.35 3.25556 0.875 4.06667 0.525C4.87778 0.175 5.74444 0 6.66667 0C7.58889 0 8.45556 0.175 9.26667 0.525C10.0778 0.875 10.7833 1.35 11.3833 1.95C11.9833 2.55 12.4583 3.25556 12.8083 4.06667C13.1583 4.87778 13.3333 5.74444 13.3333 6.66667C13.3333 7.58889 13.1583 8.45556 12.8083 9.26667C12.4583 10.0778 11.9833 10.7833 11.3833 11.3833C10.7833 11.9833 10.0778 12.4583 9.26667 12.8083C8.45556 13.1583 7.58889 13.3333 6.66667 13.3333Z"
			fill="currentColor"
		/>
	</svg>
);

const AudienceSingleConsultantIcon = () => (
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
			fill="currentColor"
		/>
	</svg>
);

const AudienceModeratorIcon = () => (
	<svg
		width="11"
		height="14"
		viewBox="0 0 11 14"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden="true"
	>
		<path
			d="M3.675 6.65833C3.225 6.20833 3 5.65556 3 5C3 4.34444 3.225 3.79167 3.675 3.34167C4.125 2.89167 4.67778 2.66667 5.33333 2.66667C5.98889 2.66667 6.54167 2.89167 6.99167 3.34167C7.44167 3.79167 7.66667 4.34444 7.66667 5C7.66667 5.65556 7.44167 6.20833 6.99167 6.65833C6.54167 7.10833 5.98889 7.33333 5.33333 7.33333C4.67778 7.33333 4.125 7.10833 3.675 6.65833ZM5.33333 13.3333C3.78889 12.9444 2.51389 12.0583 1.50833 10.675C0.502778 9.29167 0 7.75556 0 6.06667V2L5.33333 0L10.6667 2V6.06667C10.6667 7.75556 10.1639 9.29167 9.15833 10.675C8.15278 12.0583 6.87778 12.9444 5.33333 13.3333ZM5.33333 1.41667L1.33333 2.91667V6.06667C1.33333 6.66667 1.41667 7.25 1.58333 7.81667C1.75 8.38333 1.97778 8.91667 2.26667 9.41667C2.73333 9.18333 3.22222 9 3.73333 8.86667C4.24444 8.73333 4.77778 8.66667 5.33333 8.66667C5.88889 8.66667 6.42222 8.73333 6.93333 8.86667C7.44445 9 7.93333 9.18333 8.4 9.41667C8.68889 8.91667 8.91667 8.38333 9.08333 7.81667C9.25 7.25 9.33333 6.66667 9.33333 6.06667V2.91667L5.33333 1.41667Z"
			fill="currentColor"
		/>
	</svg>
);

const VOICE_RECORDING_MIN_HEIGHT = 144;

// The height is what the person can see: with the phone keyboard open the
// visual viewport is far shorter than the window, and a cap taken from the
// window let a dragged composer cover the whole visible chat (P0, 03.12.2026).
const getComposerViewport = () => {
	if (typeof window === 'undefined') {
		return { width: 1280, height: 800 };
	}
	const visibleHeight = window.visualViewport?.height;
	return {
		width: window.innerWidth,
		height:
			visibleHeight && visibleHeight > 0
				? Math.min(window.innerHeight, Math.round(visibleHeight))
				: window.innerHeight
	};
};

export const MessageSubmitInterfaceComponent = ({
	className,
	onSendButton,
	isTyping,
	placeholder,
	language,
	preselectedFile,
	handleMessageSendSuccess: onMessageSendSuccess,
	isAnonymousLiveChat = false,
	isSupervisor,
	supervisionRoomId,
	hideSupervisorAudience = false,
	targetRoomId,
	targetChannelKind,
	teamDiscussion = false,
	feedbackMailIntent = false,
	compactHeight = false,
	inFlowTimelineRef,
	flushCorner,
	accent = 'default',
	autoFocusEditor = true,
	threadRootId,
	threadParentPreview,
	replyTo,
	onCancelReply,
	pendingQuotes,
	onRemovePendingQuote,
	onSendPendingQuotes,
	editingMessage,
	onCancelEdit,
	mobileUnreadCount = 0,
	mobileIsScrolledToBottom = false,
	onMobileNavigateBack,
	onMobileNavigateDown,
	onMobileNavigateBottom,
	messages,
	onCloseThread,
	onLocalMessageEdit,
	isOwnMessage,
	onSendError,
	retryRequest,
	onRetrySettled,
	draftActionPath: draftActionPathOverride = null,
	allowDearchive = true
}: MessageSubmitInterfaceComponentProps) => {
	const { t: translate } = useTranslation();

	// Debug logging
	useEffect(() => {
		return () => {
			// console.log('🔥 MessageSubmitInterface UNMOUNTED');
		};
	}, []);
	const tenant = useTenant();
	const navigate = useNavigate();
	const location = useLocation();

	const textareaInputRef = useRef<HTMLDivElement>(null);
	const composerCardRef = useRef<HTMLDivElement>(null);
	// A click or a keystroke makes the focus the reader's own; leaving the
	// card ends it. Either way the automatic-focus mark goes.
	const clearAutoFocusMark = useCallback(() => {
		composerCardRef.current?.removeAttribute(AUTO_FOCUS_ATTRIBUTE);
	}, []);
	const handleComposerCardBlur = useCallback(
		(event: React.FocusEvent<HTMLDivElement>) => {
			const card = event.currentTarget;
			// Switching windows takes the focus without moving the cursor, and
			// the browser gives it back: whose cursor it is must not change.
			if (
				card.contains(event.relatedTarget as Node) ||
				card.contains(document.activeElement)
			) {
				return;
			}
			clearAutoFocusMark();
			setIsComposerSelected(false);
		},
		[clearAutoFocusMark]
	);
	const inputWrapperRef = useRef<HTMLSpanElement>(null);
	const audienceMenuRef = useRef<HTMLDivElement>(null);
	const attachmentInputRef = useRef<HTMLInputElement>(null);
	const mediaRecorderRef = useRef<MediaRecorder | null>(null);
	// Bumped when the composer unmounts: a permission prompt or recorder
	// `stop` event that settles afterwards must not start or keep a take.
	const voiceLifecycleRef = useRef(0);
	// A second click while the permission prompt is open must not open a
	// second stream (the first would keep the microphone on).
	const voiceStartPendingRef = useRef(false);
	const voiceReviewRef = useRef<HTMLDivElement>(null);
	const mediaStreamRef = useRef<MediaStream | null>(null);
	const voiceRecordingTimerRef = useRef<number | null>(null);
	const voiceRecordingDurationRef = useRef(0);
	const voiceRecordingStartedAtRef = useRef<number | null>(null);
	const voiceDiscardAfterStopRef = useRef(false);
	// Send pressed mid-recording: the take goes out as soon as it is stopped
	// (product owner, 3 Dec 2026), instead of opening the review first.
	const voiceSendAfterStopRef = useRef(false);
	const [pendingVoiceSend, setPendingVoiceSend] = useState(false);
	// #1142: a recording is only ever sent from the review. It remembers the
	// feedback intent of the action that started the recording, so changing
	// the composer while the take is under review cannot reclassify it.
	const recordedVoiceRef = useRef<{
		file: File;
		feedbackMailIntent: boolean;
	} | null>(null);

	const { userData } = useContext(UserDataContext);
	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext);
	const { type, path: listPath } = useContext(SessionTypeContext);
	const { matrixClientService } = useMatrixClient();
	const resolvedChatSession = useMemo(
		() => chatTransportService.resolveSession(activeSession),
		[activeSession]
	);
	const enquirySubmissionGuardRef = useRef<ReturnType<
		typeof createEnquirySubmissionGuard
	> | null>(null);
	const enquiryKey = JSON.stringify([
		userData?.userId,
		tenant?.id,
		activeSession.item.id
	]);
	const enquirySubmissionKeyRef = useRef(enquiryKey);
	if (
		!enquirySubmissionGuardRef.current ||
		enquirySubmissionKeyRef.current !== enquiryKey
	) {
		enquirySubmissionGuardRef.current = createEnquirySubmissionGuard();
		enquirySubmissionKeyRef.current = enquiryKey;
	}
	const enquirySubmissionGuard = enquirySubmissionGuardRef.current;

	const [activeInfo, setActiveInfo] = useState(null);
	const [attachmentSelected, setAttachmentSelected] = useState<File | null>(
		null
	);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	// The file send, from before its first byte until the message is out.
	// `uploadProgress` cannot say this: it stays 0 while the token is fetched
	// and the file encrypted.
	const [isAttachmentSending, setIsAttachmentSending] = useState(false);
	const isAttachmentSendingRef = useRef(false);
	const markAttachmentSending = useCallback((sending: boolean) => {
		isAttachmentSendingRef.current = sending;
		setIsAttachmentSending(sending);
	}, []);
	// A send that failed. The file stays staged, so a retry can pick it up.
	const [attachmentFailure, setAttachmentFailure] =
		useState<AttachmentFailureReason | null>(null);
	// A file refused before any upload. It is shown, but it is never sent.
	const [attachmentRejection, setAttachmentRejection] = useState<{
		file: File;
		reason: Extract<AttachmentFailureReason, 'tooLarge' | 'format'>;
	} | null>(null);
	const [isRequestInProgress, setIsRequestInProgress] = useState(false);
	// The send lock is released 1200 ms after a send. The composer may be
	// gone by then (chat closed, test torn down), so the release checks this.
	const isMountedRef = useRef(true);
	useEffect(() => {
		isMountedRef.current = true;
		return () => {
			isMountedRef.current = false;
		};
	}, []);
	// An archived chat re-opening before a send. Its own flag: unlike
	// isRequestInProgress it must not pause draft saving, since the user
	// can keep typing (or switch chats) meanwhile.
	const [isDearchiving, setIsDearchiving] = useState(false);
	const dearchivingRef = useRef(false);
	const holdWhileDearchiving = (pending: Promise<unknown>) => {
		dearchivingRef.current = true;
		setIsDearchiving(true);
		return pending.finally(() => {
			dearchivingRef.current = false;
			setIsDearchiving(false);
		});
	};
	const [attachmentUpload, setAttachmentUpload] =
		useState<AttachmentUploadControl | null>(null);
	const [composerText, setComposerText] = useState('');
	const [highlightedSnippet, setHighlightedSnippet] = useState<string | null>(
		null
	);
	const composerRef = useRef<TipTapComposerRef | null>(null);
	// Rich text mode is permanently on; only the value is needed.
	const [isConsultantAbsent, setIsConsultantAbsent] = useState(
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
			activeSession.consultant?.absent
	);
	const [isSessionArchived, setIsSessionArchived] = useState(
		Number(activeSession.item.status) === STATUS_ARCHIVED
	);
	const [isTypingActive, setIsTypingActive] = useState(activeSession.isGroup);
	const [isVoiceRecording, setIsVoiceRecording] = useState(false);
	// The live microphone, for the recorder's level dots.
	const [voiceStream, setVoiceStream] = useState<MediaStream | null>(null);
	const [voiceRecordingDurationSec, setVoiceRecordingDurationSec] =
		useState(0);
	const [voiceAttachmentDurationSec, setVoiceAttachmentDurationSec] =
		useState(0);
	const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
	const [isEmojiStripOpen, setIsEmojiStripOpen] = useState(false);
	const figmaToolbarRef = useRef<HTMLDivElement | null>(null);
	/**
	 * The docked wrapper (info bar + previews + composer card). Its height is
	 * what the timeline has to keep free, and its host's height is what caps
	 * the composer's growth — both published as CSS variables (T41).
	 */
	const dockedWrapperRef = useRef<HTMLDivElement | null>(null);
	const composerHostHeight = useComposerDock(
		dockedWrapperRef,
		inFlowTimelineRef
	);
	const [emojiPickerAnchorEl, setEmojiPickerAnchorEl] =
		useState<HTMLElement | null>(null);
	const [isCompactActionStripOpen, setIsCompactActionStripOpen] =
		useState(true);
	const composerConversationKey = JSON.stringify([
		activeSession.item.id,
		targetRoomId ?? resolvedChatSession.matrixRoomId,
		threadRootId
	]);
	const composerConversation = useMemo(
		() => Symbol(composerConversationKey),
		[composerConversationKey]
	);
	const [keyboardEdit, setKeyboardEdit] = useState<{
		context: EditContext;
		conversation: symbol;
	} | null>(null);
	const localEdit =
		keyboardEdit?.conversation === composerConversation
			? keyboardEdit.context
			: null;
	const editingMessageId = localEdit?.eventId ?? null;
	const activeEdit = editingMessage ?? localEdit;
	const editTargetEventId = activeEdit?.eventId;
	const editTransportPrefix = activeEdit?.transportPrefix;
	const editScope = useMemo(
		() =>
			Symbol(`${composerConversation.description}|${editTargetEventId}`),
		[composerConversation, editTargetEventId]
	);
	const currentEditScope = useRef(editScope);
	useLayoutEffect(() => {
		currentEditScope.current = editScope;
		return () => {
			currentEditScope.current = null;
		};
	}, [editScope]);
	const [composerViewport, setComposerViewport] =
		useState(getComposerViewport);
	const isMobileViewport =
		composerViewport.width <= COMPOSER_MOBILE_BREAKPOINT;
	const [isExpandedComposer, setIsExpandedComposer] = useState(false);
	// Inside the Drafts center iframe the embedding page widens the frame.
	const composerOwnerId = useId();
	useEffect(() => {
		reportComposerExpanded(composerOwnerId, isExpandedComposer);
	}, [composerOwnerId, isExpandedComposer]);
	useEffect(
		() => () => reportComposerExpanded(composerOwnerId, false),
		[composerOwnerId]
	);
	const [composerHeight, setComposerHeight] = useState<number | null>(null);
	const [autoComposerHeight, setAutoComposerHeight] = useState<number | null>(
		null
	);
	const autoComposerHeightRef = useRef<number | null>(null);
	autoComposerHeightRef.current = autoComposerHeight;
	// Review B2 N-1: the framed→flush re-frame (side panel opening AFTER
	// mount) animates the shell height over 240 ms. Measuring during that
	// transition reads the old chrome and locks a mid-flight height into
	// `--composer-height`; every ended height transition re-measures.
	const [composerSettleTick, setComposerSettleTick] = useState(0);
	const observeEditorContainer = useEditorResize(() =>
		setComposerSettleTick((tick) => tick + 1)
	);
	const setTextareaInputRef = useCallback(
		(node: HTMLDivElement | null) => {
			textareaInputRef.current = node;
			observeEditorContainer(node);
		},
		[observeEditorContainer]
	);
	const [isComposerResizing, setIsComposerResizing] = useState(false);
	const [isComposerSelected, setIsComposerSelected] = useState(false);
	const composerResizeStartRef = useRef<{
		pointerId: number;
		startY: number;
		startHeight: number;
		previousHeight: number | null;
		moved: boolean;
	} | null>(null);
	const [isAudienceMenuOpen, setIsAudienceMenuOpen] = useState(false);
	// Only the setter is needed while the audience blur overlay is disabled
	// (see audienceMenuOverlayStyle below).
	const [, setAudienceOverlayBounds] = useState<{
		top: number;
		left: number;
		width: number;
		height: number;
		borderRadius: string;
	} | null>(null);
	const [audienceOptions, setAudienceOptions] = useState<AudienceOption[]>([
		{ value: AUDIENCE_ALL, label: 'ALL', kind: 'all' }
	]);
	/**
	 * Which chat's stored selection has already been restored. Without this the
	 * restore effect would re-run on every option rebuild and overwrite what the
	 * user just picked — see #894 rule D.
	 */
	const [restoredAudienceKey, setRestoredAudienceKey] = useState<
		string | null
	>(null);
	const [selectedAudienceValues, setSelectedAudienceValues] = useState<
		string[]
	>([AUDIENCE_ALL]);
	const [audienceRefreshTick, setAudienceRefreshTick] = useState(0);
	const [sessionSupervisors, setSessionSupervisors] = useState<
		Array<{ id: string; username: string }>
	>([]);
	const [agencyConsultantDirectory, setAgencyConsultantDirectory] = useState<
		Map<
			string,
			{
				displayName: string;
				username: string;
				matrixUserId?: string | null;
			}
		>
	>(new Map());
	/**
	 * Why the mention directory looks the way it does (#993). Every failure
	 * used to collapse into an empty Map, so a rejected request, a session
	 * without an agency and an agency with no other consultants all produced
	 * the same blank popup — indistinguishable to the user and to us.
	 */
	const [mentionDirectoryState, setMentionDirectoryState] =
		useState<MentionDirectoryState>('loading');
	const [expandedAudienceSections, setExpandedAudienceSections] = useState({
		clients: true,
		counsellors: true,
		moderators: true
	});
	const audienceSelectionStorageKey = audienceSelectionStorageKeyFor(
		activeSession?.item?.id
	);

	const normalizeInitialAlignment = useCallback((rawValue: string) => {
		if (!rawValue) {
			return rawValue;
		}
		return rawValue
			.replace(/text-align\s*:\s*right/gi, 'text-align: left')
			.replace(
				/data-text-align\s*=\s*["']right["']/gi,
				'data-text-align="left"'
			);
	}, []);

	const focusEditorInput = useCallback(() => {
		const inputElement = textareaInputRef.current;
		if (!inputElement) {
			return;
		}

		const editorElement = inputElement.querySelector(
			'[contenteditable="true"]'
		) as HTMLElement | null;
		if (!editorElement) {
			return;
		}

		const activeElement = document.activeElement as HTMLElement | null;
		// Review v6: an open menu (the channel card) and regions marked
		// `data-keeps-focus` (the side-panel header) keep their focus.
		if (isFocusProtected(activeElement)) {
			return;
		}
		if (isTypingElsewhere(activeElement, inputElement)) {
			return;
		}

		// Avoid browser auto-scrolling the whole page when focusing the editor.
		if (typeof (editorElement as any).focus === 'function') {
			(editorElement as any).focus({ preventScroll: true });
		}
	}, []);

	// Load the keys for the current Matrix room.
	const {
		subscriptionKeyLost,
		roomNotFound,
		encryptRoom,
		ready: e2EEReady
	} = useE2EE(activeSession.rid || null);

	const {
		visible: e2eeOverlayVisible,
		setState: setE2EEState,
		overlay: e2eeOverlay
	} = useE2EEViewElements();

	const { visible: requestOverlayVisible, overlay: requestOverlay } =
		useTimeoutOverlay(
			// A file send shows its own state on the card, the whole way.
			isRequestInProgress && !isAttachmentSending,
			null,
			null,
			null,
			5000
		);

	useEffect(() => {
		setIsConsultantAbsent(
			hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
				activeSession.consultant?.absent
		);
		setIsSessionArchived(
			Number(activeSession.item.status) === STATUS_ARCHIVED
		);
		setIsTypingActive(activeSession.isGroup);
	}, [activeSession, activeSession.item.status, userData]);

	const draftActionPath = useMemo(() => {
		if (draftActionPathOverride) {
			return buildSessionChannelPath(
				draftActionPathOverride,
				resolveComposerChannel({
					threadRootId,
					targetRoomId,
					targetChannelKind
				})
			);
		}
		const params = new URLSearchParams(location.search);
		params.delete('embeddedNotifications');
		params.delete('draftScopeKey');
		const query = params.toString();
		// B2 / T24: a draft resumes INSIDE its channel via the one channel
		// parameter — `?channel=thread:<root>` for a thread reply,
		// `?channel=supervision` for the side room's composer
		// (`targetRoomId`) — never the legacy pair.
		return buildSessionChannelPath(
			`${location.pathname}${query ? `?${query}` : ''}`,
			resolveComposerChannel({
				threadRootId,
				targetRoomId,
				targetChannelKind
			})
		);
	}, [
		draftActionPathOverride,
		location.pathname,
		location.search,
		targetChannelKind,
		targetRoomId,
		threadRootId
	]);

	const contact = getContact(activeSession);
	const isAnonymousChat = getModality(activeSession) === Modality.LIVE_CHAT;
	// An archived live chat stays ended and read-only (Frank, 11 Dec 2026).
	// The same rule as isArchivedOnServer (getModality), so this tab and the
	// server check never disagree on what may be re-opened.
	const isArchivedLiveChat = isSessionArchived && isAnonymousChat;
	// An ended live chat ("Chat beenden", status 3) is read-only the same
	// way (Frank, 11 Dec 2026). A restored live chat comes back from the
	// server as ended (status 3), so it stays read-only too.
	const isEndedLiveChat = isReadOnlyLiveChat(activeSession);
	// Notes to its supervision or team side room still go out (and never
	// re-open it); only the chat with the guest itself is closed. The accent
	// marks a side-room composer even before its room id has resolved.
	const isSideRoomComposer =
		Boolean(targetRoomId) || accent !== 'default' || teamDiscussion;
	const blocksEndedLiveChatSend =
		isEndedLiveChat && !isSideRoomComposer && !isSupervisor;
	const currentChatType: 'anonymous' | 'oneOnOne' | 'group' | 'supervision' =
		isSupervisor
			? 'supervision'
			: activeSession.isGroup
				? 'group'
				: isAnonymousChat
					? 'anonymous'
					: 'oneOnOne';
	const isClientUser = useMemo(() => {
		const hasAskerAuthority = hasUserAuthority(
			AUTHORITIES.ASKER_DEFAULT,
			userData
		);
		const hasConsultantAuthority = hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		);
		// "Client" here means pure asker only. Whether a counsellor gets the
		// recipient picker is decided by the chat type (audienceSelectorVisibility).
		return hasAskerAuthority && !hasConsultantAuthority;
	}, [userData]);
	// ADR-006 modality: the recipient picker exists only in the event chat
	// type (a self-help group's chat, SELF_HELP). An unknown type stays
	// undefined so the picker fails safe. See audienceSelectorVisibility.
	const audienceModality = getModalityIfKnown(activeSession);
	const retainsGroupAudience = retainsGroupAudienceSelection({
		chatType: currentChatType,
		modality: audienceModality,
		isClientUser
	});

	const draftTitle = useMemo(() => {
		const topicName =
			typeof activeSession?.item?.topic === 'object'
				? activeSession?.item?.topic?.name
				: activeSession?.item?.topic;
		return contact?.displayName || contact?.username || topicName || null;
	}, [activeSession, contact]);

	const draftPractice = usePracticeActive();
	const forcedDraftScopeKey = useMemo(() => {
		// Both direct drafts and thread drafts belong to their target room.
		// A stale deep link must not redirect a side-room draft to the case.
		if (targetRoomId) {
			return `scope:${targetRoomId}|thread:${threadRootId || 'main'}`;
		}
		const params = new URLSearchParams(location.search);
		const requested = params.getAll('draftScopeKey').at(-1);
		return requested &&
			(isOpaqueDraftScope(requested) ||
				(draftPractice && isPracticeDraftScope(requested)))
			? requested
			: null;
	}, [draftPractice, location.search, targetRoomId, threadRootId]);

	const loadDraftIntoComposer = useCallback(
		(loadedState: EditorState, rawDraft?: string) => {
			try {
				const draftValue = (rawDraft || '').trim();
				if (draftValue) {
					// TipTap drafts are saved as HTML now; load raw draft directly to preserve formatting.
					const normalizedDraft = normalizeInitialAlignment(
						rawDraft || ''
					);
					setComposerText(normalizedDraft || '');
					composerRef.current?.setText(normalizedDraft || '');
					return;
				}
				// Backward fallback for any legacy empty/raw conversion edge-cases.
				const contentState = loadedState.getCurrentContent();
				const rawObject = convertToRaw(
					escapeMarkdownChars(contentState)
				);
				const markdownString = draftToMarkdown(rawObject, {
					escapeMarkdownCharacters: false
				});
				const normalizedDraft =
					normalizeInitialAlignment(markdownString);
				setComposerText(normalizedDraft);
				composerRef.current?.setText(normalizedDraft);
			} catch {
				setComposerText('');
				composerRef.current?.clear();
			}
		},
		[normalizeInitialAlignment]
	);

	// Editing (#435): prefill the composer with the message being edited.
	// Depend on the specific fields (not the object identity) so a new
	// editingMessage reference with the same content doesn't re-run the effect.
	const editingMessageEventId = editingMessage?.eventId;
	const editingMessageText = editingMessage?.text;
	useEffect(() => {
		if (editingMessageText === undefined) {
			return;
		}
		setComposerText(editingMessageText);
		composerRef.current?.setText(editingMessageText);
		composerRef.current?.focus();
	}, [editingMessageEventId, editingMessageText]);

	const isAnonymousEnquiryComposer =
		type === SESSION_LIST_TYPES.ENQUIRY && isAnonymousChat;
	const askerMessageTransport = resolveAskerMessageTransport({
		isEnquiryListType: type === SESSION_LIST_TYPES.ENQUIRY,
		sessionStatus: activeSession.item?.status,
		hasAskerAuthority: hasUserAuthority(
			AUTHORITIES.ASKER_DEFAULT,
			userData
		),
		isAnonymousLiveChat,
		hasEnquiryMessage: Boolean(activeSession.item?.messageDate),
		isMatrixSession: resolvedChatSession.isMatrixSession,
		matrixRoomId: resolvedChatSession.matrixRoomId
	});

	const {
		onChange: onDraftMessageChange,
		loaded: draftLoaded,
		clearDraftMessage,
		draftScope,
		retireDraftScope
	} = useDraftMessage(
		!isRequestInProgress && !isAnonymousEnquiryComposer,
		loadDraftIntoComposer,
		{
			threadRootId: threadRootId || null,
			actionPath: draftActionPath,
			sessionId: activeSession?.item?.id ?? null,
			roomRef: activeSession?.rid ?? null,
			title: draftTitle,
			forcedScopeKey: forcedDraftScopeKey,
			// A side room's draft never mixes with the client room's (#1824).
			isolateScope: Boolean(targetRoomId)
		}
	);

	const handleComposerChange = useCallback(
		(nextValue: string) => {
			// The editor (ProseMirror) has already drawn the keystroke itself;
			// React only follows with the send button, height and counters. As
			// a transition that render no longer blocks the next keystroke —
			// typing on phones felt sluggish (performance, 03.12.2026). Sends
			// read the live editor (`getTypedMarkdownMessage`), and
			// TipTapComposer ignores a late echo of its own value.
			React.startTransition(() => setComposerText(nextValue));
			onDraftMessageChange(nextValue);
			// An ended live chat takes nothing from its client room's
			// composer, not even the guest-visible typing signal.
			if (isTyping && !blocksEndedLiveChatSend) {
				isTyping(!getPlainTextFromComposerValue(nextValue).trim());
			}
		},
		[blocksEndedLiveChatSend, isTyping, onDraftMessageChange]
	);

	useEffect(() => {
		const handleSnippet = (event: Event) => {
			const customEvent = event as CustomEvent<{
				text?: string;
				anchorId?: string;
			}>;
			const snippet = customEvent?.detail?.text || '';
			if (!snippet.trim()) {
				return;
			}
			setHighlightedSnippet(snippet);
			composerRef.current?.insertSnippet({
				text: snippet,
				anchorId: customEvent?.detail?.anchorId || null
			});
		};
		window.addEventListener(
			HIGHLIGHT_SNIPPET_SELECTED_EVENT,
			handleSnippet
		);
		return () => {
			window.removeEventListener(
				HIGHLIGHT_SNIPPET_SELECTED_EVENT,
				handleSnippet
			);
		};
	}, []);

	useEffect(() => {
		if (blocksEndedLiveChatSend) {
			// Everyone in the chat with the guest is told it has ended.
			setActiveInfo(INFO_TYPES.ARCHIVED);
		} else if (
			isSessionArchived &&
			!isArchivedLiveChat &&
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
		) {
			setActiveInfo(INFO_TYPES.ARCHIVED);
		} else if (isConsultantAbsent) {
			setActiveInfo(INFO_TYPES.ABSENT);
		} else {
			setActiveInfo(null);
		}
	}, [
		blocksEndedLiveChatSend,
		isArchivedLiveChat,
		isConsultantAbsent,
		isSessionArchived,
		userData
	]);

	const getTypedMarkdownMessage = useCallback(() => {
		const liveEditorHtml = composerRef.current?.getHTML();
		// Use latest editor snapshot first to avoid stale last-action/last-char issues.
		return resolveComposerMessageSnapshot(liveEditorHtml, composerText);
	}, [composerText]);

	const hasMessageContent = useCallback((rawMessage?: string | null) => {
		return getPlainTextFromComposerValue(rawMessage).trim().length > 0;
	}, []);

	// Extracted to ./composerTransportEncoding so the encoding can be covered by
	// the toolbar round-trip test; behaviour is unchanged.

	useEffect(() => {
		if (!activeInfo && isConsultantAbsent) {
			setActiveInfo(INFO_TYPES.ABSENT);
		}
	}, [activeInfo]); // eslint-disable-line react-hooks/exhaustive-deps

	const removeSelectedAttachment = useCallback(() => {
		const attachmentInput: any = attachmentInputRef.current;
		if (attachmentInput) {
			attachmentInput.value = '';
		}
	}, []);

	const cleanupAttachment = useCallback(() => {
		setUploadProgress(0);
		setAttachmentSelected(null);
		setAttachmentFailure(null);
		setAttachmentRejection(null);
		setAttachmentUpload(null);
		setVoiceAttachmentDurationSec(0);
		recordedVoiceRef.current = null;
		if (voicePreviewUrl) {
			URL.revokeObjectURL(voicePreviewUrl);
		}
		setVoicePreviewUrl(null);
		removeSelectedAttachment();
	}, [removeSelectedAttachment, voicePreviewUrl]);

	// The card's file right now. A send that settles late clears the card
	// only if it still shows what that send took (or nothing): a file staged
	// meanwhile, maybe in another chat, stays.
	const attachmentSelectedRef = useRef<File | null>(null);
	attachmentSelectedRef.current = attachmentSelected;
	// A refused file shows on the card too, without being selected.
	const attachmentRejectionRef = useRef(attachmentRejection);
	attachmentRejectionRef.current = attachmentRejection;
	const cleanupSentAttachment = useCallback(
		(sent: File | null) => {
			const staged = attachmentSelectedRef.current;
			if ((staged && staged !== sent) || attachmentRejectionRef.current) {
				return;
			}
			cleanupAttachment();
		},
		[cleanupAttachment]
	);

	const cleanupVoiceRecorder = useCallback(() => {
		if (voiceRecordingTimerRef.current) {
			window.clearInterval(voiceRecordingTimerRef.current);
			voiceRecordingTimerRef.current = null;
		}
		setIsVoiceRecording(false);
		setVoiceRecordingDurationSec(0);
		voiceRecordingDurationRef.current = 0;
		voiceRecordingStartedAtRef.current = null;
		voiceDiscardAfterStopRef.current = false;
		voiceSendAfterStopRef.current = false;
		if (mediaRecorderRef.current) {
			mediaRecorderRef.current = null;
		}
		if (mediaStreamRef.current) {
			mediaStreamRef.current.getTracks().forEach((track) => track.stop());
			mediaStreamRef.current = null;
		}
		setVoiceStream(null);
	}, []);

	const handleCardlessUploadError = useCallback(
		(reason: AttachmentFailureReason) => {
			// Discarding a take while it uploads is not an error to report.
			if (reason !== 'cancelled') {
				setActiveInfo(
					reason === 'serverTooLarge'
						? INFO_TYPES.ATTACHMENT_SIZE_ERROR
						: reason === 'format'
							? INFO_TYPES.ATTACHMENT_FORMAT_ERROR
							: INFO_TYPES.ATTACHMENT_OTHER_ERROR
				);
			}
			cleanupAttachment();
			setTimeout(() => setIsRequestInProgress(false), 1200);
		},
		[cleanupAttachment]
	);

	/**
	 * A failed send never takes anything away: the file stays on the card with
	 * the reason and a retry, and the draft stays in the editor. A recorded
	 * voice note has no such card and reports through the info banner. So does a
	 * file whose chat the person has left: a retry would send it to the wrong one.
	 */
	const handleAttachmentSendFailure = useCallback(
		(
			error: unknown,
			attachment: File,
			cancelled: boolean,
			withoutCard: boolean
		) => {
			const reason = classifyAttachmentSendError(error, cancelled);
			setUploadProgress(0);
			if (reason !== 'cancelled') {
				// Reason and status only: never the file name or the caption.
				apiPostError({
					name: 'MatrixAttachmentSendError',
					message: `Attachment send failed: ${reason}, status ${attachmentFailureStatus(error) ?? 'none'}, ${attachment.size} bytes`,
					level: ERROR_LEVEL_WARN
				}).then();
			}
			if (withoutCard) {
				handleCardlessUploadError(reason);
				return;
			}
			setAttachmentFailure(reason);
			setIsRequestInProgress(false);
		},
		[handleCardlessUploadError]
	);

	const stopVoiceRecording = useCallback(
		(options?: { discard?: boolean }) => {
			// Sticky until `onstop` runs: Cancel after Stop must still win.
			voiceDiscardAfterStopRef.current =
				voiceDiscardAfterStopRef.current || !!options?.discard;
			const recorder = mediaRecorderRef.current;
			if (recorder) {
				if (recorder.state !== 'inactive') {
					recorder.stop();
				}
				// An inactive recorder has been stopped already; its
				// `onstop` reads the flag and cleans up.
				return;
			}
			cleanupVoiceRecorder();
		},
		[cleanupVoiceRecorder]
	);

	// #1142: a take belongs to the chat it was made in. If the composer is
	// reused for another session or side channel while a take is recording
	// or under review, drop it instead of letting Send deliver it there.
	// Starting a message edit counts as a change too: an edit is never sent
	// as a voice note.
	const composerDestinationKey = [
		// A different account can open the same room in this tab.
		JSON.stringify([userData?.userId, tenant?.id, draftPractice]),
		activeSession.item.id,
		targetRoomId ?? '',
		threadRootId ?? '',
		// Supervision routing resolves asynchronously: a take made before it
		// settled would be sent to the side room with a stale feedback intent.
		// The side room only matters for a supervisor; for everyone else a
		// late `supervisionRoomId` leaves the take's route unchanged.
		isSupervisor ? `supervisor:${supervisionRoomId ?? ''}` : '',
		editingMessage?.eventId ?? editingMessageId ?? ''
	].join('|');
	const voiceDestinationRef = useRef(composerDestinationKey);
	useEffect(() => {
		if (voiceDestinationRef.current === composerDestinationKey) {
			return;
		}
		voiceDestinationRef.current = composerDestinationKey;
		if (mediaRecorderRef.current) {
			stopVoiceRecording({ discard: true });
		}
		// The same goes for a chosen file, unless it is already on its way: that
		// send keeps the room it started with.
		if (!isAttachmentSendingRef.current) {
			cleanupAttachment();
			return;
		}
		// Its text belongs to the chat it started in, and the next chat replaces
		// the editor only if it has a draft of its own. An edit brings its own
		// text.
		if (!editingMessage && !editingMessageId) {
			setComposerText('');
			composerRef.current?.clear();
		}
	}, [
		composerDestinationKey,
		stopVoiceRecording,
		cleanupAttachment,
		editingMessage,
		editingMessageId
	]);

	// Keep chat input ready for direct typing when opening/changing chats.
	useEffect(() => {
		// Do not steal focus from explicit thread reply input.
		if (threadRootId) {
			return;
		}
		if (!draftLoaded) {
			return;
		}
		// On mobile, auto-focus can trigger viewport scrolling that shifts header/composer.
		if (window.innerWidth <= 900) {
			return;
		}

		return scheduleComposerAutoFocus(() => {
			// Review v6: never pull focus off an open menu or a
			// `data-keeps-focus` region (the side-panel header).
			if (isFocusProtected(document.activeElement)) {
				return;
			}
			// Nor off another editor the person is typing in: chat card and
			// side panel each run this once their draft has loaded, and the
			// later one used to pull focus out mid-word.
			if (
				isTypingElsewhere(
					document.activeElement,
					textareaInputRef.current
				)
			) {
				return;
			}
			// Frank (16.09.): this cursor is the app's, not the reader's —
			// the card is marked so it does not count as writing.
			focusComposerAutomatically(composerCardRef.current, () => {
				// Not runAction('alignLeft'): its focus lands a frame later,
				// past the checks above, and took the other composer's focus.
				composerRef.current?.resetTextAlign();
				focusEditorInput();
			});
			// The app's initial cursor is not an explicit request to expand the dock.
			if (composerCardRef.current?.hasAttribute(AUTO_FOCUS_ATTRIBUTE)) {
				setIsComposerSelected(false);
			}
		}, autoFocusEditor);
	}, [
		activeSession.item.matrixRoomId,
		activeSession.item.id,
		autoFocusEditor,
		draftLoaded,
		focusEditorInput,
		threadRootId
	]);

	// Keep mobile stable: avoid page-level scroll jumps on focus/viewport resize.
	useEffect(() => {
		return;
	}, []);

	const captureVisit = useComposerVisit({
		userId: userData?.userId,
		tenantId: tenant?.id,
		practice: draftPractice,
		conversation: composerConversation,
		roomId: activeSession.item.matrixRoomId,
		draftKey: forcedDraftScopeKey,
		listPath
	});

	const sendEnquiry = useCallback(
		async (
			message,
			attachment: File | null = null,
			sentComposerHtml = ''
		) => {
			const attempt = captureVisit();
			if (!enquirySubmissionGuard.tryStart()) {
				setIsRequestInProgress(false);
				return;
			}
			if (!matrixClientService) {
				enquirySubmissionGuard.markFailed();
				setIsRequestInProgress(false);
				setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
				return;
			}
			// #1401: the session may show no Matrix room yet (list fetched before
			// registration persisted the holding room) or none at all (the agency
			// has no Matrix service account on this deployment). Re-read the
			// session and give /sync a moment before deciding; a definite miss is
			// reported with its reason instead of the generic retry prompt.
			const roomResolution = await resolveEnquiryMatrixRoom({
				knownRoomId: resolvedChatSession.matrixRoomId,
				fetchSessionRoomId: () =>
					apiGetSessionRoomBySessionId(activeSession.item.id).then(
						(response) =>
							response?.sessions?.[0]?.session?.matrixRoomId ??
							null
					),
				isRoomEncrypted: (roomId) => {
					const client = matrixClientService.getClient();
					return !!client && isMatrixRoomEncrypted(client, roomId);
				}
			});
			if (
				!attempt.canSend() ||
				roomResolution.status === 'lookup-failed'
			) {
				enquirySubmissionGuard.markFailed();
				setIsRequestInProgress(false);
				if (attempt.isVisible())
					setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
				return;
			}
			if (roomResolution.status !== 'ready') {
				enquirySubmissionGuard.markFailed();
				setIsRequestInProgress(false);
				setActiveInfo(INFO_TYPES.ENQUIRY_ROOM_UNAVAILABLE);
				apiPostError({
					name:
						roomResolution.status === 'room-missing'
							? 'EnquiryMatrixRoomMissing'
							: 'EnquiryMatrixRoomNotEncrypted',
					message:
						roomResolution.status === 'room-missing'
							? `Enquiry session ${activeSession.item.id} (agency ${activeSession.item.agencyId}) has no Matrix room; registration did not provision the agency holding room`
							: `Matrix room ${roomResolution.roomId} of enquiry session ${activeSession.item.id} did not become an encrypted room in time`,
					level: ERROR_LEVEL_ERROR
				}).then();
				return;
			}
			const matrixRoomId = roomResolution.roomId;
			// ADR-047: no 2FA recommendation in the sign-in that sends the
			// enquiry. Marked on the attempt, so a lost confirmation counts too.
			markEnquirySentSinceSignIn(userData?.userId ?? '');
			const submissionUserId = matrixClientService
				.getClient()
				?.getUserId();
			// The permission check and Matrix send can each outlive the login.
			const requireSender = () => {
				if (!attempt.canSend())
					throw new DOMException(
						'Enquiry send cancelled',
						'AbortError'
					);
			};
			let sentNow = false;
			let matchesDraft = true;
			return sendEncryptedInitialEnquiry({
				sessionId: activeSession.item.id,
				onFinalized: () => {
					if (
						submissionUserId &&
						matrixClientService.getClient()?.getUserId() ===
							submissionUserId
					)
						markEnquiryFinalized(
							submissionUserId,
							activeSession.item.id
						);
				},
				sendEncryptedMatrixMessage: async (transactionId) => {
					requireSender();
					sentNow = true;
					return sendInitialEnquiryMatrixEvent({
						message,
						attachment,
						transactionId,
						sendText: (text, txnId) =>
							matrixClientService.sendMessage(
								matrixRoomId,
								text,
								{ canSend: attempt.canSend },
								txnId
							),
						// B3: a staged image goes out as the enquiry event
						// itself, with the text as its caption. Finalizing
						// the enquiry notifies the agency, so no extra
						// per-message notification here.
						sendFile: (file, caption) => {
							const attachmentOptions: Parameters<
								typeof apiSendMatrixAttachmentMessage
							>[2] = {
								canSend: attempt.canSend,
								senderDisplayName:
									userData?.displayName ||
									userData?.userName ||
									null
							};
							if (caption) {
								attachmentOptions.caption = caption;
							}
							return apiSendMatrixAttachmentMessage(
								matrixRoomId,
								file,
								attachmentOptions,
								() => Promise.resolve()
							);
						}
					});
				},
				finalizeEnquiry: async (matrixEventId) => {
					matchesDraft = enquirySubmissionGuard.matchesSubmittedDraft(
						matrixEventId,
						sentComposerHtml,
						sentNow
					);
					requireSender();
					return apiSendEnquiry(
						activeSession.item.id,
						matrixEventId,
						language
					);
				}
			})
				.then((response) => {
					enquirySubmissionGuard.markSucceeded();
					if (!attempt.canConfirm()) return;
					reloadActiveSession?.();
					return encryptRoom(
						setE2EEState,
						response.matrixRoomId
					).then(() => {
						if (attempt.canConfirm()) onSendButton?.(response);
					});
				})
				.then(async () => {
					if (!attempt.canConfirm()) return;
					if (!matchesDraft) {
						setActiveInfo('');
						return;
					}
					// Dev test 2 Dec 2026: the first enquiry takes seconds to
					// go out, and the composer stays open meanwhile. Only the
					// sent text leaves it; what was typed since stays and
					// becomes the next draft.
					const typedDuringSend = composerTextTypedDuringSend(
						composerRef.current?.getHTML(),
						sentComposerHtml
					);
					setComposerText(typedDuringSend);
					if (typedDuringSend) {
						composerRef.current?.setText(typedDuringSend);
					} else {
						composerRef.current?.clear();
					}
					if (attachment) {
						removeSelectedAttachment();
						cleanupAttachment();
					}
					await clearDraftMessage();
					if (!attempt.canConfirm()) return;
					// Read again after the wait: words typed meanwhile belong
					// in the next draft, not the snapshot from before it.
					const nextDraft = composerDraftAfterSend(
						composerRef.current?.getHTML(),
						sentComposerHtml
					);
					if (nextDraft) onDraftMessageChange(nextDraft);
					setActiveInfo('');
				})
				.then(() => setIsRequestInProgress(false))
				.catch((error) => {
					enquirySubmissionGuard.markFailed();
					setIsRequestInProgress(false);
					if (!attempt.isVisible()) return;
					const failure = getCounsellingDpaFailure(error);
					setActiveInfo(
						failure
							? infoTypeOfDpaFailure(failure, translate)
							: INFO_TYPES.MESSAGE_SEND_ERROR
					);
					apiPostError({
						name: error?.name || 'EnquiryMessageSendError',
						message:
							error?.message || 'Failed to send enquiry message',
						stack: error?.stack,
						level: ERROR_LEVEL_WARN
					}).then();
				});
		},
		[
			activeSession.item.agencyId,
			activeSession.item.id,
			captureVisit,
			enquirySubmissionGuard,
			encryptRoom,
			language,
			matrixClientService,
			onSendButton,
			clearDraftMessage,
			onDraftMessageChange,
			removeSelectedAttachment,
			cleanupAttachment,
			userData?.displayName,
			userData?.userId,
			userData?.userName,
			reloadActiveSession,
			resolvedChatSession.matrixRoomId,
			setE2EEState,
			translate
		]
	);

	// #2345: after a new message reached the client room, re-open the case
	// if this tab missed that the other side archived it.
	const reopenIfArchivedAfterSend = useReopenArchivedAfterSend({
		allowDearchive,
		toSideRoom:
			Boolean(targetRoomId) || teamDiscussion || Boolean(isSupervisor)
	});

	const handleMessageSendSuccess = useCallback(
		(preserveComposer = false) => {
			reloadSessionAfterSendIfNeeded(
				{
					isMatrixSession: resolvedChatSession.isMatrixSession,
					clientRoomId: resolvedChatSession.matrixRoomId
				},
				reloadActiveSession
			);
			onMessageSendSuccess?.();
			if (preserveComposer) {
				setIsRequestInProgress(false);
				return;
			}
			setComposerText('');
			composerRef.current?.clear();
			/**
			 * The recipient selection deliberately survives sending (#894 rule
			 * D). Resetting to "everyone" here would widen the audience of the
			 * *next* message beyond what the user last chose — the disclosing
			 * direction — and would also make the per-chat memory pointless,
			 * since the stored value would only ever be the post-send default.
			 * The chip stays in its "targeted" colour so the restriction is
			 * visible while it is in force.
			 */
			setIsAudienceMenuOpen(false);
			const draftCleared = clearDraftMessage();
			setActiveInfo('');
			// Loading or saving the next draft must not cross the pending
			// outgoing PATCH → DELETE, even when transport takes over 1200 ms.
			void Promise.allSettled([
				draftCleared,
				new Promise<void>((resolve) => setTimeout(resolve, 1200))
			]).then(() => {
				if (isMountedRef.current) {
					setIsRequestInProgress(false);
				}
			});
		},
		[
			clearDraftMessage,
			onMessageSendSuccess,
			reloadActiveSession,
			resolvedChatSession.isMatrixSession,
			resolvedChatSession.matrixRoomId
		]
	);

	const sendMessage = useCallback(
		async (
			message,
			attachment: File,
			isEncrypted,
			isAside = false,
			retryOfId?: string,
			rawMessage?: string,
			preserveComposerOnSuccess = false,
			retryReplyToEventId?: string | null,
			retryMentionedUserIds?: string[],
			retryTargetRoomId?: string | null,
			sentFeedbackMailIntent = false
		) => {
			const sendToRoomWithId = activeSession.rid || activeSession.item.id;
			// Determine if this is a Matrix-backed session.
			// Some sessions still have a legacy rid while exposing matrixRoomId.
			const isMatrixSession = resolvedChatSession.isMatrixSession;
			const matrixSessionId = isMatrixSession
				? resolveMatrixSessionId(resolvedChatSession.sessionId)
				: undefined;
			const clientRoomId = isMatrixSession
				? resolvePrimaryRoomId({
						targetRoomId,
						clientRoomId: resolvedChatSession.matrixRoomId
					})
				: undefined;
			// The keyboard shortcut and message menu update the same Matrix event
			// through the same rich-text transport.
			if (editTargetEventId && !retryOfId) {
				const notificationId = `message-edit-failed-${editTargetEventId}`;
				try {
					if (!clientRoomId) {
						throw new Error(
							'Cannot edit message: session has no Matrix room'
						);
					}
					await chatTransportService.editTextMessage({
						matrixRoomId: clientRoomId,
						targetEventId: editTargetEventId,
						message
					});
				} catch (error) {
					setIsRequestInProgress(false);
					if (currentEditScope.current === editScope) {
						const title = translate(
							'message.submit.editFailedTitle'
						);
						const text = translate('message.submit.editFailedText');
						appSnackbarStack.enqueue({
							id: notificationId,
							announcement: `${title}. ${text}`,
							render: ({ dismiss }) => (
								<M3Snackbar
									placement="inline"
									tone="error"
									message={
										<>
											<strong>{title}</strong>
											<br />
											{text}
										</>
									}
									onClose={dismiss}
									closeLabel={translate('app.close')}
								/>
							)
						});
					}
					const failure = error instanceof Error ? error : null;
					void apiPostError({
						name: failure?.name || 'MatrixMessageEditError',
						message:
							failure?.message ||
							'Failed to edit Matrix chat message',
						stack: failure?.stack,
						level: ERROR_LEVEL_WARN
					});
					return;
				}
				appSnackbarStack.dismiss(notificationId);
				if (currentEditScope.current !== editScope) {
					setIsRequestInProgress(false);
					return;
				}
				if (editingMessageId) {
					onLocalMessageEdit?.(editTargetEventId, message);
				}
				if (
					rawMessage !== undefined &&
					getTypedMarkdownMessage() !== rawMessage
				) {
					setIsRequestInProgress(false);
					return;
				}
				onSendButton?.();
				setKeyboardEdit(null);
				handleMessageSendSuccess(preserveComposerOnSuccess);
				onCancelEdit?.();
				return;
			}

			// ADR-008: aside messages (supervisor feedback / explicit VISIBLE_TO)
			// go to the supervision side room, never the client-facing room.
			const asideRouting = resolveAsideTargetRoomId({
				isAside,
				clientRoomId,
				supervisionRoomId
			});
			if (asideRouting.abort) {
				// An aside with no side room must never leak into the client
				// room — abort the send and surface an error instead.
				setIsRequestInProgress(false);
				setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
				apiPostError({
					name: 'SupervisionAsideRoutingError',
					message:
						'Aside message has no supervision side room id; send aborted to avoid leaking into the client room',
					level: ERROR_LEVEL_WARN
				}).then();
				return;
			}
			const matrixRoomId =
				(retryOfId && retryTargetRoomId) ||
				asideRouting.targetRoomId ||
				undefined;
			const getSendMailNotificationStatus = () => !activeSession.isGroup;

			const hasTextContent = hasMessageContent(message);
			// The composer stays mounted across chats, and a running send keeps
			// going after the person has moved on. What it leaves behind must not
			// touch the chat they are in now.
			let leftChatDuringSend = false;
			if (attachment) {
				const isRecordedVoice =
					recordedVoiceRef.current?.file === attachment;
				// Matrix attachments stay on the SDK media path.
				if (hasMatrixSessionId(matrixSessionId)) {
					const abortController = new AbortController();
					const sendDestination = voiceDestinationRef.current;
					const { canSend, ownsUpload, isVisible } = captureVisit();
					const stillOwnsUpload = (sent = false) => {
						if (canSend()) return true;
						if (!sent && isVisible()) {
							setUploadProgress(0);
							setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
						} else {
							cleanupSentAttachment(attachment);
						}
						setIsRequestInProgress(false);
						return false;
					};
					if (!stillOwnsUpload()) return;
					try {
						if (!matrixRoomId) {
							throw new Error('Matrix room ID is missing');
						}

						setAttachmentFailure(null);
						markAttachmentSending(true);
						setAttachmentUpload({
							abort: () => abortController.abort()
						});

						await apiSendMatrixAttachmentMessage(
							matrixRoomId,
							attachment,
							{
								abortController,
								canSend: ownsUpload,
								uploadProgress: setUploadProgress,
								// The draft goes out as the caption of this one
								// event, so file and text arrive together or not
								// at all. A recorded voice note carries no text.
								...(hasTextContent
									? {
											caption: message,
											mentionedUserIds:
												extractMentionedUserIds(
													rawMessage ??
														composerRef.current?.getHTML()
												)
										}
									: {}),
								...(isRecordedVoice
									? {}
									: {
											replyToEventId:
												replyTo?.eventId || null
										}),
								threadRootId: threadRootId || null,
								supervisorMessage: !!isSupervisor,
								feedbackMailIntent: sentFeedbackMailIntent,
								senderDisplayName:
									userData?.displayName ||
									userData?.userName ||
									`${userData?.firstName || ''} ${userData?.lastName || ''}`.trim() ||
									'User',
								teamDiscussion
							}
						);
					} catch (error: unknown) {
						if (!stillOwnsUpload()) return;
						handleAttachmentSendFailure(
							error,
							attachment,
							abortController.signal.aborted,
							isRecordedVoice ||
								voiceDestinationRef.current !== sendDestination
						);
						return;
					} finally {
						markAttachmentSending(false);
						setAttachmentUpload(null);
					}
					if (!stillOwnsUpload(true)) return;
					leftChatDuringSend =
						voiceDestinationRef.current !== sendDestination;
					if (!isRecordedVoice && !leftChatDuringSend) {
						onCancelReply && onCancelReply();
					}
				} else {
					// Sessions without a Matrix room cannot receive
					// attachments anymore; uploads go through Matrix media.
					handleAttachmentSendFailure(
						new Error('Session has no Matrix room'),
						attachment,
						false,
						isRecordedVoice
					);
					return;
				}
			}

			// For Matrix: if we uploaded an attachment, the message was already sent with it
			// Only send a separate text message if there's text and no attachment
			// Retry requests carry the preserved original explicitly. Do not depend
			// on the editor state having committed before deciding whether to send.
			const shouldSendTextMessage =
				hasTextContent &&
				(!attachment || !hasMatrixSessionId(matrixSessionId));

			if (shouldSendTextMessage) {
				// Intentional mentions (#435): read from the composer's own
				// HTML (mention pills carry data-mention-matrix-id there)
				// before it is cleared by handleMessageSendSuccess.
				const mentionedUserIds = retryOfId
					? retryMentionedUserIds || []
					: // The text that is sent, not the composer: it may show
						// another chat by now (archived chat re-opening).
						extractMentionedUserIds(
							rawMessage ?? composerRef.current?.getHTML()
						);
				await apiSendMessage(
					message,
					sendToRoomWithId,
					getSendMailNotificationStatus() && !attachment,
					isEncrypted,
					matrixSessionId,
					matrixRoomId, // Pass Matrix room ID for SDK sending
					threadRootId || null,
					!!isSupervisor,
					userData?.displayName ||
						userData?.userName ||
						`${userData?.firstName || ''} ${userData?.lastName || ''}`.trim() ||
						'User',
					matrixClientService,
					retryOfId
						? retryReplyToEventId || null
						: replyTo?.eventId || null,
					mentionedUserIds,
					teamDiscussion,
					sentFeedbackMailIntent
				)
					.then(() => {
						// The message is in the room now, whatever the key
						// step below does (#2345).
						reopenIfArchivedAfterSend(
							isAside ||
								(matrixRoomId || null) !==
									(clientRoomId || null)
						);
					})
					.then(() => encryptRoom(setE2EEState))
					.then(() => {
						onSendButton && onSendButton();
						handleMessageSendSuccess(preserveComposerOnSuccess);
						// A retried text send owns no attachment: it must not
						// drop a voice take that is under review.
						if (!retryOfId) {
							cleanupSentAttachment(attachment);
						}
						// Reply context is consumed by the send (#435).
						if (!retryOfId) {
							onCancelReply && onCancelReply();
						}
					})
					.catch((error) => {
						setIsRequestInProgress(false);
						const dpaFailure = getCounsellingDpaFailure(error);
						if (dpaFailure) {
							setActiveInfo(
								infoTypeOfDpaFailure(dpaFailure, translate)
							);
							return;
						}
						setActiveInfo((info) =>
							info === INFO_TYPES.DPA_RESTRICTED ||
							info === INFO_TYPES.DPA_UNAVAILABLE
								? ''
								: info
						);
						// Surface the failure in the timeline ("Sending message
						// failed"); the composer keeps the text so the user can
						// resend without retyping.
						onSendError?.(
							rawMessage ?? message,
							Date.now(),
							retryOfId,
							threadRootId || null,
							message,
							Boolean(isAside),
							retryOfId
								? retryReplyToEventId || null
								: replyTo?.eventId || null,
							mentionedUserIds,
							matrixRoomId ?? targetRoomId ?? null,
							sentFeedbackMailIntent
						);
						apiPostError({
							name: error?.name || 'MatrixMessageSendError',
							message:
								error?.message ||
								'Failed to send Matrix chat message',
							stack: error?.stack,
							level: ERROR_LEVEL_WARN
						}).then();
					});
			} else {
				// Matrix file upload already sent the message
				onSendButton && onSendButton();
				reopenIfArchivedAfterSend(
					isAside || (matrixRoomId || null) !== (clientRoomId || null)
				);
				if (leftChatDuringSend && !preserveComposerOnSuccess) {
					void retireDraftScope(draftScope);
				}
				handleMessageSendSuccess(
					preserveComposerOnSuccess || leftChatDuringSend
				);
				cleanupSentAttachment(attachment);
			}
		},
		[
			activeSession,
			captureVisit,
			cleanupSentAttachment,
			draftScope,
			encryptRoom,
			hasMessageContent,
			handleAttachmentSendFailure,
			handleMessageSendSuccess,
			reopenIfArchivedAfterSend,
			markAttachmentSending,
			isSupervisor,
			matrixClientService,
			onSendButton,
			onSendError,
			resolvedChatSession,
			retireDraftScope,
			setE2EEState,
			supervisionRoomId,
			targetRoomId,
			teamDiscussion,
			threadRootId,
			replyTo?.eventId,
			onCancelReply,
			editTargetEventId,
			editScope,
			editingMessageId,
			getTypedMarkdownMessage,
			onLocalMessageEdit,
			translate,
			onCancelEdit,
			userData?.displayName,
			userData?.firstName,
			userData?.lastName,
			userData?.userName
		]
	);

	const prepareAndSendMessage = useCallback(
		async (
			messageOverride?: string,
			retryOfId?: string,
			retryContext?: {
				transportMessage: string;
				isAside: boolean;
				replyToEventId?: string | null;
				mentionedUserIds: string[];
				targetRoomId?: string | null;
				feedbackMailIntent?: boolean;
			},
			/** Leave the composer as it is after the send (it moved on). */
			keepComposer = false
		) => {
			// A file refused on the card has to be dealt with first: sending the
			// text alone next to it would read as if the file had gone too.
			if (attachmentRejection && !retryOfId) {
				return null;
			}
			// The card is the promise: exactly the file it shows goes out. Every
			// way in (picker, drop, paste, recording) lands in this one state, so
			// neither an older pick in the input nor a dropped file already
			// removed from the card can slip in here.
			const attachment = retryOfId ? null : attachmentSelected;

			const composerMessageBeforeSend = getTypedMarkdownMessage();
			const currentTypedMessage =
				messageOverride ?? composerMessageBeforeSend;
			// #1142: a reviewed voice note goes out on its own. Text typed
			// next to it stays in the composer, it is neither sent with the
			// recording nor cleared by it.
			const recordedVoice = recordedVoiceRef.current;
			const isRecordedVoiceSend = Boolean(
				!retryOfId && attachment && recordedVoice?.file === attachment
			);
			const preserveComposerOnSuccess =
				keepComposer ||
				(isRecordedVoiceSend &&
					hasMessageContent(currentTypedMessage)) ||
				Boolean(
					retryOfId &&
						messageOverride !== undefined &&
						shouldPreserveComposerAfterRetry(
							composerMessageBeforeSend,
							messageOverride
						)
				);
			// A voice note carries no text, so the kept draft's length is moot.
			if (
				!isRecordedVoiceSend &&
				getPlainTextFromComposerValue(currentTypedMessage).length >
					INPUT_MAX_LENGTH
			) {
				return null;
			}

			if (hasMessageContent(currentTypedMessage) || attachment) {
				setIsRequestInProgress(true);
			} else {
				return null;
			}

			let message = retryContext
				? retryContext.transportMessage
				: isRecordedVoiceSend
					? ''
					: composerHtmlToTransportMarkup(currentTypedMessage);
			// Editing replaces the original event in this pane's room. The
			// recipient and aside settings apply to newly composed messages.
			if (editTargetEventId && !retryOfId) {
				await sendMessage(
					editTransportPrefix
						? `${editTransportPrefix} ${message}`
						: message,
					null,
					false,
					false,
					undefined,
					currentTypedMessage,
					preserveComposerOnSuccess
				);
				return;
			}
			if (
				!retryContext &&
				retainsGroupAudience &&
				((audienceSelectionStorageKey &&
					restoredAudienceKey !== audienceSelectionStorageKey) ||
					hasUnresolvedAudienceSelection(
						selectedAudienceValues,
						audienceOptions
					))
			) {
				setIsRequestInProgress(false);
				setActiveInfo(INFO_TYPES.AUDIENCE_UNRESOLVED);
				return null;
			}
			let isAside = retryContext?.isAside || false;
			const sentFeedbackMailIntent =
				isRecordedVoiceSend && recordedVoice
					? recordedVoice.feedbackMailIntent
					: resolveFeedbackMailIntent({
							explicitFeedbackComposer: feedbackMailIntent,
							supervisorFeedbackAction: !!isSupervisor,
							teamDiscussion,
							retry: retryContext
						});
			const prefixParts: string[] = [];
			// Relations foundation (#435): thread membership travels as the
			// MSC3440 m.thread relation on the event (see chatTransportService),
			// not as a [THREAD:...] text prefix anymore. Old messages with the
			// prefix keep rendering via the legacy parse fallback.
			// VISIBLE_TO recipient targeting is an opt-in supervisor/coordinator aside
			// (ADR-008) and only exists when the audience selector is actually shown —
			// i.e. a counsellor in an event chat (self-help group, SELF_HELP) with more
			// than one human counterpart. Everywhere else the selector is hidden, so a
			// message must never carry a VISIBLE_TO prefix, regardless of any stale
			// selection state.
			if (!retryContext) {
				const humanTargetCount = audienceOptions.filter(
					(option) => option.value !== AUDIENCE_ALL
				).length;
				const explicitAudience = getExplicitAudienceValues({
					chatType: currentChatType,
					modality: audienceModality,
					isClientUser,
					targetCount: humanTargetCount,
					hasAllOption: audienceOptions.some(
						(option) => option.value === AUDIENCE_ALL
					),
					selectedValues: selectedAudienceValues
				});
				const hasExplicitAudience = explicitAudience.length > 0;
				// An attachment (a voice note too) carries no VISIBLE_TO: in
				// the side room every member would receive it. Keep it for a
				// retry instead of widening the chosen audience.
				if (hasExplicitAudience && attachment) {
					setIsRequestInProgress(false);
					setActiveInfo(INFO_TYPES.AUDIENCE_ATTACHMENT_BLOCKED);
					return null;
				}
				if (hasExplicitAudience) {
					prefixParts.push(buildVisibleToPrefix(explicitAudience));
				}
				if (isSupervisor) {
					prefixParts.push(SUPERVISOR_FEEDBACK_PREFIX);
				}
				// ADR-008: any message carrying an aside (supervisor feedback OR an
				// explicit VISIBLE_TO audience) must be routed to the supervision side
				// room, never the client-facing room.
				isAside = Boolean(isSupervisor) || hasExplicitAudience;
				if (prefixParts.length && message.length > 0) {
					message = `${prefixParts.join(' ')} ${message}`;
				}
			}
			// Message encryption is handled by Matrix, not here. This
			// `isEncrypted` flag is the vestigial remnant of that path and no
			// longer controls Matrix encryption: with Rust crypto initialized
			// unconditionally (matrixClientService.initRustCrypto) and rooms
			// created with `m.room.encryption`, the SDK Megolm-encrypts every send
			// automatically (ADR-004, durable since the ADR-005 homeserver
			// rebuild). The flag is a no-op pass-through kept only for the
			// chatTransportService signature.
			const isEncrypted = false;

			const sendCurrentMessage = () =>
				sendMessage(
					message,
					attachment,
					isEncrypted,
					isAside,
					retryOfId,
					currentTypedMessage,
					preserveComposerOnSuccess,
					retryContext?.replyToEventId || null,
					retryContext?.mentionedUserIds || [],
					retryContext?.targetRoomId,
					sentFeedbackMailIntent
				);
			const handledAskerTransport = await dispatchAskerMessageTransport({
				transport: askerMessageTransport,
				sendEnquiry: () =>
					sendEnquiry(
						message,
						attachment,
						composerHtmlSentWithEnquiry(
							isRecordedVoiceSend,
							currentTypedMessage
						)
					),
				sendMatrix: sendCurrentMessage,
				onBlocked: () => {
					setIsRequestInProgress(false);
					setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
					apiPostError({
						name: 'MatrixRoomNotReadyForAskerFollowup',
						message:
							'Blocked an asker follow-up until its encrypted Matrix room is ready',
						level: ERROR_LEVEL_WARN
					}).then();
				}
			});
			if (handledAskerTransport) {
				return;
			}

			await sendCurrentMessage();
		},
		[
			audienceModality,
			retainsGroupAudience,
			audienceSelectionStorageKey,
			restoredAudienceKey,
			attachmentRejection,
			attachmentSelected,
			feedbackMailIntent,
			teamDiscussion,
			audienceOptions,
			editTargetEventId,
			editTransportPrefix,
			getTypedMarkdownMessage,
			hasMessageContent,
			askerMessageTransport,
			currentChatType,
			isClientUser,
			isSupervisor,
			selectedAudienceValues,
			sendEnquiry,
			sendMessage
		]
	);

	/* #1869 / ORISO-UserService#1486: a temporary guest whose platform lets
	   them decide answers "keep my messages?" once, before the first message
	   or file (uploads and pasted files go out through this button too). */
	const retentionGate = useGuestRetentionGate(
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
			!activeSession.isGroup,
		userData?.temporaryAccount
	);
	const handleButtonClickRef = useRef<() => unknown>(() => undefined);
	// #2976: the AI image check consent gate. It is set up further down,
	// where the room's chat type is known; the send reads it from here.
	const aiImageConsentGateRef = useRef<
		(file: File | null, proceed: () => void) => boolean
	>(() => false);

	const handleButtonClick = useCallback(() => {
		if (uploadProgress || isRequestInProgress || dearchivingRef.current) {
			return null;
		}
		if (blocksEndedLiveChatSend) {
			// An ended or archived live chat is never re-opened and never
			// written to.
			// Say so on every attempt, before any other prompt, and end a
			// running take so the microphone does not stay on.
			if (isVoiceRecording) {
				voiceSendAfterStopRef.current = false;
				stopVoiceRecording();
			}
			setActiveInfo(INFO_TYPES.ARCHIVED);
			return null;
		}
		if (retentionGate.gate(() => handleButtonClickRef.current())) {
			return null;
		}
		if (isVoiceRecording) {
			// Send pressed mid-recording ends the take and sends it right
			// away (product owner, 3 Dec 2026). The recorder's stop button
			// still opens the review. A discard (chat change, cancel) wins.
			voiceSendAfterStopRef.current = true;
			stopVoiceRecording();
			return null;
		}
		// The same guards as every other send: a refused file on the card
		// blocks it, and so does text past the length limit.
		if (attachmentRejection) {
			return null;
		}
		if (
			!recordedVoiceRef.current &&
			getPlainTextFromComposerValue(getTypedMarkdownMessage()).length >
				INPUT_MAX_LENGTH
		) {
			return null;
		}
		if (isSessionArchived && !allowDearchive) {
			// #1824: never re-open a conversation from outside it. Collected
			// quotes wait behind the same gate as every other send.
			return null;
		}
		// #2976: the first picture in a room with the AI image check on
		// waits for the notice to be confirmed; cancel sends nothing.
		if (
			!recordedVoiceRef.current &&
			aiImageConsentGateRef.current(attachmentSelected, () =>
				handleButtonClickRef.current()
			)
		) {
			return null;
		}
		// Check before handing off either quotes or a file. A login change
		// in another tab can reach the browser before React updates here.
		const attempt = captureVisit();
		if (!attempt.canSend()) {
			setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
			return null;
		}
		setActiveInfo((info) =>
			info === INFO_TYPES.MESSAGE_SEND_ERROR ? null : info
		);
		const reopening = isSessionArchived && !isArchivedLiveChat;
		const reopenAndSend = (send: () => void | Promise<void>) => {
			// Keep the draft and release the send lock on a failed reopen.
			// A late failure belongs only to the original chat.
			const reportFailure = () => {
				if (attempt.isVisible())
					setActiveInfo(INFO_TYPES.MESSAGE_SEND_ERROR);
			};
			void holdWhileDearchiving(apiPutDearchive(activeSession.item.id))
				.then(() => (attempt.canSend() ? send() : reportFailure()))
				.catch(reportFailure);
		};
		// An active edit goes out as the edit; the queued quotes wait.
		const isEditing = Boolean(editingMessage || editingMessageId);
		const sendsQuotes = Boolean(
			pendingQuotes?.length && onSendPendingQuotes && !isEditing
		);
		if (sendsQuotes && !recordedVoiceRef.current && !attachmentSelected) {
			// Selection reply: every collected passage and the typed text
			// leave together, as one message.
			const typed = getTypedMarkdownMessage();
			const text = hasMessageContent(typed) ? typed : '';
			const sendQuotes = () => {
				onSendPendingQuotes!(text);
				// Clear only what went out, and only in the chat it went to:
				// text typed while the chat was re-opening, or another chat
				// opened meanwhile, stays in the composer and its draft.
				if (
					!attempt.isCurrent() ||
					getTypedMarkdownMessage() !== typed
				) {
					return;
				}
				setComposerText('');
				composerRef.current?.clear();
				void clearDraftMessage();
			};
			if (reopening) {
				reopenAndSend(() => {
					sendQuotes();
					if (attempt.isCurrent()) reloadActiveSession();
				});
			} else {
				sendQuotes();
			}
			return null;
		}
		// A composer voice note or file still goes as its own message,
		// right after the collected quotes.
		const sendQuotesAlone = () => {
			if (sendsQuotes) {
				onSendPendingQuotes!('');
			}
		};

		if (reopening) {
			// What goes out is what was typed here when send was pressed: the
			// person may type on, or open another chat, while this one
			// re-opens, and that text must neither become this file's caption
			// nor be cleared by it.
			const typedAtPress = getTypedMarkdownMessage();
			reopenAndSend(async () => {
				sendQuotesAlone();
				const movedOn =
					!attempt.isCurrent() ||
					getTypedMarkdownMessage() !== typedAtPress;
				await prepareAndSendMessage(
					typedAtPress,
					undefined,
					undefined,
					movedOn
				);
				if (!attempt.isCurrent()) return;
				reloadActiveSession();
				if (!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)) {
					attempt.navigateAfterRefresh(() => {
						if (window.innerWidth >= 900) {
							navigate(
								`${listPath}/${activeSession.item.matrixRoomId}/${activeSession.item.id}`
							);
						} else {
							mobileListView();
							navigate(listPath);
						}
					});
				}
			});
		} else {
			sendQuotesAlone();
			prepareAndSendMessage().then();
		}
	}, [
		activeSession.item.matrixRoomId,
		activeSession.item.id,
		attachmentRejection,
		attachmentSelected,
		blocksEndedLiveChatSend,
		clearDraftMessage,
		isArchivedLiveChat,
		editingMessage,
		editingMessageId,
		captureVisit,
		getTypedMarkdownMessage,
		hasMessageContent,
		navigate,
		isRequestInProgress,
		isVoiceRecording,
		onSendPendingQuotes,
		pendingQuotes,
		allowDearchive,
		isSessionArchived,
		listPath,
		prepareAndSendMessage,
		reloadActiveSession,
		retentionGate,
		stopVoiceRecording,
		uploadProgress,
		userData
	]);
	handleButtonClickRef.current = handleButtonClick;

	// The stopped take is on the card now: send it like a reviewed one.
	useEffect(() => {
		if (!pendingVoiceSend) {
			return;
		}
		setPendingVoiceSend(false);
		if (
			attachmentSelected &&
			recordedVoiceRef.current?.file === attachmentSelected
		) {
			handleButtonClickRef.current();
		}
	}, [pendingVoiceSend, attachmentSelected]);

	const handleFormSubmit = useCallback(
		(event: React.FormEvent<HTMLFormElement>) => {
			event.preventDefault();
			handleButtonClick();
		},
		[handleButtonClick]
	);

	const handledRetryRequestRef = useRef<string | null>(null);
	useEffect(() => {
		if (
			!retryRequest ||
			handledRetryRequestRef.current === retryRequest.requestId ||
			isRequestInProgress ||
			uploadProgress
		) {
			return;
		}

		handledRetryRequestRef.current = retryRequest.requestId;
		if (blocksEndedLiveChatSend && !retryRequest.isAside) {
			// A retry is a send too: nothing goes into an ended live chat.
			setActiveInfo(INFO_TYPES.ARCHIVED);
			onRetrySettled?.(retryRequest.requestId);
			return;
		}
		prepareAndSendMessage(retryRequest.message, retryRequest.failedSendId, {
			transportMessage: retryRequest.transportMessage,
			isAside: retryRequest.isAside,
			replyToEventId: retryRequest.replyToEventId,
			mentionedUserIds: retryRequest.mentionedUserIds,
			targetRoomId: retryRequest.targetRoomId,
			feedbackMailIntent: retryRequest.feedbackMailIntent
		})
			.catch(() => {
				// Send failures are surfaced through onSendError. This catch only
				// prevents an unexpected rejected promise from going unhandled.
			})
			.finally(() => onRetrySettled?.(retryRequest.requestId));
	}, [
		blocksEndedLiveChatSend,
		isRequestInProgress,
		onRetrySettled,
		prepareAndSendMessage,
		retryRequest,
		uploadProgress
	]);

	const handleAttachmentSelect = useCallback(() => {
		if (isAttachmentSendingRef.current) {
			return;
		}
		const attachmentInput: any = attachmentInputRef.current;
		attachmentInput.click();
	}, []);

	const displayAttachmentToUpload = useCallback((attachment: File) => {
		// #1142: the voice review always shows the file that will be
		// sent. Any other file (upload, drop, paste) replaces the staged
		// recording; the preview URL is revoked by its effect cleanup.
		if (recordedVoiceRef.current?.file !== attachment) {
			recordedVoiceRef.current = null;
			setVoicePreviewUrl(null);
			setVoiceAttachmentDurationSec(0);
		}
		setAttachmentSelected(attachment);
		setAttachmentFailure(null);
		setAttachmentRejection(null);
		setActiveInfo('');
		// The draft is left alone on purpose: it goes out as the file's caption.
	}, []);

	const isEditingMessageRef = useRef(false);
	isEditingMessageRef.current = Boolean(editingMessage || editingMessageId);

	/**
	 * Every way a file gets into the composer ends here: picker, a drop or paste
	 * into the editor, and a drop on the session area. So they all reach the same
	 * card, with the same checks. These callbacks stay stable: the preselected
	 * file's effect depends on them, and rerunning it would bring a file back
	 * that was just removed.
	 */
	const stageAttachment = useCallback(
		(attachment?: File | null) => {
			// An edit replaces text and has no place for a file, and a running
			// send keeps the file it started with.
			if (
				!attachment ||
				isAttachmentSendingRef.current ||
				isEditingMessageRef.current
			) {
				return;
			}
			const rejection = !isSupportedAttachment(attachment)
				? 'format'
				: getAttachmentSizeMBForKB(attachment.size) >
					  ATTACHMENT_MAX_SIZE_IN_MB
					? 'tooLarge'
					: null;
			if (!rejection) {
				displayAttachmentToUpload(attachment);
				return;
			}
			// A recording under review has no room for the card. It stays, and
			// the refusal goes to the info banner.
			if (recordedVoiceRef.current) {
				setActiveInfo(
					rejection === 'format'
						? INFO_TYPES.ATTACHMENT_FORMAT_ERROR
						: INFO_TYPES.ATTACHMENT_SIZE_ERROR
				);
				return;
			}
			setAttachmentSelected(null);
			setAttachmentFailure(null);
			setAttachmentRejection({ file: attachment, reason: rejection });
			setActiveInfo('');
		},
		[displayAttachmentToUpload]
	);

	const handleAttachmentChange = useCallback(() => {
		const attachmentInput: any = attachmentInputRef.current;
		const attachment = attachmentInput.files[0];
		stageAttachment(attachment);
		// The card holds the file now. Clearing the input lets the same file be
		// picked again after removing it.
		removeSelectedAttachment();
	}, [removeSelectedAttachment, stageAttachment]);

	/** Files dropped/pasted into the TipTap editor (WP-4): same single-attachment flow. */
	const handleComposerFilesSelected = useCallback(
		(files: File[]) => stageAttachment(files[0]),
		[stageAttachment]
	);

	useEffect(() => {
		if (!preselectedFile) return;
		stageAttachment(preselectedFile);
	}, [preselectedFile, stageAttachment]);

	useEffect(() => {
		return () => {
			voiceLifecycleRef.current += 1;
			cleanupVoiceRecorder();
		};
	}, [cleanupVoiceRecorder]);

	// The preview URL pins the recording's Blob until it is revoked. It is
	// revoked once it is replaced, and here when the composer unmounts.
	useEffect(() => {
		if (!voicePreviewUrl) return;
		return () => URL.revokeObjectURL(voicePreviewUrl);
	}, [voicePreviewUrl]);

	// Image thumbnail for the pre-send attachment card. Create/revoke are paired
	// inside the hook's effect so StrictMode's mount → cleanup → mount recreates
	// a fresh URL instead of leaving the <img> on a revoked blob (broken thumb).
	const attachmentPreviewUrl = useImagePreviewUrl(attachmentSelected);

	// The file on the card: the staged one, or the one just refused.
	const attachmentCardFile =
		attachmentSelected ?? attachmentRejection?.file ?? null;
	// The card sits on the editor's lower edge and its height depends on the
	// state and on how far its text wraps, so the editor has to be told.
	const attachmentCardRef = useRef<HTMLDivElement>(null);
	const [attachmentCardHeight, setAttachmentCardHeight] = useState(0);
	useLayoutEffect(() => {
		const card = attachmentCardRef.current;
		if (!card) {
			setAttachmentCardHeight(0);
			return;
		}
		const measure = () => setAttachmentCardHeight(card.offsetHeight);
		measure();
		if (typeof ResizeObserver === 'undefined') {
			return;
		}
		const observer = new ResizeObserver(measure);
		observer.observe(card);
		return () => observer.disconnect();
	}, [attachmentCardFile, voicePreviewUrl]);

	const handleAttachmentRemoval = useCallback(() => {
		if (isAttachmentSendingRef.current && attachmentUpload) {
			attachmentUpload.abort();
			setTimeout(() => setIsRequestInProgress(false), 1200);
		}
		setActiveInfo('');
		cleanupAttachment();
	}, [attachmentUpload, cleanupAttachment]);

	// Ends in the `cancelled` failure: file and draft stay for another try.
	const handleAttachmentCancel = useCallback(() => {
		attachmentUpload?.abort();
	}, [attachmentUpload]);

	// #1142: after Discard the review card unmounts; hand focus back to the
	// editor so a keyboard user is not dropped on <body>.
	const handleVoiceDiscard = useCallback(() => {
		handleAttachmentRemoval();
		requestAnimationFrame(() => composerRef.current?.focus());
	}, [handleAttachmentRemoval]);

	const getMessageSubmitInfo = useCallback((): MessageSubmitInfoInterface => {
		let infoData;
		if (activeInfo === INFO_TYPES.ABSENT) {
			const consultantLabel = resolveAssignedConsultantLabel(
				activeSession,
				userData,
				translate
			);
			const contact =
				consultantLabel === undefined
					? getContact(activeSession)
					: null;
			infoData = {
				isInfo: true,
				infoHeadline: `${
					consultantLabel ||
					contact?.displayName ||
					contact?.username ||
					translate('sessionList.user.consultantUnknown')
				} ${translate('consultant.absent.message')} `,
				infoMessage: activeSession.consultant?.absenceMessage
			};
		} else if (activeInfo === INFO_TYPES.ATTACHMENT_SIZE_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('attachments.error.size.headline'),
				infoMessage: translate('attachments.error.size.message', {
					attachment_filesize: ATTACHMENT_MAX_SIZE_IN_MB
				})
			};
		} else if (activeInfo === INFO_TYPES.ATTACHMENT_FORMAT_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('attachments.error.format.headline'),
				infoMessage: translate('attachments.error.format.message')
			};
		} else if (activeInfo === INFO_TYPES.ATTACHMENT_QUOTA_REACHED_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('attachments.error.quota.headline'),
				infoMessage: translate('attachments.error.quota.message')
			};
		} else if (activeInfo === INFO_TYPES.ATTACHMENT_OTHER_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('attachments.error.other.headline'),
				infoMessage: translate('attachments.error.other.message')
			};
		} else if (
			activeInfo === INFO_TYPES.DPA_RESTRICTED ||
			activeInfo === INFO_TYPES.DPA_UNAVAILABLE
		) {
			const key =
				activeInfo === INFO_TYPES.DPA_RESTRICTED
					? 'counselling.dpa.restricted'
					: 'counselling.dpa.unavailable';
			infoData = {
				isInfo: false,
				infoHeadline: translate(`${key}.title`),
				infoMessage: translate(`${key}.text`)
			};
		} else if (activeInfo === INFO_TYPES.MESSAGE_SEND_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('statusOverlay.error.headline'),
				infoMessage: translate('statusOverlay.error.text')
			};
		} else if (
			activeInfo === INFO_TYPES.AUDIENCE_UNRESOLVED ||
			activeInfo === INFO_TYPES.AUDIENCE_ATTACHMENT_BLOCKED
		) {
			const key =
				activeInfo === INFO_TYPES.AUDIENCE_UNRESOLVED
					? 'message.audience.unresolved'
					: 'message.audience.attachmentBlocked';
			infoData = {
				isInfo: false,
				infoHeadline: translate(`${key}.headline`),
				infoMessage: translate(`${key}.text`)
			};
		} else if (activeInfo === INFO_TYPES.ENQUIRY_ROOM_UNAVAILABLE) {
			infoData = {
				isInfo: false,
				infoHeadline: translate(
					'statusOverlay.enquiryRoomUnavailable.headline'
				),
				infoMessage: translate(
					'statusOverlay.enquiryRoomUnavailable.text'
				)
			};
		} else if (activeInfo === INFO_TYPES.VOICE_RECORDING_ERROR) {
			infoData = {
				isInfo: false,
				infoHeadline: translate('voice.recording.error.headline'),
				infoMessage: translate('voice.recording.error.message')
			};
		} else if (activeInfo === INFO_TYPES.ARCHIVED) {
			// A live chat is never re-opened by a new message, so it must not
			// promise that; it says the chat has ended.
			infoData = isEndedLiveChat
				? {
						isInfo: true,
						infoHeadline: translate('liveChat.ended.title'),
						infoMessage: translate(
							'archive.submitInfo.liveChatMessage'
						)
					}
				: {
						isInfo: true,
						infoHeadline: translate('archive.submitInfo.headline'),
						infoMessage: translate('archive.submitInfo.message')
					};
		}

		return infoData;
	}, [activeInfo, activeSession, isEndedLiveChat, translate, userData]);

	const isSelfHelpGroup = getModality(activeSession) === Modality.SELF_HELP;
	const sessionModality = getModality(activeSession);
	const isInternalGroup = sessionModality === Modality.INTERNAL_GROUP;
	// Practice never uploads. Its microphone opens a simulation.
	const isPracticing = usePracticeActive();
	const effectiveFeatures = useConversationFeatureSettings(tenant?.settings);
	// The practising case owner writes in the Supervision room, too.
	const isSupervisionPractice =
		isPracticing &&
		!teamDiscussion &&
		(accent === 'supervision' || currentChatType === 'supervision');
	const featureChatType = teamDiscussion
		? 'team'
		: isSupervisionPractice
			? 'supervision'
			: currentChatType;
	const mediaUploadAllowed = hasMediaUploadFeature(
		effectiveFeatures,
		featureChatType
	);
	const hasUploadFunctionality =
		!isPracticing &&
		askerMessageTransport !== 'enquiry' &&
		mediaUploadAllowed;
	// #2976: consent and switch of the room the picture goes to, whoever
	// writes. Everything a supervisor sends goes to the supervision room, by
	// the same rule as the send itself (ADR-008).
	const pictureRouting = resolveAsideTargetRoomId({
		isAside: Boolean(isSupervisor),
		clientRoomId: targetRoomId ?? resolvedChatSession.matrixRoomId,
		supervisionRoomId
	});
	const aiImageScan = useMediaAiScan(
		tenant?.settings,
		isSupervisor || (accent === 'supervision' && !teamDiscussion)
			? 'supervision'
			: teamDiscussion
				? 'team'
				: activeSession.isGroup
					? 'group'
					: isAnonymousChat
						? 'anonymous'
						: 'oneOnOne'
	);
	// Unknown (loading, unavailable) may be on: ask rather than upload.
	const aiImageConsentGate = useAiImageConsentGate(
		pictureRouting.targetRoomId ?? undefined,
		// Without a supervision room the send itself stops, before any upload.
		hasUploadFunctionality &&
			aiImageScan.state !== 'off' &&
			!pictureRouting.abort,
		{ destination: composerDestinationKey, file: attachmentSelected }
	);
	useEffect(() => {
		aiImageConsentGateRef.current = aiImageConsentGate.gate;
	}, [aiImageConsentGate.gate]);
	const {
		featureVoiceMessagesEnabled = true,
		featureVoiceMessagesAnonymousChatsEnabled = true,
		featureVoiceMessagesOneOnOneChatsEnabled = true,
		featureVoiceMessagesGroupChatsEnabled = true,
		featureVoiceMessagesSupervisionChatsEnabled = true,
		featureVoiceMessagesTeamDiscussionsEnabled = true
	} = effectiveFeatures;
	// The Supervision exercise offers the microphone under the same media
	// permissions as the room it teaches.
	const isVoiceMessageAllowedForChatType =
		(isPracticing && !isSupervisionPractice) ||
		((!isSupervisionPractice || mediaUploadAllowed) &&
			featureVoiceMessagesEnabled !== false &&
			(featureChatType === 'team'
				? featureVoiceMessagesTeamDiscussionsEnabled !== false
				: featureChatType === 'anonymous'
					? featureVoiceMessagesAnonymousChatsEnabled !== false
					: featureChatType === 'group'
						? featureVoiceMessagesGroupChatsEnabled !== false
						: featureChatType === 'supervision'
							? featureVoiceMessagesSupervisionChatsEnabled !==
								false
							: featureVoiceMessagesOneOnOneChatsEnabled !==
								false));
	// A voice note is never sent as an edit (m.replace has no attachment
	// path): the microphone stays visible but unavailable while editing.
	const isEditingAnyMessage = Boolean(editingMessage || editingMessageId);
	const isVoiceMessageEnabledForCurrentChat =
		!isEditingAnyMessage && isVoiceMessageAllowedForChatType;

	const getMatrixRoomId = useCallback(
		() => resolvedChatSession.matrixRoomId || null,
		[resolvedChatSession]
	);
	// Somebody joining or leaving the room rebuilds the recipients and with
	// them the @-mention list: in a Gesprächskreis a person who joins after
	// the composer opened must be offered, one who left must not (#2800).
	const roomMembershipVersion = useRoomMembershipVersion(
		matrixClientService,
		getMatrixRoomId()
	);
	// The client syncs with lazyLoadMembers, so a Gesprächskreis entered
	// directly can lack a silent member until its full membership is loaded.
	const participantsMembersLoad = useLoadRoomMembers(
		isSelfHelpGroup ? getMatrixRoomId() : null
	);

	const deriveLabelFromUserId = useCallback((rawUserId: string) => {
		if (!rawUserId) {
			return '';
		}
		const compact = rawUserId.trim();
		if (compact.startsWith('@')) {
			const username = compact.split(':')[0].replace('@', '');
			return username || compact;
		}
		return compact;
	}, []);

	const formatAudiencePersonLabel = useCallback(
		(rawLabel?: string, rawUserId?: string) => {
			const source = (rawLabel || '').trim();
			const fallback = deriveLabelFromUserId(rawUserId || rawLabel || '');
			const normalized = source || fallback;
			if (!normalized) {
				return '';
			}

			const sanitized = normalized
				.replace(/^@/, '')
				.split(':')[0]
				.trim()
				.replace(/\s+/g, ' ');
			const parts = sanitized.split(' ').filter(Boolean);
			if (parts.length < 2) {
				return sanitized;
			}

			const firstInitial = parts[0].charAt(0).toUpperCase();
			const lastNameRaw = parts[parts.length - 1];
			const lastName =
				lastNameRaw.charAt(0).toUpperCase() + lastNameRaw.slice(1);
			return `${firstInitial}. ${lastName}`;
		},
		[deriveLabelFromUserId]
	);

	useEffect(() => {
		setAudienceRefreshTick((prev) => prev + 1);
		const timeoutA = window.setTimeout(
			() => setAudienceRefreshTick((prev) => prev + 1),
			700
		);
		const timeoutB = window.setTimeout(
			() => setAudienceRefreshTick((prev) => prev + 1),
			1800
		);
		return () => {
			window.clearTimeout(timeoutA);
			window.clearTimeout(timeoutB);
		};
	}, [activeSession?.item?.id, threadRootId]);

	// ADR-008: supervision is per 1:1 case; a group chat id is no session id.
	const supervisionLookupSessionId = supervisionSessionIdOf(activeSession);
	useEffect(() => {
		const sessionId = supervisionLookupSessionId;
		const hasAskerAuthority = hasUserAuthority(
			AUTHORITIES.ASKER_DEFAULT,
			userData
		);
		const hasConsultantAuthority = hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		);
		const isAskerOnly = hasAskerAuthority && !hasConsultantAuthority;
		if (isAskerOnly || isAnonymousChat) {
			setSessionSupervisors([]);
			return;
		}
		if (!sessionId) {
			setSessionSupervisors([]);
			return;
		}
		let cancelled = false;
		apiGetSessionSupervisors(sessionId)
			.then((supervisors) => {
				if (cancelled) {
					return;
				}
				const mapped = (Array.isArray(supervisors) ? supervisors : [])
					.map((entry) => ({
						id: `${entry?.supervisorConsultantId || ''}`.trim(),
						username: `${entry?.supervisorUsername || ''}`.trim()
					}))
					.filter((entry) => entry.id || entry.username);
				setSessionSupervisors(mapped);
			})
			.catch(() => {
				if (cancelled) {
					return;
				}
				setSessionSupervisors([]);
			});
		return () => {
			cancelled = true;
		};
	}, [supervisionLookupSessionId, isAnonymousChat, userData]);

	useEffect(() => {
		const agencyId =
			`${activeSession?.item?.agencyId || activeSession?.agency?.id || ''}`.trim();
		const hasAskerAuthority = hasUserAuthority(
			AUTHORITIES.ASKER_DEFAULT,
			userData
		);
		const hasConsultantAuthority = hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		);
		const isAskerOnly = hasAskerAuthority && !hasConsultantAuthority;
		const source = mentionDirectorySource({
			isAskerOnly,
			modality: sessionModality,
			agencyId
		});
		if (source === 'none') {
			// Mentions are a counsellor tool; askers and anonymous chats have
			// no directory by design, not by failure.
			setAgencyConsultantDirectory(new Map());
			setMentionDirectoryState('unavailable');
			return;
		}
		if (source === 'room') {
			// FE#1211: an internal colleague chat has no centre to ask. Its
			// names are read from the room when the list opens (see
			// mentionDataRef below), so there is nothing to load here.
			setAgencyConsultantDirectory(new Map());
			setMentionDirectoryState('ready');
			return;
		}
		if (source === 'missing') {
			setAgencyConsultantDirectory(new Map());
			setMentionDirectoryState('error');
			apiPostError({
				name: 'MentionDirectoryUnavailable',
				message:
					'No agencyId on the active session; the @-mention directory stays empty.',
				level: ERROR_LEVEL_WARN
			}).then();
			return;
		}
		let cancelled = false;
		setMentionDirectoryState('loading');
		fetchAgencyConsultantList(agencyId)
			.then((consultants) => {
				if (cancelled) {
					return;
				}
				const nextDirectory = new Map<
					string,
					{
						displayName: string;
						username: string;
						matrixUserId?: string | null;
					}
				>();
				(Array.isArray(consultants) ? consultants : []).forEach(
					(consultant) => {
						const consultantId =
							`${consultant?.consultantId || ''}`.trim();
						if (!consultantId) {
							return;
						}
						const displayName =
							`${consultant?.displayName || ''}`.trim();
						const fallbackName =
							`${consultant?.firstName || ''} ${consultant?.lastName || ''}`
								.trim()
								.replace(/\s+/g, ' ');
						// #1998: the list sends the stored, encoded name
						// ("enc.…"); room members carry the plain one in their
						// Matrix id, so only the decoded name can match them.
						const username = decodeUsernameSafely(
							`${consultant?.username || ''}`.trim()
						);
						nextDirectory.set(consultantId, {
							displayName:
								displayName ||
								fallbackName ||
								username ||
								consultantId,
							username,
							matrixUserId: consultant?.matrixUserId
						});
					}
				);
				setAgencyConsultantDirectory(nextDirectory);
				setMentionDirectoryState('ready');
			})
			.catch((error) => {
				if (cancelled) {
					return;
				}
				setAgencyConsultantDirectory(new Map());
				// A missing permission is not a broken request.
				setMentionDirectoryState(
					error?.message === FETCH_ERRORS.FORBIDDEN
						? 'forbidden'
						: 'error'
				);
				// The consultant list used to be swallowed twice — once in the
				// api helper, once here — so a 403 looked exactly like an
				// agency with no other consultants (#993).
				apiPostError({
					name: error?.name || 'MentionDirectoryRequestFailed',
					message: `Agency consultant list for the @-mention picker failed (agencyId ${agencyId}): ${
						error?.message || 'unknown error'
					}`,
					stack: error?.stack,
					level: ERROR_LEVEL_WARN
				}).then();
			});
		return () => {
			cancelled = true;
		};
	}, [
		activeSession?.item?.agencyId,
		activeSession?.agency?.id,
		isAnonymousChat,
		sessionModality,
		userData
	]);

	useEffect(() => {
		const defaultOption: AudienceOption = {
			value: AUDIENCE_ALL,
			label: translate('message.audience.sendToAll'),
			kind: 'all'
		};
		const isInquiryNotAccepted =
			type === SESSION_LIST_TYPES.ENQUIRY ||
			activeSession?.item?.status === STATUS_ENQUIRY;
		if (isInquiryNotAccepted) {
			setAudienceOptions([defaultOption]);
			setSelectedAudienceValues([AUDIENCE_ALL]);
			return;
		}
		/**
		 * Strict identity throughout: both "is this me?" and "have I already
		 * got this person?" used to run through `getComparableAudienceIds`,
		 * whose 4+ character tokens include the homeserver — so every account
		 * on `example.org` matched every other one. See #894.
		 */
		const audience = createAudienceCollector([
			getCurrentMatrixUserId(),
			userData?.userName,
			userData?.displayName
		]);
		const roomId = getMatrixRoomId();
		const matrixClient = matrixClientService?.getClient?.();
		const room =
			roomId && matrixClient ? matrixClient.getRoom(roomId) : null;
		const roomMembers =
			room?.getMembers?.() || room?.getJoinedMembers?.() || [];
		const restrictToSupervisionAudience = sessionSupervisors.length > 0;
		// Also strict: under the fuzzy matcher a single supervisor in the room
		// lent their label — and with it the moderator icon — to everybody who
		// merely shared their homeserver.
		const supervisorLabelByIdentity = createIdentityLookup<string>();
		sessionSupervisors.forEach((supervisor) => {
			const mappedConsultant = agencyConsultantDirectory.get(
				supervisor.id
			);
			const preferredLabel = `${
				mappedConsultant?.displayName ||
				supervisor.username ||
				supervisor.id
			}`.trim();
			if (!preferredLabel) {
				return;
			}
			supervisorLabelByIdentity.set(
				[supervisor.id, supervisor.username],
				preferredLabel
			);
		});

		roomMembers.forEach((member: any) => {
			if (restrictToSupervisionAudience) {
				return;
			}
			const memberId = `${member?.userId || ''}`.trim();
			if (!memberId) {
				return;
			}
			if (audience.isSelf(memberId)) {
				return;
			}
			const supervisorLabel = supervisorLabelByIdentity.get(memberId);
			const memberName = `${member?.name || ''}`.trim();
			if (
				memberName.toLowerCase().startsWith('enc.') &&
				!supervisorLabel
			) {
				return;
			}
			audience.add(
				memberId,
				formatAudiencePersonLabel(
					supervisorLabel || memberName,
					supervisorLabel || memberId
				)
			);
		});

		const addAudienceCandidate = (
			rawId: string,
			fallbackLabel?: string
		) => {
			const compactId = `${rawId || ''}`.trim();
			if (!compactId) {
				return;
			}
			audience.add(
				compactId,
				formatAudiencePersonLabel(
					`${fallbackLabel || ''}`.trim(),
					compactId
				)
			);
		};
		const askerId =
			`${activeSession?.item?.askerMatrixUserId || ''}`.trim();
		addAudienceCandidate(askerId);
		const askerUsername = `${activeSession?.user?.username || ''}`.trim();
		addAudienceCandidate(askerUsername, askerUsername);
		if (!restrictToSupervisionAudience) {
			const consultantUsername =
				`${activeSession?.consultant?.username || ''}`.trim();
			addAudienceCandidate(
				consultantUsername,
				`${activeSession?.consultant?.displayName || consultantUsername}`.trim()
			);
			const contactUsername = `${contact?.username || ''}`.trim();
			addAudienceCandidate(contactUsername, contactUsername);
		}
		sessionSupervisors.forEach((supervisor) => {
			const mappedConsultant = agencyConsultantDirectory.get(
				supervisor.id
			);
			const supervisorLabel = `${
				mappedConsultant?.displayName ||
				supervisor.username ||
				supervisor.id
			}`.trim();
			if (supervisor.username) {
				addAudienceCandidate(supervisor.username, supervisorLabel);
			}
			if (supervisor.id.startsWith('@')) {
				addAudienceCandidate(supervisor.id, supervisorLabel);
			}
		});

		/**
		 * Roles are decided here, where we still know who is who, instead of
		 * being guessed later from the rendered label. #894 rule C.
		 */
		const roster = buildAudienceRoster({
			askerIds: [askerId, askerUsername],
			consultantIds: [
				activeSession?.consultant?.username,
				activeSession?.consultant?.id,
				contact?.username,
				...(activeSession?.item?.participants || []).flatMap(
					(participant) => [
						participant.consultantId,
						agencyConsultantDirectory.get(participant.consultantId)
							?.username
					]
				)
			],
			supervisorIds: sessionSupervisors.flatMap((supervisor) => [
				supervisor.id,
				supervisor.username
			])
		});
		const mapped: AudienceOption[] = audience
			.entries()
			.map(([value, label]) => {
				const supervisorLabel = supervisorLabelByIdentity.get(value);
				return {
					value,
					label: supervisorLabel
						? formatAudiencePersonLabel(
								supervisorLabel,
								supervisorLabel
							)
						: label,
					kind: supervisorLabel
						? ('supervisor' as AudienceKind)
						: classifyAudienceKind(
								value,
								roster,
								unmatchedMemberKind(
									isSelfHelpGroup,
									mentionDirectoryState
								)
							)
				};
			})
			.sort((a, b) => a.label.localeCompare(b.label))
			// WP-B2: with the parallel panel the supervisor is reached through
			// the side room, not through a "send to" choice in the client chat.
			.filter(
				(option) =>
					!(
						hideSupervisorAudience &&
						!activeSession?.isGroup &&
						option.kind === 'supervisor'
					)
			);
		const nextOptions = buildAudienceOptions(
			mapped,
			defaultOption,
			retainsGroupAudience
		);
		setAudienceOptions(nextOptions);
		setSelectedAudienceValues((currentValues) =>
			reconcileAudienceSelection(
				currentValues,
				nextOptions,
				retainsGroupAudience
			)
		);
	}, [
		type,
		activeSession?.item?.status,
		activeSession?.consultant?.username,
		activeSession?.consultant?.displayName,
		activeSession?.consultant?.id,
		activeSession?.item?.askerMatrixUserId,
		activeSession?.item?.participants,
		activeSession?.user?.username,
		activeSession?.item?.id,
		contact?.username,
		deriveLabelFromUserId,
		formatAudiencePersonLabel,
		getMatrixRoomId,
		audienceRefreshTick,
		roomMembershipVersion,
		participantsMembersLoad,
		sessionSupervisors,
		agencyConsultantDirectory,
		mentionDirectoryState,
		currentChatType,
		isSelfHelpGroup,
		activeSession?.isGroup,
		retainsGroupAudience,
		hideSupervisorAudience,
		translate,
		userData?.displayName,
		userData?.userName,
		matrixClientService
	]);

	/**
	 * Switching chat or thread closes the menu and arms the restore below.
	 *
	 * It deliberately does *not* touch the selection itself and does *not*
	 * depend on `audienceOptions`. The previous version did both, and since the
	 * option array is rebuilt on a 700 ms timer and again whenever a Matrix
	 * member arrives, it reset the audience to "everyone" seconds after the
	 * user had chosen a single recipient.
	 */
	useEffect(() => {
		setIsAudienceMenuOpen(false);
		setRestoredAudienceKey(null);
	}, [activeSession?.item?.id, threadRootId]);

	/**
	 * Restore this chat's stored recipients once. Groups retain restrictions
	 * before any human member arrives; a partial roster must never broaden them.
	 *
	 * `audienceOptions` starts as a lone `__all__` placeholder and gains the
	 * actual recipients when the Matrix members load. Other chat kinds still
	 * wait for the real list before matching their stored recipients.
	 */
	useEffect(() => {
		if (
			!audienceSelectionStorageKey ||
			(!retainsGroupAudience && !audienceOptionsReady(audienceOptions))
		) {
			return;
		}
		if (restoredAudienceKey === audienceSelectionStorageKey) {
			return;
		}
		let saved: string | null = null;
		try {
			saved = window.localStorage.getItem(audienceSelectionStorageKey);
		} catch (_error) {
			// Storage can be unavailable (private mode, blocked cookies).
		}
		setSelectedAudienceValues(
			restoreAudienceSelection(
				saved,
				audienceOptions,
				retainsGroupAudience
			) ?? defaultAudienceSelection(audienceOptions)
		);
		// Commit the restored key with the selection, so persistence cannot
		// overwrite a restricted saved choice with the initial Everyone state.
		setRestoredAudienceKey(audienceSelectionStorageKey);
	}, [
		retainsGroupAudience,
		audienceOptions,
		audienceSelectionStorageKey,
		restoredAudienceKey
	]);

	/**
	 * Persist the selection — but never before the restore above has run for
	 * this chat, or the initial default would overwrite what was stored.
	 */
	useEffect(() => {
		if (
			!audienceSelectionStorageKey ||
			restoredAudienceKey !== audienceSelectionStorageKey
		) {
			return;
		}
		try {
			window.localStorage.setItem(
				audienceSelectionStorageKey,
				JSON.stringify(selectedAudienceValues)
			);
		} catch (_error) {
			// Ignore quota/storage exceptions.
		}
	}, [
		audienceSelectionStorageKey,
		selectedAudienceValues,
		restoredAudienceKey
	]);

	useAudienceMenuDismissal(
		isAudienceMenuOpen,
		audienceMenuRef,
		setIsAudienceMenuOpen
	);
	useEffect(() => {
		if (!isAudienceMenuOpen) {
			setAudienceOverlayBounds(null);
			return;
		}
		const updateAudienceOverlayBounds = () => {
			const sessionElement = audienceMenuRef.current?.closest(
				'.session'
			) as HTMLElement | null;
			if (!sessionElement) {
				setAudienceOverlayBounds(null);
				return;
			}
			const rect = sessionElement.getBoundingClientRect();
			const computedStyle = window.getComputedStyle(sessionElement);
			setAudienceOverlayBounds({
				top: rect.top,
				left: rect.left,
				width: rect.width,
				height: rect.height,
				borderRadius: computedStyle.borderRadius || '0px'
			});
		};
		updateAudienceOverlayBounds();
		window.addEventListener('resize', updateAudienceOverlayBounds);
		window.addEventListener('scroll', updateAudienceOverlayBounds, true);
		return () => {
			window.removeEventListener('resize', updateAudienceOverlayBounds);
			window.removeEventListener(
				'scroll',
				updateAudienceOverlayBounds,
				true
			);
		};
	}, [isAudienceMenuOpen]);

	const selectedAudienceLabels = useMemo(() => {
		const isAllSelected =
			selectedAudienceValues.length === 0 ||
			selectedAudienceValues.includes(AUDIENCE_ALL);
		if (isAllSelected) {
			return [translate('message.audience.sendToAll')];
		}
		const labels = selectedAudienceValues
			.map(
				(value) =>
					audienceOptions.find((option) => option.value === value)
						?.label || value
			)
			.filter(Boolean);
		return Array.from(new Set(labels));
	}, [audienceOptions, selectedAudienceValues, translate]);
	const selectedAudienceChipLabel = useMemo(() => {
		if (
			hasUnresolvedAudienceSelection(
				selectedAudienceValues,
				audienceOptions
			)
		) {
			return translate('message.audience.menuHeading');
		}
		const isAllSelected =
			selectedAudienceValues.length === 0 ||
			selectedAudienceValues.includes(AUDIENCE_ALL);
		if (isAllSelected) {
			return translate('message.audience.all');
		}
		if (selectedAudienceLabels.length === 1) {
			return selectedAudienceLabels[0];
		}
		return translate('message.audience.multiCount', {
			count: selectedAudienceLabels.length
		});
	}, [
		audienceOptions,
		selectedAudienceLabels,
		selectedAudienceValues,
		translate
	]);
	const audienceTargetCount = useMemo(
		() =>
			audienceOptions.filter((option) => option.value !== AUDIENCE_ALL)
				.length,
		[audienceOptions]
	);
	const showAudienceSelector = useMemo(() => {
		return shouldShowAudienceSelector({
			chatType: currentChatType,
			modality: audienceModality,
			isClientUser,
			targetCount: audienceTargetCount,
			selectedValues: selectedAudienceValues,
			hasAllOption: audienceOptions.some(
				(option) => option.value === AUDIENCE_ALL
			)
		});
	}, [
		audienceModality,
		audienceOptions,
		audienceTargetCount,
		currentChatType,
		isClientUser,
		selectedAudienceValues
	]);
	useEffect(() => {
		if (showAudienceSelector || retainsGroupAudience) {
			return;
		}
		setIsAudienceMenuOpen(false);
		setSelectedAudienceValues([AUDIENCE_ALL]);
		if (audienceSelectionStorageKey) {
			try {
				window.localStorage.removeItem(audienceSelectionStorageKey);
			} catch {
				// Storage may be disabled; in-memory reset still keeps routing safe.
			}
		}
	}, [
		retainsGroupAudience,
		audienceSelectionStorageKey,
		showAudienceSelector
	]);
	/**
	 * #894 rule C: the symbol follows the recipient's actual role, taken from
	 * the option that was built for them. It used to be inferred by searching
	 * the rendered label for "moderator"/"supervisor"/"berater", which both
	 * missed real moderators and mislabelled generated pseudonyms.
	 */
	const selectedAudienceIcon = useMemo(() => {
		const isAllSelected =
			selectedAudienceValues.length === 0 ||
			selectedAudienceValues.includes(AUDIENCE_ALL);
		if (isAllSelected || selectedAudienceValues.length > 1) {
			return <AudienceAllMultiIcon />;
		}
		const selectedKind = audienceOptions.find(
			(option) => option.value === selectedAudienceValues[0]
		)?.kind;
		if (selectedKind === 'supervisor') {
			return <AudienceModeratorIcon />;
		}
		return selectedKind === 'consultant' ? (
			<AudienceSingleConsultantIcon />
		) : (
			<AudienceSingleUserIcon />
		);
	}, [audienceOptions, selectedAudienceValues]);
	const isMultiAudienceSelection = useMemo(() => {
		const explicitAudience = selectedAudienceValues.filter(
			(value) => value !== AUDIENCE_ALL
		);
		return explicitAudience.length > 1;
	}, [selectedAudienceValues]);
	const isAllAudienceChip = useMemo(
		() =>
			selectedAudienceValues.length === 0 ||
			selectedAudienceValues.includes(AUDIENCE_ALL),
		[selectedAudienceValues]
	);
	const isAllAudienceSelectedInMenu = useMemo(
		() =>
			selectedAudienceValues.length === 0 ||
			selectedAudienceValues.includes(AUDIENCE_ALL),
		[selectedAudienceValues]
	);
	const audienceSelectableOptions = useMemo(
		() => audienceOptions.filter((option) => option.value !== AUDIENCE_ALL),
		[audienceOptions]
	);
	/**
	 * The three menu sections, grouped by the role each option already carries.
	 *
	 * This used to re-derive the roles here with `getComparableAudienceIds`,
	 * whose 4+ character tokens include the homeserver name — every
	 * participant on `example.org` shares the token `example`, so one supervisor in
	 * the room could pull unrelated people into the moderator section, and the
	 * section is what decides their pill icon. Reported by CodeRabbit on #948.
	 */
	const audienceGroupedSections = useMemo(
		() =>
			groupAudienceOptions(audienceSelectableOptions, [
				userData?.userName,
				userData?.displayName
			]),
		[audienceSelectableOptions, userData?.displayName, userData?.userName]
	);
	const sectionDefinitions = useMemo(
		() =>
			[
				{ key: 'clients' as const },
				{ key: 'counsellors' as const },
				{ key: 'moderators' as const }
			] as const,
		[]
	);

	// A deliberate pick replaces restored recipients who are no longer in
	// the room; keeping them would block every send (#1805).
	const toggleAudienceSelection = useCallback(
		(value: string) => {
			setSelectedAudienceValues((previousValues) => {
				if (value === AUDIENCE_ALL) {
					return [AUDIENCE_ALL];
				}
				const withoutAll = previousValues.filter(
					(entry) =>
						entry !== AUDIENCE_ALL &&
						audienceOptions.some((option) => option.value === entry)
				);
				if (withoutAll.includes(value)) {
					const nextValues = withoutAll.filter(
						(entry) => entry !== value
					);
					return nextValues.length > 0 ? nextValues : [AUDIENCE_ALL];
				}
				return [...withoutAll, value];
			});
		},
		[audienceOptions]
	);
	const toggleAudienceSectionExpanded = useCallback(
		(sectionKey: 'clients' | 'counsellors' | 'moderators') => {
			setExpandedAudienceSections((previousValue) => ({
				...previousValue,
				[sectionKey]: !previousValue[sectionKey]
			}));
		},
		[]
	);
	const toggleAudienceSectionSelectAll = useCallback(
		(sectionKey: 'clients' | 'counsellors' | 'moderators') => {
			const sectionValues = audienceGroupedSections[sectionKey]
				.filter((entry) => !entry.disabled)
				.map((entry) => entry.value);
			if (sectionValues.length === 0) {
				return;
			}
			setSelectedAudienceValues((previousValues) => {
				const allVisibleValues = [
					...audienceGroupedSections.clients,
					...audienceGroupedSections.counsellors,
					...audienceGroupedSections.moderators
				]
					.filter((entry) => !entry.disabled)
					.map((entry) => entry.value);
				const withoutAll = previousValues.includes(AUDIENCE_ALL)
					? allVisibleValues
					: previousValues.filter(
							(value) =>
								value !== AUDIENCE_ALL &&
								audienceOptions.some(
									(option) => option.value === value
								)
						);
				const hasAllSelected = sectionValues.every((value) =>
					withoutAll.includes(value)
				);
				if (hasAllSelected) {
					const nextValues = withoutAll.filter(
						(value) => !sectionValues.includes(value)
					);
					return nextValues.length > 0 ? nextValues : [AUDIENCE_ALL];
				}
				const nextValues = Array.from(
					new Set([...withoutAll, ...sectionValues])
				);
				const isEverythingSelected =
					allVisibleValues.length > 0 &&
					allVisibleValues.every((value) =>
						nextValues.includes(value)
					);
				return isEverythingSelected ? [AUDIENCE_ALL] : nextValues;
			});
		},
		[audienceGroupedSections, audienceOptions]
	);

	const startVoiceRecording = useCallback(async () => {
		if (
			!hasUploadFunctionality ||
			!isVoiceMessageEnabledForCurrentChat ||
			attachmentSelected ||
			uploadProgress ||
			voiceStartPendingRef.current ||
			mediaRecorderRef.current
		) {
			return;
		}
		if (
			!navigator.mediaDevices?.getUserMedia ||
			typeof MediaRecorder === 'undefined'
		) {
			setActiveInfo(INFO_TYPES.VOICE_RECORDING_ERROR);
			return;
		}

		const recordedFeedbackMailIntent = resolveFeedbackMailIntent({
			explicitFeedbackComposer: feedbackMailIntent,
			supervisorFeedbackAction: !!isSupervisor,
			teamDiscussion
		});
		const startedFor = voiceDestinationRef.current;
		const startedLifecycle = voiceLifecycleRef.current;
		voiceStartPendingRef.current = true;
		try {
			let stream: MediaStream;
			try {
				stream = await navigator.mediaDevices.getUserMedia({
					audio: true
				});
			} finally {
				voiceStartPendingRef.current = false;
			}
			if (
				voiceDestinationRef.current !== startedFor ||
				voiceLifecycleRef.current !== startedLifecycle
			) {
				// The chat changed or the composer unmounted while the
				// permission prompt was open.
				stream.getTracks().forEach((track) => track.stop());
				return;
			}
			mediaStreamRef.current = stream;
			const supportedMimeType = pickVoiceMimeType();
			const recorder = supportedMimeType
				? new MediaRecorder(stream, { mimeType: supportedMimeType })
				: new MediaRecorder(stream);
			const chunks: BlobPart[] = [];

			recorder.ondataavailable = (event: BlobEvent) => {
				if (event.data && event.data.size > 0) {
					chunks.push(event.data);
				}
			};
			recorder.onstop = () => {
				if (voiceLifecycleRef.current !== startedLifecycle) {
					// Unmounted before the stop event: keep no take, no URL.
					stream.getTracks().forEach((track) => track.stop());
					return;
				}
				const discardAfterStop = voiceDiscardAfterStopRef.current;
				voiceDiscardAfterStopRef.current = false;
				const sendAfterStop = voiceSendAfterStopRef.current;
				voiceSendAfterStopRef.current = false;
				if (discardAfterStop) {
					cleanupVoiceRecorder();
					return;
				}

				const mimeType =
					recorder.mimeType || supportedMimeType || 'audio/webm';
				const blob = new Blob(chunks, { type: mimeType });
				if (blob.size > 0) {
					const elapsedMs = voiceRecordingStartedAtRef.current
						? Date.now() - voiceRecordingStartedAtRef.current
						: voiceRecordingDurationRef.current * 1000;
					const { file: voiceFile, durationSec: elapsedSec } =
						createVoiceFile(blob, mimeType, elapsedMs);
					if (voicePreviewUrl) {
						URL.revokeObjectURL(voicePreviewUrl);
					}
					recordedVoiceRef.current = {
						file: voiceFile,
						feedbackMailIntent: recordedFeedbackMailIntent
					};
					setVoicePreviewUrl(URL.createObjectURL(blob));
					setVoiceAttachmentDurationSec(elapsedSec);
					// #1142: a recording never consumes what the user typed.
					displayAttachmentToUpload(voiceFile);
					if (sendAfterStop) {
						setPendingVoiceSend(true);
					}
				}
				cleanupVoiceRecorder();
			};
			recorder.onerror = () => {
				setActiveInfo(INFO_TYPES.VOICE_RECORDING_ERROR);
				cleanupVoiceRecorder();
			};

			mediaRecorderRef.current = recorder;
			setActiveInfo('');
			voiceRecordingDurationRef.current = 0;
			setVoiceRecordingDurationSec(0);
			voiceRecordingStartedAtRef.current = Date.now();
			setIsVoiceRecording(true);
			setVoiceStream(stream);
			voiceRecordingTimerRef.current = window.setInterval(() => {
				setVoiceRecordingDurationSec((value) => {
					const next = value + 1;
					voiceRecordingDurationRef.current = next;
					if (next >= VOICE_RECORDING_MAX_DURATION_SEC) {
						stopVoiceRecording();
					}
					return next;
				});
			}, 1000);
			recorder.start();
		} catch {
			setActiveInfo(INFO_TYPES.VOICE_RECORDING_ERROR);
			cleanupVoiceRecorder();
		}
	}, [
		hasUploadFunctionality,
		isVoiceMessageEnabledForCurrentChat,
		attachmentSelected,
		uploadProgress,
		displayAttachmentToUpload,
		cleanupVoiceRecorder,
		stopVoiceRecording,
		isSupervisor,
		feedbackMailIntent,
		teamDiscussion,
		voicePreviewUrl
	]);

	const toggleVoiceRecording = useCallback(() => {
		if (isPracticing) {
			if (isSupervisionPractice && !isVoiceMessageEnabledForCurrentChat) {
				return;
			}
			simulatePracticeCallStart('voice');
			return;
		}
		if (isVoiceRecording) {
			stopVoiceRecording();
		} else {
			startVoiceRecording();
		}
	}, [
		isPracticing,
		isSupervisionPractice,
		isVoiceMessageEnabledForCurrentChat,
		isVoiceRecording,
		startVoiceRecording,
		stopVoiceRecording
	]);

	const isVoiceAttachmentSelected =
		!!attachmentSelected?.type?.startsWith('audio/');

	/**
	 * Voice-message insertion point (#996). Recording types nothing into the
	 * editor, so without a marker the user cannot see where in a half-written
	 * message the recording is going to land. The dot is pinned at the caret
	 * the moment recording starts and stays for as long as the recording is
	 * pending — through the mic-button blur, through the preview — until it is
	 * sent or discarded.
	 */
	// #1142: Stop unmounts the button that had focus. Move focus to the
	// review (announced by its group label) instead of dropping it on <body>.
	const isVoiceReviewOpen = isVoiceAttachmentSelected && !!voicePreviewUrl;
	// An audio file from the disk is a file with a card, not a recording.
	const isVoiceInsertionPending =
		isVoiceRecording || isVoiceAttachmentSelected;
	useEffect(() => {
		if (isVoiceReviewOpen) {
			voiceReviewRef.current?.focus();
		}
	}, [isVoiceReviewOpen]);
	useEffect(() => {
		composerRef.current?.setInsertionMarker(isVoiceInsertionPending);
	}, [isVoiceInsertionPending]);
	// Controls follow the rendered value. Send reads the current editor separately.
	const typedMessageLength =
		getPlainTextFromComposerValue(composerText).length;
	const isMessageLengthWarning =
		typedMessageLength >= MESSAGE_LENGTH_WARNING_THRESHOLD;
	const isMessageOverLimit = typedMessageLength > INPUT_MAX_LENGTH;
	const characterCounterAnnouncement = isMessageOverLimit
		? translate('message.submit.characterCounter.overLimit')
		: isMessageLengthWarning
			? translate('message.submit.characterCounter.warning')
			: '';
	const canSendMessage =
		!attachmentRejection &&
		(!!attachmentSelected || hasMessageContent(composerText)) &&
		(!isMessageOverLimit ||
			(isVoiceAttachmentSelected && !!voicePreviewUrl));

	const handleToolbarAction = useCallback((action: string) => {
		composerRef.current?.runAction(action);
	}, []);

	const isToolbarActionSelected = useCallback(
		(action: string) =>
			composerRef.current?.isActionActive(action) || false,
		// composerText is intentionally listed: it forces the toolbar to
		// re-evaluate the active formatting state as the user types.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[composerText]
	);

	const openCompactActionStrip = useCallback(() => {
		setIsCompactActionStripOpen(true);
		setIsEmojiStripOpen(false);
	}, []);

	const closeCompactActionStrip = useCallback(() => {
		setIsCompactActionStripOpen(false);
	}, []);

	// ── Keyboard shortcut handlers ───────────────────────────────────────────
	// TipTap stores empty docs as markup (e.g. <p></p>) — use plain text.
	const isComposerEmpty =
		!hasMessageContent(composerText) && !attachmentSelected;

	const handleEditLast = useCallback((): boolean => {
		if (editTargetEventId || !messages?.length) {
			return false;
		}
		const owns = isOwnMessage ?? isMyMessage;
		for (let i = messages.length - 1; i >= 0; i--) {
			const msg = messages[i];
			if (
				!owns(msg.userId) ||
				(msg.threadRootEventId ?? null) !== (threadRootId ?? null)
			) {
				continue;
			}
			// Skip deleted (t === 'rm') and aliased (system) messages
			if (msg.t === 'rm' || msg.alias) {
				continue;
			}
			if (!msg.message?.trim()) {
				continue;
			}
			const edit = buildEditContext(msg);
			if (!hasMessageContent(edit.text)) {
				continue;
			}
			setKeyboardEdit({
				context: edit,
				conversation: composerConversation
			});
			setComposerText(edit.text);
			composerRef.current?.setText(edit.text);
			requestAnimationFrame(() => composerRef.current?.focus());
			return true;
		}
		return false;
	}, [
		messages,
		isOwnMessage,
		hasMessageContent,
		composerConversation,
		editTargetEventId,
		threadRootId
	]);

	const handleCancelEdit = useCallback((): boolean => {
		if (isEmojiStripOpen) {
			setIsEmojiStripOpen(false);
			return true;
		}
		if (editingMessageId) {
			setKeyboardEdit(null);
			setComposerText('');
			composerRef.current?.clear();
			requestAnimationFrame(() => composerRef.current?.focus());
			return true;
		}
		if (highlightedSnippet) {
			setHighlightedSnippet(null);
			return true;
		}
		if (onCloseThread) {
			onCloseThread();
			return true;
		}
		if (isExpandedComposer) {
			setIsExpandedComposer(false);
			return true;
		}
		return false;
	}, [
		isEmojiStripOpen,
		editingMessageId,
		highlightedSnippet,
		onCloseThread,
		isExpandedComposer
	]);

	const handleUpload = useCallback((): boolean => {
		if (
			!hasUploadFunctionality ||
			isAttachmentSendingRef.current ||
			isVoiceRecording
		) {
			return false;
		}
		handleAttachmentSelect();
		return true;
	}, [hasUploadFunctionality, isVoiceRecording, handleAttachmentSelect]);

	const handleOpenEmoji = useCallback((): boolean => {
		if (isEmojiStripOpen) {
			setIsEmojiStripOpen(false);
			return true;
		}
		openCompactActionStrip();
		setIsEmojiStripOpen(true);
		return true;
	}, [isEmojiStripOpen, openCompactActionStrip]);

	// Resolve the emoji toggle inside this composer's toolbar so the portalled
	// picker anchors correctly when multiple composers are mounted (#835).
	useLayoutEffect(() => {
		if (!isEmojiStripOpen) {
			setEmojiPickerAnchorEl(null);
			return;
		}
		const toggle = figmaToolbarRef.current?.querySelector<HTMLElement>(
			'[data-emoji-picker-toggle]'
		);
		setEmojiPickerAnchorEl(toggle ?? null);
	}, [isEmojiStripOpen, isCompactActionStripOpen]);

	const { preferences: shortcutPreferences, platform: shortcutPlatform } =
		useKeyboardShortcuts();

	// Window capture so ⌘/Ctrl+E toggles even when focus is inside the picker.
	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || isImeComposing(event)) {
				return;
			}
			if (hasOpenModalDialog()) {
				return;
			}
			const binding = resolveEffectiveBinding(
				shortcutPreferences,
				'chat.openEmojiPicker',
				shortcutPlatform
			);
			if (
				!binding ||
				!matchesShortcut(event, binding, shortcutPlatform)
			) {
				return;
			}
			event.preventDefault();
			event.stopPropagation();
			handleOpenEmoji();
		};
		window.addEventListener('keydown', onKeyDown, true);
		return () => window.removeEventListener('keydown', onKeyDown, true);
	}, [shortcutPreferences, shortcutPlatform, handleOpenEmoji]);

	// Listen for CustomEvents dispatched from CommandPaletteDialog
	useEffect(() => {
		const onUploadEvent = () => {
			if (
				hasUploadFunctionality &&
				!uploadProgress &&
				!isVoiceRecording
			) {
				handleAttachmentSelect();
			}
		};
		const onEmojiEvent = () => {
			handleOpenEmoji();
		};
		window.addEventListener('oriso:shortcut:uploadFile', onUploadEvent);
		window.addEventListener('oriso:shortcut:openEmoji', onEmojiEvent);
		return () => {
			window.removeEventListener(
				'oriso:shortcut:uploadFile',
				onUploadEvent
			);
			window.removeEventListener(
				'oriso:shortcut:openEmoji',
				onEmojiEvent
			);
		};
	}, [
		hasUploadFunctionality,
		uploadProgress,
		isVoiceRecording,
		handleAttachmentSelect,
		handleOpenEmoji
	]);
	// ── End shortcut handlers ────────────────────────────────────────────────

	// Ignore a pointer click that did not start on the backdrop. Keyboard
	// activation uses the native button's click with detail zero.
	const backdropPressRef = useRef(false);
	const backdropFocusDestinationRef = useRef<string | null>(null);
	const handleExpandedBackdropClick = (
		event: React.MouseEvent<HTMLButtonElement>
	) => {
		const activatedByKeyboard = event.detail === 0;
		const shouldClose = activatedByKeyboard || backdropPressRef.current;
		backdropPressRef.current = false;
		if (!shouldClose) return;
		backdropFocusDestinationRef.current = activatedByKeyboard
			? composerDestinationKey
			: null;
		setIsExpandedComposer(false);
	};
	useLayoutEffect(() => {
		if (isExpandedComposer) return;
		const destination = backdropFocusDestinationRef.current;
		backdropFocusDestinationRef.current = null;
		if (destination === composerDestinationKey)
			composerRef.current?.focus();
	}, [isExpandedComposer, composerDestinationKey]);

	const toggleExpandedComposer = useCallback(() => {
		setIsExpandedComposer((prev) => !prev);
	}, []);

	/*
	 * The maximised composer is sized from the *visible* viewport, not the
	 * layout one (#1248). On iOS Safari the layout viewport does not shrink
	 * when the soft keyboard opens, so `inset: 0` covered a rectangle about
	 * twice the height of the screen and the centred editor landed half above
	 * the top edge and half behind the keyboard.
	 *
	 * The two custom properties are inherited by the editor inside, which is
	 * `position: fixed` and would otherwise resolve its own `vh`/`bottom`
	 * against the same wrong rectangle.
	 */
	const visualViewport = useVisualViewport(isExpandedComposer);

	const expandedComposerStyle = useMemo(() => {
		if (!isExpandedComposer) {
			return undefined;
		}
		const base = {
			position: 'fixed' as const,
			left: '0',
			right: '0',
			// Inline on purpose: it must beat every host's docked wrapper rule
			// (`.session`, the side panel: 1000). Keep in step with
			// `$z-index-composer-expanded-backdrop` in settings.scss.
			zIndex: 4000,
			pointerEvents: 'none' as const
		};
		if (!visualViewport) {
			// No API (older Safari, jsdom): `dvh` is the closest static
			// approximation and is what the stylesheet falls back to.
			return { ...base, top: '0', height: '100dvh' };
		}
		return {
			...base,
			top: `${visualViewport.offsetTop}px`,
			height: `${visualViewport.height}px`,
			['--composer-visible-height' as string]: `${visualViewport.height}px`,
			['--composer-viewport-bottom' as string]: `${visualViewport.bottomInset}px`
		};
	}, [isExpandedComposer, visualViewport]);
	// Blur is intentionally disabled for now.
	// To re-enable: remove the immediate `display: 'none'` return below
	// and uncomment the blur style block.
	const audienceMenuOverlayStyle = useMemo<React.CSSProperties>(() => {
		return {
			display: 'none'
		};

		/*
		const baseStyle: React.CSSProperties = {
			position: 'fixed',
			background: 'rgba(255, 255, 255, 0.8)',
			backdropFilter: 'blur(4px)',
			WebkitBackdropFilter: 'blur(4px)',
			zIndex: 999998,
			pointerEvents: 'none'
		};
		if (!audienceOverlayBounds) {
			return {
				...baseStyle,
				inset: 0
			};
		}
		return {
			...baseStyle,
			top: `${audienceOverlayBounds.top}px`,
			left: `${audienceOverlayBounds.left}px`,
			width: `${audienceOverlayBounds.width}px`,
			height: `${audienceOverlayBounds.height}px`,
			borderRadius: audienceOverlayBounds.borderRadius
		};
		*/
	}, []);

	const handleEmojiPick = useCallback((emoji: string) => {
		if (!emoji) {
			return;
		}
		// Shared with the message action menu's quick-reaction row, so an emoji
		// used here is offered there first (and vice versa).
		rememberEmoji(emoji);
		// Keep the picker open so users can insert multiple emojis.
		composerRef.current?.insertText(`${emoji} `);
	}, []);

	const handleMentionInsert = useCallback(() => {
		composerRef.current?.focus();
		composerRef.current?.insertMentionTrigger();
	}, []);

	// Live snapshot for the mention provider — the TipTap extension is created
	// once on mount, so its getCandidates closure reads through this ref to
	// always see the current agency directory and room membership.
	const mentionDataRef = useRef({
		readConversationCandidates: ():
			| ReturnType<typeof conversationMentionCandidates>
			| undefined => undefined,
		readDirectory: () => agencyConsultantDirectory,
		directoryState: mentionDirectoryState,
		readMemberIds: (): string[] => [],
		reachOutsideRoom: false,
		selfId: userData?.userId as string | undefined
	});
	// A side room (team discussion #1998, supervision #3166) has its own
	// members. The audience above belongs to the conversation's room, so read
	// against it everybody in the side room was "not in chat" (and a mention
	// went out without its Matrix id). The side room is read when the list
	// opens: this component does not re-render while someone types, so a
	// snapshot from the last render can predate the room's members.
	const sideMentionRoomId = targetRoomId || undefined;
	// FE#1211: an internal colleague chat names its people from its own room,
	// read the same way when the list opens.
	const internalMentionRoomId =
		!sideMentionRoomId && isInternalGroup
			? getMatrixRoomId() || undefined
			: undefined;
	const liveMentionRoomId = sideMentionRoomId || internalMentionRoomId;
	const liveMentionLoad = useLoadRoomMembers(liveMentionRoomId);
	// The side room's own joins and leaves, for an open @ list.
	const liveMentionMembershipVersion = useRoomMembershipVersion(
		matrixClientService,
		liveMentionRoomId
	);
	const readLiveMentionRoom = () =>
		liveMentionRoomId
			? matrixClientService?.getClient?.()?.getRoom?.(liveMentionRoomId)
			: undefined;
	// Until its people are in, a member would read as "not in chat". A room
	// the client does not have at all is not waited for: the centre's
	// colleagues stay mentionable there.
	const liveMentionState: 'ready' | 'loading' | 'error' =
		readLiveMentionRoom()?.membersLoaded?.() !== false
			? 'ready'
			: liveMentionLoad === 'failed'
				? 'error'
				: 'loading';
	const audienceMentionMemberIds = audienceOptions
		.filter((option) => option.value !== AUDIENCE_ALL)
		.map((option) => option.value);
	// A conversation an advice seeker reads (the chat and its threads) only
	// names people in it — in a 1:1 only the advice seeker. Colleagues stay
	// mentionable where no advice seeker reads along: side rooms
	// (supervision, team) and internal colleague chats.
	const scopeOfMentions = mentionScope({
		isAskerOnly:
			hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
			!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData),
		modality: sessionModality,
		isSideRoom: !!targetRoomId || teamDiscussion
	});
	const conversationScope =
		scopeOfMentions === 'participants' || scopeOfMentions === 'counterpart'
			? scopeOfMentions
			: undefined;
	const conversationRoomId = conversationScope ? getMatrixRoomId() : null;
	const conversationRoom = conversationRoomId
		? matrixClientService?.getClient?.()?.getRoom?.(conversationRoomId)
		: undefined;
	// A group's people are known once its full membership is in (the
	// client lazy-loads members); a 1:1 needs only the room.
	const conversationMentionState: 'ready' | 'loading' | 'error' =
		!conversationRoom
			? 'loading'
			: conversationScope !== 'participants' ||
				  conversationRoom.membersLoaded?.() !== false
				? 'ready'
				: participantsMembersLoad === 'failed'
					? 'error'
					: 'loading';
	mentionDataRef.current = {
		readConversationCandidates: () => {
			if (scopeOfMentions === 'none') {
				// Advice seekers and live chats: silent by design.
				return [];
			}
			if (!conversationScope) {
				return undefined;
			}
			const clientRoomId = getMatrixRoomId();
			const room = clientRoomId
				? matrixClientService?.getClient?.()?.getRoom?.(clientRoomId)
				: undefined;
			return conversationMentionCandidates(
				audienceOptions,
				conversationScope,
				room
			);
		},
		readDirectory: () => {
			if (isInternalGroup) {
				return roomMemberMentionDirectory(
					readLiveMentionRoom(),
					getCurrentMatrixUserId()
				);
			}
			// Centre colleagues are flagged against the room's people, so
			// none are listed until those are in.
			return liveMentionState === 'loading'
				? new Map()
				: agencyConsultantDirectory;
		},
		// The conversation's own people need no centre list: only "no list
		// by design" (advice seekers, live chat) still shows as such. Until
		// the room is in the client (and, for a group, its full membership),
		// its people are still loading.
		directoryState:
			scopeOfMentions === 'none'
				? 'unavailable'
				: conversationScope
					? conversationMentionState
					: liveMentionState !== 'ready'
						? liveMentionState
						: mentionDirectoryState,
		// Intentional mentions (#435): audienceOptions already resolves room
		// members to their real Matrix user id (option.value is member.userId
		// for room members — see the audience-options effect above), so only
		// a *resolved* member id ends up in a mention.
		readMemberIds: () =>
			liveMentionRoomId
				? roomMentionMemberIds(
						readLiveMentionRoom(),
						getCurrentMatrixUserId()
					)
				: audienceMentionMemberIds,
		reachOutsideRoom: teamDiscussion && !!sideMentionRoomId,
		selfId: userData?.userId
	};

	const mentionListenersRef = useRef(new Set<() => void>());
	// After the render that put the new people into mentionDataRef.
	useEffect(() => {
		mentionListenersRef.current.forEach((listener) => listener());
	}, [
		audienceOptions,
		roomMembershipVersion,
		liveMentionMembershipVersion,
		participantsMembersLoad,
		liveMentionState,
		mentionDirectoryState
	]);

	const mentionProvider = useMemo(
		() => ({
			selfId: userData?.userId,
			notInChatLabel: translate('message.mention.notInChat'),
			// #993: the popup says why it is empty instead of rendering nothing.
			getDirectoryState: () => mentionDataRef.current.directoryState,
			emptyLabel: translate('message.mention.empty'),
			unavailableLabel: translate('message.mention.unavailable'),
			forbiddenLabel: translate('message.mention.forbidden'),
			loadingLabel: translate('message.mention.loading'),
			listLabel: translate('message.submit.toolbar.mention'),
			getCheckLabel: (name: string) =>
				translate('message.mention.check', { name }),
			getCheckedLabel: (count: number) =>
				translate('message.mention.checked', { value: count }),
			// An open list follows joins and leaves (#2800).
			subscribe: (listener: () => void) => {
				mentionListenersRef.current.add(listener);
				return () => {
					mentionListenersRef.current.delete(listener);
				};
			},
			getCandidates: () => {
				const {
					readConversationCandidates,
					readDirectory,
					readMemberIds,
					reachOutsideRoom
				} = mentionDataRef.current;
				const conversationCandidates = readConversationCandidates();
				if (conversationCandidates) {
					return conversationCandidates;
				}
				return resolveMentionCandidates(
					readDirectory(),
					readMemberIds(),
					reachOutsideRoom
				);
			}
		}),
		// Stable identity: reads live data through the ref.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[]
	);

	const handleToolbarMouseDown = useCallback(
		(event: React.MouseEvent<HTMLDivElement>) => {
			const target = event.target as HTMLElement | null;
			if (target?.closest('button')) {
				// Keep editor selection from collapsing when clicking toolbar buttons.
				event.preventDefault();
			}
		},
		[]
	);
	useEffect(() => {
		if (typeof window === 'undefined') {
			return;
		}
		const handleResize = () => {
			const viewport = getComposerViewport();
			setComposerViewport((previous) =>
				previous.width === viewport.width &&
				previous.height === viewport.height
					? previous
					: viewport
			);
		};
		handleResize();
		window.addEventListener('resize', handleResize);
		// The keyboard opening or closing resizes only the visual viewport.
		window.visualViewport?.addEventListener('resize', handleResize);
		return () => {
			window.removeEventListener('resize', handleResize);
			window.visualViewport?.removeEventListener('resize', handleResize);
		};
	}, []);
	const unreadMobileBadgeCount = Math.max(0, Number(mobileUnreadCount) || 0);
	const handleMobileBackNavigation = useCallback(() => {
		onMobileNavigateBack?.();
	}, [onMobileNavigateBack]);
	// T16: the scroll-to-newest arrow in the action bar (every width). The
	// app passes its own handler; without one the composer scrolls the
	// timeline of the card / side panel it is docked to.
	const handleMobileBottomNavigation = useCallback(() => {
		if (onMobileNavigateBottom) {
			onMobileNavigateBottom();
			return;
		}
		scrollTimelineToNewest(figmaToolbarRef.current);
	}, [onMobileNavigateBottom]);

	const isIdleEmptyComposer =
		isComposerEmpty &&
		!isComposerSelected &&
		!isComposerResizing &&
		!isExpandedComposer &&
		!isVoiceRecording &&
		!replyTo &&
		!editingMessage &&
		!pendingQuotes?.length &&
		composerHeight === null;

	const getComposerHeightBounds = useCallback(
		(
			viewport = composerViewport,
			compact = compactHeight || isIdleEmptyComposer
		) =>
			getComposerHeightBoundsPure({
				viewportWidth: viewport.width,
				viewportHeight: viewport.height,
				compact,
				flush: flushCorner !== undefined,
				hostHeight: composerHostHeight
			}),
		[
			composerViewport,
			compactHeight,
			isIdleEmptyComposer,
			flushCorner,
			composerHostHeight
		]
	);

	// Only geometry constrains a saved manual height. Focusing an idle editor
	// changes its resting size without altering the existing drag height.
	const { minHeight: manualMinHeight, maxHeight: manualMaxHeight } =
		getComposerHeightBounds(composerViewport, compactHeight);
	useLayoutEffect(() => {
		setComposerHeight((height) =>
			height === null
				? null
				: clampComposerHeightPure(height, {
						minHeight: manualMinHeight,
						maxHeight: manualMaxHeight
					})
		);
	}, [manualMinHeight, manualMaxHeight]);

	const clampComposerHeight = useCallback(
		(height: number) =>
			clampComposerHeightPure(
				height,
				getComposerHeightBounds(getComposerViewport())
			),
		[getComposerHeightBounds]
	);

	const { minHeight: composerMinHeight, maxHeight: composerMaxHeight } =
		getComposerHeightBounds();
	const effectiveComposerHeight = getEffectiveComposerHeight(
		composerHeight,
		autoComposerHeight,
		composerMinHeight
	);
	// While recording: one line of text above the voice row, on a phone too.
	const requestedComposerCardHeight = isVoiceRecording
		? Math.max(
				effectiveComposerHeight || composerMinHeight,
				VOICE_RECORDING_MIN_HEIGHT
			)
		: attachmentCardFile && attachmentCardHeight
			? Math.max(
					effectiveComposerHeight || composerMinHeight,
					composerMinHeight + attachmentCardHeight
				)
			: isMobileViewport && isComposerSelected && composerHeight === null
				? Math.max(effectiveComposerHeight || composerMinHeight, 140)
				: effectiveComposerHeight;
	const composerCardHeight =
		requestedComposerCardHeight === null
			? null
			: Math.min(requestedComposerCardHeight, composerMaxHeight);

	// A dragged height belongs to one conversation only. Keeping the component
	// mounted while routing between sessions must not carry that geometry over.
	useEffect(() => {
		setComposerHeight(null);
		setAutoComposerHeight(null);
	}, [activeSession?.item?.id, activeSession?.rid, threadRootId]);

	// Keep the existing 196/180px baseline, then grow with the rendered TipTap
	// content up to fourteen lines. Beyond that the editor scrolls, while the
	// drag handle can still explicitly make the composer taller.
	const hasPendingQuotes = Boolean(pendingQuotes?.length);
	// Every bar beyond the first adds one 32px bar + 4px gap to the reserve.
	const contextBarCount =
		(pendingQuotes?.length || 0) +
		(replyTo ? 1 : 0) +
		(editingMessage ? 1 : 0);
	const contextStackExtra =
		hasPendingQuotes && contextBarCount > 1
			? (contextBarCount - 1) * CONTEXT_BAR_STEP_PX
			: 0;
	const hasContextBar = Boolean(
		replyTo || editingMessage || hasPendingQuotes
	);
	const flushContextBarReserve =
		flushCorner && hasContextBar && !isMobileViewport
			? FLUSH_CONTEXT_BAR_RESERVE
			: 0;
	useLayoutEffect(() => {
		if (isExpandedComposer || isComposerResizing) {
			return;
		}
		const input = textareaInputRef.current;
		const editor = input?.querySelector<HTMLElement>('.ProseMirror');
		const shell = input?.closest<HTMLElement>(
			'.textarea__wrapper-send-message'
		);
		if (!editor || !shell || typeof document === 'undefined') {
			return;
		}

		const range = document.createRange();
		range.selectNodeContents(editor);
		const contentHeight = range.getBoundingClientRect().height;
		const firstBlock = editor.firstElementChild as HTMLElement | null;
		const lineHeight = Number.parseFloat(
			window.getComputedStyle(firstBlock || editor).lineHeight
		);
		const composerChromeHeight =
			shell.getBoundingClientRect().height -
			editor.getBoundingClientRect().height -
			flushContextBarReserve;
		const bounds = getComposerHeightBounds();
		const nextHeight = calculateAutoComposerHeight({
			contentHeight,
			lineHeight: Number.isFinite(lineHeight) ? lineHeight : 20,
			composerChromeHeight,
			bounds
		});
		const nextAutoHeight =
			nextHeight > bounds.minHeight ? nextHeight : null;
		// Compared before setting: an updater that returns the same value still
		// schedules a render, which ran once more on every keystroke.
		if (autoComposerHeightRef.current !== nextAutoHeight) {
			autoComposerHeightRef.current = nextAutoHeight;
			setAutoComposerHeight(nextAutoHeight);
		}
	}, [
		attachmentCardFile,
		attachmentCardHeight,
		composerSettleTick,
		composerText,
		flushContextBarReserve,
		getComposerHeightBounds,
		isExpandedComposer,
		isComposerResizing,
		isMobileViewport
	]);

	const handleComposerShellTransitionEnd = useCallback(
		(e: React.TransitionEvent<HTMLDivElement>) => {
			if (e.target !== e.currentTarget || e.propertyName !== 'height') {
				return;
			}
			setComposerSettleTick((tick) => tick + 1);
		},
		[]
	);

	const handleComposerResizePointerDown = useCallback(
		(e: React.PointerEvent<HTMLButtonElement>) => {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			e.preventDefault();
			e.stopPropagation();

			const target = e.currentTarget;
			const composerShell = target.closest(
				'.textarea__wrapper-send-message'
			) as HTMLElement | null;
			const startHeight =
				composerShell?.getBoundingClientRect().height ||
				effectiveComposerHeight ||
				getComposerHeightBounds().minHeight;

			setComposerHeight(startHeight);
			composerResizeStartRef.current = {
				pointerId: e.pointerId,
				startY: e.clientY,
				startHeight,
				previousHeight: composerHeight,
				moved: false
			};
			target.focus({ preventScroll: true });
			setIsComposerResizing(true);

			try {
				target.setPointerCapture(e.pointerId);
			} catch {}

			const handlePointerMove = (event: PointerEvent) => {
				const start = composerResizeStartRef.current;
				if (!start || event.pointerId !== start.pointerId) {
					return;
				}

				const deltaY = event.clientY - start.startY;
				if (deltaY !== 0) start.moved = true;
				setComposerHeight(
					clampComposerHeight(start.startHeight - deltaY)
				);
			};

			const cleanup = (event?: PointerEvent) => {
				if (
					event &&
					composerResizeStartRef.current &&
					event.pointerId !== composerResizeStartRef.current.pointerId
				) {
					return;
				}
				document.removeEventListener('pointermove', handlePointerMove);
				document.removeEventListener('pointerup', cleanup);
				document.removeEventListener('pointercancel', cleanup);
				try {
					target.releasePointerCapture(e.pointerId);
				} catch {}
				const start = composerResizeStartRef.current;
				if (
					start &&
					(!start.moved || event?.type === 'pointercancel')
				) {
					// The viewport may have shrunk during the drag: the restored height
					// must fit the current bounds too.
					setComposerHeight(
						start.previousHeight === null
							? null
							: clampComposerHeight(start.previousHeight)
					);
				}
				composerResizeStartRef.current = null;
				setIsComposerResizing(false);
			};

			document.addEventListener('pointermove', handlePointerMove);
			document.addEventListener('pointerup', cleanup);
			document.addEventListener('pointercancel', cleanup);
		},
		[
			clampComposerHeight,
			composerHeight,
			effectiveComposerHeight,
			getComposerHeightBounds,
			setComposerHeight
		]
	);

	const selectComposerFromControl = (
		event:
			| React.FocusEvent<HTMLDivElement>
			| React.MouseEvent<HTMLDivElement>
	) => {
		// A pointer press on the resize handle focuses the button for keyboard
		// access. Its ensuing click must also leave the mobile editor at rest.
		if (
			isMobileViewport &&
			(composerResizeStartRef.current ||
				('detail' in event && event.detail > 0)) &&
			event.target instanceof Element &&
			event.target.closest('.dragHandle')
		) {
			return;
		}
		// The window came back to the app's own cursor: nobody clicked or typed.
		if (
			event.type === 'focus' &&
			event.currentTarget.hasAttribute(AUTO_FOCUS_ATTRIBUTE)
		) {
			return;
		}
		setIsComposerSelected(true);
	};

	const handleComposerResizeKeyDown = useCallback(
		(e: React.KeyboardEvent<HTMLButtonElement>) => {
			const bounds = getComposerHeightBounds();
			const nextHeight = stepComposerHeight(
				effectiveComposerHeight || bounds.minHeight,
				{ key: e.key, shiftKey: e.shiftKey },
				bounds
			);
			if (nextHeight === null) {
				return;
			}
			e.preventDefault();
			setComposerHeight(nextHeight);
		},
		[effectiveComposerHeight, getComposerHeightBounds, setComposerHeight]
	);

	// `isMobile` used to be passed here and was never read by
	// getMenuDirection — the viewport is a collision question now, measured by
	// floating-ui rather than guessed from a breakpoint (#1250).
	const composerMenuDirection = getMenuDirection({
		isExpanded: isExpandedComposer
	});

	const matrixRoomId = resolvedChatSession.matrixRoomId || null;

	// Matrix rooms carry their own encryption state; no client-side gate here.
	if (!e2EEReady && activeSession.rid && !matrixRoomId) {
		return null;
	}

	if (subscriptionKeyLost && activeSession.rid && !matrixRoomId) {
		return <SubscriptionKeyLost />;
	}

	if (roomNotFound && activeSession.rid && !matrixRoomId) {
		return <RoomNotFound />;
	}

	const composerCardVars: React.CSSProperties & {
		'--composer-max-height': string;
		'--composer-height'?: string;
	} = {
		'--composer-max-height': `${composerMaxHeight}px`
	};
	if (composerCardHeight !== null) {
		composerCardVars['--composer-height'] = `${composerCardHeight}px`;
	}
	const composerCardStyle = isExpandedComposer ? undefined : composerCardVars;
	return (
		<div
			ref={dockedWrapperRef}
			className={clsx(
				className,
				'messageSubmit__wrapper',
				isExpandedComposer && 'messageSubmit__wrapper--expanded',
				isTypingActive && 'messageSubmit__wrapper--withTyping',
				isComposerResizing && 'messageSubmit__wrapper--resizing'
			)}
			style={expandedComposerStyle}
		>
			{activeInfo && (
				<MessageSubmitInfo
					{...getMessageSubmitInfo()}
					onClose={() => setActiveInfo(null)}
					closeLabel={translate('app.close')}
				/>
			)}
			{threadRootId && (
				<div
					className="messageSubmit__target"
					data-cy="composer-target"
					role="status"
				>
					<strong className="messageSubmit__targetLabel">
						{translate('message.thread.targetLabel')}
					</strong>
					<span
						className="messageSubmit__targetPreview"
						title={
							threadParentPreview ||
							translate('message.thread.unknownRoot')
						}
					>
						{threadParentPreview ||
							translate('message.thread.unknownRoot')}
					</span>
				</div>
			)}
			{highlightedSnippet && (
				<div className="textarea__snippetInfo">
					{translate('chat.highlightSnippet.ready', {})}
				</div>
			)}

			<form
				className="textarea"
				onSubmit={handleFormSubmit}
				// On the phone the stacked bars rest above the card, so the
				// form (not only the card) needs the stack's extra height.
				style={
					contextStackExtra
						? ({
								'--context-stack-extra': `${contextStackExtra}px`
							} as React.CSSProperties)
						: undefined
				}
			>
				{isExpandedComposer && (
					<button
						type="button"
						className="textarea__expandedBackdrop"
						aria-label={translate(
							'message.submit.toolbar.minimize'
						)}
						onPointerDown={() => {
							backdropPressRef.current = true;
						}}
						onPointerCancel={() => {
							backdropPressRef.current = false;
						}}
						onClick={handleExpandedBackdropClick}
					/>
				)}
				<div
					className={clsx(
						'textarea__wrapper',
						isExpandedComposer &&
							'textarea__wrapper--expandedOverlay'
					)}
				>
					<div
						className={clsx(
							'textarea__wrapper-send-message',
							canSendMessage &&
								'textarea__wrapper-send-message--ready',
							(isComposerSelected || isVoiceRecording) &&
								'textarea__wrapper-send-message--selected',
							hasContextBar &&
								'textarea__wrapper-send-message--withContextBar',
							isExpandedComposer &&
								'textarea__wrapper-send-message--expanded',
							isComposerResizing &&
								'textarea__wrapper-send-message--resizing',
							(compactHeight || isIdleEmptyComposer) &&
								'textarea__wrapper-send-message--compact',
							flushCorner &&
								'textarea__wrapper-send-message--flush',
							flushCorner &&
								`textarea__wrapper-send-message--flush-${flushCorner}`,
							accent !== 'default' &&
								`textarea__wrapper-send-message--${accent}`
						)}
						ref={composerCardRef}
						data-flush-corner={flushCorner}
						data-accent={accent}
						onFocusCapture={selectComposerFromControl}
						onPointerDownCapture={clearAutoFocusMark}
						onClickCapture={selectComposerFromControl}
						onKeyDownCapture={() => {
							clearAutoFocusMark();
							// Every keystroke passes here: setting the same
							// value still cost a second full render per key
							// on the phone (performance, 03.12.2026).
							if (!isComposerSelected) {
								setIsComposerSelected(true);
							}
						}}
						onBlur={handleComposerCardBlur}
						onTransitionEnd={handleComposerShellTransitionEnd}
						style={composerCardStyle}
					>
						{/* Relations foundation (#435): what the next send refers to.
						    Inside the card, between drag handle and editor. */}
						{(() => {
							const relationBars = (
								<>
									{replyTo && (
										<ComposerContextBar
											kind="reply"
											lead={replyTo.author}
											quote={replyTo.text}
											statusLabel={`${translate('message.reply.previewLabel')} ${replyTo.author}`}
											cancelLabel={translate(
												'message.reply.cancel'
											)}
											onCancel={onCancelReply}
										/>
									)}
									{editingMessage && (
										<ComposerContextBar
											kind="edit"
											lead={translate(
												'message.edit.previewLabel'
											)}
											quote={editingMessage.text}
											cancelLabel={translate(
												'message.edit.cancel'
											)}
											onCancel={onCancelEdit}
										/>
									)}
								</>
							);
							// Selection reply: several bars stack in one
							// column; a lone reply/edit bar keeps its place.
							return hasPendingQuotes ? (
								<ComposerPendingQuotes
									quotes={pendingQuotes || []}
									onRemove={onRemovePendingQuote}
								>
									{relationBars}
								</ComposerPendingQuotes>
							) : (
								relationBars
							);
						})()}
						{/* Frank (03.11.): on the phone the format tools rest in a
						    grey box above the card, built like the reply bar. */}
						{isMobileViewport && !isCompactActionStripOpen && (
							<div
								className="messageSubmit__formatTray"
								data-cy="composer-format-tray"
								onMouseDown={handleToolbarMouseDown}
							>
								<ComposerToolbar
									direction={composerMenuDirection}
									isMobile
									inTray
									isExpanded={isExpandedComposer}
									onAction={handleToolbarAction}
									isActionSelected={isToolbarActionSelected}
									onCollapse={openCompactActionStrip}
									onExpandToggle={toggleExpandedComposer}
									translate={translate}
								/>
							</div>
						)}
						{/* T6/T16: the drag pill belongs to every docked composer —
						    main chat, supervision room and thread panel, on the
						    phone too (the navigator row that carried it is gone). */}
						{!isExpandedComposer && (
							<DragHandle
								onPointerDown={handleComposerResizePointerDown}
								onKeyDown={handleComposerResizeKeyDown}
								touched={isComposerResizing}
								// T31: the pill sits on the card's top edge at every
								// width; Frank (03.11.): the desktop must not differ
								// from the phone or from an open side panel (T40).
								position="edge"
								ariaLabel={translate(
									'message.mobileNav.dragToExpand'
								)}
							/>
						)}
						{showAudienceSelector && (
							<div
								className="textarea__audienceSelector"
								ref={audienceMenuRef}
							>
								<RecipientSplitButton
									label={selectedAudienceChipLabel}
									icon={selectedAudienceIcon}
									variant={
										isAllAudienceChip ? 'all' : 'targeted'
									}
									isOpen={isAudienceMenuOpen}
									isMulti={isMultiAudienceSelection}
									onToggle={() =>
										setIsAudienceMenuOpen(
											(previousState) => !previousState
										)
									}
									chevronLabel={translate(
										'message.audience.openMenu'
									)}
								/>
								{isAudienceMenuOpen && (
									<>
										{typeof document !== 'undefined' &&
											createPortal(
												<div
													className="textarea__audienceSelectorMenuOverlay"
													style={
														audienceMenuOverlayStyle
													}
													onClick={() =>
														setIsAudienceMenuOpen(
															false
														)
													}
													aria-hidden="true"
												/>,
												document.body
											)}
										<div
											className="textarea__audienceSelectorMenu"
											role="dialog"
											aria-label={translate(
												'message.audience.menuAriaLabel'
											)}
										>
											<button
												type="button"
												className="textarea__audienceSelectorMenuClose"
												onClick={() =>
													setIsAudienceMenuOpen(false)
												}
												aria-label={translate(
													'message.audience.closeMenu'
												)}
											>
												<CrossMarkIcon aria-hidden="true" />
											</button>
											<p className="textarea__audienceSelectorMenuSubheading">
												{translate(
													'message.audience.menuSubheading'
												)}
											</p>
											<p className="textarea__audienceSelectorMenuHeading">
												{translate(
													'message.audience.menuHeading'
												)}
											</p>
											<div className="textarea__audienceSelectorMenuDivider" />
											<div className="textarea__audienceSelectorMenuSections">
												{sectionDefinitions.map(
													(sectionDefinition) => {
														const sectionOptions =
															audienceGroupedSections[
																sectionDefinition
																	.key
															];
														const selectableOptions =
															sectionOptions.filter(
																(option) =>
																	!option.disabled
															);
														const selectedCount =
															selectableOptions.filter(
																(option) =>
																	selectedAudienceValues.includes(
																		option.value
																	)
															).length;
														const hasAllSelected =
															isAllAudienceSelectedInMenu ||
															(selectableOptions.length >
																0 &&
																selectedCount ===
																	selectableOptions.length);
														const hasPartialSelected =
															!isAllAudienceSelectedInMenu &&
															selectedCount > 0 &&
															selectedCount <
																selectableOptions.length;
														const sectionSelectLabel =
															selectedCount > 0
																? sectionDefinition.key ===
																	'clients'
																	? translate(
																			'message.audience.clientsSelected',
																			{
																				count: selectedCount
																			}
																		)
																	: sectionDefinition.key ===
																		  'counsellors'
																		? translate(
																				'message.audience.counsellorsSelected',
																				{
																					count: selectedCount
																				}
																			)
																		: translate(
																				'message.audience.moderatorsSelected',
																				{
																					count: selectedCount
																				}
																			)
																: sectionDefinition.key ===
																	  'clients'
																	? translate(
																			'message.audience.clientsSelectAll'
																		)
																	: sectionDefinition.key ===
																		  'counsellors'
																		? translate(
																				'message.audience.counsellorsSelect'
																			)
																		: translate(
																				'message.audience.moderatorsSelect'
																			);
														return (
															<div
																key={
																	sectionDefinition.key
																}
																className="textarea__audienceSelectorSection"
															>
																<div className="textarea__audienceSelectorSectionHeader">
																	<button
																		type="button"
																		className="textarea__audienceSelectorSectionSelectAll"
																		onClick={() =>
																			toggleAudienceSectionSelectAll(
																				sectionDefinition.key
																			)
																		}
																	>
																		<span
																			className={clsx(
																				'textarea__audienceSelectorSectionRadio',
																				hasAllSelected &&
																					'textarea__audienceSelectorSectionRadio--selected',
																				hasPartialSelected &&
																					'textarea__audienceSelectorSectionRadio--partial'
																			)}
																		/>
																		<span className="textarea__audienceSelectorSectionTitle">
																			{selectedCount >
																			0 ? (
																				<>
																					<span className="textarea__audienceSelectorSectionTitleCount">
																						{
																							selectedCount
																						}
																					</span>{' '}
																					{sectionSelectLabel.replace(
																						/^\d+\s*/,
																						''
																					)}
																				</>
																			) : (
																				sectionSelectLabel
																			)}
																		</span>
																	</button>
																	<button
																		type="button"
																		className="textarea__audienceSelectorSectionChevron"
																		onClick={() =>
																			toggleAudienceSectionExpanded(
																				sectionDefinition.key
																			)
																		}
																		aria-label={translate(
																			'message.audience.toggleSection'
																		)}
																		aria-expanded={
																			expandedAudienceSections[
																				sectionDefinition
																					.key
																			]
																		}
																	>
																		<AudienceChipChevronIcon
																			className={clsx(
																				'textarea__audienceSelectorSectionChevronIcon',
																				expandedAudienceSections[
																					sectionDefinition
																						.key
																				] &&
																					'textarea__audienceSelectorSectionChevronIcon--open'
																			)}
																		/>
																	</button>
																</div>
																<div
																	className={clsx(
																		'textarea__audienceSelectorSectionBody',
																		expandedAudienceSections[
																			sectionDefinition
																				.key
																		] &&
																			'textarea__audienceSelectorSectionBody--open'
																	)}
																>
																	{sectionOptions.length ===
																	0 ? (
																		<div className="textarea__audienceSelectorSectionEmpty">
																			{sectionDefinition.key ===
																			'clients'
																				? translate(
																						'message.audience.clientsEmpty'
																					)
																				: sectionDefinition.key ===
																					  'counsellors'
																					? translate(
																							'message.audience.counsellorsEmpty'
																						)
																					: translate(
																							'message.audience.moderatorsEmpty'
																						)}
																		</div>
																	) : (
																		sectionOptions.map(
																			(
																				option
																			) => {
																				const isSelected =
																					isAllAudienceSelectedInMenu ||
																					selectedAudienceValues.includes(
																						option.value
																					);
																				return (
																					<button
																						type="button"
																						key={
																							option.value
																						}
																						className={clsx(
																							'textarea__audienceSelectorPill',
																							isSelected &&
																								'textarea__audienceSelectorPill--selected',
																							option.disabled &&
																								'textarea__audienceSelectorPill--disabled'
																						)}
																						disabled={
																							option.disabled
																						}
																						onClick={() => {
																							if (
																								option.disabled
																							) {
																								return;
																							}
																							toggleAudienceSelection(
																								option.value
																							);
																						}}
																					>
																						<span
																							className={clsx(
																								'textarea__audienceSelectorPillIcon',
																								sectionDefinition.key ===
																									'counsellors' &&
																									'textarea__audienceSelectorPillIcon--counsellor'
																							)}
																						>
																							{sectionDefinition.key ===
																							'moderators' ? (
																								<AudienceModeratorIcon />
																							) : sectionDefinition.key ===
																							  'counsellors' ? (
																								<AudienceSingleConsultantIcon />
																							) : (
																								<AudienceSingleUserIcon />
																							)}
																						</span>
																						<span className="textarea__audienceSelectorPillText">
																							{
																								option.label
																							}
																						</span>
																					</button>
																				);
																			}
																		)
																	)}
																</div>
															</div>
														);
													}
												)}
											</div>
											<div className="textarea__audienceSelectorMenuFooter">
												<button
													type="button"
													className="textarea__audienceSelectorMenuSelectAll"
													onClick={() =>
														toggleAudienceSelection(
															AUDIENCE_ALL
														)
													}
												>
													<span
														className={clsx(
															'textarea__audienceSelectorSectionRadio',
															isAllAudienceSelectedInMenu &&
																'textarea__audienceSelectorSectionRadio--selected'
														)}
													/>
													<span>
														{translate(
															'message.audience.selectAllBottom'
														)}
													</span>
												</button>
											</div>
										</div>
									</>
								)}
							</div>
						)}
						<span
							className="textarea__inputWrapper"
							ref={inputWrapperRef}
						>
							<div
								className={clsx(
									'textarea__input',
									attachmentCardFile &&
										'textarea__input--attachmentMode',
									isVoiceRecording &&
										'textarea__input--voiceRecording',
									editingMessageId &&
										'textarea__input--editing'
								)}
								ref={setTextareaInputRef}
								style={
									attachmentCardFile && attachmentCardHeight
										? ({
												'--composer-attachment-card-height': `${attachmentCardHeight}px`
											} as React.CSSProperties)
										: undefined
								}
								// Where the closing animation of a waiting room ends
								// (ORISO-Frontend#1737).
								data-closing-focal="message-field"
							>
								{hasUploadFunctionality && isVoiceRecording && (
									<VoiceNoteRow
										mode="recording"
										durationSec={voiceRecordingDurationSec}
										stream={voiceStream}
										onStop={() => stopVoiceRecording()}
										onDiscard={() =>
											stopVoiceRecording({
												discard: true
											})
										}
										className="textarea__voiceNoteRow"
									/>
								)}
								{attachmentSelected &&
								isVoiceAttachmentSelected &&
								voicePreviewUrl ? (
									// #996: the same player the sent message uses, so what
									// you check before sending looks like what the other
									// side gets.
									<VoiceNoteRow
										ref={voiceReviewRef}
										mode="review"
										src={voicePreviewUrl}
										durationSec={
											voiceAttachmentDurationSec || null
										}
										onDiscard={handleVoiceDiscard}
										className="textarea__voiceNoteRow"
									/>
								) : (
									<>
										{attachmentCardFile && (
											<ComposerAttachmentCard
												ref={attachmentCardRef}
												className="textarea__attachmentCard"
												fileName={
													attachmentCardFile.name
												}
												mimeType={
													attachmentCardFile.type
												}
												sizeBytes={
													attachmentCardFile.size
												}
												previewUrl={
													attachmentPreviewUrl
												}
												status={deriveComposerAttachmentStatus(
													{
														failure:
															attachmentRejection?.reason ??
															attachmentFailure,
														isSending:
															isAttachmentSending,
														progress: uploadProgress
													}
												)}
												hasCaption={hasMessageContent(
													composerText
												)}
												onRemove={
													handleAttachmentRemoval
												}
												onCancel={
													handleAttachmentCancel
												}
												onRetry={handleButtonClick}
												onChooseAnother={
													handleAttachmentSelect
												}
											/>
										)}
										{editingMessageId && (
											<div
												className="textarea__editingBanner"
												role="status"
											>
												<span className="textarea__editingBanner__label">
													{translate(
														'shortcuts.editingBanner'
													)}
												</span>
												<button
													type="button"
													className="textarea__editingBanner__cancel"
													onClick={() => {
														handleCancelEdit();
													}}
												>
													{translate(
														'shortcuts.editingCancel'
													)}
												</button>
											</div>
										)}
										<div
											ref={figmaToolbarRef}
											className="textarea__figmaToolbar"
											onMouseDown={handleToolbarMouseDown}
										>
											{isCompactActionStripOpen ||
											isMobileViewport ? (
												<span className="composerToolbar__menuAnchor composerToolbar__menuAnchor--bar">
													<DefaultActionBar
														showBack={
															isMobileViewport &&
															Boolean(
																onMobileNavigateBack
															)
														}
														onBack={
															handleMobileBackNavigation
														}
														onScrollToNewest={
															handleMobileBottomNavigation
														}
														unreadCount={
															unreadMobileBadgeCount
														}
														onOpenTools={
															isCompactActionStripOpen
																? closeCompactActionStrip
																: openCompactActionStrip
														}
														isToolsOpen={
															!isCompactActionStripOpen
														}
														isMobile={
															isMobileViewport
														}
														menuDirection={
															composerMenuDirection
														}
														showMic={
															(hasUploadFunctionality ||
																isPracticing) &&
															isVoiceMessageAllowedForChatType
														}
														micUnavailableReason={
															isEditingAnyMessage
																? translate(
																		'message.submit.toolbar.voiceRecording.disabledWhileEditing'
																	)
																: undefined
														}
														isRecording={
															isVoiceRecording
														}
														onMicClick={
															toggleVoiceRecording
														}
														isEmojiOpen={
															isEmojiStripOpen
														}
														onEmojiClick={() =>
															setIsEmojiStripOpen(
																(prev) => !prev
															)
														}
														onMentionClick={
															handleMentionInsert
														}
														showAttachment={
															hasUploadFunctionality &&
															!isEditingAnyMessage
														}
														onAttachmentClick={
															handleAttachmentSelect
														}
														isExpanded={
															isExpandedComposer
														}
														onExpandToggle={
															toggleExpandedComposer
														}
														translate={translate}
													/>
													{isEmojiStripOpen && (
														<EmojiPickerPopup
															direction={
																composerMenuDirection
															}
															anchorEl={
																emojiPickerAnchorEl
															}
															onPick={
																handleEmojiPick
															}
															onClose={() =>
																setIsEmojiStripOpen(
																	false
																)
															}
														/>
													)}
												</span>
											) : (
												<ComposerToolbar
													showBack={
														isMobileViewport &&
														Boolean(
															onMobileNavigateBack
														)
													}
													onBack={
														handleMobileBackNavigation
													}
													onScrollToNewest={
														handleMobileBottomNavigation
													}
													unreadCount={
														unreadMobileBadgeCount
													}
													direction={
														composerMenuDirection
													}
													isMobile={isMobileViewport}
													isExpanded={
														isExpandedComposer
													}
													onAction={
														handleToolbarAction
													}
													isActionSelected={
														isToolbarActionSelected
													}
													onCollapse={
														openCompactActionStrip
													}
													onExpandToggle={
														toggleExpandedComposer
													}
													translate={translate}
												/>
											)}
										</div>
										<TipTapComposer
											ref={composerRef}
											value={composerText}
											valueScope={composerDestinationKey}
											onChange={handleComposerChange}
											placeholder={placeholder}
											showToolbar={false}
											readOnly={
												isAttachmentSending ||
												!!uploadProgress
											}
											maxLength={INPUT_MAX_LENGTH}
											mentionProvider={mentionProvider}
											isComposerEmpty={isComposerEmpty}
											onEditLast={handleEditLast}
											onCancel={handleCancelEdit}
											onUpload={handleUpload}
											onFilesSelected={
												hasUploadFunctionality
													? handleComposerFilesSelected
													: undefined
											}
											onSubmitShortcut={() => {
												if (
													!uploadProgress &&
													!isRequestInProgress &&
													!dearchivingRef.current
												) {
													handleButtonClick();
												}
											}}
										/>
										<span
											className="sr-only"
											role="status"
											aria-live="polite"
										>
											{characterCounterAnnouncement}
										</span>
									</>
								)}
							</div>
						</span>
						<div className="textarea__buttons">
							<SendButton
								type="submit"
								onSend={handleButtonClick}
								state={deriveSendButtonState({
									hasContent:
										canSendMessage ||
										isVoiceRecording ||
										Boolean(
											pendingQuotes?.length &&
												onSendPendingQuotes &&
												!isEditingAnyMessage &&
												!attachmentRejection &&
												!isMessageOverLimit
										),
									isSending:
										isRequestInProgress || isDearchiving,
									isDisabled: !!uploadProgress
								})}
							/>
						</div>
					</div>
				</div>
				{hasUploadFunctionality && (
					<input
						ref={attachmentInputRef}
						onChange={handleAttachmentChange}
						className="textarea__attachmentInput"
						type="file"
						id="dataUpload"
						name="dataUpload"
						accept="image/jpeg, image/png, .pdf, .docx, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, audio/webm, audio/ogg, audio/mpeg"
					/>
				)}
			</form>

			{requestOverlayVisible && (
				<Overlay item={requestOverlay} name={OVERLAY_REQUEST} />
			)}
			{e2eeOverlayVisible && (
				<Overlay item={e2eeOverlay} name={OVERLAY_E2EE} />
			)}
			{retentionGate.dialog}
			{aiImageConsentGate.dialog}
		</div>
	);
};
