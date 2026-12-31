import { useContext, useEffect, useMemo, useState } from 'react';
import {
	apiGetCaseHandoverStatus,
	type CaseHandoverStatus
} from '../../api/apiCaseHandover';
import { apiGetGroupChatInfo } from '../../api/apiGetGroupChatInfo';
import { apiGetSessionSupervisors } from '../../api/apiGetSessionSupervisors';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import {
	AUTHORITIES,
	hasUserAuthority
} from '../../globalState/helpers/stateHelpers';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import { useSession } from '../../hooks/useSession';
import { resolveFeaturesForAgencyPolicy } from '../../hooks/useConversationFeatureSettings';
import { useSessionAgencyPolicy } from '../../hooks/useSessionAgencyPolicy';
import {
	isSupervisionEnabledForChat,
	resolveConversationAgencyId
} from '../../utils/conversationFeatureSettings';
import { useTeamDiscussionChannel } from '../../hooks/useTeamDiscussionChannel';
import { chatTransportService } from '../../services/chatTransportService';
import { decodeUsername } from '../../utils/encryptionHelpers';
import { getTenantSettings } from '../../utils/tenantSettingsHelper';
import { shouldShowGroupChatJoinView } from '../groupChat/groupChatHelpers';
import { pendingDeletionOf } from '../sessionDeletion/pendingDeletion';
import { shouldBlockAnonymousInquiryChat } from '../session/anonymousConsentInvariant';
import { readAnonymousGateState } from '../session/anonymousGateStorage';
import {
	isCaseHandoverAccessControlled,
	isCaseHandoverCoAccess
} from '../session/caseHandoverHelpers';
import { getModality, Modality } from '../session/getModality';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { guestNameIsSettled } from '../session/guestNameGate';
import { readConfirmedEntryName } from '../anonymousChat/entryRoom/entryRoomIdentity';
import { pickPersonName } from '../../utils/anonymousChatDisplayName';
import { isActiveSupervisorOf } from '../sessionsListItem/supervisionListState';
import { activityEventConversation } from './activityEvent';
import { useMatrixRoomVersion } from '../../hooks/useMatrixRoomVersion';
import {
	type PreviewCapabilities,
	type PreviewCaseHandover,
	type PreviewRoomKind,
	resolvePreviewCapabilities
} from './previewCapabilities';

/** Where the preview's composer sends, as the chat's side panels do. */
export type PreviewComposerTarget = {
	targetRoomId?: string;
	/** An anonymous asker past the waiting room sends as the chat does. */
	isAnonymousLiveChat?: boolean;
	/** The side room: who writes and where asides go, as in the chat. */
	isSupervisor?: boolean;
	supervisionRoomId?: string;
	targetChannelKind?: 'team';
	teamDiscussion?: boolean;
	feedbackMailIntent?: boolean;
	accent?: 'supervision' | 'team';
};

export interface ConversationPreviewModel {
	/** The room the preview shows. */
	roomId: string;
	threadRootId: string | null;
	/** The counselling session the room belongs to, once loaded. */
	session: ReturnType<typeof useSession>['session'] | null;
	roomKind: PreviewRoomKind | null;
	capabilities: PreviewCapabilities;
	/**
	 * #2226: every lookup has answered and the preview still hides the
	 * conversation (not joined, group not started, curtained). A call or
	 * appointment entry then keeps its detail view instead of a blank notice.
	 */
	hidesContentSettled: boolean;
	/**
	 * #2924: every lookup has answered. Until then the capabilities fail
	 * closed ("not yours"), which the pane must not show as a verdict.
	 */
	settled: boolean;
	composerTarget: PreviewComposerTarget;
	/** For the co-access notice (its end date). */
	caseHandoverStatus: CaseHandoverStatus | null;
	senderDisplayName: string | null;
}

const isConsultantUser = (userData: any): boolean =>
	hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
	(userData?.userRoles || []).includes('CONSULTANT');

const displayNameOf = (userData: any): string | null =>
	userData?.displayName ||
	userData?.userName ||
	`${userData?.firstName || ''} ${userData?.lastName || ''}`.trim() ||
	null;

/** One request per session, kept while the session stays selected. */
const useSessionLookup = <T>(
	sessionId: number | undefined,
	load: ((sessionId: number) => Promise<T>) | null
): { sessionId: number; value: T | null } | null => {
	const [state, setState] = useState<{
		sessionId: number;
		value: T | null;
	} | null>(null);
	useEffect(() => {
		if (!sessionId || !load) {
			setState(null);
			return undefined;
		}
		let cancelled = false;
		load(sessionId)
			.catch(() => null)
			.then((value) => {
				if (!cancelled) {
					setState({ sessionId, value: value ?? null });
				}
			});
		return () => {
			cancelled = true;
		};
	}, [sessionId, load]);
	return state?.sessionId === sessionId ? state : null;
};

/**
 * #1824: the deep model behind the Activity Timeline's conversation preview.
 *
 * Given the selected activity event, it finds the conversation (the session,
 * loaded like the chat loads it — by room, falling back to the session id for
 * a side room), which of its rooms the event is in (main room, supervision
 * side room, team room), and everything the chat decides on: role,
 * supervisor, case-handover status, team discussion state, membership,
 * consent and thread settings. It returns what the preview may do there and
 * where its composer sends. Nothing here writes, marks read or registers an
 * active view.
 */
export const useConversationPreview = (
	event: Pick<
		NotificationFeedItem,
		'eventType' | 'category' | 'actionPath' | 'sourceSessionId' | 'params'
	> | null,
	{ visible }: { visible: boolean }
): ConversationPreviewModel | null => {
	const { userData } = useContext(UserDataContext);
	const conversation = useMemo(
		() => (event ? activityEventConversation(event) : null),
		[event]
	);
	const roomId = visible ? (conversation?.roomId ?? null) : null;
	const {
		session,
		ready: sessionLookupDone,
		answersCurrentRequest
	} = useSession(
		roomId,
		roomId ? (conversation?.sessionId ?? undefined) : undefined
	);
	// #2924: useSession clears its result only in effect cleanup, so the
	// first render for a new room still carries the previous room's session.
	// Nothing settles until the lookup has answered the current request
	// (room and session id: two cards in one room can differ in both).
	const roomSwitching = !answersCurrentRequest;
	const sessionId = session?.item?.id as number | undefined;
	const isConsultant = userData ? isConsultantUser(userData) : undefined;
	// Same effective platform -> Traeger -> agency result the opened chat uses.
	const agencyId = resolveConversationAgencyId(session?.item);
	const { policy: agencyPolicy } = useSessionAgencyPolicy(
		roomId ?? undefined,
		agencyId
	);
	const tenant = resolveFeaturesForAgencyPolicy(
		getTenantSettings() || {},
		agencyPolicy,
		agencyId,
		agencyPolicy?.tenantId
	);

	// The chat learns the side room and the viewer's supervisor role from the
	// same request (ADR-008).
	const counselling =
		Boolean(isConsultant) && Boolean(session) && !session?.isGroup;
	// Same per-chat-type restriction as the opened chat (master + anonymous/1:1).
	const supervisionLookup =
		counselling &&
		isSupervisionEnabledForChat(
			tenant,
			Boolean(session) &&
				getModality(session as any) === Modality.LIVE_CHAT
		);
	const supervisors = useSessionLookup(
		supervisionLookup ? sessionId : undefined,
		supervisionLookup ? apiGetSessionSupervisors : null
	);
	// The chat decides on the join view with the group's banned users.
	const groupInfo = useSessionLookup(
		session?.isGroup ? sessionId : undefined,
		session?.isGroup ? apiGetGroupChatInfo : null
	);
	const sideRoomId = supervisors?.value?.find?.(
		(s) => s.matrixRoomId
	)?.matrixRoomId;
	const supervisesThis =
		isActiveSupervisorOf(session, userData?.userId) ||
		Boolean(
			supervisors?.value?.some?.(
				(s) =>
					String(s.supervisorConsultantId) ===
					String(userData?.userId)
			)
		);

	// Read only — the Timeline never creates a team discussion.
	const teamLookup =
		counselling &&
		tenant.featureTeamDiscussionEnabled !== false &&
		getModality(session as any) === Modality.AGENCY_COUNSELLING;
	const { discussion, resolved: teamLookupDone } = useTeamDiscussionChannel({
		sessionId,
		enabled: teamLookup,
		allowCreate: false,
		teamChannelRequested: false
	});

	const roomKind: PreviewRoomKind | null = !session
		? null
		: roomId === session.rid || roomId === session.item?.matrixRoomId
			? 'main'
			: sideRoomId && roomId === sideRoomId
				? 'supervision'
				: discussion?.matrixRoomId && roomId === discussion.matrixRoomId
					? 'team'
					: null;

	// The chat's own rule for when a case-handover status decides access.
	// In every room of the case; an active supervisor already reads it
	// (the chat's `hasSupervisionAccess`).
	const handoverControlled =
		(roomKind === 'main' || roomKind === 'team') &&
		Boolean(session) &&
		!supervisesThis &&
		isCaseHandoverAccessControlled({
			activeSession: session as any,
			userData,
			type: SESSION_LIST_TYPES.MY_SESSION
		});
	const handover = useSessionLookup(
		handoverControlled ? sessionId : undefined,
		handoverControlled ? apiGetCaseHandoverStatus : null
	);
	const caseHandover: PreviewCaseHandover = !handoverControlled
		? 'notRequired'
		: !handover
			? 'loading'
			: {
					// A refused or failed status shows less, not more.
					canViewContent: Boolean(handover.value?.canViewContent),
					coAccess: isCaseHandoverCoAccess(handover.value)
				};

	// Membership is read from the Matrix client: follow its changes so an
	// accepted knock or a kick is not served from stale permissions.
	const [, setRoomVersion] = useState(0);
	// ...and follow a replaced client, which learns the room only later.
	const matrixRoomVersion = useMatrixRoomVersion(roomId);
	useEffect(() => {
		if (!roomId) {
			return undefined;
		}
		const bump = () => setRoomVersion((version) => version + 1);
		const detachLifecycle = chatTransportService.onMatrixRoomLifecycle(
			roomId,
			bump
		);
		const detachTimeline = chatTransportService.onMatrixTimeline(
			roomId,
			bump
		);
		return () => {
			detachLifecycle?.();
			detachTimeline?.();
		};
	}, [roomId, matrixRoomVersion]);
	const roomJoined =
		Boolean(roomId) &&
		chatTransportService.getMatrixRoom(roomId!)?.getMyMembership?.() ===
			'join';

	if (!roomId || !conversation) {
		return null;
	}

	const isAnonymousChat =
		Boolean(session) && getModality(session as any) === Modality.LIVE_CHAT;
	const chatType = session?.isGroup
		? 'group'
		: isAnonymousChat
			? 'anonymous'
			: 'oneOnOne';
	const threadsEnabled =
		tenant.featureThreadsEnabled !== false &&
		(chatType === 'group'
			? tenant.featureThreadsGroupChatsEnabled !== false
			: chatType === 'anonymous'
				? tenant.featureThreadsAnonymousChatsEnabled !== false
				: tenant.featureThreadsOneOnOneEnabled !== false);

	const isAsker = isConsultant === false;
	const storedGates = readAnonymousGateState(sessionId);
	/* #2988: the same rule as the chat (`guestNameGate`): a guest whose name
	   is already known has passed the name gate, flag or no flag. */
	const gates = {
		...storedGates,
		pseudonymConfirmed:
			storedGates.pseudonymConfirmed ||
			(sessionId != null &&
				guestNameIsSettled({
					serverAlias: session?.user?.displayName,
					entryName: readConfirmedEntryName(Number(sessionId)),
					login: pickPersonName([
						session?.user?.username,
						userData?.userName
					])
				}))
	};
	const anonymousAsker = isAnonymousChat && isAsker;
	const anonymousGateBlocked = shouldBlockAnonymousInquiryChat({
		isAnonymousAskerExperience: anonymousAsker,
		sessionStatus: session?.item?.status,
		dataPrivacyConfirmation: userData?.dataPrivacyConfirmation,
		consentAcceptedInSession: gates.consentAccepted,
		requiresPseudonymConfirmation:
			anonymousAsker && !gates.pseudonymConfirmed,
		isInAnonymousWaitingQueuePhase:
			anonymousAsker &&
			gates.pseudonymConfirmed &&
			!gates.waitingGateDismissed
	});
	const bannedUsers: string[] = (
		(groupInfo?.value as { bannedUsers?: string[] } | null)?.bannedUsers ||
		[]
	).map(decodeUsername);
	const groupJoinBlocked = shouldShowGroupChatJoinView({
		isGroup: Boolean(session?.isGroup),
		active: (session?.item as any)?.active,
		subscribed: (session?.item as any)?.subscribed,
		isBanned: bannedUsers.includes(userData?.userName),
		isDeleted: Boolean(pendingDeletionOf(session))
	});
	// A pending lookup hides content. A failed lookup may expose only the
	// explicitly assigned counsellor's main room, and still forbids writes.
	const stillLoading =
		(supervisionLookup && !supervisors) ||
		(Boolean(session?.isGroup) && !groupInfo?.value);
	const supervisorLookupFailed =
		supervisionLookup && supervisors?.value === null;

	const capabilities = resolvePreviewCapabilities({
		session,
		roomKind,
		channelKind: conversation.channelKind,
		viewer: { userId: userData?.userId, isConsultant },
		isSupervisorOfSession: supervisesThis,
		caseHandover,
		roomJoined,
		privacyAcceptanceRecorded: Boolean(
			String(userData?.dataPrivacyConfirmation ?? '').trim()
		),
		isAnonymousChat,
		teamDiscussionOpen: discussion?.status === 'OPEN',
		threadsEnabled,
		stillLoading: stillLoading || roomSwitching,
		supervisorLookupFailed,
		anonymousGateBlocked,
		groupJoinBlocked
	});

	// #2275 review: a lookup that finished without a session (a foreign case)
	// settles too, so the entry says why it is hidden and offers no Open.
	const sessionSettled =
		!roomSwitching &&
		(Boolean(session?.item) || (Boolean(sessionLookupDone) && !session));
	const settled =
		sessionSettled &&
		isConsultant !== undefined &&
		// #2924 review: the tenant features and the team room decide the
		// room kind; without them a team room reads as "not yours".
		agencyPolicy?.state !== 'loading' &&
		(!teamLookup || teamLookupDone !== false) &&
		caseHandover !== 'loading' &&
		// A finished lookup settles even when it failed (value null);
		// `stillLoading` stays fail-closed for the capabilities above.
		!(supervisionLookup && !supervisors) &&
		(!session?.isGroup || groupInfo !== null);

	return {
		roomId,
		threadRootId: conversation.threadRootId,
		session: session ?? null,
		roomKind,
		capabilities,
		hidesContentSettled: settled && capabilities.contentHidden,
		settled,
		composerTarget:
			roomKind === 'supervision'
				? {
						targetRoomId: roomId,
						accent: 'supervision',
						feedbackMailIntent: true,
						isSupervisor: supervisesThis,
						supervisionRoomId: roomId
					}
				: roomKind === 'team'
					? {
							targetRoomId: roomId,
							targetChannelKind: 'team',
							teamDiscussion: true,
							accent: 'team'
						}
					: anonymousAsker
						? { isAnonymousLiveChat: gates.waitingGateDismissed }
						: {},
		caseHandoverStatus:
			handover?.value && typeof handover.value === 'object'
				? (handover.value as CaseHandoverStatus)
				: null,
		senderDisplayName: displayNameOf(userData)
	};
};
