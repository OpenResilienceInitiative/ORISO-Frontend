const decodeNumericEntity = (
	match: string,
	codePoint: string,
	radix: number
): string => {
	const parsed = Number.parseInt(codePoint, radix);
	return Number.isFinite(parsed) &&
		parsed >= 0 &&
		parsed <= 0x10ffff &&
		!(parsed >= 0xd800 && parsed <= 0xdfff)
		? String.fromCodePoint(parsed)
		: match;
};

const decodeHtmlEntities = (value: string): string =>
	value
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;|&apos;/gi, "'")
		.replace(/&#(\d+);/g, (match, codePoint: string) =>
			decodeNumericEntity(match, codePoint, 10)
		)
		.replace(/&#x([\da-f]+);/gi, (match, codePoint: string) =>
			decodeNumericEntity(match, codePoint, 16)
		);

const stripComposerMarkup = (value?: string | null): string => {
	const normalizedValue = (value || '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h[1-6]|blockquote|pre)>/gi, '\n')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&#160;/gi, ' ')
		.replace(/\u00a0/g, ' ')
		.replace(/\u200b/g, '');

	if (!normalizedValue.trim()) {
		return '';
	}

	let plainText: string;
	if (typeof document !== 'undefined' && document.createElement) {
		const container = document.createElement('div');
		container.innerHTML = normalizedValue;
		plainText = container.textContent || '';
	} else {
		plainText = decodeHtmlEntities(
			normalizedValue.replace(/<[^>]+>/g, ' ')
		);
	}

	return plainText.replace(/\u00a0/g, ' ').replace(/\u200b/g, '');
};

const hasComposerTextContent = (value?: string | null): boolean =>
	stripComposerMarkup(value).trim().length > 0;

export const resolveComposerMessageSnapshot = (
	liveEditorHtml?: string | null,
	composerText?: string | null
): string => {
	const liveSnapshot = (liveEditorHtml ?? '').trim();
	const stateSnapshot = (composerText ?? '').trim();

	if (hasComposerTextContent(liveSnapshot)) {
		return liveSnapshot;
	}

	if (hasComposerTextContent(stateSnapshot)) {
		return stateSnapshot;
	}

	return liveSnapshot || stateSnapshot;
};

export const shouldPreserveComposerAfterRetry = (
	composerDraft?: string | null,
	retriedMessage?: string | null
): boolean =>
	stripComposerMarkup(composerDraft).trim() !==
	stripComposerMarkup(retriedMessage).trim();

/** Line breaks and spaces a person types before the next words. */
const LEADING_BREAKS = /^(?:\s|&nbsp;|<br\s*\/?>)+/i;

/**
 * What stays in the composer once `sentHtml` has gone out: whatever was
 * typed while it was still sending. Both values are the editor's own HTML.
 * Text written below or after the sent text is kept on its own; if the sent
 * text itself was changed, the composer stays as it is, because nothing in
 * it can be told apart from the person's new words. `''` when nothing new
 * was typed.
 */
export const composerTextTypedDuringSend = (
	currentHtml?: string | null,
	sentHtml?: string | null
): string => {
	const current = (currentHtml ?? '').trim();
	const sent = (sentHtml ?? '').trim();
	if (
		!hasComposerTextContent(current) ||
		stripComposerMarkup(current).trim() === stripComposerMarkup(sent).trim()
	) {
		return '';
	}
	let rest: string | null = null;
	if (sent && current.startsWith(sent)) {
		rest = current.slice(sent.length);
	} else if (sent.endsWith('</p>') && current.startsWith(sent.slice(0, -4))) {
		// Written on in the last sent paragraph: it keeps its own paragraph.
		rest = `<p>${current.slice(sent.length - 4).replace(LEADING_BREAKS, '')}`;
	}
	if (rest === null) return current;
	const typed = rest.trim();
	return hasComposerTextContent(typed) ? typed : '';
};
