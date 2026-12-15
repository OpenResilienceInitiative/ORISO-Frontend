import { useCallback, useEffect, useRef, useState } from 'react';
import {
	apiGetSessionRoomBySessionId,
	apiGetSessionRoomsByRoomIds
} from '../api/apiGetSessionRooms';
import {
	REGISTRATION_TYPE_REGISTERED,
	STATUS_REJECTED,
	type ListItemInterface
} from '../globalState/interfaces';
import { buildExtendedSession, ExtendedSessionInterface } from '../globalState';
import { FETCH_ERRORS } from '../api';
import { chatTransportService } from '../services/chatTransportService';
import { hasUnreadLatestEvent, isRoomUnread } from '../utils/sessionUnread';
import { apiGetChatRoomById } from '../api/apiGetChatRoomById';
import { apiGetCaseHandoverCandidates } from '../api/apiCaseHandover';
import {
	getModality,
	getModalityIfKnown,
	Modality
} from '../components/session/getModality';
import { useForegroundRefresh } from './useForegroundRefresh';
import {
	isFeedEvent,
	messageEventEmitter
} from '../services/messageEventEmitter';
import type { ExactCounsellingRoom } from '../components/session/topicDuplicateRoomRoute';

const isRegisteredAgencyCounselling = (entry: ListItemInterface): boolean => {
	const session = entry.session;
	return (
		session?.registrationType === REGISTRATION_TYPE_REGISTERED &&
		// SessionMapper leaves modality null for some legacy rows but sends the team flag.
		(session.conversationType != null ||
			('isTeamSession' in session && session.isTeamSession === false)) &&
		getModalityIfKnown(entry) === Modality.AGENCY_COUNSELLING
	);
};

/** Same request, same object: a background refresh does not re-render callers. */
const answeredFor =
	(request: string) => (previous: { request: string } | null) =>
		previous?.request === request ? previous : { request };

export const useSession = (
	room: string | ExactCounsellingRoom | null,
	requestedSessionId?: number,
	requestedChatId?: number,
	reconcilePendingEnquiry = false,
	requireRejectedEnquiry = false
): {
	session: ExtendedSessionInterface;
	/** Settles when the explicit session reload has finished. */
	reload: () => Promise<void> | undefined;
	/** Refreshes metadata while preserving the session during temporary errors. */
	refresh: () => Promise<void>;
	read: () => void;
	ready: boolean;
	/**
	 * #2924: the finished lookup answered this request (room, session, chat).
	 * Until the effect for a new request has run, `session` and `ready` still
	 * describe the previous one.
	 */
	answersCurrentRequest: boolean;
} => {
	const exactCaseId = typeof room === 'object' ? room?.caseId : undefined;
	const rid = typeof room === 'object' ? (room?.roomId ?? null) : room;
	// A room-bound counselling action must never resolve through a numeric ID.
	const sessionId =
		exactCaseId === undefined ? requestedSessionId : undefined;
	const chatId = exactCaseId === undefined ? requestedChatId : undefined;
	// `ready` is "a lookup finished"; it keeps the request it finished for.
	const requestKey = `${rid}|${sessionId}|${chatId}|${exactCaseId}`;
	const [answered, setAnswered] = useState<{ request: string } | null>(null);
	const ready = answered !== null;
	const [session, setSession] = useState<ExtendedSessionInterface>(null);
	const repetitiveId = useRef(null);
	const abortController = useRef<AbortController>(null);
	const inFlight = useRef<{ controller: AbortController; pending: boolean }>(
		null
	);

	const loadCaseHandoverCandidateSession = useCallback(
		async (signal?: AbortSignal): Promise<boolean> => {
			if (sessionId === undefined || sessionId === null) {
				return false;
			}

			const { sessions } = await apiGetCaseHandoverCandidates({
				query: String(sessionId),
				count: 15,
				signal
			});
			const candidate = (sessions || []).find(
				(item) => item?.session?.id === sessionId
			);
			if (
				!candidate ||
				signal?.aborted ||
				abortController.current?.signal !== signal
			) {
				return false;
			}

			setSession(buildExtendedSession(candidate, rid));
			setAnswered(answeredFor(requestKey));
			return true;
		},
		[rid, sessionId, requestKey]
	);

	useEffect(() => {
		repetitiveId.current =
			getModality(session) === Modality.SELF_HELP
				? session.item.id
				: null;
	}, [session]);

	const loadSession = useCallback(
		(background = false): Promise<void> | undefined => {
			if (
				background &&
				inFlight.current?.controller === abortController.current &&
				!abortController.current?.signal.aborted &&
				inFlight.current
			) {
				inFlight.current.pending = true;
				return;
			}
			// console.log('🔍 useSession.loadSession CALLED:', { rid, sessionId, chatId });

			if (abortController.current) {
				// console.log('🔍 useSession: Aborting previous request');
				abortController.current.abort();
			}

			const controller = new AbortController();
			abortController.current = controller;
			const isCurrent = () =>
				!controller.signal.aborted &&
				abortController.current === controller;

			const request = { controller, pending: false };
			inFlight.current = request;
			let promise;
			const isExactChat = chatId !== undefined && chatId !== null;

			if (
				!rid &&
				(sessionId === undefined || sessionId === null) &&
				(chatId === undefined || chatId === null)
			) {
				// console.log('⚠️ useSession: No rid, sessionId, or chatId provided - returning early');
				return;
			}

			if (isExactChat) {
				// console.log('🔍 useSession: Loading by chatId:', chatId);
				promise = apiGetChatRoomById(chatId, controller.signal);
			} else if (rid) {
				const signal = controller.signal;
				promise = apiGetSessionRoomsByRoomIds([rid], signal).catch(
					(error) => {
						// A colleague may retain session access after it leaves their room list.
						if (
							error.message === FETCH_ERRORS.EMPTY &&
							sessionId != null
						) {
							return apiGetSessionRoomBySessionId(
								sessionId,
								signal
							);
						}
						throw error;
					}
				);
			} else if (sessionId !== undefined && sessionId !== null) {
				// console.log('🔍 useSession: Loading by sessionId:', sessionId);
				const response = apiGetSessionRoomBySessionId(
					sessionId,
					controller.signal
				);
				promise = requireRejectedEnquiry
					? response.then(({ sessions }) => {
							// The numeric endpoint can return a group with the same ID.
							const rejectedEnquiry = sessions.find(
								({ session, chat }) =>
									!chat &&
									session?.id === sessionId &&
									session?.status === STATUS_REJECTED
							);
							if (!rejectedEnquiry)
								throw new Error(FETCH_ERRORS.EMPTY);
							return { sessions: [rejectedEnquiry] };
						})
					: response;
			}

			if (exactCaseId !== undefined) {
				promise = promise
					.catch(() => ({ sessions: [] }))
					.then((response) => {
						const sessions = response?.sessions;
						const entry =
							Array.isArray(sessions) && sessions.length === 1
								? sessions[0]
								: null;
						if (
							entry &&
							!entry.chat &&
							entry.session?.id === exactCaseId &&
							entry.session.matrixRoomId === rid &&
							isRegisteredAgencyCounselling(entry)
						) {
							return response;
						}
						if (isCurrent()) setSession(null);
						return { sessions: [] };
					});
			}

			return promise
				.then(async ({ sessions: [activeSession] }) => {
					if (!isCurrent()) return;
					if (isExactChat && activeSession?.chat?.id !== chatId) {
						setSession(null);
					} else if (activeSession) {
						const extendedSession = buildExtendedSession(
							activeSession,
							rid
						);
						setSession(extendedSession);
					} else if (!background) {
						if (
							sessionId !== undefined &&
							sessionId !== null &&
							(await loadCaseHandoverCandidateSession(
								controller.signal
							).catch(() => false))
						) {
							return;
						}
					}
					if (isCurrent()) setAnswered(answeredFor(requestKey));
				})
				.catch(async (e) => {
					if (!isCurrent() || e.message === FETCH_ERRORS.ABORT) {
						return;
					}

					if (requireRejectedEnquiry) {
						setSession(null);
						setAnswered(answeredFor(requestKey));
						return;
					}

					if (background) {
						// A temporary outage must not erase the visible conversation.
						if (e.message === FETCH_ERRORS.FORBIDDEN) {
							setSession(null);
						}
						return;
					}

					if (!isExactChat && repetitiveId.current) {
						return apiGetChatRoomById(
							repetitiveId.current,
							controller.signal
						)
							.then(({ sessions: [session] }) => {
								if (!isCurrent()) return;
								setSession(buildExtendedSession(session, rid));
								setAnswered(answeredFor(requestKey));
							})
							.catch((error) => {
								// #2924 review: a failed fallback still answers,
								// so `ready` does not wait for ever.
								if (
									!isCurrent() ||
									error?.message === FETCH_ERRORS.ABORT
								) {
									return;
								}
								setSession(null);
								setAnswered(answeredFor(requestKey));
							});
					}
					if (
						!isExactChat &&
						sessionId !== undefined &&
						sessionId !== null &&
						(await loadCaseHandoverCandidateSession(
							controller.signal
						).catch(() => false))
					) {
						return;
					}
					if (!isCurrent()) return;
					// console.log('❌ useSession: Setting session to null');
					setSession(null);
					setAnswered(answeredFor(requestKey));
				})
				.finally(() => {
					if (inFlight.current === request) inFlight.current = null;
					if (
						isCurrent() &&
						request.pending &&
						document.visibilityState !== 'hidden'
					) {
						void loadSession(true);
					}
				});
		},
		[
			rid,
			sessionId,
			chatId,
			loadCaseHandoverCandidateSession,
			requireRejectedEnquiry,
			exactCaseId,
			requestKey
		]
	);

	const reconcileEnquiry = Boolean(
		reconcilePendingEnquiry &&
			session?.isEnquiry &&
			getModality(session) === Modality.AGENCY_COUNSELLING
	);
	useForegroundRefresh(reconcileEnquiry, () => {
		void loadSession(true);
	});

	const roomId = session?.item?.matrixRoomId;
	const activeSessionId = session?.item?.id;
	useEffect(() => {
		if (!reconcileEnquiry) return;
		const reconcile = (
			event: Parameters<typeof messageEventEmitter.emit>[0]
		) => {
			if (document.visibilityState === 'hidden') return;
			if (
				(event.roomId &&
					(event.roomId === roomId || event.roomId === rid)) ||
				(event.sessionId != null &&
					event.sessionId === activeSessionId) ||
				(event.changedSessionId != null &&
					event.changedSessionId === activeSessionId) ||
				event.refreshSessionList ||
				event.refreshEnquiryList
			) {
				void loadSession(true);
			}
		};
		messageEventEmitter.on(reconcile);
		return () => messageEventEmitter.off(reconcile);
	}, [activeSessionId, loadSession, reconcileEnquiry, rid, roomId]);

	// #2934: the counsellor of an open case can change (handover). The feed
	// names that session; reload it so the header and names follow the owner.
	// In-app actions (reclaim, accept) refresh the session themselves.
	useEffect(() => {
		if (reconcileEnquiry || activeSessionId == null) return;
		const reloadOnChange = (
			event: Parameters<typeof messageEventEmitter.emit>[0]
		) => {
			if (
				isFeedEvent(event) &&
				event.changedSessionId === activeSessionId
			) {
				void loadSession(true);
			}
		};
		messageEventEmitter.on(reloadOnChange);
		return () => messageEventEmitter.off(reloadOnChange);
	}, [activeSessionId, loadSession, reconcileEnquiry]);

	const readSession = useCallback(() => {
		if (!session) {
			return;
		}

		// Matrix read receipt on the latest room event. Read state is derived
		// from the Matrix client (#1147) — the DTO's `messagesRead` is a
		// hard-coded constant and must not gate the receipt. Sessions without
		// a Matrix room cannot publish a receipt and are a safe no-op.
		const { matrixRoomId } = chatTransportService.resolveSession(session);
		// FE#1802: `hasUnreadLatestEvent` also covers an encrypted message
		// whose unread count is only computed after decryption.
		if (
			matrixRoomId &&
			(isRoomUnread(matrixRoomId) || hasUnreadLatestEvent(matrixRoomId))
		) {
			chatTransportService.markRoomAsRead(matrixRoomId).catch(() => {});
		}
	}, [session]);

	useEffect(() => {
		loadSession();

		return () => {
			setAnswered(null);
			setSession(null);
			if (abortController.current) {
				abortController.current.abort();
				abortController.current = null;
			}
		};
	}, [loadSession]);

	// Promise callbacks may supply a value; public reload always means an explicit reload.
	// The load is handed back so a caller can wait for it (the closing animation
	// of the embedded group join keeps the screen covered until it is done).
	const reload = useCallback(() => loadSession(), [loadSession]);
	const refresh = useCallback(async () => {
		await loadSession(true);
	}, [loadSession]);
	return {
		session,
		ready,
		answersCurrentRequest: answered?.request === requestKey,
		reload,
		refresh,
		read: readSession
	};
};
