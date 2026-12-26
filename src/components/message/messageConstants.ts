import {
	parseDeclineReplyPayload,
	type DeclineReply
} from '../call/declineReply/declineReply';
import { askerNameOf } from '../../utils/askerHandle';
import {
	FurtherCounsellingNotice,
	parseFurtherCounsellingNotice
} from '../furtherCounselling/furtherCounsellingNotices';
import {
	ConsultantRenamedNotice,
	parseConsultantRenamedNotice
} from './consultantRenamedNotice';
import {
	parseSupervisorReplacedNotice,
	SupervisorReplacedNotice
} from './supervisorReplacedNotice';
import {
	type AppointmentNotice,
	parseAppointmentNoticePayload
} from './appointmentNotice';
import {
	DirectInvitationRenewedNotice,
	parseDirectInvitationRenewedNotice
} from './directInvitationRenewedNotice';
import {
	parseSupervisionActiveNotice,
	SupervisionActiveNotice
} from './supervisionActiveNotice';

export const SUPERVISOR_FEEDBACK_PREFIX = '[SUPERVISOR_FEEDBACK]';
export const SYSTEM_NOTIFICATION_PREFIX = '[SYSTEM_NOTIFICATION]';
export const SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED = 'INQUIRY_ACCEPTED';
export const SYSTEM_NOTIFICATION_USER_LEFT_CHAT = 'USER_LEFT_CHAT';
export const SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED =
	'CASE_HANDOVER_GRANTED';
/**
 * T49: the supervision side room's frontend-built notice
 * (`buildSupervisionTimeline`). Routes onto the Carimat organism in
 * `MessageItemComponent` — the same card as the main chat's Erstantwort.
 */
export const SYSTEM_NOTIFICATION_SUPERVISION_NOTICE = 'SUPERVISION_NOTICE';
export const VISIBLE_TO_PREFIX = '[VISIBLE_TO:';
const PREFIX_SUFFIX = ']';

// ADR-017 hard cut: `[THREAD:…]` is no longer a thread-identity carrier —
// thread membership lives solely in the native `m.thread` relation. The only
// remnant is a cosmetic strip (in parseMessagePrefixes) so leftover pre-dev
// prefix events don't render the raw token; it produces no thread semantics.
const LEGACY_THREAD_PREFIX = '[THREAD:';

export const buildVisibleToPrefix = (recipientIds: string[]) =>
	`${VISIBLE_TO_PREFIX}${recipientIds.join(',')}${PREFIX_SUFFIX}`;

/** Immutable facts carried by a persisted grant, never reconstructed from current policy. */
export interface HandoverGrantMetadata {
	requestId: number;
	clientConsent: 'OPT_IN' | 'OPT_OUT' | 'NONE';
	accessType: 'CO_ACCESS' | 'TAKEOVER';
}

/** Initial acceptance is not an enquiry greeting or a later handover grant. */
export interface InquiryAcceptanceMetadata {
	sessionId: number;
	acceptedAt: string;
}
const parseInquiryAcceptanceMetadata = (
	value: unknown
): InquiryAcceptanceMetadata | null => {
	if (!value || typeof value !== 'object') return null;
	const metadata = value as InquiryAcceptanceMetadata;
	if (
		!Number.isSafeInteger(metadata.sessionId) ||
		metadata.sessionId <= 0 ||
		typeof metadata.acceptedAt !== 'string' ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(
			metadata.acceptedAt
		)
	)
		return null;
	const timestamp = Date.parse(metadata.acceptedAt);
	if (
		!Number.isFinite(timestamp) ||
		new Date(timestamp).toISOString().slice(0, 19) !==
			metadata.acceptedAt.slice(0, 19)
	)
		return null;
	return { sessionId: metadata.sessionId, acceptedAt: metadata.acceptedAt };
};

const parseHandoverGrantMetadata = (
	value: unknown
): HandoverGrantMetadata | null => {
	if (!value || typeof value !== 'object') return null;
	const metadata = value as HandoverGrantMetadata;
	return Number.isSafeInteger(metadata.requestId) &&
		metadata.requestId > 0 &&
		['OPT_IN', 'OPT_OUT', 'NONE'].includes(metadata.clientConsent) &&
		['CO_ACCESS', 'TAKEOVER'].includes(metadata.accessType)
		? {
				requestId: metadata.requestId,
				clientConsent: metadata.clientConsent,
				accessType: metadata.accessType
			}
		: null;
};

/** Who ended a chat, as USER_LEFT_CHAT carries it (ORISO-Frontend#1838). */
export type ChatEndedBy = 'CONSULTANT' | 'ADVICE_SEEKER';

const toChatEndedBy = (value: unknown): ChatEndedBy | null =>
	value === 'CONSULTANT' || value === 'ADVICE_SEEKER' ? value : null;

/**
 * The words for "the chat ended", seen from the viewer's side. Older events
 * do not say who ended them: the counsellor keeps the historical "User has
 * left the chat", the advice seeker reads the neutral line.
 */
export const chatEndedTextKey = (
	endedBy: ChatEndedBy | null,
	viewerIsConsultant: boolean
): string => {
	if (endedBy === (viewerIsConsultant ? 'CONSULTANT' : 'ADVICE_SEEKER')) {
		return 'message.youEndedChat';
	}
	if (endedBy === 'ADVICE_SEEKER') return 'message.userLeftChat';
	if (endedBy === 'CONSULTANT') return 'message.consultantLeftChat';
	return viewerIsConsultant ? 'message.userLeftChat' : 'message.chatEnded';
};

/**
 * The advice seeker of the session a notice is shown in, as the session list
 * knows them (`SessionUserInterface`). Structural, so this module stays free
 * of the session store.
 */
export type LeftChatSessionAsker = {
	username?: string | null;
	displayName?: string | null;
	deleted?: boolean;
	temporaryAccount?: { deleted?: boolean } | null;
};

/**
 * The name for "{name} has left the chat", or '' for the role wording.
 *
 * Any room member can post a `[SYSTEM_NOTIFICATION]` body, so the notice's
 * `username` is never shown as such: it only says WHICH person left, and is
 * accepted when it is the session's own advice seeker. That person is then
 * named as the rest of the session names them (alias first, then the
 * username), and not at all once their account or guest account is deleted
 * (the header reads "Guest (deleted)" then).
 */
export const leftChatAskerName = (
	noticeUsername: string | null | undefined,
	asker: LeftChatSessionAsker | null | undefined
): string => {
	if (!asker || asker.deleted === true || asker.temporaryAccount?.deleted)
		return '';
	const named = askerNameOf(noticeUsername);
	if (!named || named !== askerNameOf(asker.username)) return '';
	return askerNameOf(asker.displayName) || named;
};

/**
 * The "chat ended" line in words. Where the counsellor would read the role
 * ("User has left the chat"), the session's advice seeker the notice names is
 * shown by name instead (FE#2346: no placeholder where a person is meant).
 * Without the session's asker, for a handle or for anyone else, the role
 * wording stays.
 */
export const chatEndedText = (
	translate: (key: string, values?: { name: string }) => string,
	endedBy: ChatEndedBy | null,
	viewerIsConsultant: boolean,
	username?: string | null,
	asker?: LeftChatSessionAsker | null
): string => {
	const key = chatEndedTextKey(endedBy, viewerIsConsultant);
	const name =
		key === 'message.userLeftChat'
			? leftChatAskerName(username, asker)
			: '';
	return name
		? translate('message.personLeftChat', { name })
		: translate(key);
};

/** The side chat an intro notice belongs to (`sideChatIntroPreference`). */
export type SideChatIntroDismissKind = 'team' | 'supervision';

const toSideChatIntroDismissKind = (
	value: unknown
): SideChatIntroDismissKind | null =>
	value === 'team' || value === 'supervision' ? value : null;

export const parseMessagePrefixes = (message?: string | null) => {
	if (!message) {
		return {
			cleanedMessage: '',
			isSupervisorFeedback: false,
			isSystemNotification: false,
			systemNotificationTitle: '',
			systemNotificationDescription: '',
			systemNotificationType: null as string | null,
			systemNotificationUsername: '',
			systemNotificationEndedBy: null as ChatEndedBy | null,
			systemNotificationReasonLabel: '',
			systemNotificationExplanation: '',
			systemNotificationAcceptance:
				null as InquiryAcceptanceMetadata | null,
			systemNotificationHandoverGrant:
				null as HandoverGrantMetadata | null,
			systemNotificationFurtherCounselling:
				null as FurtherCounsellingNotice | null,
			systemNotificationConsultantRenamed:
				null as ConsultantRenamedNotice | null,
			systemNotificationSupervisorReplaced:
				null as SupervisorReplacedNotice | null,
			// SAFETY: types the empty-message default; null is a valid value of the field.
			systemNotificationSupervisionActive:
				null as SupervisionActiveNotice | null,
			systemNotificationDirectInvitationRenewed:
				null as DirectInvitationRenewedNotice | null,
			systemNotificationAppointment: null as AppointmentNotice | null,
			// SAFETY: types the empty-message default; null is a valid value of the field.
			systemNotificationDeclineReply: null as DeclineReply | null,
			systemNotificationHandBack: false,
			systemNotificationDismissKind:
				null as SideChatIntroDismissKind | null,
			visibleToUserIds: [] as string[]
		};
	}

	let cleanedMessage = message;
	let isSupervisorFeedback = false;
	let isSystemNotification = false;
	let systemNotificationTitle = '';
	let systemNotificationDescription = '';
	let systemNotificationDismissKind: SideChatIntroDismissKind | null = null;
	let systemNotificationType: string | null = null;
	let systemNotificationUsername = '';
	let systemNotificationEndedBy: ChatEndedBy | null = null;
	let systemNotificationReasonLabel = '';
	let systemNotificationExplanation = '';
	let systemNotificationAcceptance: InquiryAcceptanceMetadata | null = null;
	let systemNotificationHandoverGrant: HandoverGrantMetadata | null = null;
	let systemNotificationFurtherCounselling: FurtherCounsellingNotice | null =
		null;
	let systemNotificationConsultantRenamed: ConsultantRenamedNotice | null =
		null;
	let systemNotificationSupervisorReplaced: SupervisorReplacedNotice | null =
		null;
	let systemNotificationSupervisionActive: SupervisionActiveNotice | null =
		null;
	let systemNotificationDirectInvitationRenewed: DirectInvitationRenewedNotice | null =
		null;
	let systemNotificationAppointment: AppointmentNotice | null = null;
	let systemNotificationDeclineReply: DeclineReply | null = null;
	let systemNotificationHandBack = false;
	let visibleToUserIds: string[] = [];

	let keepParsingPrefixes = true;
	while (keepParsingPrefixes) {
		keepParsingPrefixes = false;

		// ADR-017: cosmetically strip a leading [THREAD:…] token from leftover
		// pre-dev events so the raw marker never shows. No thread semantics are
		// derived — the token is simply discarded.
		if (cleanedMessage.startsWith(LEGACY_THREAD_PREFIX)) {
			const endIndex = cleanedMessage.indexOf(PREFIX_SUFFIX);
			if (endIndex > LEGACY_THREAD_PREFIX.length) {
				cleanedMessage = cleanedMessage
					.substring(endIndex + 1)
					.trimStart();
				keepParsingPrefixes = true;
				continue;
			}
		}

		if (cleanedMessage.startsWith(VISIBLE_TO_PREFIX)) {
			const endIndex = cleanedMessage.indexOf(PREFIX_SUFFIX);
			if (endIndex > VISIBLE_TO_PREFIX.length) {
				const recipients = cleanedMessage
					.substring(VISIBLE_TO_PREFIX.length, endIndex)
					.split(',')
					.map((entry) => entry.trim())
					.filter(Boolean);
				visibleToUserIds = recipients;
				cleanedMessage = cleanedMessage
					.substring(endIndex + 1)
					.trimStart();
				keepParsingPrefixes = true;
				continue;
			}
		}

		if (
			!isSupervisorFeedback &&
			cleanedMessage.startsWith(SUPERVISOR_FEEDBACK_PREFIX)
		) {
			isSupervisorFeedback = true;
			cleanedMessage = cleanedMessage
				.substring(SUPERVISOR_FEEDBACK_PREFIX.length)
				.trimStart();
			keepParsingPrefixes = true;
			continue;
		}
	}

	if (cleanedMessage.startsWith(SYSTEM_NOTIFICATION_PREFIX)) {
		isSystemNotification = true;
		const payload = cleanedMessage
			.substring(SYSTEM_NOTIFICATION_PREFIX.length)
			.trimStart();
		try {
			const parsed = JSON.parse(payload) as {
				title?: string;
				description?: string;
				type?: string;
				username?: string;
				agencyName?: string;
				wording?: string;
				endedBy?: string;
				reasonLabel?: string;
				explanation?: string;
				handover?: unknown;
				acceptance?: unknown;
				handBack?: unknown;
			};
			systemNotificationType = parsed?.type?.trim() || null;
			systemNotificationUsername = parsed?.username?.trim() || '';
			// #2934: the case is back with a counsellor who had it before.
			systemNotificationHandBack = parsed?.handBack === true;
			systemNotificationEndedBy = toChatEndedBy(parsed?.endedBy);
			systemNotificationTitle = parsed?.title?.trim() || '';
			systemNotificationDescription = parsed?.description?.trim() || '';
			systemNotificationDismissKind = toSideChatIntroDismissKind(
				(parsed as { dismissKind?: unknown })?.dismissKind
			);
			systemNotificationReasonLabel = parsed?.reasonLabel?.trim() || '';
			systemNotificationExplanation = parsed?.explanation?.trim() || '';
			if (
				systemNotificationType === SYSTEM_NOTIFICATION_INQUIRY_ACCEPTED
			) {
				systemNotificationAcceptance = parseInquiryAcceptanceMetadata(
					parsed?.acceptance
				);
			}
			systemNotificationFurtherCounselling =
				parseFurtherCounsellingNotice(parsed);
			systemNotificationConsultantRenamed =
				parseConsultantRenamedNotice(parsed);
			systemNotificationSupervisorReplaced =
				parseSupervisorReplacedNotice(parsed);
			systemNotificationSupervisionActive =
				parseSupervisionActiveNotice(parsed);
			systemNotificationDirectInvitationRenewed =
				parseDirectInvitationRenewedNotice(parsed);
			systemNotificationAppointment =
				parseAppointmentNoticePayload(parsed);
			systemNotificationDeclineReply = parseDeclineReplyPayload(parsed);
			if (
				systemNotificationType ===
				SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED
			) {
				systemNotificationHandoverGrant = parseHandoverGrantMetadata(
					parsed?.handover
				);
			}
		} catch (_error) {
			const lines = payload
				.split('\n')
				.map((line) => line.trim())
				.filter(Boolean);
			systemNotificationTitle = lines[0] || '';
			systemNotificationDescription = lines.slice(1).join(' ');
		}
		cleanedMessage =
			systemNotificationDescription ||
			systemNotificationTitle ||
			// #2252: a "new link" notice previews as its link, never as JSON.
			systemNotificationDirectInvitationRenewed?.url ||
			payload;
	}

	return {
		cleanedMessage,
		isSupervisorFeedback,
		isSystemNotification,
		systemNotificationTitle,
		systemNotificationDescription,
		systemNotificationType,
		systemNotificationUsername,
		systemNotificationEndedBy,
		systemNotificationReasonLabel,
		systemNotificationExplanation,
		systemNotificationHandoverGrant,
		systemNotificationAcceptance,
		systemNotificationFurtherCounselling,
		systemNotificationConsultantRenamed,
		systemNotificationSupervisorReplaced,
		systemNotificationSupervisionActive,
		systemNotificationDirectInvitationRenewed,
		systemNotificationAppointment,
		systemNotificationDeclineReply,
		systemNotificationHandBack,
		systemNotificationDismissKind,
		visibleToUserIds
	};
};

/**
 * A takeover notice's stored text is frozen in the session's language and
 * register, so with the new counsellor's name the client words it itself
 * (#1844). Co-access keeps its stored text: it carries the granted duration.
 */
export const isClientWordedTakeover = (
	parsed: ReturnType<typeof parseMessagePrefixes>
): boolean =>
	parsed.systemNotificationType ===
		SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED &&
	parsed.systemNotificationHandoverGrant?.accessType !== 'CO_ACCESS' &&
	!parsed.systemNotificationHandBack &&
	Boolean(parsed.systemNotificationUsername);

/**
 * #2934, product owner 11 Dec: the case went back to a counsellor who had it
 * before. The client always words it ("Ihre Beratungsperson {Name} ist wieder
 * für Sie da."), with or without a public name; the stored text could be the
 * absence wording of the offer's reason.
 */
export const isClientWordedHandBack = (
	parsed: ReturnType<typeof parseMessagePrefixes>
): boolean =>
	parsed.systemNotificationType ===
		SYSTEM_NOTIFICATION_CASE_HANDOVER_GRANTED &&
	parsed.systemNotificationHandoverGrant?.accessType !== 'CO_ACCESS' &&
	parsed.systemNotificationHandBack;
