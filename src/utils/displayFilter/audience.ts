/**
 * W12 (Frank's Dev acceptance, 1 Dec 2026): Profile › Display filters showed
 * an advice seeker the counsellor's list kinds — creating chats, live chat,
 * internal group chats, supervision, the Anfragen list and timeline events
 * only counsellors receive ("Gelöschte:r Ratsuchende:r"). An advice seeker
 * gets the kinds that exist for advice seekers; a counsellor keeps all.
 */
import type { SessionKindId } from './sessions';

/** List kinds of "Meine Gespräche" that only counsellors have. */
export const COUNSELLOR_ONLY_SESSION_KINDS: ReadonlySet<SessionKindId> =
	new Set<SessionKindId>([
		'create',
		'liveChat',
		'internalGroup',
		'supervision'
	]);

/**
 * Timeline events that are only ever sent to counsellors (or Beratungsstelle
 * admins). The advice seeker's handover events — the consent request and
 * the granted access — stay: they reach the advice seeker.
 */
export const COUNSELLOR_ONLY_EVENT_TYPES: ReadonlySet<string> = new Set([
	'request.new',
	'waiting_room.client.joined',
	'team.discussion.new',
	'handover.requested',
	'handover.partial',
	'handover.all_confirmed',
	'handover.auto_confirmed',
	'handover.denied',
	'case.handover.consent.declined',
	'case.handover.offer.received',
	'case.handover.offer.sent',
	'case.handover.offer.declined',
	'case.handover.offer.withdrawn',
	'call.knock.requested',
	'direct_invitation.renewal_requested',
	'service.notice.planned',
	'session.asker_deleted'
]);

export const isSessionKindForAsker = (kind: SessionKindId): boolean =>
	!COUNSELLOR_ONLY_SESSION_KINDS.has(kind);

export const isEventTypeForAsker = (type: string): boolean =>
	!COUNSELLOR_ONLY_EVENT_TYPES.has(type);
