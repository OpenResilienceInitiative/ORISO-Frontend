/**
 * Calls `update` whenever something may have moved the given elements:
 * scrolling, resizing, the end of an animation (transforms move boxes
 * without resizing them) — and any other move of their boxes.
 *
 * Frank, 2 Dec 2026 (P0): ticking "Fall auswählen" with the card's menu
 * open took the batch summary out of the list above, so the whole list —
 * chevron included — moved up while nothing resized, scrolled or animated.
 * Menu and backdrop cut-out stayed at the old place. A layout shift by a
 * sibling fires none of the events above, so while something follows the
 * layout, each frame compares the elements' boxes and calls `update` when
 * one of them moved. Only open menus subscribe; a frame reads a handful of
 * rectangles.
 *
 * Returns the unsubscribe.
 */
export const followLayout = (
	update: () => void,
	elements: ReadonlyArray<Element | null | undefined>
): (() => void) => {
	const watched = elements.filter((element): element is Element =>
		Boolean(element)
	);
	const observer =
		typeof ResizeObserver === 'undefined'
			? null
			: new ResizeObserver(update);
	for (const element of watched) observer?.observe(element);
	window.addEventListener('resize', update);
	window.addEventListener('scroll', update, true);
	window.addEventListener('animationend', update, true);

	const boxOf = (element: Element) => {
		const rect = element.getBoundingClientRect();
		return `${rect.left},${rect.top},${rect.width},${rect.height}`;
	};
	let last = watched.map(boxOf).join('|');
	let frame = 0;
	const canAnimate = typeof requestAnimationFrame === 'function';
	const watch = () => {
		const now = watched.map(boxOf).join('|');
		if (now !== last) {
			last = now;
			update();
		}
		frame = requestAnimationFrame(watch);
	};
	if (canAnimate && watched.length > 0) frame = requestAnimationFrame(watch);

	return () => {
		if (canAnimate) cancelAnimationFrame(frame);
		observer?.disconnect();
		window.removeEventListener('resize', update);
		window.removeEventListener('scroll', update, true);
		window.removeEventListener('animationend', update, true);
	};
};
