import { resolveConversationAgencyId } from '../../utils/conversationFeatureSettings';
import { useSessionAgencyPolicy } from '../../hooks/useSessionAgencyPolicy';
import * as React from 'react';
import { useCallback, useContext, useEffect, useState } from 'react';
import {
	matchPath,
	Navigate,
	useParams,
	useNavigate,
	useLocation
} from 'react-router-dom';
import { Loading } from '../app/Loading';
import {
	parseTopicDuplicateRoomPath,
	TOPIC_DUPLICATE_QUERY_PARAM,
	TOPIC_DUPLICATE_SEARCH
} from './topicDuplicateRoomRoute';
import {
	SessionTypeContext,
	UserDataContext,
	ActiveSessionProvider,
	AUTHORITIES,
	hasUserAuthority
} from '../../globalState';
import {
	desktopView,
	mobileDetailView,
	mobileListView
} from '../app/navigationHandler';
import { apiGetGroupChatInfo } from '../../api';
import { SESSION_LIST_TAB, SESSION_LIST_TYPES } from './sessionHelpers';
import { JoinGroupChatView } from '../groupChat/JoinGroupChatView';
import { decodeUsername } from '../../utils/encryptionHelpers';
import { useResponsive } from '../../hooks/useResponsive';
import './session.styles';
import { useSearchParam } from '../../hooks/useSearchParams';
import { useSession } from '../../hooks/useSession';
import { SessionStream } from './SessionStream';
import { useSetAtom } from 'jotai';
import { agencyLogoAtom } from '../../store/agencyLogoAtom';
import { shouldShowGroupChatJoinView } from '../groupChat/groupChatHelpers';
import { rememberLastOpenSession } from '../../utils/lastOpenSession';
import { useGroupChatAccess } from '../groupChat/useGroupChatAccess';
import { GroupChatNotMember } from '../groupChat/GroupChatNotMember';
import { useOwnJoinRequest } from '../groupChat/joinRequest/useOwnJoinRequest';
import { httpJoinRequestTransport } from '../groupChat/joinRequest/httpJoinRequestTransport';
import { knockableGroupId } from '../groupChat/joinRequest/knockableGroupId';
import { groupInviteTokenFor } from '../groupChat/groupInviteTokenMemory';
import { useSessionAvatarMembers } from '../../hooks/useSessionAvatarMembers';
import { CaseHandoverOfferGate } from './CaseHandoverOfferGate';
import {
	ASKER_SESSION_DETAIL_PATH,
	REJECTED_ENQUIRY_QUERY_PARAM
} from '../app/routePaths';

const positiveInteger = (value: string | null | undefined): number | null => {
	if (!value || !/^\d+$/.test(value)) return null;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

export const SessionView = () => {
	const { chatId, groupId, sessionId } = useParams<{
		chatId: string;
		groupId: string;
		sessionId: string;
	}>();
	const navigate = useNavigate();
	const { pathname, search } = useLocation();
	const sessionType = useContext(SessionTypeContext);
	const { userData } = useContext(UserDataContext);
	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const { fromL } = useResponsive();

	useEffect(() => {
		if (!fromL) {
			mobileDetailView();
			return () => {
				mobileListView();
			};
		}
		desktopView();
	}, [fromL]);

	if (chatId !== undefined && positiveInteger(chatId) === null) {
		return <Navigate to={sessionType.path} replace />;
	}

	const parsedSessionId = positiveInteger(sessionId);
	const query = new URLSearchParams(search);
	const requireRejectedEnquiry =
		query.get(REJECTED_ENQUIRY_QUERY_PARAM) === '1' &&
		matchPath(ASKER_SESSION_DETAIL_PATH, pathname) !== null;
	if (requireRejectedEnquiry && parsedSessionId === null) {
		return <Navigate to={sessionType.path} replace />;
	}
	const requestId = positiveInteger(query.get('caseHandoverRequestId'));
	const isStableConsultantSessionRoute =
		!groupId &&
		parsedSessionId !== null &&
		requestId !== null &&
		pathname.includes('/sessions/consultant/sessionView/session/');

	if (new URLSearchParams(search).has(TOPIC_DUPLICATE_QUERY_PARAM)) {
		const exactRoom = parseTopicDuplicateRoomPath(pathname);
		if (
			search !== TOPIC_DUPLICATE_SEARCH ||
			chatId !== undefined ||
			exactRoom?.rolePath !== 'consultant/sessionView' ||
			exactRoom.roomId !== groupId ||
			exactRoom.caseId !== parsedSessionId ||
			!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
		) {
			return <Navigate to="/notifications" replace />;
		}
		return (
			<SessionViewBody key={`${userData.userId}:${pathname}${search}`} />
		);
	}

	if (isStableConsultantSessionRoute) {
		return (
			<CaseHandoverOfferGate
				actorId={userData.userId}
				sessionId={parsedSessionId}
				requestId={requestId}
				onClose={() =>
					navigate(
						(sessionType?.path ||
							'/sessions/consultant/sessionView') +
							(sessionListTab
								? `?sessionListTab=${sessionListTab}`
								: '')
					)
				}
			>
				<SessionViewBody />
			</CaseHandoverOfferGate>
		);
	}

	return (
		<SessionViewBody
			key={requireRejectedEnquiry ? parsedSessionId : undefined}
			requireRejectedEnquiry={requireRejectedEnquiry}
		/>
	);
};

const SessionViewBody = ({ requireRejectedEnquiry = false }) => {
	const {
		groupId: groupIdFromParam,
		sessionId: sessionIdFromParam,
		chatId: chatIdFromParam
	} = useParams<{ groupId: string; sessionId: string; chatId: string }>();
	const navigate = useNavigate();
	const { pathname, search } = useLocation();
	const exactRoom =
		search === TOPIC_DUPLICATE_SEARCH
			? parseTopicDuplicateRoomPath(pathname)
			: null;
	const returnToTimeline = exactRoom !== null;

	const { type, path: listPath } = useContext(SessionTypeContext);
	const { userData } = useContext(UserDataContext);

	const [loading, setLoading] = useState(true);
	const [readonly, setReadonly] = useState(true);
	const [forceBannedOverlay, setForceBannedOverlay] = useState(false);
	const [bannedUsers, setBannedUsers] = useState<string[]>([]);
	const setAgencyLogo = useSetAtom(agencyLogoAtom);

	const {
		session: activeSession,
		ready: activeSessionReady,
		reload: reloadActiveSession,
		refresh: refreshActiveSession,
		read: readActiveSession
	} = useSession(
		exactRoom
			? { roomId: exactRoom.roomId, caseId: exactRoom.caseId }
			: groupIdFromParam,
		sessionIdFromParam ? parseInt(sessionIdFromParam) : undefined,
		positiveInteger(chatIdFromParam) ?? undefined,
		(hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
			(userData?.userRoles || []).includes('USER')) &&
			!(
				hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) ||
				(userData?.userRoles || []).includes('CONSULTANT')
			),
		requireRejectedEnquiry
	);

	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');

	// #1499: a counsellor can reach a group she is not part of through its
	// invite link; the server refuses her the group, the room list does not.
	const { access: groupAccess, retry: retryGroupAccess } = useGroupChatAccess(
		{
			chatId: activeSession?.item?.id,
			isGroup: Boolean(activeSession?.isGroup),
			subscribed: activeSession?.item?.subscribed,
			isConsultant: hasUserAuthority(
				AUTHORITIES.CONSULTANT_DEFAULT,
				userData
			)
		}
	);
	// Only the open conversation requests members; list-row providers stay passive.
	const avatarMembers = useSessionAvatarMembers(
		activeSession?.isGroup && groupAccess === 'member'
			? activeSession.item.id
			: undefined,
		userData?.userId
	);

	// …and may knock on a self-help group (never a team chat); once a
	// moderator lets her in, the group is asked again.
	const inviteToken = activeSession?.item?.id
		? groupInviteTokenFor(activeSession.item.id)
		: undefined;
	const joinRequest = useOwnJoinRequest(
		knockableGroupId(activeSession, groupAccess, inviteToken),
		inviteToken,
		httpJoinRequestTransport,
		{
			onOpenGroup: () => {
				reloadActiveSession?.();
				retryGroupAccess();
			}
		}
	);

	// #1193 Job 3: remember the session the counsellor is looking at so the next
	// sign-in resumes it. The helper only accepts consultant session routes.
	useEffect(() => {
		if (activeSessionReady && activeSession && groupAccess === 'member') {
			rememberLastOpenSession(userData?.userId, pathname);
		}
	}, [
		activeSessionReady,
		activeSession,
		groupAccess,
		pathname,
		userData?.userId
	]);

	const checkMutedUserForThisSession = useCallback(() => {
		setForceBannedOverlay(false);
		if (!activeSession?.isGroup) {
			return;
		}

		apiGetGroupChatInfo(activeSession.item.id)
			.then((response) => {
				if (response.bannedUsers) {
					const decodedBannedUsers =
						response.bannedUsers.map(decodeUsername);
					setBannedUsers(decodedBannedUsers);
					if (decodedBannedUsers.includes(userData.userName)) {
						setForceBannedOverlay(true);
					}
				} else {
					setBannedUsers([]);
				}
			})
			.catch(() => {
				setBannedUsers([]);
			});
	}, [activeSession, userData.userName]);

	useEffect(() => {
		checkMutedUserForThisSession();

		return () => {
			setBannedUsers([]);
		};
	}, [checkMutedUserForThisSession]);

	useEffect(() => {
		if (activeSessionReady && !activeSession) {
			navigate(
				returnToTimeline
					? '/notifications'
					: listPath +
							(sessionListTab
								? `?sessionListTab=${sessionListTab}`
								: ''),
				{ replace: true }
			);
			return;
		} else if (activeSessionReady) {
			if (type !== SESSION_LIST_TYPES.ENQUIRY) {
				setReadonly(false);
			}

			setLoading(false);
		}

		return () => {
			setReadonly(true);
			setLoading(true);
		};
	}, [
		activeSessionReady,
		activeSession,
		sessionListTab,
		type,
		listPath,
		returnToTimeline,
		navigate
	]);

	const agencyFeatures = useSessionAgencyPolicy(
		activeSession?.item?.id,
		resolveConversationAgencyId(activeSession?.item)
	);
	useEffect(() => {
		setAgencyLogo(agencyFeatures.agency?.agencyLogo ?? '');
		return () => {
			setAgencyLogo('');
		};
	}, [agencyFeatures.agency?.agencyLogo, setAgencyLogo]);

	if (loading || !activeSession || groupAccess === 'checking') {
		return <Loading />;
	}

	if (groupAccess === 'notMember' || groupAccess === 'unavailable') {
		return (
			<GroupChatNotMember
				joinRequest={joinRequest}
				onRetry={
					groupAccess === 'unavailable' ? retryGroupAccess : undefined
				}
				onBack={() =>
					navigate(
						listPath +
							(sessionListTab
								? `?sessionListTab=${sessionListTab}`
								: ''),
						{ replace: true }
					)
				}
			/>
		);
	}

	if (
		shouldShowGroupChatJoinView({
			isGroup: activeSession.isGroup,
			active: activeSession.item.active,
			subscribed: activeSession.item.subscribed,
			isBanned: bannedUsers.includes(userData.userName),
			isDeleted: Boolean(activeSession.item.deletionDueAt)
		})
	) {
		return (
			<ActiveSessionProvider
				agencyFeaturePolicy={agencyFeatures.policy}
				activeSession={activeSession}
				reloadActiveSession={reloadActiveSession}
			>
				<JoinGroupChatView
					forceBannedOverlay={forceBannedOverlay}
					bannedUsers={bannedUsers}
				/>
			</ActiveSessionProvider>
		);
	}

	return (
		<ActiveSessionProvider
			agencyFeaturePolicy={agencyFeatures.policy}
			activeSession={activeSession}
			readActiveSession={readActiveSession}
			avatarMembers={avatarMembers}
			reloadActiveSession={reloadActiveSession}
			refreshActiveSession={refreshActiveSession}
		>
			<SessionStream
				readonly={readonly}
				checkMutedUserForThisSession={checkMutedUserForThisSession}
				bannedUsers={bannedUsers}
			/>
		</ActiveSessionProvider>
	);
};
