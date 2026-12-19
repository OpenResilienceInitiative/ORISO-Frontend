import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import {
	AUTHORITIES,
	hasUserAuthority,
	SessionTypeContext,
	useConsultingType,
	UserDataContext,
	NotificationsContext,
	ActiveSessionContext,
	useTenant
} from '../../globalState';
import { getCounsellingDpaNotification } from '../../utils/counsellingDpaNotification';
import { useGroupCallerBan } from './useGroupCallerBan';
import { mobileListView } from '../app/navigationHandler';
import { SessionHeaderComponent } from '../sessionHeader/SessionHeaderComponent';
import { SESSION_LIST_TAB } from '../session/sessionHelpers';
import {
	apiGetGroupChatInfo,
	apiPutGroupChat,
	FETCH_ERRORS,
	GROUP_CHAT_API
} from '../../api';
import { Overlay, OVERLAY_FUNCTIONS, OverlayItem } from '../overlay/Overlay';
import { BUTTON_TYPES, ButtonItem } from '../button/Button';
import { HandoverGateButton } from '../app/registrationLoader/HandoverGateButton';
import { logoutAndForgetDevice } from '../logout/logout';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { startCallState, type CallKind } from '../call/startCallIntent';
import { ReactComponent as WarningIcon } from '../../resources/img/icons/i.svg';
import './joinChat.styles';
import { Headline } from '../headline/Headline';
import { Text } from '../text/Text';
import { ReactComponent as XIcon } from '../../resources/img/illustrations/x.svg';
import { useWatcher } from '../../hooks/useWatcher';
import { useSearchParam } from '../../hooks/useSearchParams';
import { useTranslation } from 'react-i18next';
import { useTimeoutOverlay } from '../../hooks/useTimeoutOverlay';
import { OVERLAY_REQUEST } from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';
import { WaitingAreaRules } from './WaitingAreaRules';
import {
	WaitingAreaCountdown,
	WaitingAreaMotionToggle
} from './waitingClock/WaitingAreaCountdown';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { GroupChatCalendarMenu } from './GroupChatCalendarMenu';
import { useGroupChatAuthorContent } from './useGroupChatAuthorContent';
import { getGroupChatWaitingAreaVisibility } from './groupChatHelpers';
import { GroupWaitingRoom } from './entryRoom/GroupWaitingRoom';
import { CallPrejoinDialog } from '../call/prejoin/CallPrejoinDialog';
import { shouldShowDeviceCheck } from '../call/prejoin/callPrejoin';
import { getGroupWaitingRoomTopic } from './entryRoom/groupWaitingRoomData';
import { useGroupWaitingRoomSchedule } from './entryRoom/useGroupWaitingRoomSchedule';
import { useGroupWaitingAdmission } from './waitingAdmission/useGroupWaitingAdmission';
import { markCallAutoJoin } from './waitingAdmission/callAutoJoin';
import { useAfterDelay } from './waitingAdmission/useAfterDelay';
import { askCallDevicesWhileWaiting } from './waitingAdmission/askCallDevices';
import {
	JOIN_REFUSAL_TEXT,
	joinRefusalOf,
	type JoinRefusal
} from './joinRefusal';
import {
	isPracticeMode,
	leavePracticeCall,
	openPracticeCallStage,
	practiceCircleCallAllowed
} from '../../practice';

interface JoinGroupChatViewProps {
	forceBannedOverlay?: boolean;
	bannedUsers?: string[];
}

/**
 * The moderator's clock, sized like the shared waiting room's (Frank,
 * 2026-10-19: the counter must look like the one behind the link): the content
 * column's own height minus what sits around the clock in it — the column's
 * padding, the headline and subline above, the rules line below.
 */
const MODERATOR_CLOCK_RESERVE = 180;
const moderatorClockHeight = (contentHeight: number) =>
	Math.max(160, contentHeight - MODERATOR_CLOCK_RESERVE);

const useModeratorClockHeight = (content: HTMLElement | null) => {
	const [height, setHeight] = useState(320);
	useEffect(() => {
		if (!content) return;
		const measure = () =>
			setHeight(moderatorClockHeight(content.clientHeight));
		measure();
		const RO = globalThis.ResizeObserver;
		if (!RO) return;
		const observer = new RO(measure);
		observer.observe(content);
		return () => observer.disconnect();
	}, [content]);
	return height;
};

export const JoinGroupChatView = ({
	forceBannedOverlay = false,
	bannedUsers = []
}: JoinGroupChatViewProps) => {
	const { t: translate } = useTranslation(['common', 'consultingTypes']);
	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext);
	const { userData } = useContext(UserDataContext);
	const notifications = useContext(NotificationsContext);
	const [overlayItem, setOverlayItem] = useState<OverlayItem>(null);
	const [overlayActive, setOverlayActive] = useState(false);
	const [redirectToSessionsList, setRedirectToSessionsList] = useState(false);
	const [checkingDevices, setCheckingDevices] = useState(false);
	const consultingType = useConsultingType(activeSession.item.consultingType);

	const [isButtonDisabled, setIsButtonDisabled] = useState(false);
	const [removedByServer, setRemovedByServer] = useState(false);
	const [isRequestInProgress, setIsRequestInProgress] = useState(false);
	const isAsker = hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData);
	/* #2237 (Frank, 2026-11-12): in an audio or video group the advice seeker
	   agrees while waiting, even before the start, and then waits. A
	   moderator in the group's running call sees them and lets them in; that
	   click is the only one: the group is joined here and its running call
	   joins by itself once the chat is open (`callAutoJoin`). Text groups
	   keep "agree and join" once they run; before the start everybody
	   waits for it (FE#2812). */
	const callGroup =
		isAsker &&
		(activeSession.item.modality === 'VIDEO' ||
			activeSession.item.modality === 'AUDIO');
	const [waitingForAdmission, setWaitingForAdmission] = useState(false);
	/* Live circle, 4 Dec 2026: an advice seeker who pressed before the
	   circle runs waits for its start and then enters by themselves; nobody
	   joins a circle the moderation has not started. The wait holds the
	   circle it was pressed in: another circle shown in this view is not
	   joined for it (CodeRabbit on FE#2812). */
	const [waitingForStart, setWaitingForStart] = useState<number | null>(null);
	/* Dev, 4 Dec 2026: a refusal that is no error says what is true. Without
	   access the way in stays shut; an admission that ran out puts the
	   person back into the waiting room (`admissionAttempt`). */
	const [joinRefusal, setJoinRefusal] = useState<JoinRefusal>();
	const [admissionAttempt, setAdmissionAttempt] = useState(0);
	const callerBan = useGroupCallerBan({
		askerId:
			isAsker &&
			!hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
				? userData.userId
				: undefined,
		chatId: activeSession.item.id,
		roomId: activeSession.item.matrixRoomId || activeSession.rid,
		active: Boolean(activeSession.item.active)
	});
	const joinBlockedByBan =
		removedByServer || callerBan === 'BANNED' || callerBan === 'PENDING';
	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const getSessionListTab = () =>
		`${sessionListTab ? `?sessionListTab=${sessionListTab}` : ''}`;

	const { path: listPath } = useContext(SessionTypeContext);

	const { visible: requestOverlayVisible, overlay: requestOverlay } =
		useTimeoutOverlay(
			// Disable the request overlay if upload is in progess because upload progress is shown in the ui already
			isRequestInProgress,
			null,
			null,
			null,
			2500
		);

	const joinButtonItem: ButtonItem = useMemo(
		() => ({
			label: translate('groupChat.join.button.label.join'),
			type: BUTTON_TYPES.PRIMARY
		}),
		[translate]
	);

	/* Frank, 21 Nov 2026 ("Call direkt starten"): the moderator of an audio
	   or video circle starts its call from the waiting room. The chat starts
	   on the way (`START`), then the conversation's own call button takes the
	   request (`startCallIntent`) with all its checks. The knock and admit of
	   the people waiting stay as they are. */
	const tenantSettings = useTenant()?.settings;
	const moderatorCallKind: CallKind | undefined =
		activeSession.item.modality === 'VIDEO'
			? 'video'
			: activeSession.item.modality === 'AUDIO'
				? 'audio'
				: undefined;
	const navigate = useNavigate();
	const location = useLocation();
	// Where the moderator is now: a START answer only hands the call request
	// to the room it was pressed in (CodeRabbit on FE#2483).
	const whereNow = React.useRef({
		key: location.key,
		chatId: activeSession.item.id
	});
	whereNow.current = { key: location.key, chatId: activeSession.item.id };

	const startButtonItem: ButtonItem = useMemo(
		() => ({
			label: translate(
				moderatorCallKind === 'video'
					? 'videoCall.button.startVideoCall'
					: moderatorCallKind === 'audio'
						? 'videoCall.button.startCall'
						: 'groupChat.join.button.label.start'
			),
			type: BUTTON_TYPES.PRIMARY
		}),
		[translate, moderatorCallKind]
	);

	const [buttonItem, setButtonItem] = useState(joinButtonItem);

	const startJoinGroupChatErrorOverlay: OverlayItem = {
		svg: XIcon,
		illustrationBackground: 'error',
		headline: translate('groupChat.joinError.overlay.headline'),
		buttonSet: [
			{
				label: translate('groupChat.joinError.overlay.buttonLabel'),
				function: OVERLAY_FUNCTIONS.CLOSE,
				type: BUTTON_TYPES.PRIMARY
			}
		]
	};

	const joinGroupChatClosedErrorOverlay: OverlayItem = useMemo(
		() => ({
			svg: XIcon,
			illustrationBackground: 'error',
			headline: translate('groupChat.join.chatClosedOverlay.headline'),
			buttonSet: [
				{
					label: translate(
						'groupChat.join.chatClosedOverlay.button1Label'
					),
					function: OVERLAY_FUNCTIONS.REDIRECT,
					type: BUTTON_TYPES.PRIMARY
				},
				{
					label: translate(
						'groupChat.join.chatClosedOverlay.button2Label'
					),
					function: OVERLAY_FUNCTIONS.LOGOUT,
					type: BUTTON_TYPES.SECONDARY
				}
			]
		}),
		[translate]
	);

	const bannedUserOverlay: OverlayItem = useMemo(
		() => ({
			svg: XIcon,
			illustrationBackground: 'large',
			headline: translate('banUser.banned.headline'),
			copy: translate('banUser.banned.info')
		}),
		[translate]
	);

	const updateGroupChatInfo = useCallback(() => {
		return apiGetGroupChatInfo(activeSession.item.id)
			.then((res) => {
				if (activeSession.item.active !== res.active) {
					reloadActiveSession();
				}
			})
			.catch((error) => {
				if (error.message === FETCH_ERRORS.NO_MATCH) {
					setOverlayItem(joinGroupChatClosedErrorOverlay);
					setOverlayActive(true);
				}
			});
	}, [
		activeSession.item.active,
		activeSession.item.id,
		reloadActiveSession,
		joinGroupChatClosedErrorOverlay
	]);

	const [startWatcher, stopWatcher, isWatcherRunning] = useWatcher(
		updateGroupChatInfo,
		5000
	);

	useEffect(() => {
		if (!isWatcherRunning) {
			startWatcher();
		}

		return () => {
			if (isWatcherRunning) {
				stopWatcher();
			}
		};
	}, [
		consultingType?.groupChat.isGroupChat,
		isWatcherRunning,
		startWatcher,
		stopWatcher
	]);

	useEffect(() => {
		if (
			hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData) &&
			!activeSession.item.active
		) {
			setButtonItem(startButtonItem);
		} else {
			setButtonItem(joinButtonItem);
		}
	}, [activeSession.item.active, userData, startButtonItem, joinButtonItem]);

	useEffect(() => {
		if (
			hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData) ||
			!hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData)
		) {
			setIsButtonDisabled(
				!activeSession.item.active ||
					bannedUsers.includes(userData.userName)
			);
		}
	}, [activeSession.item.active, bannedUsers, userData]);

	const handleOverlayClose = () => {
		setOverlayActive(false);
	};

	/* The request is handed back: the embedded waiting room's closing animation
	   keeps the screen covered until it has settled and the session has been
	   reloaded; `false` says the person stays (ORISO-Frontend#1737). */
	const handleButtonClick = (): Promise<unknown> | false => {
		if (joinBlockedByBan) return false;
		if (bannedUsers.includes(userData.userName)) {
			setOverlayItem(bannedUserOverlay);
			setOverlayActive(true);
			return false;
		}
		if (isRequestInProgress) {
			return false;
		}
		const startsIt =
			hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData) &&
			!activeSession.item.active;
		if (isAsker && !startsIt && !activeSession.item.active) {
			setWaitingForStart(activeSession.item.id);
			return false;
		}
		setWaitingForStart(null);
		setIsRequestInProgress(true);
		const groupChatApiCall =
			hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData) &&
			!activeSession.item.active
				? GROUP_CHAT_API.START
				: GROUP_CHAT_API.JOIN;
		const pressedIn = { key: location.key, chatId: activeSession.item.id };
		// Practice (FE#2545 D3): the moderator's start opens the practice
		// call at once, inside the click (its audio needs the gesture),
		// while the circle starts in memory. No call is handed over.
		// Only where the circle tour shows its call steps: a tenant without
		// group video calls ends the tour with no stage and no media.
		const practiceCall =
			groupChatApiCall === GROUP_CHAT_API.START &&
			Boolean(moderatorCallKind) &&
			isPracticeMode() &&
			practiceCircleCallAllowed({ ...tenantSettings });
		if (practiceCall) openPracticeCallStage();
		return apiPutGroupChat(activeSession.item.id, groupChatApiCall)
			.then(() => {
				const stillHere =
					whereNow.current.key === pressedIn.key &&
					whereNow.current.chatId === pressedIn.chatId;
				if (
					groupChatApiCall === GROUP_CHAT_API.START &&
					moderatorCallKind &&
					stillHere &&
					// Practice has no calls (FE#2545 D3): the practice call
					// stage is already open.
					!isPracticeMode()
				)
					navigate(
						{
							pathname: location.pathname,
							search: location.search,
							hash: location.hash
						},
						{
							replace: true,
							state: startCallState(
								activeSession.item.id,
								moderatorCallKind
							)
						}
					);
				return reloadActiveSession();
			})
			.catch((error) => {
				if (practiceCall) leavePracticeCall();
				// #1923: the server refuses a banned member with a reason.
				if (error?.message === FETCH_ERRORS.USER_BANNED_FROM_CHAT) {
					setRemovedByServer(true);
					setOverlayItem({
						...bannedUserOverlay,
						headline: translate(
							'groupChat.removed.overlay.headline'
						),
						copy: undefined
					});
					setOverlayActive(true);
					return false;
				}
				const notice = getCounsellingDpaNotification(error, translate, {
					groupJoin: groupChatApiCall === GROUP_CHAT_API.JOIN
				});
				if (notice && notifications) {
					notifications.addNotification(notice);
					return false;
				}
				const refusal =
					groupChatApiCall === GROUP_CHAT_API.JOIN
						? joinRefusalOf(error)
						: undefined;
				if (refusal === 'noAccess') {
					setWaitingForAdmission(false);
					setJoinRefusal(refusal);
					return false;
				}
				// Only where the person can wait again: a call circle.
				if (refusal === 'admissionExpired' && callGroup) {
					setJoinRefusal(refusal);
					setWaitingForAdmission(true);
					setAdmissionAttempt((attempt) => attempt + 1);
					return false;
				}
				setOverlayItem(startJoinGroupChatErrorOverlay);
				setOverlayActive(true);
				return false;
			})
			.finally(() => {
				setIsRequestInProgress(false);
			});
	};

	const noAccess = joinRefusal === 'noAccess';
	useGroupWaitingAdmission({
		chatId: activeSession.item.id,
		// Let in before the start: parked until it starts (no knocking).
		enabled:
			callGroup &&
			waitingForAdmission &&
			waitingForStart === null &&
			!joinBlockedByBan &&
			!noAccess,
		attempt: admissionAttempt,
		onAdmitted: () => {
			markCallAutoJoin(activeSession.item.id);
			void handleButtonClick();
		},
		// Not invited: nobody would ever let the person in.
		onRefused: () => {
			setWaitingForAdmission(false);
			setJoinRefusal('noAccess');
		}
	});
	const waitedAMinute = useAfterDelay(
		callGroup && waitingForAdmission && Boolean(activeSession.item.active),
		60_000
	);
	/* The circle started while the person waited for it: in they go. The
	   start also opens the caller-ban check; entry waits for its answer
	   and goes ahead once it allows it (Codex and CodeRabbit on FE#2812).
	   In a call circle an admission from before the start may have run out
	   (10 min): the person knocks again and enters on that answer, which
	   also marks the call to open by itself. */
	const enterOnStart = useRef(handleButtonClick);
	useEffect(() => {
		enterOnStart.current = handleButtonClick;
	});
	const enterNow =
		waitingForStart !== null &&
		waitingForStart === activeSession.item.id &&
		Boolean(activeSession.item.active) &&
		!joinBlockedByBan;
	useEffect(() => {
		if (!enterNow) return;
		let cancelled = false;
		// After this render: the join sets state of its own.
		void Promise.resolve().then(() => {
			if (cancelled) return;
			if (callGroup) {
				setWaitingForStart(null);
				setAdmissionAttempt((attempt) => attempt + 1);
			} else void enterOnStart.current();
		});
		return () => {
			cancelled = true;
		};
	}, [enterNow, callGroup]);
	const handleRoomJoin = (): Promise<unknown> | false => {
		if (noAccess) return false;
		if (!callGroup) return handleButtonClick();
		if (joinBlockedByBan) return false;
		/* The consent click is the gesture: camera and microphone are asked
		   now, not when the call opens (#2237). */
		askCallDevicesWhileWaiting(activeSession.item.modality);
		setWaitingForAdmission(true);
		return false;
	};

	const handleOverlayAction = (buttonFunction: string) => {
		if (buttonFunction === OVERLAY_FUNCTIONS.CLOSE) {
			setOverlayActive(false);
			setOverlayItem({});
		} else if (buttonFunction === OVERLAY_FUNCTIONS.REDIRECT) {
			setRedirectToSessionsList(true);
		} else if (buttonFunction === OVERLAY_FUNCTIONS.LOGOUT) {
			logoutAndForgetDevice();
		}
		setIsRequestInProgress(false);
	};

	useEffect(() => {
		if (forceBannedOverlay) {
			setOverlayItem(bannedUserOverlay);
			setOverlayActive(true);
		}
	}, [forceBannedOverlay, bannedUserOverlay]);

	const authorContent = useGroupChatAuthorContent({
		consultingType: activeSession.item.consultingType,
		sourceLanguage: activeSession.item.sourceLanguage,
		hintMessage: activeSession.item.hintMessage,
		hintMessageTranslations: activeSession.item.hintMessageTranslations,
		groupChatRulesTranslations:
			activeSession.item.groupChatRulesTranslations
	});
	const groupChatRules = authorContent.rules;
	const { plannedStart, upcomingDates, series, durationMinutes, endsAt } =
		useGroupWaitingRoomSchedule(activeSession.item);
	const { showCountdown, showRules, showRulesHeadline } =
		getGroupChatWaitingAreaVisibility(activeSession, plannedStart);
	const [animationOff, setAnimationOff] = useState(false);
	const prefersReducedMotion = usePrefersReducedMotion();
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	const clockHeight = useModeratorClockHeight(content);
	// The counsellor who opens the room gets her own waiting text (#1499).
	const canStartChat =
		hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData) &&
		!activeSession.item.active;
	// Calendar action and motion switch sit in the footer next to the main
	// button, not above and below the clock: every row stacked around the
	// clock is height the LED clock cannot have (#1499, Frank: the effect only
	// works when the clock is big — make room before shrinking it).
	const showCalendar =
		showCountdown && !!plannedStart && plannedStart.getTime() > Date.now();

	if (redirectToSessionsList) {
		mobileListView();
		return <Navigate to={listPath + getSessionListTab()} replace />;
	}

	/* #2016: a video circle's pre-lobby offers the call's device check as
	   an option; the choice waits for the group's next call. */
	const offerDeviceCheck = shouldShowDeviceCheck({
		surface: 'circleLobby',
		mediaSupported: Boolean(navigator.mediaDevices?.getUserMedia),
		roomRef: activeSession.rid,
		circleModality: activeSession.item.modality
	});
	const overlays = (
		<>
			{checkingDevices && activeSession.rid && (
				<CallPrejoinDialog
					modality="video"
					purpose="check"
					roomRef={activeSession.rid}
					onClose={() => setCheckingDevices(false)}
				/>
			)}
			{requestOverlayVisible && (
				<Overlay item={requestOverlay} name={OVERLAY_REQUEST} />
			)}

			{overlayActive && (
				<Overlay
					item={overlayItem}
					handleOverlay={handleOverlayAction}
					handleOverlayClose={handleOverlayClose}
				/>
			)}
		</>
	);

	/* Everyone waits in the same room as behind the group's link — clock,
	   "Mehr erfahren", calendar and the main action in the bar — only inside
	   the chat card instead of on the stage (#1219; Frank, 2026-10-16: the
	   room in the app must look like the one behind the link). The moderator
	   gets her own words and "Chat starten" (#1689). Internal team chats keep
	   the plain view below: no clock, no rules (#979). */
	if (isAsker || showRules) {
		const item = activeSession.item;
		const topic =
			typeof item.topic === 'string' ? item.topic : item.topic?.name;
		return (
			<div className="session joinChat joinChat--room">
				<SessionHeaderComponent
					isJoinGroupChatView={true}
					bannedUsers={bannedUsers}
				/>
				<GroupWaitingRoom
					embedded
					audience={canStartChat ? 'moderator' : 'participant'}
					callKind={moderatorCallKind}
					primaryLabel={isAsker ? undefined : buttonItem.label}
					primaryTourTarget={
						canStartChat ? 'groupchat-start-button' : undefined
					}
					askConsent={isAsker}
					topicName={
						isAsker
							? getGroupWaitingRoomTopic(
									item,
									userData.dataPrivacyConfirmation
								)
							: topic || undefined
					}
					agencyName={item.assignedAgencies?.[0]?.name}
					agencyId={item.assignedAgencies?.[0]?.id}
					plannedStart={plannedStart}
					endsAt={endsAt}
					upcomingDates={upcomingDates}
					series={series}
					durationMinutes={durationMinutes}
					eventId={item.id}
					welcomeText={authorContent.hintMessage || undefined}
					rules={groupChatRules}
					active={Boolean(item.active)}
					joinBlocked={
						joinBlockedByBan ||
						noAccess ||
						bannedUsers.includes(userData.userName)
					}
					joinNotice={
						callerBan === 'BANNED'
							? translate('groupChat.removed.overlay.headline')
							: joinRefusal
								? translate(JOIN_REFUSAL_TEXT[joinRefusal])
								: undefined
					}
					onJoin={handleRoomJoin}
					joinBusy={isRequestInProgress}
					openBeforeStart={isAsker}
					admissionWaiting={
						waitingForStart === item.id && !item.active
							? translate(
									'groupChat.waitingAdmission.waitingForStart'
								)
							: callGroup && waitingForAdmission
								? translate(
										'groupChat.waitingAdmission.waiting'
									)
								: undefined
					}
					admissionSoon={
						waitedAMinute
							? translate('groupChat.waitingAdmission.openSoon')
							: undefined
					}
					onDeviceCheck={
						offerDeviceCheck
							? () => setCheckingDevices(true)
							: undefined
					}
				/>
				{overlays}
			</div>
		);
	}

	return (
		<div className="session joinChat">
			<SessionHeaderComponent
				isJoinGroupChatView={true}
				bannedUsers={bannedUsers}
			/>
			<div
				className="joinChat__content session__content"
				ref={setContent}
			>
				{/* The scheduled-chat countdown carries its own headline
				    ("Dein Gruppen-Chat beginnt in …"); a second static heading
				    above it just repeats the frame. Only show the standalone
				    "Spielregeln"-headline in the no-countdown (hint message) view.
				    Internal team chats show neither (#979). */}
				{showRulesHeadline && (
					<Headline
						text={translate('groupChat.join.content.headline')}
						semanticLevel="4"
					/>
				)}
				{/* An author-written greeting is real content, not waiting-room
				    chrome — it stays visible for internal team chats too. */}
				{!!authorContent.hintMessage && !showCountdown && (
					<Text text={authorContent.hintMessage} type="standard" />
				)}
				{showCountdown && plannedStart && (
					<div className="joinChat__waitingBox">
						<WaitingAreaCountdown
							plannedStart={plannedStart}
							welcomeText={authorContent.hintMessage || undefined}
							rules={groupChatRules}
							animationOff={animationOff}
							onAnimationOffChange={setAnimationOff}
							audience={
								canStartChat ? 'moderator' : 'participant'
							}
							callKind={moderatorCallKind}
							hideMotionToggle
							clockSize="fit"
							fitHeight={clockHeight}
							spacing="tight"
							labelsOutside
							gap={8}
						/>
					</div>
				)}
				{showRules && (
					<WaitingAreaRules
						rules={groupChatRules}
						animationOff={animationOff}
						ariaLabel={translate(
							'groupChat.join.waitingArea.rulesLabel'
						)}
					/>
				)}
			</div>
			<div className="joinChat__button-container">
				{!hasUserAuthority(AUTHORITIES.CREATE_NEW_CHAT, userData) &&
					!activeSession.item.active && (
						<p className="joinChat__warning-message">
							<WarningIcon />
							{translate(
								hasUserAuthority(
									AUTHORITIES.ASKER_DEFAULT,
									userData
								)
									? 'groupChat.join.warning.message'
									: 'groupChat.join.warning.consultant.message'
							)}
						</p>
					)}
				<div className="joinChat__actions">
					{showCalendar && (
						<div className="joinChat__actionsStart">
							<GroupChatCalendarMenu
								start={plannedStart}
								durationMinutes={durationMinutes}
								eventId={activeSession.item.id}
							/>
						</div>
					)}
					<div className="joinChat__actionsMain">
						{/* The same gate as every waiting room (#1219): brand
						    colour while it waits instead of a greyed-out
						    button, and a sweep while the join request runs. */}
						<HandoverGateButton
							state={
								isRequestInProgress
									? 'entering'
									: isButtonDisabled
										? 'preparing'
										: 'ready'
							}
							progress={
								isButtonDisabled && !isRequestInProgress
									? 0
									: undefined
							}
							indeterminate={isRequestInProgress}
							label={buttonItem.label}
							status=""
							onEnter={handleButtonClick}
							closing="messageField"
							testingAttribute="group-join-button"
						/>
					</div>
					{showCountdown && plannedStart && (
						<div className="joinChat__actionsEnd">
							<WaitingAreaMotionToggle
								label={translate(
									'groupChat.join.waitingArea.countdown.toggleLabel'
								)}
								checked={animationOff || prefersReducedMotion}
								disabled={prefersReducedMotion}
								onChange={setAnimationOff}
							/>
						</div>
					)}
				</div>
			</div>

			{overlays}
			{/* The plain view has no bar to say it in (the room above
			    says it next to its shut "Beitreten"). */}
			{noAccess && (
				<Overlay
					item={{
						svg: XIcon,
						illustrationBackground: 'large',
						headline: translate(JOIN_REFUSAL_TEXT.noAccess),
						buttonSet: [
							{
								label: translate(
									'groupChat.joinError.overlay.buttonLabel'
								),
								function: OVERLAY_FUNCTIONS.CLOSE,
								type: BUTTON_TYPES.PRIMARY
							}
						]
					}}
					handleOverlay={() => setJoinRefusal(undefined)}
					handleOverlayClose={() => setJoinRefusal(undefined)}
				/>
			)}
		</div>
	);
};
