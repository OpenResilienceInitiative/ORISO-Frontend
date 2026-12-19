import {
	ListItemInterface,
	STATUS_ARCHIVED,
	STATUS_FINISHED
} from '../../globalState/interfaces/SessionsDataInterface';
import {
	getModality,
	Modality,
	type ModalityInput
} from '../session/getModality';

/**
 * A live chat the counsellor (or the asker) ended with "Chat beenden".
 *
 * The UserService puts finished sessions (status DONE) into the counsellor's
 * "Meine Gespräche" feed on purpose: a registered asker's finished case stays
 * readable. A finished live chat does not: the guest is gone, and the
 * "Chat beendet" notice makes it the newest row, so finished live chats
 * piled up on the first page, came back after "Chat beenden" removed them,
 * and pushed the running live chats off the page (Staging demo, Dec 2026).
 * It is in the counsellor's archive by itself, read-only, until its clean-up.
 *
 * Takes a list row or an open session (the room header's menu).
 */
export const isFinishedLiveChat = (
	raw: ModalityInput | null | undefined
): boolean => {
	if (!raw) return false;
	if (!isListRow(raw))
		return (
			!raw.isGroup &&
			Number(raw.item?.status) === STATUS_FINISHED &&
			getModality(raw) === Modality.LIVE_CHAT
		);
	return isFinishedLiveChatRow(raw);
};

/** An open session carries `item`; a list row carries `session` or `chat`. */
const isListRow = (raw: ModalityInput): raw is ListItemInterface =>
	!('item' in raw);

const isFinishedLiveChatRow = (
	raw: ListItemInterface | null | undefined
): boolean =>
	Boolean(raw?.session) &&
	!raw?.chat &&
	Number(raw.session.status) === STATUS_FINISHED &&
	getModality(raw) === Modality.LIVE_CHAT;

/**
 * Whether a live chat's status says it is over. Archiving a live chat ends
 * it, and an ended live chat a counsellor accepted goes straight to the
 * archive (product owner, Dec 2026; ORISO-UserService "ends in archive"):
 * DONE and IN_ARCHIVE both mean over. Only for a session known to be a live
 * chat; a registered case in the archive is not over.
 */
export const isLiveChatOverStatus = (
	status: number | string | null | undefined
): boolean =>
	Number(status) === STATUS_FINISHED || Number(status) === STATUS_ARCHIVED;
