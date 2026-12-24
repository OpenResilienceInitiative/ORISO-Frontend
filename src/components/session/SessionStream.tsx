import {
	extractPassageBlurEvents,
	groupPassageBlurs,
	PASSAGE_BLUR_EVENT_TYPE,
	withPassageBlurs
} from '../selectionReply/passageBlurEvents';
import { supervisionSessionIdOf } from './supervisionSessionId';
import { isTeamRoomKnownEmpty } from '../chatStage/teamPanelState';
import { notificationConversationType } from '../erstantwort/notificationConversationType';
import { isPendingCaseHandoverStatus } from '../../api/apiCaseHandover';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { Loading } from '../app/Loading';
import { SessionItemComponent } from './SessionItemComponent';
import {
	AUTHORITIES,
	ConsultantListContext,
	hasUserAuthority,
	SessionTypeContext,
	UserDataContext,
	ActiveSessionContext,
	useTopic
} from '../../globalState';
import {
	apiGetAgencyConsultantList,
	apiGetCaseHandoverStatus,
	apiGetCaseHandoverRequestStatus,
	apiDecideCaseHandoverClientConsent,
	apiGetSessionSupervisors,
	CaseHandoverStatus,
	FETCH_ERRORS,
	X_REASON
} from '../../api';
import { apiPostError, ERROR_LEVEL_WARN } from '../../api/apiPostError';
import { SESSION_LIST_TAB, SESSION_LIST_TYPES } from './sessionHelpers';
import type { TypingUser } from './SessionItemComponent';
import { nextTypingUsersState } from './typingUsersState';
import { decodeUsernameSafely } from '../../utils/encryptionHelpers';
import { buildRoomTimeline } from './roomTimeline';
import {
	awaitsDecryption,
	counterpartReaders
} from '../../utils/matrixReadReceipts';
import { MessageItem } from '../message/MessageItemComponent';
import { isMatrixRoom } from '../../utils/matrixRoomUtils';
import { Overlay, OVERLAY_FUNCTIONS, OverlayItem } from '../overlay/Overlay';
import { Button, BUTTON_TYPES } from '../button/Button';
import { logoutAndForgetDevice } from '../logout/logout';
import { ReactComponent as CheckIcon } from '../../resources/img/illustrations/check.svg';
import { takeSelfLeave } from '../groupChat/selfLeaveGuard';
import { ReactComponent as XIcon } from '../../resources/img/illustrations/x.svg';
import './session.styles';
import { ClientEvent, SyncState } from 'matrix-js-sdk';
import useUpdatingRef from '../../hooks/useUpdatingRef';
import { useSearchParam } from '../../hooks/useSearchParams';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { prepareConsultantDataForSelect } from '../sessionAssign/sessionAssignHelper';
import {
	isFeedEvent,
	messageEventEmitter,
	type MessageEventData
} from '../../services/messageEventEmitter';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { getModality, Modality } from './getModality';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { useTeamDiscussionChannel } from '../../hooks/useTeamDiscussionChannel';
import {
	useConversationFeatureSettings,
	useConversationFeatureSettingsSettled
} from '../../hooks/useConversationFeatureSettings';
import {
	isTeamDiscussionAfterAcceptEnabled,
	isTeamDiscussionEnabled
} from '../../utils/conversationFeatureSettings';
import { useMatrixTyping } from './useMatrixTyping';
import {
	chatTransportService,
	MatrixRoomLifecycleChange
} from '../../services/chatTransportService';
import { extractReactionEvents } from '../../utils/matrixTimelineEventFormatter';
import { CaseHandoverCurtain } from './CaseHandoverCurtain';
import {
	isCaseHandoverAccessControlled,
	isCaseHandoverCoAccess,
	isCaseHandoverPending,
	isTeamCase
} from './caseHandoverHelpers';
import { normalizeServerTimestamp } from '../notificationsCenter/timelineTime';
import {
	activityEventCaseHandoverRequestId,
	activityEventSessionId
} from '../notificationsCenter/activityEvent';
import {
	MATRIX_HISTORY_KEYS_IMPORTED_EVENT,
	failedSessionKeys,
	isUndecryptedRoomEvent,
	matrixRoomHistoryKeyTransfer
} from '../../services/matrixRoomHistoryKeyTransfer';
import { DECRYPTION_GRACE_PERIOD_MS } from '../../utils/matrixDecryptionFailure';
import {
	NotificationsContext,
	NotificationFeedItem
} from '../../globalState/provider/NotificationsProvider';
import { CaseHandoverConversation } from '../caseHandover/CaseHandoverConversation';
import { formatToHHMM } from '../../utils/dateHelpers';
import { usePracticeSupervisorsRevision } from '../../practice';
import { useSessionSupervisorsRevision } from './sessionSupervisorsRefresh';
import { isPracticeRoomId } from '../../practice/practiceIds';
import { useCaseHandoverStatusRefresh } from './useCaseHandoverStatusRefresh';
import { HistoryAskCard } from '../historyRequest/HistoryAskCard';
import { useRecoveryRuntimeStatus } from '../../services/recoveryReminderState';
import { HistoryRequestApprovals } from '../historyRequest/HistoryRequestApprovals';

const EMPTY_MESSAGES: MessageItem[] = [];
/** Browsers fire a longer setTimeout immediately. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const TIMELINE_REFRESH_WINDOW_MS = 120;
/** Events read from a side room's (supervision, team) cached timeline. */
const SIDE_ROOM_EVENT_WINDOW = 100;

// Practice rooms (FE#1622) have no keys to fetch; parked in the real
// key-transfer singleton they would be retried on the real client.
// B10: asks only with an unreadable event in hand, naming its Megolm
// session, so the service asks each room once unless a new session fails.
const requestHistoryKeys = (roomId: string, events: readonly unknown[]) => {
	if (isPracticeRoomId(roomId)) return;
	const failedSessions = failedSessionKeys(events);
	if (failedSessions.length === 0) return;
	void matrixRoomHistoryKeyTransfer.requestKeys(roomId, { failedSessions });
};

interface SessionStreamProps {
	readonly: boolean;
	checkMutedUserForThisSession: () => void;
	bannedUsers: string[];
}

export const SessionStream = ({
	readonly,
	checkMutedUserForThisSession,
	bannedUsers
}: SessionStreamProps) => {
	const { t: translate } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();

	const { type, path: listPath } = useContext(SessionTypeContext);
	const { userData } = useContext(UserDataContext);
	const { matrixClientService } = useMatrixClient();
	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	// FE#514 follow-up: `team.discussion.new` notifications deep-link with
	// ?teamDiscussion=1 — the panel then opens expanded instead of collapsed.
	const teamDiscussionParam = useSearchParam<string>('teamDiscussion');
	const channelParam = useSearchParam<string>('channel');
	const teamChannelRequested =
		channelParam === 'team' || teamDiscussionParam === '1';

	// Migrate legacy notification links to the canonical channel route. The
	// team room opens as the side-panel channel, like supervision.
	useEffect(() => {
		if (teamDiscussionParam !== '1') return;
		const params = new URLSearchParams(location.search);
		params.delete('teamDiscussion');
		params.set('channel', 'team');
		navigate(
			{ pathname: location.pathname, search: `?${params.toString()}` },
			{ replace: true }
		);
	}, [location.pathname, location.search, navigate, teamDiscussionParam]);

	// MATRIX MIGRATION: Track component mount/unmount
	useEffect(() => {
		return () => {
			// console.log('🔥 SessionStream UNMOUNTED - Component is being destroyed!');
		};
	}, []);

	const subscribed = useRef(false);
	// Bumped whenever a token refresh swaps the matrix-js-sdk client: the old
	// instance got removeAllListeners(), so every effect holding room
	// listeners depends on this generation to re-attach to the new client.
	const [matrixClientGeneration, setMatrixClientGeneration] = useState(0);
	// The room whose main timeline holds events this device cannot read.
	const [unreadableRoomId, setUnreadableRoomId] = useState<string | null>(
		null
	);
	const initialTimelineHydrationKeyRef = useRef('');
	const [messagesItem, setMessagesItem] = useState(null);
	// WP-B2 (ADR-008): the supervision side room is its own timeline. It is
	// never merged into `messagesItem` — the client-facing list must not
	// contain side-room events — and renders in the SupervisionPanel instead.
	const [supervisionMessages, setSupervisionMessages] = useState<
		MessageItem[]
	>([]);
	// Teamberatung (Frank, 09.09.; FE#514 / ADR-016): the second side room,
	// loaded exactly like the supervision one — its own timeline, never
	// merged into `messagesItem`, and never reachable by the advice seeker.
	const [teamMessageState, setTeamMessageState] = useState<{
		sessionId?: number;
		roomId?: string;
		messages: MessageItem[];
		/** Joined member holding the whole room, and no message in it. */
		knownEmpty?: boolean;
	}>({ messages: [] });
	const [overlayItem, setOverlayItem] = useState<OverlayItem>(null);
	const [isOverlayActive, setIsOverlayActive] = useState(false);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		if (!matrixClientService?.onClientChange) {
			return;
		}

		return matrixClientService.onClientChange(() => {
			setMatrixClientGeneration((generation) => generation + 1);
		});
	}, [matrixClientService]);

	const { activeSession, readActiveSession, refreshActiveSession } =
		useContext(ActiveSessionContext);
	const notificationsContext = useContext(NotificationsContext);
	const handoverSessionId = activeSession.item?.id;
	const handoverActorId = userData?.userId;
	const handoverScope = useMemo(
		() => ({ sessionId: handoverSessionId, actorId: handoverActorId }),
		[handoverSessionId, handoverActorId]
	);
	const committedHandoverScope = useRef<typeof handoverScope | null>(null);
	useLayoutEffect(() => {
		committedHandoverScope.current = handoverScope;
		return () => {
			committedHandoverScope.current = null;
		};
	}, [handoverScope]);
	const [handoverStatusState, setHandoverStatusState] = useState<{
		scope: typeof handoverScope;
		status: CaseHandoverStatus | null;
	} | null>(null);
	// The curtain and history-key gate must fail closed on the first render of a new case or actor.
	const caseHandoverStatus =
		handoverStatusState?.scope === handoverScope
			? handoverStatusState.status
			: null;
	const setCaseHandoverStatus = useCallback(
		(status: CaseHandoverStatus | null) => {
			if (
				committedHandoverScope.current === handoverScope &&
				(!status ||
					String(status.sessionId) ===
						String(handoverScope.sessionId))
			) {
				setHandoverStatusState({ scope: handoverScope, status });
			}
		},
		[handoverScope]
	);
	const [caseHandoverStatusLoading, setCaseHandoverStatusLoading] =
		useState(false);
	const [caseHandoverConsentSubmitting, setCaseHandoverConsentSubmitting] =
		useState(false);
	const [caseHandoverConsentError, setCaseHandoverConsentError] =
		useState('');
	const [unavailableConsentScopeKey, setUnavailableConsentScopeKey] =
		useState<string | null>(null);
	const [
		resolvedCaseHandoverNotificationId,
		setResolvedCaseHandoverNotificationId
	] = useState<string | null>(null);
	const [confirmedConsent, setConfirmedConsent] = useState<{
		notification: NotificationFeedItem;
		status: CaseHandoverStatus;
	} | null>(null);
	const pendingCaseHandoverConsent = useMemo(() => {
		if (
			!hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
			activeSession.isGroup
		) {
			return null;
		}
		const sessionId = activeSession.item?.id;
		return (
			notificationsContext?.notificationFeed.find((item) => {
				if (
					item.id === resolvedCaseHandoverNotificationId ||
					item.eventType !== 'case.handover.consent.requested' ||
					// already answered elsewhere — a read notification must
					// not resurface the consent card on remount
					!!item.readAt
				) {
					return false;
				}
				return activityEventSessionId(item) === sessionId;
			}) || null
		);
	}, [
		activeSession.isGroup,
		activeSession.item?.id,
		notificationsContext?.notificationFeed,
		resolvedCaseHandoverNotificationId,
		userData
	]);
	const displayedConsent =
		pendingCaseHandoverConsent ||
		(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) &&
		!activeSession.isGroup &&
		confirmedConsent?.status.sessionId === activeSession.item?.id
			? confirmedConsent.notification
			: null);

	const displayedConsentMode =
		displayedConsent?.id === confirmedConsent?.notification.id
			? (confirmedConsent?.status.clientConsent ??
				displayedConsent?.params?.clientConsent)
			: displayedConsent?.params?.clientConsent;

	const pendingCaseHandoverRequestId = useMemo(
		() =>
			pendingCaseHandoverConsent
				? activityEventCaseHandoverRequestId(pendingCaseHandoverConsent)
				: null,
		[pendingCaseHandoverConsent]
	);

	// A late decision or fallback belongs only to the committed card that started it.
	// Layout effects run synchronously at commit; a suspended render must not invalidate
	// a decision on the still-visible card.
	const consentScopeKey = JSON.stringify([
		activeSession.item?.id,
		pendingCaseHandoverConsent?.id,
		pendingCaseHandoverRequestId,
		userData.userId
	]);
	const consentScope = useRef({ key: consentScopeKey, generation: 0 });
	useLayoutEffect(() => {
		if (consentScope.current.key !== consentScopeKey) {
			consentScope.current = {
				key: consentScopeKey,
				generation: consentScope.current.generation + 1
			};
		}
		setCaseHandoverConsentSubmitting(false);
		setCaseHandoverConsentError('');
		setUnavailableConsentScopeKey(null);
	}, [consentScopeKey]);
	useLayoutEffect(
		() => () => {
			consentScope.current.generation += 1;
		},
		[]
	);

	const { setConsultantList } = useContext(ConsultantListContext);

	const abortController = useRef<AbortController>(null);
	const hasUserInitiatedStopOrLeaveRequest = useRef<boolean>(false);

	// ADR-008: per-session supervision side room id, resolved for authorized
	// supervisors/consultants. When present we also load its messages into a
	// separate side-room timeline (WP-B2) — the client is never a member of
	// this room and never sees these events in the main stream.
	const [supervisionRoomId, setSupervisionRoomId] = useState<
		string | undefined
	>(undefined);
	const [hasSupervisionAccess, setHasSupervisionAccess] = useState(false);
	/**
	 * FE#514 / ADR-016: the Team-Besprechung room of this session. The
	 * backend hands the id only to consultants of the enquiry's agency
	 * (`TeamDiscussionFacade`: "Participation right = enquiry visibility
	 * right"), and answers 204 while no room exists — so `undefined` here
	 * means "no team channel", exactly as it does for supervision.
	 */
	// FE#2491: read like supervision — the effective platform -> Träger ->
	// Beratungsstelle policy, never the raw tenant value. Until the agency
	// has answered the lookup stays unresolved, so a deep link is not
	// mistaken for a stale route and closed.
	const conversationFeatures =
		useConversationFeatureSettings(getTenantSettings());
	const conversationFeaturesSettled = useConversationFeatureSettingsSettled();
	const teamDiscussionEnabled =
		isTeamDiscussionEnabled(conversationFeatures) &&
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		!activeSession.isGroup &&
		getModality(activeSession) === Modality.AGENCY_COUNSELLING &&
		!!activeSession.item?.id;
	// FE#2491: an open enquiry always switches its team chat on and off; an
	// accepted case only where Träger AND Beratungsstelle keep it after
	// accept. Otherwise accept archives it read-only (ADR-016).
	const canSwitchTeamDiscussion =
		Boolean(activeSession.isEnquiry) ||
		isTeamDiscussionAfterAcceptEnabled(conversationFeatures);
	const {
		discussion: teamDiscussion,
		error: teamDiscussionError,
		resolved: teamDiscussionLookupResolved,
		retry: retryTeamDiscussion,
		switchOn: switchTeamDiscussionOn,
		switchOff: switchTeamDiscussionOff,
		toggling: teamDiscussionToggling,
		toggleError: teamDiscussionToggleError
	} = useTeamDiscussionChannel({
		sessionId: activeSession.item?.id,
		enabled: teamDiscussionEnabled,
		allowCreate: canSwitchTeamDiscussion,
		teamChannelRequested
	});
	const teamDiscussionResolved =
		conversationFeaturesSettled && teamDiscussionLookupResolved;
	const teamRoomId = teamDiscussion?.matrixRoomId;
	const teamMessages =
		teamMessageState.sessionId === activeSession.item?.id &&
		teamMessageState.roomId === teamRoomId
			? teamMessageState.messages
			: EMPTY_MESSAGES;
	const teamRoomKnownEmpty =
		teamMessageState.sessionId === activeSession.item?.id &&
		teamMessageState.roomId === teamRoomId &&
		teamMessageState.knownEmpty === true;
	const [matrixTypingUsers, setMatrixTypingUsers] = useState<TypingUser[]>(
		[]
	);
	const resolvedChatSession = useMemo(
		() => chatTransportService.resolveSession(activeSession),
		[activeSession]
	);
	const isMatrixSession = resolvedChatSession.isMatrixSession;
	const matrixRoomId = resolvedChatSession.matrixRoomId || '';
	// The Matrix rooms this stream reads: the chat and, for members, its
	// supervision and team rooms.
	const streamRoomIds = useMemo(
		() =>
			[matrixRoomId, supervisionRoomId, teamRoomId].filter(
				Boolean
			) as string[],
		[matrixRoomId, supervisionRoomId, teamRoomId]
	);
	const isConsultant = hasUserAuthority(
		AUTHORITIES.CONSULTANT_DEFAULT,
		userData
	);
	const recoveryStatus = useRecoveryRuntimeStatus(
		matrixClientService?.getClient()?.getUserId() ?? ''
	);
	// The room whose messages stayed unreadable. While a page loads, a message
	// arrives or a new device gets its keys, they are locked for a moment and
	// open by themselves; asking the counsellor would be wrong then (#2893).
	const [lockedRoomId, setLockedRoomId] = useState<string | null>(null);
	const isRecovering = recoveryStatus === 'pending';
	useEffect(() => {
		if (!unreadableRoomId) {
			setLockedRoomId(null);
			return;
		}
		// Only delays the card. One that already shows stays: a token refresh
		// runs the recovery again and must not close a request being written.
		if (isRecovering) return;
		const timer = window.setTimeout(
			() => setLockedRoomId(unreadableRoomId),
			DECRYPTION_GRACE_PERIOD_MS
		);
		return () => window.clearTimeout(timer);
	}, [unreadableRoomId, isRecovering]);
	// The chat's typing rule, shared with the Activity Timeline preview (#1824).
	const handleSessionTyping = useMatrixTyping(
		isMatrixSession ? matrixRoomId : null
	);

	const caseHandoverGateNeeded = useMemo(
		() =>
			isCaseHandoverAccessControlled({
				activeSession,
				userData,
				type
			}),
		[activeSession, type, userData]
	);
	const caseHandoverCurtainNeeded =
		caseHandoverGateNeeded && !hasSupervisionAccess;
	const mayRequestHistoryKeys =
		!caseHandoverCurtainNeeded ||
		caseHandoverStatus?.canViewContent === true;

	// Practice only: bumps when the learner adds a supervisor under this case.
	const practiceSupervisorsRevision = usePracticeSupervisorsRevision();
	// #2386: bumps when accepting this enquiry attached a standing supervisor.
	const sessionSupervisorsRevision = useSessionSupervisorsRevision(
		activeSession.item?.id
	);

	// ADR-008: supervision is per 1:1 case. A group chat's id is a chat id
	// from another sequence and may name an unrelated case's side room.
	const supervisionLookupSessionId = supervisionSessionIdOf(activeSession);

	// ADR-008: resolve the per-session supervision side room id for members.
	// The backend only returns supervisor entries (with the side room id) to
	// authorized callers, so non-members never receive one and asides stay
	// invisible to them. The security boundary is Matrix room membership.
	useEffect(() => {
		let cancelled = false;
		const sessionId = supervisionLookupSessionId;

		setSupervisionRoomId(undefined);
		setHasSupervisionAccess(false);

		if (
			!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
			!sessionId
		) {
			return () => {
				cancelled = true;
			};
		}

		apiGetSessionSupervisors(sessionId)
			.then((supervisors) => {
				if (cancelled) {
					return;
				}
				const sideRoomId = supervisors.find(
					(s) => s.matrixRoomId
				)?.matrixRoomId;
				setHasSupervisionAccess(
					supervisors.some(
						(supervisor) =>
							String(supervisor.supervisorConsultantId) ===
							String(userData.userId)
					)
				);
				setSupervisionRoomId(sideRoomId || undefined);
			})
			.catch(() => {
				if (!cancelled) {
					setHasSupervisionAccess(false);
					setSupervisionRoomId(undefined);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [
		supervisionLookupSessionId,
		userData,
		practiceSupervisorsRevision,
		sessionSupervisorsRevision
	]);

	const askerMatrixUserId = activeSession.item?.askerMatrixUserId;
	const consultantMatrixUserId = activeSession.item?.consultantMatrixUserId;
	const fetchSessionMessages = useCallback(
		(forceCaseHandoverAccess = false): Promise<boolean> => {
			if (abortController.current) {
				abortController.current.abort();
			}

			abortController.current = new AbortController();

			if (
				caseHandoverCurtainNeeded &&
				!forceCaseHandoverAccess &&
				!caseHandoverStatus?.canViewContent
			) {
				setMessagesItem({ messages: [] });
				setSupervisionMessages([]);
				setLoading(false);
				return Promise.resolve(false);
			}

			// Matrix-backed sessions must hydrate from the local Matrix SDK timeline.
			// Pulling message history through ORISO REST would move decrypted/plaintext
			// bodies outside the room encryption boundary.
			if (resolvedChatSession.isMatrixSession) {
				const resolvedMatrixRoomId = resolvedChatSession.matrixRoomId;
				const encryptedFallbackText = translate(
					'e2ee.message.encryption.text'
				);

				const loadRoomEvents = (roomId?: string | null) => {
					if (!roomId) {
						return [];
					}
					return chatTransportService.getMatrixRoomMessages(
						roomId,
						roomId === resolvedMatrixRoomId
							? Infinity
							: SIDE_ROOM_EVENT_WINDOW
					);
				};

				const clientEvents = loadRoomEvents(resolvedMatrixRoomId);
				// ADR-008 / WP-B2: the supervision side room is loaded for
				// members but kept as its own timeline (SupervisionPanel).
				// The client is never a member of the side room, so it never
				// loads these.
				const supervisionEvents = supervisionRoomId
					? loadRoomEvents(supervisionRoomId)
					: [];
				// The Teamberatung room, same treatment (FE#514 / ADR-016).
				const teamEvents = teamRoomId ? loadRoomEvents(teamRoomId) : [];
				setUnreadableRoomId(
					resolvedMatrixRoomId &&
						(clientEvents as any[]).some(isUndecryptedRoomEvent)
						? resolvedMatrixRoomId
						: null
				);
				if (mayRequestHistoryKeys) {
					[
						[resolvedMatrixRoomId, clientEvents],
						[supervisionRoomId, supervisionEvents],
						[teamRoomId, teamEvents]
					].forEach(([roomId, events]) => {
						if (roomId) {
							requestHistoryKeys(
								roomId as string,
								events as unknown[]
							);
						}
					});
				}
				// One pipeline for every room, shared with the Activity
				// Timeline preview (#420) — see `buildRoomTimeline`.
				const prepareRoomMessages = (
					events: any[],
					roomId?: string | null
				): any[] => {
					const matrixRoom = roomId
						? chatTransportService.getMatrixRoom(roomId)
						: null;
					return buildRoomTimeline(
						events,
						roomId,
						matrixRoom,
						encryptedFallbackText,
						// FE#1802: in the 1:1 room only the session
						// counterpart's receipt makes an own message "read".
						roomId === resolvedMatrixRoomId
							? counterpartReaders(
									{
										isGroup: activeSession.isGroup,
										item: {
											askerMatrixUserId,
											consultantMatrixUserId
										}
									},
									(matrixRoom as any)?.myUserId
								)
							: undefined
					);
				};
				// Reactions (m.annotation, #435): a distinct event type,
				// collected separately from the formatted message list.
				// Side-room reactions stay out of the client timeline; the
				// panel renders its bubbles without reactions.
				const reactionEvents = [...extractReactionEvents(clientEvents)];
				// Moderator blurs (#2229): position-only events next to the
				// message, folded onto it here; a lifted blur is redacted.
				const passageBlurs = groupPassageBlurs(
					extractPassageBlurEvents(clientEvents)
				);

				setMessagesItem({
					messages: withPassageBlurs(
						prepareRoomMessages(clientEvents, resolvedMatrixRoomId),
						passageBlurs
					),
					reactionEvents,
					passageBlurSenders: new Map(
						[...passageBlurs.values()]
							.flat()
							.map((blur) => [blur.id, blur.senderId])
					)
				});
				setSupervisionMessages(
					supervisionRoomId
						? prepareRoomMessages(
								supervisionEvents,
								supervisionRoomId
							)
						: []
				);
				const preparedTeamMessages = teamRoomId
					? prepareRoomMessages(teamEvents, teamRoomId)
					: [];
				setTeamMessageState({
					sessionId: activeSession.item?.id,
					roomId: teamRoomId,
					messages: preparedTeamMessages,
					knownEmpty: teamRoomId
						? isTeamRoomKnownEmpty({
								membership:
									chatTransportService.getMyMatrixRoomMembership(
										teamRoomId
									),
								messageCount: preparedTeamMessages.length,
								// A full window may hide older messages that
								// are cached but outside it (PR #2706 review).
								windowTruncated:
									teamEvents.length >= SIDE_ROOM_EVENT_WINDOW,
								hasMoreOnServer:
									chatTransportService.getMatrixRoomHistoryState(
										teamRoomId
									).hasMoreOnServer
							})
						: false
				});
				setLoading(false);
				return Promise.resolve(true);
			}

			// Sessions without a Matrix room (stale pre-migration data) render
			// an empty history instead of pulling messages from a removed backend.
			setMessagesItem({ messages: [] });
			setSupervisionMessages([]);
			setTeamMessageState({
				sessionId: activeSession.item?.id,
				messages: []
			});
			setLoading(false);
			return Promise.resolve(true);
		},
		[
			caseHandoverCurtainNeeded,
			caseHandoverStatus?.canViewContent,
			mayRequestHistoryKeys,
			resolvedChatSession,
			activeSession.item?.id,
			activeSession.isGroup,
			askerMatrixUserId,
			consultantMatrixUserId,
			supervisionRoomId,
			teamRoomId,
			translate
		]
	);
	const fetchSessionMessagesRef = useUpdatingRef(fetchSessionMessages);
	const historyScope = `${userData?.userId}:${matrixClientGeneration}:${activeSession.item.id}:${resolvedChatSession.matrixRoomId}`;
	const historyScopeRef = useRef(historyScope);
	historyScopeRef.current = historyScope;
	const loadEarlierMessages = useCallback(async () => {
		const roomId = resolvedChatSession.matrixRoomId;
		if (!roomId || !mayRequestHistoryKeys || isPracticeRoomId(roomId))
			return false;
		const hasMore =
			await chatTransportService.loadEarlierMatrixRoomMessages(roomId);
		if (historyScopeRef.current !== historyScope) return false;
		await fetchSessionMessagesRef.current();
		return hasMore;
	}, [
		historyScope,
		historyScopeRef,
		fetchSessionMessagesRef,
		mayRequestHistoryKeys,
		resolvedChatSession.matrixRoomId
	]);

	useEffect(() => {
		const onHistoryKeysImported = (rawEvent: Event) => {
			const importedRoomId = (rawEvent as CustomEvent)?.detail?.roomId;
			if (
				[
					resolvedChatSession.matrixRoomId,
					supervisionRoomId,
					teamRoomId
				].includes(importedRoomId)
			) {
				void fetchSessionMessagesRef.current(true);
			}
		};
		window.addEventListener(
			MATRIX_HISTORY_KEYS_IMPORTED_EVENT,
			onHistoryKeysImported
		);
		return () =>
			window.removeEventListener(
				MATRIX_HISTORY_KEYS_IMPORTED_EVENT,
				onHistoryKeysImported
			);
	}, [
		fetchSessionMessagesRef,
		resolvedChatSession.matrixRoomId,
		supervisionRoomId,
		teamRoomId
	]);

	const setSessionRead = useCallback(() => {
		if (readonly) {
			return;
		}

		readActiveSession();
	}, [readActiveSession, readonly]);

	// FE#1802: a message that arrives while the conversation is open counts as
	// read only once the person can see it. A hidden tab, or a phone side panel
	// covering the chat, defers the receipt until the chat is visible again; otherwise the other side would see
	// "read" for a message nobody looked at.
	const setSessionReadRef = useRef(setSessionRead);
	setSessionReadRef.current = setSessionRead;
	const arrivalReadPendingRef = useRef(false);
	// Phone: a side panel can cover the main chat while this stays mounted.
	const mainChatHiddenRef = useRef(false);
	// A deferred read must not outlive the content access it was earned under
	// (case-handover curtain).
	const mayViewContentRef = useRef(mayRequestHistoryKeys);
	mayViewContentRef.current = mayRequestHistoryKeys;
	const readArrivedMessages = useCallback(() => {
		if (!mayViewContentRef.current) {
			arrivalReadPendingRef.current = false;
			return;
		}
		if (
			document.visibilityState === 'hidden' ||
			mainChatHiddenRef.current
		) {
			arrivalReadPendingRef.current = true;
			return;
		}
		arrivalReadPendingRef.current = false;
		setSessionReadRef.current();
	}, []);
	useEffect(() => {
		const handleVisibilityChange = () => {
			if (arrivalReadPendingRef.current) readArrivedMessages();
		};
		document.addEventListener('visibilitychange', handleVisibilityChange);
		return () =>
			document.removeEventListener(
				'visibilitychange',
				handleVisibilityChange
			);
	}, [readArrivedMessages]);
	// A deferred read belongs to one conversation under one content access;
	// drop it when either changes (not when listeners merely re-attach, e.g.
	// once the supervision side room is known).
	const deferredReadRoomId = resolvedChatSession.matrixRoomId;
	useEffect(
		() => () => {
			arrivalReadPendingRef.current = false;
		},
		[deferredReadRoomId, mayRequestHistoryKeys]
	);
	const handleMainChatHiddenChange = useCallback(
		(hidden: boolean) => {
			mainChatHiddenRef.current = hidden;
			if (!hidden && arrivalReadPendingRef.current) readArrivedMessages();
		},
		[readArrivedMessages]
	);

	const loadAfterCaseHandoverGranted = useCallback(() => {
		setLoading(true);
		return fetchSessionMessagesRef
			.current(true)
			.then(() => setSessionRead())
			.catch(() => setMessagesItem({ messages: [] }))
			.finally(() => setLoading(false));
	}, [fetchSessionMessagesRef, setSessionRead]);
	// FE#2545: the gate effect below must re-run for a new session or gate,
	// not for a new loader identity. A rerun clears the loaded history and
	// reloads only behind a gate, so an accepted live chat lost its messages.
	const loadAfterCaseHandoverGrantedRef = useRef(
		loadAfterCaseHandoverGranted
	);
	loadAfterCaseHandoverGrantedRef.current = loadAfterCaseHandoverGranted;
	useCaseHandoverStatusRefresh({
		enabled:
			caseHandoverCurtainNeeded &&
			String(caseHandoverStatus?.sessionId) ===
				String(activeSession.item?.id) &&
			isCaseHandoverPending(caseHandoverStatus?.status),
		sessionId: activeSession.item?.id,
		notifications: notificationsContext?.notificationFeed,
		onStatus: setCaseHandoverStatus
	});

	const refreshTeamCaseOwner =
		caseHandoverGateNeeded &&
		isTeamCase(activeSession.item) &&
		caseHandoverStatus?.status === 'GRANTED' &&
		caseHandoverStatus.canViewContent &&
		(caseHandoverStatus.auditOutcome === 'ACTIVE_OWNER' ||
			caseHandoverStatus.accessType === 'TAKEOVER');
	useEffect(() => {
		if (refreshTeamCaseOwner) {
			// The active owner status is authoritative, but the composer also needs the session DTO.
			void refreshActiveSession?.();
		}
	}, [handoverScope, refreshActiveSession, refreshTeamCaseOwner]);

	useEffect(() => {
		setMessagesItem({ messages: [] });
	}, [handoverScope]);

	useEffect(() => {
		let cancelled = false;
		const { sessionId } = handoverScope;
		const isCurrent = () =>
			!cancelled && committedHandoverScope.current === handoverScope;

		setCaseHandoverStatus(null);

		if (!caseHandoverCurtainNeeded || !sessionId) {
			if (caseHandoverGateNeeded && hasSupervisionAccess && sessionId) {
				setCaseHandoverStatus({
					sessionId,
					status: 'AUTHORIZED_SUPERVISOR',
					canViewContent: true,
					clientConsentRequired: false,
					auditOutcome: 'AUTHORIZED_SUPERVISOR'
				});
				void loadAfterCaseHandoverGrantedRef.current();
			}
			setCaseHandoverStatusLoading(false);
			return () => {
				cancelled = true;
			};
		}

		setMessagesItem({ messages: [] });
		setCaseHandoverStatusLoading(true);

		apiGetCaseHandoverStatus(sessionId)
			.then((nextStatus) => {
				if (!isCurrent()) {
					return;
				}
				if (String(nextStatus.sessionId) !== String(sessionId)) {
					setCaseHandoverStatus({
						sessionId,
						status: 'DENIED',
						canViewContent: false,
						clientConsentRequired: false,
						auditOutcome: 'ACCESS_DENIED'
					});
					setLoading(false);
					return;
				}
				setCaseHandoverStatus(nextStatus);
				if (nextStatus.canViewContent) {
					loadAfterCaseHandoverGrantedRef.current();
				} else {
					setLoading(false);
				}
			})
			.catch(() => {
				if (!isCurrent()) {
					return;
				}
				setCaseHandoverStatus({
					sessionId,
					status: 'DENIED',
					canViewContent: false,
					clientConsentRequired: false,
					auditOutcome: 'ACCESS_DENIED'
				});
				setLoading(false);
			})
			.finally(() => {
				if (isCurrent()) {
					setCaseHandoverStatusLoading(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [
		handoverScope,
		caseHandoverCurtainNeeded,
		caseHandoverGateNeeded,
		hasSupervisionAccess,
		setCaseHandoverStatus
	]);

	// #200: co-access ends at `expiresAt` and the backend then denies, but an
	// open tab never asks again — re-ask once, 5 s after expiry, so the curtain
	// closes. ponytail: one re-fetch; a client clock >5 s ahead of the server
	// leaves the tab open until reload.
	const coAccessExpiresAt = isCaseHandoverCoAccess(caseHandoverStatus)
		? caseHandoverStatus?.expiresAt
		: undefined;
	useEffect(() => {
		const sessionId = activeSession.item?.id;
		const refetchAt =
			new Date(
				normalizeServerTimestamp(coAccessExpiresAt || '')
			).getTime() + 5_000;
		if (!sessionId || Number.isNaN(refetchAt)) {
			return;
		}

		let cancelled = false;
		let timer: ReturnType<typeof setTimeout>;
		const schedule = () => {
			const delay = refetchAt - Date.now();
			if (delay > MAX_TIMEOUT_MS) {
				timer = setTimeout(schedule, MAX_TIMEOUT_MS);
				return;
			}
			timer = setTimeout(
				() => {
					apiGetCaseHandoverStatus(sessionId)
						.then((nextStatus) => {
							if (!cancelled) {
								setCaseHandoverStatus(nextStatus);
							}
						})
						.catch(() => {});
				},
				Math.max(0, delay)
			);
		};
		schedule();

		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [activeSession.item?.id, coAccessExpiresAt, setCaseHandoverStatus]);

	// Real-time message sync via the Matrix timeline listener.
	useEffect(() => {
		// Only for Matrix sessions.
		if (!resolvedChatSession.isMatrixSession) {
			return;
		}
		const clientRoomId = resolvedChatSession.matrixRoomId;

		if (!clientRoomId) {
			return;
		}
		if (!mayRequestHistoryKeys) {
			return;
		}

		// ADR-008: listen on the client room AND (for members) the supervision
		// side room, so newly-sent asides appear live for authorized viewers.
		const watchedRoomIds = streamRoomIds;
		const initialHydrationKey = `${matrixClientGeneration}:${watchedRoomIds.join('|')}`;

		let retryTimer: number | null = null;
		let earlierRefreshTimer: number | null = null;
		let trailingRefreshTimer: number | null = null;
		let receiptRefreshTimer: number | null = null;
		let arrivalReadTimer: number | null = null;
		let detachTimelineListeners: Array<() => void> = [];
		let lastRefreshAt = 0;
		const cancelTrailingRefresh = () => {
			if (trailingRefreshTimer !== null) {
				window.clearTimeout(trailingRefreshTimer);
				trailingRefreshTimer = null;
			}
		};
		const refreshMessages = () => {
			cancelTrailingRefresh();
			lastRefreshAt = Date.now();
			fetchSessionMessages().catch(() => {
				// keep UI stable if a timeline event races with navigation
			});
		};

		const attachTimelineListeners = () => {
			const handleMatrixTimeline = (
				event: any,
				room: any,
				toStartOfTimeline: boolean
			) => {
				if (!watchedRoomIds.includes(room?.roomId)) {
					return;
				}

				const eventType = event?.getType?.();
				if (
					eventType !== 'm.room.message' &&
					eventType !== 'm.room.encrypted' &&
					// Reactions (m.annotation, #435): a reaction add/remove is
					// not a message, but still needs a live refresh so
					// aggregateReactions() picks it up for other members.
					eventType !== 'm.reaction' &&
					// A moderator's blur (#2229) shows for everyone at once.
					eventType !== PASSAGE_BLUR_EVENT_TYPE &&
					eventType !== 'm.room.redaction'
				) {
					return;
				}

				// FE#1802: the receipt was sent once when the conversation
				// opened; a later message from the other side needs its own,
				// or its sender keeps seeing "sent" while it is on screen.
				if (
					!toStartOfTimeline &&
					room?.roomId === clientRoomId &&
					eventType !== 'm.reaction' &&
					eventType !== PASSAGE_BLUR_EVENT_TYPE &&
					eventType !== 'm.room.redaction' &&
					event?.getSender?.() !== room?.myUserId &&
					// Only a message the person can read counts; the transport
					// calls again once decryption succeeds.
					!awaitsDecryption(event) &&
					arrivalReadTimer === null
				) {
					arrivalReadTimer = window.setTimeout(() => {
						arrivalReadTimer = null;
						readArrivedMessages();
					}, 0);
				}

				if (toStartOfTimeline) {
					if (earlierRefreshTimer === null) {
						earlierRefreshTimer = window.setTimeout(() => {
							earlierRefreshTimer = null;
							refreshMessages();
						}, 0);
					}
					return;
				}

				// Read once more at the end of the window for encrypted or metadata
				// events that arrived since the latest read. Clear messages still
				// refresh immediately, including after delayed Matrix decryption.
				const remaining =
					TIMELINE_REFRESH_WINDOW_MS - (Date.now() - lastRefreshAt);
				if (eventType !== 'm.room.message' && remaining > 0) {
					if (trailingRefreshTimer === null) {
						trailingRefreshTimer = window.setTimeout(
							refreshMessages,
							remaining
						);
					}
					return;
				}
				refreshMessages();
			};

			const detachers = watchedRoomIds
				.map((roomId) =>
					chatTransportService.onMatrixTimeline(
						roomId,
						handleMatrixTimeline
					)
				)
				.filter(Boolean) as Array<() => void>;
			// A deletion (ours included) must show at once, not with the next
			// unrelated event: refresh when the SDK marks the message redacted.
			// Not refreshMessages(): stamping lastRefreshAt would delay an
			// encrypted message arriving in the same sync batch.
			const handleRedaction = () => {
				fetchSessionMessages().catch(() => {
					// keep UI stable if a redaction races with navigation
				});
			};
			const redactionDetachers = watchedRoomIds
				.map((roomId) =>
					chatTransportService.onMatrixRedaction(
						roomId,
						handleRedaction
					)
				)
				.filter(Boolean) as Array<() => void>;

			// Only consider attach successful once every watched room is bound.
			if (
				detachers.length !== watchedRoomIds.length ||
				redactionDetachers.length !== watchedRoomIds.length
			) {
				[...detachers, ...redactionDetachers].forEach((detach) =>
					detach()
				);
				return false;
			}

			// A peer's read receipt flips own messages to "read" (FE#1802).
			const handleReadReceipt = () => {
				if (receiptRefreshTimer !== null) return;
				receiptRefreshTimer = window.setTimeout(() => {
					receiptRefreshTimer = null;
					// Not refreshMessages(): stamping lastRefreshAt would delay a
					// reaction or redaction arriving in the next 120 ms.
					fetchSessionMessages().catch(() => {
						// keep UI stable if a receipt races with navigation
					});
				}, 0);
			};
			watchedRoomIds.forEach((roomId) => {
				const detach = chatTransportService.onMatrixReadReceipt(
					roomId,
					handleReadReceipt
				);
				if (detach) detachers.push(detach);
			});

			detachTimelineListeners = [...detachers, ...redactionDetachers];
			// Initial-sync events may already be cached before this listener attaches.
			// Hydrate once after every successful attachment so late-join decryption
			// failures can trigger their room-key request after the room exists.
			if (
				initialTimelineHydrationKeyRef.current !== initialHydrationKey
			) {
				initialTimelineHydrationKeyRef.current = initialHydrationKey;
				// The refresh asks for history keys when the timeline holds an
				// unreadable event, in either shape (isUndecryptedRoomEvent). B10:
				// opening a readable conversation asks nobody; before, every
				// opening sent a request to each member device.
				refreshMessages();
			}
			return true;
		};

		// Try immediately, then retry until the Matrix client is ready.
		// Cap the retries so a client that never initializes stops spinning
		// silently (20 attempts * 500ms = 10s) and surfaces a diagnostic.
		const MAX_ATTACH_ATTEMPTS = 20;
		let attachAttempts = 0;
		if (!attachTimelineListeners()) {
			retryTimer = window.setInterval(() => {
				attachAttempts += 1;
				if (attachTimelineListeners()) {
					if (retryTimer) {
						window.clearInterval(retryTimer);
						retryTimer = null;
					}
					return;
				}
				if (attachAttempts >= MAX_ATTACH_ATTEMPTS) {
					if (retryTimer) {
						window.clearInterval(retryTimer);
						retryTimer = null;
					}
					const attachError = new Error(
						`SessionStream: gave up attaching Matrix timeline listener for room ${matrixRoomId} after ${MAX_ATTACH_ATTEMPTS} attempts (Matrix client never became ready)`
					) as Error & { level?: typeof ERROR_LEVEL_WARN };
					attachError.level = ERROR_LEVEL_WARN;
					apiPostError(attachError).catch(() => undefined);
				}
			}, 500);
		}

		return () => {
			if (retryTimer) {
				window.clearInterval(retryTimer);
			}
			if (earlierRefreshTimer !== null)
				window.clearTimeout(earlierRefreshTimer);
			cancelTrailingRefresh();
			if (receiptRefreshTimer !== null)
				window.clearTimeout(receiptRefreshTimer);
			if (arrivalReadTimer !== null)
				window.clearTimeout(arrivalReadTimer);
			detachTimelineListeners.forEach((detach) => detach());
		};
		// matrixRoomId is derived from resolvedChatSession (already a dep).
		// The first service can arrive after polling ends. Client generation
		// also re-attaches listeners when token refresh replaces the SDK client.
	}, [
		resolvedChatSession,
		streamRoomIds,
		fetchSessionMessages,
		matrixRoomId,
		matrixClientService,
		matrixClientGeneration,
		mayRequestHistoryKeys,
		readArrivedMessages
	]);

	const groupChatStoppedOverlay: OverlayItem = useMemo(
		() => ({
			svg: CheckIcon,
			headline: translate('groupChat.stopped.overlay.headline'),
			buttonSet: [
				{
					label: translate('groupChat.stopped.overlay.button1Label'),
					function: OVERLAY_FUNCTIONS.REDIRECT,
					type: BUTTON_TYPES.PRIMARY
				},
				{
					label: translate('groupChat.stopped.overlay.button2Label'),
					function: OVERLAY_FUNCTIONS.LOGOUT,
					type: BUTTON_TYPES.SECONDARY
				}
			]
		}),
		[translate]
	);

	// #1923: a ban leaves the group running; say "removed", not "ended".
	const groupChatRemovedOverlay: OverlayItem = useMemo(
		() => ({
			...groupChatStoppedOverlay,
			svg: XIcon,
			illustrationBackground: 'error',
			headline: translate('groupChat.removed.overlay.headline')
		}),
		[groupChatStoppedOverlay, translate]
	);

	// Restores the "subscription removed" UX on
	// Matrix signals (own membership -> leave/ban after a kick, ban or admin
	// room purge; m.room.tombstone when a room is shut down/replaced):
	// - group chat ended: "group chat stopped" overlay, unless this user
	//   initiated the stop/leave (SessionMenu already shows its own overlay);
	// - 1:1 participant removed (e.g. session reassignment): redirect back
	//   to the session list.
	const handleMatrixRoomLifecycle = useUpdatingRef(
		useCallback(
			(change: MatrixRoomLifecycleChange) => {
				if (activeSession.isGroup) {
					if (hasUserInitiatedStopOrLeaveRequest.current) {
						hasUserInitiatedStopOrLeaveRequest.current = false;
					} else {
						setOverlayItem(
							change.type === 'myMembership' &&
								change.membership === 'ban'
								? groupChatRemovedOverlay
								: groupChatStoppedOverlay
						);
						setIsOverlayActive(true);
					}
				} else if (type === SESSION_LIST_TYPES.MY_SESSION) {
					navigate(listPath);
				}
			},
			[
				activeSession.isGroup,
				groupChatRemovedOverlay,
				groupChatStoppedOverlay,
				listPath,
				navigate,
				type
			]
		)
	);

	useEffect(() => {
		if (!isMatrixSession || !matrixRoomId) {
			return;
		}

		let retryTimer: number | null = null;
		let detachLifecycleListener: (() => void) | null = null;

		const attachLifecycleListener = () => {
			detachLifecycleListener =
				chatTransportService.onMatrixRoomLifecycle(
					matrixRoomId,
					(change) =>
						takeSelfLeave(matrixRoomId) ||
						handleMatrixRoomLifecycle.current(change)
				);
			return Boolean(detachLifecycleListener);
		};

		// Try immediately, then retry until Matrix client is ready — but cap the
		// attempts so a client that never initializes can't spin this interval
		// forever silently (same hazard as the timeline-attach retry above).
		const MAX_ATTACH_ATTEMPTS = 20;
		let attachAttempts = 0;
		if (!attachLifecycleListener()) {
			retryTimer = window.setInterval(() => {
				attachAttempts += 1;
				if (attachLifecycleListener() && retryTimer) {
					window.clearInterval(retryTimer);
					retryTimer = null;
					return;
				}
				if (attachAttempts >= MAX_ATTACH_ATTEMPTS) {
					if (retryTimer) {
						window.clearInterval(retryTimer);
						retryTimer = null;
					}
					const attachError = new Error(
						`SessionStream: gave up attaching Matrix room lifecycle listener for room ${matrixRoomId} after ${MAX_ATTACH_ATTEMPTS} attempts (Matrix client never became ready)`
					);
					(attachError as any).level = ERROR_LEVEL_WARN;
					apiPostError(attachError).catch(() => undefined);
				}
			}, 500);
		}

		return () => {
			if (retryTimer) {
				window.clearInterval(retryTimer);
			}
			detachLifecycleListener?.();
		};
		// Re-attach on the first service publication and on SDK client swaps.
	}, [
		isMatrixSession,
		matrixRoomId,
		handleMatrixRoomLifecycle,
		matrixClientService,
		matrixClientGeneration
	]);

	useEffect(() => {
		if (!isMatrixSession || !matrixRoomId) {
			setMatrixTypingUsers([]);
			return;
		}

		const matrixClient = matrixClientService?.getClient?.();
		if (!matrixClient) {
			setMatrixTypingUsers([]);
			return;
		}
		// Without a live sync no typing change can arrive, so what is shown
		// would freeze: show nobody until sync is back.
		const isSyncHealthy = () => {
			const state = matrixClient.getSyncState?.();
			return (
				!state ||
				state === SyncState.Prepared ||
				state === SyncState.Syncing ||
				state === SyncState.Catchup
			);
		};
		const updateMatrixTypingUsers = () => {
			const room = matrixClient.getRoom?.(matrixRoomId);
			if (!room || !isSyncHealthy()) {
				setMatrixTypingUsers((previous) =>
					nextTypingUsersState(previous, [])
				);
				return;
			}

			const currentUserId = matrixClient.getUserId?.();
			const roomMembers = room.getMembers?.() || [];
			const nextTypingUsers = roomMembers
				// Matrix's own typing state, not the age of an event: the server
				// sends `m.typing` only when the set of typing people changes,
				// so someone who keeps typing sends no new one. The sender ends
				// typing after a pause or when the page goes away; the server
				// timeout (MATRIX_TYPING_SERVER_TIMEOUT_MS) covers the rest.
				.filter(
					(member: any) =>
						Boolean(member?.userId) &&
						member.userId !== currentUserId &&
						Boolean(member?.typing)
				)
				.map((member: any): TypingUser => {
					const matrixUserId = `${member?.userId || ''}`;
					const matrixUserName = matrixUserId
						.split(':')[0]
						.replace(/^@/, '');
					// The member name is the login, often encoded like the
					// message sender's; the session's name is resolved later.
					const name = decodeUsernameSafely(
						`${
							member?.name ||
							member?.rawDisplayName ||
							matrixUserName ||
							matrixUserId
						}`.trim()
					);
					return { userId: matrixUserId, name };
				})
				.filter(
					(user: TypingUser, index: number, source: TypingUser[]) =>
						user.name &&
						source.findIndex(
							(other) => other.userId === user.userId
						) === index
				);

			// `RoomMember.typing` fires for every typing change in the room,
			// the echo of one's own typing included. An unchanged list must
			// not re-render the open chat (#2860: it shares the main thread with
			// a running call).
			setMatrixTypingUsers((previous) =>
				nextTypingUsersState(previous, nextTypingUsers)
			);
		};

		const handleRoomMemberTyping = (_event: any, member: any) => {
			if (member?.roomId && member.roomId !== matrixRoomId) {
				return;
			}
			updateMatrixTypingUsers();
		};

		(matrixClient as any).on('RoomMember.typing', handleRoomMemberTyping);
		// The SDK emits SYNCING after every sync response; only a change of
		// state matters here, so the view does not re-render on each one.
		const handleSyncStateChange = (
			state: SyncState,
			prevState: SyncState | null
		) => {
			if (state !== prevState) updateMatrixTypingUsers();
		};
		matrixClient.on(ClientEvent.Sync, handleSyncStateChange);
		updateMatrixTypingUsers();

		return () => {
			(matrixClient as any).off(
				'RoomMember.typing',
				handleRoomMemberTyping
			);
			matrixClient.off(ClientEvent.Sync, handleSyncStateChange);
			setMatrixTypingUsers([]);
		};
		// matrixClientGeneration re-attaches after a token-refresh client swap.
	}, [
		isMatrixSession,
		matrixRoomId,
		matrixClientService,
		matrixClientGeneration
	]);

	useEffect(() => {
		// Which events reload this stream's Matrix room timeline.
		const isForThisStream = ({
			roomId,
			sessionId,
			changedSessionId,
			refreshMatrixRoomIds,
			...event
		}: MessageEventData): boolean => {
			const activeMatrixRoomId = isMatrixRoom(activeSession.rid)
				? activeSession.rid
				: activeSession.item?.matrixRoomId || '';
			const activeRid = activeSession.rid || '';
			const activeSessionId = activeSession.item?.id;
			const isActiveSession = (id?: number) =>
				Boolean(
					id &&
						activeSessionId &&
						Number(id) === Number(activeSessionId)
				);

			// #2862: a deferred refresh names the rooms that received messages.
			if (refreshMatrixRoomIds) {
				return refreshMatrixRoomIds.some((id) =>
					streamRoomIds.includes(id)
				);
			}
			// #2916: the feed changes for every conversation; it reloads this
			// stream only when it names this session.
			if (isFeedEvent(event)) {
				return isActiveSession(changedSessionId);
			}
			if (roomId || sessionId) {
				return Boolean(
					(roomId &&
						(roomId === activeMatrixRoomId ||
							roomId === activeRid)) ||
						isActiveSession(sessionId)
				);
			}
			// Room-less refreshes from this app (accepting, rejecting, a case
			// handover) still reload the open chat.
			return true;
		};

		const handleLiveMessageEvent = (event: MessageEventData) => {
			const belongsToActiveSession = isForThisStream(event);

			if (!belongsToActiveSession) {
				return;
			}

			fetchSessionMessages().catch(() => {
				// keep UI stable when a live refresh races with route/session changes
			});
		};

		messageEventEmitter.on(handleLiveMessageEvent);
		return () => {
			messageEventEmitter.off(handleLiveMessageEvent);
		};
	}, [
		activeSession.rid,
		activeSession.item?.id,
		activeSession.item?.matrixRoomId,
		streamRoomIds,
		fetchSessionMessages
	]);

	// Hard fallback: keep Matrix sessions in sync even if a live event is missed.
	// 60s is safe because Room.timeline and messageEventEmitter cover real-time updates.
	const MESSAGE_FALLBACK_INTERVAL_MS = 60_000;
	useEffect(() => {
		if (!isMatrixSession || !activeSession.item?.id) {
			return;
		}

		const intervalId = window.setInterval(() => {
			if (typeof document !== 'undefined' && document.hidden) {
				return;
			}
			// Skip when Matrix is actively syncing — real-time events are flowing.
			const matrixSyncState = matrixClientService
				?.getClient?.()
				?.getSyncState();
			if (matrixSyncState === 'SYNCING') {
				return;
			}
			fetchSessionMessages().catch(() => {
				// keep UI stable on intermittent network/session race conditions
			});
		}, MESSAGE_FALLBACK_INTERVAL_MS);

		return () => {
			window.clearInterval(intervalId);
		};
	}, [
		isMatrixSession,
		activeSession.item?.id,
		fetchSessionMessages,
		matrixClientService
	]);

	useEffect(() => {
		if (subscribed.current) {
			setLoading(false);
		} else {
			subscribed.current = true;

			fetchSessionMessages()
				.then((loaded) => {
					if (loaded) {
						setSessionRead();
					}
					setLoading(false);
				})
				.catch((e) => {
					if (e.message !== FETCH_ERRORS.ABORT) {
						// Not logged: the view opens without messages.
					}
					// Still show UI even if messages fail to load
					setLoading(false);
					setMessagesItem({ messages: [] });
				});
		}

		return () => {
			if (abortController.current) {
				abortController.current.abort();
				abortController.current = null;
			}

			setMessagesItem(null);
			setSupervisionMessages([]);

			if (subscribed.current && activeSession) {
				subscribed.current = false;
			}
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		activeSession,
		// Function dependencies intentionally omitted to prevent re-subscribe
		// loops; fetchSessionMessages/setSessionRead are stable per session.
		type,
		userData
	]);

	useEffect(() => {
		if (hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)) {
			return;
		}
		const rawAgencyId =
			activeSession.item?.agencyId || activeSession.agency?.id;
		if (!rawAgencyId) {
			return;
		}
		const agencyId = rawAgencyId.toString();
		apiGetAgencyConsultantList(agencyId)
			.then((response) => {
				const consultants = prepareConsultantDataForSelect(response);
				setConsultantList(consultants);
			})
			.catch((error) => {
				// Not reported: the failure is ignored here.
			});
	}, [
		activeSession.item?.agencyId,
		activeSession.agency?.id,
		setConsultantList,
		userData
	]);

	const caseHandoverTopicId =
		(activeSession?.item?.topic as { id?: number })?.id ?? null;
	const caseHandoverTopic = useTopic(caseHandoverTopicId);
	const caseHandoverTopicLabel = caseHandoverTopic?.name;

	/**
	 * Replaces the pending consent card with a server-confirmed outcome. A
	 * still-pending status keeps the decision controls and the notification
	 * unread; any other status ends the request for the asker, and marking its
	 * notification read keeps the card from resurfacing on the next reload.
	 */
	const settleCaseHandoverConsent = (
		notification: NotificationFeedItem,
		status: CaseHandoverStatus
	) => {
		setConfirmedConsent({ notification, status });
		if (isPendingCaseHandoverStatus(status.status)) return;
		notificationsContext?.markNotificationAsRead(notification.id);
		setResolvedCaseHandoverNotificationId(notification.id);
		notificationsContext?.refreshNotificationFeed();
	};

	/**
	 * A status answers this card when it names this session and does not name
	 * another request. `requestId` is optional on CaseHandoverStatus and the
	 * per-request URL already scopes the answer, so an absent id is accepted;
	 * only a non-null id that differs is a mismatch.
	 */
	const isStatusOfConsentRequest = (
		status: CaseHandoverStatus | undefined,
		sessionId: number,
		requestId: number
	): status is CaseHandoverStatus =>
		!!status?.status &&
		status.sessionId === sessionId &&
		(status.requestId == null || status.requestId === requestId);

	/**
	 * The server state of exactly this consent request, read through the
	 * per-request endpoint an advice seeker is allowed to call (the session-level
	 * status is consultant-only and answers 403). A status that names another
	 * session or request is no answer for this card.
	 */
	const readCaseHandoverRequestStatus = async (
		sessionId: number,
		requestId: number
	): Promise<CaseHandoverStatus | null> => {
		try {
			const status = await apiGetCaseHandoverRequestStatus(
				sessionId,
				requestId
			);
			if (!isStatusOfConsentRequest(status, sessionId, requestId)) {
				throw new Error('Status does not belong to this request');
			}
			return status;
		} catch (error) {
			if (
				error instanceof Error &&
				error.message === FETCH_ERRORS.NO_MATCH
			) {
				return null;
			}
			throw error;
		}
	};

	const applyCaseHandoverRequestStatus = (
		notification: NotificationFeedItem,
		status: CaseHandoverStatus | null
	) => {
		if (status === null) {
			// An unavailable request has no actionable or confirmed outcome.
			setUnavailableConsentScopeKey(consentScopeKey);
			return true;
		}
		if (isPendingCaseHandoverStatus(status.status)) return false;
		settleCaseHandoverConsent(notification, status);
		return true;
	};

	// A card whose request was closed elsewhere (takeover, decline on another
	// device, expiry) stays visible until its unread notification is answered.
	// Ask the server once per card on load so it settles without a click.
	useEffect(() => {
		const sessionId = activeSession.item?.id;
		if (
			!pendingCaseHandoverConsent ||
			pendingCaseHandoverRequestId === null ||
			sessionId === undefined
		) {
			return;
		}
		const notification = pendingCaseHandoverConsent;
		const generation = consentScope.current.generation;
		let cancelled = false;
		readCaseHandoverRequestStatus(sessionId, pendingCaseHandoverRequestId)
			.then((status) => {
				if (
					!cancelled &&
					consentScope.current.generation === generation
				) {
					applyCaseHandoverRequestStatus(notification, status);
				}
			})
			// Keep the existing card when the read fails without a definite result.
			.catch(() => undefined);
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [
		activeSession.item?.id,
		pendingCaseHandoverConsent?.id,
		pendingCaseHandoverRequestId,
		consentScopeKey
	]);

	if (caseHandoverCurtainNeeded && caseHandoverStatusLoading) {
		return <Loading />;
	}

	if (loading) {
		// console.log('🔥 SessionStream: Showing loading spinner');
		return <Loading />;
	}

	const handleOverlayAction = (buttonFunction: string) => {
		if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			navigate(
				listPath +
					(sessionListTab ? `?sessionListTab=${sessionListTab}` : '')
			);
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LOGOUT) {
			logoutAndForgetDevice();
		}
	};

	const handleCaseHandoverConsentDecision = (approved: boolean) => {
		if (
			!pendingCaseHandoverConsent ||
			pendingCaseHandoverRequestId === null
		) {
			setCaseHandoverConsentError(translate('caseHandover.error.failed'));
			return;
		}
		const notification = pendingCaseHandoverConsent;
		const requestId = pendingCaseHandoverRequestId;
		const sessionId = activeSession.item.id;
		const generation = consentScope.current.generation;
		const current = () => consentScope.current.generation === generation;
		setCaseHandoverConsentSubmitting(true);
		setCaseHandoverConsentError('');
		apiDecideCaseHandoverClientConsent(sessionId, requestId, approved)
			.then((confirmedStatus) => {
				if (!current()) return;
				if (
					!isStatusOfConsentRequest(
						confirmedStatus,
						sessionId,
						requestId
					)
				) {
					throw new Error(
						'Consent response does not match the request'
					);
				}
				settleCaseHandoverConsent(notification, confirmedStatus);
			})
			// The decision can be refused or already applied on the server. Never
			// leave the stale approve/decline card behind with a "could not be
			// sent" error (ORISO-Frontend#1705):
			// - 409 with X-Reason CASE_OWNER_CHANGED: the case owner changed after
			//   the request was created, so it can no longer be decided and is
			//   settled for the asker (any other 409, e.g. a lock conflict, says
			//   nothing about the request);
			// - anything else: read this request's own status and only report a
			//   failure while it is really still open.
			.catch((error: Error | Response) => {
				if (!current()) return;
				if (
					(error as Response)?.headers?.get(FETCH_ERRORS.X_REASON) ===
					X_REASON.CASE_OWNER_CHANGED
				) {
					settleCaseHandoverConsent(notification, {
						sessionId,
						requestId,
						status: 'OWNER_CHANGED',
						canViewContent: false,
						clientConsentRequired: true
					});
					return;
				}
				return readCaseHandoverRequestStatus(sessionId, requestId).then(
					(currentStatus) => {
						if (!current()) return;
						if (
							!applyCaseHandoverRequestStatus(
								notification,
								currentStatus
							)
						) {
							throw new Error('Consent request is still open');
						}
					}
				);
			})
			.catch(() => {
				if (current()) {
					setCaseHandoverConsentError(
						translate('caseHandover.error.failed')
					);
				}
			})
			.finally(() => {
				if (current()) setCaseHandoverConsentSubmitting(false);
			});
	};

	if (caseHandoverCurtainNeeded && !caseHandoverStatus?.canViewContent) {
		return (
			<div className="session__wrapper">
				<CaseHandoverCurtain
					actorId={userData.userId}
					sessionId={activeSession.item.id}
					status={caseHandoverStatus}
					onStatusChange={setCaseHandoverStatus}
					topicLabel={caseHandoverTopicLabel}
				/>
			</div>
		);
	}

	return (
		<div className="session__wrapper">
			{teamChannelRequested &&
				teamDiscussionError &&
				(teamDiscussionError.message === FETCH_ERRORS.BAD_REQUEST ? (
					// FE#2491 D4: this case may not start a team chat (e.g. it
					// moved to another Beratungsstelle) — retrying cannot help.
					<div role="alert" data-cy="team-discussion-not-allowed">
						<p>
							{translate(
								'teamDiscussion.error.switchOnNotAllowed'
							)}
						</p>
					</div>
				) : (
					<div role="alert" data-cy="team-discussion-open-error">
						<p>{translate('teamDiscussion.error.open')}</p>
						<Button
							item={{
								label: translate(
									'sessionList.reloadButton.label'
								),
								type: BUTTON_TYPES.SECONDARY
							}}
							buttonHandle={retryTeamDiscussion}
						/>
					</div>
				))}
			{teamDiscussionToggleError && (
				<div role="alert" data-cy="team-discussion-toggle-error">
					<p>
						{translate(
							teamDiscussionToggleError === 'on'
								? 'teamDiscussion.error.switchOn'
								: teamDiscussionToggleError === 'onNotAllowed'
									? 'teamDiscussion.error.switchOnNotAllowed'
									: 'teamDiscussion.error.switchOff'
						)}
					</p>
				</div>
			)}
			<SessionItemComponent
				onMainChatHiddenChange={handleMainChatHiddenChange}
				mainTimelineSupplement={
					<>
						{displayedConsent &&
							unavailableConsentScopeKey !== consentScopeKey &&
							activityEventCaseHandoverRequestId(
								displayedConsent
							) !== null && (
								<CaseHandoverConversation
									sessionId={activeSession.item.id}
									/* FE#2494 *4: the takeover wording only for a request that
									   says it is a takeover, in a team case; else neutral. */
									takeover={
										isTeamCase(activeSession.item) &&
										(displayedConsent.params?.accessType ===
											'TAKEOVER' ||
											(displayedConsent.id ===
												confirmedConsent?.notification
													.id &&
												confirmedConsent.status
													.accessType === 'TAKEOVER'))
									}
									conversationType={notificationConversationType(
										activeSession
									)}
									key={String(activeSession.item?.id)}
									requestId={String(
										activityEventCaseHandoverRequestId(
											displayedConsent
										)
									)}
									status={
										displayedConsent.id ===
										confirmedConsent?.notification.id
											? confirmedConsent.status.status
											: undefined
									}
									auditOutcome={
										displayedConsent.id ===
										confirmedConsent?.notification.id
											? confirmedConsent.status
													.auditOutcome
											: undefined
									}
									consentGranted={
										displayedConsent.params
											?.clientConsent === 'OPT_OUT'
									}
									mode={
										displayedConsentMode === 'NONE' ||
										displayedConsentMode === 'OPT_OUT'
											? displayedConsentMode
											: 'OPT_IN'
									}
									isSubmitting={caseHandoverConsentSubmitting}
									error={caseHandoverConsentError}
									timestamp={formatToHHMM(
										String(
											new Date(
												displayedConsent.createdAt
											).getTime()
										)
									)}
									onApprove={() =>
										handleCaseHandoverConsentDecision(true)
									}
									onDecline={() =>
										handleCaseHandoverConsentDecision(false)
									}
								/>
							)}
						{(recoveryStatus === 'needs-recovery-key' ||
							lockedRoomId ===
								resolvedChatSession.matrixRoomId) &&
							hasUserAuthority(
								AUTHORITIES.ASKER_DEFAULT,
								userData
							) &&
							!activeSession.isGroup &&
							mayRequestHistoryKeys &&
							!!resolvedChatSession.matrixRoomId && (
								<HistoryAskCard
									key={resolvedChatSession.matrixRoomId}
									roomId={resolvedChatSession.matrixRoomId}
									unreadable={
										lockedRoomId ===
										resolvedChatSession.matrixRoomId
									}
								/>
							)}
						{isConsultant && (
							<HistoryRequestApprovals
								key={resolvedChatSession.matrixRoomId}
								roomId={resolvedChatSession.matrixRoomId}
							/>
						)}
					</>
				}
				mainTimelineSupplementTime={
					displayedConsent
						? new Date(displayedConsent.createdAt).getTime()
						: undefined
				}
				hasUserInitiatedStopOrLeaveRequest={
					hasUserInitiatedStopOrLeaveRequest
				}
				isTyping={handleSessionTyping}
				typingUsers={matrixTypingUsers}
				messages={messagesItem?.messages}
				reactionEvents={messagesItem?.reactionEvents || []}
				passageBlurSenders={messagesItem?.passageBlurSenders}
				supervisionMessages={supervisionMessages}
				teamMessages={teamMessages}
				teamRoomId={teamRoomId}
				teamDiscussionAvailable={
					teamDiscussionEnabled &&
					(canSwitchTeamDiscussion || !!teamDiscussion)
				}
				teamDiscussionStatus={teamDiscussion?.status}
				teamDiscussionArchiveDate={teamDiscussion?.archiveDate}
				teamDiscussionKnownEmpty={teamRoomKnownEmpty}
				teamDiscussionResolved={teamDiscussionResolved}
				teamDiscussionError={!!teamDiscussionError}
				onSwitchTeamDiscussionOn={
					canSwitchTeamDiscussion ? switchTeamDiscussionOn : undefined
				}
				onSwitchTeamDiscussionOff={
					canSwitchTeamDiscussion
						? switchTeamDiscussionOff
						: undefined
				}
				teamDiscussionToggling={teamDiscussionToggling}
				bannedUsers={bannedUsers}
				refreshMessages={fetchSessionMessages}
				onLoadEarlierMessages={loadEarlierMessages}
				caseHandoverStatus={caseHandoverStatus}
				onCaseHandoverStatusChange={setCaseHandoverStatus}
			/>
			{isOverlayActive && (
				<Overlay
					item={overlayItem}
					handleOverlay={handleOverlayAction}
				/>
			)}
		</div>
	);
};
