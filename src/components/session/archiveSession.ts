import { apiPutArchive } from '../../api';
import { FETCH_ERRORS } from '../../api/fetchData';
import type { ExtendedSessionInterface } from '../../globalState';
import { isReadOnlyLiveChat } from '../sessionsList/finishedLiveChat';
import { getModality, Modality } from './getModality';
import { markLiveChatEnded } from './liveChatLeave';

const isLiveChat = (session: ExtendedSessionInterface): boolean =>
	getModality(session) === Modality.LIVE_CHAT;

/**
 * Archiving a running live chat also ends it for the guest, for good
 * (ADR-044 decision 7), so both menus ask first (#3099).
 */
export const endsChatForGuest = (session: ExtendedSessionInterface): boolean =>
	isLiveChat(session) && !isReadOnlyLiveChat(session);

/**
 * Archive a conversation. A live chat the guest ended in the same moment
 * answers 409: it is over and in the archive by itself, so that counts as done,
 * as in `finishLiveChat`. Every other refusal stays visible.
 */
export const archiveSession = async (
	session: ExtendedSessionInterface
): Promise<void> => {
	const { id } = session.item;
	try {
		await apiPutArchive(id);
	} catch (error) {
		const isOver =
			isLiveChat(session) &&
			error instanceof Error &&
			error.message === FETCH_ERRORS.CONFLICT;
		if (!isOver) throw error;
	}
	// Nothing is left to ask about when the counsellor leaves it.
	if (isLiveChat(session)) markLiveChatEnded(id);
};
