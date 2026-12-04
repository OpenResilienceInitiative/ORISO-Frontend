import {
	ListItemInterface,
	STATUS_ACTIVE
} from '../../globalState/interfaces/SessionsDataInterface';
import { getModality, Modality } from './getModality';
import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from './sessionHelpers';

/**
 * One live chat per counsellor at a time (product owner, 3 Dec 2026, after
 * the Staging demo): accepting the next guest ends the running chat, and
 * leaving a running chat asks what should happen to it.
 */
export interface RunningLiveChat {
	sessionId: number;
	name: string;
	roomId?: string;
}

export const findRunningLiveChat = (
	sessions: ReadonlyArray<ListItemInterface | null> | undefined,
	consultantId: string | undefined,
	excludeSessionId?: number
): RunningLiveChat | null => {
	if (!sessions?.length || !consultantId) return null;
	const running = sessions
		.filter(
			(raw): raw is ListItemInterface =>
				Boolean(raw?.session) &&
				!raw.chat &&
				Number(raw.session.status) === STATUS_ACTIVE &&
				String(raw.consultant?.id ?? '') === String(consultantId) &&
				raw.session.id !== excludeSessionId &&
				getModality(raw) === Modality.LIVE_CHAT
		)
		.sort((a, b) => b.session.id - a.session.id);
	const latest = running[0];
	if (!latest) return null;
	return {
		sessionId: latest.session.id,
		name: liveChatGuestName(latest.user),
		roomId: latest.session.matrixRoomId
	};
};

/** The name a counsellor knows the guest by: chosen name, else user name. */
export interface LiveChatGuestNames {
	username?: string;
	displayName?: string;
}

export const liveChatGuestName = (
	user: LiveChatGuestNames | null | undefined
): string => user?.displayName?.trim() || user?.username || '';

/** Enough rows for every running conversation of one counsellor. */
const RUNNING_LOOKUP_COUNT = 100;

/**
 * Looks the running live chat up on the server, not in the list on screen:
 * the counsellor may be on the enquiry list, where their own chats are not
 * loaded. An empty list (204) means none is running.
 */
export const fetchRunningLiveChat = async (
	consultantId: string | undefined,
	excludeSessionId?: number
): Promise<RunningLiveChat | null> => {
	try {
		const { sessions } = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			offset: 0,
			count: RUNNING_LOOKUP_COUNT
		});
		return findRunningLiveChat(sessions, consultantId, excludeSessionId);
	} catch (error) {
		if (error instanceof Error && error.message === 'EMPTY') return null;
		throw error;
	}
};
