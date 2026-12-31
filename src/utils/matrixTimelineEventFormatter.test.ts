/**
 * Relations foundation (#435) — timeline formatter reply coverage.
 */

import { describe, it, expect } from 'vite-plus/test';
import {
	buildCallLifecycleContent,
	type CallLifecycleMessage
} from './callLifecycleMessage';
import {
	formatMatrixTimelineEvent,
	extractReactionEvents,
	passageReplyAudioAttachment
} from './matrixTimelineEventFormatter';
import { voiceDurationMsFromFileName } from './voiceMessageFileName';

const makeEvent = (content: Record<string, unknown>) => ({
	getType: () => 'm.room.message',
	getContent: () => content,
	getSender: () => '@anna:hs',
	getId: () => '$msg:hs',
	getTs: () => 1700000000000
});

describe('call lifecycle room messages', () => {
	const call: CallLifecycleMessage = {
		callId: 'call-1',
		roomRef: '!conversation:hs',
		callRoomId: '!media:hs',
		callType: 'video',
		state: 'running',
		participants: []
	};
	it('exposes the call payload to the actual conversation renderer', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent(buildCallLifecycleContent(call)),
			null,
			'encrypted'
		);
		expect(formatted.callLifecycle).toEqual(call);
	});
	it('exposes replacement payload and revision time for a terminal call', () => {
		const ended = { ...call, state: 'ended' as const };
		const formatted = formatMatrixTimelineEvent(
			makeEvent(buildCallLifecycleContent(ended, '$initial')),
			null,
			'encrypted'
		);
		expect(formatted.editedCallLifecycle).toEqual(ended);
		expect(formatted.callLifecycleRevisionTs).toBe(1700000000000);
		expect(formatted.replaceTargetId).toBe('$initial');
	});
});

const makeEncryptedEvent = (
	content: Record<string, unknown>,
	decryptionFailure = false,
	/*
	 * CodeRabbit on #1336: with clear content always present, the
	 * "encrypted event that never decrypted" branch of
	 * `isUndecryptedRoomEvent` was never reached by any test.
	 */
	withClearContent = true
) => ({
	...makeEvent(content),
	getType: () => 'm.room.encrypted',
	getClearContent: () => (withClearContent ? content : undefined),
	isDecryptionFailure: () => decryptionFailure
});

describe('formatMatrixTimelineEvent undecrypted messages (#1191)', () => {
	it.each([
		[
			'SDK failure state',
			makeEncryptedEvent(
				{ msgtype: 'm.text', body: 'leaked SDK body' },
				true
			)
		],
		[
			'm.bad.encrypted placeholder',
			makeEncryptedEvent({
				msgtype: 'm.bad.encrypted',
				body: '** Unable to decrypt: DecryptionError: missing room key **'
			})
		],
		[
			'SDK-normalised failure with clear content',
			makeEncryptedEvent({
				msgtype: 'm.bad.encrypted',
				body: '** Unable to decrypt: DecryptionError: missing room key **'
			})
		]
	])('uses the localized fallback for %s', (_label, event) => {
		const formatted = formatMatrixTimelineEvent(
			event,
			null,
			'Nachricht verschlüsselt'
		);

		expect(formatted.msg).toBe('Nachricht verschlüsselt');
		expect(formatted.msg).not.toContain('Unable to decrypt');
	});

	it('uses the fallback for a raw encrypted event with no clear content', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEncryptedEvent(
				{ algorithm: 'm.megolm.v1.aes-sha2', ciphertext: 'AwgAEnB...' },
				false,
				false
			),
			null,
			'Nachricht verschlüsselt'
		);

		expect(formatted.msg).toBe('Nachricht verschlüsselt');
	});

	it('keeps a plain text message whose body mentions the SDK error', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.text',
				body: 'Bei mir stand: Unable to decrypt: DecryptionError — was heißt das?'
			}),
			null,
			'Nachricht verschlüsselt'
		);

		expect(formatted.msg).toBe(
			'Bei mir stand: Unable to decrypt: DecryptionError — was heißt das?'
		);
		expect(formatted.msg).not.toBe('Nachricht verschlüsselt');
	});

	it('preserves diagnostic quotations after decrypting an encrypted wire event', () => {
		const content = {
			msgtype: 'm.text',
			body: 'Bei mir stand: Unable to decrypt: DecryptionError — was heißt das?'
		};
		const event = {
			...makeEvent(content),
			getClearContent: () => content,
			getWireType: () => 'm.room.encrypted',
			isEncrypted: () => true,
			isDecryptionFailure: () => false
		};

		expect(
			formatMatrixTimelineEvent(event, null, 'Nachricht verschlüsselt')
				.msg
		).toBe(content.body);
	});

	it('preserves the body of a successfully decrypted text message', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEncryptedEvent({
				msgtype: 'm.text',
				body: 'Vertraulicher Text'
			}),
			null,
			'Nachricht verschlüsselt'
		);

		expect(formatted.msg).toBe('Vertraulicher Text');
	});
});

describe('formatMatrixTimelineEvent redacted events (#827)', () => {
	it('maps isRedacted() events to t: rm', () => {
		const formatted = formatMatrixTimelineEvent(
			{
				...makeEvent({ msgtype: 'm.text', body: 'gone' }),
				isRedacted: () => true
			},
			null,
			'verschlüsselt'
		);
		expect(formatted.t).toBe('rm');
		expect(formatted.msg).toBe('');
		expect(formatted._id).toBe('$msg:hs');
	});

	it('leaves non-redacted messages without t: rm', () => {
		const formatted = formatMatrixTimelineEvent(
			{
				...makeEvent({ msgtype: 'm.text', body: 'hallo' }),
				isRedacted: () => false
			},
			null,
			'verschlüsselt'
		);
		expect(formatted.t).toBeUndefined();
		expect(formatted.msg).toBe('hallo');
	});
});

describe('formatMatrixTimelineEvent reply relation', () => {
	it('exposes replyToEventId and strips the legacy quote fallback', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				'msgtype': 'm.text',
				'body': '> <@bob:hs> original\n\nmeine antwort',
				'm.relates_to': {
					'm.in_reply_to': { event_id: '$orig:hs' }
				}
			}),
			null,
			'verschlüsselt'
		);
		expect(formatted.replyToEventId).toBe('$orig:hs');
		expect(formatted.msg).toBe('meine antwort');
	});

	it('leaves normal messages untouched (no reply key)', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.text', body: 'hallo' }),
			null,
			'verschlüsselt'
		);
		expect(formatted.replyToEventId).toBeUndefined();
		expect(formatted.msg).toBe('hallo');
	});
});

describe('formatMatrixTimelineEvent edit relation (m.replace)', () => {
	it('exposes replaceTargetId and editedBody for an edit event', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				'msgtype': 'm.text',
				'body': '* korrigiert',
				'm.new_content': { msgtype: 'm.text', body: 'korrigiert' },
				'm.relates_to': {
					rel_type: 'm.replace',
					event_id: '$orig:hs'
				}
			}),
			null,
			'verschlüsselt'
		);
		expect(formatted.replaceTargetId).toBe('$orig:hs');
		expect(formatted.editedBody).toBe('korrigiert');
	});

	it('leaves normal messages untouched (no edit keys)', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.text', body: 'hallo' }),
			null,
			'verschlüsselt'
		);
		expect(formatted.replaceTargetId).toBeUndefined();
		expect(formatted.editedBody).toBeUndefined();
	});
});

describe('formatMatrixTimelineEvent mentions relation (m.mentions)', () => {
	it('exposes mentionedUserIds for a received event carrying m.mentions', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				'msgtype': 'm.text',
				'body': 'Hallo @Anna',
				'm.mentions': { user_ids: ['@anna:hs'] }
			}),
			null,
			'verschlüsselt'
		);
		expect(formatted.mentionedUserIds).toEqual(['@anna:hs']);
	});

	it('leaves normal messages untouched (no mentions key)', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.text', body: 'hallo' }),
			null,
			'verschlüsselt'
		);
		expect(formatted.mentionedUserIds).toBeUndefined();
	});
});

describe('extractReactionEvents', () => {
	const makeReactionEvent = (
		id: string,
		senderId: string,
		content: Record<string, unknown>
	) => ({
		getType: () => 'm.reaction',
		getId: () => id,
		getSender: () => senderId,
		getContent: () => content
	});

	it('picks m.reaction events out of a mixed raw event list', () => {
		const reaction = makeReactionEvent('$r1:hs', '@anna:hs', {
			'm.relates_to': {
				rel_type: 'm.annotation',
				event_id: '$msg:hs',
				key: '👍'
			}
		});
		const message = makeEvent({ msgtype: 'm.text', body: 'hallo' });

		expect(extractReactionEvents([message, reaction])).toEqual([
			{
				eventId: '$r1:hs',
				senderId: '@anna:hs',
				content: {
					'm.relates_to': {
						rel_type: 'm.annotation',
						event_id: '$msg:hs',
						key: '👍'
					}
				}
			}
		]);
	});

	it('returns an empty array when there are no reaction events', () => {
		expect(extractReactionEvents([makeEvent({ body: 'x' })])).toEqual([]);
		expect(extractReactionEvents([])).toEqual([]);
	});
});

describe('formatMatrixTimelineEvent m.image dimensions (WP-4)', () => {
	it('threads intrinsic w/h into the attachment for scaled thumbnails', () => {
		const message = formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.image',
				body: 'photo.png',
				file: { url: 'mxc://hs/media-1' },
				info: { mimetype: 'image/png', size: 512, w: 120, h: 72 }
			}),
			null,
			'encrypted'
		);

		expect(message.attachments[0]).toMatchObject({
			type: 'image',
			width: 120,
			height: 72
		});
	});

	it('omits dimensions when the sender did not provide them', () => {
		const message = formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.image',
				body: 'photo.png',
				file: { url: 'mxc://hs/media-2' },
				info: { mimetype: 'image/png', size: 512 }
			}),
			null,
			'encrypted'
		);

		expect(message.attachments[0]).not.toHaveProperty('width');
		expect(message.attachments[0]).not.toHaveProperty('height');
	});

	it('threads through only a blocked media-check verdict', () => {
		const blocked = formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.image',
				body: 'blocked.png',
				file: { url: 'mxc://hs/media-3' },
				info: {
					'mimetype': 'image/png',
					'org.oriso.media_check_state': 'blocked'
				}
			}),
			null,
			'encrypted'
		);
		const selfAssertedSafe = formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.image',
				body: 'safe.png',
				file: { url: 'mxc://hs/media-4' },
				info: {
					'mimetype': 'image/png',
					'org.oriso.media_check_state': 'safe'
				}
			}),
			null,
			'encrypted'
		);

		expect(blocked.attachments[0].mediaCheckState).toBe('blocked');
		expect(selfAssertedSafe.attachments[0]).not.toHaveProperty(
			'mediaCheckState'
		);
	});
});

describe('formatMatrixTimelineEvent missing-key marker (#1827)', () => {
	const failure = (reason: string | null) => ({
		...makeEncryptedEvent(
			{ msgtype: 'm.bad.encrypted', body: '** Unable to decrypt **' },
			true
		),
		decryptionFailureReason: reason
	});

	it('marks a message whose key is missing on this device', () => {
		const formatted = formatMatrixTimelineEvent(
			failure('MEGOLM_UNKNOWN_INBOUND_SESSION_ID'),
			null,
			'Nachricht verschlüsselt'
		);
		expect(formatted.undecryptableReason).toBe('missing-key');
		expect(formatted.msg).toBe('Nachricht verschlüsselt');
	});

	it('leaves other failures unmarked', () => {
		const formatted = formatMatrixTimelineEvent(
			failure('UNKNOWN_ERROR'),
			null,
			'Nachricht verschlüsselt'
		);
		expect(formatted.undecryptableReason).toBeUndefined();
		// Still a row nobody can read yet: the chat follows it once it opens.
		expect(formatted.isLocked).toBe(true);
	});

	it('leaves readable messages unmarked', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.text', body: 'Hallo' }),
			null,
			'Nachricht verschlüsselt'
		);
		expect(formatted.undecryptableReason).toBeUndefined();
		expect(formatted.isLocked).toBeUndefined();
	});
});

describe('a file with a caption (MSC2530)', () => {
	const fileEvent = (content: Record<string, unknown>) =>
		formatMatrixTimelineEvent(
			makeEvent({
				msgtype: 'm.file',
				file: { url: 'mxc://hs/file' },
				info: { mimetype: 'application/pdf', size: 2048 },
				...content
			}),
			null,
			'encrypted'
		);

	it('shows the body as text and keeps the name on the file', () => {
		const message = fileEvent({
			body: 'Bitte Seite 2 lesen',
			filename: 'befund.pdf'
		});

		expect(message?.msg).toBe('Bitte Seite 2 lesen');
		expect(message?.attachments?.[0]).toMatchObject({
			title: 'befund.pdf',
			hasCaption: true
		});
		expect(message?.file?.name).toBe('befund.pdf');
	});

	it('marks no caption when body and filename are the same', () => {
		const message = fileEvent({
			body: 'befund.pdf',
			filename: 'befund.pdf'
		});

		expect(message?.attachments?.[0].title).toBe('befund.pdf');
		expect(message?.attachments?.[0].hasCaption).toBeUndefined();
	});

	it.each([
		[{ filename: { bad: true }, body: 'safe.pdf' }, 'safe.pdf'],
		[{ filename: 42, body: { bad: true } }, ''],
		[{ filename: 'safe.pdf', body: 42 }, 'safe.pdf']
	])('uses only string filenames and bodies: %j', (content, expected) => {
		const message = fileEvent(content);
		expect(message?.attachments?.[0].title).toBe(expected);
		expect(message?.file?.name).toBe(expected);
		expect(typeof message?.msg).toBe('string');
		expect(message?.attachments?.[0].hasCaption).toBeUndefined();
	});

	it('reads an older event without a filename as before', () => {
		const message = fileEvent({ body: 'befund.pdf' });

		expect(message?.attachments?.[0].title).toBe('befund.pdf');
		expect(message?.attachments?.[0].hasCaption).toBeUndefined();
	});
});

describe('answered passages (ADR-022, #2202)', () => {
	const clip = {
		url: 'mxc://hs/clip',
		key: {
			alg: 'A256CTR',
			ext: true,
			k: 'k',
			key_ops: ['encrypt', 'decrypt'],
			kty: 'oct'
		},
		iv: 'iv',
		hashes: { sha256: 'h' },
		v: 'v2'
	};
	const content = {
		'msgtype': 'm.text',
		'body': '> drei Mahnungen\nSchauen wir an.\n\nBis morgen.',
		'org.oriso.passage_replies': [
			{
				event_id: '$client:hs',
				author: 'Lena',
				excerpt: 'drei Mahnungen',
				text: 'Schauen wir an.'
			},
			{
				event_id: '$client:hs',
				author: 'Lena',
				excerpt: 'Amtsgericht',
				audio: { file: clip, mimetype: 'audio/webm', duration_ms: 4200 }
			}
		],
		'org.oriso.passage_replies_text': 'Bis morgen.'
	};

	it('renders the answers from the list and only the typed text as the message', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent(content),
			null,
			'encrypted'
		);
		expect(formatted.msg).toBe('Bis morgen.');
		expect(formatted.passageReplies).toHaveLength(2);
		expect(formatted.passageReplies[0]).toMatchObject({
			eventId: '$client:hs',
			excerpt: 'drei Mahnungen',
			text: 'Schauen wir an.'
		});
		expect(formatted.passageReplies[1].audio.file.url).toBe(
			'mxc://hs/clip'
		);
		expect(formatted.replyToEventId).toBeUndefined();
	});

	it('renders a collected quote and separate composer text without a raw fallback', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				'msgtype': 'm.text',
				'body': '> drei Mahnungen\n\nDie schauen wir uns an.',
				'org.oriso.passage_replies': [
					{
						event_id: '$client:hs',
						author: 'Lena',
						excerpt: 'drei Mahnungen'
					}
				],
				'org.oriso.passage_replies_text': 'Die schauen wir uns an.'
			}),
			null,
			'encrypted'
		);
		expect(formatted.msg).toBe('Die schauen wir uns an.');
		expect(formatted.passageReplies).toMatchObject([
			{ eventId: '$client:hs', excerpt: 'drei Mahnungen' }
		]);
	});

	it('turns a clip into an encrypted voice attachment with its length', () => {
		const voice = passageReplyAudioAttachment({
			file: clip as any,
			mimetype: 'audio/webm',
			durationMs: 4200
		});
		expect(voice.attachment).toMatchObject({
			mxcUrl: 'mxc://hs/clip',
			encryptedFile: clip,
			mediaType: 'audio/webm'
		});
		expect(voiceDurationMsFromFileName(voice.file.name)).toBe(4000);
	});
});

describe('lifted blur (#2494 *9)', () => {
	const room = {
		getMember: (id: string) =>
			({
				// Counsellor 100, advice seeker 0 (UserService power levels).
				'@karina:hs': { name: 'Karina P', powerLevel: 100 },
				'@kala:hs': { name: 'Sanftes Alpaka Kala', powerLevel: 0 }
			})[id],
		findEventById: (id: string) =>
			id === '$msg:hs' ? { getSender: () => '@kala:hs' } : undefined
	};
	const redaction = (reason?: string, sender = '@karina:hs') => ({
		getType: () => 'm.room.redaction',
		getContent: () => (reason ? { reason } : {}),
		getSender: () => sender,
		getId: () => '$redaction:hs',
		getTs: () => 1700000600000
	});

	it('turns the redaction that lifted a blur into the notice', () => {
		const formatted = formatMatrixTimelineEvent(
			redaction('org.oriso.passage_blur.removed $msg:hs'),
			room,
			''
		);
		expect(formatted).toMatchObject({
			_id: '$redaction:hs',
			t: 'blur-removed',
			u: { _id: '@karina:hs', name: 'Karina P' },
			blurRemoved: {
				targetEventId: '$msg:hs',
				targetSenderId: '@kala:hs',
				targetSenderName: 'Sanftes Alpaka Kala'
			}
		});
		expect(formatted?.ts.getTime()).toBe(1700000600000);
	});

	it('shows no notice for a removal the server refused (local echo NOT_SENT)', () => {
		expect(
			formatMatrixTimelineEvent(
				{
					...redaction('org.oriso.passage_blur.removed $msg:hs'),
					status: 'not_sent'
				},
				room,
				''
			)
		).toBeNull();
	});

	it('judges the remover by the power held at the removal, not today', () => {
		const demoted = {
			...room,
			getMember: (id: string) =>
				id === '@karina:hs'
					? { name: 'Karina P', powerLevel: 0 }
					: room.getMember(id),
			findEventById: (id: string) =>
				id === '$redaction:hs'
					? { sender: { powerLevel: 100 } }
					: room.findEventById(id)
		};
		expect(
			formatMatrixTimelineEvent(
				{
					...redaction('org.oriso.passage_blur.removed $msg:hs'),
					sender: { powerLevel: 100 }
				},
				demoted,
				''
			)?.t
		).toBe('blur-removed');
		expect(
			formatMatrixTimelineEvent(
				{
					...makeEvent({}),
					getType: () => 'm.room.encrypted',
					isRedacted: () => true,
					getUnsigned: () => ({
						redacted_because: {
							event_id: '$redaction:hs',
							sender: '@karina:hs',
							content: {
								reason: 'org.oriso.passage_blur.removed $msg:hs'
							}
						}
					})
				},
				demoted,
				''
			)
		).toBeNull();
	});

	it('ignores every other redaction', () => {
		expect(formatMatrixTimelineEvent(redaction(), room, '')).toBeNull();
		expect(
			formatMatrixTimelineEvent(redaction('spam'), room, '')
		).toBeNull();
	});

	it('shows nothing for the redacted blur itself (not "gelöscht")', () => {
		const formatted = formatMatrixTimelineEvent(
			{
				...makeEvent({}),
				getType: () => 'm.room.encrypted',
				isRedacted: () => true,
				getUnsigned: () => ({
					redacted_because: {
						sender: '@karina:hs',
						content: {
							reason: 'org.oriso.passage_blur.removed $msg:hs'
						}
					}
				})
			},
			room,
			''
		);
		expect(formatted).toBeNull();
	});

	it('trusts the marker only from a room moderator (no spoofed notice)', () => {
		expect(
			formatMatrixTimelineEvent(
				redaction('org.oriso.passage_blur.removed $msg:hs', '@kala:hs'),
				room,
				''
			)
		).toBeNull();
		const ownDeleted = formatMatrixTimelineEvent(
			{
				...makeEvent({}),
				getSender: () => '@kala:hs',
				isRedacted: () => true,
				getUnsigned: () => ({
					redacted_because: {
						sender: '@kala:hs',
						content: {
							reason: 'org.oriso.passage_blur.removed $x:hs'
						}
					}
				})
			},
			room,
			''
		);
		expect(ownDeleted?.t).toBe('rm');
	});
});

describe('forwarded messages (P1 v2.0.21, FE#2926)', () => {
	it('carries who wrote a forwarded message and when', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({
				'msgtype': 'm.text',
				'body': 'Hallo',
				'org.oriso.forwarded': {
					senderName: 'Marge Simpson',
					ts: 1765400000000
				}
			}),
			null,
			'encrypted'
		);
		expect(formatted.forwarded).toEqual({
			senderName: 'Marge Simpson',
			ts: 1765400000000
		});
	});

	it.each([
		[{ senderName: 'Marge', ts: 1765400000000, eventId: '$a' }, '$a'],
		[{ senderName: 'Marge', ts: 1765400000000 }, null],
		[{ senderName: 7 }, null]
	])(
		'says which message a copy was made from, or that it is not known (#2976)',
		(marker, expected) => {
			const formatted = formatMatrixTimelineEvent(
				makeEvent({
					'msgtype': 'm.text',
					'body': 'Hallo',
					'org.oriso.forwarded': marker
				}),
				null,
				'encrypted'
			);
			expect(formatted.forwardOriginEventId).toBe(expected);
		}
	);

	it('marks an m.notice so it cannot be picked for forwarding', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.notice', body: 'Wartung' }),
			null,
			'encrypted'
		);
		expect(formatted.isNotice).toBe(true);
	});

	it('an ordinary message is not marked as forwarded', () => {
		const formatted = formatMatrixTimelineEvent(
			makeEvent({ msgtype: 'm.text', body: 'Hallo' }),
			null,
			'encrypted'
		);
		expect(formatted.forwarded).toBeUndefined();
		expect(formatted).not.toHaveProperty('forwardOriginEventId');
	});
});
