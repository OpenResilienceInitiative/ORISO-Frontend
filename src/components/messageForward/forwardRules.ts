import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import {
	getModalityIfKnown,
	Modality,
	type ModalityInput
} from '../session/getModality';

/**
 * Who may forward what, and where to (P1 v2.0.21, decided by Frank on
 * 11 Dec 2026 on FE#2926):
 *
 * - Only counsellors forward.
 * - Only from an internal group chat (team, Interna, colleagues), and only
 *   into another internal group chat.
 * - A message from a conversation with an advice seeker never leaves its
 *   case: 1:1 counselling, live chat, self-help and event groups, and the
 *   team and supervision side rooms of a case offer no forwarding at all.
 *
 * Fail-closed: anything that is not positively an internal group chat
 * (unknown or future types, a missing type, a legacy team session, an item
 * that names an advice seeker) is treated as a case.
 */

type ActiveConversation = ModalityInput & {
	isGroup?: boolean;
	item?: {
		askerMatrixUserId?: string | null;
		askerUserName?: string | null;
	} | null;
	user?: { username?: string | null } | null;
};

export interface ForwardViewer {
	isConsultant: boolean;
	/** The open timeline is a case's team or supervision side room. */
	isCaseSideRoom?: boolean;
}

const namesAnAdviceSeeker = (conversation: ActiveConversation): boolean =>
	Boolean(
		conversation.item?.askerMatrixUserId ||
			conversation.item?.askerUserName ||
			conversation.user?.username
	);

const isInternalGroupChat = (
	conversation: ActiveConversation | undefined | null
): boolean =>
	!!conversation &&
	getModalityIfKnown(conversation) === Modality.INTERNAL_GROUP &&
	!namesAnAdviceSeeker(conversation);

export const canForwardFromConversation = (
	conversation: ActiveConversation | undefined | null,
	viewer: ForwardViewer
): boolean =>
	viewer.isConsultant &&
	!viewer.isCaseSideRoom &&
	Boolean(conversation?.isGroup) &&
	isInternalGroupChat(conversation);

export interface ForwardTarget {
	roomId: string;
	name: string;
}

/** The internal group chats a forward may go to, sorted by name. */
export const forwardTargetsFrom = (
	items: ReadonlyArray<ListItemInterface> | null | undefined,
	sourceRoomId: string | null | undefined
): ForwardTarget[] => {
	const seen = new Set<string>();
	const targets: ForwardTarget[] = [];
	(items ?? []).forEach((item) => {
		const chat = item?.chat;
		const roomId = chat?.matrixRoomId;
		if (
			!chat ||
			!roomId ||
			roomId === sourceRoomId ||
			seen.has(roomId) ||
			!isInternalGroupChat({ chat, user: item.user, isGroup: true })
		) {
			return;
		}
		seen.add(roomId);
		targets.push({ roomId, name: chat.topic || roomId });
	});
	return targets.sort((a, b) => a.name.localeCompare(b.name, 'de'));
};
