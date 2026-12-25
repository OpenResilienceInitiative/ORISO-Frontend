// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { MatrixEvent } from 'matrix-js-sdk';
import {
	buildMatrixActivityTextPreview,
	getMatrixActivityPreviewKind
} from './matrixActivityPreview';

describe('buildMatrixActivityTextPreview', () => {
	it('shows composer transport text without alignment or HTML markup', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				msgtype: 'm.text',
				body: '[[align:left]]<p>Hallo Lisa, dies ist eine <strong>Testnachricht</strong>.</p>[[/align]]'
			})
		};
		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Marge',
				'New message'
			)
		).toBe('Marge: Hallo Lisa, dies ist eine Testnachricht.');
	});

	const labels = {
		image: 'Image',
		file: 'File',
		audio: 'Audio message',
		video: 'Video',
		notice: 'Notice',
		userLeftChat: 'User has left the chat',
		systemNotification: 'System notification',
		unsupported: 'Unsupported message',
		undecryptable: 'Message encrypted',
		undecryptableMissingKey: 'Earlier message not available on this device',
		pending: 'Waiting for decryption',
		roomUnavailable: 'Conversation unavailable on this device',
		eventUnavailable: 'Message unavailable in local history'
	};
	it('shows the first-response greeting instead of its serialized envelope', () => {
		const event = new MatrixEvent({
			type: 'm.room.message',
			content: {
				msgtype: 'm.text',
				body: '[SYSTEM_NOTIFICATION]{"type":"FIRST_RESPONSE","version":1,"bausteine":[{"id":"greeting","body":"<p>Schön, dass Sie sich <strong>gemeldet</strong> haben.</p>"},{"id":"privacy","body":"Weitere Hinweise"}]}'
			}
		});

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event },
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Schön, dass Sie sich gemeldet haben.');
	});

	it('previews a first reply from the journey by its first text (ADR-036 decision 42)', () => {
		const event = new MatrixEvent({
			type: 'm.room.message',
			content: {
				msgtype: 'm.text',
				body: `[SYSTEM_NOTIFICATION]${JSON.stringify({
					type: 'FIRST_RESPONSE',
					version: 2,
					sections: [
						{ id: 'email', kind: 'fixed', module: 'email' },
						{
							id: 'u25',
							kind: 'panel',
							title: 'Neu bei U25',
							body: 'Wir antworten Dir bald.'
						}
					]
				})}`
			}
		});

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event },
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Wir antworten Dir bald.');
	});

	it.each([
		'{"type":"FIRST_RESPONSE","version":2,"bausteine":[{"id":"greeting","body":"Future body"}]}',
		'{"type":"FIRST_RESPONSE","bausteine":[{"id":"greeting","body":"Unversioned body"}]}'
	])('hides an unsupported first-response envelope: %s', (payload) => {
		const event = new MatrixEvent({
			type: 'm.room.message',
			content: {
				msgtype: 'm.text',
				body: `[SYSTEM_NOTIFICATION]${payload}`
			}
		});

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event },
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Unsupported message');
	});

	it('uses the localized notice label for a first response without valid blocks', () => {
		const event = new MatrixEvent({
			type: 'm.room.message',
			content: {
				msgtype: 'm.text',
				body: '[SYSTEM_NOTIFICATION]{"type":"FIRST_RESPONSE","version":1,"bausteine":[]}'
			}
		});

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event },
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Notice');
	});

	const systemNoticeEvent = (payload: Record<string, unknown>) =>
		new MatrixEvent({
			type: 'm.room.message',
			content: {
				msgtype: 'm.text',
				body: `[SYSTEM_NOTIFICATION]${JSON.stringify(payload)}`
			}
		});

	it('words USER_LEFT_CHAT by who ended the chat (#1838)', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				msgtype: 'm.text',
				body: `[SYSTEM_NOTIFICATION]${JSON.stringify({
					type: 'USER_LEFT_CHAT',
					username: 'trout_milan_8303',
					endedBy: 'CONSULTANT'
				})}`
			})
		};
		const chatEndedText = (endedBy: string | null) =>
			endedBy === 'CONSULTANT' ? 'You ended the chat' : 'other';
		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Spider',
				'New message',
				{ ...labels, chatEndedText }
			)
		).toBe('You ended the chat');
	});

	it('hands the notice username to the chat wording, so it can name the advice seeker (#2346)', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				msgtype: 'm.text',
				body: `[SYSTEM_NOTIFICATION]${JSON.stringify({
					type: 'USER_LEFT_CHAT',
					username: 'swallow_charlie_6032',
					endedBy: 'ADVICE_SEEKER'
				})}`
			})
		};
		const chatEndedText = (endedBy: string | null, username?: string) =>
			endedBy === 'ADVICE_SEEKER' && username
				? `${username} has left the chat`
				: 'User has left the chat';
		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Spider',
				'New message',
				{ ...labels, chatEndedText }
			)
		).toBe('swallow_charlie_6032 has left the chat');
	});

	it('shows the chat wording for USER_LEFT_CHAT, not its JSON or a sender', () => {
		const preview = buildMatrixActivityTextPreview(
			{
				status: 'resolved',
				event: systemNoticeEvent({
					type: 'USER_LEFT_CHAT',
					username: 'enc.abc'
				})
			},
			'User',
			'New message',
			labels
		);

		expect(preview).toBe('User has left the chat');
		expect(preview).not.toContain('{');
	});

	it('labels a system notice without text of its own instead of showing its JSON', () => {
		expect(
			buildMatrixActivityTextPreview(
				{
					status: 'resolved',
					event: systemNoticeEvent({
						type: 'CASE_HANDOVER_GRANTED',
						username: 'Counsellor'
					})
				},
				'Counsellor',
				'New message',
				labels
			)
		).toBe('System notification');
	});

	it('keeps the text of a system notice that has one, without a sender', () => {
		expect(
			buildMatrixActivityTextPreview(
				{
					status: 'resolved',
					event: systemNoticeEvent({
						type: 'CASE_HANDOVER_GRANTED',
						title: 'Granted',
						description: 'A new counsellor took over.'
					})
				},
				'Counsellor',
				'New message',
				labels
			)
		).toBe('A new counsellor took over.');
	});

	it.each([
		[
			{
				type: 'INQUIRY_ACCEPTED',
				description: 'Die Anfrage wurde angenommen.'
			},
			'The request was accepted.'
		],
		[
			{
				type: 'CASE_HANDOVER_GRANTED',
				username: 'Counsellor',
				description: 'Counsellor führt deine Beratung ab jetzt weiter.'
			},
			'New counsellor took over your case'
		]
	])(
		'words %j in the viewer language, not its stored text (#1844)',
		(payload, text) => {
			expect(
				buildMatrixActivityTextPreview(
					{ status: 'resolved', event: systemNoticeEvent(payload) },
					'Counsellor',
					'New message',
					{
						...labels,
						inquiryAccepted: 'The request was accepted.',
						caseHandoverTakenOver:
							'New counsellor took over your case'
					}
				)
			).toBe(text);
		}
	);
	it('renders the sender and normalized plain-text body of the resolved event', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				body: 'First line\n\nSecond   line',
				format: 'org.matrix.custom.html',
				formatted_body: '<strong>must not be rendered</strong>'
			})
		};

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message'
			)
		).toBe('Lisa: First line Second line');
	});

	it('uses the Matrix edit replacement body when present', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				'body': '* old text',
				'm.new_content': { body: 'corrected text' }
			})
		};

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message'
			)
		).toBe('Lisa: corrected text');
	});

	it.each([
		['pending-decryption', 'Waiting for decryption'],
		['room-unavailable', 'Conversation unavailable on this device'],
		['event-unavailable', 'Message unavailable in local history']
	])('uses an explicit localized %s fallback', (status, expected) => {
		const resolution =
			status === 'pending-decryption'
				? { status, event: {} }
				: { status };

		expect(
			buildMatrixActivityTextPreview(
				resolution as any,
				'Lisa',
				'New message',
				labels
			)
		).toBe(expected);
	});

	it.each([
		['m.image', 'Image', 'image'],
		['m.file', 'File', 'file'],
		['m.audio', 'Audio message', 'audio'],
		['m.video', 'Video', 'video'],
		['m.notice', 'Notice', 'notice']
	])('uses a safe localized label for %s', (msgtype, expected, kind) => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({
				msgtype,
				body: 'sensitive filename or notice body',
				url: 'mxc://secret',
				file: { key: { k: 'secret-key' } }
			})
		};

		const preview = buildMatrixActivityTextPreview(
			{ status: 'resolved', event } as any,
			'Lisa',
			'New message',
			labels
		);

		expect(preview).toBe(`Lisa: ${expected}`);
		expect(preview).not.toContain('sensitive');
		expect(preview).not.toContain('mxc://');
		expect(preview).not.toContain('secret-key');
		expect(
			getMatrixActivityPreviewKind({ status: 'resolved', event } as any)
		).toBe(kind);
	});

	it.each([
		[
			'm.bad.encrypted content',
			{
				getType: () => 'm.room.message',
				getContent: () => ({
					msgtype: 'm.bad.encrypted',
					body: '** Unable to decrypt: DecryptionError **'
				})
			}
		],
		[
			'isDecryptionFailure()',
			{
				getType: () => 'm.room.message',
				getContent: () => ({}),
				isDecryptionFailure: () => true
			}
		]
	])(
		'names a message this device cannot decrypt as the chat does (%s)',
		(_case, event) => {
			const preview = buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message',
				labels
			);
			expect(preview).toBe('Lisa: Message encrypted');
			expect(preview).not.toContain('Unable to decrypt');
			expect(
				getMatrixActivityPreviewKind({
					status: 'resolved',
					event
				} as any)
			).toBe('undecryptable');
		}
	);

	it('names a message whose key is missing on this device honestly (#1827)', () => {
		const event = {
			getType: () => 'm.room.encrypted',
			getContent: () => ({ msgtype: 'm.bad.encrypted' }),
			isDecryptionFailure: () => true,
			decryptionFailureReason: 'MEGOLM_UNKNOWN_INBOUND_SESSION_ID'
		};
		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Earlier message not available on this device');
	});

	it('keeps the generic wording for other decryption failures (#1827)', () => {
		const event = {
			getType: () => 'm.room.encrypted',
			getContent: () => ({ msgtype: 'm.bad.encrypted' }),
			isDecryptionFailure: () => true,
			decryptionFailureReason: 'UNKNOWN_ERROR'
		};
		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Message encrypted');
	});

	it('falls back safely for an unsupported Matrix message type', () => {
		const event = {
			getType: () => 'm.room.message',
			getContent: () => ({ msgtype: 'm.location', body: 'private place' })
		};

		expect(
			buildMatrixActivityTextPreview(
				{ status: 'resolved', event } as any,
				'Lisa',
				'New message',
				labels
			)
		).toBe('Lisa: Unsupported message');
		expect(
			getMatrixActivityPreviewKind({ status: 'resolved', event } as any)
		).toBe('unsupported');
	});
});
