/** Widest the "+n" menu gets (the stylesheet's min()); narrower boxes set it inline. */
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
// The component places the menu with menuPlacementWithin; with the viewport
// as the box it gives the same left edge as menuLeftWithinViewport.

/** Narrowest menu that still reads; below it the menu uses the viewport. */
export const MENU_MIN_WIDTH = 200;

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
 * `bounds`: the clipping box around the row, such as the chat column beside
 * an open side panel. Clamped only to the viewport, the menu ran under that
 * column's edge and lost the start of every thread title (#2848, QA on Dev
 * 10 Dec). In a box narrower than the menu it shrinks, but never below
 * MENU_MIN_WIDTH: a box that small is ignored for the viewport.
 */
export const menuPlacementWithin = (
	anchor: { left: number; right: number },
	bounds: MenuBounds,
	viewportWidth: number
): MenuPlacement => {
	const room = bounds.right - bounds.left - 2 * MENU_EDGE;
	const box =
		room >= MENU_MIN_WIDTH ? bounds : { left: 0, right: viewportWidth };
	const width = Math.min(
		MENU_MAX_WIDTH,
		Math.max(0, box.right - box.left - 2 * MENU_EDGE)
	);
	const preferred = anchor.right - width;
	const min = box.left + MENU_EDGE;
	const max = Math.max(min, box.right - MENU_EDGE - width);
	const clamped = Math.min(Math.max(preferred, min), max);
	return { left: clamped - anchor.left, width };
};

const CLIPS = /(hidden|clip|auto|scroll)/;

/**
 * The chat pane beside an open side panel. It does not clip itself (the
 * card around both does), but the menu belongs inside it, not over the panel.
 */
const PANE = '.chatStage__mainPane';

/**
 * The horizontal room around `element`: every ancestor that clips sideways
 * narrows it (inside its border and scrollbar), as do the chat pane it sits
 * in and the viewport. The
 * walk stops at a fixed ancestor, which nothing above can clip.
 */
export const clippingBoundsOf = (element: Element): MenuBounds => {
	const bounds = { left: 0, right: document.documentElement.clientWidth };
	const pane = element.closest(PANE);
	if (pane) {
		const box = pane.getBoundingClientRect();
		bounds.left = Math.max(bounds.left, box.left);
		bounds.right = Math.min(bounds.right, box.right);
	}
	for (
		let ancestor = element.parentElement;
		ancestor && ancestor !== document.documentElement;
		ancestor = ancestor.parentElement
	) {
		const style = getComputedStyle(ancestor);
		if (
			CLIPS.test(style.overflowX) ||
			/paint|content|strict/.test(style.contain)
		) {
			const left =
				ancestor.getBoundingClientRect().left + ancestor.clientLeft;
			bounds.left = Math.max(bounds.left, left);
			bounds.right = Math.min(bounds.right, left + ancestor.clientWidth);
		}
		if (style.position === 'fixed') break;
	}
	return bounds;
};
