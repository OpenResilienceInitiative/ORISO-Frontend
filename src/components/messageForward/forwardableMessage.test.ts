import { describe, expect, it } from 'vite-plus/test';
import { isForwardableMessage, mayHoldPicture } from './forwardableMessage';

describe('isForwardableMessage', () => {
	it('allows text and files', () => {
		expect(isForwardableMessage({ _id: '$1', message: 'Hallo' })).toBe(
			true
		);
		expect(
			isForwardableMessage({ _id: '$1', message: '', attachments: [{}] })
		).toBe(true);
	});

	it.each([
		['a local echo', { _id: 'local-1', message: 'x' }],
		['a deleted message', { _id: '$1', message: '', t: 'rm' }],
		['a call card', { _id: '$1', message: 'x', callLifecycle: {} }],
		[
			'an unreadable message',
			{ _id: '$1', message: 'x', undecryptableReason: 'missing-key' }
		],
		[
			'a message still sending',
			{ _id: '$1', message: 'x', isTemporary: true }
		],
		[
			'a platform notice',
			{ _id: '$1', message: '[SYSTEM_NOTIFICATION] {"title":"t"}' }
		],
		[
			'supervisor feedback',
			{ _id: '$1', message: '[SUPERVISOR_FEEDBACK] gut' }
		],
		[
			'a message for some people only',
			{ _id: '$1', message: '[VISIBLE_TO:@a:x] nur für dich' }
		],
		['an empty message', { _id: '$1', message: '  ' }],
		[
			'a bot or server notice',
			{ _id: '$1', message: 'Wartung', isNotice: true }
		],
		[
			'a message with a moderator blur',
			{ _id: '$1', message: 'Name: Lisa', passageBlurs: [{ start: 6 }] }
		],
		[
			'answered passages',
			{
				_id: '$1',
				message: 'Antwort',
				passageReplies: [{ eventId: '$0' }]
			}
		]
	])('refuses %s', (_label, message) => {
		expect(isForwardableMessage(message as any)).toBe(false);
	});
});

describe('mayHoldPicture (#2976)', () => {
	const messages = [
		{ _id: '$text' },
		{ _id: '$pdf', attachments: [{ type: 'file' }] },
		{ _id: '$photo', attachments: [{ type: 'image' }] },
		{ _id: '$legacy', file: { type: 'image/png' } }
	];
	it.each([
		[['$text', '$pdf'], false],
		[['$text', '$photo'], true],
		[['$legacy'], true],
		[['$not-loaded'], true]
	])('%j -> %s', (ids, expected) => {
		expect(mayHoldPicture(messages, ids)).toBe(expected);
	});
});
