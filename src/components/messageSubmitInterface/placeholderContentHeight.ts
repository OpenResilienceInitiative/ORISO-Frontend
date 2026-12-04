/**
 * Auto-grow sizes the composer to its content, measured as a Range over
 * the editor. The empty-field hint is the first paragraph's `::before`,
 * absolutely positioned (TipTapComposer.styles.scss) so the caret stays at
 * the line's start — a Range never covers it. A hint that wraps (a long
 * hint on a phone, any hint at 200 % text size) then lost its second line
 * under the field's edge.
 *
 * Returns the content height that also holds the whole hint: from the top
 * of the content to the bottom of the hint, or `contentHeight` when no
 * hint shows or the hint is shorter.
 */
export const placeholderContentHeight = (
	editor: HTMLElement,
	contentRect: Pick<DOMRect, 'top' | 'height'>
): number => {
	const contentHeight = contentRect.height;
	const first = editor.firstElementChild;
	if (
		!(first instanceof HTMLElement) ||
		!first.classList.contains('is-editor-empty') ||
		!first.hasAttribute('data-placeholder')
	) {
		return contentHeight;
	}
	// Not laid out (hidden, or jsdom, which has no layout and no pseudo-
	// element styles): nothing to measure.
	const firstRect = first.getBoundingClientRect();
	if (!(firstRect.height > 0)) return contentHeight;
	const hint = window.getComputedStyle(first, '::before');
	if (!hint.content || hint.content === 'none') return contentHeight;
	const hintHeight = Number.parseFloat(hint.height);
	if (!Number.isFinite(hintHeight) || hintHeight <= 0) return contentHeight;
	const hintBottom = firstRect.top + hintHeight;
	return Math.max(contentHeight, hintBottom - contentRect.top);
};
