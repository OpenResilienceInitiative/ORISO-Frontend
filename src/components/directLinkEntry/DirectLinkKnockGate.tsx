import * as React from 'react';
import { useContext, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router-dom';
import {
	NOTIFICATION_TYPE_ERROR,
	NOTIFICATION_TYPE_INFO,
	NotificationsContext
} from '../../globalState/provider/NotificationsProvider';
import { clockTime } from '../call/knockFallback/knockFallback';
import { useLeaveMessageGate } from '../temporaryAccount/KeepAccountEntry';
import { KnockWaitDialog } from '../knockWaitDialog/KnockWaitDialog';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import { useCallDeviceCheck } from '../waitingRoom/callEntry/useCallDeviceCheck';
import { CallModality } from '../waitingRoom/callEntry/callEntryTypes';
import { getMatrixClientService } from '../../services/matrixClientRegistry';
import {
	forgetPendingKnock,
	PENDING_KNOCK_EVENT,
	PendingKnock,
	readPendingKnock
} from './directLinkEntryFlow';
import {
	admissionAction,
	CallJoinResult,
	isKnockClaimed,
	rememberAdmittedConversation,
	takeAdmittedJoin
} from './callMessageKnock';
import { CallData, callManager } from '../../services/CallManager';
import {
	keepDeviceChoice,
	rememberJoinMedia
} from '../call/prejoin/callPrejoin';

import { DirectLinkKnockDeps, useDirectLinkKnock } from './useDirectLinkKnock';
import { focusKnockConversation } from './knockConversationFocus';
import { focusChatComposer } from '../call/askerCallInfo/focusChatComposer';
import { markCallAutoJoin } from '../groupChat/waitingAdmission/callAutoJoin';

/** The open device check over the call message waits for its own knock. */
const unclaimedPendingKnock = () => {
	const knock = readPendingKnock();
	return knock && !isKnockClaimed(knock.knockId) ? knock : null;
};

/** How long the app may take to join the conversation's Matrix room. */
const ROOM_WAIT_MS = 20_000;

/** Resolves once the signed-in client has joined `roomId` (or gives up). */
export const waitForJoinedRoom = (
	roomId: string,
	timeoutMs = ROOM_WAIT_MS
): Promise<boolean> =>
	new Promise((resolve) => {
		const started = Date.now();
		const check = () => {
			const client = getMatrixClientService()?.getClient?.();
			if (client?.getRoom?.(roomId)?.getMyMembership?.() === 'join') {
				resolve(true);
				return;
			}
			if (Date.now() - started > timeoutMs) {
				resolve(false);
				return;
			}
			window.setTimeout(check, 250);
		};
		check();
	});

export interface DirectLinkKnockGateDeps extends DirectLinkKnockDeps {
	/** Joins the counsellor's call once the person was let in. */
	joinCounsellorsCall: (
		knock: PendingKnock,
		options?: Pick<JoinCounsellorsCallOptions, 'confirmLeaveRunningCall'>
	) => Promise<CallJoinResult>;
	/** Joins the running call recorded with the knock (after a reload). */
	joinRunningCall: (knock: PendingKnock) => Promise<CallJoinResult>;
	mediaDevices?: MediaDevices;
}

/** The room whose call takes the switches (`GroupCallWidget`). */
const callRoomOf = (knock: PendingKnock) =>
	knock.joinCall?.roomRef ?? knock.matrixRoomId ?? null;

/** How long the person let in waits for the counsellor's call to ring. */
export const COUNSELLOR_CALL_WAIT_MS = 60_000;

const ringsFrom = (call: CallData | null, room: string) =>
	!!call &&
	call.isIncoming &&
	call.state === 'ringing' &&
	(call.signalRoomId ?? call.roomId) === room;

/**
 * Asks the person let in whether to leave the call they are in for the
 * counsellor's; resolves `true` for yes. `signal` aborts when the question
 * no longer applies (the running call ended meanwhile).
 */
export type ConfirmLeaveRunningCall = (signal: AbortSignal) => Promise<boolean>;

export interface JoinCounsellorsCallOptions {
	manager?: Pick<
		typeof callManager,
		| 'getCurrentCall'
		| 'answerCall'
		| 'subscribe'
		| 'getWaitingCall'
		| 'answerWaitingCall'
	>;
	timeoutMs?: number;
	/** Without it, a call waiting behind a running one is never answered. */
	confirmLeaveRunningCall?: ConfirmLeaveRunningCall;
}

/**
 * Let in after a knock: only counsellors start calls (Frank, 17 Nov 2026),
 * so the person joins the call the counsellor starts in this conversation
 * as soon as it rings; they never start one of their own. Without a call
 * from the counsellor in time the result is `unavailable`.
 *
 * Still in another call, the counsellor's call waits behind it: the person
 * is asked first (Frank, 17 Nov 2026). Yes leaves the running call and
 * joins; no stays in it and the result is `unavailable`. The wait does not
 * run out while they decide.
 */
export const joinCounsellorsCall = (
	knock: PendingKnock,
	{
		manager = callManager,
		timeoutMs = COUNSELLOR_CALL_WAIT_MS,
		confirmLeaveRunningCall
	}: JoinCounsellorsCallOptions = {}
): Promise<CallJoinResult> =>
	new Promise((resolve) => {
		const room = knock.matrixRoomId;
		if (!room) {
			resolve('unavailable');
			return;
		}
		let done = false;
		let asking: AbortController | null = null;
		let askedAbout: string | null = null;
		let unsubscribe: () => void = () => undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const finish = (result: CallJoinResult) => {
			if (done) return;
			done = true;
			asking?.abort();
			unsubscribe();
			clearTimeout(timer);
			resolve(result);
		};
		const askAboutWaitingCall = () => {
			const waiting = manager.getWaitingCall();
			if (asking || !confirmLeaveRunningCall || !ringsFrom(waiting, room))
				return;
			const question = new AbortController();
			asking = question;
			askedAbout = waiting?.callId ?? null;
			clearTimeout(timer);
			confirmLeaveRunningCall(question.signal).then(
				(yes) => {
					if (done || question.signal.aborted) return;
					if (
						!yes ||
						manager.getWaitingCall()?.callId !== waiting?.callId
					) {
						finish('unavailable');
						return;
					}
					/* Answered: leaving the running call is no hang-up to react to. */
					asking = null;
					manager.answerWaitingCall(waiting!.callId);
					finish('joined');
				},
				() => finish('unavailable')
			);
		};
		const tryAnswer = (call: CallData | null) => {
			if (done) return;
			if (!ringsFrom(call, room)) {
				/* The counsellor hung up while the person decided: the
				   question goes, and so does the wait. */
				if (asking && manager.getWaitingCall()?.callId !== askedAbout) {
					finish('unavailable');
					return;
				}
				askAboutWaitingCall();
				return;
			}
			/* `answerCall` answers the manager's current call and does nothing
			   otherwise: only that one counts as joined; else keep waiting. */
			if (manager.getCurrentCall()?.callId !== call?.callId) return;
			/* Promoted while the person decided: no question left to answer. */
			asking?.abort();
			asking = null;
			manager.answerCall();
			finish('joined');
		};
		unsubscribe = manager.subscribe(tryAnswer);
		if (done) {
			unsubscribe();
			return;
		}
		timer = setTimeout(() => finish('unavailable'), timeoutMs);
		tryAnswer(manager.getCurrentCall());
	});

/*
 * #2016: let in after a reload, the person joins the running call the card
 * knocked for at once; they never tap "Beitreten" a second time. Direct
 * links are 1:1, so the call is a group call only if its card says so.
 */
export const defaultJoinRunningCall = async (
	knock: PendingKnock
): Promise<CallJoinResult> => {
	const call = knock.joinCall;
	/* No mode on record: never guess 1:1, whose leave ends a group call for
	   everybody. The card's next tap joins with the mode resolved there. */
	if (!call || call.isGroup === undefined) return 'unavailable';
	await waitForJoinedRoom(call.roomRef);
	// The card's people are not stored with the knock; the join reads none.
	return callManager.joinExistingCall(
		{ ...call, participants: [] },
		call.isGroup
	);
};

const modalityOf = (knock: PendingKnock): CallModality =>
	knock.medium === 'VIDEO' ? 'video' : 'audio';

/** How long "Sie wurden hereingelassen" stays before the call takes over. */
const ADMITTED_PAUSE_MS = 1_200;

interface DirectLinkKnockProps {
	knock: PendingKnock;
	/** Withdrawn, closed or declined-and-closed: the dialog goes. */
	onDone: () => void;
	/** Let in: the dialog goes (its preview releases the devices first). */
	onAdmitted: (knock: PendingKnock) => void;
	deps?: Partial<DirectLinkKnockGateDeps>;
	pollMs?: number;
}

/**
 * The knock dialog (#1834) over the person's own conversation, for an audio
 * or video direct link: waiting with the call's preview and switches, then
 * "let in" hands over to the call, "turned down" offers to knock again.
 */
export const DirectLinkKnock = ({
	knock,
	onDone,
	onAdmitted,
	deps = {},
	pollMs
}: DirectLinkKnockProps) => {
	const { t } = useTranslation();
	const { addNotification } = useContext(NotificationsContext) ?? {
		addNotification: () => undefined
	};
	const state = useDirectLinkKnock(knock, deps, pollMs);
	/* B14 (Frank, 8 Dec 2026): a message only with an account. A temporary
	   guest keeps theirs first ("Konto behalten"), then writes; one who may
	   not keep it is not offered the message. */
	const keep = useLeaveMessageGate(
		state.leaveMessage,
		t('knockWait.keepAccountReason')
	);
	const leaveMessage = keep.leaveMessage;
	const device = useCallDeviceCheck(modalityOf(knock), {
		mediaDevices: deps.mediaDevices
	});
	const admitted = state.phase === 'admitted';
	const admittedOnce = useRef(false);

	useEffect(() => {
		if (!state.gone) return;
		/* Knocking again hit a switched-off link: say so, rather than let the
		   dialog vanish without a word (#2012). */
		if (state.inactive) {
			addNotification({
				notificationType: NOTIFICATION_TYPE_ERROR,
				title: t(
					state.paused
						? 'inviteLink.paused'
						: 'directLink.entry.inactive'
				),
				text: '',
				closeable: true,
				timeout: 5000
			});
		}
		onDone();
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the dialog goes
	}, [state.gone]);

	/* Let in: the knock is done; the call takes over after a short pause. */
	useEffect(() => {
		if (!admitted || admittedOnce.current) return;
		admittedOnce.current = true;
		forgetPendingKnock();
		const timer = window.setTimeout(
			() => onAdmitted(knock),
			ADMITTED_PAUSE_MS
		);
		return () => window.clearTimeout(timer);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once per admission
	}, [admitted]);

	/* The switches in this window go into the call (#2016), kept current
	   until the hand-over. A knock let in before the check has settled
	   (persisted, or admitted on the first poll) has no camera yet: it is
	   not asked for until the check finds one, so a device without a
	   camera still starts the call. */
	const room = callRoomOf(knock);
	const { controls } = device;
	const cameraFound = device.settled && device.cameraAvailable;
	const { devices } = device.check;
	useEffect(() => {
		if (!admitted || !room) return;
		keepDeviceChoice(room, modalityOf(knock), {
			controls,
			cameraAvailable: cameraFound,
			blocker: device.blocker,
			devices
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps -- the knock is fixed per mount
	}, [admitted, room, controls, cameraFound, device.blocker, devices]);

	return (
		<>
			{keep.dialog}
			<KnockWaitDialog
				variant="call"
				phase={state.phase}
				/* A check that failed says why and can run again while the
			   knock waits. */
				media={device.check}
				onRetry={device.retry}
				onCancel={state.cancel}
				/* Knocking again goes through the link; without it on this
			   device the refusal offers only "Schließen" (FE#1893). While the
			   counsellor blocks knocks (B14) there is none either. */
				onKnockAgain={
					knock.token && state.messageOffer !== 'blocked'
						? state.knockAgain
						: undefined
				}
				onClose={state.close}
				/* B14: never a dead end. Offered while waiting from the first
			   second; a refusal offers it by its phase. */
				onLeaveMessage={leaveMessage}
				messageOffer={
					state.messageOffer === 'waiting' ? 'waiting' : null
				}
				reply={state.reply}
				blockedUntil={
					state.messageOffer === 'blocked' &&
					state.blockedUntilMs !== null
						? clockTime(state.blockedUntilMs)
						: undefined
				}
			/>
		</>
	);
};

/**
 * "Laufenden Anruf beenden und beitreten?" (Frank, 17 Nov 2026): the person
 * let in is still in another call while the counsellor's call rings.
 */
export const LeaveRunningCallDialog = ({
	onStay,
	onLeave
}: {
	onStay: () => void;
	onLeave: () => void;
}) => {
	const { t } = useTranslation();
	return (
		<M3Dialog
			title={t('videoCall.timeline.leaveRunningCallTitle')}
			description={t('videoCall.timeline.leaveRunningCallText')}
			width={420}
			closeLabel={t('app.close')}
			onClose={onStay}
			actions={[
				{
					label: t('videoCall.timeline.leaveRunningCallStay'),
					onClick: onStay,
					testId: 'leave-running-call-stay'
				},
				{
					label: t('videoCall.timeline.leaveRunningCallJoin'),
					onClick: onLeave,
					primary: true,
					testId: 'leave-running-call-confirm'
				}
			]}
			data-testid="leave-running-call-dialog"
		/>
	);
};

/**
 * Mounted once in the app. After a direct-link call entry the app is loaded
 * on the person's conversation with a knock in `sessionStorage`; this shows
 * the knock dialog over that conversation and, once the person is let in,
 * starts the call into it (FE#1893). A knock from a running call's card
 * shows the same dialog and then joins that call.
 */
export const DirectLinkKnockGate = ({
	deps = {},
	pollMs
}: {
	deps?: Partial<DirectLinkKnockGateDeps>;
	pollMs?: number;
}) => {
	const location = useLocation();
	const navigate = useNavigate();
	/* "Nachricht hinterlassen" from another conversation: the route at the
	   moment of each focus try, and a way to stop the tries on unmount. */
	const locationRef = useRef(location);
	locationRef.current = location;
	const pendingFocus = useRef<(() => void) | null>(null);
	useEffect(() => () => pendingFocus.current?.(), []);
	const { t } = useTranslation();
	const { addNotification } = useContext(NotificationsContext) ?? {
		addNotification: () => undefined
	};
	const [knock, setKnock] = useState<PendingKnock | null>(() =>
		unclaimedPendingKnock()
	);
	useEffect(() => {
		setKnock((now) => now ?? unclaimedPendingKnock());
	}, [location.pathname]);
	/* A knock from a running call's card (FE#1893) arrives without a route change. */
	useEffect(() => {
		const pick = () => setKnock((now) => now ?? unclaimedPendingKnock());
		window.addEventListener(PENDING_KNOCK_EVENT, pick);
		return () => window.removeEventListener(PENDING_KNOCK_EVENT, pick);
	}, []);
	const joinCall = deps.joinCounsellorsCall ?? joinCounsellorsCall;
	/* The open "end the running call?" question, answered once. */
	const [leaveQuestion, setLeaveQuestion] = useState<{
		answer: (yes: boolean) => void;
	} | null>(null);
	const confirmLeaveRunningCall: ConfirmLeaveRunningCall = (signal) =>
		new Promise<boolean>((resolve) => {
			const question = {
				answer: (yes: boolean) => {
					setLeaveQuestion((open) =>
						open === question ? null : open
					);
					resolve(yes);
				}
			};
			signal.addEventListener('abort', () => question.answer(false), {
				once: true
			});
			if (!signal.aborted) setLeaveQuestion(question);
		});
	const joinRunningCall = deps.joinRunningCall ?? defaultJoinRunningCall;
	/* No call took the switches, so no later call in this room may. */
	const forgetSwitches = (admitted: PendingKnock) => {
		const room = callRoomOf(admitted);
		if (room) rememberJoinMedia(room, null);
	};
	/* The card is not there to say it: the window that was open has gone. */
	const runningCallJoinFailed = (admitted: PendingKnock) => {
		forgetSwitches(admitted);
		addNotification({
			notificationType: NOTIFICATION_TYPE_ERROR,
			title: t('videoCall.timeline.joinFailed'),
			text: '',
			closeable: true,
			timeout: 5000
		});
	};

	/* Only the counsellor starts the call: say so when none came. */
	const counsellorCallMissing = (admitted: PendingKnock) => {
		forgetSwitches(admitted);
		addNotification({
			notificationType: NOTIFICATION_TYPE_INFO,
			title: t('videoCall.timeline.counsellorCallPending'),
			text: t('videoCall.timeline.counsellorCallPendingText'),
			closeable: true,
			timeout: 10000
		});
	};

	/* Only over the person's own conversations: not on the invite page,
	   the login or anywhere a counsellor works. */
	const leaveDialog = leaveQuestion && (
		<LeaveRunningCallDialog
			onStay={() => leaveQuestion.answer(false)}
			onLeave={() => leaveQuestion.answer(true)}
		/>
	);

	/* Let in: the call takes over, whichever window the wait was in. */
	const enterCall = (admitted: PendingKnock) => {
		setKnock(null);
		/* Let in once: later calls here join without a knock. */
		rememberAdmittedConversation(admitted.sessionId);
		/* Join the call that is already running, never a second one;
		   after a reload the one recorded with the knock (#2016). */
		const storedJoin = takeAdmittedJoin(admitted.sessionId);
		switch (admissionAction(admitted, storedJoin)) {
			case 'storedJoin':
				storedJoin?.();
				return;
			case 'joinRunningCall':
				void joinRunningCall(admitted).then(
					(result) => {
						if (result !== 'joined') {
							runningCallJoinFailed(admitted);
						}
					},
					() => runningCallJoinFailed(admitted)
				);
				return;
			case 'joinCounsellorsCall':
				void joinCall(admitted, {
					confirmLeaveRunningCall
				}).then(
					(result) => {
						/* In a call by another way (its card joined): none is
						   missing. */
						if (
							result !== 'joined' &&
							!callManager.hasActiveCall?.()
						) {
							counsellorCallMissing(admitted);
						}
					},
					() => counsellorCallMissing(admitted)
				);
				return;
			case 'none':
				forgetSwitches(admitted);
		}
	};

	/*
	 * FE#2542: let in while waiting on the link page. The person has seen the
	 * wait and the answer there, so no dialog comes a second time: the call
	 * takes the switches from that page and opens.
	 */
	const overConversation = location.pathname.startsWith(
		'/sessions/user/view'
	);
	const entered =
		knock?.admittedOnEntry && knock.status === 'ADMITTED' ? knock : null;
	const enteredOnce = useRef<number | null>(null);
	useEffect(() => {
		if (!entered || !overConversation) return;
		if (enteredOnce.current === entered.knockId) return;
		enteredOnce.current = entered.knockId;
		forgetPendingKnock();
		const room = callRoomOf(entered);
		const choice = entered.entryMedia;
		if (room && choice?.media) {
			rememberJoinMedia(
				room,
				choice.media,
				choice.cameraSwitch,
				choice.selection
			);
		}
		/* The app loads while the counsellor's call starts: a call that rang
		   before this client listened no longer rings here. Its card in the
		   conversation then joins by itself (the mark of #2237), so the
		   person is in the call either way. */
		markCallAutoJoin(entered.sessionId);
		setKnock(null);
		enterCall(entered);
		// eslint-disable-next-line react-hooks/exhaustive-deps -- once per knock
	}, [entered?.knockId, overConversation]);

	if (!knock || !overConversation || entered) {
		return leaveDialog || null;
	}

	return (
		<>
			{leaveDialog}
			<DirectLinkKnock
				key={knock.knockId}
				knock={knock}
				deps={{
					...deps,
					/* "Nachricht hinterlassen" writes in the knock's own
					   conversation, never in one opened meanwhile. */
					focusComposer: () => {
						pendingFocus.current?.();
						const result = focusKnockConversation({
							currentPath: () => locationRef.current.pathname,
							knock,
							navigate,
							focus: deps.focusComposer ?? focusChatComposer
						});
						pendingFocus.current = result.cancel;
						return result.focused;
					}
				}}
				pollMs={pollMs}
				onDone={() => setKnock(null)}
				onAdmitted={enterCall}
			/>
		</>
	);
};
