import { describe, expect, it } from 'vite-plus/test';
import {
	EVENT_PARAM_KEYS,
	parseEventActionParams,
	resolveAddonNotificationActions,
	resolveNotificationActionPath,
	toInterpolationValues
} from './notificationActionTarget';

describe('notification action targets', () => {
	it.each([
		'group_chat.reminder',
		'group_chat.opened',
		'group_chat.cancelled'
	])('opens %s at the typed group destination for each role', (eventType) => {
		const params = parseEventActionParams(
			'{"seriesId":42,"occurrenceIndex":3,"roomRef":"!room:matrix.example"}'
		);
		const item = {
			eventType,
			params,
			sourceSessionId: 42,
			actionPath: null
		};

		expect(
			resolveNotificationActionPath(
				item,
				'/sessions/consultant/sessionView'
			)
		).toBe('/sessions/consultant/sessionView/chat/42');
		expect(resolveNotificationActionPath(item, '/sessions/user/view')).toBe(
			'/sessions/user/view/chat/42'
		);
	});

	it.each([undefined, 0, -1, '1e3', '9007199254740993', '../session/42'])(
		'does not use a same-number case for an invalid group series ID %s',
		(seriesId) => {
			expect(
				resolveNotificationActionPath(
					{
						eventType: 'group_chat.reminder',
						sourceSessionId: 42,
						params: { seriesId }
					},
					'/sessions/user/view'
				)
			).toBeNull();
		}
	);

	it('keeps a direct action path authoritative', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: 'message.new',
					actionPath: '/sessions/user/view/session/7',
					params: { seriesId: 42 }
				},
				'/sessions/consultant/sessionView'
			)
		).toBe('/sessions/user/view/session/7');
	});

	it.each([
		[
			'/sessions/user/session/4711',
			4711,
			'/sessions/user/view/session/4711?rejectedEnquiry=1'
		],
		['/sessions/user/session/4711', 4712, null],
		[
			'/sessions/user/view/session/4711',
			4711,
			'/sessions/user/view/session/4711?rejectedEnquiry=1'
		],
		['/sessions/user/view/session/4711', 4712, null]
	])(
		'binds the stored rejection path %s to its source case %s',
		(actionPath, sourceSessionId, expected) => {
			expect(
				resolveNotificationActionPath(
					{
						eventType: 'request.denied',
						actionPath,
						sourceSessionId,
						params: parseEventActionParams('{}')
					},
					'/sessions/user/view',
					'/sessions/user/view'
				)
			).toBe(expected);
		}
	);

	it.each([
		[
			'/sessions/consultant/sessionPreview',
			'/sessions/user/view',
			'/sessions/consultant/sessionPreview'
		],
		[null, '/sessions/user/view', '/sessions/user/view'],
		[null, null, null]
	])(
		'preserves a generic rejection action %s with list fallback %s',
		(actionPath, requestsBasePath, expected) => {
			expect(
				resolveNotificationActionPath(
					{
						eventType: 'request.denied',
						sourceSessionId: 4711,
						actionPath
					},
					'/sessions/user/view',
					requestsBasePath
				)
			).toBe(expected);
		}
	);

	it('treats malformed params as absent instead of breaking the timeline', () => {
		expect(parseEventActionParams('{not-json')).toEqual({});
	});

	it('keeps typed non-content Matrix preview correlation metadata', () => {
		expect(
			parseEventActionParams(
				JSON.stringify({
					matrixEventId: '$event:oriso',
					senderName: 'Lisa',
					contentClass: 'TEXT',
					recipientRole: 'consultant'
				})
			)
		).toMatchObject({
			matrixEventId: '$event:oriso',
			senderName: 'Lisa',
			contentClass: 'TEXT',
			recipientRole: 'consultant'
		});
	});

	it('falls back to the nested source session id when the top-level id is absent', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: 'message.new',
					params: { sourceSessionId: 7 }
				},
				'/sessions/user/view'
			)
		).toBe('/sessions/user/view/session/7');
	});
});

describe('shared params contract (#846)', () => {
	it('accepts the backend message params (sessionId, sender metadata)', () => {
		const params = parseEventActionParams(
			'{"sessionId":100,"roomRef":"!room-1:matrix.example","senderName":"Klient:in","contentClass":"TEXT","recipientRole":"consultant"}'
		);
		expect(params.sourceSessionId).toBe(100);
		expect(params.roomRef).toBe('!room-1:matrix.example');
		expect(params.senderName).toBe('Klient:in');
		expect(params.contentClass).toBe('TEXT');
		expect(params.recipientRole).toBe('consultant');
	});

	it('accepts team-discussion params (roomId as room ref, mentioned flag)', () => {
		const params = parseEventActionParams(
			'{"roomId":"!team:matrix.example","senderDisplayName":"Marge","mentioned":true}'
		);
		expect(params.roomRef).toBe('!team:matrix.example');
		expect(params.senderDisplayName).toBe('Marge');
		expect(params.mentioned).toBe(true);
	});

	it('accepts enquiry params (agency, topic, consulting type)', () => {
		const params = parseEventActionParams(
			'{"sessionId":100,"agencyId":42,"topicId":5,"consultingTypeId":1}'
		);
		expect(params.agencyId).toBe(42);
		expect(params.topicId).toBe(5);
		expect(params.consultingTypeId).toBe(1);
	});

	it('keeps the Case Handover opt-out variant as typed metadata', () => {
		expect(
			parseEventActionParams('{"clientConsent":"OPT_OUT"}')
		).toMatchObject({
			clientConsent: 'OPT_OUT'
		});
		expect(
			parseEventActionParams('{"clientConsent":"unexpected"}')
		).toEqual({});
	});

	it('keeps the exact Case Handover request id used by the recipient route', () => {
		expect(
			parseEventActionParams(
				'{"sessionId":41,"caseHandoverRequestId":501}'
			)
		).toMatchObject({
			sourceSessionId: 41,
			caseHandoverRequestId: 501
		});
	});

	it('pins the shared key set mirrored by the backend contract test', () => {
		// ORISO-UserService EventNotificationServiceTest
		// .allEmittedParamKeysStayInsideTheSharedFrontendContract pins the
		// identical set — update BOTH sides together.
		//
		// `matrixEventId` is the one key the frontend accepts before the
		// backend emits it (#924 / ORISO-UserService#961). That direction is
		// safe: the backend test asserts every emitted key is *inside* this
		// contract, so a key we accept early cannot break it.
		expect([...EVENT_PARAM_KEYS].sort()).toEqual(
			[
				'sessionId',
				'sourceSessionId',
				'roomRef',
				'roomId',
				'agencyId',
				'topicId',
				'consultingTypeId',
				'senderName',
				'senderDisplayName',
				'contentClass',
				'recipientRole',
				'conversationType',
				'clientConsent',
				'caseHandoverRequestId',
				'requesterName',
				'initiatorName',
				'accessType',
				'handBack',
				'threadRootId',
				'mentioned',
				'seriesId',
				'occurrenceIndex',
				'start',
				'callRoomId',
				'isVideo',
				'forcedScopeKey',
				'matrixEventId',
				// #876: planned maintenance notice (ORISO-UserService#1343).
				'campaignKey',
				'maintenanceDate',
				'maintenanceStart',
				'maintenanceEnd',
				'statusUrl',
				// FE#1952: which call a direct-link knock is for (AUDIO / VIDEO).
				'medium',
				// ADDON_NOTIFICATION payload (oriso-addon/v1).
				'addon',
				'appId',
				'slot',
				'important',
				'title',
				'text',
				'actions',
				'linkId',
				// ORISO-UserService#1874: an id, never the appointment's time.
				'appointmentId',
				'reason'
			].sort()
		);
	});

	it('reads an add-on notification payload in the user language', () => {
		const params = parseEventActionParams({
			addon: 'digisucht-tools',
			appId: 'goals',
			slot: 'consultant.session',
			sessionId: 42,
			important: true,
			title: { de: 'Neues Tool', en: 'New tool', fr: 42 },
			text: { de: 'Freigegeben.' }
		});
		expect(params).toMatchObject({
			addon: 'digisucht-tools',
			appId: 'goals',
			slot: 'consultant.session',
			sourceSessionId: 42,
			important: true,
			addonTitle: { de: 'Neues Tool', en: 'New tool' },
			addonText: { de: 'Freigegeben.' }
		});
		expect(toInterpolationValues(params, 'en')).toMatchObject({
			addonTitle: 'New tool',
			addonText: 'Freigegeben.'
		});
		expect(
			resolveNotificationActionPath(
				{ eventType: 'ADDON_NOTIFICATION', params },
				'/sessions/consultant/sessionView'
			)
		).toBe(
			'/sessions/consultant/sessionView/session/42?addon=digisucht-tools%2Fgoals%2Fconsultant.session'
		);
	});

	it('reads at most two add-on buttons and only id-like params', () => {
		const params = parseEventActionParams(
			JSON.stringify({
				addon: 'documentation',
				appId: 'documentation',
				slot: 'consultant.session',
				sessionId: 42,
				title: { de: 'Termin dokumentieren' },
				text: { de: 'Der Termin ist vorbei.' },
				actions: [
					{
						label: { de: 'Ja, dokumentieren', en: 'Yes' },
						target: {
							appId: 'documentation',
							slot: 'consultant.session',
							params: {
								reminder: 'r-1',
								answer: 'yes',
								name: 'Erika Muster',
								Bad: 'x'
							}
						}
					},
					{ label: { de: 'Ohne Ziel' } },
					{
						label: { de: 'Nein, hat nicht stattgefunden' },
						target: {
							appId: 'documentation',
							slot: 'consultant.session',
							params: { reminder: 'r-1', answer: 'no' }
						}
					}
				]
			})
		);
		expect(params.addonActions).toEqual([
			{
				label: { de: 'Ja, dokumentieren', en: 'Yes' },
				appId: 'documentation',
				slot: 'consultant.session',
				params: { reminder: 'r-1', answer: 'yes' }
			}
		]);
		expect(
			resolveAddonNotificationActions(
				{ eventType: 'ADDON_NOTIFICATION', params },
				'/sessions/consultant/sessionView'
			)
		).toEqual([
			{
				label: { de: 'Ja, dokumentieren', en: 'Yes' },
				path: '/sessions/consultant/sessionView/session/42?addon=documentation%2Fdocumentation%2Fconsultant.session&addonParams=reminder%3Dr-1%26answer%3Dyes'
			}
		]);
	});

	it('offers no add-on buttons for other events or without actions', () => {
		const params = parseEventActionParams({
			addon: 'documentation',
			appId: 'documentation',
			slot: 'consultant.navigation'
		});
		expect(params.addonActions).toBeUndefined();
		expect(
			resolveAddonNotificationActions(
				{ eventType: 'ADDON_NOTIFICATION', params },
				'/sessions/consultant/sessionView'
			)
		).toEqual([]);
		expect(
			resolveAddonNotificationActions(
				{ eventType: 'message.new', params },
				'/sessions/consultant/sessionView'
			)
		).toEqual([]);
	});

	it('ignores plain-string titles of other events', () => {
		const params = parseEventActionParams({ title: 'x', text: 'y' });
		expect(params.addonTitle).toBeUndefined();
		expect(params.addonText).toBeUndefined();
	});
});

describe('request-origin deep links (#846)', () => {
	it('routes a room-less waiting-room event to the enquiry list', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: 'waiting_room.client.joined',
					actionPath: null,
					params: {}
				},
				'/sessions/consultant/sessionView',
				'/sessions/consultant/sessionPreview'
			)
		).toBe('/sessions/consultant/sessionPreview');
	});

	it('keeps a stored enquiry action path authoritative', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: 'request.new',
					actionPath:
						'/sessions/consultant/sessionPreview/!room-1:matrix.example/100',
					params: {}
				},
				'/sessions/consultant/sessionView',
				'/sessions/consultant/sessionPreview'
			)
		).toBe(
			'/sessions/consultant/sessionPreview/!room-1:matrix.example/100'
		);
	});

	it('still returns null without any request base (no silent sessions-root)', () => {
		expect(
			resolveNotificationActionPath(
				{
					eventType: 'request.new',
					actionPath: null,
					params: {}
				},
				'/sessions/consultant/sessionView'
			)
		).toBeNull();
	});
});

describe('interpolation values (#846)', () => {
	it('exposes string/number metadata and falls back senderDisplayName → senderName', () => {
		const values = toInterpolationValues({
			senderName: 'Marge',
			mentioned: true,
			sourceSessionId: 100
		});
		expect(values.senderDisplayName).toBe('Marge');
		expect(values.sourceSessionId).toBe(100);
		expect('mentioned' in values).toBe(false);
	});
});
