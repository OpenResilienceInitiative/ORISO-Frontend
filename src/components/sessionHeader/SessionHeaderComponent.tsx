import { TeamChatPennant } from '../teamDiscussion/TeamChatPennant';
import { FittedHeaderTitle } from './FittedHeaderTitle';
import * as React from 'react';
import { isDeletedGuest } from '../temporaryAccount/temporaryAccountStore';
import type { AvatarIdentity } from '../../utils/avatarChoice';
import {
	useContext,
	useEffect,
	useMemo,
	useState,
	useCallback,
	useRef
} from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import clsx from 'clsx';
import { ManagePeopleDialog } from '../managePeople/ManagePeopleDialog';
import { createSupervisionPeopleSource } from '../managePeople/supervisionPeopleSource';
import { shareSupervisionHistory } from '../supervisionPanel/supervisionHistoryKeys';
import { mobileListView } from '../app/navigationHandler';
import { stripChannelParams } from '../../utils/channelRoute';
import { apiDeleteSessionAndUser } from '../../api/apiDeleteSessionAndUser';
import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import {
	enterRunningLiveChat,
	leaveRunningLiveChat,
	markLiveChatEnded
} from '../session/liveChatLeave';
import { liveChatGuestName } from '../session/runningLiveChat';
import { markGuestLiveChatEnded } from '../session/guestLiveChatEnd';
import { formatAgencyLineWithI18n } from '../message/messageNameUtils';
import { FETCH_ERRORS } from '../../api/fetchData';
import {
	apiGetSessionSupervisors,
	SessionSupervisor
} from '../../api/apiGetSessionSupervisors';
import { apiSendMessage } from '../../api/apiSendMessage';
import { ConversationAppointmentSlot } from '../sessionsList/timeline/ConversationAppointmentSlot';
import { ConversationNewLinkAction } from '../directInvitation/ConversationNewLinkAction';
import {
	NotificationsContext,
	NOTIFICATION_TYPE_SUCCESS,
	NOTIFICATION_TYPE_ERROR
} from '../../globalState';
import {
	AUTHORITIES,
	getContact,
	hasUserAuthority,
	SessionTypeContext,
	useConsultingType,
	UserDataContext,
	ActiveSessionContext,
	SessionsDataContext,
	REMOVE_SESSIONS
} from '../../globalState';
import {
	SessionConsultantInterface,
	TopicSessionInterface
} from '../../globalState/interfaces';
import {
	STATUS_ENQUIRY,
	STATUS_ACTIVE,
	STATUS_FINISHED,
	STATUS_REJECTED
} from '../../globalState/interfaces/SessionsDataInterface';
import {
	getViewPathForType,
	SESSION_LIST_TAB,
	SESSION_LIST_TYPES
} from '../session/sessionHelpers';
import { getModality, Modality } from '../session/getModality';
import { PersonalDisplayEntry } from '../../features/personal-display/PersonalDisplayEntry';
import { SessionMenu } from '../sessionMenu/SessionMenu';
import {
	finishAnonymousChatErrorOverlayItem,
	finishAnonymousChatSecurityOverlayItem,
	finishAnonymousChatConsultantSecurityOverlayItem,
	finishAnonymousChatConsultantSuccessOverlayItem
} from '../sessionMenu/sessionMenuHelpers';
import { Overlay, OVERLAY_FUNCTIONS, OverlayItem } from '../overlay/Overlay';
import { emitTourEvent } from '../productTour/tourEvents';
import { LIVE_CHAT_END_DIALOG_LEFT } from '../productTour/tours/liveChatTour';
import { logout } from '../logout/logout';
import { appConfig } from '../../utils/appConfig';
import { isMatrixRoom } from '../../utils/matrixRoomUtils';
import {
	isLegacyGuestLoginLabel,
	resolveAnonymousChatDisplayName,
	resolveAssignedAskerDisplayName
} from '../../utils/anonymousChatDisplayName';
import { ReactComponent as BackIcon } from '../../resources/img/icons/arrow-left.svg';
import {
	HEADER_STACK_PROPS,
	ParticipantAvatarStack
} from '../message/ParticipantAvatarStack';
import { type StackParticipant } from '../message/participantStack';
import {
	bumpLastActivity,
	isEventForRoom,
	seedLastActivity,
	toStackParticipants
} from './headerParticipants';
import {
	filterVisibleParticipants,
	buildVisibleParticipantRules,
	type VisibleParticipantRules
} from '../message/visibleParticipants';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import { isSystemMatrixUser } from '../../utils/systemMatrixUsers';
import './sessionHeader.styles';
import { SessionTopic } from './SessionTopic';
import { useSearchParam } from '../../hooks/useSearchParams';
import { useTranslation } from 'react-i18next';
import { GroupChatHeader } from './GroupChatHeader';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useResponsive } from '../../hooks/useResponsive';
import { useTopic } from '../../globalState';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import {
	useConversationFeatureSettings,
	useConversationFeatureSettingsSettled
} from '../../hooks/useConversationFeatureSettings';
import { SYSTEM_NOTIFICATION_PREFIX } from '../message/messageConstants';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { notifyPracticeSupervisorsChanged } from '../../practice';
import useMeasure from 'react-use-measure';
import { ResizeObserverImpl as ResizeObserver } from '../../utils/resizeObserver';
import {
	ChatroomConversationIconType,
	ChatroomMainInteractionIcon
} from './ChatroomMainInteractionIcon';
import { getSupervisorAddState } from './getSupervisorAddState';
import { resolveSupervisorDirectoryAgencyId } from './supervisorDirectory';
import {
	buildSupervisorSystemMessagePayload,
	type SupervisorSystemMessageKind
} from './supervisorSystemMessage';
import {
	fittingStackFaces,
	resolveRoomHeaderDensity
} from './roomHeaderDensity';
import { HeaderPlusMenu } from './HeaderPlusMenu';
import { canRecommendFurtherCounselling } from '../furtherCounselling/furtherCounsellingRules';
import { offersCaseHandoverIn } from '../session/caseHandoverHelpers';
import { useCaseHandoverOffer } from '../caseHandover/useCaseHandoverOffer';
import { CaseHandoverOffer } from '../caseHandover/CaseHandoverOffer';
import { CaseHandoverOfferPennant } from '../caseHandover/CaseHandoverOfferPennant';
import { useCaseHandoverOfferIndicator } from '../caseHandover/useCaseHandoverOfferIndicator';
import { isPracticeId, isPracticeRoomId } from '../../practice/practiceIds';
import { resolveAssignedConsultantLabel } from '../session/assignedConsultantLabel';
import { AddonSessionActions } from '../../addons/AddonSessionActions';
export interface SessionHeaderProps {
	consultantAbsent?: SessionConsultantInterface;
	hasUserInitiatedStopOrLeaveRequest?: React.MutableRefObject<boolean>;
	isJoinGroupChatView?: boolean;
	bannedUsers: string[];
	/**
	 * Controls the header "+" add button. When omitted the button follows the
	 * legacy behavior (shown only outside enquiry states). Provide an explicit
	 * value to force the button on/off per state (Figma #430).
	 */
	showAddButton?: boolean;
	/**
	 * D7 (Frank, 05.09.2026): on the phone the composer's action bar leads
	 * with the back arrow (T16). A host whose composer carries that arrow
	 * sets this so the header renders NO second back control.
	 */
	hideBackButton?: boolean;
	/**
	 * D8 (Frank, 05.09.2026): on the phone the call buttons leave the
	 * header row (the title needs the width) and live in the kebab menu.
	 */
	callsInMenu?: boolean;
	/**
	 * #1499: a self-help group's topic stays out of the header until the
	 * client has agreed to the group's privacy statement. Only the group
	 * header reads it.
	 */
	hideGroupTopic?: boolean;
	/** Opens the team conversation from the shared More menu. */
	onOpenTeamChat?: () => void;
	teamChatUnreadCount?: number;
	/** FE#2491: "Weitere Funktionen" → Team-Chat einschalten / ausschalten. */
	onSwitchTeamChatOn?: () => void;
	onSwitchTeamChatOff?: () => Promise<void> | void;
	teamChatToggling?: 'on' | 'off' | null;
	/**
	 * FE#2491: the team chat of this enquiry is on — the header carries the
	 * "Team-Chat" chip, as it carries the supervisors while supervised.
	 */
	teamChatIndicator?: { active: boolean; onOpen: () => void };
	/**
	 * FE#2494 *4 (Frank, 30.11.2026): a colleague reading a Teamberatung case
	 * takes it over from the "+" menu; the advice seeker must agree first.
	 */
	teamTakeover?: { pending: boolean; onRequest: () => void };
}

type SupervisorSnapshot = {
	sessionId: number | null;
	state: 'loading' | 'ready' | 'error';
	supervisors: SessionSupervisor[];
};

const EMPTY_SUPERVISORS: SessionSupervisor[] = [];

/**
 * The type pill (76 px with its "+") less the stack's 8 px overlap, plus the
 * 6 px inset before the name: what the name row spends besides stack + name.
 */
const TYPE_PILL_CHROME_WIDTH = 76 - 8 + 6;

export const SessionHeaderComponent = (props: SessionHeaderProps) => {
	const { t: translate } = useTranslation([
		'common',
		'consultingTypes',
		'agencies'
	]);
	const { activeSession, avatarMembers = [] } =
		useContext(ActiveSessionContext);
	const { userData } = useContext(UserDataContext);
	const sessionsDataContext = useContext(SessionsDataContext);
	const { addNotification, addEventNotification } =
		useContext(NotificationsContext);
	const { matrixClientService } = useMatrixClient();
	const navigate = useNavigate();
	const location = useLocation();
	const consultingType = useConsultingType(activeSession.item.consultingType);
	const topic = useTopic(
		(activeSession.item.topic as TopicSessionInterface).id
	);
	const settings = useAppConfig();
	const { untilL, untilM } = useResponsive();
	// The divider reaches 320 px, so the header must read its pane rather than
	// the viewport — at 1280 px the viewport says
	// "desktop" while this pane can be 320 px wide. `roomHeaderDensity.ts`
	// turns that width into D8's phone form (calls in the kebab, one avatar
	// + "+N"); the phone keeps switching on the viewport as before.
	const [paneRef, paneBounds] = useMeasure({ polyfill: ResizeObserver });
	const density = resolveRoomHeaderDensity({
		width: paneBounds.width,
		phone: untilM
	});
	const callsInMenu = props.callsInMenu || density.callsInMenu;
	// The row the stack shares with the name: on a narrow header it shows as
	// many faces next to the "+N" badge as the name can spare (Frank, 1 Dec).
	const [usernameRef, usernameBounds] = useMeasure({
		polyfill: ResizeObserver
	});
	const {
		featureSupervisionEnabled = true,
		featureSupervisionAnonymousChatsEnabled = true,
		featureSupervisionOneOnOneChatsEnabled = true
	} = useConversationFeatureSettings(getTenantSettings());
	const areConversationFeaturesSettled =
		useConversationFeatureSettingsSettled();

	const contact = getContact(activeSession);
	const userSessionData = contact?.sessionData;

	const removeSessionFromSidebar = useCallback(
		(sessionId: number) => {
			sessionsDataContext?.dispatch({
				type: REMOVE_SESSIONS,
				ids: [sessionId]
			});
			messageEventEmitter.emit({
				refreshEnquiryList: true,
				refreshSessionList: true,
				sessionId
			});
			messageEventEmitter.emit({ sessionId });
		},
		[sessionsDataContext]
	);

	// Check if this is an anonymous chat
	const isAnonymousChat = getModality(activeSession) === Modality.LIVE_CHAT;
	const isSupervisionEnabledForCurrentChat =
		featureSupervisionEnabled !== false &&
		Number(activeSession.item.status) !== STATUS_REJECTED &&
		(isAnonymousChat
			? featureSupervisionAnonymousChatsEnabled !== false
			: featureSupervisionOneOnOneChatsEnabled !== false);

	// Check if current user is a supervisor (read-only observer, not the assigned consultant)
	const isSupervisor =
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		activeSession.consultant?.id &&
		activeSession.consultant.id !== userData.userId;

	/*
	 * The header stays mounted when the counsellor moves from one live chat
	 * to the next, so "finished", "finishing" and "deleted" are kept per
	 * session id. As plain booleans they carried over: after ending the first
	 * guest's chat, "Chat beenden" was gone for every following guest
	 * (Staging demo, Dec 2026).
	 */
	const headerSessionId = activeSession.item?.id ?? null;
	const [deletingAccountSessionId, setDeletingAccountSessionId] = useState<
		number | null
	>(null);
	const [deletedAccountSessionId, setDeletedAccountSessionId] = useState<
		number | null
	>(null);
	const isDeletingAccount =
		headerSessionId !== null &&
		deletingAccountSessionId === headerSessionId;
	const isAccountDeleted =
		headerSessionId !== null && deletedAccountSessionId === headerSessionId;

	// State for anonymous asker end-chat flow
	const [isEndChatOverlayActive, setIsEndChatOverlayActive] = useState(false);
	const [endChatOverlayItem, setEndChatOverlayItem] =
		useState<OverlayItem | null>(null);
	const [finishingChatSessionId, setFinishingChatSessionId] = useState<
		number | null
	>(null);
	const [finishedChatSessionId, setFinishedChatSessionId] = useState<
		number | null
	>(null);
	const isFinishingChat =
		headerSessionId !== null && finishingChatSessionId === headerSessionId;
	const isChatFinished =
		headerSessionId !== null && finishedChatSessionId === headerSessionId;

	// State for supervisor management
	const currentSupervisorSessionId = activeSession.item.id ?? null;
	const [supervisorSnapshot, setSupervisorSnapshot] =
		useState<SupervisorSnapshot>({
			sessionId: null,
			state: 'loading',
			supervisors: []
		});
	const hasCurrentSupervisorSnapshot =
		supervisorSnapshot.sessionId === currentSupervisorSessionId;
	const supervisors = hasCurrentSupervisorSnapshot
		? supervisorSnapshot.supervisors
		: EMPTY_SUPERVISORS;
	const [isSupervisorModalOpen, setIsSupervisorModalOpen] = useState(false);
	// Frank 17.11.2026: on desktop the "+" also offers "Beratung übergeben"
	// to the assigned counsellor — the same audience and dialog as the ⋮
	// entry (FE#2250). On the phone the "+" opens the supervision dialog
	// full screen; the handover stays in the ⋮ entry.
	const caseHandover = useCaseHandoverOffer();
	const plusButtonRef = useRef<HTMLElement | null>(null);
	const [plusMenuOpen, setPlusMenuOpen] = useState(false);
	const closePlusMenu = useCallback(() => setPlusMenuOpen(false), []);
	// FE#1960: "Termin anlegen" is a ⋮ menu entry; the appointment slot
	// below the header owns the dialog and hands its opener up while
	// creating is possible.
	const [openCreateAppointment, setOpenCreateAppointment] = useState<
		(() => void) | undefined
	>(undefined);
	const handleCreateAppointmentChange = useCallback(
		(open?: () => void) => setOpenCreateAppointment(() => open),
		[]
	);
	// #2252: "Neuen Link senden" while an invitation of this chat expired.
	const [sendNewLink, setSendNewLink] = useState<(() => void) | undefined>(
		undefined
	);
	const handleSendNewLinkChange = useCallback(
		(open?: () => void) => setSendNewLink(() => open),
		[]
	);
	const supervisorRequestIdRef = useRef(0);
	const activeSupervisorSessionIdRef = useRef(activeSession.item.id);
	useEffect(() => {
		activeSupervisorSessionIdRef.current = activeSession.item.id;
	}, [activeSession.item.id]);
	const supervisorDirectoryAgencyId = resolveSupervisorDirectoryAgencyId({
		sessionAgencyId: activeSession.item?.agencyId,
		metadataAgencyId: activeSession.agency?.id
	});
	const [isSubscriberFlyoutOpen, setIsSubscriberFlyoutOpen] = useState(false);
	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const getSessionListTab = () =>
		`${sessionListTab ? `?sessionListTab=${sessionListTab}` : ''}`;
	// Activity events point at the conversation, not a transient thread/embedded
	// view — strip ephemeral query params from the saved action path.
	const getCanonicalConversationActionPath = () => {
		const params = new URLSearchParams(location.search);
		params.delete('embeddedNotifications');
		const query = params.toString();
		// B2 / T24: the open side channel (`channel` / `at`, and the legacy
		// pair) is transient — strip it too.
		return `${location.pathname}${stripChannelParams(query ? `?${query}` : '')}`;
	};
	const { type, path: listPath } = useContext(SessionTypeContext);
	/* "Beratung übergeben": the owner of a 1:1 case outside Teamberatung
	   (FE#2250, FE#2494 *4). Shared by the desktop "+" menu and, on the
	   phone, the supervision sheet (Frank, 2 Dec 2026). */
	const canHandOverCase =
		offersCaseHandoverIn(activeSession, userData?.agencies) &&
		canRecommendFurtherCounselling({
			isRejectedCase:
				Number(activeSession.item.status) === STATUS_REJECTED,
			isSessionOwner:
				Boolean(activeSession.consultant?.id) &&
				String(activeSession.consultant.id) === String(userData.userId),
			isConsultant: !!hasUserAuthority(
				AUTHORITIES.CONSULTANT_DEFAULT,
				userData
			),
			isEnquiryList: type === SESSION_LIST_TYPES.ENQUIRY,
			isSession: Boolean(activeSession.isSession),
			isGroup: Boolean(activeSession.isGroup),
			isSupervisor: Boolean(isSupervisor)
		});

	useEffect(() => {
		if (isSubscriberFlyoutOpen) {
			document.addEventListener('mousedown', (event) =>
				handleWindowClick(event)
			);
		}
	}, [isSubscriberFlyoutOpen]);

	// Load supervisors when component mounts or session changes
	useEffect(() => {
		const canLoadSupervisors =
			isSupervisionEnabledForCurrentChat &&
			hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
			Boolean(activeSession.item.id);
		if (!canLoadSupervisors) {
			supervisorRequestIdRef.current += 1;
			setSupervisorSnapshot({
				sessionId: currentSupervisorSessionId,
				state: 'ready',
				supervisors: []
			});
			setIsSupervisorModalOpen(false);
			return;
		}
		loadSupervisors();
	}, [activeSession.item.id, userData, isSupervisionEnabledForCurrentChat]); // eslint-disable-line react-hooks/exhaustive-deps

	const loadSupervisors = async (): Promise<SessionSupervisor[] | null> => {
		if (!isSupervisionEnabledForCurrentChat) {
			supervisorRequestIdRef.current += 1;
			setSupervisorSnapshot({
				sessionId: currentSupervisorSessionId,
				state: 'ready',
				supervisors: []
			});
			return [];
		}
		const sessionId = activeSession.item.id;
		if (!sessionId) return null;
		const requestId = ++supervisorRequestIdRef.current;
		setSupervisorSnapshot({
			sessionId,
			state: 'loading',
			supervisors: []
		});
		try {
			const data = await apiGetSessionSupervisors(sessionId);
			if (
				requestId !== supervisorRequestIdRef.current ||
				activeSupervisorSessionIdRef.current !== sessionId
			) {
				return null;
			}
			setSupervisorSnapshot({
				sessionId,
				state: 'ready',
				supervisors: data
			});
			return data;
		} catch (error) {
			// console.error('Failed to load supervisors:', error);
			if (
				requestId === supervisorRequestIdRef.current &&
				activeSupervisorSessionIdRef.current === sessionId
			) {
				setSupervisorSnapshot({
					sessionId,
					state: 'error',
					supervisors: []
				});
			}
			return null;
		}
	};

	/** The case a supervision change belongs to, fixed when its dialog source is made. */
	interface SupervisionOrigin {
		sessionId: number;
		rid: string;
		matrixRoomId?: string | null;
		chatDisplayName: string;
		actionPath: string;
	}

	const postSupervisorSystemMessage = async (
		origin: SupervisionOrigin,
		kind: SupervisorSystemMessageKind,
		supervisorName: string,
		previousName?: string
	) => {
		const matrixRoomId = isMatrixRoom(origin.rid)
			? origin.rid
			: origin.matrixRoomId;
		if (!matrixRoomId || !origin.sessionId) {
			return;
		}
		const payload = buildSupervisorSystemMessagePayload(
			kind,
			supervisorName,
			translate,
			previousName
		);
		try {
			const client = matrixClientService?.getClient?.();
			if (client) {
				await (client as any).sendMessage(matrixRoomId, {
					msgtype: 'm.text',
					body: `${SYSTEM_NOTIFICATION_PREFIX}${payload}`
				});
				return;
			}
			await apiSendMessage(
				`${SYSTEM_NOTIFICATION_PREFIX}${payload}`,
				origin.rid,
				false,
				false,
				origin.sessionId,
				matrixRoomId,
				null,
				true,
				'system'
			);
		} catch (_error) {
			// Non-blocking: supervisor add succeeded; timeline system note can fail silently.
		}
	};

	const handleSupervisionChanged = async (
		change: Parameters<
			NonNullable<
				Parameters<typeof createSupervisionPeopleSource>[0]['onChanged']
			>
		>[0],
		origin: SupervisionOrigin
	) => {
		const { sessionId } = origin;
		if (!sessionId) return;
		// The counsellor may have opened another case while the change ran:
		// the header, the dialog and practice belong to the case on screen.
		const isOriginOnScreen =
			activeSupervisorSessionIdRef.current === sessionId;
		const isPracticeOrigin =
			isPracticeId(sessionId) || isPracticeRoomId(origin.matrixRoomId);
		// The practice tour's next step points at the supervision panel, which
		// the open dialog would cover; real cases keep the dialog open. The
		// Supervision tour (FE#2545) goes on to the panel ⋮ after a swap too.
		if (
			isOriginOnScreen &&
			(change.kind === 'added' || change.kind === 'replaced') &&
			isPracticeOrigin
		) {
			setIsSupervisorModalOpen(false);
		}
		const noteKind: 'add' | 'remove' | 'replace' =
			change.kind === 'added'
				? 'add'
				: change.kind === 'removed'
					? 'remove'
					: 'replace';
		const who =
			change.kind === 'replaced'
				? `${change.from} -> ${change.to}`
				: change.name;
		// The people dialog has already changed the case; the rest is
		// non-blocking bookkeeping. The system message handles its own
		// failure, so the dialog does not wait for the Matrix send.
		if (change.kind === 'replaced') {
			// #2494 *6: the server posts the swap notice into the supervision
			// side room; the case chat gets nothing. The new supervisor
			// continues that room, so hand them its history keys (MSC4268).
			// Practice has no keys and nobody real to send them to.
			if (!isPracticeOrigin)
				void shareSupervisionHistory(
					matrixClientService?.getClient?.(),
					change.sideRoomId,
					change.supervisorMatrixUserId
				);
		} else {
			void postSupervisorSystemMessage(
				origin,
				change.kind,
				change.name
			).catch(() => undefined);
		}
		if (isOriginOnScreen) {
			await loadSupervisors();
			notifyPracticeSupervisorsChanged();
		}
		const title = translate(
			`sessionHeader.supervisor.success.${noteKind}.title`
		);
		const text = `${translate(
			`sessionHeader.supervisor.success.${noteKind}.text`
		)} (${who} / ${origin.chatDisplayName})`;
		addNotification({
			notificationType: NOTIFICATION_TYPE_SUCCESS,
			title,
			text,
			closeable: true,
			timeout: 5000
		});
		addEventNotification({
			type: NOTIFICATION_TYPE_SUCCESS,
			eventType: `supervisor.${change.kind}`,
			title,
			text,
			actionPath: origin.actionPath,
			actionLabel: translate('notifications.center.open'),
			sourceSessionId: sessionId,
			category: 'system'
		});
	};
	// The source lives as long as the case; it always calls the latest handler
	// with the case it was made for.
	const supervisionChangedRef = useRef(handleSupervisionChanged);
	supervisionChangedRef.current = handleSupervisionChanged;
	const supervisionPeopleSource = useMemo(() => {
		const origin: SupervisionOrigin = {
			sessionId: activeSession.item.id,
			rid: activeSession.rid,
			matrixRoomId: activeSession.item?.matrixRoomId,
			chatDisplayName:
				resolveAnonymousChatDisplayName(contact) ||
				`Session ${activeSession.item.id}`,
			actionPath: getCanonicalConversationActionPath()
		};
		return createSupervisionPeopleSource({
			sessionId: activeSession.item.id,
			agencyId: supervisorDirectoryAgencyId
				? String(supervisorDirectoryAgencyId)
				: null,
			currentConsultantId: userData?.userId,
			unknownName: translate('managePeople.supervision.unknownName'),
			onChanged: (change) => supervisionChangedRef.current(change, origin)
		});
		// The origin is fixed per case on purpose.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [activeSession.item.id, supervisorDirectoryAgencyId, userData?.userId]);

	const sessionView = getViewPathForType(type);
	const userProfileLink = `/sessions/consultant/${sessionView}/${
		activeSession.item.matrixRoomId
	}/${activeSession.item.id}/userProfile${getSessionListTab()}`;

	const handleBackButton = () => {
		mobileListView();
	};

	const isConsultantUser =
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('CONSULTANT');
	// FE#2494: the counsellor's appointment with the supervisor hangs as a
	// second pennant; the supervisor's own view has nobody fixed to show.
	const appointmentSupervisorId =
		isConsultantUser && !isSupervisor
			? supervisors.find(
					(s) =>
						s.supervisorConsultantId &&
						s.supervisorConsultantId !== userData.userId
				)?.supervisorConsultantId
			: undefined;
	const isAskerUser =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		hasUserAuthority(AUTHORITIES.ANONYMOUS_DEFAULT, userData) ||
		(userData?.userRoles || []).includes('USER') ||
		(userData?.userRoles || []).includes('ANONYMOUS');
	const isAnonymousAsker =
		isAnonymousChat && isAskerUser && !isConsultantUser;
	// The agency line, topic and team chat are for registered users only.
	const showMetaDetails =
		hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData);
	// Frank, 2026-12-01: the owner's open handover offer hangs beside the
	// topic, so "Übergabe anbieten" visibly did something. Only the owner
	// reads it — the server returns the open offer on the owner's status
	// alone — and never in a practice room.
	const showsHandoverOffer =
		isConsultantUser &&
		Boolean(activeSession.isSession) &&
		!activeSession.isGroup &&
		!activeSession.isEnquiry &&
		Boolean(activeSession.consultant?.id) &&
		String(activeSession.consultant?.id) === String(userData?.userId) &&
		!isPracticeId(activeSession.item.id) &&
		!isPracticeRoomId(activeSession.item.matrixRoomId) &&
		offersCaseHandoverIn(activeSession, userData?.agencies);
	const handoverOffer = useCaseHandoverOfferIndicator({
		sessionId: activeSession.item.id,
		actorId: userData?.userId,
		enabled: showsHandoverOffer,
		dialogOpen: caseHandover.open,
		dialogOfferStatus: caseHandover.offerStatus
	});
	// FE#2494: the appointment pennant also for anonymous advice seekers.
	const showAppointmentSlot =
		activeSession.isSession && (isAskerUser || isConsultantUser);
	const assignedConsultantLabel = resolveAssignedConsultantLabel(
		activeSession,
		userData,
		translate
	);
	const isRegisteredAskerSession = assignedConsultantLabel !== undefined;
	const showEndAnonymousChatButton =
		isAnonymousAsker && activeSession.isSession && !isChatFinished;
	const showConsultantEndAnonymousChatButton =
		isConsultantUser &&
		isAnonymousChat &&
		!isSupervisor &&
		!activeSession.isEnquiry &&
		activeSession.isSession &&
		!isChatFinished;

	/* One live chat at a time (product owner, 3 Dec 2026): tell the leave
	   dialog which running live chat the counsellor is in. Leaving it — to
	   another chat, the calendar, anywhere — asks what should happen to it. */
	const runningLiveChatId =
		showConsultantEndAnonymousChatButton &&
		Number(activeSession.item?.status) === STATUS_ACTIVE
			? (activeSession.item?.id ?? null)
			: null;
	const runningLiveChatName = liveChatGuestName(activeSession.user);
	useEffect(() => {
		if (runningLiveChatId === null) return undefined;
		enterRunningLiveChat({
			sessionId: runningLiveChatId,
			name: runningLiveChatName
		});
		return () => leaveRunningLiveChat(runningLiveChatId);
	}, [runningLiveChatId, runningLiveChatName]);
	// Ended by the guest while open: leaving it afterwards asks nothing.
	const openSessionId = activeSession.item?.id;
	const openSessionFinished =
		Number(activeSession.item?.status) === STATUS_FINISHED;
	useEffect(() => {
		if (openSessionFinished && openSessionId != null) {
			markLiveChatEnded(openSessionId);
		}
	}, [openSessionFinished, openSessionId]);

	const headerContactName = (() => {
		/* ORISO-UserService#1486: the guest's temporary account is gone. */
		if (
			isConsultantUser &&
			!activeSession.isGroup &&
			isDeletedGuest(activeSession.user?.temporaryAccount)
		) {
			return translate('temporaryAccount.deletedGuest');
		}
		if (isAnonymousAsker) {
			const sessionAlias = resolveAssignedAskerDisplayName(
				activeSession.user
			);
			if (sessionAlias) return sessionAlias;
			let storedPseudonym: string | null = null;
			try {
				storedPseudonym =
					sessionStorage.getItem(
						`anonymous-pseudonym-name-${activeSession.item.id}`
					) || null;
			} catch {
				storedPseudonym = null;
			}
			const cachedAlias = resolveAssignedAskerDisplayName({
				displayName: storedPseudonym || undefined
			});
			if (cachedAlias) return cachedAlias;
			const ownPseudonym = resolveAnonymousChatDisplayName({
				username: activeSession.user?.username || userData?.userName
			});
			if (ownPseudonym) {
				return ownPseudonym;
			}
			const consultantName = resolveAnonymousChatDisplayName(
				activeSession.consultant
			);
			if (consultantName) {
				return consultantName;
			}
			return null;
		}

		if (isConsultantUser && isAnonymousChat) {
			return (
				resolveAnonymousChatDisplayName(activeSession.user) ||
				resolveAnonymousChatDisplayName(contact)
			);
		}

		if (isRegisteredAskerSession) {
			return assignedConsultantLabel;
		}

		if (hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)) {
			return (
				contact?.displayName ||
				(!isLegacyGuestLoginLabel(contact?.username)
					? contact?.username
					: null)
			);
		}

		return (
			resolveAnonymousChatDisplayName(contact) ||
			(!isLegacyGuestLoginLabel(contact?.username)
				? contact?.username
				: null)
		);
	})();

	const headerFallbackLabel = translate('sessionList.user.consultantUnknown');
	const headerTitle = headerContactName || headerFallbackLabel;
	/* Frank, 2 Dec 2026: name over role, as in the supervision panel
	   header — the counsellor reads "Ratsuchende:r" under the advice
	   seeker's name, the advice seeker "Berater:in" under the counsellor's.
	   Only for a named one-to-one counterpart, never for a group. */
	const headerRoleLabel =
		!activeSession.isGroup && headerContactName
			? translate(
					isConsultantUser
						? 'groupChat.info.subscribers.role.asker'
						: 'groupChat.info.subscribers.role.consultant'
				)
			: undefined;
	const headerAvatarDisplayName = isRegisteredAskerSession
		? assignedConsultantLabel
		: headerContactName ||
			contact?.displayName ||
			(!isLegacyGuestLoginLabel(contact?.username)
				? contact?.username
				: undefined);
	/* T4 / FE#1193: the room's participants, latest activity first, live.
	   Members and their last message come from the Matrix room. The
	   subscription is scoped to the active room and "last activity" is kept
	   incrementally (seed once, bump per event) — no timeline rescan per
	   event, no re-render for other rooms (stage v3 review). Everything is
	   optional-chained because the Storybook stand-in only implements part
	   of the client. */
	const [roomParticipants, setRoomParticipants] = useState<
		StackParticipant[]
	>([]);
	const askerMatrixUserId = activeSession.item?.askerMatrixUserId;
	useEffect(() => {
		const client = matrixClientService?.getClient?.();
		const roomId = activeSession.rid;
		if (!client || !roomId) {
			setRoomParticipants([]);
			return undefined;
		}
		const lastActivity = seedLastActivity(
			client.getRoom?.(roomId)?.getLiveTimeline?.()?.getEvents?.() ?? []
		);
		const publish = () => {
			const members: any[] =
				client.getRoom?.(roomId)?.getJoinedMembers?.() ?? [];
			setRoomParticipants(
				toStackParticipants(members, lastActivity, {
					askerMatrixUserId,
					askerDisplayName: isRegisteredAskerSession
						? undefined
						: headerContactName,
					isSystemUser: isSystemMatrixUser,
					isGroup: Boolean(activeSession.isGroup),
					moderatorIds: activeSession.item?.moderators
				})
			);
		};
		publish();
		const onTimeline = (event: any, room?: any) => {
			if (!isEventForRoom(roomId, room)) {
				return;
			}
			if (bumpLastActivity(lastActivity, event)) {
				publish();
			}
		};
		const onMembers = (_event: any, state?: any) => {
			if (isEventForRoom(roomId, state)) {
				publish();
			}
		};
		// The stand-in in Storybook is a plain object; the real client's
		// event names are typed enums that the string form matches at runtime.
		const emitter = client as any;
		const subscribe = (name: string, handler: (...args: any[]) => void) =>
			typeof emitter.on === 'function' && emitter.on(name, handler);
		const unsubscribe = (
			name: string,
			handler: (...args: any[]) => void
		) => {
			if (typeof emitter.removeListener === 'function') {
				emitter.removeListener(name, handler);
			} else if (typeof emitter.off === 'function') {
				emitter.off(name, handler);
			}
		};
		subscribe('Room.timeline', onTimeline);
		subscribe('RoomState.members', onMembers);
		return () => {
			unsubscribe('Room.timeline', onTimeline);
			unsubscribe('RoomState.members', onMembers);
		};
	}, [
		matrixClientService,
		activeSession.rid,
		askerMatrixUserId,
		headerContactName,
		isRegisteredAskerSession,
		activeSession.isGroup,
		activeSession.item?.moderators
	]);

	// ADR-002 silent membership: the room lists every counsellor of the
	// agency, the header shows only the asker, the assigned consultant and
	// the active supervisors (`visibleParticipants.ts`) — silent members are
	// never revealed, "+N" counts only visible people. Supervisors come from
	// the supervisors call (usernames) plus the list marker (#996 names);
	// a supervising viewer is visible to themselves before that call lands.
	const supervisionMarker = activeSession.item?.supervision;
	const visibleParticipantRules = React.useMemo<VisibleParticipantRules>(
		() =>
			buildVisibleParticipantRules({
				mode: 'session',
				isGroup: activeSession.isGroup,
				marker: supervisionMarker,
				supervisors,
				askerIds: [
					askerMatrixUserId,
					isRegisteredAskerSession
						? userData?.userName
						: contact?.username
				],
				consultant: activeSession.consultant,
				consultantDisplayName: assignedConsultantLabel ?? undefined,
				consultantMatrixUserId:
					activeSession.item?.consultantMatrixUserId,
				self: {
					ids: [
						userData?.userName,
						userData?.userId,
						matrixClientService?.getClient?.()?.getUserId?.(),
						getCurrentMatrixUserId()
					],
					displayName: userData?.displayName || undefined
				}
			}),
		[
			activeSession.isGroup,
			activeSession.consultant,
			assignedConsultantLabel,
			activeSession.item?.consultantMatrixUserId,
			supervisionMarker,
			supervisors,
			askerMatrixUserId,
			contact?.username,
			isRegisteredAskerSession,
			userData,
			matrixClientService
		]
	);
	const ownMatrixUserId = matrixClientService?.getClient?.()?.getUserId?.();
	const visibleRoomParticipants = React.useMemo(
		() =>
			filterVisibleParticipants(
				roomParticipants,
				visibleParticipantRules
			).map((participant) => {
				let identity: AvatarIdentity | undefined;
				if (participant.userId === ownMatrixUserId) {
					identity = userData;
				} else if (activeSession.isGroup) {
					identity = avatarMembers.find(
						(member) => member._id === participant.userId
					);
				} else if (participant.userId === askerMatrixUserId) {
					identity = activeSession.user;
				} else if (
					participant.userId ===
					activeSession.item?.consultantMatrixUserId
				) {
					identity = activeSession.consultant;
				}
				return {
					...participant,
					avatarKind: identity?.avatarKind,
					avatarId: identity?.avatarId
				};
			}),
		[
			roomParticipants,
			visibleParticipantRules,
			ownMatrixUserId,
			userData,
			activeSession,
			avatarMembers,
			askerMatrixUserId
		]
	);

	// Without Matrix members (enquiry, offline) the header still shows the
	// contact: the asker as animal, a counsellor as their chosen avatar when
	// they picked one (#1047), otherwise the same animal as before.
	const avatarContact = isRegisteredAskerSession
		? activeSession.consultant
		: contact;
	const headerParticipants: StackParticipant[] =
		visibleRoomParticipants.length > 0
			? visibleRoomParticipants
			: avatarContact
				? [
						{
							userId:
								(isAskerUser
									? activeSession.item?.consultantMatrixUserId
									: askerMatrixUserId) ||
								avatarContact.username ||
								'unknown',
							username: avatarContact.username || 'User',
							displayName:
								headerAvatarDisplayName || headerFallbackLabel,
							isAsker: !isAskerUser,
							isCounsellor: isAskerUser,
							// For an advice seeker the contact IS the counsellor,
							// so their chosen avatar belongs on the header too.
							avatarKind: isAskerUser
								? activeSession.consultant?.avatarKind
								: undefined,
							avatarId: isAskerUser
								? activeSession.consultant?.avatarId
								: activeSession.user?.avatarId
						}
					]
				: [];

	const sessionHeaderConversationIconType: ChatroomConversationIconType =
		activeSession.isEmptyEnquiry
			? 'waiting'
			: activeSession.isEnquiry
				? 'inquiry'
				: isAnonymousChat
					? 'live'
					: 'nearby';

	const handleRequestEndAnonymousChat = () => {
		if (isFinishingChat || isChatFinished) {
			return;
		}
		setEndChatOverlayItem(
			showConsultantEndAnonymousChatButton
				? finishAnonymousChatConsultantSecurityOverlayItem
				: finishAnonymousChatSecurityOverlayItem
		);
		setIsEndChatOverlayActive(true);
	};

	/* The guest gets the same hard choice whoever ended the chat (3 Dec
	   2026): the conversation view shows `LiveChatEndedDialog` instead of a
	   "Schließen" overlay that sent them away. */
	const handOverToGuestEndedDialog = (sessionId: number) => {
		setIsEndChatOverlayActive(false);
		setEndChatOverlayItem(null);
		markGuestLiveChatEnded(sessionId);
	};

	const handleEndChatOverlayAction = (buttonFunction: string) => {
		if (buttonFunction === OVERLAY_FUNCTIONS.CLOSE) {
			setIsEndChatOverlayActive(false);
			setEndChatOverlayItem(null);
			return;
		}

		if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			setIsEndChatOverlayActive(false);
			setEndChatOverlayItem(null);
			// The practice live-chat tour's last step waits until the
			// "Chat beendet" dialog is left, so it never opens behind it.
			emitTourEvent(LIVE_CHAT_END_DIALOG_LEFT);
			if (isConsultantUser && isAnonymousChat) {
				navigate(listPath + getSessionListTab());
			} else {
				window.location.href = appConfig.urls.toEntry;
			}
			return;
		}

		if (buttonFunction === OVERLAY_FUNCTIONS.LOGOUT) {
			void logout();
			return;
		}

		if (buttonFunction !== OVERLAY_FUNCTIONS.FINISH_ANONYMOUS_CHAT) {
			return;
		}

		if (isFinishingChat || !activeSession.item?.id) {
			return;
		}

		const sessionId = activeSession.item.id;
		setFinishingChatSessionId(sessionId);
		void (async () => {
			try {
				await apiFinishAnonymousConversation(sessionId);
				markLiveChatEnded(sessionId);
				setFinishedChatSessionId(sessionId);
				if (!showConsultantEndAnonymousChatButton) {
					handOverToGuestEndedDialog(sessionId);
					return;
				}
				setEndChatOverlayItem(
					finishAnonymousChatConsultantSuccessOverlayItem
				);
				if (isConsultantUser) {
					removeSessionFromSidebar(sessionId);
				}
			} catch (error: unknown) {
				if (
					error instanceof Error &&
					error.message === FETCH_ERRORS.CONFLICT
				) {
					markLiveChatEnded(sessionId);
					setFinishedChatSessionId(sessionId);
					if (!showConsultantEndAnonymousChatButton) {
						handOverToGuestEndedDialog(sessionId);
						return;
					}
					setEndChatOverlayItem(
						finishAnonymousChatConsultantSuccessOverlayItem
					);
					if (isConsultantUser) {
						removeSessionFromSidebar(sessionId);
					}
					return;
				}
				setEndChatOverlayItem(finishAnonymousChatErrorOverlayItem);
			} finally {
				setFinishingChatSessionId((current) =>
					current === sessionId ? null : current
				);
			}
		})();
	};

	const handleDeleteAnonymousAccount = async () => {
		if (isAccountDeleted || isDeletingAccount) {
			return;
		}

		if (
			!window.confirm(
				translate('sessionHeader.anonymous.deleteAccount.confirm')
			)
		) {
			return;
		}

		const deletedSessionId = activeSession.item.id;
		setDeletingAccountSessionId(deletedSessionId);
		try {
			await apiDeleteSessionAndUser(deletedSessionId);
			setDeletedAccountSessionId(deletedSessionId);
			removeSessionFromSidebar(deletedSessionId);
			addNotification({
				notificationType: NOTIFICATION_TYPE_SUCCESS,
				title: translate(
					'sessionHeader.anonymous.deleteAccount.success.title'
				),
				text: `${translate(
					'sessionHeader.anonymous.deleteAccount.success.text'
				)} (${contact?.username || 'Anonymous'} | Session ${activeSession.item.id})`,
				closeable: true,
				timeout: 5000
			});
			addEventNotification({
				type: NOTIFICATION_TYPE_SUCCESS,
				eventType: 'anonymous.account.deleted',
				title: translate(
					'sessionHeader.anonymous.deleteAccount.success.title'
				),
				text: `${translate(
					'sessionHeader.anonymous.deleteAccount.success.text'
				)} (${contact?.username || 'Anonymous'} | Session ${activeSession.item.id})`,
				actionPath: listPath + getSessionListTab(),
				actionLabel: translate('notifications.center.open'),
				sourceSessionId: activeSession.item.id,
				category: 'system'
			});
			setTimeout(() => {
				navigate(listPath + getSessionListTab());
			}, 2000);
		} catch (error) {
			setDeletingAccountSessionId(null);
			addNotification({
				notificationType: NOTIFICATION_TYPE_ERROR,
				title: translate(
					'sessionHeader.anonymous.deleteAccount.error.title'
				),
				text: translate(
					'sessionHeader.anonymous.deleteAccount.error.text'
				),
				closeable: true,
				timeout: 5000
			});
		}
	};

	const handleWindowClick = (event) => {
		const flyoutElement = document.querySelector(
			'.sessionInfo__metaInfo__flyout'
		);
		if (
			flyoutElement &&
			!flyoutElement.contains(event.target) &&
			event.target.id !== 'subscriberButton'
		) {
			setIsSubscriberFlyoutOpen(false);
		}
	};

	const enquiryUserProfileCondition =
		typeof settings?.user?.profile?.visibleOnEnquiry === 'function'
			? settings.user.profile.visibleOnEnquiry(userSessionData ?? {})
			: settings?.user?.profile?.visibleOnEnquiry;

	const isAskerInfoAvailable = () =>
		!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		consultingType?.showAskerProfile &&
		activeSession.isSession &&
		((type === SESSION_LIST_TYPES.ENQUIRY && enquiryUserProfileCondition) ||
			SESSION_LIST_TYPES.ENQUIRY !== type);

	if (activeSession.isGroup) {
		return (
			<GroupChatHeader
				hasUserInitiatedStopOrLeaveRequest={
					props.hasUserInitiatedStopOrLeaveRequest
				}
				isJoinGroupChatView={props.isJoinGroupChatView}
				bannedUsers={props.bannedUsers}
				hideTopic={props.hideGroupTopic}
				hideBackButton={props.hideBackButton}
			/>
		);
	}

	const agencyLine = formatAgencyLineWithI18n(
		activeSession?.agency,
		translate
	);
	const contactSheet =
		isAskerUser &&
		!isConsultantUser &&
		activeSession.isSession &&
		!isChatFinished &&
		[STATUS_ENQUIRY, STATUS_ACTIVE].includes(activeSession.item.status) &&
		activeSession.item.agencyId > 0
			? { sessionId: activeSession.item.id, email: userData.email }
			: undefined;
	const showAskerProfile = isAskerInfoAvailable();
	const hasConsultantTitle = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);

	return (
		<div
			className="sessionInfo sessionInfo--conversation"
			ref={paneRef}
			data-density={density.compact ? 'compact' : 'roomy'}
		>
			<div className="sessionInfo__headerWrapper">
				{!props.hideBackButton && (
					<Link
						to={listPath + getSessionListTab()}
						onClick={handleBackButton}
						className="sessionInfo__backButton"
						aria-label={translate('app.back')}
					>
						<BackIcon />
					</Link>
				)}
				<div
					ref={usernameRef}
					className={clsx('sessionInfo__username', {
						'sessionInfo__username--deactivate': !showAskerProfile
					})}
				>
					{(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
						(hasConsultantTitle && !showAskerProfile)) && (
						<FittedHeaderTitle subtitle={headerRoleLabel}>
							{headerTitle}
						</FittedHeaderTitle>
					)}
					{(() => {
						/* The Figma pill always carries the conversation
						   type. When supervision management is available,
						   the plus part remains the only clickable area.
						   FE#513: when it cannot act, the plus renders as a
						   disabled button with an honest label — for every
						   role, including askers (grey out, never hide). */
						const supervisorAddState = getSupervisorAddState({
							isAsker: hasUserAuthority(
								AUTHORITIES.ASKER_DEFAULT,
								userData
							),
							isConsultant: hasUserAuthority(
								AUTHORITIES.CONSULTANT_DEFAULT,
								userData
							),
							isSupervisionEnabled:
								isSupervisionEnabledForCurrentChat &&
								!activeSession.isGroup &&
								!activeSession.isEnquiry,
							isSupervisor,
							isSettled: areConversationFeaturesSettled
						});
						const canOpenSupervisorModal =
							supervisorAddState.mode === 'interactive';
						/* Practice conversations get the same "+" menu: the
						   handover tour teaches it and the fake backend keeps
						   every write in memory. */
						const isPracticeConversation =
							isPracticeId(activeSession.item.id) ||
							isPracticeRoomId(activeSession.item.matrixRoomId);
						const canHandOverHere = !untilL && canHandOverCase;
						/* With the handover the "+" opens a menu; it never waits
						   for the supervision answer, the menu entry does. */
						const teamTakeover = !isPracticeConversation
							? props.teamTakeover
							: undefined;
						const plusOpensMenu =
							canHandOverHere || Boolean(teamTakeover);
						/* FE#1115: only an unaccepted enquiry sweeps; empty ones and waiting
						   live chats keep their avatar stack. No empty slot is reserved. */
						const isSearchingForConsultant =
							sessionHeaderConversationIconType === 'inquiry' &&
							hasUserAuthority(
								AUTHORITIES.ASKER_DEFAULT,
								userData
							) &&
							!activeSession.consultant;
						return (
							<div className="sessionInfo__memberStack sessionInfo__memberStack--single">
								<ChatroomMainInteractionIcon
									type={sessionHeaderConversationIconType}
									isSearching={isSearchingForConsultant}
									searchingLabel={translate(
										'sessionHeader.searchingForConsultant'
									)}
									showAddIcon={
										props.showAddButton ??
										!activeSession.isEnquiry
									}
									addLabel={translate(
										plusOpensMenu
											? 'sessionHeader.supervisor.plusMenu.menuLabel'
											: supervisorAddState.labelKey
									)}
									addPending={
										!plusOpensMenu &&
										supervisorAddState.mode === 'pending'
									}
									addExpanded={
										plusOpensMenu ? plusMenuOpen : undefined
									}
									onAddClick={
										plusOpensMenu
											? (event) => {
													if (plusMenuOpen) {
														closePlusMenu();
														return;
													}
													plusButtonRef.current =
														event.currentTarget;
													setPlusMenuOpen(true);
												}
											: canOpenSupervisorModal
												? () =>
														setIsSupervisorModalOpen(
															true
														)
												: undefined
									}
								/>
								{plusOpensMenu && plusMenuOpen && (
									<HeaderPlusMenu
										opener={plusButtonRef}
										supervisionAvailable={
											canOpenSupervisorModal
										}
										supervisionUnavailableLabel={
											supervisorAddState.mode ===
											'pending'
												? undefined
												: translate(
														supervisorAddState.labelKey
													)
										}
										onSupervision={() =>
											setIsSupervisorModalOpen(true)
										}
										onHandover={
											canHandOverHere
												? caseHandover.handleOpen
												: undefined
										}
										teamTakeover={teamTakeover}
										onClose={closePlusMenu}
									/>
								)}
								{!isSearchingForConsultant && (
									<ParticipantAvatarStack
										{...HEADER_STACK_PROPS}
										participants={headerParticipants}
										/* Phone (< 900 px): one avatar + a
										   compact "+N" — the title keeps the
										   width it shares with the stack. */
										maxVisible={fittingStackFaces({
											total: new Set(
												headerParticipants.map(
													(p) => p.userId
												)
											).size,
											rowWidth: usernameBounds.width,
											chromeWidth: TYPE_PILL_CHROME_WIDTH,
											floor: density.stackMaxVisible
										})}
										className="sessionInfo__participants"
										data-cy="session-header-participants"
									/>
								)}
							</div>
						);
					})()}
					{/* Frank, 2 Dec 2026: name and role open the Ratsuchendenprofil,
					    like the menu row. The visible name leads the accessible
					    name (label in name); the tooltip says what a click does. */}
					{hasConsultantTitle && showAskerProfile && (
						<Link
							to={userProfileLink}
							className="sessionInfo__profileLink"
							aria-label={[
								headerTitle,
								headerRoleLabel,
								translate('sessionHeader.openAskerProfile')
							]
								.filter(Boolean)
								.join(', ')}
							title={translate('sessionHeader.openAskerProfile')}
							data-cy="session-header-asker-profile"
						>
							<FittedHeaderTitle subtitle={headerRoleLabel}>
								{headerTitle}
							</FittedHeaderTitle>
						</Link>
					)}
				</div>
				{hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
					!activeSession.isGroup &&
					!activeSession.isEnquiry && <AddonSessionActions />}
				{/* FE#2494: the Team-Chat hangs as a pennant beside the topic. */}
				{/* Anonymous end/delete actions live in SessionMenu on all breakpoints. */}
				{/* Supervisor Management Button replaced by the "+" overlay on
				    the avatar stack above. Keeping the render behind a hard
				    `false` preserves the original markup for reference without
				    surfacing a duplicate entry point. */}
				{false &&
					isSupervisionEnabledForCurrentChat &&
					hasUserAuthority(
						AUTHORITIES.CONSULTANT_DEFAULT,
						userData
					) &&
					!activeSession.isGroup &&
					!isSupervisor &&
					!activeSession.isEnquiry &&
					!untilL && (
						<button
							onClick={() => setIsSupervisorModalOpen(true)}
							className="sessionInfo__supervisionButton"
						>
							<span
								className="sessionInfo__supervisionIcon"
								aria-hidden="true"
							>
								<svg
									width="20"
									height="20"
									viewBox="0 0 20 20"
									fill="none"
								>
									<path
										d="M8.3 17.8C9.05 16.2833 10.05 15.2708 11.3 14.7625C12.55 14.2542 13.6167 14 14.5 14C14.8833 14 15.2583 14.0333 15.625 14.1C15.9917 14.1667 16.35 14.25 16.7 14.35C17.1 13.7167 17.4167 13.0333 17.65 12.3C17.8833 11.5667 18 10.8 18 10C18 7.76667 17.225 5.875 15.675 4.325C14.125 2.775 12.2333 2 10 2C7.76667 2 5.875 2.775 4.325 4.325C2.775 5.875 2 7.76667 2 10C2 10.75 2.09583 11.4667 2.2875 12.15C2.47917 12.8333 2.76667 13.4667 3.15 14.05C3.83333 13.7167 4.54167 13.4583 5.275 13.275C6.00833 13.0917 6.75 13 7.5 13C8.03333 13 8.54583 13.0458 9.0375 13.1375C9.52917 13.2292 10.0167 13.35 10.5 13.5C10.1167 13.7 9.75417 13.9333 9.4125 14.2C9.07083 14.4667 8.75 14.75 8.45 15.05C8.25 15.0167 8.07917 15 7.9375 15H7.5C6.96667 15 6.4375 15.0583 5.9125 15.175C5.3875 15.2917 4.88333 15.4667 4.4 15.7C4.93333 16.2333 5.52917 16.6792 6.1875 17.0375C6.84583 17.3958 7.55 17.65 8.3 17.8ZM6.1 19.2125C4.88333 18.6875 3.825 17.975 2.925 17.075C2.025 16.175 1.3125 15.1167 0.7875 13.9C0.2625 12.6833 0 11.3833 0 10C0 8.61667 0.2625 7.31667 0.7875 6.1C1.3125 4.88333 2.025 3.825 2.925 2.925C3.825 2.025 4.88333 1.3125 6.1 0.7875C7.31667 0.2625 8.61667 0 10 0C11.3833 0 12.6833 0.2625 13.9 0.7875C15.1167 1.3125 16.175 2.025 17.075 2.925C17.975 3.825 18.6875 4.88333 19.2125 6.1C19.7375 7.31667 20 8.61667 20 10C20 11.3833 19.7375 12.6833 19.2125 13.9C18.6875 15.1167 17.975 16.175 17.075 17.075C16.175 17.975 15.1167 18.6875 13.9 19.2125C12.6833 19.7375 11.3833 20 10 20C8.61667 20 7.31667 19.7375 6.1 19.2125ZM5.025 10.475C4.34167 9.79167 4 8.96667 4 8C4 7.03333 4.34167 6.20833 5.025 5.525C5.70833 4.84167 6.53333 4.5 7.5 4.5C8.46667 4.5 9.29167 4.84167 9.975 5.525C10.6583 6.20833 11 7.03333 11 8C11 8.96667 10.6583 9.79167 9.975 10.475C9.29167 11.1583 8.46667 11.5 7.5 11.5C6.53333 11.5 5.70833 11.1583 5.025 10.475ZM8.5625 9.0625C8.85417 8.77083 9 8.41667 9 8C9 7.58333 8.85417 7.22917 8.5625 6.9375C8.27083 6.64583 7.91667 6.5 7.5 6.5C7.08333 6.5 6.72917 6.64583 6.4375 6.9375C6.14583 7.22917 6 7.58333 6 8C6 8.41667 6.14583 8.77083 6.4375 9.0625C6.72917 9.35417 7.08333 9.5 7.5 9.5C7.91667 9.5 8.27083 9.35417 8.5625 9.0625ZM12.725 11.775C12.2417 11.2917 12 10.7 12 10C12 9.3 12.2417 8.70833 12.725 8.225C13.2083 7.74167 13.8 7.5 14.5 7.5C15.2 7.5 15.7917 7.74167 16.275 8.225C16.7583 8.70833 17 9.3 17 10C17 10.7 16.7583 11.2917 16.275 11.775C15.7917 12.2583 15.2 12.5 14.5 12.5C13.8 12.5 13.2083 12.2583 12.725 11.775Z"
										fill="#1C1B1F"
									/>
								</svg>
							</span>
							<span>
								{supervisors.length > 0
									? translate(
											'sessionHeader.supervisor.status.on'
										)
									: translate(
											'sessionHeader.supervisor.status.off'
										)}
							</span>
						</button>
					)}
				<PersonalDisplayEntry placement="conversation" />
				<SessionMenu
					hasUserInitiatedStopOrLeaveRequest={
						props.hasUserInitiatedStopOrLeaveRequest
					}
					callsInMenu={callsInMenu}
					onOpenTeamChat={props.onOpenTeamChat}
					teamChatUnreadCount={props.teamChatUnreadCount}
					onSwitchTeamChatOn={props.onSwitchTeamChatOn}
					onSwitchTeamChatOff={props.onSwitchTeamChatOff}
					teamChatToggling={props.teamChatToggling}
					onCreateAppointment={openCreateAppointment}
					onSendNewLink={sendNewLink}
					isAskerInfoAvailable={showAskerProfile}
					contactSheet={contactSheet}
					bannedUsers={props.bannedUsers}
					isSupervisor={isSupervisor}
					showMobileDeleteAnonymousAccountAction={
						hasUserAuthority(
							AUTHORITIES.CONSULTANT_DEFAULT,
							userData
						) &&
						isAnonymousChat &&
						!isSupervisor &&
						!activeSession.isEnquiry
					}
					onMobileDeleteAnonymousAccountAction={
						handleDeleteAnonymousAccount
					}
					mobileDeleteAnonymousAccountDisabled={
						isAccountDeleted || isDeletingAccount
					}
					showMobileEndAnonymousChatAction={
						showEndAnonymousChatButton ||
						showConsultantEndAnonymousChatButton
					}
					endAnonymousChatAsCounsellor={
						showConsultantEndAnonymousChatButton
					}
					onMobileEndAnonymousChatAction={
						handleRequestEndAnonymousChat
					}
					mobileEndAnonymousChatDisabled={
						isFinishingChat || isChatFinished
					}
				/>
			</div>

			{(showMetaDetails || showAppointmentSlot) && (
				<div className="sessionInfo__metaInfo">
					{showMetaDetails && agencyLine && (
						/*
						 * The counselling centre with its postcode (#895). The
						 * postcode is what the advice seeker chose their agency
						 * by during registration, so naming the place without
						 * it leaves out the identifying half. The name still
						 * goes through the `agencies` namespace so a
						 * tenant-specific override wins. Gate on the formatted
						 * line (not raw agency.name) so an empty API name with a
						 * tenant i18n override still shows.
						 */
						<div
							className="sessionInfo__metaInfo__content"
							title={agencyLine}
						>
							{agencyLine}
						</div>
					)}
					{showMetaDetails && topic?.name && (
						<SessionTopic
							name={topic.name}
							shortName={topic.titles?.short}
						/>
					)}
					{showMetaDetails && handoverOffer.indicator && (
						<CaseHandoverOfferPennant
							indicator={handoverOffer.indicator}
							onOpen={() => {
								// A declined offer is answered: the pennant goes,
								// the dialog offers the case anew.
								if (
									handoverOffer.indicator?.kind === 'declined'
								)
									handoverOffer.dismiss();
								caseHandover.handleOpen();
							}}
						/>
					)}
					{/* FE#2494: the team chat hangs beside the topic as a
					    pennant; the name row keeps its width for the name. */}
					{showMetaDetails &&
						props.teamChatIndicator &&
						hasUserAuthority(
							AUTHORITIES.CONSULTANT_DEFAULT,
							userData
						) && (
							<TeamChatPennant
								active={props.teamChatIndicator.active}
								onOpen={props.teamChatIndicator.onOpen}
							/>
						)}
					{/* FE#2494: the appointments hang beside the topic. */}
					{showAppointmentSlot && (
						<ConversationAppointmentSlot
							onCreateChange={handleCreateAppointmentChange}
							supervisorId={appointmentSupervisorId}
							canChange={
								// Handover co-access may create too: the backend decides
								// for a colleague who is not the assigned counsellor.
								isConsultantUser &&
								!isChatFinished &&
								activeSession.item.status === STATUS_ACTIVE
							}
						/>
					)}
				</div>
			)}
			{activeSession.isSession && isConsultantUser && (
				<ConversationNewLinkAction
					sessionId={activeSession.item.id}
					/* Also archived: the expiry archives the appointment
					   conversation, and a new link reopens it. The backend
					   answers only for the invitation's own counsellor. */
					enabled
					onChange={handleSendNewLinkChange}
				/>
			)}

			<CaseHandoverOffer handover={caseHandover} presentation="dialog" />

			{/* Supervision of this case: the shared "Personen verwalten"
			    dialog; a bottom sheet on the phone. */}
			{isSupervisionEnabledForCurrentChat && isSupervisorModalOpen && (
				<ManagePeopleDialog
					// A new case starts with a fresh picker.
					key={activeSession.item.id}
					open
					onClose={() => setIsSupervisorModalOpen(false)}
					source={supervisionPeopleSource}
					bottomSheet={untilM}
					onHandover={
						canHandOverCase &&
						!isPracticeId(activeSession.item.id) &&
						!isPracticeRoomId(activeSession.item.matrixRoomId)
							? () => {
									setIsSupervisorModalOpen(false);
									caseHandover.handleOpen();
								}
							: undefined
					}
				/>
			)}

			{isEndChatOverlayActive && endChatOverlayItem && (
				<Overlay
					item={endChatOverlayItem}
					handleOverlay={handleEndChatOverlayAction}
					onPracticeStepSkip={
						!isFinishingChat &&
						(endChatOverlayItem ===
							finishAnonymousChatConsultantSecurityOverlayItem ||
							endChatOverlayItem ===
								finishAnonymousChatSecurityOverlayItem) &&
						(isPracticeId(activeSession.item.id) ||
							isPracticeRoomId(activeSession.item.matrixRoomId))
							? () =>
									handleEndChatOverlayAction(
										OVERLAY_FUNCTIONS.CLOSE
									)
							: undefined
					}
					handleOverlayClose={() => {
						if (!isFinishingChat) {
							if (isChatFinished) {
								emitTourEvent(LIVE_CHAT_END_DIALOG_LEFT);
							}
							setIsEndChatOverlayActive(false);
							setEndChatOverlayItem(null);
						}
					}}
					loading={isFinishingChat}
				/>
			)}
		</div>
	);
};
