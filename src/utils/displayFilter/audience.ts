/**
 * W12 (Frank's Dev acceptance, 1 Dec 2026): Profile › Display filters showed
 * an advice seeker the counsellor's list kinds — creating chats, live chat,
 * internal group chats, supervision, the Anfragen list and timeline events
 * only counsellors receive ("Gelöschte:r Ratsuchende:r"). An advice seeker
 * gets the kinds that exist for advice seekers; a counsellor keeps all.
 */
import type { SessionKindId } from './sessions';
import {
	EVENT_CASES,
	type NotificationRole
} from '../notificationSettings/notificationChannelCapability';

/** List kinds of "Meine Gespräche" that only counsellors have. */
export const COUNSELLOR_ONLY_SESSION_KINDS: ReadonlySet<SessionKindId> =
	new Set<SessionKindId>([
		'create',
		'liveChat',
		'internalGroup',
		'supervision'
	]);

/**
 * Timeline event types an advice seeker can receive, read from the existing
 * recipient table (`EVENT_CASES`). An event type the table does not know is
 * kept: hiding it could hide something the advice seeker does get.
 */
const typesFor = (role: NotificationRole): ReadonlySet<string> =>
	new Set(
		EVENT_CASES.filter((eventCase) =>
			eventCase.recipients.includes(role)
		).map((eventCase) => eventCase.eventType)
	);
const ASKER_EVENT_TYPES = typesFor('asker');
const KNOWN_RECIPIENT_TYPES: ReadonlySet<string> = new Set(
	EVENT_CASES.map((eventCase) => eventCase.eventType)
);

export const isSessionKindForAsker = (kind: SessionKindId): boolean =>
	!COUNSELLOR_ONLY_SESSION_KINDS.has(kind);

export const isEventTypeForAsker = (type: string): boolean =>
	!KNOWN_RECIPIENT_TYPES.has(type) || ASKER_EVENT_TYPES.has(type);
