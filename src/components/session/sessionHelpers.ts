import {
	GroupChatItemInterface,
	ListItemInterface,
	SessionItemInterface,
	STATUS_ARCHIVED,
	STATUS_EMPTY,
	STATUS_ENQUIRY
} from '../../globalState/interfaces';

import { TEAM_ARCHIVED_MESSAGE_TYPE } from '../message/teamArchivedNotice';
import { MessageItem } from '../message/MessageItemComponent';
import {
	formatToDDMMYYYY,
	getChatMessageDateDivider,
	type PrettyDate
} from '../../utils/dateHelpers';
import { getCurrentMatrixUserId } from '../../utils/matrixSession';
import { decodeUsername } from '../../utils/encryptionHelpers';
import {
	SYSTEM_NOTIFICATION_SUPERVISION_NOTICE,
	parseMessagePrefixes,
	SYSTEM_NOTIFICATION_USER_LEFT_CHAT
} from '../message/messageConstants';

export enum SESSION_LIST_TYPES {
	ENQUIRY = 'ENQUIRY',
	MY_SESSION = 'MY_SESSION'
}

export const CHAT_TYPE_GROUP_CHAT = 'chat';
export const CHAT_TYPE_SINGLE_CHAT = 'session';

export type ChatTypes =
	| typeof CHAT_TYPE_GROUP_CHAT
	| typeof CHAT_TYPE_SINGLE_CHAT;

export const SESSION_TYPE_ENQUIRY = 'enquiry';
export const SESSION_TYPE_ARCHIVED = 'archived';
export const SESSION_TYPE_GROUP = 'group';
export const SESSION_TYPE_SESSION = 'session';
export const SESSION_TYPE_UNKNOWN = 'unknown';

export type SESSION_TYPES =
	| typeof SESSION_TYPE_ENQUIRY
	| typeof SESSION_TYPE_ARCHIVED
	| typeof SESSION_TYPE_GROUP
	| typeof SESSION_TYPE_SESSION
	| typeof SESSION_TYPE_UNKNOWN;

export const getSessionType = (
	session: ListItemInterface,
	uid: string
): SESSION_TYPES => {
	const chatItem = getChatItemForSession(session);
	switch (!isGroupChat(chatItem) && chatItem.status) {
		case STATUS_ENQUIRY:
		case STATUS_EMPTY:
			return SESSION_TYPE_ENQUIRY;
		case STATUS_ARCHIVED:
			return SESSION_TYPE_ARCHIVED;
	}

	if (isGroupChat(chatItem)) {
		return SESSION_TYPE_GROUP;
	}

	return SESSION_TYPE_SESSION;
};

export const getChatTypeForListItem = (
	listItem?: ListItemInterface
): ChatTypes =>
	listItem && listItem.chat ? CHAT_TYPE_GROUP_CHAT : CHAT_TYPE_SINGLE_CHAT;

export const isSessionChat = (
	chatItem: SessionItemInterface | GroupChatItemInterface
): chatItem is SessionItemInterface => {
	return chatItem && 'askerMatrixUserId' in chatItem;
};

export const isGroupChat = (
	chatItem: SessionItemInterface | GroupChatItemInterface
): chatItem is GroupChatItemInterface => {
	return (chatItem as GroupChatItemInterface) && 'moderators' in chatItem;
};

export const getChatItemForSession = (
	sessionItem?: ListItemInterface
): GroupChatItemInterface | SessionItemInterface | null => {
	if (!sessionItem) {
		return null;
	}
	const chatType = getChatTypeForListItem(sessionItem);
	if (chatType === CHAT_TYPE_GROUP_CHAT) {
		return sessionItem[chatType] as GroupChatItemInterface;
	}
	return sessionItem[chatType] as SessionItemInterface;
};

export const SESSION_LIST_TAB_ARCHIVE = 'archive';

export type SESSION_LIST_TAB = typeof SESSION_LIST_TAB_ARCHIVE;

export const getViewPathForType = (type: SESSION_LIST_TYPES) => {
	if (type === SESSION_LIST_TYPES.ENQUIRY) {
		return 'sessionPreview';
	} else if (type === SESSION_LIST_TYPES.MY_SESSION) {
		return 'sessionView';
	}
};

// The newest call wins: an older animation still heading for the height it
// started with would otherwise drag the view back up after a later jump.
let latestScrollRun = 0;

export const scrollToEnd = (timeout: number, animation: boolean = false) => {
	setTimeout(() => {
		const run = ++latestScrollRun;
		const container = document.querySelector('#session-scroll-container');
		const currentHeight = container ? container.scrollHeight : 0;
		const PADDING = 200;
		if (animation) {
			const startTop = container ? container.scrollTop : 0;
			let delta = 0;
			const distance = currentHeight + PADDING - startTop;
			const steps = distance / 20;

			const fpsInterval = 1000 / 60;
			let next = Date.now();
			const loop = () => {
				if (run !== latestScrollRun) {
					return;
				}
				const now = Date.now();
				if (now - next > fpsInterval) {
					next = now - ((now - next) % fpsInterval);
					delta += steps;
					if (container) {
						container.scrollTo(0, startTop + delta);
					}
				}
				if (delta < distance) {
					requestAnimationFrame(loop);
				}
			};
			loop();
		} else if (container) {
			container.scrollTo(0, currentHeight + PADDING);
		}
	}, timeout);
};

const findLastVideoCallIndex = (messagesData) =>
	messagesData.findLastIndex(
		(message) =>
			message?.alias?.messageType === 'VIDEOCALL' &&
			(!message?.alias?.videoCallMessageDTO ||
				message?.alias?.videoCallMessageDTO?.eventType !==
					'IGNORED_CALL')
	);

/**
 * ADR-008: merge the client-room timeline with the supervision side-room
 * timeline into a single ordered stream. Messages are formatted Matrix events
 * ({ _id, ts, ... }). Deduped by event id (`_id`) and sorted ascending by
 * timestamp so asides interleave with client messages in chronological order.
 */
export const mergeMatrixMessages = (
	clientMessages: any[],
	supervisionMessages: any[]
): any[] => {
	const byId = new Map<string, any>();
	[...(clientMessages || []), ...(supervisionMessages || [])].forEach(
		(message) => {
			if (message && message._id != null && !byId.has(message._id)) {
				byId.set(message._id, message);
			}
		}
	);

	return Array.from(byId.values()).sort((a, b) => {
		const aTs = new Date(a?.ts ?? 0).getTime();
		const bTs = new Date(b?.ts ?? 0).getTime();
		return aTs - bTs;
	});
};

export const prepareMessages = (messagesData): MessageItem[] => {
	let lastDate = '';
	let userLeftChatShown = false;
	const lastVideoCallIndex = findLastVideoCallIndex(messagesData);

	return [...messagesData]
		.map((message, i) => {
			const date = new Date(message.ts).getTime();
			const dateFormated = formatToDDMMYYYY(date);
			let lastDateStr = { str: '', date: null };

			if (lastDate !== dateFormated) {
				lastDate = dateFormated;
				// Explicit dates → localized long form ("7. Juli 2026"); relative → message.today etc.
				lastDateStr = getChatMessageDateDivider(date / 1000);
			}

			return {
				_id: message._id,
				message: message.msg,
				messageDate: lastDateStr,
				messageTime: date.toString(),
				username: message.u.username,
				displayName: selectDisplayName(message.u),
				userId: message.u._id,
				isNotRead: message.unread,
				alias: message.alias,
				attachments: message.attachments,
				file: message.file,
				t: message.t,
				rid: message.rid,
				isVideoActive: i === lastVideoCallIndex,
				callLifecycle: message.callLifecycle,
				// Relations foundation (#435): relations survive the mapping.
				replyToEventId: message.replyToEventId || null,
				threadRootEventId: message.threadRootEventId || null,
				// ADR-022: answered passages survive the mapping too.
				...(message.passageReplies
					? { passageReplies: message.passageReplies }
					: {}),
				isEdited: !!message.isEdited,
				// P1 v2.0.21 (FE#2926): "Weitergeleitet" survives the mapping.
				forwarded: message.forwarded ?? null,
				...(message.forwardOriginEventId !== undefined && {
					forwardOriginEventId: message.forwardOriginEventId
				}),
				isNotice: Boolean(message.isNotice),
				isLocked: Boolean(message.isLocked),
				...(message.undecryptableReason
					? { undecryptableReason: message.undecryptableReason }
					: {}),
				// #2494 *9: "Schwärzung aufgehoben" notice.
				...(message.blurRemoved
					? { blurRemoved: message.blurRemoved }
					: {})
			};
		})
		.filter((item) => {
			const parsed = parseMessagePrefixes(item.message);
			if (
				parsed.systemNotificationType ===
				SYSTEM_NOTIFICATION_USER_LEFT_CHAT
			) {
				if (userLeftChatShown) {
					return false;
				}
				userLeftChatShown = true;
			}
			return true;
		});
};

/** Timeline id of the frontend-rendered T7 supervision notice. */
export const SUPERVISION_SYSTEM_NOTICE_ID = '$supervision-system-notice';

export interface SupervisionNoticeInput {
	/** Matrix id of the supervision side room. */
	roomId: string;
	/** Localized notice title ("Supervision"). */
	title: string;
	/** Localized notice body ("Supervision durch … ist aktiv …"). */
	description: string;
	askerMatrixUserId?: string;
	/**
	 * Which side chat the notice introduces. Set → the notice carries a
	 * "Nicht mehr einblenden" button (`sideChatIntroPreference`).
	 */
	dismissKind?: 'team' | 'supervision';
	/**
	 * The counsellor chose "Nicht mehr einblenden": no notice, the room
	 * starts with its first message and that message keeps its day pill.
	 */
	dismissed?: boolean;
}

/**
 * T7: the supervision side room opens with the system notice "Supervision
 * durch {name} ist aktiv …" as its first item — frontend-rendered, never
 * counted as unread. Pure so the empty-room case (a freshly assigned
 * standing supervisor, nobody has written yet) is testable without the
 * whole `SessionItemComponent`.
 */
export const buildSupervisionTimeline = (
	messages: MessageItem[] | null | undefined,
	notice: SupervisionNoticeInput
): MessageItem[] => {
	const list = messages || [];
	if (notice.dismissed) {
		return list;
	}
	const [first, ...rest] = list;
	const emptyDate: PrettyDate = { str: '', date: null };
	// Every field is set explicitly (no cast): the notice used to clone
	// `list[0]`, which left `messageDate` undefined on an empty room and
	// crashed the timeline for counsellor and supervisor alike.
	const item: MessageItem = {
		_id: SUPERVISION_SYSTEM_NOTICE_ID,
		rid: notice.roomId,
		userId: '@system:oriso',
		username: 'system',
		displayName: 'system',
		askerMatrixUserId: notice.askerMatrixUserId,
		// The day pill moves onto the notice; the first real message gives
		// it up so the same day is not drawn twice in a row.
		messageDate: first?.messageDate ?? emptyDate,
		messageTime: first?.messageTime || String(Date.now()),
		isNotRead: false,
		t: null,
		// T49: `type` picks the Carimat organism in `MessageItemComponent`
		// (name = title, subtitle "Systembenachrichtigung", no kebab) — the
		// generic system-notification chrome never renders this notice.
		message: `[SYSTEM_NOTIFICATION]${JSON.stringify({
			type: SYSTEM_NOTIFICATION_SUPERVISION_NOTICE,
			title: notice.title,
			description: notice.description,
			...(notice.dismissKind ? { dismissKind: notice.dismissKind } : {})
		})}`,
		threadRootEventId: null,
		replyToEventId: null
	};
	return first
		? [item, { ...first, messageDate: emptyDate }, ...rest]
		: [item];
};

/** Timeline id of the frontend-rendered "team room archived" notice. */
export const TEAM_ARCHIVED_NOTICE_ID = '$team-archived-notice';

export interface TeamArchivedNoticeInput {
	/** Matrix id of the team room. */
	roomId: string;
	/** Server archive timestamp (`TeamDiscussion.archiveDate`). */
	archiveDate?: string | null;
	askerMatrixUserId?: string;
}

/**
 * Frank (01.12.): once the enquiry is accepted and the team room archived
 * (ADR-016), the room ends with a platform notice saying so — the chat's
 * info card (`TEAM_ARCHIVED_MESSAGE_TYPE` → `ChatSystemMessageCard`),
 * frontend-rendered, never counted as unread. Placed at the end at the
 * archive time: it is the last thing that happened in the room.
 */
export const appendTeamArchivedNotice = (
	messages: MessageItem[],
	notice: TeamArchivedNoticeInput
): MessageItem[] => {
	const last = messages[messages.length - 1];
	const archivedAt = notice.archiveDate
		? new Date(notice.archiveDate).getTime()
		: Number.NaN;
	const lastAt = Number(last?.messageTime);
	// Ordering only: without an archive date the notice sorts after the last
	// message, but its date stays unknown (`teamArchiveDate: null`).
	const messageTime = Number.isFinite(archivedAt)
		? archivedAt
		: Number.isFinite(lastAt)
			? lastAt + 1
			: Date.now();
	const item: MessageItem = {
		_id: TEAM_ARCHIVED_NOTICE_ID,
		rid: notice.roomId,
		userId: '@system:oriso',
		username: 'system',
		displayName: 'system',
		askerMatrixUserId: notice.askerMatrixUserId,
		messageDate: { str: '', date: null },
		messageTime: String(messageTime),
		isNotRead: false,
		t: TEAM_ARCHIVED_MESSAGE_TYPE,
		teamArchiveDate: Number.isFinite(archivedAt)
			? notice.archiveDate
			: null,
		message: '',
		threadRootEventId: null,
		replyToEventId: null
	};
	return [...messages, item];
};

export const selectDisplayName = (userObject) => {
	if (`${userObject.username}`.toLowerCase() === 'system')
		return userObject.username;
	if (userObject.name === null) return userObject.username;
	if (userObject.name !== null) return decodeUsername(userObject.name);

	return userObject.username;
};

export const isMyMessage = (id: string): boolean =>
	id === getCurrentMatrixUserId();

export const isUserModerator = ({ chatItem, matrixUserId }) =>
	isGroupChat(chatItem) &&
	chatItem.moderators &&
	chatItem.moderators.includes(matrixUserId);
