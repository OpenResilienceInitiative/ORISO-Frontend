/**
 * Desktop rail: when the rail is too short, the optional account items
 * (notification status, Live-Chat, Sprache) move into a "Mehr" menu, so
 * "Anzeige" and "Abmelden" always stay in the rail (Frank, 2026-12-04).
 *
 * `extras` is the height the optional items take in the rail, including the
 * gap before them; `more` is what the "Mehr" button takes instead. Heights
 * in CSS pixels.
 */
export interface RailHeights {
	/** Inner height of the rail. */
	available: number;
	/** Height the navigation items above need without scrolling. */
	top: number;
	/** "Anzeige" and "Abmelden" with their group's padding. */
	core: number;
	extras: number;
}

/** Half a pixel of slack: sub-pixel rounding must not flip the menu. */
const ROUNDING_SLACK = 0.5;

export const shouldCollapseRailExtras = ({
	available,
	top,
	core,
	extras
}: RailHeights): boolean =>
	extras > 0 && top + core + extras > available + ROUNDING_SLACK;
