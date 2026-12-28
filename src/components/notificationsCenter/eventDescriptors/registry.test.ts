/**
 * WP-06 Activity Timeline — unit coverage for the event-descriptor registry
 * (Slice 0a). Pure-logic vitest spec.
 *
 * Imports the pure registry modules directly (NOT the `./index` barrel, which
 * also re-exports `icons.tsx` → SVG React components that the vitest/vite
 * pipeline does not transform). The icon *components* are a thin presentational
 * lookup with a built-in fallback and are exercised when `NotificationsCenter`
 * renders; here we assert every descriptor references a declared icon id.
 *
 * Runs in CI via `npm run test:unit`. Supersedes the non-CI
 * `cypress/e2e/eventDescriptors.cy.ts` logic spec.
 */

import { describe, it, expect } from 'vite-plus/test';
import {
	EVENT_DESCRIPTORS,
	KNOWN_EVENT_TYPES,
	FALLBACK_DESCRIPTOR,
	getEventDescriptor,
	isKnownEventType,
	familyLabelKey
} from './registry';
import { renderEventStrings } from './renderEventStrings';
import { EventFamily, EventIconId } from './types';
import enCommon from '../../../resources/i18n/en/common.json';
import deCommon from '../../../resources/i18n/de/common.json';

const EXISTING_EMITTED_TYPES = [
	'inquiry.accepted',
	'message.new',
	'thread.reply.new',
	'supervisor.added',
	'supervisor.removed',
	'supervisor.assigned',
	'supervisor.replaced',
	'counselor.renamed'
];

const ALL_FAMILIES: EventFamily[] = [
	'requests',
	'messages',
	'drafts',
	'handover',
	'calls',
	'system',
	'appointments'
];

// The declared EventIconId union (mirrors types.ts). Descriptors may only point
// at one of these; the id→SVG mapping lives in icons.tsx with a fallback.
const KNOWN_ICON_IDS: EventIconId[] = [
	'requestNew',
	'requestAccepted',
	'requestDenied',
	'message',
	'threadReply',
	'draft',
	'handover',
	'handoverDenied',
	'callStarted',
	'callEnded',
	'callMissed',
	'callInvited',
	'supervisor',
	'rename',
	'appointment',
	'appointmentRequested',
	'appointmentScheduled',
	'appointmentCancelled',
	'appointmentBriefing',
	'waitingRoom',
	'teamDiscussion',
	'addon',
	'system'
];

// Expected action-target kind per seeded type (origin rule).
const EXPECTED_TARGET_KIND: Record<string, string> = {
	'inquiry.accepted': 'conversation',
	'message.new': 'conversation',
	'first_response.received': 'conversation',
	'conversation.finished': 'conversation',
	'thread.reply.new': 'conversation',
	'team.discussion.new': 'conversation',
	'supervisor.added': 'conversation',
	'supervisor.removed': 'conversation',
	'supervisor.assigned': 'conversation',
	'counselor.renamed': 'conversation',
	'supervisor.replaced': 'conversation',
	'topic_duplicate.started': 'conversation',
	'request.new': 'request',
	'draft.created': 'draft',
	'handover.requested': 'conversation',
	'handover.partial': 'conversation',
	'handover.all_confirmed': 'conversation',
	'handover.auto_confirmed': 'conversation',
	'handover.denied': 'conversation',
	'case.handover.consent.requested': 'conversation',
	'case.handover.granted': 'conversation',
	'case.handover.consent.declined': 'conversation',
	'case.handover.offer.received': 'conversation',
	'case.handover.offer.sent': 'conversation',
	'case.handover.offer.declined': 'conversation',
	'case.handover.offer.withdrawn': 'conversation',
	'call.started': 'join',
	'call.ended': 'conversation',
	'call.missed': 'conversation',
	'call.invited': 'conversation',
	// FE#1952: a knock on a direct-link call opens its conversation.
	'call.knock.requested': 'callRoom',
	// FE#2252: "Neuen Link anfragen" opens the invitation's conversation.
	'direct_invitation.renewal_requested': 'conversation',
	'group_chat.reminder': 'conversation',
	'group_chat.opened': 'groupChatJoin',
	'group_chat.cancelled': 'conversation',
	'group_chat.taken_over': 'conversation',
	// Figma design review 2026-07-12 — designed types seeded ahead of writers.
	'request.denied': 'request',
	'waiting_room.client.joined': 'request',
	'appointment.requested': 'conversation',
	'appointment.scheduled': 'conversation',
	'appointment.cancelled': 'conversation',
	'appointment.briefing': 'conversation',
	// #2500: an absence cancelled it; the counsellor's record opens nothing.
	'appointment.cancelled.absence': 'conversation',
	'absence.appointments.cancelled': 'none',
	// #876: a planned maintenance notice links out to the public status page.
	'service.notice.planned': 'statusPage',
	'ADDON_NOTIFICATION': 'addon',
	// #3064: the chat itself, still readable until the date in the text.
	'session.deletion_scheduled': 'conversation',
	// #1159: without the producer's notice path there is nothing to open.
	'session.asker_deleted': 'none'
};

// Resolve a dotted i18n key against a loaded common.json object.
const resolveI18nKey = (obj: any, dottedKey: string): unknown =>
	dottedKey
		.split('.')
		.reduce((acc, part) => (acc == null ? acc : acc[part]), obj);

describe('WP-06 event-descriptor registry', () => {
	it('seeds a descriptor for every existing emitted event type', () => {
		EXISTING_EMITTED_TYPES.forEach((type) => {
			expect(isKnownEventType(type)).toBe(true);
			expect(EVENT_DESCRIPTORS[type]).toBeDefined();
		});
	});

	it('seeds group-chat lifecycle events in the appointments family', () => {
		// 7 existing + 3 requests (new/denied/waiting-room) + draft.created
		// + 8 handover + 5 call (incl. the FE#1952 direct-link knock)
		// + 3 group-chat lifecycle + 4 appointments
		// + team discussion + first response + conversation finished
		// + service notice, three offer events, deleted advice seeker,
		// topic duplicate, direct-invitation renewal, add-on notification
		// the FE#2494 supervisor swap and the two #2500 absence events,
		// the #3064 scheduled chat deletion and the #2974 takeover notice = 48.
		expect(KNOWN_EVENT_TYPES.length).toBe(48);
		[
			'request.new',
			'request.denied',
			'waiting_room.client.joined',
			'draft.created',
			'handover.requested',
			'handover.partial',
			'handover.all_confirmed',
			'handover.auto_confirmed',
			'handover.denied',
			'case.handover.consent.requested',
			'case.handover.granted',
			'case.handover.consent.declined',
			'case.handover.offer.received',
			'case.handover.offer.sent',
			'case.handover.offer.declined',
			'case.handover.offer.withdrawn',
			'call.started',
			'call.ended',
			'call.missed',
			'call.invited',
			'call.knock.requested',
			'group_chat.reminder',
			'group_chat.opened',
			'group_chat.cancelled',
			'group_chat.taken_over',
			'appointment.requested',
			'appointment.scheduled',
			'appointment.cancelled',
			'appointment.briefing'
		].forEach((type) => expect(isKnownEventType(type)).toBe(true));
	});

	it('exposes every seeded type via KNOWN_EVENT_TYPES with no duplicates', () => {
		const unique = new Set(KNOWN_EVENT_TYPES);
		expect(unique.size).toBe(KNOWN_EVENT_TYPES.length);
		EXISTING_EMITTED_TYPES.forEach((type) =>
			expect(KNOWN_EVENT_TYPES).toContain(type)
		);
	});

	it('gives every descriptor a valid family, category, icon and templates', () => {
		KNOWN_EVENT_TYPES.forEach((type) => {
			const d = EVENT_DESCRIPTORS[type];
			expect(d.eventType).toBe(type);
			expect(ALL_FAMILIES).toContain(d.family);
			expect(['system', 'message']).toContain(d.category);
			// icon id must be a declared EventIconId (resolved to an SVG by icons.tsx).
			expect(KNOWN_ICON_IDS).toContain(d.icon);
			expect(d.titleTemplate).toMatch(/^notifications\.events\./);
			expect(d.textTemplate).toMatch(/^notifications\.events\./);
		});
	});

	it('covers all designed families across the seeded descriptors', () => {
		const seededFamilies = new Set(
			KNOWN_EVENT_TYPES.map((t) => EVENT_DESCRIPTORS[t].family)
		);
		// Appointments are deferred (no seeded types); every other family is present.
		(
			[
				'requests',
				'messages',
				'drafts',
				'handover',
				'calls',
				'system'
			] as EventFamily[]
		).forEach((fam) => expect(seededFamilies.has(fam)).toBe(true));
		expect(seededFamilies.has('appointments')).toBe(true);
	});

	it('returns the fallback descriptor for unknown / empty types', () => {
		expect(getEventDescriptor('totally.unknown.type')).toBe(
			FALLBACK_DESCRIPTOR
		);
		expect(getEventDescriptor(null)).toBe(FALLBACK_DESCRIPTOR);
		expect(getEventDescriptor(undefined)).toBe(FALLBACK_DESCRIPTOR);
		expect(isKnownEventType('totally.unknown.type')).toBe(false);
		expect(KNOWN_ICON_IDS).toContain(FALLBACK_DESCRIPTOR.icon);
	});

	describe('resolveActionTarget (origin rule)', () => {
		it('resolves the expected target kind for every seeded type', () => {
			KNOWN_EVENT_TYPES.forEach((type) => {
				const target = EVENT_DESCRIPTORS[type].resolveActionTarget({});
				expect(target.kind).toBe(EXPECTED_TARGET_KIND[type]);
			});
		});

		it('chat events target the conversation, honouring actionPath', () => {
			const target = getEventDescriptor(
				'message.new'
			).resolveActionTarget({
				actionPath: '/sessions/consultant/sessionView/session/42'
			});
			expect(target).toEqual({
				kind: 'conversation',
				path: '/sessions/consultant/sessionView/session/42'
			});
		});

		it("moves the team-discussion link's query session id into the path", () => {
			const target = getEventDescriptor(
				'team.discussion.new'
			).resolveActionTarget({
				actionPath:
					'/sessions/consultant/sessionPreview?sessionId=42&teamDiscussion=1&roomId=!team42'
			});
			// The bare list route renders SessionViewEmpty, not the discussion.
			expect(target).toEqual({
				kind: 'conversation',
				path: '/sessions/consultant/sessionPreview/session/42?teamDiscussion=1&roomId=%21team42'
			});
		});

		it('builds a conversation path from sourceSessionId + base when no actionPath', () => {
			const target = getEventDescriptor(
				'message.new'
			).resolveActionTarget({
				sourceSessionId: 7,
				sessionsBasePath: '/sessions/user/view'
			});
			expect(target).toEqual({
				kind: 'conversation',
				path: '/sessions/user/view/session/7'
			});
		});

		it('opens a group-chat occurrence through its stable series conversation', () => {
			const target = getEventDescriptor(
				'group_chat.opened'
			).resolveActionTarget({
				seriesId: 42,
				sessionsBasePath: '/sessions/consultant/sessionView'
			});

			expect(target).toEqual({
				kind: 'groupChatJoin',
				path: '/sessions/consultant/sessionView/chat/42'
			});
		});

		it('a deleted advice seeker opens the deletion notice, never inline', () => {
			const resolve = getEventDescriptor(
				'session.asker_deleted'
			).resolveActionTarget;
			expect(
				resolve({
					actionPath: '/sessions/consultant/sessionView/deleted/77'
				})
			).toEqual({
				kind: 'request',
				path: '/sessions/consultant/sessionView/deleted/77'
			});
			expect(
				resolve({
					actionPath: '/sessions/consultant/sessionView/deleted/x'
				})
			).toEqual({ kind: 'none' });
			expect(resolve({ actionPath: '/somewhere/else' })).toEqual({
				kind: 'none'
			});
		});

		it('request-origin events target the request view', () => {
			const target = getEventDescriptor(
				'request.new'
			).resolveActionTarget({
				actionPath: '/sessions/consultant/sessionPreview'
			});
			expect(target.kind).toBe('request');
			expect((target as any).path).toBe(
				'/sessions/consultant/sessionPreview'
			);
		});

		it('draft events resume via forcedScopeKey', () => {
			const target = getEventDescriptor(
				'draft.created'
			).resolveActionTarget({
				forcedScopeKey: 'scope:session:99|thread:main'
			});
			expect(target).toEqual({
				kind: 'draft',
				forcedScopeKey: 'scope:session:99|thread:main',
				path: null
			});
		});

		it('live call events resolve to a Join target (no navigation)', () => {
			const target = getEventDescriptor(
				'call.started'
			).resolveActionTarget({
				callRoomId: '!room:matrix',
				isVideo: true
			});
			expect(target).toEqual({
				kind: 'join',
				callRoomId: '!room:matrix',
				isVideo: true
			});
		});
	});

	describe('i18n templates', () => {
		it('has an English + German string for every descriptor template', () => {
			[...KNOWN_EVENT_TYPES, '__fallback__'].forEach((type) => {
				const d =
					type === '__fallback__'
						? FALLBACK_DESCRIPTOR
						: EVENT_DESCRIPTORS[type];
				[d.titleTemplate, d.textTemplate].forEach((key) => {
					expect(typeof resolveI18nKey(enCommon, key)).toBe('string');
					expect(typeof resolveI18nKey(deCommon, key)).toBe('string');
				});
			});
		});

		it('has a non-empty English + German label for every family', () => {
			ALL_FAMILIES.forEach((fam) => {
				const key = familyLabelKey(fam);
				const en = resolveI18nKey(enCommon, key);
				const de = resolveI18nKey(deCommon, key);
				expect(typeof en).toBe('string');
				expect(en).not.toBe('');
				expect(typeof de).toBe('string');
				expect(de).not.toBe('');
			});
		});
	});

	describe('renderEventStrings (client-side rendering, ADR-AT-01)', () => {
		// Fake translate mimicking i18next: return the en value, else defaultValue.
		const translate = (key: string, options?: Record<string, unknown>) => {
			const value = resolveI18nKey(enCommon, key);
			if (typeof value === 'string' && value.length > 0) {
				return value;
			}
			return (options?.defaultValue as string) ?? '';
		};

		it('renders a known type from its i18n template', () => {
			const { title, text } = renderEventStrings(
				getEventDescriptor('message.new'),
				translate,
				{ fallbackTitle: 'server title', fallbackText: 'server text' }
			);
			expect(title).toBe('New message');
			expect(text).toBe('You received a new message.');
		});

		// #1535: both are emitted by UserService but rendered as the generic
		// "Activity" card until they had their own templates.
		it.each([
			[
				'first_response.received',
				'Your first steps',
				'We have sent you the most important information in the chat.'
			],
			[
				'conversation.finished',
				'Chat ended',
				'The anonymous chat has ended.'
			]
		])('renders %s from its own template', (type, title, text) => {
			const descriptor = getEventDescriptor(type);
			expect(descriptor).not.toBe(FALLBACK_DESCRIPTOR);
			expect(descriptor.family).toBe('messages');
			expect(
				renderEventStrings(descriptor, translate, {
					fallbackTitle: 'server title',
					fallbackText: 'server text'
				})
			).toEqual({ title, text });
		});

		it('falls back to server-provided text for unknown types', () => {
			const { title, text } = renderEventStrings(
				getEventDescriptor('totally.unknown.type'),
				translate,
				{
					fallbackTitle: 'Server-rendered title',
					fallbackText: 'Server body'
				}
			);
			// Fallback descriptor title template exists ("Activity"); its text
			// template is empty, so the server-provided text is used.
			expect(title).toBe('Activity');
			expect(text).toBe('Server body');
		});
	});

	describe('ADDON_NOTIFICATION (oriso-addon/v1)', () => {
		const descriptor = getEventDescriptor('ADDON_NOTIFICATION');
		const translate = (key: string) => {
			const value = resolveI18nKey(enCommon, key);
			return typeof value === 'string' ? value : key;
		};

		it('is a system event with the add-on icon', () => {
			expect(descriptor).not.toBe(FALLBACK_DESCRIPTOR);
			expect(descriptor.family).toBe('system');
			expect(descriptor.icon).toBe('addon');
		});

		it.each([
			['asker.navigation', null, '/addons/digisucht-tools/goals'],
			['consultant.navigation', 42, '/addons/digisucht-tools/goals'],
			[
				'consultant.session',
				42,
				'/sessions/consultant/sessionView/session/42?addon=digisucht-tools%2Fgoals%2Fconsultant.session'
			],
			[
				'consultant.asker-profile',
				42,
				'/sessions/consultant/sessionView/session/42/userProfile'
			]
		])('opens the %s target', (slot, sessionId, path) => {
			expect(
				descriptor.resolveActionTarget({
					addon: 'digisucht-tools',
					appId: 'goals',
					slot,
					sourceSessionId: sessionId,
					sessionsBasePath: '/sessions/consultant/sessionView'
				})
			).toEqual({ kind: 'addon', path, actions: [] });
		});

		it('resolves the add-on buttons with their params', () => {
			const target = descriptor.resolveActionTarget({
				addon: 'documentation',
				appId: 'documentation',
				slot: 'consultant.session',
				sourceSessionId: 42,
				sessionsBasePath: '/sessions/consultant/sessionView',
				addonActions: [
					{
						label: { de: 'Ja, dokumentieren' },
						appId: 'documentation',
						slot: 'consultant.session',
						params: { reminder: 'r-1', answer: 'yes' }
					},
					{
						label: { de: 'Zur Übersicht' },
						appId: 'overview',
						slot: 'consultant.navigation',
						params: {}
					},
					{
						label: { de: 'Nirgendwohin' },
						appId: 'documentation',
						slot: 'admin.page',
						params: {}
					}
				]
			});
			expect(target).toEqual({
				kind: 'addon',
				path: '/sessions/consultant/sessionView/session/42?addon=documentation%2Fdocumentation%2Fconsultant.session',
				actions: [
					{
						label: { de: 'Ja, dokumentieren' },
						path: '/sessions/consultant/sessionView/session/42?addon=documentation%2Fdocumentation%2Fconsultant.session&addonParams=reminder%3Dr-1%26answer%3Dyes'
					},
					{
						label: { de: 'Zur Übersicht' },
						path: '/addons/documentation/overview'
					}
				]
			});
		});

		it('renders the add-on text instead of a template', () => {
			expect(
				renderEventStrings(descriptor, translate, {
					interpolation: {
						addonTitle: 'Neues Tool <b>freigegeben</b>',
						addonText: 'Ihre Beraterin hat „Ziele“ freigegeben.'
					}
				})
			).toEqual({
				title: 'Neues Tool <b>freigegeben</b>',
				text: 'Ihre Beraterin hat „Ziele“ freigegeben.'
			});
		});

		it('falls back to the server text, then to the generic wording', () => {
			expect(
				renderEventStrings(descriptor, translate, {
					fallbackTitle: 'Server title'
				})
			).toEqual({ title: 'Server title', text: '' });
			expect(renderEventStrings(descriptor, translate)).toEqual({
				title: 'New add-on notice',
				text: 'An add-on has a new notice.'
			});
		});
	});
});
