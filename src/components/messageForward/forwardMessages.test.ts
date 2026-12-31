import { describe, expect, it, vi } from 'vite-plus/test';
import { FORWARD_CONTENT_KEY } from './forwardContent';
import { deliveryKey, forwardMessages } from './forwardMessages';

interface FakeEventOptions {
	type?: string;
	sender?: string;
	ts?: number;
	redacted?: boolean;
	utd?: boolean;
	/** Wire content differs from the clear one (encrypted events). */
	wire?: Record<string, unknown>;
}

const event = (
	id: string,
	content: Record<string, unknown>,
	extra: FakeEventOptions = {}
) => ({
	getId: () => id,
	getType: () => extra.type ?? 'm.room.message',
	getSender: () => extra.sender ?? '@marge:x',
	getTs: () => extra.ts ?? 1765400000000,
	isRedacted: () => Boolean(extra.redacted),
	isDecryptionFailure: () => Boolean(extra.utd),
	getClearContent: () => content,
	getContent: () => content,
	getWireContent: () => extra.wire ?? content
});

const roomWith = (events: ReturnType<typeof event>[]) => ({
	findEventById: (id: string) => events.find((e) => e.getId() === id),
	getMember: (userId: string) =>
		userId === '@marge:x' ? { name: 'Marge Simpson' } : null,
	getLiveTimeline: () => ({ getEvents: () => events })
});

const ok = () => vi.fn().mockResolvedValue({ event_id: '$new' });

const forwardOne = async (events: ReturnType<typeof event>[], send = ok()) => ({
	send,
	result: await forwardMessages({
		sourceRoom: roomWith(events) as any,
		eventIds: ['$1'],
		targetRoomIds: ['!a:x'],
		send
	})
});

describe('forwardMessages', () => {
	it('sends each message to each target in timeline order with its origin', async () => {
		const room = roomWith([
			event(
				'$2',
				{ msgtype: 'm.text', body: 'zwei' },
				{ ts: 1765400002000 }
			),
			event(
				'$1',
				{ msgtype: 'm.text', body: 'eins' },
				{ ts: 1765400001000 }
			)
		]);
		const send = ok();
		const result = await forwardMessages({
			sourceRoom: room as any,
			eventIds: ['$2', '$1'],
			targetRoomIds: ['!a:x', '!b:x'],
			send
		});
		expect(
			send.mock.calls.map(([roomId, content]) => [roomId, content.body])
		).toEqual([
			['!a:x', 'eins'],
			['!a:x', 'zwei'],
			['!b:x', 'eins'],
			['!b:x', 'zwei']
		]);
		expect(send.mock.calls[0][1][FORWARD_CONTENT_KEY]).toEqual({
			senderName: 'Marge Simpson',
			ts: 1765400001000,
			eventId: '$1'
		});
		expect(send.mock.calls[0][1]['m.mentions']).toEqual({});
		expect(result).toMatchObject({
			messages: 2,
			skipped: [],
			failedRoomIds: []
		});
		expect(result.delivered).toHaveLength(4);
	});

	it('never sends the words under a moderator blur', async () => {
		const { send, result } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'Name: Lisa, Adresse …' }),
			event(
				'$blur',
				{
					'm.relates_to': {
						rel_type: 'org.oriso.passage_blur',
						event_id: '$1'
					},
					'start': 6,
					'length': 4
				},
				{ type: 'org.oriso.passage_blur' }
			)
		]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('keeps a message back while a related event cannot be decrypted (could be a blur)', async () => {
		const { send, result } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'Name: Lisa' }),
			event(
				'$hidden',
				{ msgtype: 'm.bad.encrypted' },
				{
					type: 'm.room.encrypted',
					utd: true,
					wire: {
						'algorithm': 'm.megolm.v1.aes-sha2',
						'm.relates_to': {
							rel_type: 'org.oriso.passage_blur',
							event_id: '$1'
						}
					}
				}
			)
		]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('keeps a message back when a related event failed to decrypt but reports a clear type', async () => {
		const { send, result } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'Name: Lisa' }),
			event(
				'$hidden',
				{ msgtype: 'm.bad.encrypted', body: '** Unable to decrypt **' },
				{
					type: 'm.room.message',
					utd: true,
					wire: {
						'm.relates_to': {
							rel_type: 'org.oriso.passage_blur',
							event_id: '$1'
						}
					}
				}
			)
		]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('does not throw on a body that is not a string', async () => {
		const { send, result } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: { toString: 0 } })
		]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('picks the later of two edits with the same time, as the timeline does', async () => {
		const edit = (id: string, body: string) =>
			event(
				id,
				{
					'msgtype': 'm.text',
					'body': `* ${body}`,
					'm.new_content': { msgtype: 'm.text', body },
					'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
				},
				{ ts: 1765400009000 }
			);
		const { send } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'Original' }),
			edit('$e1', 'erste'),
			edit('$e2', 'zweite')
		]);
		expect(send.mock.calls[0][1].body).toBe('zweite');
	});

	it('checks again before every send: a blur set while the first chat is served stops the rest', async () => {
		const events = [event('$1', { msgtype: 'm.text', body: 'Name: Lisa' })];
		const room = roomWith(events);
		const send = vi.fn(async () => {
			events.push(
				event(
					'$blur',
					{
						'm.relates_to': {
							rel_type: 'org.oriso.passage_blur',
							event_id: '$1'
						},
						'start': 6,
						'length': 4
					},
					{ type: 'org.oriso.passage_blur' }
				)
			);
			return { event_id: '$new' };
		});
		const result = await forwardMessages({
			sourceRoom: room as any,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x', '!b:x'],
			send
		});
		expect(send.mock.calls.map(([roomId]) => roomId)).toEqual(['!a:x']);
		expect(result.skipped).toEqual(['$1']);
		expect(result.messages).toBe(0);
	});

	it('re-checks against the current room after the client was replaced (token refresh)', async () => {
		const blur = event(
			'$blur',
			{
				'm.relates_to': {
					rel_type: 'org.oriso.passage_blur',
					event_id: '$1'
				},
				'start': 6,
				'length': 4
			},
			{ type: 'org.oriso.passage_blur' }
		);
		const message = () =>
			event('$1', { msgtype: 'm.text', body: 'Name: Lisa' });
		// The room captured up front stops syncing; the replacement client's
		// room already holds the blur that landed meanwhile.
		const staleRoom = roomWith([message()]);
		let current = staleRoom;
		const send = vi.fn(async () => {
			current = roomWith([message(), blur]);
			return { event_id: '$new' };
		});
		const result = await forwardMessages({
			sourceRoom: staleRoom as any,
			currentSourceRoom: () => current as any,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x', '!b:x'],
			send
		});
		expect(send.mock.calls.map(([roomId]) => roomId)).toEqual(['!a:x']);
		expect(result.skipped).toEqual(['$1']);
	});

	it('keeps everything back when the current source room is gone', async () => {
		const send = ok();
		const result = await forwardMessages({
			sourceRoom: roomWith([
				event('$1', { msgtype: 'm.text', body: 'eins' })
			]) as any,
			currentSourceRoom: () => null,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('forwards a reply with a malformed (non-string) body without throwing', async () => {
		const send = ok();
		const result = await forwardMessages({
			sourceRoom: roomWith([
				event('$1', {
					'msgtype': 'm.image',
					'body': { toString: 0 },
					'url': 'mxc://x/pic',
					'm.relates_to': { 'm.in_reply_to': { event_id: '$0' } }
				}),
				event('$2', { msgtype: 'm.text', body: 'zwei' })
			]) as any,
			eventIds: ['$1', '$2'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(send).toHaveBeenCalledTimes(2);
		expect(send.mock.calls[0][1].body).toBeUndefined();
		expect(send.mock.calls[0][1].url).toBe('mxc://x/pic');
		expect(result.failedRoomIds).toEqual([]);
	});

	it("builds each copy again right before the SDK send: a blur that lands during the sender's own waits stops it", async () => {
		const events = [event('$1', { msgtype: 'm.text', body: 'Name: Lisa' })];
		const sdkSend = vi.fn();
		const result = await forwardMessages({
			sourceRoom: roomWith(events) as any,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x'],
			send: async (_roomId, _content, rebuild) => {
				// e.g. waiting for room sync or device keys
				events.push(
					event(
						'$blur',
						{
							'm.relates_to': {
								rel_type: 'org.oriso.passage_blur',
								event_id: '$1'
							},
							'start': 6,
							'length': 4
						},
						{ type: 'org.oriso.passage_blur' }
					)
				);
				const content = rebuild();
				if (!content) {
					return null;
				}
				sdkSend(content);
				return { event_id: '$new' };
			}
		});
		expect(sdkSend).not.toHaveBeenCalled();
		expect(result).toMatchObject({ messages: 0, skipped: ['$1'] });
		expect(result.delivered).toEqual([]);
	});

	it('never forwards a bot or server notice (m.notice)', async () => {
		const { send, result } = await forwardOne([
			event('$1', { msgtype: 'm.notice', body: 'Wartung heute Abend' })
		]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('sees a blur kept in an older timeline after a live-timeline reset', async () => {
		const message = event('$1', { msgtype: 'm.text', body: 'Name: Lisa' });
		const blur = event(
			'$blur',
			{
				'm.relates_to': {
					rel_type: 'org.oriso.passage_blur',
					event_id: '$1'
				},
				'start': 6,
				'length': 4
			},
			{ type: 'org.oriso.passage_blur' }
		);
		const older = { getEvents: () => [message, blur] };
		const send = ok();
		const result = await forwardMessages({
			sourceRoom: {
				findEventById: (id: string) =>
					id === '$1' ? message : undefined,
				getMember: () => ({ name: 'Marge Simpson' }),
				// The live timeline was reset and no longer holds either event.
				getLiveTimeline: () => ({ getEvents: () => [] }),
				getUnfilteredTimelineSet: () => ({
					getTimelines: () => [older]
				})
			} as any,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('counts a message that reached every chosen chat even when a later one failed', async () => {
		const room = roomWith([
			event(
				'$1',
				{ msgtype: 'm.text', body: 'a' },
				{ ts: 1765400001000 }
			),
			event('$2', { msgtype: 'm.text', body: 'b' }, { ts: 1765400002000 })
		]);
		const send = vi.fn((roomId: string, content: { body?: string }) =>
			roomId === '!b:x' && content.body === 'b'
				? Promise.reject(new Error('offline'))
				: Promise.resolve({ event_id: '$new' })
		);
		const result = await forwardMessages({
			sourceRoom: room as any,
			eventIds: ['$1', '$2'],
			targetRoomIds: ['!a:x', '!b:x'],
			send
		});
		expect(result.failedRoomIds).toEqual(['!b:x']);
		expect(result.messages).toBe(1);
	});

	it('forwards again once the blur was lifted', async () => {
		const { result } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'ok' }),
			event(
				'$blur',
				{},
				{ type: 'org.oriso.passage_blur', redacted: true }
			)
		]);
		expect(result).toMatchObject({ messages: 1, skipped: [] });
	});

	it('forwards the newest edit, never the original wording', async () => {
		const { send } = await forwardOne([
			event('$1', {
				msgtype: 'm.text',
				body: 'Frau Müller, Hauptstr. 5'
			}),
			event(
				'$e1',
				{
					'msgtype': 'm.text',
					'body': '* die Klientin, Hauptstr.',
					'm.new_content': {
						msgtype: 'm.text',
						body: 'die Klientin, Hauptstr.'
					},
					'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
				},
				{ ts: 1765400005000 }
			),
			event(
				'$e2',
				{
					'msgtype': 'm.text',
					'body': '* die Klientin',
					'm.new_content': {
						msgtype: 'm.text',
						body: 'die Klientin'
					},
					'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
				},
				{ ts: 1765400009000 }
			)
		]);
		expect(send.mock.calls[0][1].body).toBe('die Klientin');
	});

	it('ignores an "edit" by someone else', async () => {
		const { send } = await forwardOne([
			event('$1', { msgtype: 'm.text', body: 'Original' }),
			event(
				'$e1',
				{
					'msgtype': 'm.text',
					'body': '* fake',
					'm.new_content': { msgtype: 'm.text', body: 'fake' },
					'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
				},
				{ sender: '@other:x', ts: 1765400009000 }
			)
		]);
		expect(send.mock.calls[0][1].body).toBe('Original');
	});

	it('drops the quote of the message a reply answered', async () => {
		const { send } = await forwardOne([
			event('$1', {
				'msgtype': 'm.text',
				'body': '> <@lisa:x> geheime Frage\n\nMach ich',
				'format': 'org.matrix.custom.html',
				'formatted_body': '<mx-reply>geheime Frage</mx-reply>Mach ich',
				'm.relates_to': { 'm.in_reply_to': { event_id: '$0' } }
			})
		]);
		const content = send.mock.calls[0][1];
		expect(content.body).toBe('Mach ich');
		expect(content.formatted_body).toBeUndefined();
		expect(content['m.relates_to']).toBeUndefined();
	});

	it.each([
		['a deleted message', event('$1', {}, { redacted: true })],
		[
			'a message this device cannot read',
			event('$1', { msgtype: 'm.bad.encrypted' }, { utd: true })
		],
		['a reaction', event('$1', { key: '👍' }, { type: 'm.reaction' })],
		[
			'an edit event itself',
			event('$1', {
				'msgtype': 'm.text',
				'body': '* x',
				'm.relates_to': { rel_type: 'm.replace', event_id: '$0' }
			})
		],
		['a message without text or file', event('$1', { msgtype: 'm.text' })],
		[
			'a message for some people only',
			event('$1', {
				msgtype: 'm.text',
				body: '[VISIBLE_TO:@a:x] nur für dich'
			})
		],
		[
			'a restriction hidden in the HTML',
			event('$1', {
				msgtype: 'm.text',
				body: 'hi',
				formatted_body: '[VISIBLE_TO:@a:x] vertraulich'
			})
		],
		[
			'a platform notice',
			event('$1', {
				msgtype: 'm.text',
				body: '[SYSTEM_NOTIFICATION] {"title":"x"}'
			})
		],
		[
			'supervisor feedback',
			event('$1', {
				msgtype: 'm.text',
				body: '[SUPERVISOR_FEEDBACK] gut'
			})
		],
		[
			'answered passages (they quote other messages)',
			event('$1', {
				'msgtype': 'm.text',
				'body': '> Zitat\n\nAntwort',
				'org.oriso.passage_replies': [{ eventId: '$0' }]
			})
		],
		[
			'a call card',
			event('$1', { msgtype: 'org.oriso.call.lifecycle', body: 'call' })
		]
	])('skips %s', async (_label, e) => {
		const { send, result } = await forwardOne([e]);
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('skips an id that is not in the room', async () => {
		const send = ok();
		const result = await forwardMessages({
			sourceRoom: roomWith([]) as any,
			eventIds: ['$gone'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(result.skipped).toEqual(['$gone']);
	});

	it('reports a failed chat, still serves the others, and a retry sends nothing twice', async () => {
		const room = roomWith([
			event(
				'$1',
				{ msgtype: 'm.text', body: 'a' },
				{ ts: 1765400001000 }
			),
			event('$2', { msgtype: 'm.text', body: 'b' }, { ts: 1765400002000 })
		]);
		const send = vi.fn((roomId: string) =>
			roomId === '!b:x'
				? Promise.reject(new Error('offline'))
				: Promise.resolve({ event_id: '$new' })
		);
		const first = await forwardMessages({
			sourceRoom: room as any,
			eventIds: ['$1', '$2'],
			targetRoomIds: ['!a:x', '!b:x', '!c:x'],
			send
		});
		expect(first.failedRoomIds).toEqual(['!b:x']);
		expect(first.messages).toBe(0);
		expect(first.delivered).toEqual(
			expect.arrayContaining([
				deliveryKey('!a:x', '$1'),
				deliveryKey('!a:x', '$2'),
				deliveryKey('!c:x', '$1'),
				deliveryKey('!c:x', '$2')
			])
		);

		const retrySend = ok();
		const retry = await forwardMessages({
			sourceRoom: room as any,
			eventIds: ['$1', '$2'],
			targetRoomIds: ['!a:x', '!b:x', '!c:x'],
			send: retrySend,
			alreadyDelivered: new Set(first.delivered)
		});
		expect(retrySend.mock.calls.map(([roomId]) => roomId)).toEqual([
			'!b:x',
			'!b:x'
		]);
		expect(retry).toMatchObject({ messages: 2, failedRoomIds: [] });
	});
});
