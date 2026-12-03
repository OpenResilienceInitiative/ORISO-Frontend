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

const escapeComposerText = (value: string): string =>
	value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');

/**
 * What stays in the composer once `sentHtml` has gone out: whatever was
 * typed while it was still sending. Compared as plain text, so marks, lists
 * and paragraphs do not matter: when the composer still starts with the
 * sent words, only the words after them stay, as one paragraph. Anything
 * else, including an edit of the sent words, clears the composer as before,
 * so nothing goes out twice. `''` when nothing new was typed.
 */
export const composerTextTypedDuringSend = (
	currentHtml?: string | null,
	sentHtml?: string | null
): string => {
	const current = stripComposerMarkup(currentHtml).trim();
	const sent = stripComposerMarkup(sentHtml).trim();
	if (!current) return '';
	// Nothing of the composer went out (a voice note, #1142): it stays.
	if (!sent) return (currentHtml ?? '').trim();
	if (!current.startsWith(sent)) return '';
	const typed = current.slice(sent.length).trim();
	if (!typed) return '';
	return `<p>${typed
		.split(/\s*\n+\s*/)
		.map(escapeComposerText)
		.join('<br>')}</p>`;
};

/**
 * The composer HTML that leaves with the first enquiry. A recorded voice
 * note goes out on its own (#1142): the text beside it is not sent.
 */
export const composerHtmlSentWithEnquiry = (
	isRecordedVoiceSend: boolean,
	typedHtml: string
): string => (isRecordedVoiceSend ? '' : typedHtml);

/**
 * The next draft, read once the old draft is deleted: everything the
 * composer holds then, except the sent text if it still shows.
 */
export const composerDraftAfterSend = (
	latestHtml?: string | null,
	sentHtml?: string | null
): string => {
	const latest = stripComposerMarkup(latestHtml).trim();
	const sent = stripComposerMarkup(sentHtml).trim();
	if (!latest) return '';
	if (sent && latest.startsWith(sent))
		return composerTextTypedDuringSend(latestHtml, sentHtml);
	return (latestHtml ?? '').trim();
};
