/** Widest the "+n" menu gets; the stylesheet uses the same min(). */
export const MENU_MAX_WIDTH = 320;
/** Space kept between the menu and the viewport edge. */
export const MENU_EDGE = 16;

export const menuWidthFor = (viewportWidth: number) =>
	Math.min(MENU_MAX_WIDTH, viewportWidth - 2 * MENU_EDGE);

/**
 * Left edge of the "+n" menu relative to its anchor, in px.
 *
 * The menu hangs under the anchor with its right edge under the anchor's,
 * then is clamped so it never leaves the viewport on either side: a menu that
 * runs off the edge of the clipped chat card would be unreachable.
 */
export const menuLeftWithinViewport = (
	anchor: { left: number; right: number },
	viewportWidth: number
): number => {
	const width = menuWidthFor(viewportWidth);
	const preferred = anchor.right - width;
	const min = MENU_EDGE;
	const max = Math.max(min, viewportWidth - MENU_EDGE - width);
	const clamped = Math.min(Math.max(preferred, min), max);
	return clamped - anchor.left;
};

/** Horizontal room the menu may use, in viewport px. */
export interface MenuBounds {
	left: number;
	right: number;
}

/** Where the "+n" menu goes: left edge relative to its anchor, and width. */
export interface MenuPlacement {
	left: number;
	width: number;
}

/**
 * Left edge (relative to the anchor) and width of the "+n" menu inside
 * `bounds`: the viewport, or the clipping box around the row, such as the
 * chat column beside an open side panel. Clamped only to the viewport, the
 * menu ran under that column's edge and lost the start of every thread title
 * (#2848, QA on Dev 10 Dec). In a box narrower than the menu it shrinks.
 */
export const menuPlacementWithin = (
	anchor: { left: number; right: number },
	bounds: MenuBounds
): MenuPlacement => {
	const width = Math.min(
		MENU_MAX_WIDTH,
		bounds.right - bounds.left - 2 * MENU_EDGE
	);
	const preferred = anchor.right - width;
	const min = bounds.left + MENU_EDGE;
	const max = Math.max(min, bounds.right - MENU_EDGE - width);
	const clamped = Math.min(Math.max(preferred, min), max);
	return { left: clamped - anchor.left, width };
};

/**
 * The horizontal room around `element`: the nearest ancestor that clips its
 * content sideways, narrowed to the viewport.
 */
export const clippingBoundsOf = (element: Element): MenuBounds => {
	const viewport = { left: 0, right: document.documentElement.clientWidth };
	for (
		let ancestor = element.parentElement;
		ancestor;
		ancestor = ancestor.parentElement
	) {
		if (
			/(hidden|clip|auto|scroll)/.test(
				getComputedStyle(ancestor).overflowX
			)
		) {
			const box = ancestor.getBoundingClientRect();
			return {
				left: Math.max(viewport.left, box.left),
				right: Math.min(viewport.right, box.right)
			};
		}
	}
	return viewport;
};
