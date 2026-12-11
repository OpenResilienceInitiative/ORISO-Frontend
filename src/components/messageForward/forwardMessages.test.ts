import { describe, expect, it, vi } from 'vite-plus/test';
import { FORWARD_CONTENT_KEY } from './forwardContent';
import { forwardMessages } from './forwardMessages';

const event = (
	id: string,
	content: Record<string, unknown>,
	extra: Partial<Record<string, any>> = {}
) => ({
	getId: () => id,
	getType: () => extra.type ?? 'm.room.message',
	getSender: () => extra.sender ?? '@marge:x',
	getTs: () => extra.ts ?? 1000,
	isRedacted: () => Boolean(extra.redacted),
	isDecryptionFailure: () => Boolean(extra.utd),
	getClearContent: () => content,
	getContent: () => content
});

const roomWith = (events: any[]) => ({
	findEventById: (id: string) => events.find((e) => e.getId() === id),
	getMember: (userId: string) =>
		userId === '@marge:x' ? { name: 'Marge Simpson' } : null,
	getLiveTimeline: () => ({ getEvents: () => events })
});

describe('forwardMessages', () => {
	it('sends each message to each target in timeline order with its origin', async () => {
		const room = roomWith([
			event('$2', { msgtype: 'm.text', body: 'zwei' }, { ts: 2000 }),
			event('$1', { msgtype: 'm.text', body: 'eins' }, { ts: 1000 })
		]);
		const send = vi.fn().mockResolvedValue({ event_id: '$new' });
		const result = await forwardMessages({
			sourceRoom: room,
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
			ts: 1000
		});
		expect(result).toEqual({ sent: 4, skipped: [] });
	});

	it('never sends the words under a moderator blur', async () => {
		const room = roomWith([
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
		const send = vi.fn();
		const result = await forwardMessages({
			sourceRoom: room,
			eventIds: ['$1'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(send).not.toHaveBeenCalled();
		expect(result).toEqual({ sent: 0, skipped: ['$1'] });
	});

	it('forwards again once the blur was lifted', async () => {
		const room = roomWith([
			event('$1', { msgtype: 'm.text', body: 'ok' }),
			event(
				'$blur',
				{
					'm.relates_to': {
						rel_type: 'org.oriso.passage_blur',
						event_id: '$1'
					},
					'start': 0,
					'length': 1
				},
				{ type: 'org.oriso.passage_blur', redacted: true }
			)
		]);
		const send = vi.fn().mockResolvedValue({});
		expect(
			await forwardMessages({
				sourceRoom: room,
				eventIds: ['$1'],
				targetRoomIds: ['!a:x'],
				send
			})
		).toEqual({ sent: 1, skipped: [] });
	});

	it.each([
		['a deleted message', event('$1', {}, { redacted: true })],
		[
			'a message this device cannot read',
			event('$1', { msgtype: 'm.bad.encrypted' }, { utd: true })
		],
		['a reaction', event('$1', { key: '👍' }, { type: 'm.reaction' })],
		[
			'an edit',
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
		]
	])('skips %s', async (_label, e) => {
		const send = vi.fn();
		const result = await forwardMessages({
			sourceRoom: roomWith([e]),
			eventIds: ['$1'],
			targetRoomIds: ['!a:x'],
			send
		});
		expect(send).not.toHaveBeenCalled();
		expect(result.skipped).toEqual(['$1']);
	});

	it('skips an id that is not in the room', async () => {
		const send = vi.fn();
		expect(
			await forwardMessages({
				sourceRoom: roomWith([]),
				eventIds: ['$gone'],
				targetRoomIds: ['!a:x'],
				send
			})
		).toEqual({ sent: 0, skipped: ['$gone'] });
	});

	it('stops at the first failed send and reports it', async () => {
		const room = roomWith([event('$1', { msgtype: 'm.text', body: 'a' })]);
		const send = vi.fn().mockRejectedValue(new Error('offline'));
		await expect(
			forwardMessages({
				sourceRoom: room,
				eventIds: ['$1'],
				targetRoomIds: ['!a:x', '!b:x'],
				send
			})
		).rejects.toThrow('offline');
		expect(send).toHaveBeenCalledTimes(1);
	});
});
