import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from './sessionHelpers';
import { firstAwakeLiveChatEnquiry } from '../sessionsList/liveChatQueuePresence';
import { getSessionNavigationPath } from '../sessionsListItem/sessionsListItemHelpers';
import { STATUS_EMPTY } from '../../globalState/interfaces/SessionsDataInterface';

const PREVIEW_PATH = '/sessions/consultant/sessionPreview';
const LIVE_CHAT_CHIP = '?chip=liveChat';

/** Same target as the rail's Live-Chat button: the queue with its chip. */
export const LIVE_CHAT_QUEUE_PATH = `${PREVIEW_PATH}${LIVE_CHAT_CHIP}`;

/** Enough of the queue to find the next awake guest. */
const QUEUE_LOOKUP_COUNT = 50;

/**
 * "Chat beenden und nächste Person annehmen" (Staging demo, Dec 2026): opens
 * the first guest who is awake, ready to accept. Sleeping guests keep their
 * place but are skipped. Nobody awake, or the queue cannot be read: the queue.
 * A counsellor who opened something else while the queue was read stays there.
 */
export const openNextAwakeLiveChat = async (
	navigate: (path: string) => void,
	currentLocation: () => string = () =>
		window.location.pathname + window.location.search
): Promise<void> => {
	const startedAt = currentLocation();
	const next = await apiGetConsultantSessionList({
		type: SESSION_LIST_TYPES.ENQUIRY,
		count: QUEUE_LOOKUP_COUNT
	})
		.then(({ sessions }) => firstAwakeLiveChatEnquiry(sessions ?? []))
		.catch(() => null);
	if (currentLocation() !== startedAt) return;
	const session = next?.session;
	if (!session?.id) {
		navigate(LIVE_CHAT_QUEUE_PATH);
		return;
	}
	navigate(
		getSessionNavigationPath({
			listPath: PREVIEW_PATH,
			sessionId: session.id,
			groupId: session.matrixRoomId,
			rid: session.matrixRoomId,
			isGroup: false,
			isAsker: false,
			isEmptyEnquiry: session.status === STATUS_EMPTY,
			isLiveChat: true,
			tabSuffix: LIVE_CHAT_CHIP
		})
	);
};
