import {
	ListItemInterface,
	STATUS_ACTIVE
} from '../../globalState/interfaces/SessionsDataInterface';
import { getModality, Modality } from './getModality';
import { apiGetConsultantSessionList } from '../../api/apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from './sessionHelpers';

/**
 * A counsellor may run several live chats at once (Frank, 24 Dec 2026, #3039;
 * the limit of one from 3 Dec 2026 is gone). `RunningLiveChatsBar` keeps all
 * of them in sight, so none is forgotten.
 */
export interface RunningLiveChat {
	sessionId: number;
	name: string;
	roomId?: string;
}

/** The counsellor's own accepted live chats, the newest first. */
export const findRunningLiveChats = (
	sessions: ReadonlyArray<ListItemInterface | null> | undefined,
	consultantId: string | undefined
): RunningLiveChat[] => {
	if (!sessions?.length || !consultantId) return [];
	return sessions
		.filter(
			(raw): raw is ListItemInterface =>
				Boolean(raw?.session) &&
				!raw.chat &&
				Number(raw.session.status) === STATUS_ACTIVE &&
				String(raw.consultant?.id ?? '') === String(consultantId) &&
				getModality(raw) === Modality.LIVE_CHAT
		)
		.sort((a, b) => b.session.id - a.session.id)
		.map((raw) => ({
			sessionId: raw.session.id,
			name: liveChatGuestName(raw.user),
			roomId: raw.session.matrixRoomId
		}));
};

/** The name a counsellor knows the guest by: chosen name, else user name. */
export interface LiveChatGuestNames {
	username?: string;
	displayName?: string;
}

export const liveChatGuestName = (
	user: LiveChatGuestNames | null | undefined
): string => user?.displayName?.trim() || user?.username || '';

/**
 * Far more rows than one counsellor has: a forgotten chat has no new messages
 * and therefore sits at the end of the list, which must not cut it off.
 */
const RUNNING_LOOKUP_COUNT = 10_000;

/**
 * Looks the running live chats up on the server, not in the list on screen:
 * that one is paged and filtered, and the enquiry list holds none of them. An
 * empty list (204) means none is running.
 */
export const fetchRunningLiveChats = async (
	consultantId: string | undefined
): Promise<RunningLiveChat[]> => {
	try {
		const { sessions } = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			offset: 0,
			count: RUNNING_LOOKUP_COUNT
		});
		return findRunningLiveChats(sessions, consultantId);
	} catch (error) {
		if (error instanceof Error && error.message === 'EMPTY') return [];
		throw error;
	}
};
