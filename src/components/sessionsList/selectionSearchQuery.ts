/**
 * FE#2718: text marked on a found handover card refines the search or starts
 * a new one. A refined search is one query of terms joined by " + "
 * ("Carlotta + Marge Simpson"); every term narrows the list (AND). The search
 * field shows it as written, so the person sees what the list is about.
 */

export const SEARCH_TERM_SEPARATOR = ' + ';

const MIN_MARKED_LENGTH = 2;

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim();

/**
 * The terms of a query; a plain query is one term. Only the separator this
 * feature writes (" + ", spaces around it) splits: a literal "+" belongs to
 * the term ("anna+test@mail.de", "+49 170 …").
 */
export const searchTermsOf = (query: string): string[] =>
	// Padded, so a separator at either end ("Carlotta + ") counts too.
	` ${collapse(query)} `
		.split(SEARCH_TERM_SEPARATOR)
		.map(collapse)
		.filter(Boolean);

/**
 * The term asked from the server. The server knows one query only; the
 * first term found the cards, the others narrow them in the list.
 */
export const serverSearchTerm = (query: string): string =>
	searchTermsOf(query)[0] ?? '';

/** "Suche verfeinern": the marked text becomes one more term. */
export const refineSearchQuery = (current: string, marked: string): string => {
	const terms = searchTermsOf(current);
	const term = collapse(marked);
	if (terms.some((existing) => existing.toLowerCase() === term.toLowerCase()))
		return terms.join(SEARCH_TERM_SEPARATOR);
	return [...terms, term].join(SEARCH_TERM_SEPARATOR);
};

/**
 * What a marking searches for: the name, not the role label in front of it
 * ("Berater:in: Marge Simpson" → "Marge Simpson", also when only the end of
 * the label was marked). Null when nothing searchable is left.
 */
export const markedSearchText = (
	raw: string,
	roleLabels: readonly string[]
): string | null => {
	// The separator inside a marking would split it into terms; a literal
	// "+" stays.
	let text = collapse(
		` ${collapse(raw)} `.split(SEARCH_TERM_SEPARATOR).join(' ')
	);
	const labels = roleLabels.flatMap((label) =>
		label ? [`${label}:`.toLowerCase()] : []
	);
	const colon = text.indexOf(': ');
	if (colon > 0) {
		const head = text.slice(0, colon + 1).toLowerCase();
		if (labels.some((label) => label.endsWith(head))) {
			text = text.slice(colon + 2).trim();
		}
	}
	const lower = text.toLowerCase().replace(/:$/, '');
	if (roleLabels.some((label) => label.toLowerCase() === lower)) return null;
	return text.length < MIN_MARKED_LENGTH ? null : text;
};
