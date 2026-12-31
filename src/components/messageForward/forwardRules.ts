import type {
	GroupChatItemInterface,
	ListItemInterface
} from '../../globalState/interfaces/SessionsDataInterface';
import { resolveConversationAgencyId } from '../../utils/conversationFeatureSettings';

/**
 * Who may forward what, and where to (P1 v2.0.21, decided by Frank on
 * 11 Dec 2026 on FE#2926):
 *
 * - Only counsellors forward.
 * - Only from an internal group chat (team, Interna, colleagues), and only
 *   into another internal group chat the counsellor is a member of — the
 *   colleague chat and team rooms. Never into a supervision room (Frank,
 *   12 Dec 2026: it always belongs to exactly one case).
 * - A message from a conversation with an advice seeker never leaves its
 *   case: 1:1 counselling, live chat, self-help and event groups offer no
 *   forwarding at all. The team and supervision side rooms of a case are
 *   separate panels that never wire it.
 *
 * Fail-closed: only a group chat the backend stamped `INTERNAL_GROUP`
 * (ADR-006) counts. A missing or unknown type, a legacy team session, a
 * list item that also carries a session, or anything that names an advice
 * seeker is treated as a case — the modality fallback heuristic is not
 * trusted here.
 */

const INTERNAL_GROUP = 'INTERNAL_GROUP';

interface ConversationChat {
	conversationType?: string | null;
	askerMatrixUserId?: string | null;
	askerUserName?: string | null;
}

/** The open conversation as `ActiveSessionContext` holds it. */
export interface ForwardConversation {
	isGroup?: boolean;
	item?: ConversationChat | null;
	user?: { username?: string | null } | null;
}

export interface ForwardViewer {
	isConsultant: boolean;
}

const isInternalChat = (
	chat: ConversationChat | null | undefined,
	user: { username?: string | null } | null | undefined
): boolean =>
	chat?.conversationType === INTERNAL_GROUP &&
	!chat.askerMatrixUserId &&
	!chat.askerUserName &&
	!user?.username;

export const canForwardFromConversation = (
	conversation: ForwardConversation | undefined | null,
	viewer: ForwardViewer
): boolean =>
	viewer.isConsultant &&
	Boolean(conversation?.isGroup) &&
	isInternalChat(conversation?.item, conversation?.user);

export interface ForwardTarget {
	roomId: string;
	name: string;
	/** The Beratungsstelle whose settings apply there; unset when unknown. */
	agencyId?: number;
}

const isJoinedActiveChat = (chat: GroupChatItemInterface): boolean =>
	chat.subscribed === true && chat.active !== false;

/*
 * Frank, 12 Dec 2026: supervision rooms are never a target, because a
 * supervision room always belongs to exactly one case (ADR-008). Targets are
 * the colleague chat and team rooms only. A list entry tied to a case — it
 * carries a session, or a supervision marker — is therefore never offered,
 * whatever its type says.
 */
const isTiedToACase = (item: ListItemInterface): boolean =>
	Boolean(item.session) || Boolean(item.chat && 'supervision' in item.chat);

/**
 * The internal group chats a forward may go to, sorted by name: stamped
 * `INTERNAL_GROUP`, joined by the counsellor, active, not the source room.
 */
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
			isTiedToACase(item) ||
			roomId === sourceRoomId ||
			seen.has(roomId) ||
			!isJoinedActiveChat(chat) ||
			!isInternalChat(chat, item.user)
		) {
			return;
		}
		seen.add(roomId);
		const agencyId = resolveConversationAgencyId(chat);
		const target: ForwardTarget = { roomId, name: chat.topic || roomId };
		if (agencyId !== undefined) target.agencyId = agencyId;
		targets.push(target);
	});
	return targets.sort((a, b) => a.name.localeCompare(b.name, 'de'));
};
