import {
	ListItemInterface,
	STATUS_FINISHED
} from '../../globalState/interfaces/SessionsDataInterface';
import { getModality, Modality } from '../session/getModality';

/**
 * A live chat the counsellor (or the asker) ended with "Chat beenden".
 *
 * The UserService puts finished sessions (status DONE) into the counsellor's
 * "Meine Gespräche" feed on purpose: a registered asker's finished case stays
 * readable. A finished live chat does not: the guest is gone, and the
 * "Chat beendet" notice makes it the newest row, so finished live chats
 * piled up on the first page, came back after "Chat beenden" removed them,
 * and pushed the running live chats off the page (Staging demo, Dec 2026).
 */
export const isFinishedLiveChat = (
	raw: ListItemInterface | null | undefined
): boolean =>
	Boolean(raw?.session) &&
	!raw?.chat &&
	Number(raw.session.status) === STATUS_FINISHED &&
	getModality(raw) === Modality.LIVE_CHAT;
