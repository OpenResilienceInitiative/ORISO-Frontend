import { offersCaseHandoverIn } from '../session/caseHandoverHelpers';
import {
	useConversationFeatureSettings,
	useConversationFeatureSettingsSettled
} from '../../hooks/useConversationFeatureSettings';
import {
	getSessionMenuAgency,
	getSessionMenuLegalDepartment
} from './sessionMenuAgency';
import { createPortal } from 'react-dom';
import { MenuBackdrop } from '../chatMenuDropdown/MenuBackdrop';
import { useChatMenuPosition } from '../chatMenuDropdown/useChatMenuPosition';
import * as React from 'react';
import {
	MouseEventHandler,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState
} from 'react';
import { generatePath, Link, Navigate, useNavigate } from 'react-router-dom';
import {
	AUTHORITIES,
	hasUserAuthority,
	SessionTypeContext,
	useConsultingType,
	UserDataContext,
	ActiveSessionContext,
	SessionsDataContext,
	REMOVE_SESSIONS,
	NotificationsContext,
	NOTIFICATION_TYPE_WARNING
} from '../../globalState';
import { STATUS_REJECTED } from '../../globalState/interfaces/SessionsDataInterface';
import type { TopicSessionInterface } from '../../globalState/interfaces';
import { startRoomCall } from '../call/startRoomCall';
import { StartCallRequest, type CallKind } from '../call/startCallIntent';
import { callRoomName } from '../call/callRoomName';
import {
	canAskerSeeCallInfo,
	hasAssignedCounsellor
} from '../call/askerCallInfo/askerCallInfo';
import { AskerCallInfo } from '../call/askerCallInfo/AskerCallInfoDialog';
import { focusChatComposer } from '../call/askerCallInfo/focusChatComposer';
import { mediumOfCall } from '../call/askerCallInfo/askerSelfBooking';
import type { SelfBookingMedium } from '../../api/apiSessionAppointments';
import { useAppointmentNotice } from '../sessionsList/timeline/useAppointmentNotice';
import { notifyAppointmentsChanged } from '../sessionsList/timeline/conversationAppointments';
import { useAppConfig } from '../../hooks/useAppConfig';
import { resolveCallFeatureGates } from '../call/callFeatureGates';
import {
	AudioCallHeaderIcon,
	VideoCallHeaderIcon
} from '../call/CallHeaderIcons';
import {
	SESSION_LIST_TAB,
	SESSION_LIST_TAB_ARCHIVE,
	SESSION_LIST_TYPES
} from '../session/sessionHelpers';
import { archiveSession, endsChatForGuest } from '../session/archiveSession';
import { getModality, Modality } from '../session/getModality';
import {
	isFinishedLiveChat,
	isReadOnlyLiveChat
} from '../sessionsList/finishedLiveChat';
import { Overlay, OVERLAY_FUNCTIONS } from '../overlay/Overlay';
import {
	ARCHIVE_RUNNING_LIVE_CHAT,
	archiveLiveChatConfirmOverlayItem,
	archiveSessionSuccessOverlayItem,
	endTopicDuplicateConfirmOverlayItem,
	endTopicDuplicateErrorOverlayItem,
	groupChatErrorOverlayItem,
	leaveGroupChatSecurityOverlayItem,
	leaveGroupChatSuccessOverlayItem,
	stopGroupChatSuccessOverlayItem,
	SWITCH_OFF_TEAM_CHAT,
	teamChatSwitchOffConfirmOverlayItem
} from './sessionMenuHelpers';
import { apiPutDearchive, apiPutGroupChat, GROUP_CHAT_API } from '../../api';
import { logoutAndForgetDevice } from '../logout/logout';
import { mobileListView } from '../app/navigationHandler';
import {
	canDeleteCircle,
	canEditGroupChatSettings,
	canModerateGroupChat
} from '../groupChat/groupChatHelpers';
import {
	stopGroupChat,
	stopGroupChatConfirmation
} from '../groupChat/groupChatStop';
import { ReactComponent as LeaveChatIcon } from '../../resources/img/icons/out.svg';
import { ReactComponent as GroupChatInfoIcon } from '../../resources/img/icons/i.svg';
import { ReactComponent as StopGroupChatIcon } from '../../resources/img/icons/x.svg';
import { ReactComponent as EditGroupChatIcon } from '../../resources/img/icons/gear.svg';
import { ReactComponent as MenuVerticalIcon } from '../../resources/img/icons/stack-vertical.svg';
import { ReactComponent as ArchiveIcon } from '../../resources/img/icons/inbox_outline_400_24px.svg';
import { ReactComponent as AdviceRequestIcon } from '../../resources/img/icons/persons-two.svg';
import { ReactComponent as NotificationSettingsIcon } from '../../resources/img/icons/notification_settings.svg';
import { ReactComponent as ProfileIcon } from '../../resources/img/icons/profil_outline_400_24px.svg';
import { ReactComponent as MenuVideoCallIcon } from '../../resources/img/icons/modality-video.svg';
import { ReactComponent as MenuAudioCallIcon } from '../../resources/img/icons/timeline-add-call.svg';
import { NotificationConfigDialog } from '../profile/NotificationSettings/NotificationConfigDialog';
import { notificationRoleFor } from '../profile/NotificationSettings/notificationRole';
import { useNotificationSettings } from '../../hooks/useNotificationSettings';
import { getLegalLinkKind } from '../legalLinks/useLegalLinkContent';
import '../sessionHeader/sessionHeader.styles';
import './sessionMenu.styles';
import { Button, BUTTON_TYPES, ButtonItem } from '../button/Button';
import { useSearchParam } from '../../hooks/useSearchParams';
import { useTranslation } from 'react-i18next';
import { ReactComponent as CreateAppointmentIcon } from '../../resources/img/icons/calendar-plus.svg';
import { ReactComponent as KeepAccountIcon } from '../../resources/img/icons/add-shield.svg';
import { ReactComponent as AiImageConsentIcon } from '../../resources/img/icons/ai-image-check.svg';
import { useMediaAiScan } from '../../hooks/useMediaAiScan';
import { useAiImageConsentsMenuEntry } from '../aiImageConsent/useAiImageConsentsMenuEntry';
import { useKeepAccountDialog } from '../temporaryAccount/KeepAccountEntry';
import { ReactComponent as SendNewLinkIcon } from '../../resources/img/icons/url.svg';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { useMatrixRoomUsers } from '../../hooks/useMatrixRoomUsers';
import LegalLinks from '../legalLinks/LegalLinks';
import { LegalLinkModal } from '../legalLinks/LegalLinkModal';
import {
	ChatMenuDropdown,
	ChatMenuDropdownDivider,
	ChatMenuDropdownFooter,
	ChatMenuDropdownFooterLink,
	ChatMenuDropdownFooterSeparator,
	ChatMenuDropdownHeader,
	ChatMenuDropdownLabelledSection,
	ChatMenuDropdownItemContent as SessionMenuItemContent
} from '../chatMenuDropdown/ChatMenuDropdown';
import {
	ContactSheetRequest,
	useContactSheetRequest
} from '../sessionHeader/ContactSheetRequest';
import { sessionMenuOwnsCallControls } from './callControlOwnership';
import { usePracticeActive } from '../../practice';
import { useSessionTenantSettings } from '../../hooks/useSessionTenantSettings';
import { hasEmailSettingsPanel } from '../profile/EmailNotifications/emailNotificationAccess';
import { useTenant } from '../../globalState/provider/TenantProvider';
import { useSupervisionPanel } from '../supervisionPanel/SupervisionPanelContext';
import {
	type ChatMenuShortcutId,
	ariaChatMenuShortcut,
	formatChatMenuShortcut
} from '../../features/keyboard-shortcuts/chatMenu/chatMenuShortcuts';
import {
	ChatMenuShortcutBinder,
	type ChatMenuShortcutHandlers,
	useChatMenuPlatform,
	useChatMenuShortcutsAvailable
} from '../../features/keyboard-shortcuts/chatMenu/useChatMenuShortcuts';
import { ReactComponent as SupervisionIcon } from '../../resources/img/icons/supervision_nocirc_400_24px.svg';
import { ReactComponent as TeamChatIcon } from '../../resources/img/icons/team-chat-3p.svg';
import { ReactComponent as RecommendIcon } from '../../resources/img/icons/arrow-forward.svg';
import { ReactComponent as EndDuplicateIcon } from '../../resources/img/icons/close-circle.svg';
import { apiPutEndTopicDuplicate } from '../../api/apiFurtherCounselling';
import { FETCH_ERRORS } from '../../api/fetchData';
import {
	isGuestAccessExpired,
	pendingDeletionOf
} from '../sessionDeletion/pendingDeletion';
import {
	RestoreRefusal,
	restoreRefusalOf
} from '../sessionDeletion/restoreRefusal';
import { RestoreRefusedDialog } from '../sessionDeletion/RestoreRefusedDialog';
import { DeleteChatDialog } from '../sessionDeletion/DeleteChatDialog';
import {
	chatKey,
	runningChatDeletion,
	startChatDeletion,
	startCircleDeletion
} from '../sessionDeletion/runningChatDeletions';
import { useSeekerDeletionWindows } from '../sessionDeletion/useDeletionWindows';
import { ReactComponent as DeleteChatIcon } from '../../resources/img/icons/trash.svg';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

import {
	canEndTopicDuplicate,
	canRecommendFurtherCounselling
} from '../furtherCounselling/furtherCounsellingRules';
import { RecommendFurtherCounsellingDialog } from '../furtherCounselling/RecommendFurtherCounsellingDialog';
import { ReactComponent as HandoverIcon } from '../../resources/img/icons/case_handover_400_24px.svg';
import { useCaseHandoverOffer } from '../caseHandover/useCaseHandoverOffer';
import { CaseHandoverOffer } from '../caseHandover/CaseHandoverOffer';
import { useRecommendAllowedInModality } from '../furtherCounselling/useRecommendAllowedInModality';
import { getGroupChatInfoLink } from '../groupChat/groupChatInfoLink';
import { AddonSessionMenuItems } from '../../addons/AddonSessionMenuItems';
import { useAddonSessionActionsBadge } from '../../addons/AddonSessionActions';
import { useOwnTemporaryAccount } from '../temporaryAccount/temporaryAccountStore';
import { isLiveChatGuest } from '../../utils/liveChatGuest';
import { emitTourEvent } from '../productTour/tourEvents';
import { GROUP_CIRCLE_STOP_DIALOG_LEFT } from '../productTour/tours/groupCircleTour';
import { anonymousEndChatLabelKey } from './anonymousEndChatLabel';

// FE#2974: the same failure twice replaces the first pop-up.
const DELETE_CHAT_FAILED_ID = 'session-delete-chat-failed';

export interface SessionMenuProps {
	hasUserInitiatedStopOrLeaveRequest: React.MutableRefObject<boolean>;
	isAskerInfoAvailable: boolean;
	isJoinGroupChatView?: boolean;
	bannedUsers?: string[];
	isSupervisor?: boolean;
	showMobileEndAnonymousChatAction?: boolean;
	/** Counsellor: "Chat beenden"; guest: "Konto löschen" (3 Dec 2026). */
	endAnonymousChatAsCounsellor?: boolean;
	onMobileEndAnonymousChatAction?: () => void;
	mobileEndAnonymousChatDisabled?: boolean;
	/**
	 * D8 (Frank, 05.09.2026): the audio/video call buttons leave the header
	 * row and become rows of this menu (phone: the title needs the width).
	 * Off by default — B2 sets it from the viewport (`untilL`).
	 */
	callsInMenu?: boolean;
	/**
	 * The counsellor's add-on header actions become rows of this menu where
	 * the header is compact (phone, narrow pane); their badges add up on ⋮.
	 */
	addonActionsInMenu?: boolean;
	/**
	 * FE#1960: opens the 1:1 appointment dialog. Set only while the
	 * counsellor may create one here and the backend can store it.
	 */
	onCreateAppointment?: () => void;
	/** Opens the existing team conversation when available to this viewer. */
	onOpenTeamChat?: () => void;
	teamChatUnreadCount?: number;
	/**
	 * FE#2491: switches the team chat of an open enquiry on (none or
	 * switched off). Set only while it is not on — like supervision, the
	 * switch lives here in "Weitere Funktionen".
	 */
	onSwitchTeamChatOn?: () => void;
	/** FE#2491: switches it off (after a confirmation). Set only while on. */
	onSwitchTeamChatOff?: () => Promise<void> | void;
	/** The team-chat switch in flight; its row is disabled meanwhile. */
	teamChatToggling?: 'on' | 'off' | null;
	/** #2976: the case's side rooms this viewer writes in, for their consents. */
	sideRoomIds?: { supervision?: string; team?: string };
	/**
	 * #2252: "Neuen Link senden" for an expired Direkteinladung of this
	 * conversation. Set only while there is one.
	 */
	onSendNewLink?: () => void;
	contactSheet?: React.ComponentProps<typeof ContactSheetRequest>;
	/**
	 * Desktop keyboard shortcuts with their hints in the rows. Detected from
	 * the viewport (wide, fine pointer) unless set — stories and tests pin it.
	 */
	keyboardShortcuts?: boolean;
}

// #1262 — backend advice-request APIs are not ready (US#1034). Until they
// are, the owner-only "Rat einholen" row is hidden in this menu, not greyed
// out (Frank, 2 Dec 2026, Variant A).
const ADVICE_REQUEST_ENABLED = false;

/** Card width while rows show keyboard shortcuts (default card: 301). */
const MENU_WIDTH_WITH_KEYS = 384;

/** The call controls by kind: header buttons and their menu rows. */
const CALL_HEADER_BUTTON: Record<CallKind, string> = {
	video: 'session-header-start-video-call',
	audio: 'session-header-start-call'
};
const CALL_MENU_ROW: Record<CallKind, string> = {
	video: 'session-menu-start-video-call',
	audio: 'session-menu-start-call'
};

/** Arrow-key targets: focusable rows, minus those inside a hidden section. */
const focusableMenuRows = (menu: HTMLElement) =>
	Array.from(
		menu.querySelectorAll<HTMLElement>(
			'a[href], button:not(:disabled), [tabindex="0"]'
		)
	).filter((row) => !row.closest('[hidden]'));

export const SessionMenu = (props: SessionMenuProps) => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const teamUnreadCount = props.onOpenTeamChat
		? Math.max(0, props.teamChatUnreadCount ?? 0)
		: 0;
	const teamUnreadLabel =
		teamUnreadCount > 0
			? `${translate('enquiry.teamDiscussion.open')}: ${translate('supervision.panel.unread', { count: teamUnreadCount })}`
			: '';
	const addonBadge = useAddonSessionActionsBadge(
		Boolean(props.addonActionsInMenu)
	);
	const menuLabel = [
		translate('app.menu'),
		teamUnreadLabel,
		...addonBadge.labels
	]
		.filter(Boolean)
		.join(', ');
	const menuBadgeCount = teamUnreadCount + addonBadge.count;

	const legalLinks = useContext(LegalLinksContext);

	const { userData } = useContext(UserDataContext);
	const { type, path: listPath } = useContext(SessionTypeContext);

	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext);
	const consultingType = useConsultingType(activeSession.item.consultingType);
	const {
		settings: currentTenantSettings,
		isLoading: isLoadingTenantSettings
	} = useSessionTenantSettings(activeSession.item?.id);
	const effectiveFeatures = useConversationFeatureSettings(
		currentTenantSettings
	);
	const { dispatch: sessionsDispatch, sessions: sessionList } =
		useContext(SessionsDataContext);
	// WP-B2: the supervision parallel panel; null outside a session view.
	const supervisionPanel = useSupervisionPanel();
	// Practice: no calls, no booking (they would start real network traffic).
	const isPracticing = usePracticeActive();
	const isRejectedCase =
		Number(activeSession.item?.status) === STATUS_REJECTED;

	const [overlayItem, setOverlayItem] = useState(null);
	const [flyoutOpen, setFlyoutOpen] = useState(null);
	// Held here, above the menu rows, so reopening the menu keeps a
	// contact-sheet request in flight and its result.
	const contactSheetState = useContactSheetRequest(
		props.contactSheet?.sessionId,
		props.contactSheet?.email
	);
	const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
	const menuRef = useRef<HTMLDivElement>(null);
	/*
	 * FE#1050: the calendar or the overview asked for this conversation's
	 * video or audio call, but the click's gesture ran out on the way: the
	 * own button of that kind is focused and marked instead, one click
	 * starts.
	 */
	const [offeredCall, setOfferedCall] = useState<CallKind | null>(null);
	const [askerCallInfoOpen, setAskerCallInfoOpen] = useState(false);
	/* FE#1050: what the asker clicked — "Termin anfragen" books that medium. */
	const [askerCallMedium, setAskerCallMedium] =
		useState<SelfBookingMedium>('VIDEO');
	const sendAppointmentNotice = useAppointmentNotice();
	const closeMenu = useCallback(() => {
		setFlyoutOpen(false);
		setOfferedCall(null);
		menuTriggerRef.current?.focus();
	}, []);
	// Desktop shortcut hints (Frank, 2 Dec 2026) need a wider card, or the
	// titles break mid-word beside "Alt+Shift+V".
	const shortcutsOn = useChatMenuShortcutsAvailable(props.keyboardShortcuts);
	const menuPosition = useChatMenuPosition({
		open: Boolean(flyoutOpen),
		anchorRef: menuTriggerRef,
		menuRef,
		width: shortcutsOn ? MENU_WIDTH_WITH_KEYS : undefined
	});
	const wrapperRef = useRef<HTMLDivElement>(null);
	const featuresSettled = useConversationFeatureSettingsSettled();
	const notifications = useContext(NotificationsContext);
	useEffect(() => {
		if (!offeredCall || props.callsInMenu) return;
		wrapperRef.current
			?.querySelector<HTMLElement>(
				`[data-cy="${CALL_HEADER_BUTTON[offeredCall]}"]`
			)
			?.focus();
	}, [offeredCall, props.callsInMenu]);
	useEffect(() => {
		if (!flyoutOpen) return;
		const closeIfTriggerHidden = () => {
			// Desktop and mobile use separate triggers. A breakpoint change
			// can hide the anchor, so close instead of positioning at its zero rect.
			if (menuTriggerRef.current?.getClientRects().length === 0) {
				closeMenu();
			}
		};
		window.addEventListener('resize', closeIfTriggerHidden);
		return () => window.removeEventListener('resize', closeIfTriggerHidden);
	}, [flyoutOpen, closeMenu]);
	const handleOpenGroupChatInfo = () => {
		closeMenu();
		// The dialog restores focus here after closing, rather than to its
		// now-hidden menu item. Remember the actual desktop/mobile trigger.
		menuTriggerRef.current?.focus();
	};
	// #576 harmonised model: quick access to the notification config from the
	// conversation menu — same component as in the profile settings, wrapped
	// in the dialog so the user is NOT thrown out of the current room.
	const [notifConfigOpen, setNotifConfigOpen] = useState(false);
	/* UserService#1662: a guest without an account can keep it from here. */
	const keepAccount = useKeepAccountDialog();
	/* #2976: "Einwilligungen" holds the AI image check consent of each room
	   of this conversation; offered only where the check is on for its chat
	   type. The room's type counts, not the viewer's role: a supervisor
	   reads the client chat under the client chat's switch. */
	const mainAiScan = useMediaAiScan(
		currentTenantSettings,
		activeSession.isGroup
			? 'group'
			: getModality(activeSession) === Modality.LIVE_CHAT
				? 'anonymous'
				: 'oneOnOne'
	).state;
	const supervisionAiScan = useMediaAiScan(
		currentTenantSettings,
		'supervision'
	).state;
	const teamAiScan = useMediaAiScan(currentTenantSettings, 'team').state;
	const holdsAiConsent = (state: string) =>
		state === 'on' || state === 'unavailable';
	const aiImageConsents = useAiImageConsentsMenuEntry([
		{
			roomId: activeSession.item?.matrixRoomId ?? undefined,
			active: holdsAiConsent(mainAiScan),
			label: translate('chatStage.switcher.mainChat'),
			isMain: true
		},
		{
			roomId: props.sideRoomIds?.supervision,
			active: holdsAiConsent(supervisionAiScan),
			label: translate('chatStage.menu.supervisionChat')
		},
		{
			roomId: props.sideRoomIds?.team,
			active: holdsAiConsent(teamAiScan),
			label: translate('chatStage.menu.teamChat')
		}
	]);
	const { settings: notifSettings, updateSettings: updateNotifSettings } =
		useNotificationSettings();
	const appConfig = useAppConfig();
	const notificationRole = notificationRoleFor(userData);
	// Never link to an e-mail panel the Admin permissions hide (#1979). Read
	// the merged tenant context, like the Settings panel itself: the
	// per-session refresh is a raw partial answer and could disagree.
	const tenant = useTenant();
	const hasEmailSettings = hasEmailSettingsPanel(
		appConfig,
		tenant?.settings,
		notificationRole === 'consultant'
	);
	const [overlayActive, setOverlayActive] = useState(false);
	const [legalModal, setLegalModal] = useState<{
		title: string;
		url: string;
	} | null>(null);
	const [redirectToSessionsList, setRedirectToSessionsList] = useState(false);
	const [isRequestInProgress, setIsRequestInProgress] = useState(false);

	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const getSessionListTab = () =>
		`${sessionListTab ? `?sessionListTab=${sessionListTab}` : ''}`;

	const isSessionOwner =
		Boolean(activeSession.consultant?.id) &&
		String(activeSession.consultant.id) === String(userData.userId);
	// FE#1876: the recommend item shares this audience (furtherCounsellingRules).
	const showRequestAdvice = canRecommendFurtherCounselling({
		isRejectedCase,
		isSessionOwner,
		isConsultant: !!hasUserAuthority(
			AUTHORITIES.CONSULTANT_DEFAULT,
			userData
		),
		isEnquiryList: type === SESSION_LIST_TYPES.ENQUIRY,
		isSession: Boolean(activeSession.isSession),
		isGroup: Boolean(activeSession.isGroup),
		isSupervisor: Boolean(props.isSupervisor)
	});
	// Frank, 23 Dec 2026: nobody is left to answer once the guest access expired.
	const isGuestExpired = isGuestAccessExpired(activeSession);
	// FE#2251: in a live chat only when the counselling centre switched it on.
	const recommendAllowedInModality = useRecommendAllowedInModality();
	// FE#2974, ADR-049 D1/D3: a chat the advice seeker deleted, or whose
	// account they deleted, waits in the archive until it is purged.
	const pendingDeletion = pendingDeletionOf(activeSession);
	const showRecommendFurtherCounselling =
		showRequestAdvice &&
		recommendAllowedInModality &&
		!isGuestExpired &&
		!pendingDeletion;
	const [recommendDialogOpen, setRecommendDialogOpen] = useState(false);
	const [recommendationStatus, setRecommendationStatus] = useState<
		'idle' | 'sent' | 'announced'
	>('idle');
	useEffect(() => {
		// The modal hides its surroundings from assistive technology while open.
		if (recommendDialogOpen || recommendationStatus !== 'sent') return;
		const frame = requestAnimationFrame(() => {
			setRecommendationStatus('announced');
		});
		return () => cancelAnimationFrame(frame);
	}, [recommendDialogOpen, recommendationStatus]);
	// FE#2250: "Beratung übergeben" — same audience as the recommend item,
	// same offer flow (and pending state) as the profile button.
	// FE#2494 *4: not in a Teamberatung case, where there is no handover.
	const showCaseHandover =
		showRequestAdvice &&
		offersCaseHandoverIn(activeSession, userData?.agencies);
	const caseHandover = useCaseHandoverOffer();
	const showEndTopicDuplicate =
		!activeSession.isGroup &&
		Boolean(activeSession.isSession) &&
		canEndTopicDuplicate({
			isAsker: !!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData),
			current: activeSession.item as Parameters<
				typeof canEndTopicDuplicate
			>[0]['current'],
			sessions: Array.isArray(sessionList) ? sessionList : []
		});
	// FE#2974: nobody but the advice seeker brings a deleted chat back, so the
	// counsellor gets neither "Archivieren" nor "Wiederherstellen" for it.
	const showArchiveRow =
		!pendingDeletion &&
		!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		type !== SESSION_LIST_TYPES.ENQUIRY &&
		!isRejectedCase &&
		Boolean(activeSession.isSession) &&
		!props.isSupervisor &&
		// In the archive by itself, read-only (Staging demo, Dec 2026).
		!isFinishedLiveChat(activeSession);

	useEffect(() => {
		if (!flyoutOpen || menuPosition.visibility !== 'visible') return;
		const menu = menuRef.current;
		(
			(offeredCall &&
				menu?.querySelector<HTMLElement>(
					`[data-cy="${CALL_MENU_ROW[offeredCall]}"]`
				)) ||
			(menu ? focusableMenuRows(menu)[0] : undefined)
		)?.focus();
		const outside = (event: MouseEvent) => {
			if (
				!menu?.contains(event.target as Node) &&
				!menuTriggerRef.current?.contains(event.target as Node)
			) {
				event.preventDefault();
				closeMenu();
			}
		};
		const keydown = (event: KeyboardEvent) => {
			if (
				menu?.contains(event.target as Node) &&
				['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)
			) {
				const items = focusableMenuRows(menu);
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

			if (event.key === 'Escape') {
				event.preventDefault();
				closeMenu();
			}
		};
		document.addEventListener('mousedown', outside);
		document.addEventListener('keydown', keydown);
		return () => {
			document.removeEventListener('mousedown', outside);
			document.removeEventListener('keydown', keydown);
		};
	}, [flyoutOpen, menuPosition.visibility, closeMenu, offeredCall]);

	const handleStopGroupChat = () => {
		closeMenu();
		menuTriggerRef.current?.focus();
		setOverlayItem(stopGroupChatConfirmation(activeSession, translate));
		setOverlayActive(true);
	};

	const handleLeaveGroupChat = () => {
		closeMenu();
		menuTriggerRef.current?.focus();
		setOverlayItem(leaveGroupChatSecurityOverlayItem);
		setOverlayActive(true);
	};

	const handleRecommendFurtherCounselling = () => {
		closeMenu();
		setRecommendationStatus('idle');
		setRecommendDialogOpen(true);
	};

	const handleCaseHandover = () => {
		closeMenu();
		caseHandover.handleOpen();
	};

	// FE#2491: the confirmation belongs to the case that opened it.
	const switchOffSessionIdRef = useRef<number | undefined>(undefined);
	const handleSwitchOffTeamChat = () => {
		closeMenu();
		menuTriggerRef.current?.focus();
		switchOffSessionIdRef.current = activeSession?.item?.id;
		setOverlayItem(teamChatSwitchOffConfirmOverlayItem);
		setOverlayActive(true);
	};

	const handleEndTopicDuplicate = () => {
		closeMenu();
		setOverlayItem(endTopicDuplicateConfirmOverlayItem);
		setOverlayActive(true);
	};

	// #3099: the confirmation belongs to the live chat that opened it.
	const archiveSessionIdRef = useRef<number | undefined>(undefined);
	const handleArchiveSession = () => {
		closeMenu();
		menuTriggerRef.current?.focus();
		if (isRequestInProgress) return;
		if (endsChatForGuest(activeSession)) {
			archiveSessionIdRef.current = activeSession.item.id;
			setOverlayItem(archiveLiveChatConfirmOverlayItem);
			setOverlayActive(true);
			return;
		}
		archiveOpenSession();
	};

	// The "archived" confirmation is shown only once the server accepted; a
	// refusal shows the error and leaves the chat where it is.
	const archiveOpenSession = () => {
		setIsRequestInProgress(true);
		const sessionId = activeSession.item.id;
		const sessionGroupId = activeSession.item.matrixRoomId;
		archiveSession(activeSession)
			.then(() => {
				sessionsDispatch({
					type: REMOVE_SESSIONS,
					ids: sessionGroupId ? [sessionGroupId] : [sessionId]
				});
				setOverlayItem(archiveSessionSuccessOverlayItem);
			})
			.catch(() => setOverlayItem(groupChatErrorOverlayItem))
			.finally(() => {
				setOverlayActive(true);
				setIsRequestInProgress(false);
			});
	};

	const [restoreRefusal, setRestoreRefusal] = useState<RestoreRefusal | null>(
		null
	);
	const handleDearchiveSession = () => {
		apiPutDearchive(activeSession.item.id, [
			FETCH_ERRORS.CONFLICT_WITH_RESPONSE,
			FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED
		])
			.then(() => {
				reloadActiveSession();
				// Short timeout to wait for RC events finished
				setTimeout(() => {
					if (window.innerWidth >= 900) {
						navigate(
							`${listPath}/${activeSession.item.matrixRoomId}/${activeSession.item.id}`
						);
					} else {
						mobileListView();
						navigate(listPath);
					}
					closeMenu();
				}, 1000);
			})
			.catch((error) => {
				closeMenu();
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

	const handleOverlayAction = (buttonFunction: string) => {
		if (isRequestInProgress) {
			return null;
		}
		setIsRequestInProgress(true);
		if (buttonFunction === OVERLAY_FUNCTIONS.CLOSE) {
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
		} else if (buttonFunction === OVERLAY_FUNCTIONS.STOP_GROUP_CHAT) {
			// In order to prevent a possible race condition between the user
			// service in case of a successful request, this ref
			// is reset to `false` in the event handler that handles NOTIFY_USER
			// events.
			props.hasUserInitiatedStopOrLeaveRequest.current = true;

			stopGroupChat(activeSession.item)
				.then((removedIds) => {
					if (removedIds) {
						sessionsDispatch({
							type: REMOVE_SESSIONS,
							isGroup: true,
							ids: removedIds
						});
					}
					setOverlayItem(stopGroupChatSuccessOverlayItem);
				})
				.catch(() => {
					setOverlayItem(groupChatErrorOverlayItem);
					props.hasUserInitiatedStopOrLeaveRequest.current = false;
				})
				.finally(() => {
					setIsRequestInProgress(false);
				});
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LEAVE_GROUP_CHAT) {
			// See comment above
			props.hasUserInitiatedStopOrLeaveRequest.current = true;

			apiPutGroupChat(activeSession.item.id, GROUP_CHAT_API.LEAVE)
				.then(() => {
					setOverlayItem(leaveGroupChatSuccessOverlayItem);
				})
				.catch((error) => {
					setOverlayItem(groupChatErrorOverlayItem);
					props.hasUserInitiatedStopOrLeaveRequest.current = false;
				})
				.finally(() => {
					setIsRequestInProgress(false);
				});
		} else if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			// The practice circle tour's last step waits until this dialog
			// is left, so it never opens behind it (FE#2545).
			if (overlayItem === stopGroupChatSuccessOverlayItem) {
				emitTourEvent(GROUP_CIRCLE_STOP_DIALOG_LEFT);
			}
			// A left group must not linger in the list until the next reload (#1923).
			if (overlayItem === leaveGroupChatSuccessOverlayItem) {
				sessionsDispatch({
					type: REMOVE_SESSIONS,
					isGroup: true,
					ids: activeSession.item.matrixRoomId
						? [activeSession.item.matrixRoomId]
						: [activeSession.item.id]
				});
			}
			setRedirectToSessionsList(true);
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LOGOUT) {
			logoutAndForgetDevice();
		} else if (buttonFunction === OVERLAY_FUNCTIONS.ARCHIVE) {
			// The request already succeeded; this only leaves the archived chat.
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
			closeMenu();
			mobileListView();
			navigate(listPath);
		} else if (buttonFunction === ARCHIVE_RUNNING_LIVE_CHAT) {
			// Another chat was opened meanwhile: nobody confirmed that one.
			if (archiveSessionIdRef.current === activeSession.item.id) {
				archiveOpenSession();
				return;
			}
			setOverlayActive(false);
			setOverlayItem(null);
			setIsRequestInProgress(false);
		} else if (buttonFunction === SWITCH_OFF_TEAM_CHAT) {
			// The case changed while the confirmation was open: never switch
			// off the team chat of a case nobody confirmed it for.
			const confirmedForThisCase =
				switchOffSessionIdRef.current === activeSession?.item?.id;
			switchOffSessionIdRef.current = undefined;
			Promise.resolve(
				confirmedForThisCase ? props.onSwitchTeamChatOff?.() : undefined
			).finally(() => {
				setOverlayActive(false);
				setOverlayItem(null);
				setIsRequestInProgress(false);
			});
		} else if (buttonFunction === 'END_TOPIC_DUPLICATE') {
			const sessionId = activeSession.item.id;
			const sessionGroupId = activeSession.item.matrixRoomId;
			apiPutEndTopicDuplicate(sessionId)
				.then(() => {
					setOverlayActive(false);
					setOverlayItem(null);
					sessionsDispatch({
						type: REMOVE_SESSIONS,
						ids: sessionGroupId ? [sessionGroupId] : [sessionId]
					});
					mobileListView();
					// The archive tab exists only for counsellors.
					navigate(listPath);
				})
				.catch(() => {
					setOverlayItem(endTopicDuplicateErrorOverlayItem);
				})
				.finally(() => {
					setIsRequestInProgress(false);
				});
		} else if (buttonFunction === 'GOTO_MANUAL') {
			navigate('/profile/hilfe/videoCall');
		}
	};

	//TODO:
	//enquiries: only RS profil
	//sessions: rs, docu
	//imprint/dataschutz all users all devices

	//dynamicly menut items in flyout:
	//rotate icon to vertical only if EVERY item in flyout
	//list item icons only shown on outside

	const hasMatrixRoom = !!activeSession.item.matrixRoomId;
	const menuAgency = getSessionMenuAgency(activeSession);
	const legalDepartment = getSessionMenuLegalDepartment(activeSession);
	const baseUrl = hasMatrixRoom
		? `${listPath}/:groupId/:id/:subRoute?/:extraPath?${getSessionListTab()}`
		: `${listPath}/session/:id/:subRoute?/:extraPath?${getSessionListTab()}`;

	const groupChatInfoLink = getGroupChatInfoLink(
		listPath,
		activeSession.item.matrixRoomId,
		activeSession.item.id,
		getSessionListTab()
	);
	const editGroupChatSettingsLink = hasMatrixRoom
		? generatePath(baseUrl, {
				groupId: activeSession.item.matrixRoomId,
				id: String(activeSession.item.id),
				subRoute: 'editGroupChat'
			})
		: '';
	const userProfileLink = hasMatrixRoom
		? generatePath(baseUrl, {
				groupId: activeSession.item.matrixRoomId,
				id: String(activeSession.item.id),
				subRoute: 'userProfile'
			})
		: generatePath(baseUrl, {
				id: String(activeSession.item.id),
				subRoute: 'userProfile'
			});

	// Frank, 2 Dec 2026: desktop shortcuts for the menu's daily actions, typed
	// without opening the menu. `ChatMenuShortcutBinder` below binds exactly
	// the rows the menu shows; the platform is read before the redirect so the
	// hook order never changes.
	const shortcutPlatform = useChatMenuPlatform();
	/** Props for a row with a shortcut: its hint and `aria-keyshortcuts`. */
	const keysOf = (id: ChatMenuShortcutId) =>
		shortcutsOn
			? formatChatMenuShortcut(id, shortcutPlatform, {
					alt: translate('sessionMenu.shortcutKeys.alt'),
					shift: translate('sessionMenu.shortcutKeys.shift')
				})
			: undefined;
	const ariaKeysOf = (id: ChatMenuShortcutId) =>
		shortcutsOn ? ariaChatMenuShortcut(id, shortcutPlatform) : undefined;

	/* FE#2287: without free time only a registered asker is pointed to the
	   chat; a temporary (direct-link) or anonymous asker is not. Read before
	   the redirect below so the hook order never changes. */
	const { account: ownTemporaryAccount, status: temporaryAccountStatus } =
		useOwnTemporaryAccount(
			!!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
		);

	// FE#2974: before the early return, so the hook order never changes.
	// FE#2730: the owner of a Gesprächskreis deletes it, whether it runs or not.
	const showDeleteCircleRow =
		!isPracticing && canDeleteCircle(activeSession, userData);
	// The chat the delete dialog was opened for. The menu stays mounted when the
	// open chat changes; the question then goes, so it never hits another chat.
	const [deleteChatKey, setDeleteChatKey] = useState<string | null>(null);
	// The open chat's running deletion, also one started before leaving the chat.
	const [chatDeletion, setChatDeletion] = useState<{
		key: string;
		request: Promise<void>;
	} | null>(null);
	const activeSessionId = activeSession.item?.id;
	const openIsGroup = Boolean(activeSession.isGroup);
	const openChatKey = chatKey(openIsGroup, activeSessionId);
	// FE#2974: asked when a delete dialog opens, so it names today's window.
	const deletionWindows = useSeekerDeletionWindows(
		deleteChatKey === openChatKey
	);
	useEffect(() => {
		setDeleteChatKey((current) =>
			current === openChatKey ? current : null
		);
		const request = runningChatDeletion(openChatKey);
		setChatDeletion(request ? { key: openChatKey, request } : null);
	}, [openChatKey]);
	useEffect(() => {
		if (!chatDeletion || chatDeletion.key !== openChatKey) return;
		// `reloadActiveSession` loads the chat it was made for, so it must not
		// run any more once another chat is open.
		let chatIsOpen = true;
		const finish = () => {
			setDeleteChatKey(null);
			setChatDeletion(null);
		};
		chatDeletion.request.then(
			() => {
				if (!chatIsOpen) return;
				finish();
				// A circle moved to the archive; a chat comes back read-only,
				// with its deletion date and the undo.
				if (openIsGroup) setRedirectToSessionsList(true);
				else reloadActiveSession?.();
			},
			() => {
				if (chatIsOpen) finish();
			}
		);
		return () => {
			chatIsOpen = false;
		};
	}, [chatDeletion, openChatKey, openIsGroup, reloadActiveSession]);

	if (redirectToSessionsList) {
		mobileListView();
		return <Navigate to={listPath + getSessionListTab()} replace />;
	}

	const buttonStartCall: ButtonItem = {
		type: BUTTON_TYPES.SMALL_ICON,
		title: translate('videoCall.button.startCall'),
		smallIconBackgroundColor: 'transparent',
		icon: <AudioCallHeaderIcon />
	};

	const buttonStartVideoCall: ButtonItem = {
		type: BUTTON_TYPES.SMALL_ICON,
		title: translate('videoCall.button.startVideoCall'),
		smallIconBackgroundColor: 'transparent',
		icon: <VideoCallHeaderIcon />
	};

	const isAnonymousChat = getModality(activeSession) === Modality.LIVE_CHAT;
	const showAnonymousMobileMenu = Boolean(
		props.showMobileEndAnonymousChatAction
	);
	// FE#2491: an open enquiry gets "Weitere Funktionen" for its team chat
	// switch, as supervision has it in a case.
	const showTeamChatSwitch =
		Boolean(props.onSwitchTeamChatOn) ||
		Boolean(props.onSwitchTeamChatOff) ||
		Boolean(props.onOpenTeamChat);
	const showSessionMenu =
		!activeSession.isEnquiry ||
		showAnonymousMobileMenu ||
		showTeamChatSwitch ||
		Boolean(props.contactSheet);
	const chatType: 'anonymous' | 'oneOnOne' | 'group' | 'supervision' =
		props.isSupervisor
			? 'supervision'
			: activeSession.isGroup
				? 'group'
				: isAnonymousChat
					? 'anonymous'
					: 'oneOnOne';

	// One gate for every caller: the side room's controls ask the same
	// question with `chatType: 'supervision'` (`call/callFeatureGates.ts`).
	const callGates = resolveCallFeatureGates(effectiveFeatures, chatType);
	const isAudioCallsEnabled = callGates.audio && !isPracticing;
	const isVideoCallsEnabled = callGates.video && !isPracticing;

	// Frank, 11 Dec 2026: an ended or archived live chat is read-only; no
	// call goes into it (side rooms have their own controls).
	const isEndedLiveChat = isReadOnlyLiveChat(activeSession);
	// FE#2974: neither into a chat that waits for its deletion.
	const hasVideoCallFeatures = () =>
		!isRejectedCase &&
		!isEndedLiveChat &&
		!isGuestExpired &&
		!pendingDeletion &&
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		(activeSession.isSession || activeSession.isGroup) && // 🎯 Enable for both 1-on-1 AND group chats
		type !== SESSION_LIST_TYPES.ENQUIRY &&
		consultingType.isVideoCallAllowed;

	// The checks that put the call controls on screen: one place for the
	// buttons, the menu rows and a start request (FE#1050).
	const callControlsShown =
		sessionMenuOwnsCallControls(activeSession.isGroup) &&
		!isLoadingTenantSettings &&
		hasVideoCallFeatures() &&
		!props.isSupervisor;
	const videoCallShown = callControlsShown && isVideoCallsEnabled;
	const audioCallShown = callControlsShown && isAudioCallsEnabled;

	// Only counsellors start calls (Frank, 17 Nov 2026). An advice seeker gets
	// the same buttons, behind the same gates, but they open the next
	// appointment (or the way to ask for one) instead of a call.
	const askerCallInfoShown =
		sessionMenuOwnsCallControls(activeSession.isGroup) &&
		!isLoadingTenantSettings &&
		!pendingDeletion &&
		canAskerSeeCallInfo({
			isAsker: !!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData),
			isConsultant: !!hasUserAuthority(
				AUTHORITIES.CONSULTANT_DEFAULT,
				userData
			),
			isSession: Boolean(activeSession.isSession),
			isGroup: Boolean(activeSession.isGroup),
			isEnquiryList: type === SESSION_LIST_TYPES.ENQUIRY,
			isRejectedCase,
			isSupervisor: Boolean(props.isSupervisor),
			videoCallAllowed: Boolean(consultingType?.isVideoCallAllowed)
		});
	const askerCanWriteLater =
		!ownTemporaryAccount && !isLiveChatGuest(userData);
	// FE#2974, ADR-049 D1/D3: a registered advice seeker deletes one chat.
	// No password: it waits in the archive and can be undone until then.
	// Live-chat guests keep "Konto löschen" (ADR-044); a group chat is
	// deleted by its owner only (FE#2730). Until the lookup answers, nobody
	// knows whether this is a temporary account, so the row waits for it.
	const showDeleteChatRow =
		temporaryAccountStatus === 'ready' &&
		askerCanWriteLater &&
		!!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		Boolean(activeSession.isSession) &&
		!activeSession.isGroup &&
		!activeSession.isEnquiry &&
		!isAnonymousChat &&
		!isRejectedCase &&
		!pendingDeletion &&
		activeSession.item?.id !== undefined;
	const handleDeleteChat = () => {
		if (deleteChatKey !== openChatKey || activeSessionId === undefined)
			return;
		if (runningChatDeletion(openChatKey)) return;
		appSnackbarStack.dismiss(DELETE_CHAT_FAILED_ID);
		const request = startChatDeletion(activeSessionId);
		setChatDeletion({ key: openChatKey, request });
		request.catch(() => {
			// #2322: the app's error pop-up, not a line in the dialog.
			appSnackbarStack.enqueue(
				errorSnackbarEntry({
					id: DELETE_CHAT_FAILED_ID,
					title: translate('sessionDeletion.deleteChat.failedTitle'),
					text: translate('sessionDeletion.deleteChat.failedText'),
					t: translate
				})
			);
		});
	};
	const handleDeleteCircle = () => {
		if (deleteChatKey !== openChatKey || activeSessionId === undefined)
			return;
		if (runningChatDeletion(openChatKey)) return;
		const chatId = activeSessionId;
		const roomId = activeSession.item.matrixRoomId;
		appSnackbarStack.dismiss(DELETE_CHAT_FAILED_ID);
		const request = startCircleDeletion(chatId);
		setChatDeletion({ key: openChatKey, request });
		request.then(
			() =>
				// It moved to the archive: out of this list, whatever is open now.
				sessionsDispatch({
					type: REMOVE_SESSIONS,
					ids: roomId ? [roomId] : [chatId],
					// Without it a number means a session, not a group.
					isGroup: true
				}),
			() =>
				appSnackbarStack.enqueue(
					errorSnackbarEntry({
						id: DELETE_CHAT_FAILED_ID,
						title: translate(
							'sessionDeletion.deleteCircle.failedTitle'
						),
						text: translate(
							'sessionDeletion.deleteChat.failedText'
						),
						t: translate
					})
				)
		);
	};
	const callButtonsShown = callControlsShown || askerCallInfoShown;
	const videoButtonShown = callButtonsShown && isVideoCallsEnabled;
	const audioButtonShown = callButtonsShown && isAudioCallsEnabled;

	const handleStartVideoCall = async (isVideoActivated: boolean = false) => {
		setOfferedCall(null);
		if (
			isRejectedCase ||
			isEndedLiveChat ||
			isGuestExpired ||
			pendingDeletion
		)
			return;
		// The trigger lives in `call/startRoomCall.ts` because the side room needs
		// the same steps against a different Matrix room. One implementation
		// serves both callers.
		await startRoomCall({
			// 1:1 sessions call into `activeSession.rid`; group chats into the
			// group's Matrix room.
			roomId: activeSession.rid || activeSession.item.matrixRoomId,
			isVideo: isVideoActivated,
			// Force 1:1 Matrix WebRTC for non-group sessions so audio calls are
			// not misrouted to Element Call (which always enables video).
			isGroup: activeSession.isGroup ? true : false,
			// #2170: the call is called what the direct link was called.
			roomName: callRoomName(activeSession.item)
		});
	};

	/** A call button: the counsellor's call, or the advice seeker's information. */
	const handleCallButton = (isVideoActivated: boolean) => {
		if (askerCallInfoShown) {
			setOfferedCall(null);
			setAskerCallMedium(mediumOfCall(isVideoActivated));
			setAskerCallInfoOpen(true);
			return;
		}
		handleStartVideoCall(isVideoActivated);
	};

	/** Without a live gesture: the own start control, focused and marked. */
	const offerCall = (kind: CallKind) => {
		setOfferedCall(kind);
		if (!props.callsInMenu) return;
		const triggers = Array.from(
			wrapperRef.current?.querySelectorAll<HTMLButtonElement>(
				'.sessionMenu__icon'
			) ?? []
		);
		menuTriggerRef.current =
			triggers.find((trigger) => trigger.getClientRects().length > 0) ??
			triggers[0] ??
			null;
		setFlyoutOpen(true);
	};

	/** A check refuses the call: say so; the conversation stays open. */
	// Frank, 2 Dec 2026: jump in and out — the same row and shortcut open the
	// side panel and, while it is open, close it again.
	const supervisionShown = Boolean(
		supervisionPanel?.visible && supervisionPanel.available
	);
	const supervisionOpen = Boolean(
		supervisionPanel?.isExpanded && supervisionPanel.collapse
	);
	const toggleSupervision = () => {
		if (supervisionOpen) supervisionPanel?.collapse?.();
		else supervisionPanel?.expand();
	};
	const teamChatOpen = Boolean(
		props.onOpenTeamChat &&
			supervisionPanel?.teamExpanded &&
			supervisionPanel.collapse
	);
	const toggleTeamChat = () => {
		if (teamChatOpen) supervisionPanel?.collapse?.();
		else props.onOpenTeamChat?.();
	};
	const archiveShown = showArchiveRow;
	const inArchiveTab = sessionListTab === SESSION_LIST_TAB_ARCHIVE;
	/** A shortcut closes the menu first, as a click on its row does. */
	const closeMenuForShortcut = () => {
		if (flyoutOpen) {
			setFlyoutOpen(false);
			setOfferedCall(null);
		}
	};
	const viaShortcut = (action: () => void) => () => {
		closeMenuForShortcut();
		action();
	};
	const shortcutHandlers: ChatMenuShortcutHandlers = {
		...(videoButtonShown && {
			videoCall: viaShortcut(() => handleCallButton(true))
		}),
		...(audioButtonShown && {
			audioCall: viaShortcut(() => handleCallButton(false))
		}),
		...(supervisionShown && {
			supervision: viaShortcut(toggleSupervision)
		}),
		...(props.onOpenTeamChat && { teamChat: viaShortcut(toggleTeamChat) }),
		...(props.onCreateAppointment && {
			appointment: viaShortcut(() => props.onCreateAppointment?.())
		}),
		...(props.isAskerInfoAvailable && {
			askerProfile: viaShortcut(() => navigate(userProfileLink))
		}),
		...(archiveShown && {
			// A plain handler, not `viaShortcut(...)`: the archive handlers
			// read refs, which the render-time call would flag.
			archive: () => {
				closeMenuForShortcut();
				if (inArchiveTab) handleDearchiveSession();
				else handleArchiveSession();
			}
		})
	};

	const refuseCall = (title: string, text = '') =>
		notifications?.addNotification({
			notificationType: NOTIFICATION_TYPE_WARNING,
			title,
			text,
			closeable: true,
			announce: 'status'
		});

	return (
		<div className="sessionMenu__wrapper" ref={wrapperRef}>
			<ChatMenuShortcutBinder
				handlers={shortcutHandlers}
				enabled={shortcutsOn}
			/>
			{/* Group chats: the group header owns the call buttons and takes the
			    request (GroupCallStartRequest, FE#2482). */}
			{sessionMenuOwnsCallControls(activeSession.isGroup) && (
				<StartCallRequest
					sessionId={activeSession.item?.id}
					settled={!isLoadingTenantSettings && featuresSettled}
					calls={{
						video: {
							allowed: videoCallShown,
							start: () => handleStartVideoCall(true),
							offer: () => offerCall('video'),
							refuse: () =>
								refuseCall(
									translate(
										'videoCall.overlay.unsupported.headline'
									),
									!callGates.video ||
										!consultingType?.isVideoCallAllowed
										? translate(
												'directLink.entry.callsDisabled'
											)
										: ''
								)
						},
						audio: {
							allowed: audioCallShown,
							start: () => handleStartVideoCall(false),
							offer: () => offerCall('audio'),
							refuse: () =>
								refuseCall(
									translate('directLink.entry.callsDisabled')
								)
						}
					}}
				/>
			)}
			{askerCallInfoShown && (
				<AskerCallInfo
					sessionId={activeSession.item.id}
					open={askerCallInfoOpen}
					medium={askerCallMedium}
					/* B1: no free times before a counsellor took the enquiry. */
					counsellorAssigned={hasAssignedCounsellor(
						activeSession.consultant
					)}
					onClose={() => setAskerCallInfoOpen(false)}
					onBooked={(appointment) => {
						notifyAppointmentsChanged();
						/* The counsellor learns of it as the asker learns of
						   a counsellor's appointment: a line in the chat. */
						void sendAppointmentNotice({
							/* FE#2287: a request waits for the counsellor. */
							kind:
								appointment.status === 'REQUESTED'
									? 'requested'
									: 'created',
							start: new Date(appointment.startTime),
							end: new Date(appointment.endTime),
							sessionId: activeSession.item.id,
							matrixRoomId: activeSession.item.matrixRoomId
						});
					}}
					onRequestTime={
						askerCanWriteLater
							? () => {
									setAskerCallInfoOpen(false);
									// After the dialog has handed focus back to its trigger.
									window.setTimeout(focusChatComposer, 0);
								}
							: undefined
					}
				/>
			)}
			<MenuBackdrop
				open={Boolean(flyoutOpen) && !legalModal}
				onClose={() => {
					closeMenu();
					menuTriggerRef.current?.focus();
				}}
			/>
			{callButtonsShown &&
				!props.callsInMenu &&
				(isAudioCallsEnabled || isVideoCallsEnabled) && (
					<div
						className="sessionMenu__videoCallButtons"
						data-cy="session-header-video-call-buttons"
						onBlur={() => setOfferedCall(null)}
					>
						{videoButtonShown && (
							<Button
								buttonHandle={() => handleCallButton(true)}
								item={buttonStartVideoCall}
								testingAttribute={CALL_HEADER_BUTTON.video}
								tourTarget="session-video-call-button"
								className={
									offeredCall === 'video'
										? 'sessionMenu__callOffer'
										: undefined
								}
							/>
						)}
						{audioButtonShown && (
							<Button
								buttonHandle={() => handleCallButton(false)}
								item={buttonStartCall}
								testingAttribute={CALL_HEADER_BUTTON.audio}
								className={
									offeredCall === 'audio'
										? 'sessionMenu__callOffer'
										: undefined
								}
							/>
						)}
					</div>
				)}

			{showSessionMenu && (
				<>
					<button
						type="button"
						// The practice tours point at ⋮ (its flyout cannot be
						// pointed at). Desktop trigger only: practice runs from
						// the large layout, where the mobile one is hidden.
						id="iconH"
						data-tour-target="session-menu-button"
						onClick={(event) => {
							menuTriggerRef.current = event.currentTarget;
							setFlyoutOpen(!flyoutOpen);
						}}
						className="sessionMenu__icon sessionMenu__icon--desktop"
						aria-expanded={Boolean(flyoutOpen)}
						aria-controls="flyout"
						aria-label={menuLabel}
					>
						<MenuVerticalIcon
							title={translate('app.menu')}
							aria-hidden="true"
						/>
						{menuBadgeCount > 0 && (
							<span
								className="sessionMenu__teamUnread"
								aria-hidden="true"
								data-cy="session-menu-badge"
							>
								{menuBadgeCount > 99 ? '99+' : menuBadgeCount}
							</span>
						)}
					</button>
					<button
						type="button"
						id="iconV"
						onClick={(event) => {
							menuTriggerRef.current = event.currentTarget;
							setFlyoutOpen(!flyoutOpen);
						}}
						className="sessionMenu__icon sessionMenu__icon--mobile"
						aria-expanded={Boolean(flyoutOpen)}
						aria-controls="flyout"
						aria-label={menuLabel}
					>
						<MenuVerticalIcon
							title={translate('app.menu')}
							aria-hidden="true"
						/>
						{menuBadgeCount > 0 && (
							<span
								className="sessionMenu__teamUnread"
								aria-hidden="true"
								data-cy="session-menu-badge"
							>
								{menuBadgeCount > 99 ? '99+' : menuBadgeCount}
							</span>
						)}
					</button>

					{/* Escape the header stacking context so the menu remains above its backdrop. */}
					{createPortal(
						<ChatMenuDropdown
							id="flyout"
							ref={menuRef}
							className={`sessionMenu__content${
								flyoutOpen ? ' sessionMenu__content--open' : ''
							}`}
							style={{
								...menuPosition,
								...(legalModal ? { display: 'none' } : {})
							}}
							onKeyDown={(event) => {
								if (event.key === 'Escape') {
									closeMenu();
									menuTriggerRef.current?.focus();
								}
							}}
							ariaLabel={translate(
								'groupChat.info.settings.headline'
							)}
						>
							<ChatMenuDropdownHeader
								subtitle={
									activeSession.isGroup && menuAgency?.name
										? translate(
												'groupChat.info.settings.agencyLine',
												{ name: menuAgency.name }
											)
										: translate(
												'groupChat.info.settings.subtitle'
											)
								}
								title={translate(
									'groupChat.info.settings.headline'
								)}
							/>
							<ChatMenuDropdownDivider />
							{/* Frank, 2 Dec 2026 (Variant A): one flat list in three named
							    sections, no foldable groups. A section and its label show
							    only while at least one of its rows renders; Datenschutz and
							    Impressum are a quiet footer line below the card's rows. */}
							{/* Frank, 2 Dec 2026: Supervision and the Teamberatung come first —
							    a counsellor jumps in and out of them all day, above all on
							    the phone. One section; on the phone the header's "+" opens the
							    supervisor dialog (Frank, 2 Dec 2026: no second row here). */}
							<ChatMenuDropdownLabelledSection
								label={translate('sessionMenu.section.support')}
								data-cy="session-menu-section-support"
							>
								{/* Frank, 2 Dec 2026 (Variant A): omit unavailable Supervision
							    in this menu. See ADR-023 for action and info marks and FE#781
							    for how unavailable actions are handled in the list menu. */}
								{supervisionShown && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											toggleSupervision();
										}}
										aria-keyshortcuts={ariaKeysOf(
											'supervision'
										)}
										data-cy="session-menu-supervision-panel"
										// #2228: the hover hint names the channel
										// as the feedback chat with the supervisor.
										title={translate(
											'supervision.panel.menuHint'
										)}
									>
										<SessionMenuItemContent
											icon={
												<SupervisionIcon data-icon-id="ui-icon:supervision-nocirc:400" />
											}
											title={translate(
												supervisionOpen
													? 'supervision.panel.close'
													: 'supervision.panel.title'
											)}
											shortcut={
												supervisionPanel &&
												supervisionPanel.unreadCount > 0
													? supervisionPanel.unreadCount
													: undefined
											}
											keys={keysOf('supervision')}
										/>
									</button>
								)}

								{props.onOpenTeamChat && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											toggleTeamChat();
										}}
										aria-label={
											teamUnreadLabel || undefined
										}
										aria-keyshortcuts={ariaKeysOf(
											'teamChat'
										)}
										data-cy="session-menu-team-chat"
									>
										<SessionMenuItemContent
											icon={<TeamChatIcon />}
											title={translate(
												teamChatOpen
													? 'sessionMenu.closeTeamChat'
													: 'enquiry.teamDiscussion.open'
											)}
											shortcut={
												teamUnreadCount > 0
													? teamUnreadCount
													: undefined
											}
											keys={keysOf('teamChat')}
										/>
									</button>
								)}

								{props.onSwitchTeamChatOn && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										disabled={
											props.teamChatToggling === 'on'
										}
										onClick={() => {
											closeMenu();
											props.onSwitchTeamChatOn?.();
										}}
										data-cy="session-menu-team-chat-on"
										title={translate(
											'teamDiscussion.switchOn.menuHint'
										)}
									>
										<SessionMenuItemContent
											icon={<TeamChatIcon />}
											title={translate(
												'teamDiscussion.switchOn.menu'
											)}
											disabled={
												props.teamChatToggling === 'on'
											}
										/>
									</button>
								)}

								{props.onSwitchTeamChatOff && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										disabled={
											props.teamChatToggling === 'off'
										}
										onClick={handleSwitchOffTeamChat}
										data-cy="session-menu-team-chat-off"
										title={translate(
											'teamDiscussion.switchOff.menuHint'
										)}
									>
										<SessionMenuItemContent
											icon={<TeamChatIcon />}
											title={translate(
												'teamDiscussion.switchOff.menu'
											)}
											disabled={
												props.teamChatToggling === 'off'
											}
										/>
									</button>
								)}
							</ChatMenuDropdownLabelledSection>

							<ChatMenuDropdownLabelledSection
								label={translate(
									'sessionMenu.section.withPerson'
								)}
								data-cy="session-menu-section-person"
							>
								{/* D8 (05.09.2026): with `callsInMenu` the call buttons
							    are rows of this menu instead of header buttons —
							    the organism's rows (icon · title), same handlers
							    as the buttons, same feature gates. */}
								{props.callsInMenu && callButtonsShown && (
									<>
										{/* Review v10: real controls — native buttons
										    (role button, keyboard by default) inside the
										    organism's `role="dialog"` card; the visible
										    title is the accessible name. A `menuitem`
										    role needs the organism's container to be a
										    `role="menu"` — that is the organism-wide
										    keyboard ticket, not this row. */}
										{videoButtonShown && (
											<button
												type="button"
												className={`sessionMenu__item chatMenuDropdown__item${
													offeredCall === 'video'
														? ' sessionMenu__callOffer'
														: ''
												}`}
												onClick={() => {
													closeMenu();
													handleCallButton(true);
												}}
												aria-keyshortcuts={ariaKeysOf(
													'videoCall'
												)}
												data-cy={CALL_MENU_ROW.video}
											>
												<SessionMenuItemContent
													icon={
														<MenuVideoCallIcon data-icon-id="ui-icon:modality-video:base" />
													}
													title={translate(
														'videoCall.button.startVideoCall'
													)}
													keys={keysOf('videoCall')}
												/>
											</button>
										)}
										{audioButtonShown && (
											<button
												type="button"
												className={`sessionMenu__item chatMenuDropdown__item${
													offeredCall === 'audio'
														? ' sessionMenu__callOffer'
														: ''
												}`}
												onClick={() => {
													closeMenu();
													handleCallButton(false);
												}}
												aria-keyshortcuts={ariaKeysOf(
													'audioCall'
												)}
												data-cy={CALL_MENU_ROW.audio}
											>
												<SessionMenuItemContent
													icon={
														<MenuAudioCallIcon data-icon-id="ui-icon:timeline-add-call:base" />
													}
													title={translate(
														'videoCall.button.startCall'
													)}
													keys={keysOf('audioCall')}
												/>
											</button>
										)}
									</>
								)}

								{props.onCreateAppointment && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											props.onCreateAppointment?.();
										}}
										aria-keyshortcuts={ariaKeysOf(
											'appointment'
										)}
										data-cy="session-menu-create-appointment"
									>
										<SessionMenuItemContent
											icon={
												<CreateAppointmentIcon data-icon-id="ui-icon:calendar-plus:base" />
											}
											title={translate(
												'sessionList.timeline.appointment.create'
											)}
											keys={keysOf('appointment')}
										/>
									</button>
								)}

								{props.isAskerInfoAvailable && (
									<Link
										className="sessionMenu__item chatMenuDropdown__item"
										to={userProfileLink}
										aria-keyshortcuts={ariaKeysOf(
											'askerProfile'
										)}
									>
										<SessionMenuItemContent
											icon={
												<ProfileIcon data-icon-id="sidebar-icon:profil:outline" />
											}
											title={translate(
												'chatFlyout.askerProfil'
											)}
											keys={keysOf('askerProfile')}
										/>
									</Link>
								)}

								{props.addonActionsInMenu && (
									<AddonSessionMenuItems
										slot="consultant.session"
										onSelect={closeMenu}
									/>
								)}

								{!activeSession.isGroup && (
									<AddonSessionMenuItems
										onSelect={closeMenu}
									/>
								)}

								{keepAccount.available && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											keepAccount.openDialog();
										}}
										data-cy="session-menu-keep-account"
									>
										<SessionMenuItemContent
											icon={
												<KeepAccountIcon data-icon-id="ui-icon:add-shield:base" />
											}
											title={translate(
												'guestAccountMode.keep.action'
											)}
										/>
									</button>
								)}

								{aiImageConsents.available && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											aiImageConsents.openDialog();
										}}
										data-cy="session-menu-consents"
									>
										<SessionMenuItemContent
											icon={
												<AiImageConsentIcon data-icon-id="ui-icon:ai-image-check:base" />
											}
											title={translate(
												'aiImageConsent.menu'
											)}
										/>
									</button>
								)}

								{props.onSendNewLink && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											props.onSendNewLink?.();
										}}
										data-cy="session-menu-send-new-link"
									>
										<SessionMenuItemContent
											icon={
												<SendNewLinkIcon data-icon-id="ui-icon:url:base" />
											}
											title={translate(
												'directInvitation.conversation.sendNewLink'
											)}
										/>
									</button>
								)}

								{props.showMobileEndAnonymousChatAction && (
									<button
										type="button"
										className={`sessionMenu__item chatMenuDropdown__item ${
											props.mobileEndAnonymousChatDisabled
												? 'sessionMenu__item--disabled chatMenuDropdown__item--disabled'
												: ''
										}`}
										disabled={
											props.mobileEndAnonymousChatDisabled
										}
										onClick={() => {
											if (
												props.mobileEndAnonymousChatDisabled
											) {
												return;
											}
											closeMenu();
											props.onMobileEndAnonymousChatAction?.();
										}}
										data-cy="session-menu-end-anonymous-chat"
									>
										<SessionMenuItemContent
											icon={<StopGroupChatIcon />}
											title={translate(
												anonymousEndChatLabelKey({
													asCounsellor:
														!!props.endAnonymousChatAsCounsellor
												})
											)}
											disabled={
												props.mobileEndAnonymousChatDisabled
											}
										/>
									</button>
								)}

								{showDeleteChatRow && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											setDeleteChatKey(openChatKey);
										}}
										data-cy="session-menu-delete-chat"
									>
										<SessionMenuItemContent
											icon={<DeleteChatIcon />}
											title={translate(
												'sessionDeletion.deleteChat.menu'
											)}
										/>
									</button>
								)}

								{activeSession.isGroup && (
									<SessionMenuFlyoutGroup
										editGroupChatSettingsLink={
											editGroupChatSettingsLink
										}
										groupChatInfoLink={groupChatInfoLink}
										onOpenInfo={handleOpenGroupChatInfo}
										handleLeaveGroupChat={
											handleLeaveGroupChat
										}
										handleStopGroupChat={
											handleStopGroupChat
										}
										bannedUsers={props.bannedUsers}
										isJoinGroupChatView={
											props.isJoinGroupChatView
										}
									/>
								)}

								{showDeleteCircleRow && (
									<button
										type="button"
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={() => {
											closeMenu();
											setDeleteChatKey(openChatKey);
										}}
										data-cy="session-menu-delete-circle"
									>
										<SessionMenuItemContent
											icon={<DeleteChatIcon />}
											title={translate(
												'sessionDeletion.deleteCircle.menu'
											)}
										/>
									</button>
								)}
							</ChatMenuDropdownLabelledSection>

							<ChatMenuDropdownLabelledSection
								label={translate(
									'sessionMenu.section.colleagues'
								)}
								data-cy="session-menu-section-colleagues"
							>
								{/* Frank, 2 Dec 2026 (Variant A): "Rat einholen" is hidden, not
							    greyed out, until the advice-request backend exists. */}
								{showRequestAdvice &&
									ADVICE_REQUEST_ENABLED && (
										<button
											type="button"
											className="sessionMenu__item chatMenuDropdown__item"
											onClick={closeMenu}
											data-cy="session-menu-request-advice"
										>
											<SessionMenuItemContent
												icon={
													<AdviceRequestIcon data-icon-id="ui-icon:persons-two:base" />
												}
												title={translate(
													'sessionMenu.requestAdvice'
												)}
											/>
										</button>
									)}

								{showRecommendFurtherCounselling && (
									<div
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={
											handleRecommendFurtherCounselling
										}
										role="button"
										tabIndex={0}
										onKeyDown={(event) => {
											if (
												event.key === 'Enter' ||
												event.key === ' '
											) {
												event.preventDefault();
												event.currentTarget.click();
											}
										}}
										data-cy="session-menu-recommend-further-counselling"
									>
										<SessionMenuItemContent
											icon={<RecommendIcon />}
											title={translate(
												'furtherCounselling.menu.recommend'
											)}
										/>
									</div>
								)}

								{showCaseHandover && (
									<div
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={handleCaseHandover}
										role="button"
										tabIndex={0}
										onKeyDown={(event) => {
											if (
												event.key === 'Enter' ||
												event.key === ' '
											) {
												event.preventDefault();
												event.currentTarget.click();
											}
										}}
										data-cy="session-menu-case-handover"
									>
										<SessionMenuItemContent
											icon={
												<HandoverIcon
													aria-hidden="true"
													focusable="false"
												/>
											}
											title={translate(
												'caseHandover.offer.open'
											)}
										/>
									</div>
								)}

								{showEndTopicDuplicate && (
									<div
										className="sessionMenu__item chatMenuDropdown__item"
										onClick={handleEndTopicDuplicate}
										role="button"
										tabIndex={0}
										onKeyDown={(event) => {
											if (
												event.key === 'Enter' ||
												event.key === ' '
											) {
												event.preventDefault();
												event.currentTarget.click();
											}
										}}
										data-cy="session-menu-end-topic-duplicate"
									>
										<SessionMenuItemContent
											icon={<EndDuplicateIcon />}
											title={translate(
												'furtherCounselling.menu.endDuplicate'
											)}
											description={translate(
												'furtherCounselling.menu.endDuplicateDescription'
											)}
										/>
									</div>
								)}
							</ChatMenuDropdownLabelledSection>

							<ChatMenuDropdownLabelledSection
								label={translate(
									'sessionMenu.section.thisChat'
								)}
								data-cy="session-menu-section-chat"
							>
								<div
									role="button"
									tabIndex={0}
									onKeyDown={(event) => {
										if (
											event.key === 'Enter' ||
											event.key === ' '
										) {
											event.preventDefault();
											event.currentTarget.click();
										}
									}}
									className="sessionMenu__item chatMenuDropdown__item"
									onClick={() => {
										closeMenu();
										setNotifConfigOpen(true);
									}}
									data-cy="session-menu-notification-config"
								>
									<SessionMenuItemContent
										icon={
											<NotificationSettingsIcon data-icon-id="ui-icon:notification-settings:base" />
										}
										title={translate(
											'profile.notifications.config.title'
										)}
									/>
								</div>

								{props.contactSheet && (
									<ContactSheetRequest
										key={props.contactSheet.sessionId}
										{...props.contactSheet}
										state={contactSheetState}
									/>
								)}

								{showArchiveRow && (
									<>
										{sessionListTab !==
										SESSION_LIST_TAB_ARCHIVE ? (
											<div
												onClick={handleArchiveSession}
												aria-keyshortcuts={ariaKeysOf(
													'archive'
												)}
												role="button"
												tabIndex={0}
												onKeyDown={(event) => {
													if (
														event.key === 'Enter' ||
														event.key === ' '
													) {
														event.preventDefault();
														event.currentTarget.click();
													}
												}}
												className="sessionMenu__item chatMenuDropdown__item"
											>
												<SessionMenuItemContent
													icon={
														<ArchiveIcon data-icon-id="sidebar-icon:inbox:outline" />
													}
													title={translate(
														'chatFlyout.archive'
													)}
													keys={keysOf('archive')}
												/>
											</div>
										) : (
											<div
												onClick={handleDearchiveSession}
												aria-keyshortcuts={ariaKeysOf(
													'archive'
												)}
												role="button"
												tabIndex={0}
												onKeyDown={(event) => {
													if (
														event.key === 'Enter' ||
														event.key === ' '
													) {
														event.preventDefault();
														event.currentTarget.click();
													}
												}}
												className="sessionMenu__item chatMenuDropdown__item"
											>
												<SessionMenuItemContent
													icon={
														<ArchiveIcon data-icon-id="sidebar-icon:inbox:outline" />
													}
													title={translate(
														'chatFlyout.dearchive'
													)}
													keys={keysOf('archive')}
												/>
											</div>
										)}
									</>
								)}
							</ChatMenuDropdownLabelledSection>

							{legalLinks.length > 0 && (
								<ChatMenuDropdownFooter
									label={translate('sessionMenu.legalFooter')}
									className="legalInformationLinks--menu"
									data-cy="session-menu-legal-footer"
								>
									<LegalLinks
										legalLinks={legalLinks}
										params={{ aid: menuAgency?.id }}
										delimiter={
											<ChatMenuDropdownFooterSeparator />
										}
									>
										{(label, url, rawLabel) => (
											<ChatMenuDropdownFooterLink
												onClick={() => {
													closeMenu();
													setLegalModal({
														title: label,
														url
													});
												}}
											>
												{getLegalLinkKind(
													label,
													url,
													rawLabel
												) === 'privacy'
													? translate(
															'chatFlyout.dataProtection'
														)
													: label}
											</ChatMenuDropdownFooterLink>
										)}
									</LegalLinks>
								</ChatMenuDropdownFooter>
							)}

							{/* No delete: it removed the chat for the advice seeker too
							    (ORISO-Admin#1518). Counsellors archive instead. */}
						</ChatMenuDropdown>,
						document.body
					)}
				</>
			)}
			{legalModal && (
				<LegalLinkModal
					title={legalModal.title}
					url={legalModal.url}
					onClose={() => setLegalModal(null)}
					/* ORISO-Admin#1490: the advice centre's published text, not
					   the Träger template; tenant text when no department is known. */
					{...(legalDepartment
						? { scope: 'agency' as const, ...legalDepartment }
						: {})}
				/>
			)}
			{overlayActive && (
				<Overlay
					item={overlayItem}
					handleOverlay={handleOverlayAction}
				/>
			)}
			{showRecommendFurtherCounselling && (
				<output className="sr-only">
					{recommendationStatus === 'announced' &&
						translate(
							'furtherCounselling.recommend.sentAnnouncement'
						)}
				</output>
			)}
			{recommendDialogOpen && !isGuestExpired && (
				<RecommendFurtherCounsellingDialog
					open
					sessionId={activeSession.item.id}
					currentTopicId={
						// SAFETY: only group chats carry a plain string, whose `id` is undefined.
						(
							activeSession.item.topic as
								| TopicSessionInterface
								| undefined
						)?.id ?? activeSession.item.mainTopicId
					}
					onClose={() => setRecommendDialogOpen(false)}
					onSent={() => {
						setRecommendationStatus('sent');
						setRecommendDialogOpen(false);
					}}
				/>
			)}
			{showCaseHandover && (
				<CaseHandoverOffer
					handover={caseHandover}
					presentation="dialog"
				/>
			)}
			{keepAccount.dialog}
			{aiImageConsents.dialog}
			<RestoreRefusedDialog
				reason={restoreRefusal}
				onClose={() => setRestoreRefusal(null)}
			/>
			<DeleteChatDialog
				open={!openIsGroup && deleteChatKey === openChatKey}
				windowMs={
					activeSession.item?.conversationType === 'SELF_HELP'
						? deletionWindows.groupChat
						: deletionWindows.session
				}
				busy={chatDeletion?.key === openChatKey}
				onConfirm={handleDeleteChat}
				onCancel={() => setDeleteChatKey(null)}
			/>
			<DeleteChatDialog
				kind="circle"
				open={openIsGroup && deleteChatKey === openChatKey}
				windowMs={deletionWindows.groupChat}
				busy={chatDeletion?.key === openChatKey}
				onConfirm={handleDeleteCircle}
				onCancel={() => setDeleteChatKey(null)}
			/>
			<NotificationConfigDialog
				open={notifConfigOpen}
				config={notifSettings.notificationConfig}
				onConfirm={(notificationConfig) => {
					updateNotifSettings({ notificationConfig });
					setNotifConfigOpen(false);
				}}
				onClose={() => setNotifConfigOpen(false)}
				showEmailLink={hasEmailSettings}
				role={notificationRole}
			/>
		</div>
	);
};

const SessionMenuFlyoutGroup = ({
	groupChatInfoLink,
	onOpenInfo,
	editGroupChatSettingsLink,
	handleLeaveGroupChat,
	handleStopGroupChat,
	bannedUsers,
	isJoinGroupChatView
}: {
	groupChatInfoLink: string;
	onOpenInfo: () => void;
	editGroupChatSettingsLink: string;
	handleStopGroupChat: MouseEventHandler;
	handleLeaveGroupChat: MouseEventHandler;
	bannedUsers: string[];
	isJoinGroupChatView?: boolean;
}) => {
	const { t: translate } = useTranslation();
	const { userData } = useContext(UserDataContext);
	const { activeSession } = useContext(ActiveSessionContext);
	const matrixRoomUsersContext = useMatrixRoomUsers();
	const moderators = matrixRoomUsersContext?.moderators || [];

	// Leave/stop only mean something in a running group the user has joined;
	// the waiting room and the join view show this menu on phones too (#1499).
	const isRunning =
		Boolean(activeSession.item.active) && !isJoinGroupChatView;
	// A sole moderator must not orphan the group; askers may always leave (#1923).
	const isCounsellor = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);

	return (
		<>
			{isRunning &&
				activeSession.item.subscribed &&
				!bannedUsers?.includes(userData.userName) &&
				(!isCounsellor || moderators.length > 1) && (
					<div
						onClick={handleLeaveGroupChat}
						role="button"
						tabIndex={0}
						onKeyDown={(event) => {
							if (event.key === 'Enter' || event.key === ' ') {
								event.preventDefault();
								event.currentTarget.click();
							}
						}}
						className="sessionMenu__item chatMenuDropdown__item sessionMenu__button"
					>
						<SessionMenuItemContent
							icon={<LeaveChatIcon />}
							title={translate('chatFlyout.leaveGroupChat')}
						/>
					</div>
				)}
			{/* Askers who have not joined get the schedule-only Chat-Info. */}
			{(hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
				!bannedUsers?.includes(userData.userName)) && (
				<Link
					to={groupChatInfoLink}
					onClick={onOpenInfo}
					className="sessionMenu__item chatMenuDropdown__item sessionMenu__button"
				>
					<SessionMenuItemContent
						icon={<GroupChatInfoIcon />}
						title={translate('chatFlyout.groupChatInfo')}
					/>
				</Link>
			)}
			{isRunning &&
				activeSession.item.subscribed &&
				hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
				canModerateGroupChat(activeSession, userData) && (
					<div
						onClick={handleStopGroupChat}
						role="button"
						tabIndex={0}
						onKeyDown={(event) => {
							if (event.key === 'Enter' || event.key === ' ') {
								event.preventDefault();
								event.currentTarget.click();
							}
						}}
						className="sessionMenu__item chatMenuDropdown__item sessionMenu__button"
					>
						<SessionMenuItemContent
							icon={<StopGroupChatIcon />}
							title={translate('chatFlyout.stopGroupChat')}
						/>
					</div>
				)}
			{editGroupChatSettingsLink &&
				canEditGroupChatSettings(activeSession, userData) && (
					<Link
						to={editGroupChatSettingsLink}
						state={{
							isEditMode: true,
							prevIsInfoPage: false
						}}
						className="sessionMenu__item chatMenuDropdown__item sessionMenu__button"
					>
						<SessionMenuItemContent
							icon={<EditGroupChatIcon />}
							title={translate('chatFlyout.editGroupChat')}
						/>
					</Link>
				)}
		</>
	);
};
