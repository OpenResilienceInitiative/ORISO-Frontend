import * as React from 'react';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { generatePath } from 'react-router-dom';
import {
	apiCancelOwnCallKnock,
	apiGetOwnCallKnock
} from '../../api/apiDirectLinks';
import {
	apiJoinSharedCall,
	memberConversationOf
} from '../../api/apiJoinSharedCall';
import { UserDataContext } from '../../globalState/context/UserDataContext';
import { callManager } from '../../services/CallManager';
import { chatTransportService } from '../../services/chatTransportService';
import { getMatrixClientService } from '../../services/matrixClientRegistry';
import { ownAskerAvatar } from '../../utils/avatarChoice';
import {
	type DeviceChoice,
	keepDeviceChoice
} from '../call/prejoin/callPrejoin';
import {
	DeclineReply,
	declineReplyFrom
} from '../call/declineReply/declineReply';
import { Loading } from '../app/Loading';
import { ASKER_SESSION_DETAIL_PATH } from '../app/routePaths';
import { markCallAutoJoin } from '../groupChat/waitingAdmission/callAutoJoin';
import { KnockWaitDialog } from '../knockWaitDialog/KnockWaitDialog';
import type {
	CallDeviceControls,
	CallModality
} from '../waitingRoom/callEntry/callEntryTypes';
import { useLiveCallDevices } from '../waitingRoom/callEntry/useLiveCallDevices';
import { SharedCallClosed } from './SharedCallClosed';

const POLL_MS = 3000;
const ADMITTED_PAUSE_MS = 1200;

type Knock = {
	knockId: number;
	phase: 'waiting' | 'admitted' | 'declined';
	/** FE#2584: the counsellor's quick reply with the refusal. */
	reply?: DeclineReply | null;
};
type Entry =
	| { state: 'opening' | 'closed' | 'removed' | 'ended' }
	| { state: 'knock'; knock: Knock }
	| { state: 'joined'; callId: string; callRoomId: string }
	| { state: 'error'; message: string; retry: boolean };

const entryError = (error: unknown): Entry => {
	const status = (error as Response | undefined)?.status;
	return {
		state: 'error',
		message:
			status === 409
				? 'calls.share.conversationMember'
				: status === 410
					? 'directLink.entry.inactive'
					: status === 403
						? 'calls.share.joinForbidden'
						: 'directLink.entry.joinFailed',
		retry:
			status !== 409 && status !== 410 && status !== 403 && status !== 404
	};
};

/** Before any choice: nothing is switched on behind the person's back. */
const MUTED: DeviceChoice = {
	controls: { micOn: false, cameraOn: false, selection: {} },
	cameraAvailable: true
};

/**
 * A running-call guest has no conversation view or source-room membership.
 *
 * `deviceChoice` is what the guest chose on the link's page. The knock wait
 * opens with it, and whatever it says when the guest is let in goes into the
 * call, which opens without Element Call's own lobby (FE#2209).
 */
export const SharedCallGuest = ({
	token,
	modality,
	deviceChoice
}: {
	token: string;
	modality: CallModality;
	deviceChoice?: DeviceChoice;
}) => {
	const { t } = useTranslation();
	const [entry, setEntry] = useState<Entry>({ state: 'opening' });
	// The latest choice, read when the seat arrives; never a reason to re-enter.
	const choice = useRef<DeviceChoice | null>(deviceChoice ?? null);
	const keepChoice = useCallback((next: DeviceChoice) => {
		choice.current = next;
	}, []);
	const [attempt, setAttempt] = useState(0);
	const retry = () => {
		setEntry({ state: 'opening' });
		setAttempt((current) => current + 1);
	};

	useEffect(() => {
		const abort = new AbortController();
		let callId: string | undefined;
		const enter = async () => {
			if (abort.signal.aborted) return;
			try {
				if (callManager.hasActiveCall()) {
					throw new Error('Call already active');
				}
				const result = await apiJoinSharedCall(token);
				// The server may have accepted this visit already. Keep per-call
				// admission reusable; a closed view must never join the Matrix room.
				if (abort.signal.aborted) return;
				if (result.callAdmitted === false) {
					const { knockId, knockStatus } = result;
					if (knockStatus === 'CANCELLED') {
						setEntry({ state: 'closed' });
						return;
					}
					setEntry({
						state: 'knock',
						knock: {
							knockId,
							phase:
								knockStatus === 'DECLINED'
									? 'declined'
									: 'waiting'
						}
					});
					return;
				}
				callId = result.seat.callId;
				if (choice.current)
					keepDeviceChoice(
						result.seat.callRoomId,
						result.seat.medium === 'VIDEO' ? 'video' : 'audio',
						choice.current
					);
				const joined = await callManager.joinSharedCall(
					result.seat,
					abort.signal
				);
				if (abort.signal.aborted) return;
				if (joined !== 'joined')
					throw new Error('No shared call was opened');
				setEntry({
					state: 'joined',
					callId,
					callRoomId: result.seat.callRoomId
				});
			} catch (error) {
				if (abort.signal.aborted) return;
				/* Dev, 4 Dec 2026: a member of the call's conversation who
				   was let in got 409 and stayed outside the call. */
				const sessionId =
					error instanceof Response
						? await memberConversationOf(error)
						: null;
				if (abort.signal.aborted) return;
				if (sessionId === null) {
					setEntry(entryError(error));
					return;
				}
				/* Their own conversation opens, and its running call's card
				   joins by itself (the mark of #2237). */
				markCallAutoJoin(sessionId);
				window.location.assign(
					generatePath(ASKER_SESSION_DETAIL_PATH, {
						sessionId: String(sessionId)
					})
				);
			}
		};
		// Let Strict Mode's cleanup cancel the first effect before it sends.
		void Promise.resolve().then(enter);
		return () => {
			abort.abort();
			const active = callManager.getCurrentCall();
			if (active?.sharedCallGuest && active.callId === callId)
				callManager.leaveCall();
		};
	}, [token, attempt]);

	const knock = entry.state === 'knock' ? entry.knock : null;
	useEffect(() => {
		if (!knock || knock.phase !== 'waiting') return;
		let active = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const poll = async () => {
			try {
				const answer = await apiGetOwnCallKnock(knock.knockId);
				const { status } = answer;
				if (!active) return;
				if (status === 'CANCELLED') {
					setEntry({ state: 'closed' });
					return;
				}
				if (status === 'ADMITTED' || status === 'DECLINED') {
					setEntry({
						state: 'knock',
						knock: {
							...knock,
							phase:
								status === 'ADMITTED' ? 'admitted' : 'declined',
							reply: declineReplyFrom(answer)
						}
					});
					return;
				}
			} catch (error) {
				const status = (error as Response | undefined)?.status;
				if (
					active &&
					(status === 403 || status === 404 || status === 410)
				) {
					setEntry(entryError(error));
					return;
				}
			}
			if (active) timer = setTimeout(() => void poll(), POLL_MS);
		};
		void poll();
		return () => {
			active = false;
			clearTimeout(timer);
		};
	}, [knock]);

	useEffect(() => {
		if (knock?.phase !== 'admitted') return;
		const timer = setTimeout(() => {
			setEntry({ state: 'opening' });
			setAttempt((current) => current + 1);
		}, ADMITTED_PAUSE_MS);
		return () => clearTimeout(timer);
	}, [knock]);

	const joinedCallId = entry.state === 'joined' ? entry.callId : null;
	const joinedCallRoomId = entry.state === 'joined' ? entry.callRoomId : null;
	// The answer to "was I removed?" arrives after this view left 'joined'.
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	/*
	 * A token refresh replaces the Matrix client and its listeners go with
	 * it; the room watch below re-attaches (as `useLeaveCallWhenRemoved`).
	 */
	const [clientGeneration, setClientGeneration] = useState(0);
	useEffect(() => {
		const unsubscribe = getMatrixClientService()?.onClientChange?.(() =>
			setClientGeneration((generation) => generation + 1)
		);
		return () => unsubscribe?.();
	}, []);
	useEffect(() => {
		if (!joinedCallId || !joinedCallRoomId) return;
		let asked = false;
		const outOfRoom = () => {
			const membership =
				chatTransportService.getMyMatrixRoomMembership(
					joinedCallRoomId
				);
			return membership === 'leave' || membership === 'ban';
		};
		/*
		 * #1052: the call room dropped this guest while they were in the
		 * call. Either the counsellor removed them, or the call ended for
		 * everybody; the room says the same in both cases. The server tells
		 * them apart for the link (403 removed, 410 call over), so it is
		 * asked once. Never after the guest's own hang-up: that one leaves
		 * the room only after the call is closed here, and asking then
		 * could knock again.
		 */
		const dropped = () => {
			if (asked) return;
			asked = true;
			setEntry({ state: 'opening' });
			const current = callManager.getCurrentCall();
			if (current?.sharedCallGuest && current.callId === joinedCallId)
				callManager.leaveCall();
			apiJoinSharedCall(token).then(
				() => mounted.current && setEntry({ state: 'closed' }),
				(error) =>
					mounted.current &&
					setEntry({
						state:
							error instanceof Response && error.status === 403
								? 'removed'
								: 'ended'
					})
			);
		};
		const stopCall = callManager.subscribe((call) => {
			if (asked) return;
			if (
				call?.callId !== joinedCallId ||
				call.state === 'left' ||
				call.state === 'ended'
			) {
				if (outOfRoom()) dropped();
				else setEntry({ state: 'ended' });
			}
		});
		// Still in the call here: only then is a lost room a removal.
		const inCall = () => {
			const current = callManager.getCurrentCall();
			return (
				current?.callId === joinedCallId &&
				current.state !== 'left' &&
				current.state !== 'ended'
			);
		};
		const stopRoom = chatTransportService.onMatrixRoomLifecycle(
			joinedCallRoomId,
			(change) => {
				if (change.type === 'myMembership' && inCall()) dropped();
			}
		);
		/*
		 * The watch reports changes only. A removal that landed before it
		 * attached (right after joining, or on a refreshed client) is read
		 * here, or once the refreshed client has finished its first sync.
		 */
		const checkCurrent = (): boolean => {
			const known =
				chatTransportService.getMyMatrixRoomMembership(
					joinedCallRoomId
				) !== null;
			if (known && outOfRoom() && inCall()) dropped();
			return known;
		};
		const stopWaiting = checkCurrent()
			? undefined
			: chatTransportService.onMatrixInitialSync(checkCurrent);
		return () => {
			stopCall?.();
			stopRoom?.();
			stopWaiting?.();
		};
	}, [joinedCallId, joinedCallRoomId, token, clientGeneration]);

	if (entry.state === 'opening') return <Loading layout="page" />;
	if (entry.state === 'knock') {
		return (
			<SharedCallKnock
				modality={modality}
				phase={entry.knock.phase}
				reply={entry.knock.reply}
				initialChoice={choice.current ?? MUTED}
				onChoice={keepChoice}
				onCancel={() => {
					setEntry({ state: 'closed' });
					void apiCancelOwnCallKnock(entry.knock.knockId).catch(
						() => undefined
					);
				}}
				onKnockAgain={retry}
				onClose={() => setEntry({ state: 'closed' })}
			/>
		);
	}
	return (
		<SharedCallClosed
			removed={entry.state === 'removed'}
			ended={entry.state === 'ended'}
		>
			{entry.state === 'error' && (
				<Alert severity="error">{t(entry.message)}</Alert>
			)}
			{entry.state === 'error' && entry.retry && (
				<Button onClick={retry}>{t('inviteLink.resume.retry')}</Button>
			)}
		</SharedCallClosed>
	);
};

const SharedCallKnock = ({
	modality,
	phase,
	reply,
	initialChoice,
	onChoice,
	...actions
}: {
	modality: CallModality;
	phase: Knock['phase'];
	reply?: Knock['reply'];
	initialChoice: DeviceChoice;
	onChoice: (choice: DeviceChoice) => void;
	onCancel: () => void;
	onKnockAgain: () => void;
	onClose: () => void;
}) => {
	const { userData } = useContext(UserDataContext) ?? {};
	const name = userData?.userName ?? '';
	// The choice from the link's page; what it says on admission is what the
	// call starts with, since the call no longer asks again (FE#2209).
	const [controls, setControls] = useState<CallDeviceControls>(
		initialChoice.controls
	);
	const live = useLiveCallDevices(modality, controls);
	const cameraAvailable = !live.cameraMissing;
	useEffect(() => {
		onChoice({
			controls,
			cameraAvailable,
			blocker: live.blocker,
			devices: live.devices
		});
	}, [onChoice, controls, cameraAvailable, live.blocker, live.devices]);
	return (
		<KnockWaitDialog
			variant="call"
			phase={phase}
			reply={reply}
			{...actions}
			media={{
				modality,
				name,
				// The animal picked on the link's page, as the call shows it (FE#2209).
				avatar: ownAskerAvatar(
					userData?.userId || name,
					userData,
					userData?.userName || name
				),
				devices: live.devices,
				selection: controls.selection,
				stream: live.stream,
				micLevel: live.micLevel,
				micOn: controls.micOn,
				cameraOn: controls.cameraOn,
				cameraAvailable: !live.cameraMissing,
				onToggleMic: () =>
					setControls((current) => ({
						...current,
						micOn: !current.micOn
					})),
				onToggleCamera: () =>
					setControls((current) => ({
						...current,
						cameraOn: !current.cameraOn
					})),
				onCameraRetry: live.retry,
				cameraBlocker: live.cameraBlocker,
				onSelectDevice: (kind, id) =>
					setControls((current) => ({
						...current,
						selection: { ...current.selection, [kind]: id }
					}))
			}}
		/>
	);
};
