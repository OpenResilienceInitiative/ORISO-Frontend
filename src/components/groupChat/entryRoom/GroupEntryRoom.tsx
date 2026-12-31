import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Box, Typography } from '@mui/material';
import { Loading } from '../../app/Loading';
import { useGroupCallerBan } from '../useGroupCallerBan';
import { WaitingRoomFrame } from '../../waitingRoom/WaitingRoomFrame';
import { RegistrationFooter } from '../../registrationFooter/RegistrationFooter';
import { HandoverGateButton } from '../../app/registrationLoader/HandoverGateButton';
import { useTranslation } from 'react-i18next';
import {
	apiGetAskerSessionList,
	apiGetGroupChatInfo,
	apiPutGroupChat,
	FETCH_ERRORS,
	GROUP_CHAT_API
} from '../../../api';
import { apiGetChatRoomById } from '../../../api/apiGetChatRoomById';
import {
	AUTHORITIES,
	buildExtendedSession,
	ExtendedSessionInterface,
	hasUserAuthority,
	NotificationsContext,
	UserDataContext
} from '../../../globalState';
import { getCounsellingDpaNotification } from '../../../utils/counsellingDpaNotification';
import { getCounsellingDpaFailure } from '../../../api/counsellingDpaFailure';
import { reportCentreLegalBlock } from '../../../utils/centreLegalBlockPopUp';
import { useGroupChatAuthorContent } from '../useGroupChatAuthorContent';
import { getSessionNavigationPath } from '../../sessionsListItem/sessionsListItemHelpers';
import { GroupWaitingRoom } from './GroupWaitingRoom';
import {
	getGroupWaitingRoomTopic,
	isGroupCircleOver
} from './groupWaitingRoomData';
import { useGroupConsent } from '../consent/useGroupConsent';
import {
	forgetGroupInviteJoin,
	readGroupInviteJoin
} from '../waitingAdmission/groupInviteJoinIntent';
import { useGroupWaitingRoomSchedule } from './useGroupWaitingRoomSchedule';
import { useGroupWaitingAdmission } from '../waitingAdmission/useGroupWaitingAdmission';
import {
	JOIN_REFUSAL_TEXT,
	joinRefusalOf,
	type JoinRefusal
} from '../joinRefusal';
import { markCallAutoJoin } from '../waitingAdmission/callAutoJoin';
import { useAfterDelay } from '../waitingAdmission/useAfterDelay';
import { askCallDevicesWhileWaiting } from '../waitingAdmission/askCallDevices';
import { translateWithFallback } from '../../../utils/translationFallback';
import { registrationMd3 } from '../../registration/registrationDesign/registrationDesign';
import {
	consultantGroupChatPath,
	isGroupChatId
} from '../consultantGroupChatPath';

const POLL_MS = 5000;
export const GROUP_ENTRY_ROOM_PATH = '/groups/:chatId/entry';
export const groupEntryRoomPath = (chatId: string | number) =>
	`/groups/${encodeURIComponent(String(chatId))}/entry`;

/**
 * The room between "I followed the group's link" and "I am in the group".
 *
 * A plain route without the app shell: someone who came through a link and
 * has no other conversation should not land in a session list with menus
 * and a calendar export — the stage they registered on is where they wait.
 * `AuthenticatedApp` sends them here right after the assignment; the
 * session list can also open it for a group that has not started.
 *
 * Feeds `GroupWaitingRoom` from the chat (`/service/users/chat/{id}` via
 * `useSession`), polls the group's state every 5 s the way
 * `JoinGroupChatView` does, joins on "Beitreten" and hands over to the
 * chat's own route.
 *
 * A counsellor who still reaches this address (an old link, a bookmark) is
 * sent to the group in her own session view (#1499): this room is the
 * client's, with client wording and a join she cannot use.
 */
export const GroupEntryRoom = () => {
	const { chatId: chatIdParam } = useParams<{ chatId: string }>();
	const userData = useContext(UserDataContext)?.userData;

	// Unknown role yet: choosing now would start the client flow for a counsellor.
	if (!userData) {
		return <EntryRoomLoading />;
	}

	if (hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)) {
		return isGroupChatId(chatIdParam) ? (
			<Navigate to={consultantGroupChatPath(chatIdParam)} replace />
		) : (
			<Navigate to="/sessions/consultant/sessionView" replace />
		);
	}

	return <ClientGroupEntryRoom key={chatIdParam} />;
};

/* The frame stands while the group loads, so the waiting room after
   "Registrieren" turns into the group's room by its column alone — no
   full-page spinner in between (#1219). Arriving from an invitation that
   already joined, it goes on with the words the room's gate shows while
   it records that join, instead of a loader and "Join". */
export const EntryRoomLoading = ({
	continuingJoin = false
}: {
	continuingJoin?: boolean;
}) => {
	const { t } = useTranslation();
	return (
		<WaitingRoomFrame>
			{/* One column, like every room: the stage's rules for its direct
			    children would otherwise size the bar as well. */}
			<Box
				sx={{
					width: '100%',
					minWidth: 0,
					maxWidth: '100%',
					flexGrow: 1,
					minHeight: {
						xs: 'calc(100vh - 96px)',
						lg: 'calc(100vh - 128px)'
					},
					display: 'flex',
					flexDirection: 'column'
				}}
				data-cy="group-entry-loading"
			>
				<Box
					sx={{
						flex: 1,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center'
					}}
				>
					{!continuingJoin && <Loading />}
				</Box>
				{/* The room's bar and gate are there from the first frame, so
				    the room does not grow a footer once the group has loaded.
				    Nothing here is measurable, so the gate waits without a
				    fill. */}
				<RegistrationFooter>
					<Box sx={{ width: '100%' }}>
						<HandoverGateButton
							state="preparing"
							indeterminate
							label={
								continuingJoin
									? t(
											'registration.handover.status.preparing',
											'Wird vorbereitet …'
										)
									: translateWithFallback(
											t,
											'groupChat.entry.join',
											'Beitreten'
										)
							}
							status=""
							testingAttribute="group-entry-loading-gate"
						/>
					</Box>
				</RegistrationFooter>
			</Box>
		</WaitingRoomFrame>
	);
};

const ClientGroupEntryRoom = () => {
	const { chatId: chatIdParam } = useParams<{ chatId: string }>();
	const chatId = Number(chatIdParam);
	const navigate = useNavigate();
	const { t } = useTranslation();
	const notifications = useContext(NotificationsContext);
	const tr = useCallback(
		(key: string, fallback: string) =>
			translateWithFallback(t, `groupChat.entry.${key}`, fallback),
		[t]
	);
	const userData = useContext(UserDataContext)?.userData;
	const { session, ready, reload } = useGroupChatSession(chatId);
	const [joinBusy, setJoinBusy] = useState(false);
	const [joinFailed, setJoinFailed] = useState(false);
	/* Dev, 4 Dec 2026: a refusal that is no error says what is true. */
	const [joinRefusal, setJoinRefusal] = useState<JoinRefusal>();
	const [waitingForAdmission, setWaitingForAdmission] = useState(false);
	const [admissionAttempt, setAdmissionAttempt] = useState(0);
	/* Live circle, 4 Dec 2026: pressed before the circle runs. Nobody goes
	   in before the moderation starts it — the person waits and enters by
	   themselves once it does. */
	const [waitingForStart, setWaitingForStart] = useState(false);
	// #1923: a moderator banned this person; joining again cannot work.
	const [removed, setRemoved] = useState(false);

	const item = session?.item;
	const agencyId = item?.assignedAgencies?.[0]?.id;
	const [invite] = useState(() => readGroupInviteJoin(chatId));
	const [invitePending, setInvitePending] = useState(Boolean(invite));
	const [recordedPolicy, setRecordedPolicy] = useState<string>();
	const [inviteConsentSaveFailed, setInviteConsentSaveFailed] =
		useState(false);
	const { readable, invitePolicy, record } = useGroupConsent(
		invite ? agencyId : undefined
	);
	const active = Boolean(item?.active);
	const callGroup = item?.modality === 'VIDEO' || item?.modality === 'AUDIO';
	const callerBan = useGroupCallerBan({
		askerId: hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
			? userData.userId
			: undefined,
		chatId: item?.id,
		roomId: item?.matrixRoomId || session?.rid,
		active
	});
	const isRemoved = removed || callerBan === 'BANNED';
	const noAccess = joinRefusal === 'noAccess';
	// FE#2730: nobody enters a deleted circle, by hand or by itself.
	const isDeleted = Boolean(item?.deletionDueAt);
	const joinBlocked =
		isDeleted || isRemoved || noAccess || callerBan === 'PENDING';

	useEffect(() => {
		if (!item?.id) {
			return;
		}
		let cancelled = false;
		const tick = () =>
			apiGetGroupChatInfo(item.id)
				.then((info) => {
					if (!cancelled && info.active !== item.active) {
						reload();
					}
				})
				.catch(() => undefined);
		const timer = window.setInterval(tick, POLL_MS);
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [item?.id, item?.active, reload]);

	const authorContent = useGroupChatAuthorContent({
		consultingType: item?.consultingType,
		sourceLanguage: item?.sourceLanguage,
		hintMessage: item?.hintMessage,
		hintMessageTranslations: item?.hintMessageTranslations,
		groupChatRulesTranslations: item?.groupChatRulesTranslations
	});

	const { plannedStart, upcomingDates, series, durationMinutes, endsAt } =
		useGroupWaitingRoomSchedule(item);

	const join = useCallback(() => {
		if (!item?.id || joinBusy || joinBlocked) {
			return false;
		}
		/* Never into a circle that has not started (live circle, 4 Dec
		   2026): the server would add the person to the room all the same.
		   An admission that came early waits for the start too. */
		if (!active) {
			setWaitingForStart(true);
			return false;
		}
		setWaitingForStart(false);
		setJoinBusy(true);
		setJoinFailed(false);
		// Returned so the closing animation keeps the screen covered until the
		// request has settled and the chat has opened.
		return apiPutGroupChat(item.id, GROUP_CHAT_API.JOIN)
			.then(() => {
				navigate(
					getSessionNavigationPath({
						listPath: '/sessions/user/view',
						sessionId: item.id,
						groupId: item.matrixRoomId,
						rid: session.rid,
						isGroup: true,
						isAsker: true,
						isEmptyEnquiry: false,
						tabSuffix: ''
					}),
					{ replace: true }
				);
			})
			.catch((error) => {
				if (
					reportCentreLegalBlock(getCounsellingDpaFailure(error), t)
				) {
					setJoinBusy(false);
					return false;
				}
				const notice = getCounsellingDpaNotification(error, t, {
					groupJoin: true
				});
				const refusal = joinRefusalOf(error);
				if (error?.message === FETCH_ERRORS.USER_BANNED_FROM_CHAT)
					setRemoved(true);
				else if (notice && notifications)
					notifications.addNotification(notice);
				else if (refusal === 'noAccess') {
					setWaitingForAdmission(false);
					setJoinRefusal(refusal);
				} else if (refusal === 'admissionExpired' && callGroup) {
					// Back into the waiting room: the moderator sees them again.
					setJoinRefusal(refusal);
					setWaitingForAdmission(true);
					setAdmissionAttempt((attempt) => attempt + 1);
				} else setJoinFailed(true);
				setJoinBusy(false);
				// The person stays: the closing animation need not wait for a chat.
				return false;
			});
	}, [
		item,
		active,
		joinBusy,
		joinBlocked,
		callGroup,
		navigate,
		session?.rid,
		notifications,
		t
	]);

	/* ORISO-UserService#1747 (flow 2): an audio or video circle's link leads
	   here, and the person knocks like everyone else (#2237): they agree,
	   wait, and a moderator in the group's running call lets them in. Only
	   then is the group joined, and its running call opens by itself
	   (`callAutoJoin`). Text circles keep "agree and join". */
	useGroupWaitingAdmission({
		chatId,
		// Let in before the start: parked until it starts (no knocking).
		enabled:
			callGroup &&
			waitingForAdmission &&
			!waitingForStart &&
			!joinBlocked,
		attempt: admissionAttempt,
		onAdmitted: () => {
			if (item?.id) markCallAutoJoin(item.id);
			void join();
		},
		// Not invited: nobody would ever let the person in.
		onRefused: () => {
			setWaitingForAdmission(false);
			setJoinRefusal('noAccess');
		}
	});
	/* The circle started while the person waited for it: in they go. In a
	   call circle an admission from before the start may have run out
	   (10 min): the person knocks again and enters on that answer, which
	   also marks the call to open by itself (code review on FE#2812). */
	useEffect(() => {
		if (!waitingForStart || !active || joinBlocked) return;
		let cancelled = false;
		// After this render: the join sets state of its own. A newer render
		// takes over, so one start never sends two joins.
		void Promise.resolve().then(() => {
			if (cancelled) return;
			if (callGroup) {
				setWaitingForStart(false);
				setAdmissionAttempt((attempt) => attempt + 1);
			} else void join();
		});
		return () => {
			cancelled = true;
		};
	}, [waitingForStart, active, joinBlocked, join, callGroup]);
	const waitedAMinute = useAfterDelay(
		callGroup && waitingForAdmission && active,
		60_000
	);
	const handleJoin = useCallback(() => {
		setInviteConsentSaveFailed(false);
		if (!callGroup) return join();
		if (!item?.id || joinBlocked) return false;
		/* The agreement click is the gesture: camera and microphone are asked
		   now, not when the call opens (#2237). */
		askCallDevicesWhileWaiting(item.modality);
		setWaitingForAdmission(true);
		return false;
	}, [callGroup, item, joinBlocked, join]);

	/* The submit happened in registration. Record the same policy for this
	   circle, then use the normal waiting/admission path. A changed policy or invalid session falls back to the explicit room gate. */
	const canUseInvite = Boolean(
		invite &&
			invitePolicy?.binding === invite.binding &&
			invite.agencyId === agencyId
	);
	const over = isGroupCircleOver({ active, endsAt });
	const continueInvite = useRef(handleJoin);
	useLayoutEffect(() => {
		continueInvite.current = () => {
			if (!invite || !canUseInvite || over || joinBlocked) return false;
			setRecordedPolicy(invite.binding);
			return handleJoin();
		};
	}, [invite, canUseInvite, over, joinBlocked, handleJoin]);
	const inviteSaveStarted = useRef(false);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	useEffect(() => {
		if (!invite || !invitePending || !item || inviteSaveStarted.current)
			return;
		if (callerBan === 'PENDING') return;
		const canEnter = !over && !joinBlocked && invite.agencyId === agencyId;
		if (canEnter && !readable) return;

		inviteSaveStarted.current = true;
		const confirmation =
			canEnter && canUseInvite && readGroupInviteJoin(chatId)
				? record().then(() => true)
				: Promise.resolve(false);
		void confirmation
			.then((confirmed) => {
				if (
					confirmed &&
					mounted.current &&
					readGroupInviteJoin(chatId)
				) {
					void continueInvite.current();
				}
				forgetGroupInviteJoin(chatId);
			})
			.catch(() => {
				// The same agreement may still be recorded on an explicit retry.
				if (mounted.current) setInviteConsentSaveFailed(true);
			})
			.finally(() => {
				if (mounted.current) setInvitePending(false);
			});
	}, [
		invite,
		invitePending,
		item,
		agencyId,
		chatId,
		callerBan,
		over,
		joinBlocked,
		readable,
		canUseInvite,
		record
	]);

	const retryInviteConsent = inviteConsentSaveFailed && canUseInvite;
	const handleEntryAction = () => {
		if (!retryInviteConsent) return handleJoin();
		if (invitePending) return false;
		inviteSaveStarted.current = false;
		setInviteConsentSaveFailed(false);
		setInvitePending(true);
		return false;
	};

	if (!ready) {
		return <EntryRoomLoading continuingJoin={invitePending} />;
	}

	if (!item) {
		return (
			<Box
				sx={{
					minHeight: '100vh',
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
					px: 3,
					textAlign: 'center'
				}}
				data-cy="group-entry-missing"
			>
				<Typography sx={{ color: registrationMd3.onSurfaceVariant }}>
					{tr(
						'missing',
						'Diese Gruppe gibt es nicht mehr oder Sie haben keinen Zugang.'
					)}
				</Typography>
			</Box>
		);
	}

	const topicName = getGroupWaitingRoomTopic(
		item,
		userData?.dataPrivacyConfirmation
	);
	const agencyName = item.assignedAgencies?.[0]?.name;

	return (
		<>
			<GroupWaitingRoom
				topicName={topicName}
				agencyName={agencyName}
				agencyId={agencyId}
				plannedStart={plannedStart}
				endsAt={endsAt}
				deletionDueAt={item.deletionDueAt}
				upcomingDates={upcomingDates}
				series={series}
				durationMinutes={durationMinutes}
				eventId={item.id}
				welcomeText={authorContent.hintMessage || undefined}
				rules={authorContent.rules}
				active={active}
				onJoin={handleEntryAction}
				joinRetry={retryInviteConsent}
				joinBusy={joinBusy || invitePending}
				primaryLabel={
					invitePending
						? t(
								'registration.handover.status.preparing',
								'Wird vorbereitet …'
							)
						: undefined
				}
				consentRecorded={
					canUseInvite &&
					(retryInviteConsent || recordedPolicy === invite?.binding)
				}
				joinBlocked={joinBlocked}
				openBeforeStart
				admissionWaiting={
					waitingForStart && !active
						? t(
								'groupChat.waitingAdmission.waitingForStart',
								'Angemeldet. Sobald die Gruppe beginnt, kommen Sie automatisch hinein.'
							)
						: callGroup && waitingForAdmission
							? t('groupChat.waitingAdmission.waiting')
							: undefined
				}
				admissionSoon={
					waitedAMinute
						? t('groupChat.waitingAdmission.openSoon')
						: undefined
				}
				joinNotice={
					isRemoved
						? t('groupChat.removed.overlay.headline')
						: joinRefusal
							? t(JOIN_REFUSAL_TEXT[joinRefusal])
							: inviteConsentSaveFailed
								? t(
										'groupChat.consent.saveFailed',
										'Ihre Zustimmung konnte nicht gespeichert werden. Bitte versuchen Sie es erneut.'
									)
								: joinFailed
									? t(
											'groupChat.joinError.overlay.headline',
											'Der Beitritt hat nicht geklappt.'
										)
									: undefined
				}
			/>
		</>
	);
};

/**
 * The chat as the asker's own session list carries it. That list is what
 * the app renders everywhere else, and it is answered for a member who
 * was only assigned so far; `/users/chat/room/{id}` is tried second — on
 * predev it answered 500 for exactly that member (2026-09-07).
 */
const useGroupChatSession = (chatId: number) => {
	const [session, setSession] = useState<ExtendedSessionInterface | null>(
		null
	);
	const [ready, setReady] = useState(false);
	const [version, setVersion] = useState(0);
	const reload = useCallback(() => setVersion((v) => v + 1), []);

	useEffect(() => {
		if (!Number.isFinite(chatId)) {
			setSession(null);
			setReady(true);
			return;
		}
		let cancelled = false;
		const pick = (list: { sessions?: Array<{ chat?: { id?: number } }> }) =>
			(list?.sessions || []).find((entry) => entry.chat?.id === chatId);
		apiGetAskerSessionList()
			.then(async (list) => {
				const found = pick(list);
				if (found) {
					return found;
				}
				return apiGetChatRoomById(chatId)
					.then((byRoom) => pick(byRoom))
					.catch(() => undefined);
			})
			.then((found) => {
				if (cancelled) {
					return;
				}
				setSession(
					found ? buildExtendedSession(found as never, null) : null
				);
				setReady(true);
			})
			.catch(() => {
				if (!cancelled) {
					setSession(null);
					setReady(true);
				}
			});
		return () => {
			cancelled = true;
		};
	}, [chatId, version]);

	return { session, ready, reload };
};
