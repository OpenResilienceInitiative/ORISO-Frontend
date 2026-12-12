import { describe, expect, it } from 'vite-plus/test';
import {
	FORWARD_CONTENT_KEY,
	buildForwardedContent,
	readForwardOrigin
} from './forwardContent';

const origin = { senderName: 'Marge Simpson', ts: 1765400000000 };

describe('buildForwardedContent', () => {
	it('copies the text and adds who wrote it and when', () => {
		expect(
			buildForwardedContent(
				{
					msgtype: 'm.text',
					body: 'Hallo Team',
					formatted_body: '<b>Hallo</b> Team',
					format: 'org.matrix.custom.html'
				},
				origin
			)
		).toEqual({
			'msgtype': 'm.text',
			'body': 'Hallo Team',
			'formatted_body': '<b>Hallo</b> Team',
			'format': 'org.matrix.custom.html',
			'm.mentions': {},
			[FORWARD_CONTENT_KEY]: origin
		});
	});

	it('keeps an encrypted file and its key, so the file is not uploaded again (Frank F3: A)', () => {
		const file = {
			url: 'mxc://dev/abc',
			key: { k: 'secret', alg: 'A256CTR' },
			iv: 'iv',
			hashes: { sha256: 'h' },
			v: 'v2'
		};
		const content = buildForwardedContent(
			{
				msgtype: 'm.image',
				body: 'plan.png',
				filename: 'plan.png',
				file,
				info: { mimetype: 'image/png', size: 10, w: 4, h: 3 }
			},
			origin
		);
		expect(content.file).toEqual(file);
		expect(content.info).toEqual({
			mimetype: 'image/png',
			size: 10,
			w: 4,
			h: 3
		});
		expect(content.msgtype).toBe('m.image');
	});

	it('drops relations, mentions and edits that only mean something in the source room', () => {
		const content = buildForwardedContent(
			{
				'msgtype': 'm.text',
				'body': 'Antwort',
				'm.relates_to': { rel_type: 'm.thread', event_id: '$root' },
				'm.mentions': { user_ids: ['@x:y'] },
				'm.new_content': { body: 'x' },
				'org.oriso.passage_replies': [{ eventId: '$p' }]
			},
			origin
		);
		expect(Object.keys(content).sort()).toEqual(
			['body', 'msgtype', 'm.mentions', FORWARD_CONTENT_KEY].sort()
		);
	});

	it('keeps the first origin when a forwarded message is forwarded again', () => {
		const first = buildForwardedContent(
			{ msgtype: 'm.text', body: 'x' },
			origin
		);
		const again = buildForwardedContent(first, {
			senderName: 'Herb Powell',
			ts: 1765500000000
		});
		expect(readForwardOrigin(again)).toEqual(origin);
	});

	it('drops a sender-set media verdict other than blocked', () => {
		const content = buildForwardedContent(
			{
				msgtype: 'm.file',
				body: 'a.pdf',
				url: 'mxc://dev/a',
				info: {
					'mimetype': 'application/pdf',
					'org.oriso.media_check_state': 'clean'
				}
			},
			origin
		);
		expect(content.info).toEqual({ mimetype: 'application/pdf' });
	});
});

describe('readForwardOrigin', () => {
	it('reads a valid origin', () => {
		expect(readForwardOrigin({ [FORWARD_CONTENT_KEY]: origin })).toEqual(
			origin
		);
	});

	it.each([
		undefined,
		{},
		{ [FORWARD_CONTENT_KEY]: 'x' },
		{ [FORWARD_CONTENT_KEY]: { senderName: '', ts: 1 } },
		{ [FORWARD_CONTENT_KEY]: { senderName: 'A', ts: 'yesterday' } },
		{ [FORWARD_CONTENT_KEY]: { senderName: 'A', ts: 1 } },
		{ [FORWARD_CONTENT_KEY]: { senderName: 'A', ts: 8.64e15 } }
	])('ignores a malformed origin %#', (content) => {
		expect(readForwardOrigin(content)).toBeNull();
	});

	it('does not throw on a sender name that is not a string', () => {
		expect(
			readForwardOrigin({
				[FORWARD_CONTENT_KEY]: {
					senderName: { toString: 0 } as any,
					ts: origin.ts
				}
			})
		).toBeNull();
	});

	it('cuts an over-long sender name', () => {
		const long = 'x'.repeat(500);
		expect(
			readForwardOrigin({
				[FORWARD_CONTENT_KEY]: { senderName: long, ts: origin.ts }
			})?.senderName.length
		).toBe(120);
	});
});
