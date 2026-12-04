import { describe, expect, it } from 'vite-plus/test';
import {
	composerDraftAfterSend,
	composerHtmlSentWithEnquiry,
	composerTextTypedDuringSend,
	resolveComposerMessageSnapshot,
	shouldPreserveComposerAfterRetry
} from './composerMessageSnapshot';

describe('resolveComposerMessageSnapshot', () => {
	it('keeps an emptied editor from sending the previous React draft', () => {
		expect(
			resolveComposerMessageSnapshot(
				'<p></p>',
				'<p>Queued counselor reply</p>'
			)
		).toBe('<p></p>');
	});

	it('falls back to composer state when the live editor is unavailable', () => {
		expect(
			resolveComposerMessageSnapshot(
				undefined,
				'<p>Queued counselor reply</p>'
			)
		).toBe('<p>Queued counselor reply</p>');
	});

	it('prefers the live editor snapshot when it contains text', () => {
		expect(
			resolveComposerMessageSnapshot(
				'<p>Live counselor reply</p>',
				'<p>Stale reply</p>'
			)
		).toBe('<p>Live counselor reply</p>');
	});

	it('treats non-breaking spaces as empty content', () => {
		expect(
			resolveComposerMessageSnapshot(
				'<p>&nbsp;</p>',
				'<p>Reply from state</p>'
			)
		).toBe('<p>&nbsp;</p>');
	});

	it('preserves a different in-progress draft while retrying an older message', () => {
		expect(
			shouldPreserveComposerAfterRetry(
				'<p>My new draft</p>',
				'My failed message'
			)
		).toBe(true);
	});

	it('allows clearing when the composer still contains the retried message', () => {
		expect(
			shouldPreserveComposerAfterRetry(
				'<p>My failed message</p>',
				'My failed message'
			)
		).toBe(false);
	});

	it('compares encoded HTML entities consistently', () => {
		expect(
			shouldPreserveComposerAfterRetry('<p>A &amp; B</p>', 'A & B')
		).toBe(false);
	});

	it('does not throw on malformed or out-of-range numeric entities', () => {
		expect(() =>
			shouldPreserveComposerAfterRetry(
				'<p>Broken &#99999999; entity</p>',
				'Broken &#99999999; entity'
			)
		).not.toThrow();
	});
});

// Dev test 2 Dec 2026: text typed while the first enquiry message was still
// sending was discarded with it.
describe('composerTextTypedDuringSend', () => {
	const sent = '<p>Guten Tag, ich habe eine Mahnung bekommen.</p>';

	it('leaves nothing when the composer still shows what was sent', () => {
		expect(composerTextTypedDuringSend(sent, sent)).toBe('');
		expect(composerTextTypedDuringSend(`${sent} `, sent)).toBe('');
	});

	it('keeps new paragraphs written below the sent text', () => {
		expect(
			composerTextTypedDuringSend(
				`${sent}<p>Noch eine Frage zur Rate.</p>`,
				sent
			)
		).toBe('<p>Noch eine Frage zur Rate.</p>');
	});

	it('keeps text written on in the last sent paragraph', () => {
		expect(
			composerTextTypedDuringSend(
				'<p>Guten Tag, ich habe eine Mahnung bekommen. Und noch was.</p>',
				sent
			)
		).toBe('<p>Und noch was.</p>');
		expect(
			composerTextTypedDuringSend(
				'<p>Guten Tag, ich habe eine Mahnung bekommen.<br>Zweite Zeile</p>',
				sent
			)
		).toBe('<p>Zweite Zeile</p>');
	});

	// Review of #2776: what cannot be told apart from the sent text is
	// cleared as before this fix, so nothing goes out twice.
	it('clears the composer when the sent text itself was changed', () => {
		const edited = '<p>Guten Abend, ich habe eine Mahnung bekommen.</p>';
		expect(composerTextTypedDuringSend(edited, sent)).toBe('');
	});

	it('clears a new text that replaced the sent one', () => {
		expect(composerTextTypedDuringSend('<p>Ganz neu</p>', sent)).toBe('');
	});

	it('keeps only the words typed on inside a formatted mark', () => {
		expect(
			composerTextTypedDuringSend(
				'<p><strong>Hi there</strong></p>',
				'<p><strong>Hi</strong></p>'
			)
		).toBe('<p>there</p>');
		expect(
			composerTextTypedDuringSend(
				'<p><em>Danke</em> für die Antwort &amp; Hilfe</p>',
				'<p><em>Danke</em></p>'
			)
		).toBe('<p>für die Antwort &amp; Hilfe</p>');
	});

	it('keeps only the list items added below a sent list', () => {
		expect(
			composerTextTypedDuringSend(
				'<ul><li>Mahnung</li><li>Rate</li><li>Frist</li></ul>',
				'<ul><li>Mahnung</li><li>Rate</li></ul>'
			)
		).toBe('<p>Frist</p>');
		expect(
			composerTextTypedDuringSend(
				'<ol><li>Erstens</li></ol><p>Und zweitens</p><p>Drittens</p>',
				'<ol><li>Erstens</li></ol>'
			)
		).toBe('<p>Und zweitens<br>Drittens</p>');
	});

	it('treats an emptied composer as nothing typed', () => {
		expect(composerTextTypedDuringSend('<p></p>', sent)).toBe('');
	});
});

// Review of #2776: a voice note goes out on its own (#1142); the text typed
// beside it was not sent and stays.
describe('composerHtmlSentWithEnquiry', () => {
	it('sends no composer text with a recorded voice note', () => {
		expect(composerHtmlSentWithEnquiry(true, '<p>Daneben</p>')).toBe('');
	});

	it('sends the typed text otherwise', () => {
		expect(composerHtmlSentWithEnquiry(false, '<p>Hallo</p>')).toBe(
			'<p>Hallo</p>'
		);
	});

	it('keeps the whole composer when nothing of it was sent', () => {
		expect(composerTextTypedDuringSend('<p><em>Daneben</em></p>', '')).toBe(
			'<p><em>Daneben</em></p>'
		);
	});
});

// Review of #2776: the next draft is read after the old one was deleted,
// so words typed during that wait are not replaced by an older snapshot.
describe('composerDraftAfterSend', () => {
	const sent = '<p>Guten Tag.</p>';

	it('takes everything now in the composer once the sent text left it', () => {
		expect(
			composerDraftAfterSend('<p>Und noch was. Und zur Frist.</p>', sent)
		).toBe('<p>Und noch was. Und zur Frist.</p>');
	});

	it('still drops the sent text if the composer shows it', () => {
		expect(composerDraftAfterSend('<p>Guten Tag. Neu</p>', sent)).toBe(
			'<p>Neu</p>'
		);
		expect(composerDraftAfterSend(sent, sent)).toBe('');
	});

	it('has no draft for an empty composer', () => {
		expect(composerDraftAfterSend('<p></p>', sent)).toBe('');
	});
});
