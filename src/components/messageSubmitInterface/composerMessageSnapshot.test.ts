import { describe, expect, it } from 'vite-plus/test';
import {
	composerTextTypedDuringSend,
	resolveComposerMessageSnapshot,
	shouldPreserveComposerAfterRetry
} from './composerMessageSnapshot';

describe('resolveComposerMessageSnapshot', () => {
	it('falls back to composer state when the live editor snapshot is empty', () => {
		expect(
			resolveComposerMessageSnapshot(
				'<p></p>',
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
		).toBe('<p>Reply from state</p>');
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

	it('keeps everything when the sent text itself was changed', () => {
		const edited = '<p>Guten Abend, ich habe eine Mahnung bekommen.</p>';
		expect(composerTextTypedDuringSend(edited, sent)).toBe(edited);
	});

	it('keeps a new text that replaced the sent one', () => {
		expect(composerTextTypedDuringSend('<p>Ganz neu</p>', sent)).toBe(
			'<p>Ganz neu</p>'
		);
	});

	it('treats an emptied composer as nothing typed', () => {
		expect(composerTextTypedDuringSend('<p></p>', sent)).toBe('');
	});
});
