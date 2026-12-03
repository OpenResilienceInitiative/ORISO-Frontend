import { getCounsellingDpaFailure } from '../../api/counsellingDpaFailure';
import * as React from 'react';
import {
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState
} from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
	ActiveSessionContext,
	buildExtendedSession,
	UserDataContext,
	SessionTypeContext,
	hasUserAuthority,
	AUTHORITIES
} from '../../globalState';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import './session.styles';
import { Overlay, OVERLAY_FUNCTIONS, OverlayItem } from '../overlay/Overlay';
import { useSearchParam } from '../../hooks/useSearchParams';
import { SESSION_LIST_TAB } from './sessionHelpers';
import { useE2EE } from '../../hooks/useE2EE';
import {
	apiEnquiryAcceptance,
	apiRejectEnquiry,
	FETCH_ERRORS
} from '../../api';
import { M3Dialog } from '../m3Dialog/M3Dialog';
import {
	AUTH_SESSION_CHANGE_EVENT,
	getValueFromCookie
} from '../sessionCookie/accessSessionCookie';
import { usePracticeActive } from '../../practice';
import { STATUS_REJECTED } from '../../globalState/interfaces';
import { parseJwt } from '../../utils/parseJWT';
import { apiAcceptAnonymousEnquiry } from '../../api/apiAcceptAnonymousEnquiry';
import { apiFinishAnonymousConversation } from '../../api/apiFinishAnonymousConversation';
import { fetchRunningLiveChat, RunningLiveChat } from './runningLiveChat';
import { askAboutRunningLiveChat, markLiveChatEnded } from './liveChatLeave';
import { Button, BUTTON_TYPES, ButtonItem } from '../button/Button';
import { useWatcher } from '../../hooks/useWatcher';
import { apiGetSessionRoomBySessionId } from '../../api/apiGetSessionRooms';
import { getModality, getModalityIfKnown, Modality } from './getModality';
import { ReactComponent as XIcon } from '../../resources/img/illustrations/x.svg';
import { useTranslation } from 'react-i18next';
import { useE2EEViewElements } from '../../hooks/useE2EEViewElements';
import { useTimeoutOverlay } from '../../hooks/useTimeoutOverlay';
import { resolveSessionRoomRouteId } from '../../utils/matrixRoomUtils';
import { notifySessionSupervisorsChanged } from './sessionSupervisorsRefresh';
import { useBottomBarClearance } from '../m3Snackbar/composerClearance';
import { SessionItemInterface } from '../../globalState/interfaces';
import {
	OVERLAY_E2EE,
	OVERLAY_REQUEST
} from '../../globalState/interfaces/AppConfig/OverlaysConfigInterface';

const authIdentity = () => {
	const token = getValueFromCookie('keycloak');
	const claims = parseJwt(token);
	const session = claims?.session_state ?? claims?.sid;
	return typeof claims?.sub === 'string' && typeof session === 'string'
		? JSON.stringify([claims.sub, session, claims.tenantId ?? null])
		: token;
};

interface AcceptAssignProps {
	assigned?: boolean;
	btnLabel: string;
	secondaryAction?: React.ReactNode;
}

export const AcceptAssign = ({
	assigned,
	btnLabel,
	secondaryAction
}: AcceptAssignProps) => {
	const { t: translate } = useTranslation();
	const { groupId: groupIdFromParam } = useParams<{ groupId: string }>();
	const navigate = useNavigate();

	const { activeSession, reloadActiveSession } =
		useContext(ActiveSessionContext);
	const { userData } = useContext(UserDataContext);
	const { path: listPath } = useContext(SessionTypeContext);
	const abortController = useRef<AbortController>(null);

	const [overlayItem, setOverlayItem] = useState<OverlayItem>(null);
	const [isRequestInProgress, setIsRequestInProgress] = useState(false);
	const [showRejectionConfirmation, setShowRejectionConfirmation] =
		useState(false);
	const [rejectionError, setRejectionError] = useState('');
	const [rejectionRetryable, setRejectionRetryable] = useState(true);
	// A retryable failure may have saved status 5 already: keep the retry reachable.
	const [rejectionIncomplete, setRejectionIncomplete] = useState(false);
	// One live chat per counsellor: the running one the next guest replaces.
	const [liveChatToEnd, setLiveChatToEnd] = useState<RunningLiveChat | null>(
		null
	);
	const isPractice = usePracticeActive();
	const requestPending = useRef(false);
	const mounted = useRef(true);
	const contextKey = `${activeSession.item.id}:${userData?.userId}`;
	const currentContext = useRef(contextKey);
	const operationEpoch = useRef(0);
	if (currentContext.current !== contextKey) {
		currentContext.current = contextKey;
		operationEpoch.current += 1;
	}
	const currentAuth = useRef(authIdentity());
	const openedFor = useRef<{
		context: string;
		auth: string | null;
		epoch: number;
	}>(null);
	const hasRejectionAuthority =
		!isPractice &&
		activeSession.isSession &&
		!activeSession.isGroup &&
		Number.isSafeInteger(activeSession.item.id) &&
		activeSession.item.id > 0 &&
		getModalityIfKnown(activeSession) === Modality.AGENCY_COUNSELLING &&
		activeSession.item.registrationType === 'REGISTERED' &&
		!activeSession.consultant &&
		hasUserAuthority(AUTHORITIES.CONSULTANT_DEFAULT, userData) &&
		userData.agencies?.some(
			(agency) => agency.id === activeSession.item.agencyId
		);
	const canReject =
		hasRejectionAuthority &&
		(activeSession.isNonEmptyEnquiry ||
			(rejectionIncomplete &&
				Number(activeSession.item.status) === STATUS_REJECTED));
	const canConfirmRejection =
		hasRejectionAuthority &&
		rejectionRetryable &&
		(canReject || Number(activeSession.item.status) === STATUS_REJECTED);
	const resetRejection = useCallback(() => {
		openedFor.current = null;
		requestPending.current = false;
		setShowRejectionConfirmation(false);
		setRejectionError('');
		setRejectionRetryable(true);
		setRejectionIncomplete(false);
		setIsRequestInProgress(false);
	}, []);
	useEffect(() => {
		const onAuthChange = () => {
			const next = authIdentity();
			if (currentAuth.current !== next) {
				currentAuth.current = next;
				operationEpoch.current += 1;
				resetRejection();
			}
		};
		window.addEventListener(AUTH_SESSION_CHANGE_EVENT, onAuthChange);
		return () =>
			window.removeEventListener(AUTH_SESSION_CHANGE_EVENT, onAuthChange);
	}, [resetRejection]);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	useEffect(resetRejection, [contextKey, resetRejection]);
	const rejectionContextIsCurrent = (context: {
		context: string;
		auth: string | null;
		epoch: number;
	}) =>
		mounted.current &&
		operationEpoch.current === context.epoch &&
		currentContext.current === context.context &&
		authIdentity() === context.auth;
	const refreshRejectedCase = () => {
		reloadActiveSession?.();
		messageEventEmitter.emit({
			refreshEnquiryList: true,
			refreshSessionList: true,
			changedSessionId: activeSession.item.id
		});
	};
	const confirmRejection = async () => {
		const context = openedFor.current;
		if (
			!context ||
			!canConfirmRejection ||
			!rejectionContextIsCurrent(context) ||
			requestPending.current
		)
			return;
		requestPending.current = true;
		setIsRequestInProgress(true);
		setRejectionError('');
		try {
			await apiRejectEnquiry(activeSession.item.id);
			if (!rejectionContextIsCurrent(context)) return;
			setRejectionIncomplete(false);
			refreshRejectedCase();
			setShowRejectionConfirmation(false);
			navigate(`${listPath}${getSessionListTab()}`);
		} catch (error) {
			if (!rejectionContextIsCurrent(context)) return;
			const errorCode =
				error instanceof Error ? error.message : FETCH_ERRORS.CATCH_ALL;
			const retryable =
				errorCode !== FETCH_ERRORS.CONFLICT &&
				errorCode !== FETCH_ERRORS.FORBIDDEN &&
				errorCode !== FETCH_ERRORS.NO_MATCH;
			setRejectionRetryable(retryable);
			setRejectionIncomplete(retryable);
			setRejectionError(
				translate(
					!retryable
						? 'enquiry.rejection.conflict'
						: 'enquiry.rejection.error'
				)
			);
			// A failed remote closure may already have durably saved status5.
			// Reload the matching case; only HTTP204 confirms completion.
			refreshRejectedCase();
		} finally {
			if (rejectionContextIsCurrent(context)) {
				requestPending.current = false;
				setIsRequestInProgress(false);
			}
		}
	};
	const sessionListTab = useSearchParam<SESSION_LIST_TAB>('sessionListTab');
	const getSessionListTab = useCallback(
		() => `${sessionListTab ? `?sessionListTab=${sessionListTab}` : ''}`,
		[sessionListTab]
	);

	/* E2EE */
	const { encryptRoom } = useE2EE(groupIdFromParam);
	const {
		visible: e2eeOverlayVisible,
		setState: setE2EEState,
		overlay: e2eeOverlay
	} = useE2EEViewElements();

	const { visible: requestOverlayVisible, overlay: requestOverlay } =
		useTimeoutOverlay(
			isRequestInProgress && !showRejectionConfirmation,
			null,
			translate('session.assignSelf.inProgress')
		);

	const enquiryTakenByOtherConsultantOverlayItem: OverlayItem = useMemo(
		() => ({
			svg: XIcon,
			headline: translate(
				'session.anonymous.takenByOtherConsultant.overlay.headline'
			),
			illustrationBackground: 'error',
			buttonSet: [
				{
					label: translate(
						'session.anonymous.takenByOtherConsultant.button.label'
					),
					function: OVERLAY_FUNCTIONS.CLOSE,
					type: BUTTON_TYPES.PRIMARY
				}
			]
		}),
		[translate]
	);

	useEffect(() => {
		setOverlayItem(
			assigned ? enquiryTakenByOtherConsultantOverlayItem : null
		);
	}, [assigned, enquiryTakenByOtherConsultantOverlayItem]);

	/** END E2EE */

	const fetchSessionRoutingAfterAccept = useCallback(
		async (sessionId: number) => {
			const {
				sessions: [refreshedSession]
			} = await apiGetSessionRoomBySessionId(sessionId);
			const sessionItem = refreshedSession?.session as
				| SessionItemInterface
				| undefined;
			const roomRouteId = resolveSessionRoomRouteId(sessionItem);

			if (!sessionItem?.id || !roomRouteId) {
				throw new Error('session room id missing after accept');
			}

			return {
				id: sessionItem.id,
				roomRouteId
			};
		},
		[]
	);

	const redirectToAcceptedSession = useCallback(
		(routing: { id: number; roomRouteId: string }) => {
			navigate(
				`/sessions/consultant/sessionView/${routing.roomRouteId}/${routing.id}${getSessionListTab()}`
			);
		},
		[getSessionListTab, navigate]
	);

	const updateActiveSession = useCallback(() => {
		if (abortController.current) {
			abortController.current.abort();
		}

		abortController.current = new AbortController();

		const signal = abortController.current.signal;
		return apiGetSessionRoomBySessionId(activeSession.item.id, signal)
			.then(({ sessions }) => {
				const refreshed = sessions.find(
					(entry) => entry.session?.id === activeSession.item.id
				);
				if (
					!signal.aborted &&
					activeSession.isEnquiry &&
					refreshed &&
					!buildExtendedSession(refreshed).isEnquiry
				) {
					reloadActiveSession?.();
					messageEventEmitter.emit({
						refreshEnquiryList: true,
						refreshSessionList: true
					});
				}
			})
			.catch((e) => {
				if (e.message === FETCH_ERRORS.ABORT) return;
				if (e.message === FETCH_ERRORS.EMPTY) {
					// An accepted case can leave this colleague's authorized lookup.
					// Reload through the existing access-aware session boundary.
					reloadActiveSession?.();
					messageEventEmitter.emit({
						refreshEnquiryList: true,
						refreshSessionList: true
					});
					return;
				}
				if (e.message === FETCH_ERRORS.FORBIDDEN) {
					setOverlayItem(enquiryTakenByOtherConsultantOverlayItem);
				}
			});
	}, [
		activeSession.item.id,
		activeSession.isEnquiry,
		reloadActiveSession,
		enquiryTakenByOtherConsultantOverlayItem
	]);

	const [startWatcher, stopWatcher, isWatcherRunning] = useWatcher(
		updateActiveSession,
		3000
	);

	// Only an open enquiry can be taken over meanwhile; a rejected case has
	// nothing left to watch for.
	const watchesEnquiry = activeSession.isEnquiry;
	useEffect(() => {
		if (!isWatcherRunning && !overlayItem && watchesEnquiry) {
			startWatcher();
		}

		return () => {
			if (isWatcherRunning) {
				stopWatcher();
			}
			if (abortController.current) {
				abortController.current.abort();
				abortController.current = null;
			}
		};
	}, [
		isWatcherRunning,
		overlayItem,
		watchesEnquiry,
		startWatcher,
		stopWatcher
	]);

	const isLiveChatEnquiry = getModality(activeSession) === Modality.LIVE_CHAT;

	const handleButtonClick = (sessionId: any) => {
		if (
			isRequestInProgress ||
			requestPending.current ||
			showRejectionConfirmation ||
			liveChatToEnd
		) {
			return null;
		}
		requestPending.current = true;
		setIsRequestInProgress(true);

		if (!isLiveChatEnquiry) {
			accept(sessionId);
			return null;
		}

		/* One live chat per counsellor (product owner, 3 Dec 2026): a running
		   one is ended first, and only after the counsellor confirms. A failed
		   lookup does not block the accept: the server decides the queue. */
		fetchRunningLiveChat(userData?.userId, sessionId)
			.catch(() => null)
			.then((running) => {
				if (!mounted.current) return;
				if (!running) {
					accept(sessionId);
					return;
				}
				requestPending.current = false;
				setIsRequestInProgress(false);
				setLiveChatToEnd(running);
			});
		return null;
	};

	/**
	 * Accept first, then end the running chat (code review, Dec 2026): if a
	 * colleague took the guest meanwhile, the counsellor keeps the chat they
	 * had. If the old chat cannot be ended, the leave dialog asks again.
	 */
	const endRunningLiveChatAndAccept = (sessionId: number) => {
		if (!liveChatToEnd || requestPending.current) return;
		const running = liveChatToEnd;
		setLiveChatToEnd(null);
		requestPending.current = true;
		setIsRequestInProgress(true);
		accept(sessionId, () => {
			apiFinishAnonymousConversation(running.sessionId)
				.catch((error: unknown) => {
					// Already finished (by the guest, or elsewhere): the goal.
					if (
						error instanceof Error &&
						error.message === FETCH_ERRORS.CONFLICT
					) {
						return;
					}
					throw error;
				})
				.then(
					() => {
						markLiveChatEnded(running.sessionId);
						messageEventEmitter.emit({
							refreshSessionList: true,
							sessionId: running.sessionId
						});
					},
					() =>
						askAboutRunningLiveChat({
							sessionId: running.sessionId,
							name: running.name
						})
				);
		});
	};

	const accept = (sessionId: any, afterAccepted?: () => void) => {
		// Live chats assign through the dedicated cross-tenant anonymous path;
		// registered enquiries keep the existing accept endpoint (#774).
		const acceptRequest = isLiveChatEnquiry
			? apiAcceptAnonymousEnquiry(sessionId)
			: apiEnquiryAcceptance(sessionId);

		acceptRequest
			.then(() => {
				afterAccepted?.();
				// The server attached the standing supervisor (if any) inside
				// the accept request. The conversation may stay mounted on
				// the same route, so tell its supervisor lookups (#2386).
				notifySessionSupervisorsChanged(sessionId);
				return fetchSessionRoutingAfterAccept(sessionId);
			})
			.then((routing) =>
				encryptRoom(setE2EEState, routing.roomRouteId).then(
					() => routing
				)
			)
			.then((routing) => {
				reloadActiveSession?.();
				setIsRequestInProgress(false);
				requestPending.current = false;
				redirectToAcceptedSession(routing);
			})
			.catch((error) => {
				setIsRequestInProgress(false);
				requestPending.current = false;
				const failure = getCounsellingDpaFailure(error);
				if (failure) {
					setOverlayItem({
						...enquiryTakenByOtherConsultantOverlayItem,
						headline: translate(`${failure.key}.title`),
						copy: translate(`${failure.key}.text`)
					});
				} else if (error instanceof Response && error.status === 409) {
					const isQueueConflict =
						error.headers.get('X-Reason') ===
						'LIVE_CHAT_QUEUE_NOT_FIRST';
					setOverlayItem(
						isQueueConflict
							? {
									...enquiryTakenByOtherConsultantOverlayItem,
									headline:
										'session.anonymous.queueNotFirst.headline',
									copy: 'session.anonymous.queueNotFirst.text'
								}
							: enquiryTakenByOtherConsultantOverlayItem
					);
				} else if (error.message === FETCH_ERRORS.CONFLICT) {
					setOverlayItem(enquiryTakenByOtherConsultantOverlayItem);
				} else {
					// Never leave the counsellor on a silently failed accept (#1799).
					console.error('Accepting the enquiry failed', error);
					setOverlayItem({
						...enquiryTakenByOtherConsultantOverlayItem,
						headline: translate('error.statusCodes.500.headline'),
						copy: 'error.statusCodes.500.description'
					});
				}
			});
	};

	const handleOverlayAction = (buttonFunction: string) => {
		switch (buttonFunction) {
			case OVERLAY_FUNCTIONS.CLOSE:
				setOverlayItem(null);
				navigate(
					`/sessions/consultant/sessionPreview${getSessionListTab()}`
				);
				break;
			default:
			// Should never be executed as `handleOverlayAction` is only called
			// with a non-null `overlayItem`
		}
	};

	const buttonItem: ButtonItem = {
		label: translate(btnLabel),
		type: BUTTON_TYPES.PRIMARY
	};

	const showBar = Boolean(
		activeSession.isEnquiry || secondaryAction || canReject
	);
	// Dev test 2 Dec 2026: after a reload the floating recovery notice lay
	// over "Anfrage annehmen". It rests above this bar, as above a composer.
	const barRef = useRef<HTMLDivElement>(null);
	useBottomBarClearance(barRef, showBar);

	return (
		<>
			{showBar && (
				<div
					ref={barRef}
					className={`session__acceptance messageItem${secondaryAction ? ' session__acceptance--withTeamAction' : ''}`}
				>
					{(activeSession.isEnquiry || canReject) && (
						<div className="session__decisionActions">
							{activeSession.isEnquiry && (
								<Button
									item={buttonItem}
									disabled={
										isRequestInProgress ||
										showRejectionConfirmation
									}
									buttonHandle={() =>
										handleButtonClick(activeSession.item.id)
									}
									// The button itself, not the wrapper: the team action beside
									// it must not count as a click on "accept" for a tour.
									tourTarget="enquiry-accept-button"
								/>
							)}
							{canReject && (
								<Button
									className="session__declineAction"
									ariaHasPopup="dialog"
									item={{
										label: 'enquiry.rejection.action',
										type: BUTTON_TYPES.LINK
									}}
									disabled={
										isRequestInProgress ||
										showRejectionConfirmation
									}
									buttonHandle={() => {
										openedFor.current = {
											context: contextKey,
											auth: authIdentity(),
											epoch: operationEpoch.current
										};
										setRejectionError('');
										setRejectionRetryable(true);
										setShowRejectionConfirmation(true);
									}}
								/>
							)}
						</div>
					)}
					{secondaryAction}
				</div>
			)}
			{showRejectionConfirmation && (
				<M3Dialog
					title={translate('enquiry.rejection.confirmTitle')}
					description={translate('enquiry.rejection.description')}
					closeLabel={translate('app.close')}
					onClose={() => {
						if (!requestPending.current)
							setShowRejectionConfirmation(false);
					}}
					closable={!isRequestInProgress}
					actions={[
						{
							label: translate('enquiry.rejection.cancel'),
							onClick: () => setShowRejectionConfirmation(false),
							disabled: isRequestInProgress
						},
						{
							label: translate('enquiry.rejection.confirm'),
							onClick: confirmRejection,
							primary: true,
							disabled:
								isRequestInProgress || !canConfirmRejection
						}
					]}
				>
					{isRequestInProgress && (
						<p role="status">
							{translate('enquiry.rejection.inProgress')}
						</p>
					)}
					{rejectionError && <p role="alert">{rejectionError}</p>}
				</M3Dialog>
			)}

			{liveChatToEnd && (
				<M3Dialog
					title={translate('liveChat.oneAtATime.title')}
					description={translate('liveChat.oneAtATime.description', {
						name: liveChatToEnd.name
					})}
					closeLabel={translate('app.close')}
					onClose={() => {
						if (!requestPending.current) setLiveChatToEnd(null);
					}}
					closable={!isRequestInProgress}
					actions={[
						{
							label: translate('liveChat.oneAtATime.cancel'),
							onClick: () => setLiveChatToEnd(null),
							disabled: isRequestInProgress
						},
						{
							label: translate('liveChat.oneAtATime.confirm'),
							onClick: () =>
								endRunningLiveChatAndAccept(
									activeSession.item.id
								),
							primary: true,
							disabled: isRequestInProgress
						}
					]}
				></M3Dialog>
			)}
			{requestOverlayVisible && (
				<Overlay item={requestOverlay} name={OVERLAY_REQUEST} />
			)}
			{e2eeOverlayVisible && (
				<Overlay item={e2eeOverlay} name={OVERLAY_E2EE} />
			)}
			{overlayItem && (
				<Overlay
					item={overlayItem}
					handleOverlay={handleOverlayAction}
				/>
			)}
		</>
	);
};
