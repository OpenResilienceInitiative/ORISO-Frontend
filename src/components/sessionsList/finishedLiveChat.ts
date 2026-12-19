import {
	ListItemInterface,
	STATUS_ACTIVE,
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

/**
 * An open live chat nobody may write into any more (Frank, 11 Dec 2026):
 * ended with "Chat beenden" (status 3), archived (status 4), or restored from
 * the archive, which the UserService brings back as ended (status 3). It
 * stays readable; its supervision and team side rooms stay writable.
 */
export const isReadOnlyLiveChat = (
	raw: ModalityInput | null | undefined
): boolean => {
	if (!raw || isListRow(raw) || raw.isGroup || !raw.item) return false;
	return (
		isReadOnlyLiveChatStatus(raw.item.status) &&
		getModality(raw) === Modality.LIVE_CHAT
	);
};

/**
 * An open live chat that is running (status 2): the only one the "chat
 * ended" notice can still end before the session is fetched again
 * (`LiveChatEndNoticeScope`). Not a waiting, ended, archived or rejected one.
 */
export const isRunningLiveChat = (
	raw: ModalityInput | null | undefined
): boolean => {
	if (!raw || isListRow(raw) || raw.isGroup || !raw.item) return false;
	return (
		Number(raw.item.status) === STATUS_ACTIVE &&
		getModality(raw) === Modality.LIVE_CHAT
	);
};

/** The statuses in which a live chat is read-only: ended (3) or archived (4). */
export const isReadOnlyLiveChatStatus = (
	status: number | string | null | undefined
): boolean => {
	const value = Number(status);
	return value === STATUS_FINISHED || value === STATUS_ARCHIVED;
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
