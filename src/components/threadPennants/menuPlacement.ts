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
