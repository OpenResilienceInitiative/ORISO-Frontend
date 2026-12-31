import { describe, expect, it } from 'vite-plus/test';
import { SYSTEM_NOTIFICATION_PREFIX } from '../message/messageConstants';
import {
	filterVisibleMatrixPreviewEvents,
	getLatestMatrixRoomPreview,
	getLatestTimedMatrixRoomPreview,
	getPreviewLastMessageType,
	toListPreviewLine
} from './matrixRoomPreview';

const event = (
	type: string,
	content: Record<string, unknown>,
	ts: number,
	sender = '@someone:example.org'
) => ({
	getType: () => type,
	getClearContent: () => content,
	getContent: () => content,
	getSender: () => sender,
	getTs: () => ts
});

describe('filterVisibleMatrixPreviewEvents', () => {
	const privateEvent = event(
		'm.room.message',
		{ msgtype: 'm.text', body: '[VISIBLE_TO:alice]Private note' },
		1,
		'@supervisor:example.org'
	);

	it('keeps a restricted event for a named recipient', () => {
		expect(
			filterVisibleMatrixPreviewEvents(
				[privateEvent],
				['@alice:example.org']
			)
		).toEqual([privateEvent]);
	});

	it('keeps a restricted event for its sender', () => {
		expect(
			filterVisibleMatrixPreviewEvents(
				[privateEvent],
				['@supervisor:example.org']
			)
		).toEqual([privateEvent]);
	});

	it('removes a restricted event for every other viewer', () => {
		expect(
			filterVisibleMatrixPreviewEvents(
				[privateEvent],
				['@bob:example.org']
			)
		).toEqual([]);
	});

	it('does not equate qualified Matrix IDs from different homeservers', () => {
		const qualified = event(
			'm.room.message',
			{
				msgtype: 'm.text',
				body: '[VISIBLE_TO:@alice:one.example]Private note'
			},
			1,
			'@supervisor:one.example'
		);
		expect(
			filterVisibleMatrixPreviewEvents(
				[qualified],
				['@alice:two.example']
			)
		).toEqual([]);
	});

	it('handles redacted or non-text bodies without breaking the list', () => {
		const redacted = event('m.room.message', { body: {} }, 2);
		expect(
			filterVisibleMatrixPreviewEvents([redacted], ['@bob:example.org'])
		).toEqual([redacted]);
	});
});

describe('getLatestMatrixRoomPreview', () => {
	it('names a captioned file by its file name, not by its caption', () => {
		expect(
			getLatestTimedMatrixRoomPreview([
				event(
					'm.room.message',
					{
						msgtype: 'm.file',
						body: 'Bitte Seite 2 lesen',
						filename: 'befund.pdf'
					},
					42
				)
			])
		).toEqual({ kind: 'file', text: 'befund.pdf', ts: 42 });
	});
	it('keeps the timestamp for a separately contracted side-room preview', () => {
		expect(
			getLatestTimedMatrixRoomPreview([
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'Supervisionsantwort' },
					42
				)
			])
		).toEqual({ kind: 'text', text: 'Supervisionsantwort', ts: 42 });
	});
	it('suppresses a stale backend alias for Matrix-derived previews', () => {
		expect(getPreviewLastMessageType(true, 'FURTHER_STEPS')).toBeNull();
		expect(getPreviewLastMessageType(false, 'FURTHER_STEPS')).toBe(
			'FURTHER_STEPS'
		);
	});
	it('skips a deleted message instead of calling it encrypted (#3041)', () => {
		// What the SDK leaves of a deleted encrypted message.
		const deleted = {
			...event('m.room.encrypted', {}, 2),
			getClearContent: () => null,
			isRedacted: () => true
		};
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'Earlier answer' },
					1
				),
				deleted
			])
		).toEqual({ kind: 'text', text: 'Earlier answer' });
	});
	it('shows the newest actual text message instead of a legacy alias', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'Erster Text' },
					1
				),
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'So geht es wirklich weiter' },
					2
				)
			])
		).toEqual({ kind: 'text', text: 'So geht es wirklich weiter' });
	});

	it('converts rich transport markup into a readable one-line preview', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						msgtype: 'm.text',
						body: '[[align:left]]<p>Wir haben die Zwei-Minuten-Runde ausprobiert.</p>[[/align]]'
					},
					3
				)
			])
		).toEqual({
			kind: 'text',
			text: 'Wir haben die Zwei-Minuten-Runde ausprobiert.'
		});
	});

	it('skips markup-only events in favour of an older readable preview', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'Ältere lesbare Nachricht' },
					1
				),
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: '[[align:left]][[/align]]' },
					2
				)
			])
		).toEqual({ kind: 'text', text: 'Ältere lesbare Nachricht' });
	});

	it('shows an Erstantwort kind instead of the raw FIRST_RESPONSE JSON', () => {
		const body = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
			type: 'FIRST_RESPONSE',
			version: 1,
			bausteine: [
				{
					id: 'greeting',
					body: 'Schön, dass Sie sich gemeldet haben.'
				}
			]
		})}`;

		expect(
			getLatestMatrixRoomPreview([
				event('m.room.message', { msgtype: 'm.text', body }, 5)
			])
		).toEqual({ kind: 'first_response', text: null });
	});

	it.each([
		[{ type: 'USER_LEFT_CHAT', username: 'enc.abc' }, 'user_left_chat'],
		[
			{
				type: 'CASE_HANDOVER_GRANTED',
				username: 'Counsellor',
				handover: {
					requestId: 7,
					clientConsent: 'OPT_IN',
					accessType: 'CO_ACCESS'
				}
			},
			'system_notification'
		],
		// #1844: the stored text is frozen in the session's language, so the
		// list words these two itself.
		[
			{
				type: 'INQUIRY_ACCEPTED',
				description:
					'Die Anfrage wurde angenommen. Sie können das Gespräch beginnen.'
			},
			'inquiry_accepted'
		],
		[
			{
				type: 'CASE_HANDOVER_GRANTED',
				username: 'Counsellor',
				description:
					'Während der Abwesenheit übernimmt Counsellor deine Beratung.'
			},
			'case_handover_taken_over'
		],
		// #2934: a hand-back is worded as the counsellor being back.
		[
			{
				type: 'CASE_HANDOVER_GRANTED',
				handBack: true,
				username: 'Jacqueline',
				description:
					'Ihre bisherige Beratungsperson ist vorübergehend abwesend.'
			},
			'case_handover_handed_back'
		],
		[
			{ type: 'CASE_HANDOVER_GRANTED', handBack: true },
			'case_handover_handed_back'
		]
	])(
		'shows a system notice kind instead of its raw JSON: %j',
		(payload, kind) => {
			const body = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify(payload)}`;
			expect(
				getLatestMatrixRoomPreview([
					event('m.room.message', { msgtype: 'm.text', body }, 5)
				])
			).toEqual({ kind, text: null });
		}
	);

	it('keeps the text of a system notice that has one', () => {
		const body = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
			type: 'CASE_HANDOVER_GRANTED',
			description: 'A new counsellor took over.'
		})}`;
		expect(
			getLatestMatrixRoomPreview([
				event('m.room.message', { msgtype: 'm.text', body }, 5)
			])
		).toEqual({
			kind: 'text',
			text: 'A new counsellor took over.',
			// #2934: the list masks counsellor logins in system notices.
			isSystemNotice: true
		});
	});

	it('uses an Element-style semantic preview for voice messages', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						'msgtype': 'm.audio',
						'body': 'voice-message.ogg',
						'org.matrix.msc3245.voice': {}
					},
					3
				)
			])
		).toEqual({ kind: 'voice', text: null });
	});

	it('carries the length of a voice message from its info.duration', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						'msgtype': 'm.audio',
						'body': 'voice-message.ogg',
						'info': { duration: 42_300, mimetype: 'audio/ogg' },
						'org.matrix.msc3245.voice': {}
					},
					3
				)
			])
		).toEqual({ kind: 'voice', text: null, durationMs: 42_300 });
	});

	it('ignores a duration that is not a usable number', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						'msgtype': 'm.audio',
						'body': 'voice-message.ogg',
						'info': { duration: '42' },
						'org.matrix.msc3245.voice': {}
					},
					3
				)
			])
		).toEqual({ kind: 'voice', text: null });
	});

	// ORISO's recorder sends a plain m.audio; the length travels in the file name.
	it('reads an ORISO voice recording and its length from the file name', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						msgtype: 'm.audio',
						body: 'voice-message-1758600000000-s42-ms42300.webm',
						info: { mimetype: 'audio/webm', size: 1234 }
					},
					3
				)
			])
		).toEqual({ kind: 'voice', text: null, durationMs: 42_000 });
	});

	it('keeps any other audio file as audio', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						msgtype: 'm.audio',
						body: 'interview-s42-ms42300.webm',
						info: { mimetype: 'audio/webm' }
					},
					3
				)
			])
		).toEqual({ kind: 'audio', text: null });
	});

	it('ignores edits, reactions and redactions as standalone previews', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{ msgtype: 'm.text', body: 'Sichtbarer Text' },
					1
				),
				event('m.reaction', {}, 2),
				event(
					'm.room.message',
					{
						'msgtype': 'm.text',
						'body': 'Edit',
						'm.relates_to': { rel_type: 'm.replace' }
					},
					3
				),
				event('m.room.redaction', {}, 4)
			])
		).toEqual({ kind: 'text', text: 'Sichtbarer Text' });
	});
});

describe('channel of the latest preview (B2 / T24 list prefix)', () => {
	it('marks a thread reply (m.thread relation) as the thread channel', () => {
		expect(
			getLatestMatrixRoomPreview([
				event('m.room.message', { msgtype: 'm.text', body: 'Root' }, 1),
				event(
					'm.room.message',
					{
						'msgtype': 'm.text',
						'body': 'Antwort im Thread',
						'm.relates_to': {
							rel_type: 'm.thread',
							event_id: '$root'
						}
					},
					2
				)
			])
		).toEqual({
			kind: 'text',
			text: 'Antwort im Thread',
			channel: 'thread'
		});
	});

	it('leaves a plain main-chat message without a channel', () => {
		expect(
			getLatestMatrixRoomPreview([
				event('m.room.message', { msgtype: 'm.text', body: 'Hallo' }, 1)
			])
		).toEqual({ kind: 'text', text: 'Hallo' });
	});

	it('keeps the channel on non-text kinds too', () => {
		expect(
			getLatestMatrixRoomPreview([
				event(
					'm.room.message',
					{
						'msgtype': 'm.image',
						'body': 'foto.png',
						'm.relates_to': {
							rel_type: 'm.thread',
							event_id: '$root'
						}
					},
					1
				)
			])
		).toEqual({ kind: 'image', text: null, channel: 'thread' });
	});
});

describe('preview line of the list card: glyphs, not words', () => {
	const translate = (key: string) =>
		({
			'e2ee.message.encryption.text': 'Verschlüsselte Nachricht',
			'sessionList.preview.loading': 'Letzte Nachricht wird geladen …',
			'sessionList.preview.image': 'Bild',
			'sessionList.preview.audio': 'Audionachricht',
			'sessionList.preview.channel.supervision': 'Supervision:',
			'message.userLeftChat': 'User has left the chat',
			'message.consultantLeftChat': 'Consultant has left the chat',
			'message.youEndedChat': 'You ended the chat',
			'message.chatEnded': 'The chat has ended',
			'message.systemNotificationTitle': 'System notification',
			'notifications.events.inquiryAccepted.text':
				'The request was accepted. You can start the conversation.',
			'caseHandover.systemMessage.tookOverTitle':
				'New counsellor took over your case'
		})[key] ?? `?${key}`;

	it.each([
		// [endedBy, viewer is counsellor, line] — #1838
		['ADVICE_SEEKER', true, 'User has left the chat'],
		['ADVICE_SEEKER', false, 'You ended the chat'],
		['CONSULTANT', true, 'You ended the chat'],
		['CONSULTANT', false, 'Consultant has left the chat'],
		[null, true, 'User has left the chat'],
		[null, false, 'The chat has ended']
	] as const)(
		'words the end of a chat by who ended it: %s, counsellor viewer %s',
		(endedBy, isConsultant, text) => {
			const left = {
				kind: 'user_left_chat',
				text: null,
				endedBy
			} as const;
			expect(toListPreviewLine(left, translate, isConsultant)).toEqual({
				glyphs: [],
				text
			});
		}
	);

	it('reads who ended the chat from the USER_LEFT_CHAT event', () => {
		const body = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
			type: 'USER_LEFT_CHAT',
			username: 'enc.abc',
			endedBy: 'ADVICE_SEEKER'
		})}`;
		expect(
			getLatestMatrixRoomPreview([
				event('m.room.message', { msgtype: 'm.text', body }, 5)
			])
		).toEqual({
			kind: 'user_left_chat',
			text: null,
			endedBy: 'ADVICE_SEEKER'
		});
	});

	it('names the advice seeker who left by their username (#2346)', () => {
		const body = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
			type: 'USER_LEFT_CHAT',
			username: 'swallow_charlie_6032',
			endedBy: 'ADVICE_SEEKER'
		})}`;
		const preview = getLatestMatrixRoomPreview([
			event('m.room.message', { msgtype: 'm.text', body }, 5)
		]);
		const named = (key: string, values?: { name?: string }) =>
			key === 'message.personLeftChat'
				? `${values?.name} has left the chat`
				: translate(key);
		expect(
			toListPreviewLine(preview!, named, true, {
				asker: { username: 'swallow_charlie_6032' }
			})
		).toEqual({
			glyphs: [],
			text: 'swallow_charlie_6032 has left the chat'
		});
		// Only the card's own advice seeker is named; without it, the role.
		expect(toListPreviewLine(preview!, named, true)).toEqual({
			glyphs: [],
			text: translate('message.userLeftChat')
		});
		expect(
			toListPreviewLine(preview!, named, true, {
				asker: { username: 'swallow_charlie_6032', deleted: true }
			})
		).toEqual({ glyphs: [], text: translate('message.userLeftChat') });
	});

	it('words a system notice without text as the chat does', () => {
		expect(
			toListPreviewLine(
				{ kind: 'system_notification', text: null },
				translate
			)
		).toEqual({ glyphs: [], text: 'System notification' });
	});

	it.each([
		[
			'inquiry_accepted',
			'The request was accepted. You can start the conversation.'
		],
		['case_handover_taken_over', 'New counsellor took over your case']
	] as const)(
		'words a %s notice in the viewer language (#1844)',
		(kind, text) => {
			expect(toListPreviewLine({ kind, text: null }, translate)).toEqual({
				glyphs: [],
				text
			});
		}
	);

	it('shows a thread reply as the thread glyph and the bare text', () => {
		expect(
			toListPreviewLine(
				{ kind: 'text', text: 'Ja, das passt.', channel: 'thread' },
				translate
			)
		).toEqual({ glyphs: ['thread'], text: 'Ja, das passt.' });
	});

	it('shows a voice message as the voice glyph and its length', () => {
		expect(
			toListPreviewLine(
				{ kind: 'voice', text: null, durationMs: 42_300 },
				translate
			)
		).toEqual({ glyphs: ['voice'], text: '0:42' });
		expect(
			toListPreviewLine(
				{ kind: 'voice', text: null, durationMs: 754_000 },
				translate
			)
		).toEqual({ glyphs: ['voice'], text: '12:34' });
		expect(
			toListPreviewLine(
				{ kind: 'voice', text: null, durationMs: 3_725_000 },
				translate
			)
		).toEqual({ glyphs: ['voice'], text: '1:02:05' });
	});

	it('shows the voice glyph alone when the length is unknown', () => {
		expect(
			toListPreviewLine({ kind: 'voice', text: null }, translate)
		).toEqual({ glyphs: ['voice'], text: '' });
	});

	it('marks a voice reply in a thread with both glyphs, thread first', () => {
		expect(
			toListPreviewLine(
				{
					kind: 'voice',
					text: null,
					channel: 'thread',
					durationMs: 5_000
				},
				translate
			)
		).toEqual({ glyphs: ['thread', 'voice'], text: '0:05' });
	});

	it('keeps the words for everything that has no glyph', () => {
		expect(
			toListPreviewLine({ kind: 'text', text: 'Hallo' }, translate)
		).toEqual({ glyphs: [], text: 'Hallo' });
		expect(
			toListPreviewLine({ kind: 'image', text: null }, translate)
		).toEqual({ glyphs: [], text: 'Bild' });
		expect(
			toListPreviewLine(
				{ kind: 'audio', text: null, durationMs: 9_000 },
				translate
			)
		).toEqual({ glyphs: [], text: 'Audionachricht' });
		expect(
			toListPreviewLine(
				{ kind: 'text', text: 'Notiz', channel: 'supervision' },
				translate
			)
		).toEqual({ glyphs: [], text: 'Supervision: Notiz' });
	});

	it('falls back to the encryption notice when nothing is readable', () => {
		expect(toListPreviewLine(null, translate)).toEqual({
			glyphs: [],
			text: 'Verschlüsselte Nachricht'
		});
		expect(
			toListPreviewLine({ kind: 'encrypted', text: null }, translate)
		).toEqual({ glyphs: [], text: 'Verschlüsselte Nachricht' });
	});

	// Frank, 1 Dec 2026: before the first Matrix sync fills the room, nothing
	// was read yet. Calling that "encrypted" made every card look broken.
	it('says it is loading while the room has no events yet', () => {
		expect(
			toListPreviewLine(null, translate, false, { roomLoaded: false })
		).toEqual({ glyphs: [], text: 'Letzte Nachricht wird geladen …' });
		expect(
			toListPreviewLine(null, translate, false, { roomLoaded: true })
		).toEqual({ glyphs: [], text: 'Verschlüsselte Nachricht' });
	});
});

describe('answers to marked passages in the list preview (#2202)', () => {
	const answers = (extra: Record<string, unknown> = {}) =>
		event(
			'm.room.message',
			{
				'msgtype': 'm.text',
				'body': '> drei Mahnungen\nDie sortieren wir.',
				'org.oriso.passage_replies': [
					{
						event_id: '$m1',
						excerpt: 'drei Mahnungen',
						text: 'Die sortieren wir.'
					}
				],
				...extra
			},
			10
		);

	it('shows the first written answer, not the quote fallback', () => {
		expect(getLatestMatrixRoomPreview([answers()])).toEqual({
			kind: 'text',
			text: 'Die sortieren wir.'
		});
	});

	it('prefers the text typed beside the answers', () => {
		expect(
			getLatestMatrixRoomPreview([
				answers({ 'org.oriso.passage_replies_text': 'Bis morgen.' })
			])
		).toEqual({ kind: 'text', text: 'Bis morgen.' });
	});

	it('shows the composer text for an added bare quote', () => {
		expect(
			getLatestMatrixRoomPreview([
				answers({
					'body': '> drei Mahnungen\n\nBis morgen.',
					'org.oriso.passage_replies': [
						{ event_id: '$m1', excerpt: 'drei Mahnungen' }
					],
					'org.oriso.passage_replies_text': 'Bis morgen.'
				})
			])
		).toEqual({ kind: 'text', text: 'Bis morgen.' });
	});

	it('does not show an older message when a bare quote is sent on its own', () => {
		expect(
			getLatestMatrixRoomPreview([
				answers({
					'body': '> drei Mahnungen',
					'org.oriso.passage_replies': [
						{ event_id: '$m1', excerpt: 'drei Mahnungen' }
					]
				})
			])
		).toEqual({ kind: 'text', text: 'drei Mahnungen' });
	});

	it('treats a collected excerpt as literal text, including markup', () => {
		const excerpt = '<img src="https://attacker.invalid/tracker"> <x>';
		expect(
			getLatestMatrixRoomPreview([
				answers({
					'body': `> ${excerpt}`,
					'org.oriso.passage_replies': [{ event_id: '$m1', excerpt }]
				})
			])
		).toEqual({ kind: 'text', text: excerpt });
	});

	it('reads a voice-only answer as a voice message with its length', () => {
		expect(
			getLatestMatrixRoomPreview([
				answers({
					'org.oriso.passage_replies': [
						{
							event_id: '$m1',
							excerpt: 'drei Mahnungen',
							audio: {
								file: {
									url: 'mxc://hs/clip',
									key: { k: 'k' },
									iv: 'iv',
									hashes: { sha256: 'h' }
								},
								mimetype: 'audio/webm',
								duration_ms: 48000
							}
						}
					]
				})
			])
		).toEqual({ kind: 'voice', text: null, durationMs: 48000 });
	});
});

describe('moderator blur in the list preview (#2229)', () => {
	const message = {
		...event(
			'm.room.message',
			{ msgtype: 'm.text', body: 'Ich wohne in der Hauptstraße 5' },
			10
		),
		getId: () => '$msg'
	};
	const blur = (redacted = false) => ({
		...event(
			'org.oriso.passage_blur',
			{
				'm.relates_to': {
					rel_type: 'org.oriso.passage_blur',
					event_id: '$msg'
				},
				'start': 13,
				'length': 17
			},
			20,
			'@mod:example.org'
		),
		getId: () => '$blur',
		isRedacted: () => redacted
	});

	it('never shows the text of a message that has a blur', () => {
		const preview = getLatestMatrixRoomPreview([message, blur()]);
		expect(preview).toEqual({ kind: 'blurred', text: null });
		expect(
			toListPreviewLine(preview, (key) =>
				key === 'sessionList.preview.blurred'
					? 'Nachricht mit geschwärzter Stelle'
					: key
			).text
		).toBe('Nachricht mit geschwärzter Stelle');
	});

	it('shows the text again once the blur was lifted', () => {
		expect(getLatestMatrixRoomPreview([message, blur(true)])).toEqual({
			kind: 'text',
			text: 'Ich wohne in der Hauptstraße 5'
		});
	});
});
