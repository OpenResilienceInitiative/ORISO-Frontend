import {
	useCallback,
	useContext,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
	NotificationsContext,
	SessionsDataContext,
	UPDATE_SESSIONS
} from '../../globalState';
import { useTranslation } from 'react-i18next';
import { getCounsellingDpaNotification } from '../../utils/counsellingDpaNotification';
import { getCounsellingDpaFailure } from '../../api/counsellingDpaFailure';
import { reportCentreLegalBlock } from '../../utils/centreLegalBlockPopUp';
import {
	apiCreateGroupChat,
	apiUpdateGroupChat,
	groupChatSettings
} from '../../api/apiGroupChatSettings';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';

/**
 * Shared submit path for both conversation formats. Creates the chat via
 * UserService, refreshes the session list and navigates back to the session
 * view. The caller builds the format-specific payload:
 * - internal chat: repetitive false, no repeatCount (a repeatCount would
 *   flip the modality heuristic in getModality to SELF_HELP)
 * - Gesprächskreis: series payload via buildGroupChatSeriesRequest
 *
 * Passing `groupChatId` in the submit options routes to apiUpdateGroupChat
 * (edit mode) instead of apiCreateGroupChat.
 */
interface SubmitOptions {
	onSuccess?: () => void;
	/** When set, the payload updates this existing chat instead of creating one. */
	groupChatId?: number;
	/**
	 * Called once the session list has been refreshed, with the Series id of
	 * the chat just saved (null when the refresh did not return it). Return
	 * `true` to stay on the screen — e.g. to show the share dialog (#1499) —
	 * and call `leave()` when done; otherwise the hook navigates as before.
	 */
	holdAfterSuccess?: (saved: {
		seriesId: number | null;
		/** Secret part of the invite link (ORISO-UserService#1237). */
		inviteToken?: string | null;
	}) => boolean;
}

const SESSION_VIEW_PATH = '/sessions/consultant/sessionView';

export const useCreateChatSubmit = () => {
	const navigate = useNavigate();
	const { dispatch } = useContext(SessionsDataContext);
	const notifications = useContext(NotificationsContext);
	const { t: translate } = useTranslation();
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [hasError, setHasError] = useState(false);
	// Synchronous guard against duplicate POST/PUTs: React state updates are
	// async, so a rapid second click can slip through the `isSubmitting` check
	// before the re-render. The ref flips immediately and is the source of
	// truth for the in-flight lock.
	const inFlightRef = useRef<AbortController | null>(null);
	useLayoutEffect(
		() => () => {
			inFlightRef.current?.abort();
			inFlightRef.current = null;
		},
		[]
	);

	const submit = useCallback(
		(
			payload: groupChatSettings,
			{ onSuccess, groupChatId, holdAfterSuccess }: SubmitOptions = {}
		) => {
			if (inFlightRef.current) {
				return;
			}
			const controller = new AbortController();
			inFlightRef.current = controller;
			const { signal } = controller;
			setIsSubmitting(true);
			setHasError(false);
			const request =
				groupChatId != null
					? apiUpdateGroupChat(groupChatId, payload)
					: apiCreateGroupChat(payload);
			request
				.then((response) => {
					if (signal.aborted) return;
					onSuccess?.();
					let seriesId: number | null = null;
					let inviteToken: string | null = null;
					return apiGetSessionRoomsByRoomIds(
						[response.matrixRoomId],
						signal
					)
						.then(({ sessions }) => {
							if (signal.aborted) return;
							dispatch({
								type: UPDATE_SESSIONS,
								sessions: sessions
							});
							const saved = sessions?.find(
								(session) =>
									session.chat?.matrixRoomId ===
									response.matrixRoomId
							);
							seriesId = saved?.chat?.id ?? null;
							inviteToken = saved?.chat?.inviteToken ?? null;
						})
						.catch(() => {
							// The chat was created — a failed list refresh must
							// not strand the user on the create screen.
						})
						.finally(() => {
							if (signal.aborted) return;
							if (holdAfterSuccess?.({ seriesId, inviteToken })) {
								return;
							}
							navigate(SESSION_VIEW_PATH);
						});
				})
				.catch((error) => {
					if (signal.aborted) return;
					if (
						reportCentreLegalBlock(
							getCounsellingDpaFailure(error),
							translate
						)
					)
						return;
					const notice = getCounsellingDpaNotification(
						error,
						translate
					);
					if (notice && notifications) {
						notifications.addNotification(notice);
						return;
					}
					setHasError(true);
				})
				.finally(() => {
					if (signal.aborted) return;
					inFlightRef.current = null;
					setIsSubmitting(false);
				});
		},
		[dispatch, navigate, notifications, translate]
	);

	return {
		submit,
		/** Leave the create screen after a held success (see holdAfterSuccess). */
		leave: () => navigate(SESSION_VIEW_PATH),
		isSubmitting,
		hasError,
		clearError: () => setHasError(false)
	};
};
