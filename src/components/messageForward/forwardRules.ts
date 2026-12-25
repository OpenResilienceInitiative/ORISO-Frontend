import type {
	GroupChatItemInterface,
	ListItemInterface
} from '../../globalState/interfaces/SessionsDataInterface';
import { isGroupChatSystemUser } from '../../utils/systemMatrixUsers';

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
 * list item that also carries a case's session, or anything that names an
 * advice seeker is treated as a case — the modality fallback heuristic is
 * not trusted here.
 *
 * Every internal chat has a technical session behind it, owned by
 * `group-chat-system-<tenant>` (UserService `CreateChatFacade`). That owner
 * is no advice seeker and that session is no case (FE#3071).
 */

const INTERNAL_GROUP = 'INTERNAL_GROUP';

interface ConversationChat {
	matrixRoomId?: string;
	conversationType?: string | null;
	askerMatrixUserId?: string | null;
	askerUserName?: string | null;
}

/** The open conversation as `ActiveSessionContext` holds it. */
export interface ForwardConversation {
	isGroup?: boolean;
	item?: ConversationChat | null;
	user?: { username?: string | null } | null;
	/** The session the open group chat is linked to, if any. */
	linkedSession?: ListItemInterface['session'];
}

export interface ForwardViewer {
	isConsultant: boolean;
}

/** Somebody is named, and it is not the technical owner of group chats. */
const namesAPerson = (userId: string | null | undefined): boolean =>
	Boolean(userId) && !isGroupChatSystemUser(userId);

const isInternalChat = (
	chat: ConversationChat | null | undefined,
	user: { username?: string | null } | null | undefined
): boolean =>
	chat?.conversationType === INTERNAL_GROUP &&
	!namesAPerson(chat.askerMatrixUserId) &&
	!namesAPerson(chat.askerUserName) &&
	!namesAPerson(user?.username);

export interface ForwardTarget {
	roomId: string;
	name: string;
}

const isJoinedActiveChat = (chat: GroupChatItemInterface): boolean =>
	chat.subscribed === true && chat.active !== false;

/**
 * The technical session behind an internal chat: same room, stamped
 * internal, owned by the group-chat account, and supervised by nobody. The
 * backend adds an empty supervision marker to every registered session, so
 * only a filled one counts.
 */
const isTechnicalSessionOf = (
	chat: ConversationChat | null | undefined,
	{
		session,
		user
	}: {
		session?: ListItemInterface['session'];
		user?: { username?: string | null } | null;
	}
): boolean =>
	session?.conversationType === INTERNAL_GROUP &&
	session.matrixRoomId === chat?.matrixRoomId &&
	isGroupChatSystemUser(user?.username) &&
	!namesAPerson(session.askerMatrixUserId) &&
	!session.supervision?.supervisedByMe &&
	!session.supervision?.supervisorConsultantIds?.length &&
	!session.supervision?.sideRoomId;

/*
 * A linked session must be the chat's own technical one: a supervised or
 * foreign session makes the chat part of a case, as a source too.
 */
export const canForwardFromConversation = (
	conversation: ForwardConversation | undefined | null,
	viewer: ForwardViewer
): boolean =>
	viewer.isConsultant &&
	Boolean(conversation?.isGroup) &&
	isInternalChat(conversation?.item, conversation?.user) &&
	(!conversation?.linkedSession ||
		isTechnicalSessionOf(conversation.item, {
			session: conversation.linkedSession,
			user: conversation.user
		}));

/*
 * Frank, 12 Dec 2026: supervision rooms are never a target, because a
 * supervision room always belongs to exactly one case (ADR-008). Targets are
 * the colleague chat and team rooms only. A list entry tied to a case — it
 * carries a session other than the chat's own technical one, or a
 * supervision marker — is therefore never offered, whatever its type says.
 */
const isTiedToACase = (
	chat: GroupChatItemInterface,
	item: ListItemInterface
): boolean =>
	'supervision' in chat ||
	(Boolean(item.session) && !isTechnicalSessionOf(chat, item));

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
			isTiedToACase(chat, item) ||
			roomId === sourceRoomId ||
			seen.has(roomId) ||
			!isJoinedActiveChat(chat) ||
			!isInternalChat(chat, item.user)
		) {
			return;
		}
		seen.add(roomId);
		targets.push({ roomId, name: chat.topic || roomId });
	});
	return targets.sort((a, b) => a.name.localeCompare(b.name, 'de'));
};
