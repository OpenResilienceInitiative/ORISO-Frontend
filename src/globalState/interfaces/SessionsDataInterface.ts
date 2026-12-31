import { VideoCallMessageDTO } from '../../components/message/MessageItemComponent';
import { AgencyDataInterface } from './UserDataInterface';

export const SESSION_DATA_KEY_ENQUIRIES = 'enquiries';
export const SESSION_DATA_KEY_MY_SESSIONS = 'mySessions';

export type SessionDataKeyEnquiries = typeof SESSION_DATA_KEY_ENQUIRIES;
export type SessionDataKeyMySessions = typeof SESSION_DATA_KEY_MY_SESSIONS;

export type SessionDataKeys =
	| SessionDataKeyEnquiries
	| SessionDataKeyMySessions;

export type SessionsDataInterface = {
	[key in SessionDataKeys]?: ListItemInterface[];
};

export interface ListItemInterface {
	agency?: AgencyDataInterface;
	consultant?: SessionConsultantInterface;
	session?: SessionItemInterface;
	chat?: GroupChatItemInterface;
	user?: SessionUserInterface;
	language?: string;
	latestMessage?: string;
	/**
	 * Live-chat queue entries only (ORISO-UserService#1862): the waiting guest
	 * is asleep (no longer on the waiting page) and how long the place is held.
	 */
	queuePresence?: LiveChatQueuePresence;
	/**
	 * Waiting live chats only (#3138): why this counsellor cannot accept it
	 * right now, such as CENTRE_INACTIVE. Absent when they can.
	 */
	acceptBlockedReason?: string;
}

export interface LiveChatQueuePresence {
	asleep: boolean;
	secondsUntilRemoved: number;
}

export interface SessionConsultantInterface {
	consultantId: string;
	absent: boolean;
	absenceMessage: string;
	displayName?: string;
	username: string;
	firstName?: string;
	lastName?: string;
	id?: string;
	/**
	 * The counsellor's CHOSEN avatar (#1046/#1047) — the public face an advice
	 * seeker sees. Absent for counsellors who never chose; the deterministic
	 * animal is then rendered as before.
	 */
	avatarKind?: string | null;
	avatarId?: string | null;
}

export const STATUS_EMPTY = 0;
type statusEmpty = typeof STATUS_EMPTY;

export const STATUS_ENQUIRY = 1;
type statusEnquiry = typeof STATUS_ENQUIRY;

export const STATUS_ACTIVE = 2;
type statusActive = typeof STATUS_ACTIVE;

export const STATUS_FINISHED = 3;
type statusFinished = typeof STATUS_FINISHED;

export const STATUS_ARCHIVED = 4;
type statusArchived = typeof STATUS_ARCHIVED;

export const STATUS_REJECTED = 5;
type statusRejected = typeof STATUS_REJECTED;

export const REGISTRATION_TYPE_REGISTERED = 'REGISTERED';
type registrationTypeRegistered = typeof REGISTRATION_TYPE_REGISTERED;

export interface TopicSessionInterface {
	id: number;
	name: string;
	description: string;
}

export interface SessionItemInterface {
	conversationType?:
		| 'AGENCY_COUNSELLING'
		| 'LIVE_CHAT'
		| 'INTERNAL_GROUP'
		| 'SELF_HELP';
	/**
	 * FE#1952: medium of the counsellor direct link this conversation was
	 * opened through (`SessionDTO.directLinkMedium`); absent otherwise. Read
	 * it through `session/directLinkOrigin.ts`, never directly.
	 */
	directLinkMedium?: 'CHAT' | 'AUDIO' | 'VIDEO';
	/**
	 * #2170: the name of that direct link (`SessionDTO.directLinkName`); absent
	 * when it had none. The call of the conversation is called that, see
	 * `components/call/callRoomName.ts`.
	 */
	directLinkName?: string;
	/**
	 * FE#1870: the person registered through the agency link (`?aid=`),
	 * `SessionDTO.viaAgencyLink`. Only the channel, no personal data.
	 */
	viaAgencyLink?: boolean;
	agencyId: number;
	askerMatrixUserId: string;
	/** Matrix id of the assigned consultant (SessionDTO); absent on group chats. */
	consultantMatrixUserId?: string;
	attachment: UserService.Schemas.SessionAttachmentDTO;
	consultingType: number;
	matrixRoomId: string;
	id: number;
	e2eLastMessage: {
		t: string;
		msg: string;
	};
	lastMessage?: string;
	lastMessageType?: string;
	messageDate: number;
	createDate: string;
	/**
	 * Archive list only: when the server removes this live chat at the latest
	 * (ended or archived, ISO 8601). Absent for anything else.
	 */
	liveChatDeletionDate?: string;
	/**
	 * ORISO-Frontend#2974, ADR-049 D1: end of the read window after the advice
	 * seeker deleted this chat (ISO); null when no deletion is pending. Also a
	 * Gesprächskreis its owner deleted (ORISO-Frontend#2730).
	 */
	deletionDueAt?: string | null;
	/** ADR-049 D3: who asked for the pending deletion ("ADVICE_SEEKER"). */
	deletionRequestedBy?: 'ADVICE_SEEKER' | string | null;
	/**
	 * @deprecated Hard-coded to `true` by the backend since the Matrix-native
	 * refactor — carries no information. Derive unread state from the Matrix
	 * room via `utils/sessionUnread` (#1147) instead of reading this field.
	 */
	messagesRead: boolean;
	messageTime?: number;
	postcode: number;
	registrationType: registrationTypeRegistered;
	teamSession?: boolean;
	status:
		| statusEmpty
		| statusEnquiry
		| statusActive
		| statusFinished
		| statusArchived
		| statusRejected;
	videoCallMessageDTO: VideoCallMessageDTO;
	language?: string;
	topic: TopicSessionInterface;
	/** Selected topic id (SessionDTO); the topic object may be absent. */
	mainTopicId?: number;
	/**
	 * FE#1876, asker list only: this running chat is the newer of two on the
	 * same topic, so the asker may end it. Absent on older backends.
	 */
	isTopicDuplicate?: boolean;
	/**
	 * ADR-008 supervision marker. Supported backends provide it for assigned
	 * supervisors; consumers treat an undefined marker as not supervised.
	 * Ownership alone never implies supervision.
	 */
	supervision?: UserService.Schemas.SessionSupervisionDTO;
}

export interface GroupChatItemInterface {
	conversationType?:
		| 'AGENCY_COUNSELLING'
		| 'LIVE_CHAT'
		| 'INTERNAL_GROUP'
		| 'SELF_HELP';
	active: boolean;
	assignedAgencies: AgencyService.Schemas.AgencyResponseDTO[];
	attachment: UserService.Schemas.SessionAttachmentDTO;
	consultingType: number;
	duration: number;
	matrixRoomId: string;
	hintMessage: string;
	/**
	 * Secret part of the invite link (ORISO-UserService#1237). Only sent to
	 * counsellors who may see the group; absent for advice seekers.
	 */
	inviteToken?: string;
	sourceLanguage?: string;
	hintMessageTranslations?: Record<string, string>;
	groupChatRulesTranslations?: Record<string, string[]>;
	id: number;
	lastMessage: string;
	lastMessageType?: string;
	e2eLastMessage: {
		t: string;
		msg: string;
	};
	messageDate: number;
	/**
	 * @deprecated Hard-coded to `true` by the backend since the Matrix-native
	 * refactor — carries no information. Derive unread state from the Matrix
	 * room via `utils/sessionUnread` (#1147) instead of reading this field.
	 */
	messagesRead: boolean;
	moderators: string[];
	participants?: UserService.Schemas.GroupChatParticipantDTO[];
	repetitive: boolean;
	repeatCount?: number;
	currentOccurrenceIndex?: number;
	chatInterval?: UserService.Schemas.UserChatDTO['chatInterval'];
	modality?: UserService.Schemas.UserChatDTO['modality'];
	timezone?: string;
	startDate: string;
	startTime: string;
	startDateWithTime?: string;
	subscribed: boolean;
	topic: string;
	createdAt: string;
}

export interface SessionUserInterface {
	/** Read-only SessionMapper tombstone; retained session aliases may still exist. */
	deleted?: boolean;
	avatarId?: string | null;
	username: string;
	displayName?: string;
	sessionData: SessionUserDataInterface;
	/** A direct-link guest's temporary account (ORISO-UserService#1486); absent for normal users. */
	temporaryAccount?: TemporaryAccountState | null;
}

/** `TemporaryAccountDTO` of ORISO-UserService#1486. */
export interface TemporaryAccountState {
	medium?: 'CHAT' | 'AUDIO' | 'VIDEO';
	messageRetention:
		| 'ALWAYS_TEMPORARY'
		| 'GUEST_DECIDES'
		| 'ALWAYS_PERSISTENT';
	/** The guest's own answer under GUEST_DECIDES; `null` or absent while undecided. */
	keepMessages?: boolean | null;
	/** The effective outcome at deletion; undecided counts as `false`. */
	keepsMessages?: boolean;
	deleted?: boolean;
}

export interface SessionUserDataInterface {
	addictiveDrugs?: string;
	age?: number;
	gender?: number;
	relation?: number;
	state?: number;
}

export interface ListItemsResponseInterface {
	count: number;
	offset: number;
	sessions: ListItemInterface[];
	total: number;
}
