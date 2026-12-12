// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import {
	buildEditContext,
	canSeeQuotedMessage,
	comparableRecipientIds,
	buildReplyQuoteContext,
	buildReplyQuotePreview,
	REPLY_QUOTE_PREVIEW_MAX_LENGTH
} from './replyQuote';

const RAW_TOKEN_PATTERN = /\[\[|\[\/|\[hl:|\[align:/;

const alignedMessage = {
	_id: '$event:matrix.test',
	displayName: 'sabine98',
	username: 'sabine98',
	message:
		'[[align:left]]<p>Hallo, ich bin ungewollt schwanger.</p>[[/align]]'
};

describe('buildReplyQuoteContext (#978)', () => {
	it('renders the quote preview without any raw alignment markup', () => {
		const quote = buildReplyQuoteContext(alignedMessage);

		expect(quote.text).toBe('Hallo, ich bin ungewollt schwanger.');
		expect(quote.text).not.toMatch(RAW_TOKEN_PATTERN);
		expect(quote.eventId).toBe('$event:matrix.test');
		expect(quote.author).toBe('sabine98');
	});

	it('drops highlight tokens and ORISO prefixes as well', () => {
		const quote = buildReplyQuoteContext({
			_id: '1',
			username: 'consultant',
			message:
				'[VISIBLE_TO:abc][[align:center]]<p>[[hl:#ffff00]]wichtig[[/hl]]</p>[[/align]]'
		});

		expect(quote.text).toBe('wichtig');
		expect(quote.text).not.toMatch(RAW_TOKEN_PATTERN);
	});

	it('falls back to the username when no display name is set', () => {
		expect(
			buildReplyQuoteContext({
				_id: '1',
				username: 'consultant',
				message: 'plain'
			}).author
		).toBe('consultant');
	});
});

describe('buildReplyQuotePreview (#978)', () => {
	it('strips markup and caps the in-bubble preview length', () => {
		const preview = buildReplyQuotePreview({
			username: 'sabine98',
			message: `[[align:left]]<p>${'a'.repeat(400)}</p>[[/align]]`
		});

		expect(preview.text).toHaveLength(REPLY_QUOTE_PREVIEW_MAX_LENGTH);
		expect(preview.text).not.toMatch(RAW_TOKEN_PATTERN);
	});
});

describe('buildEditContext (#978)', () => {
	it('hands the composer editor HTML instead of transport tokens', () => {
		const edit = buildEditContext(alignedMessage);

		expect(edit.text).not.toMatch(RAW_TOKEN_PATTERN);
		expect(edit.text).toContain('text-align: left');
		expect(edit.text).toContain('Hallo, ich bin ungewollt schwanger.');
	});

	it('does not leak tokens for an attachment-only body', () => {
		const edit = buildEditContext({
			_id: '2',
			username: 'consultant',
			message: '[[align:left]]voice-message-123-s10.webm[[/align]]'
		});

		expect(edit.text).not.toMatch(RAW_TOKEN_PATTERN);
		expect(edit.text).toContain('voice-message-123-s10.webm');
	});

	it('keeps the original visibility and supervision prefix outside the editor', () => {
		const edit = buildEditContext({
			_id: '3',
			message:
				'[VISIBLE_TO:member-1] [SUPERVISOR_FEEDBACK] <p>Private note</p>'
		});

		expect(edit.text).toBe('<p>Private note</p>');
		expect(edit.transportPrefix).toBe(
			'[VISIBLE_TO:member-1] [SUPERVISOR_FEEDBACK]'
		);
	});
});

// The composer no longer narrows an audience (product owner, 11 Dec 2026), so
// every reply goes to the whole room. A quote of an older message that was
// sent to only some people must not show its text to anyone else.
describe('canSeeQuotedMessage (older VISIBLE_TO messages)', () => {
	const viewer = (...ids: string[]) =>
		new Set(ids.flatMap((id) => [...comparableRecipientIds(id)]));
	const restricted = buildReplyQuotePreview({
		message: '[VISIBLE_TO:@a:example.org] secret',
		displayName: 'B',
		username: 'b',
		userId: '@b:example.org'
	});

	it('carries the recipients and the author of the quoted message', () => {
		expect(restricted.visibleToUserIds).toEqual(['@a:example.org']);
		expect(restricted.authorIds).toEqual(['@b:example.org']);
	});

	it('shows the quote to a listed recipient', () => {
		expect(canSeeQuotedMessage(restricted, viewer('@a:example.org'))).toBe(
			true
		);
	});

	it('shows the quote to its author, known by the Matrix sender id', () => {
		expect(
			canSeeQuotedMessage(restricted, viewer('b'), '@b:example.org')
		).toBe(true);
	});

	it('never takes a viewer for the author by a name', () => {
		// Someone whose display name or username is the author's name is
		// not the author.
		expect(canSeeQuotedMessage(restricted, viewer('b', 'B'))).toBe(false);
		expect(
			canSeeQuotedMessage(restricted, viewer('b'), '@c:example.org')
		).toBe(false);
		// Matrix server names are case-sensitive: another server, another user.
		expect(
			canSeeQuotedMessage(restricted, viewer('b'), '@b:EXAMPLE.ORG')
		).toBe(false);
	});

	it('hides the quote from anyone else in the room', () => {
		expect(canSeeQuotedMessage(restricted, viewer('@c:example.org'))).toBe(
			false
		);
	});

	it('shows an ordinary quote to everyone', () => {
		expect(
			canSeeQuotedMessage(
				buildReplyQuotePreview({ message: 'hello', username: 'b' }),
				viewer('@c:example.org')
			)
		).toBe(true);
	});
});
