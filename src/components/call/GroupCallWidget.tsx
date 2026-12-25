import { CircleCallNotice } from './CircleCallNotice';
/**
 * GroupCallWidget - Multi-participant group video calls using Element Call
 * Element Call is a production-ready group calling solution built on Matrix and LiveKit
 * https://github.com/element-hq/element-call
 */

import React, {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useState,
	useRef
} from 'react';
import { useTranslation } from 'react-i18next';
import { ClientEvent, type Room, RoomStateEvent } from 'matrix-js-sdk';
import { MatrixRTCSessionEvent } from 'matrix-js-sdk/lib/matrixrtc/MatrixRTCSession';
import { callManager, CallData } from '../../services/CallManager';
import { CallShareForCall } from './share/CallShareForCall';
import { mediaRoomOf } from './share/callGuests';
import { apiCreateCallShareLink } from '../../api/apiCallShareLink';
import {
	deliverJoinMedia,
	devicesForCall,
	type JoinMedia
} from './prejoin/callPrejoin';
import { useCallStartForCall } from './prejoin/useCallStartForCall';
import { useJoinMediaForCall } from './prejoin/useJoinMediaForCall';
import {
	groupConversationRoomOf,
	useLeaveCallWhenRemoved
} from './useLeaveCallWhenRemoved';
import {
	NOTIFICATION_TYPE_WARNING,
	NotificationsContext
} from '../../globalState/provider/NotificationsProvider';
import {
	CallOpenInAnotherTabError,
	CallRoomMembershipTimeoutError,
	type ElementCallAppearance,
	type OrisoHostSharePlace,
	type OrisoWindowCommand,
	useElementCallWidget
} from './widget/useElementCallWidget';
import { appConfig } from '../../utils/appConfig';
import { useMatrixClient } from '../../globalState/context/MatrixClientContext';
import { useCallCounsellors } from './callCounsellors';
import {
	getAutoFitStageSize,
	RESIZE_EDGES,
	resizeCursorForEdge,
	resizeStageFromPointer,
	type ResizeEdge,
	type Size
} from '../../utils/videoTileSizing';
import { releaseWindowMediaStream } from '../../utils/callMediaStreamCleanup';
import {
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../globalState';
import { useOwnAvatarUserId } from '../../hooks/useOwnAvatarUserId';
import {
	forgetPublishedIdentity,
	type IdentityClient,
	publishCallIdentity,
	republishCallIdentity
} from './publishCallIdentity';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import { CallKnockNoticeHost } from './knockNotice/CallKnockNoticeHost';
import { callKnockScopeOf } from './knockNotice/callKnockModel';
import { useCallKnocks } from './knockNotice/useCallKnocks';
import { useCallShareLinkKnock } from './knockNotice/useCallShareLinkKnock';
import {
	type CallConversation,
	callerNameOf,
	callPartyOf,
	counterpartOf
} from './callParty';
import { isLoginOf } from '../../utils/isLoginOf';
import { isAdviceSeekerViewer } from '../../utils/maskCounsellorLogins';
import { callWidgetEntryOf } from './callHostContext';
import { TopicsContext } from '../../globalState/provider/TopicsProvider';
import { IncomingCallCard } from './states/IncomingCallCard';
import type { DeclineReply } from './declineReply/declineReply';
import { sendDeclineReply } from './declineReply/sendDeclineReply';
import { errorSnackbarEntry } from '../m3Snackbar/errorSnackbarEntry';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	isKnockingOnCall,
	readPendingKnock
} from '../directLinkEntry/directLinkEntryFlow';
import { answerOrKnock } from '../directLinkEntry/answerOrKnock';
import { DockedCall } from './states/DockedCall';
import { useRegisterFloatingSurface } from '../floatingSurfaces/floatingSurfaces';
import { usePersonalDisplay } from '../../features/personal-display/PersonalDisplayProvider';
import { callShowsPicture } from './callPanelSize';
import { ReactComponent as MaximizeIcon } from '../../resources/img/icons/maximize-content.svg';
import { Loading } from '../app/Loading';
import { useCallStartedOnce } from './useCallStartedOnce';
import './GroupCallWidget.scss';

const GROUP_DEFAULT_WIDTH = 520;
const GROUP_DEFAULT_HEIGHT = 320;
const GROUP_ASPECT = GROUP_DEFAULT_WIDTH / GROUP_DEFAULT_HEIGHT;
const GROUP_MIN = { width: 280, height: 180 };

/**
 * How long the surface waits for the call's own goodbye, in ms.
 *
 * Long enough for a postMessage round trip and the leave it triggers, short
 * enough that a wedged iframe is not something the user has to sit through.
 */
const HANGUP_HANDSHAKE_MS = 1500;

/*
 * How far one arrow key moves a handle, in px.
 *
 * Enough to be worth a keypress and small enough to aim with; `Shift`
 * takes bigger strides, as it does in every other resizable thing.
 */
const RESIZE_STEP = 16;
const RESIZE_STEP_FAST = 64;

/** The loader's fade over the starting call (`.element-call-pending`), in ms. */
const PENDING_FADE_MS = 160;

/** How long "Link teilen" waits before asking the server a second time, in ms. */
const INVITE_LINK_RETRY_MS = 1000;

/*
 * How long to wait between attempts to say who we are, in ms.
 *
 * The window is the one the lifecycle card waits out: a refreshed client is
 * announced before its crypto is up and before its first sync has the room's
 * encryption state, and both make an identity publication refuse.
 *
 * The ladder used to END — three delays, seven seconds, and then silence for
 * the rest of the call. Seven seconds is a guess about somebody else's
 * machine: `initRustCrypto()` plus a first sync on a cold profile can take
 * longer, and nothing else re-runs this. The people already in the call were
 * seeded into the arrival set at mount, so no membership change announces to
 * them afterwards either; the person stayed initials for good.
 *
 * So the ladder no longer runs out: its last rung repeats until the publish
 * gets through or the effect's cleanup cancels it. An attempt is a local
 * encryption check and at most one state send that fails fast, every eight
 * seconds — and in the only case where it can go on forever (a call room
 * that is somehow not encrypted) the identity may never be published at all,
 * which is the refusal working.
 */
const IDENTITY_RETRY_DELAYS_MS = [1000, 2000, 4000] as const;
const IDENTITY_RETRY_CEILING_MS = 8000;

/*
 * FE#2233: how long the call's address waits for its conversation, whose
 * kind (`orisoCallType`) and topic (`orisoTopic`) go on it. The room is
 * joined meanwhile. The lookup is one userservice request, already settled
 * for an incoming call (it starts when the call rings); a slow or failing
 * userservice must not keep anybody out of the call, so after this the call
 * starts without them — `single`/`group` from the call itself.
 */
const CALL_CONVERSATION_WAIT_MS = 2000;

/** Looks up the conversation a call belongs to; returns the effect cleanup. */
const conversationOf = (
	roomId: string,
	found: (conversation: CallConversation | null) => void
): (() => void) => {
	const controller = new AbortController();
	apiGetSessionRoomsByRoomIds([roomId], controller.signal)
		.then(({ sessions }) => {
			if (!controller.signal.aborted) found(sessions?.[0] ?? null);
		})
		.catch(() => {
			// Settled without a conversation: nothing to wait for any more.
			if (!controller.signal.aborted) found(null);
		});
	return () => controller.abort();
};

export const GroupCallWidget: React.FC = () => {
	const { t, i18n } = useTranslation();
	const { preferences: displayPreferences, scheme: displayScheme } =
		usePersonalDisplay();
	const { matrixClientService } = useMatrixClient();
	// Outside the app's providers (Storybook) there is no topic catalogue.
	const topics = useContext(TopicsContext)?.topics;
	// `null` until a provider is above us; the widget renders in places that
	// do not guarantee one.
	const userData = useContext(UserDataContext)?.userData;
	const ownAvatarUserId = useOwnAvatarUserId();
	const [callData, setCallData] = useState<CallData | null>(null);
	/* The conversation the call belongs to, and a second call's (FE#1904). */
	const [conversation, setConversation] = useState<CallConversation | null>(
		null
	);
	/* The conversation room whose lookup has answered, or given up (FE#2233). */
	const [conversationSettledFor, setConversationSettledFor] = useState<
		string | null
	>(null);
	const [waitingCall, setWaitingCall] = useState<CallData | null>(null);
	const [waitingConversation, setWaitingConversation] =
		useState<CallConversation | null>(null);
	const [callState, setCallState] = useState<string | null>(null);
	const [elementCallUrl, setElementCallUrl] = useState<string>('');
	const [isDismissed, setIsDismissed] = useState(false);
	/*
	 * Bumped whenever the service swaps its client out.
	 *
	 * A token refresh replaces the client inside `MatrixClientService` and
	 * takes the old client's listeners with it, but the service object — which
	 * is what the context holds and what the identity effect below depends on
	 * — stays the same. Without this the effect kept a dead MatrixRTC listener
	 * until some unrelated render happened, so nobody arriving after the
	 * refresh was re-announced to and they saw this person as initials.
	 */
	const [clientGeneration, setClientGeneration] = useState(0);
	useEffect(() => {
		const unsubscribe = matrixClientService?.onClientChange?.(() =>
			setClientGeneration((generation) => generation + 1)
		);
		return (): void => unsubscribe?.();
	}, [matrixClientService]);

	/** `thisTabOnly`: another tab is in the call; it must run on there. */
	const closeSurface = useCallback((thisTabOnly: boolean) => {
		// Release camera and microphone while the iframe is still in the
		// document. Clearing the state below unmounts it, and navigating an
		// iframe that the browser has already detached does not load anything —
		// the capture would stay alive until a reload. This is the path Element
		// Call's own hangup button takes, so it has to release here rather than
		// rely on the teardown in useElementCallWidget.
		if (iframeRef.current) {
			iframeRef.current.src = 'about:blank';
		}
		setElementCallUrl('');
		setIsDismissed(true);
		if (callManager.hasActiveCall()) {
			if (thisTabOnly) callManager.leaveThisTabOnly();
			else callManager.leaveCall();
		} else {
			setCallData(null);
			setCallState(null);
		}
	}, []);
	const closeCallSurface = useCallback(
		() => closeSurface(false),
		[closeSurface]
	);

	// The host owns Matrix I/O and crypto. The iframe receives no access token,
	// creates no second Matrix device and has no SPA compatibility path.
	const callRoomId = callData
		? (callData.elementCallRoomId ?? callData.roomId)
		: null;
	/*
	 * The conversation the call belongs to is looked up by its signal room.
	 * A shared-call guest has none.
	 */
	const conversationRoomId = callData?.sharedCallGuest
		? undefined
		: callData?.signalRoomId || callData?.roomId;
	const shouldPrepareWidget =
		!!callData &&
		callState !== 'left' &&
		(!callData.isIncoming ||
			callState === 'connecting' ||
			callState === 'in_call');
	// Sharing the call and admitting knocks are the counsellor's.
	const isConsultantUser = Boolean(
		userData && hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData)
	);

	// Only this call's knocks (#1892): never the counsellor's other conversations.
	const knockScope = useMemo(
		() => callKnockScopeOf(callData),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[callData?.signalRoomId, callData?.roomId, callData?.elementCallRoomId]
	);

	// A legacy call renders no widget (see below): nothing to knock on.
	const knocksEnabled =
		isConsultantUser && shouldPrepareWidget && !!callData?.usesElementCall;

	// Polled once here: the notice and the call's own count show the same list.
	const callKnocks = useCallKnocks({
		enabled: knocksEnabled,
		scope: knockScope
	});
	// The call link's "Anklopfen" (UserService#1488), for the switch in the
	// call (ElementCall#109). Every counsellor in the call may change it.
	// UserService#1662: group calls and Gesprächskreise have a link too. The
	// server binds an encrypted group call from its creator's registration
	// (CallManager's observation request) and registers guests under the
	// creator's Beratungsstelle.
	const shareLinkCall = useMemo(
		() =>
			callData?.signalRoomId && callData.callId
				? {
						sourceRoomId: callData.signalRoomId,
						callId: callData.callId
					}
				: null,
		[callData?.signalRoomId, callData?.callId]
	);
	const shareLinkKnock = useCallShareLinkKnock({
		// Hung up: stop once the call surface closes, whatever the call manager still holds.
		enabled: knocksEnabled && !isDismissed,
		call: shareLinkCall
	});
	const knockState = useMemo(
		() =>
			isConsultantUser
				? {
						waiting: callKnocks.people.length,
						knock: shareLinkKnock.knock
					}
				: null,
		[isConsultantUser, callKnocks.people.length, shareLinkKnock.knock]
	);

	/*
	 * #2016 / ElementCall#116: what the person chose in the device check
	 * before joining (the call message, or the circle's pre-lobby). Held for
	 * the whole call and put on the widget URL, so the call starts with it:
	 * a camera switched off there is never captured, and the microphone and
	 * camera picked there are used (by label — the call runs on another
	 * origin, where the device ids differ).
	 */
	const joinMediaRoom = callData?.signalRoomId ?? callData?.roomId;
	const joinMediaIsVideo = !!callData?.isVideo;
	const joinMediaCallKey =
		shouldPrepareWidget && callData
			? `${callData.callId ?? ''}|${callRoomId ?? ''}`
			: null;
	const joinMedia = useJoinMediaForCall(joinMediaRoom, joinMediaCallKey);
	const callStart = useCallStartForCall(
		joinMediaIsVideo,
		joinMedia,
		joinMediaCallKey
	);

	const [isMobileView, setIsMobileView] = useState(false);
	/* Put aside into the dock; the iframe stays mounted, or the call drops. */
	const [isMinimized, setIsMinimized] = useState(false);
	const [isFullscreen, setIsFullscreen] = useState(false);
	/*
	 * Call design S10 (5c): on a phone the call can float in the upper half
	 * while ORISO keeps running below; `floatTop` is where its grip put it.
	 * The call switches it with the same `toggle_fullscreen` it uses for
	 * browser full screen on a desktop.
	 */
	const [isFloating, setIsFloating] = useState(false);
	const [floatTop, setFloatTop] = useState(0);
	const floatDragRef = useRef<{ startY: number; startTop: number } | null>(
		null
	);
	/*
	 * Call design S2: the call draws minimise and full screen in its own
	 * header (`orisoHostChrome`), so the host's corner buttons no longer sit
	 * on top of it. Kill-switch: `appConfig.calls.hostChrome === false`.
	 */
	const hostChrome = appConfig?.calls?.hostChrome !== false;
	// The handlers live further down; the widget keeps the latest one.
	const windowCommandRef = useRef<(command: OrisoWindowCommand) => void>(
		() => undefined
	);
	const onWindowCommand = useCallback(
		(command: OrisoWindowCommand) => windowCommandRef.current(command),
		[]
	);
	// On a phone the call fills the screen unless it floats (S10).
	const windowState = useMemo(
		() => ({
			fullscreen: isMobileView ? !isFloating : isFullscreen
		}),
		[isMobileView, isFloating, isFullscreen]
	);

	/*
	 * Call design S8: a counsellor hands out the call's link from the call's
	 * own header ("Link teilen"). The link is the same one the share button
	 * makes (UserService#1487): created on first use, reused after, with
	 * "Anklopfen" on, so whoever opens it knocks and is let in here.
	 */
	const canInvite =
		isConsultantUser && !!shareLinkCall && !callData?.sharedCallGuest;
	/* UserService#1662 (Frank, 17 Nov): a group call a plain member or an
	   advice seeker started has no binding, so no link. Once the server has
	   said so the bounded number of times, nothing here offers or creates
	   one. "Link teilen" inside the running call is on its address, which is
	   built once; changing it would reload the call, so the call is told
	   live (`inviteAvailable`) and drops its link entries. */
	const linkShareable = shareLinkKnock.shareable;
	// #2902 review: while the share button cannot get the link, the call
	// shows its own share button again (ORISO-ElementCall#239).
	const [shareLinkMissing, setShareLinkMissing] = useState(false);
	const onInviteLink = useCallback(async (): Promise<string | null> => {
		if (!shareLinkCall || !linkShareable) return null;
		const created = await apiCreateCallShareLink(shareLinkCall);
		if (created) return created.url;
		// Right after joining the server may not see this person in the call
		// yet (404); one more try, as the share button does.
		await new Promise((resolve) =>
			setTimeout(resolve, INVITE_LINK_RETRY_MS)
		);
		return (await apiCreateCallShareLink(shareLinkCall))?.url ?? null;
	}, [shareLinkCall, linkShareable]);

	/*
	 * Call design S1: who may be labelled "Beratung" in the call. From the
	 * userservice (the session's counsellor, a group chat's CONSULTANT
	 * members), never from the call's identity records or power levels. A
	 * shared-call guest has no conversation, so the list stays empty.
	 */
	const counsellors = useCallCounsellors(conversation);

	/*
	 * FE#2233: what the call is told about its conversation — its kind
	 * (Gesprächskreis → circle, other groups → group, 1:1 → single) and, for
	 * a 1:1 call, its topic — and the app's language. The address is built
	 * once the lookup has answered (or given up), and the widget keeps what
	 * it was built with for the whole call.
	 */
	const conversationParams = callData
		? callWidgetEntryOf(
				callData,
				conversation,
				topics,
				i18n?.language,
				t('calls.share.guestCallTitle')
			)
		: null;
	const noticeSource =
		callData?.guestStateSourceRoomId ??
		(conversationParams?.callType === 'circle'
			? callData?.signalRoomId
			: undefined);
	const hostContextPending =
		!!conversationRoomId && conversationSettledFor !== conversationRoomId;
	/*
	 * #2882: an outgoing start is published as soon as its call room exists,
	 * so the box with "Verbindet…" shows at once; Element Call itself starts
	 * only once the invitation is out, so the other person rings as early as
	 * before. Read with `in` so this compiles before and after CallData
	 * declares the field.
	 */
	const invitationPending =
		!!callData &&
		'invitationPending' in callData &&
		callData.invitationPending === true;

	const appearance: ElementCallAppearance | undefined = displayScheme
		? {
				theme:
					displayPreferences.contrast === 'standard'
						? displayScheme
						: `${displayScheme}-${displayPreferences.contrast}-contrast`,
				fontScale: displayPreferences.textSize / 100
			}
		: undefined;
	/*
	 * The share button over the call (#1794): whether it is on screen, so
	 * the call keeps a place free only then, and where the call wants it —
	 * right of its ⋮ in a compact header, or the top left corner (#211
	 * review). The call decides from its own width: one breakpoint, not two.
	 */
	const [shareButtonShown, setShareButtonShown] = useState(false);
	const [sharePlace, setSharePlace] = useState<OrisoHostSharePlace>('corner');
	const widget = useElementCallWidget(
		matrixClientService?.getClient() ?? null,
		{
			roomId: shouldPrepareWidget ? callRoomId : null,
			isVideo: callData?.isVideo ?? true,
			appearance,
			// FE#2209: nobody meets Element Call's own lobby; a guest's device
			// choice arrives as the call's start parameters (`callStart`).
			skipLobby: conversationParams?.skipLobby ?? true,
			onClose: closeCallSurface,
			knockState,
			onSetKnock: shareLinkKnock.setKnock,
			callStart,
			hostChrome,
			onWindowCommand,
			windowState,
			// Call design S6b: a group conversation starts in a group view even
			// with two people in it; a 1:1 session in the one-to-one view.
			// `isGroup` is the conversation's kind as the caller decided it
			// (group chat, or a supervision room with a second supervisor);
			// the modality tells a Gesprächskreis (`circle`) from the rest.
			callType: conversationParams?.callType ?? null,
			callTopic: conversationParams?.topic ?? null,
			language: i18n?.language ?? null,
			hostContextPending,
			startPending: invitationPending,
			invite: canInvite,
			onInviteLink,
			inviteAvailable: linkShareable && !shareLinkMissing,
			counsellors,
			hostShareShown: isConsultantUser ? shareButtonShown : null,
			onHostSharePlace: setSharePlace
		}
	);
	/*
	 * B2: the call has started once its address is set and the widget has
	 * negotiated (`ready`); until then the loader stays over the box. It
	 * leaves the DOM once its fade is over, so its drawing does not keep
	 * running under the call. Started once per join: when `ready` drops
	 * while the channel is set up again, the call is still running and the
	 * loader does not come back (#2901 review); a rejoin of the same call
	 * waits for its own `ready` again.
	 */
	/*
	 * A join lasts while the widget is wanted (`shouldPrepareWidget`): a
	 * leave makes it false even where the surface keeps its last address
	 * (`elementCallUrl` is cleared only when the surface closes). Not
	 * `widget.url`, which also goes null for a moment on a client refresh
	 * while the call keeps running (CodeRabbit on #2901).
	 */
	const callStarted = useCallStartedOnce(
		callData?.callId ?? null,
		widget.ready,
		!!elementCallUrl && shouldPrepareWidget
	);
	const [pendingGone, setPendingGone] = useState(false);
	useEffect(() => {
		if (!callStarted) {
			setPendingGone(false);
			return undefined;
		}
		const gone = window.setTimeout(
			() => setPendingGone(true),
			PENDING_FADE_MS + 40
		);
		return () => window.clearTimeout(gone);
	}, [callStarted]);
	// A new call says again where it wants the button; until then, the
	// corner every call keeps free.
	useEffect(() => {
		if (!widget.ready) setSharePlace('corner');
	}, [widget.ready]);

	/*
	 * Tell the call who we are, before it opens — and tell it again for
	 * whoever arrives later.
	 *
	 * The iframe cannot work this out: the animal is a stored choice from the
	 * userservice, an advice seeker's colours come from the anonymous-name
	 * engine, and a counsellor's the Träger's raw brand pair. None of that is
	 * visible inside the widget, and deriving a substitute there is the one
	 * thing the design forbids. So each client publishes its own identity into
	 * the call room and the fork reads what it is given.
	 *
	 * Own identity only. A client that announced somebody else's would be
	 * guessing on their behalf, and the fork keys what it reads by the event's
	 * sender, so it could not be believed anyway.
	 *
	 * It is an encrypted timeline event rather than room state, because room
	 * state is not encrypted — see `publishCallIdentity`. The price of that is
	 * paid here: a timeline event reaches whoever is listening at the time, so
	 * when a new member joins, everybody already in the call says it again and
	 * the newcomer learns the room from the people in it.
	 *
	 * After the join, not beside it. `useElementCallWidget` joins the call
	 * room and only then produces a URL, so waiting for the URL is waiting
	 * for the membership — an event sent to a room this client has not joined
	 * yet is refused, and the first version of this raced it.
	 */
	/*
	 * The widget URL this effect saw last time, `null` included.
	 *
	 * A ref rather than state: it must not cause a render, and it must survive
	 * the effect re-running for a changed profile.
	 */
	const lastSessionUrl = useRef<string | null>(null);
	/*
	 * The client generation this effect last ran for.
	 *
	 * A swap re-runs the effect, which re-attaches the listeners — but an
	 * arrival in the gap between the old client going away and the new one
	 * being listened to is seen by nobody, and the newcomer would spend the
	 * rest of the call looking at initials. So the run that follows a swap
	 * announces again whether or not it saw an arrival: one event per token
	 * refresh, against a window nothing else closes.
	 */
	const lastGeneration = useRef(clientGeneration);
	/*
	 * Whether the widget had negotiated its capabilities last time.
	 *
	 * The first publish goes out as soon as the URL exists, before the iframe
	 * can receive anything, and `feedEvent` drops what the widget cannot take
	 * yet. Everybody else gets the event; our own widget does not, and the
	 * arrival re-announce skips our own id — so we saw ourselves as initials.
	 * Becoming ready therefore forces one more publish.
	 */
	const lastReady = useRef(widget.ready);

	/*
	 * The same on/off choice once more when the call is ready, through
	 * `io.element.device_mute`: for an Element Call image that does not yet
	 * read the start parameters (ElementCall#116). A no-op for one that does.
	 * Once per call, counted as done only when the call confirmed it. Such an
	 * image starts with both on, so one that never confirms is said out loud.
	 */
	const { ready: widgetReady, setDevices: setWidgetDevices } = widget;
	const notifications = useContext(NotificationsContext);
	const warnJoinMedia = useRef<() => void>(() => undefined);
	warnJoinMedia.current = () =>
		notifications?.addNotification({
			notificationType: NOTIFICATION_TYPE_WARNING,
			title: t('knockWait.ready.notApplied'),
			text: '',
			closeable: true,
			timeout: 10_000
		});
	const switchedOnReady = useRef<JoinMedia | null>(null);
	useEffect(() => {
		if (!widgetReady || !joinMedia) return undefined;
		if (switchedOnReady.current === joinMedia) return undefined;
		const media = devicesForCall(joinMediaIsVideo, joinMedia);
		if (!media) return undefined;
		let stopped = false;
		void deliverJoinMedia(setWidgetDevices, media, {
			stopped: () => stopped
		}).then((delivered) => {
			if (delivered) switchedOnReady.current = joinMedia;
			else if (!stopped) warnJoinMedia.current();
		});
		return () => {
			stopped = true;
		};
	}, [widgetReady, joinMedia, joinMediaIsVideo, setWidgetDevices]);

	// What a counsellor without a public name is called in the call.
	const counsellorRoleName = t('supervision.panel.role.consultant');

	useEffect(() => {
		// Recorded before the guard, so that closing the surface — which sets
		// the URL to null without this effect having anything to do — is seen.
		const previousUrl = lastSessionUrl.current;
		lastSessionUrl.current = widget.url;
		const clientChanged = lastGeneration.current !== clientGeneration;
		lastGeneration.current = clientGeneration;
		const becameReady = widget.ready && !lastReady.current;
		lastReady.current = widget.ready;

		const client = matrixClientService?.getClient();
		if (!client || !callRoomId || !widget.url || !userData) return;
		const identityClient = client as unknown as IdentityClient;
		const source = {
			userId: ownAvatarUserId,
			userData,
			isConsultant: hasUserAuthority(
				AUTHORITIES.CONSULTANT_DEFAULT,
				userData
			),
			counsellorRoleName
		};

		/*
		 * A new surface for the same call says it again.
		 *
		 * Leaving does not change `callRoomId` — `leaveCall` keeps the room
		 * and only sets the state to `left` — so the room-keyed cleanup below
		 * does NOT fire when somebody closes the call surface and opens it
		 * again, and `lastSent` then made this publish a no-op. Everyone who
		 * was already in the call still holds the returner's first event, so
		 * the gap is invisible to them; anybody who joined while the returner
		 * was away does not, because `history_visibility` is `joined` and they
		 * cannot read it from the room's history. The re-announce does not
		 * cover it either: an arrival makes the OTHERS resend their own
		 * identities, not the returner's. The newcomer went on seeing the
		 * returner as initials.
		 *
		 * The session boundary is the URL going through `null`, NOT the URL
		 * changing. That was the first version of this and it was wrong:
		 * `useElementCallWidget` keeps its instance nonce in a ref, and the
		 * component stays mounted across a leave, so a reopened surface gets a
		 * byte-identical URL. What does happen is `A -> null -> A`, since
		 * `shouldPrepareWidget` is false while the state is `left`. So the
		 * previous value is compared including `null`, and the test for this
		 * drives the real sequence rather than remounting — a remount runs the
		 * cleanup and clears `lastSent`, which would have passed either way.
		 *
		 * A changed profile keeps the URL and stays unforced, which is what
		 * the comment on the cleanup below is about: forcing there would
		 * resend identical content as a duplicate.
		 */
		/*
		 * And it is tried again until it gets through.
		 *
		 * `publishCallIdentity` answers `null` for both of the things a
		 * replacement client is briefly guilty of: a room whose encryption
		 * state the first sync has not loaded, and a send that cannot be
		 * encrypted because `initRustCrypto()` has not finished. Both are
		 * right as refusals — the privacy guard is the point — and both used
		 * to end there, because `onClientChange` fires BEFORE either is
		 * ready and nothing else re-runs this. Somebody arriving in that gap
		 * saw this person as initials for the rest of the call.
		 *
		 * So a refusal is retried for as long as this effect lives, and the
		 * effect's cleanup cancels it — a closed surface or another refresh
		 * must not leave a timer announcing into a call that has moved on.
		 * Nothing else will do it instead: an arrival makes the OTHERS
		 * re-announce, and the people already here were seeded into the
		 * arrival set before anybody could arrive.
		 */
		let cancelled = false;
		const announce = async (attempt: number): Promise<void> => {
			const sent = await publishCallIdentity(
				identityClient,
				callRoomId,
				source,
				{
					force:
						previousUrl !== widget.url ||
						clientChanged ||
						becameReady
				}
			);
			if (sent !== null || cancelled) return;
			const delay =
				IDENTITY_RETRY_DELAYS_MS[attempt] ?? IDENTITY_RETRY_CEILING_MS;
			await new Promise((resolve) => setTimeout(resolve, delay));
			if (!cancelled) await announce(attempt + 1);
		};
		void announce(0);

		/*
		 * Who is in the CALL, which is not who is in the room.
		 *
		 * `useElementCallWidget` never leaves the Matrix room, so somebody who
		 * closes the call surface and opens it again stays a joined room
		 * member throughout — only their MatrixRTC membership
		 * (`org.matrix.msc3401.call.member`) goes away and comes back. A
		 * listener on room membership therefore never fired for them, nobody
		 * re-announced, and the returning participant sat looking at initials
		 * where the animals had been.
		 *
		 * So the set is the RTC session's senders, and an arrival is somebody
		 * entering it who was not in it a moment ago — which makes a rejoin an
		 * arrival, as it should be. Seeding it before subscribing is what
		 * stops the people already here from being re-announced to: they heard
		 * the publish above live.
		 *
		 * Room membership stays as the fallback for a client with no
		 * `matrixRTC` (an older SDK, or a test double), because losing the
		 * re-announce silently is the failure mode this whole mechanism exists
		 * to avoid.
		 */
		/*
		 * Not there yet, right after a client swap.
		 *
		 * `getRoom` answers null until the replacement's first sync, and
		 * capturing that left the listeners below attached to nothing for the
		 * rest of the call. So a missing room is bound when the client learns
		 * of it, and the first refresh then treats everybody as an arrival —
		 * which is right: they may have come in during the gap.
		 */
		const sessionOf = (of: Room | null) =>
			of && client.matrixRTC?.getRoomSession
				? client.matrixRTC.getRoomSession(of)
				: undefined;
		let room = client.getRoom?.(callRoomId) ?? null;
		let session = sessionOf(room);
		const ownUserId = client.getUserId?.() ?? undefined;
		/*
		 * Keyed by DEVICE, not by person.
		 *
		 * MatrixRTC memberships are per device, and somebody already in the
		 * call joining from a second one is an arrival like any other: that
		 * device received none of the identities sent before it existed, and
		 * collapsing the memberships to a set of user ids hid it. It saw
		 * everybody as initials for the rest of the call. A user id cannot
		 * contain `|`, so the first one separates the two halves.
		 */
		const inTheCall = (): Set<string> =>
			new Set<string>(
				(session
					? session.memberships.map(
							(membership: {
								sender?: string | null;
								deviceId?: string | null;
							}) =>
								typeof membership.sender === 'string'
									? `${membership.sender}|${membership.deviceId ?? ''}`
									: undefined
						)
					: (room?.getMembersWithMembership?.('join') ?? []).map(
							(member: { userId: string }) => `${member.userId}|`
						)
				).filter((key): key is string => typeof key === 'string')
			);

		let present = inTheCall();
		const refresh = (): void => {
			const now = inTheCall();
			const arrived = [...now].some(
				(key) =>
					key.slice(0, key.indexOf('|')) !== ownUserId &&
					!present.has(key)
			);
			present = now;
			if (arrived)
				void republishCallIdentity(identityClient, callRoomId, source);
		};

		const onRoom = (joined: Room): void => {
			if (room || joined?.roomId !== callRoomId) return;
			room = joined;
			session = sessionOf(room);
			session?.on?.(MatrixRTCSessionEvent.MembershipsChanged, refresh);
			refresh();
		};
		session?.on?.(MatrixRTCSessionEvent.MembershipsChanged, refresh);
		if (!room) client.on?.(ClientEvent.Room, onRoom);
		client.on?.(RoomStateEvent.Members, refresh as never);
		return (): void => {
			cancelled = true;
			client.off?.(ClientEvent.Room, onRoom);
			session?.off?.(MatrixRTCSessionEvent.MembershipsChanged, refresh);
			client.off?.(RoomStateEvent.Members, refresh as never);
		};
	}, [
		matrixClientService,
		clientGeneration,
		callRoomId,
		widget.url,
		widget.ready,
		ownAvatarUserId,
		userData,
		counsellorRoleName
	]);

	/*
	 * A new call to the same room announces again.
	 *
	 * Keyed on the room alone, so it does not fire when the effect above
	 * re-runs for a changed profile — that would clear the record and resend
	 * identical content as a duplicate event.
	 */
	useEffect(() => {
		if (!callRoomId) return;
		return (): void => forgetPublishedIdentity(callRoomId);
	}, [callRoomId]);

	// Dragging / resize state
	const [isDragging, setIsDragging] = useState(false);
	const [isResizing, setIsResizing] = useState(false);
	const [stageSize, setStageSize] = useState<Size>({
		width: GROUP_DEFAULT_WIDTH,
		height: GROUP_DEFAULT_HEIGHT
	});
	const [position, setPosition] = useState({ x: 100, y: 100 });
	const [callStartedAt, setCallStartedAt] = useState<number | null>(null);
	const dragRef = useRef<{
		startX: number;
		startY: number;
		elemX: number;
		elemY: number;
	} | null>(null);
	const resizeStartRef = useRef<{
		edge: ResizeEdge;
		x: number;
		y: number;
		width: number;
		height: number;
		posX: number;
		posY: number;
	} | null>(null);
	const [resizeCursor, setResizeCursor] = useState('nwse-resize');
	const iframeRef = useRef<HTMLIFrameElement>(null);
	const answeringRef = useRef(false);
	const containerRef = useRef<HTMLDivElement>(null);

	// React compares ref callbacks by function identity, not by DOM node: an
	// inline callback is a new function on every render, so React would detach
	// (call it with `null`) and re-attach on every drag or resize frame — tearing
	// down and rebuilding the widget's postMessage channel mid-call. Keep it
	// stable and let it change only when the widget itself does.
	const setIframeNode = useCallback(
		(node: HTMLIFrameElement | null) => {
			// The ref is shared by the drag/close logic and Widget API channel.
			(
				iframeRef as React.MutableRefObject<HTMLIFrameElement | null>
			).current = node;
			widget.attachIframe(node);
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[widget.attachIframe]
	);

	const getGroupBounds = () => ({
		minWidth: GROUP_MIN.width,
		minHeight: GROUP_MIN.height,
		maxWidth: Math.max(GROUP_MIN.width, window.innerWidth - 32),
		maxHeight: Math.max(GROUP_MIN.height, window.innerHeight - 32)
	});

	const applyAutoFit = () => {
		const bounds = getGroupBounds();
		const next = getAutoFitStageSize({
			aspectRatio: GROUP_ASPECT,
			maxWidth: bounds.maxWidth,
			maxHeight: bounds.maxHeight,
			preferredWidth: GROUP_DEFAULT_WIDTH,
			preferredHeight: GROUP_DEFAULT_HEIGHT,
			minWidth: bounds.minWidth,
			minHeight: bounds.minHeight
		});
		setStageSize(next);
		setPosition({
			x: Math.max(16, (window.innerWidth - next.width) / 2),
			y: Math.max(16, (window.innerHeight - next.height) / 2)
		});
	};

	useEffect(() => {
		const unsubscribe = callManager.subscribe((newCallData) => {
			setCallData(newCallData);
			setWaitingCall(callManager.getWaitingCall());
			setCallState(newCallData?.state || null);
			if (newCallData) {
				setIsDismissed(newCallData.state === 'left');
			}
			if (!newCallData) {
				setElementCallUrl('');
			}
		});
		const currentCall = callManager.getCurrentCall();
		setCallData(currentCall);
		setWaitingCall(callManager.getWaitingCall());
		setCallState(currentCall?.state || null);
		setIsDismissed(currentCall?.state === 'left');
		return () => unsubscribe();
	}, []);

	useEffect(() => {
		const updateViewport = () => {
			setIsMobileView(window.innerWidth <= 640);
		};

		updateViewport();
		window.addEventListener('resize', updateViewport);
		return () => window.removeEventListener('resize', updateViewport);
	}, []);

	useEffect(() => {
		if (!callData || !callData.usesElementCall) return;

		if (window.innerWidth <= 640) {
			setPosition({ x: 0, y: 0 });
			return;
		}

		applyAutoFit();
		// Re-center only when a new call starts or the url changes; the full
		// callData object gets a new identity on every call-state update.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [callData?.callId, callData?.usesElementCall, elementCallUrl]);

	useEffect(() => {
		const handleFullscreenChange = () => {
			setIsFullscreen(!!document.fullscreenElement);
		};

		document.addEventListener('fullscreenchange', handleFullscreenChange);
		return () =>
			document.removeEventListener(
				'fullscreenchange',
				handleFullscreenChange
			);
	}, []);

	// Room joining and URL construction are asynchronous. Mount
	// only after the host client is joined; unlike the legacy SPA path there is
	// no second client inside the iframe that could repair missing membership.
	useEffect(() => {
		if (!callData?.usesElementCall || !shouldPrepareWidget) {
			return;
		}
		// Parent-page warm-up streams must not hold the camera while the
		// Element Call iframe opens its own capture.
		releaseWindowMediaStream('__preRequestedMediaStream');
		if (widget.error) {
			const message =
				widget.error instanceof CallRoomMembershipTimeoutError
					? t('groupChat.joinError.overlay.headline')
					: widget.error instanceof CallOpenInAnotherTabError
						? t('calls.group.openInAnotherTab')
						: widget.error.message;
			alert(
				t('calls.group.startFailed', {
					message
				})
			);
			closeSurface(widget.error instanceof CallOpenInAnotherTabError);
			return;
		}
		if (widget.url && elementCallUrl !== widget.url) {
			setElementCallUrl(widget.url);
		}
	}, [
		callData?.usesElementCall,
		closeSurface,
		elementCallUrl,
		shouldPrepareWidget,
		t,
		widget.error,
		widget.url
	]);

	/*
	 * Who is ringing, and whom the call is with, looked up in the
	 * conversation the call belongs to, so the card and the dock show names
	 * and avatars from the session list instead of a fixed "G" (#780).
	 * Unknown callers keep the generic line. The same answer gives the call
	 * its kind and topic (FE#2233), so the call's address waits for it.
	 */
	const waitingRoomId = waitingCall?.signalRoomId || waitingCall?.roomId;
	useEffect(() => {
		setConversation(null);
		if (!conversationRoomId) {
			// Between calls: the next call in this room waits for its lookup.
			setConversationSettledFor(null);
			return;
		}
		let settled = false;
		const settle = () => {
			if (settled) return;
			settled = true;
			setConversationSettledFor(conversationRoomId);
		};
		const giveUp = setTimeout(settle, CALL_CONVERSATION_WAIT_MS);
		const stop = conversationOf(conversationRoomId, (found) => {
			setConversation(found);
			settle();
		});
		return () => {
			clearTimeout(giveUp);
			stop();
		};
	}, [conversationRoomId]);
	useEffect(() => {
		setWaitingConversation(null);
		if (!waitingRoomId) return;
		return conversationOf(waitingRoomId, setWaitingConversation);
	}, [waitingRoomId]);
	const counsellorLabel = t(
		isAdviceSeekerViewer(userData)
			? 'consultant.assignedLabel'
			: 'consultant.label'
	);
	const incomingCaller = callPartyOf(
		conversation,
		callData?.callerUserId,
		counsellorLabel
	);
	const waitingCaller = callPartyOf(
		waitingConversation,
		waitingCall?.callerUserId,
		counsellorLabel
	);
	/* A caller who is not a party of the conversation (group member,
	   supervisor) is still named on the ringing card, from the room the
	   call was signalled in, instead of "Jemand ruft an…". */
	const roomCallerName = (call: CallData | null | undefined): string => {
		if (!call?.callerUserId) return '';
		const client = matrixClientService?.getClient();
		const room =
			client?.getRoom(call.signalRoomId ?? call.roomId) ??
			client?.getRoom(call.roomId);
		const name = callerNameOf(
			room?.getMember(call.callerUserId),
			call.callerUserId
		);
		/* The room often knows a counsellor only by their login (ADR-002). An
		   advice seeker's User-ID is their name, and only a counsellor's
		   one-to-one chat can be rung by one. */
		const mayBeAdviceSeeker = isConsultantUser && !call.isGroup;
		return !mayBeAdviceSeeker &&
			isLoginOf(name, { matrixUserId: call.callerUserId })
			? ''
			: name;
	};
	const incomingCallerName = incomingCaller ? '' : roomCallerName(callData);
	const waitingCallerName = waitingCaller ? '' : roomCallerName(waitingCall);
	// Whom the call is with; nobody for a group, which the dock names as such.
	const knownParty = callData?.isGroup
		? null
		: callData?.isIncoming
			? incomingCaller
			: counterpartOf(
					conversation,
					matrixClientService?.getClient()?.getUserId() ?? undefined,
					counsellorLabel
				);
	const unnamedCall = callData?.isGroup
		? t('calls.states.groupCall')
		: t('calls.title');
	const dockParty = knownParty ?? { name: unnamedCall };

	// Back from the dock, keyboard focus follows the user into the call.
	const wasMinimized = useRef(false);
	useEffect(() => {
		if (wasMinimized.current && !isMinimized) iframeRef.current?.focus();
		wasMinimized.current = isMinimized;
	}, [isMinimized]);

	/*
	 * A second call must never ring unseen. Browser full screen puts the call
	 * in the top layer, where no z-index reaches, so leave it while it rings.
	 */
	const waitingCallId = waitingCall?.callId;
	useEffect(() => {
		if (waitingCallId && document.fullscreenElement)
			void document.exitFullscreen?.().catch(() => undefined);
	}, [waitingCallId, isFullscreen]);

	// The dock's clock starts when the call surface opens; a new call resets it.
	useEffect(() => {
		setCallStartedAt(elementCallUrl ? Date.now() : null);
		if (!elementCallUrl) {
			setIsMinimized(false);
			setIsFloating(false);
			setFloatTop(0);
		}
	}, [elementCallUrl, callData?.callId]);

	const [, showKnockWait] = useState(0);
	const handleAnswer = () => {
		if (!callData || !callData.isIncoming) return;
		/* An advice seeker who is not let in yet waits in the lobby instead of
		   opening a call the media server refuses ("Call access denied"). */
		void answerOrKnock(callData, callManager, {
			asker: Boolean(
				userData &&
					hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)
			)
		})
			.catch(() => undefined)
			/* A knock is on record now: the ringing card gives way to the lobby. */
			.finally(() => showKnockWait((n) => n + 1));
	};

	/* FE#2584: only in a one-to-one conversation (in a group the reply would
	   reach everybody), and only for its assigned counsellor: the reply is a
	   message in the advice seeker's chat, where a supervisor, who is rung as
	   well, only reads (see clientComposerPolicy). */
	const offersQuickReplies = (
		call: CallData,
		callConversation: CallConversation | null
	) =>
		isConsultantUser &&
		!call.isGroup &&
		!!userData?.userId &&
		callConversation?.consultant?.id === userData.userId;
	const sendReply = (call: CallData, reply: DeclineReply) => {
		void sendDeclineReply(
			{ roomId: call.signalRoomId ?? call.roomId },
			reply,
			t,
			i18n?.language
		).catch(() =>
			appSnackbarStack.enqueue(
				errorSnackbarEntry({
					id: `decline-reply-failed-${call.callId}`,
					t,
					title: t('calls.declineReply.failedTitle'),
					text: t('calls.knock.declineMessageFailed')
				})
			)
		);
	};

	const handleDecline = (reply?: DeclineReply) => {
		const declined = callData;
		setIsDismissed(true);
		callManager.endCall();
		if (declined && reply) sendReply(declined, reply);
	};

	/*
	 * Answering a second call ends the running one first, through the same
	 * hangup handshake as the end button, so the others see this person
	 * leave before the next call opens.
	 */
	const handleAnswerWaiting = () => {
		const next = waitingCall;
		// A second press during the handshake would blank the answered call.
		if (!next || answeringRef.current) return;
		answeringRef.current = true;
		const endingCallId = callData?.callId;
		void (async () => {
			try {
				await Promise.race([
					widget.hangup(),
					new Promise<void>((resolve) =>
						setTimeout(resolve, HANGUP_HANDSHAKE_MS)
					)
				]);
			} catch {
				/* the running call's iframe may already be gone */
			}
			const current = callManager.getCurrentCall();
			const stillRinging =
				callManager.getWaitingCall()?.callId === next.callId ||
				(current?.callId === next.callId &&
					current.state === 'ringing');
			if (stillRinging) {
				if (iframeRef.current) iframeRef.current.src = 'about:blank';
				setElementCallUrl('');
				callManager.answerWaitingCall(next.callId);
			} else if (callManager.getCurrentCall()?.callId === endingCallId) {
				// The second caller gave up meanwhile; the running call still ends,
				// as asked.
				closeCallSurface();
			}
		})().finally(() => {
			answeringRef.current = false;
		});
	};

	const handleEndCall = () => {
		/*
		 * Let the call say goodbye before its document is destroyed.
		 *
		 * `hangup()` is a widget action: the leave happens INSIDE the iframe,
		 * once it has processed the message, and `transport.send` resolves on
		 * its reply. Firing it and blanking the iframe in the same tick raced
		 * that — the document went away before the membership left, so
		 * everybody else went on seeing this person in the call, and the
		 * durable card went on saying `running`, until the delayed leave
		 * expired. Which is a safety net for a browser that crashes, not for
		 * a button somebody pressed.
		 *
		 * Capped, because a wedged iframe must not trap anybody in a call
		 * surface that will not close: past the cap the teardown goes ahead
		 * and the delayed leave does its job after all. `closeCallSurface`
		 * blanks the iframe itself — doing it here as well was how the race
		 * got in.
		 */
		const endingCallId = callData?.callId;
		void (async () => {
			try {
				await Promise.race([
					widget.hangup(),
					new Promise<void>((resolve) =>
						setTimeout(resolve, HANGUP_HANDSHAKE_MS)
					)
				]);
			} catch {
				/* local teardown still completes if the iframe already closed */
			}
			// The call may have closed itself meanwhile and moved a waiting
			// second call up; that one is not ours to end.
			const current = callManager.getCurrentCall();
			if (!current || current.callId === endingCallId) closeCallSurface();
		})();
	};

	/*
	 * Removed from the Gesprächskreis by a moderator while its call runs
	 * (ORISO-Admin#1518 follow-up): the ban stops new call tokens but not a
	 * running call, so this app leaves it itself, through the same hangup
	 * handshake as the end button, and says why.
	 */
	useLeaveCallWhenRemoved(
		groupConversationRoomOf(callData),
		callState === 'connecting' || callState === 'in_call',
		() => {
			notifications?.addNotification({
				notificationType: NOTIFICATION_TYPE_WARNING,
				title: t('groupChat.removed.overlay.headline'),
				text: '',
				closeable: true,
				timeout: 10_000
			});
			handleEndCall();
		},
		clientGeneration
	);

	const handleToggleFullscreen = () => {
		const container = containerRef.current;
		if (!container) return;

		if (document.fullscreenElement) {
			document.exitFullscreen?.();
			return;
		}

		container.requestFullscreen?.();
	};

	const minimise = () => {
		if (document.fullscreenElement) void document.exitFullscreen?.();
		setIsMinimized(true);
	};

	// Call design S2: the call's own header buttons, through the host's paths.
	windowCommandRef.current = (command) => {
		if (command === 'minimise') minimise();
		else if (isMobileView) setIsFloating((floating) => !floating);
		else handleToggleFullscreen();
	};

	/* Floating only exists on a phone; a wider window drops it. */
	useEffect(() => {
		if (!isMobileView) setIsFloating(false);
	}, [isMobileView]);

	/** Keeps the floating call on screen, its grip reachable. */
	const clampFloatTop = (top: number) => {
		const height =
			containerRef.current?.offsetHeight ?? window.innerHeight / 2;
		return Math.min(
			Math.max(0, top),
			Math.max(0, window.innerHeight - height)
		);
	};

	const handleFloatGripPointerDown = (e: React.PointerEvent) => {
		e.preventDefault();
		e.stopPropagation();
		(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
		floatDragRef.current = { startY: e.clientY, startTop: floatTop };
	};

	const handleFloatGripPointerMove = (e: React.PointerEvent) => {
		const drag = floatDragRef.current;
		if (!drag) return;
		setFloatTop(clampFloatTop(drag.startTop + e.clientY - drag.startY));
	};

	const handleFloatGripPointerUp = () => {
		floatDragRef.current = null;
	};

	const handleFloatGripKeyDown = (e: React.KeyboardEvent) => {
		const step = e.shiftKey ? RESIZE_STEP_FAST : RESIZE_STEP;
		const delta =
			e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
		if (!delta) return;
		e.preventDefault();
		setFloatTop((top) => clampFloatTop(top + delta));
	};

	// Dragging handlers (mouse + touch)
	const handleMouseDown = (e: React.MouseEvent) => {
		if (isMobileView || isResizing) return;
		const target = e.target as HTMLElement;
		const isDragHandle = !!target.closest('.element-call-drag-handle');
		if (elementCallUrl && !isDragHandle) return;
		if (
			target.closest(
				'.btn-end-call, iframe, .element-call-close, .element-call-minimize, .element-call-fullscreen, .element-call-autofit, .call-resize-handle'
			)
		)
			return;
		setIsDragging(true);
		dragRef.current = {
			startX: e.clientX,
			startY: e.clientY,
			elemX: position.x,
			elemY: position.y
		};
	};

	const handleTouchStart = (e: React.TouchEvent) => {
		if (isMobileView || isResizing) return;
		const target = e.target as HTMLElement;
		const isDragHandle = !!target.closest('.element-call-drag-handle');
		if (elementCallUrl && !isDragHandle) return;
		if (
			target.closest(
				'.btn-end-call, iframe, .element-call-close, .element-call-minimize, .element-call-fullscreen, .element-call-autofit, .call-resize-handle'
			)
		)
			return;
		const touch = e.touches[0];
		setIsDragging(true);
		dragRef.current = {
			startX: touch.clientX,
			startY: touch.clientY,
			elemX: position.x,
			elemY: position.y
		};
	};

	const handleResizePointerDown = (
		e: React.PointerEvent,
		edge: ResizeEdge
	) => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		if (isMobileView || isFullscreen || isMinimized) return;
		(e.target as HTMLElement).setPointerCapture?.(e.pointerId);
		setIsResizing(true);
		setResizeCursor(resizeCursorForEdge(edge));
		resizeStartRef.current = {
			edge,
			x: e.clientX,
			y: e.clientY,
			width: stageSize.width,
			height: stageSize.height,
			posX: position.x,
			posY: position.y
		};
	};

	/*
	 * The same resize, from the keyboard.
	 *
	 * These handles were `role="separator"` with an `aria-label` and nothing
	 * but `onPointerDown`: they announced a control that a keyboard could not
	 * reach or operate, which on this surface also means no way to make room
	 * for the Gesprächsnotizen panel without a mouse.
	 *
	 * It goes through `resizeStageFromPointer` exactly as the pointer does,
	 * with the arrow key standing in for the movement — so the edge
	 * semantics, the aspect ratio and the bounds cannot drift between the two
	 * ways of doing the same thing. A `w` handle growing leftwards is that
	 * function's business, not this one's.
	 */
	const handleResizeKeyDown = (e: React.KeyboardEvent, edge: ResizeEdge) => {
		if (isMobileView || isFullscreen || isMinimized) return;
		const step = e.shiftKey ? RESIZE_STEP_FAST : RESIZE_STEP;
		const move: Record<string, { dx: number; dy: number }> = {
			ArrowLeft: { dx: -step, dy: 0 },
			ArrowRight: { dx: step, dy: 0 },
			ArrowUp: { dx: 0, dy: -step },
			ArrowDown: { dx: 0, dy: step }
		};
		const delta = move[e.key];
		if (!delta) return;
		e.preventDefault();
		e.stopPropagation();
		const next = resizeStageFromPointer({
			edge,
			startSize: stageSize,
			startPosition: position,
			dx: delta.dx,
			dy: delta.dy,
			aspectRatio: stageSize.width / stageSize.height || GROUP_ASPECT,
			bounds: getGroupBounds()
		});
		setStageSize(next.size);
		setPosition(next.position);
	};

	const handlePointerMove = (e: PointerEvent) => {
		if (isResizing && resizeStartRef.current) {
			const start = resizeStartRef.current;
			const widgetAspect = start.width / start.height || GROUP_ASPECT;
			const next = resizeStageFromPointer({
				edge: start.edge,
				startSize: { width: start.width, height: start.height },
				startPosition: { x: start.posX, y: start.posY },
				dx: e.clientX - start.x,
				dy: e.clientY - start.y,
				aspectRatio: widgetAspect,
				bounds: getGroupBounds()
			});
			setStageSize(next.size);
			setPosition(next.position);
			return;
		}
		if (!isDragging || !dragRef.current) return;
		const dx = e.clientX - dragRef.current.startX;
		const dy = e.clientY - dragRef.current.startY;
		setPosition({
			x: dragRef.current.elemX + dx,
			y: dragRef.current.elemY + dy
		});
	};

	const handleTouchMove = (e: TouchEvent) => {
		if (!isDragging || !dragRef.current) return;
		const touch = e.touches[0];
		const dx = touch.clientX - dragRef.current.startX;
		const dy = touch.clientY - dragRef.current.startY;
		setPosition({
			x: dragRef.current.elemX + dx,
			y: dragRef.current.elemY + dy
		});
	};

	const handlePointerUp = () => {
		setIsDragging(false);
		setIsResizing(false);
		dragRef.current = null;
		resizeStartRef.current = null;
	};

	const handleTouchEnd = () => {
		setIsDragging(false);
		dragRef.current = null;
	};

	useEffect(() => {
		if (isDragging || isResizing) {
			window.addEventListener('pointermove', handlePointerMove);
			window.addEventListener('pointerup', handlePointerUp);
			window.addEventListener('pointercancel', handlePointerUp);
			window.addEventListener('touchmove', handleTouchMove);
			window.addEventListener('touchend', handleTouchEnd);
			document.body.style.userSelect = 'none';
			return () => {
				window.removeEventListener('pointermove', handlePointerMove);
				window.removeEventListener('pointerup', handlePointerUp);
				window.removeEventListener('pointercancel', handlePointerUp);
				window.removeEventListener('touchmove', handleTouchMove);
				window.removeEventListener('touchend', handleTouchEnd);
				document.body.style.userSelect = '';
			};
		}
		// The drag handlers are re-created every render; subscribing on
		// isDragging / isResizing transitions only is intentional.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [isDragging, isResizing]);

	// Frank's rule: floating buttons never lie on top of a call (the tour
	// launcher steps aside while one is on screen).
	useRegisterFloatingSurface(
		'call-widget',
		!isDismissed && !!callData?.usesElementCall
	);

	/* #2793: a floating call grows from the compact strip to half the
	   screen when a camera or a screen share starts. A top dragged low for
	   the strip would then put the call, and its grip, below the screen:
	   clamp it again once the new height is laid out. */
	const pictureShown = callShowsPicture({
		isVideo: !!callData?.isVideo,
		devices: widget.devices,
		media: widget.media
	});
	useLayoutEffect(() => {
		if (!isFloating) return;
		const height =
			containerRef.current?.offsetHeight ?? window.innerHeight / 2;
		const lowest = Math.max(0, window.innerHeight - height);
		setFloatTop((top) => Math.min(Math.max(0, top), lowest));
	}, [pictureShown, isFloating]);

	// Only render for group calls
	if (isDismissed || !callData || !callData.usesElementCall) return null;

	/*
	 * Ringing: the card in the call language (FE#1904), with no backdrop, so
	 * the app behind stays usable. It replaces the old black popup.
	 */
	if (callData.isIncoming && callData.state === 'ringing') {
		/* A person knocking on this call waits in the knock dialog and is let
		   in by the counsellor; ringing them too leads to "Call access denied". */
		if (
			isKnockingOnCall(readPendingKnock(), [
				callData.signalRoomId,
				callData.roomId,
				callData.elementCallRoomId
			])
		) {
			return null;
		}
		return (
			<IncomingCallCard
				caller={incomingCaller}
				callerName={incomingCallerName}
				isVideo={callData.isVideo}
				onAnswer={handleAnswer}
				onDecline={handleDecline}
				quickReplies={offersQuickReplies(callData, conversation)}
			/>
		);
	}

	const isDocked = isMinimized && !!elementCallUrl;
	// A box made small by hand takes the smaller loader (B2).
	const loaderSize =
		!isMobileView && !isFullscreen && stageSize.height < 400
			? 'medium'
			: 'large';
	// The stage's box, shared by "Connecting…" and the call (B2).
	const stageBoxStyle =
		isMobileView || isFullscreen
			? undefined
			: {
					width: `${stageSize.width}px`,
					height: `${stageSize.height}px`
				};
	const floating = isMobileView && isFloating && !!elementCallUrl;
	/* #2793: floating without a picture (an audio call, no camera, no
	   screen share), the call is only the compact strip at the top. */
	const compactAudio =
		floating &&
		!callShowsPicture({
			isVideo: !!callData.isVideo,
			devices: widget.devices,
			media: widget.media
		});
	// Until the call reports its devices, assume what it started with; the
	// dock shows this and its toggles flip it.
	const shownDevices = widget.devices ?? {
		audio_enabled: true,
		video_enabled: !!callData?.isVideo
	};

	return (
		<>
			{/* Once the frame is mounted, the desktop call is a movable
			    window. Keep the exposed conversation interactive. */}
			{!isFullscreen && !isMobileView && !elementCallUrl && (
				<div className="call-modal-backdrop" aria-hidden="true" />
			)}
			{/* A second call rings above everything and says what it ends. */}
			{waitingCall && (
				<IncomingCallCard
					caller={waitingCaller}
					callerName={waitingCallerName}
					isVideo={waitingCall.isVideo}
					ongoingCall={{
						name: knownParty?.name ?? '',
						avatars: knownParty ? [knownParty.avatar] : []
					}}
					onAnswer={handleAnswerWaiting}
					onDecline={(reply) => {
						callManager.rejectWaitingCall();
						if (reply) sendReply(waitingCall, reply);
					}}
					quickReplies={offersQuickReplies(
						waitingCall,
						waitingConversation
					)}
				/>
			)}
			{isDocked && callStartedAt !== null && (
				<DockedCall
					party={dockParty}
					isCircle={conversationParams?.callType === 'circle'}
					isGroup={!!callData.isGroup}
					startedAt={callStartedAt}
					isMuted={!shownDevices.audio_enabled}
					isVideo={callData.isVideo}
					isCameraOff={!shownDevices.video_enabled}
					onToggleMute={() =>
						void widget
							.setDevices({
								audio_enabled: !shownDevices.audio_enabled
							})
							.catch(() => undefined)
					}
					onToggleCamera={() =>
						void widget
							.setDevices({
								video_enabled: !shownDevices.video_enabled
							})
							.catch(() => undefined)
					}
					onHangUp={handleEndCall}
					onExpand={() => setIsMinimized(false)}
					autoFocus
					// Where it was moved stays for this call (#2908).
					positionKey={joinMediaCallKey ?? undefined}
				/>
			)}
			<div
				className={`group-call-widget ${isDragging ? 'dragging' : ''} ${isResizing ? 'resizing' : ''} ${isMobileView ? 'group-call-widget--mobile' : ''} ${isDocked ? 'group-call-widget--docked' : ''} ${isFullscreen ? 'group-call-widget--fullscreen' : ''} ${hostChrome ? 'group-call-widget--host-chrome' : ''} ${floating ? 'group-call-widget--floating' : ''} ${compactAudio ? 'group-call-widget--compact-audio' : ''}`}
				aria-hidden={isDocked ? true : undefined}
				style={
					{
						left: `${position.x}px`,
						top: `${position.y}px`,
						...(isResizing ? { cursor: resizeCursor } : {}),
						...(floating
							? { '--call-float-top': `${floatTop}px` }
							: {})
					} as React.CSSProperties
				}
				onMouseDown={handleMouseDown}
				onTouchStart={handleTouchStart}
			>
				{/*
				 * B2: one box from the press of the button to the running call —
				 * the size and place the call opens in. It used to be a 420 px
				 * card in the top left corner of the stage that jumped to the
				 * full stage once the call's address was ready.
				 */}
				<div
					className={`element-call-container${
						elementCallUrl
							? ''
							: ' element-call-container--connecting'
					}${
						elementCallUrl && !callStarted
							? ' element-call-container--loading'
							: ''
					}`}
					ref={containerRef}
					style={stageBoxStyle}
				>
					{elementCallUrl && (
						<>
							<div className="element-call-drag-handle" />
							{callStarted &&
								callData?.isVideo &&
								noticeSource &&
								callData.callId &&
								callRoomId && (
									<CircleCallNotice
										key={callData.callId}
										callId={callData.callId}
										sourceRoomId={noticeSource}
										callRoomId={callRoomId}
									/>
								)}
							{/*
							 * Call design S2: with host chrome the call shows
							 * these in its own header; drawn here they covered it
							 * (measured on dev: over the "Notizen" button).
							 */}
							{!hostChrome && (
								<>
									<button
										className="element-call-close"
										onClick={handleEndCall}
										aria-label={t('calls.group.close')}
									>
										×
									</button>
									{!isMobileView && !isFullscreen && (
										<button
											type="button"
											className="element-call-autofit"
											onClick={(e) => {
												e.stopPropagation();
												applyAutoFit();
											}}
											aria-label={t(
												'calls.group.autoFitAria'
											)}
											title={t('calls.group.autoFit')}
										>
											⛶
										</button>
									)}
									{/* Into the dock (FE#1904); on a phone this replaces the small tile. */}
									<button
										type="button"
										className="element-call-minimize"
										onClick={(e) => {
											e.stopPropagation();
											minimise();
										}}
										aria-label={t('calls.states.minimize')}
										title={t('calls.states.minimize')}
									>
										–
									</button>
									{!isMobileView && (
										<button
											className="element-call-fullscreen"
											onClick={handleToggleFullscreen}
											aria-label={
												isFullscreen
													? t(
															'calls.group.exitFullScreen'
														)
													: t(
															'calls.group.enterFullScreen'
														)
											}
											title={
												isFullscreen
													? t(
															'calls.group.exitFullScreen'
														)
													: t(
															'calls.group.fullScreen'
														)
											}
										>
											{isFullscreen ? '⤡' : '⤢'}
										</button>
									)}
								</>
							)}
							{/* Host side: no widget capability needed (#1794). */}
							{/* Element Call never sets CallData.state to connected; a
						    ready widget is the joined call. */}
							{/*
							 * #2900 (Frank, 8 Dec 2026): this button is the one
							 * place for the call's link — the call drops its own
							 * "Gäste" button and invite entries
							 * (ORISO-ElementCall#233) — so it shows in every call
							 * whose link can be shared, with every guest feature.
							 */}
							{isConsultantUser &&
								widget.ready &&
								shareLinkCall &&
								linkShareable && (
									<div
										className={`element-call-share${
											sharePlace === 'header'
												? ' element-call-share--header'
												: ''
										}${
											displayPreferences.contrast ===
											'standard'
												? ''
												: ' element-call-share--strong'
										}`}
									>
										<CallShareForCall
											sourceRoomId={
												shareLinkCall.sourceRoomId
											}
											callId={shareLinkCall.callId}
											mediaRoomId={mediaRoomOf(callData)}
											clientGeneration={clientGeneration}
											layout={
												isMobileView
													? 'phone'
													: 'desktop'
											}
											onShownChange={setShareButtonShown}
											onLinkMissing={setShareLinkMissing}
										/>
									</div>
								)}
							{/*
							 * Somebody knocking on a direct-link call (#1892):
							 * let them in without leaving the call. Docked
							 * above the call when it is minimised.
							 */}
							{isConsultantUser && (
								<CallKnockNoticeHost
									minimised={isMinimized}
									knocks={callKnocks}
								/>
							)}
							<iframe
								ref={setIframeNode}
								src={elementCallUrl}
								referrerPolicy="no-referrer"
								className="element-call-iframe"
								allow="camera; microphone; display-capture; autoplay; fullscreen; clipboard-write; screen-wake-lock"
								allowFullScreen
								title={t('calls.group.iframeTitle')}
							/>
						</>
					)}
					{/*
					 * B2: the app's loader with "Verbindet…" stays over the box
					 * until the call has started (`ready`): through the wait for
					 * the address and through the seconds in which the call's
					 * own page is still empty. Mounted once for the whole start,
					 * so its drawing keeps building instead of starting again
					 * when the call arrives. Its × stays until the call has
					 * started: with host chrome the call owns the window's
					 * buttons (S2), but its header is not there before then,
					 * and a call that never gets ready must still be left.
					 * Without host chrome the host's own × is above it.
					 */}
					{!pendingGone && (
						<div
							className={`element-call-pending${
								elementCallUrl ? '' : ' connecting-popup'
							}${callStarted ? ' element-call-pending--done' : ''}`}
							aria-hidden={callStarted ? true : undefined}
						>
							{!callStarted &&
								(!elementCallUrl || hostChrome) && (
									<button
										className="element-call-close"
										onClick={handleEndCall}
										aria-label={t('calls.group.close')}
									>
										×
									</button>
								)}
							{/*
							 * #2882: still until the invitation is out. Its
							 * drawing would take main-thread time from the
							 * key sharing and the invitation, and so delay
							 * the other person's ring on a slow device.
							 */}
							<Loading
								delayMs={0}
								layout="section"
								size={loaderSize}
								label={t('calls.group.connecting')}
								paused={invitationPending}
							/>
						</div>
					)}
					{elementCallUrl && floating && (
						/*
						 * S10 (5c): below the call, never over its header —
						 * the grip moves it, the button takes it back to
						 * the whole screen.
						 */
						<div className="element-call-float-bar">
							<div
								className="element-call-float-grip"
								role="separator"
								aria-orientation="horizontal"
								aria-label={t('calls.floating.move')}
								aria-valuenow={Math.round(floatTop)}
								aria-valuemin={0}
								tabIndex={0}
								onPointerDown={handleFloatGripPointerDown}
								onPointerMove={handleFloatGripPointerMove}
								onPointerUp={handleFloatGripPointerUp}
								onPointerCancel={handleFloatGripPointerUp}
								onKeyDown={handleFloatGripKeyDown}
							>
								<span aria-hidden="true" />
							</div>
							<button
								type="button"
								className="element-call-float-full"
								onClick={() => setIsFloating(false)}
								aria-label={t('calls.group.enterFullScreen')}
								title={t('calls.group.fullScreen')}
							>
								<MaximizeIcon aria-hidden="true" />
							</button>
						</div>
					)}
					{elementCallUrl &&
						!isMobileView &&
						!isFullscreen &&
						RESIZE_EDGES.filter(
							// The top edge is the drag band with host chrome.
							(edge) => !hostChrome || edge !== 'n'
						).map((edge) => (
							<div
								key={edge}
								className={`call-resize-handle call-resize-handle--${edge}`}
								role="separator"
								aria-orientation={
									edge === 'n' || edge === 's'
										? 'horizontal'
										: 'vertical'
								}
								aria-label={t('calls.resizeAria', {
									edge
								})}
								/*
								 * Focusable, and it reports where it is.
								 * A separator that can be moved is a
								 * widget, so it needs a tab stop and a
								 * value — without `aria-valuenow` a
								 * screen reader announces a control with
								 * no position in its range.
								 */
								tabIndex={0}
								aria-valuenow={Math.round(
									edge === 'n' || edge === 's'
										? stageSize.height
										: stageSize.width
								)}
								aria-valuemin={Math.round(
									edge === 'n' || edge === 's'
										? getGroupBounds().minHeight
										: getGroupBounds().minWidth
								)}
								aria-valuemax={Math.round(
									edge === 'n' || edge === 's'
										? getGroupBounds().maxHeight
										: getGroupBounds().maxWidth
								)}
								onPointerDown={(e) =>
									handleResizePointerDown(e, edge)
								}
								onKeyDown={(e) => handleResizeKeyDown(e, edge)}
							/>
						))}
				</div>
			</div>
		</>
	);
};
