/**
 * Profil → Anzeige → Textgröße scales every text through the root font size
 * (`_layout.scss`), but the conversation list column is sized in px, so at
 * 150 % and 200 % its names were cut hard. Frank (9 Dec 2026, option A): the
 * list's width bounds grow with the text size, with a cap, and a width the
 * person set by dragging is raised to the new floor rather than replaced.
 *
 * At 100 % and below every bound is exactly today's px value.
 */
import { SESSIONS_LIST_RESIZE } from './sessionsListResize.constants';
import {
	DEFAULT_EXPANDED_SNAP,
	type ExpandedSnap
} from './resizableHandleMath';

/** The list never takes more than this share of the screen through growth. */
export const LIST_WIDTH_VIEWPORT_SHARE = 0.45;
export const DEFAULT_LIST_WIDTH = 420;

export interface ListWidthBounds {
	/** Narrowest expanded (non-icon-only) width. */
	expandedMin: number;
	expandedMax: number;
	/** Below it a drag snaps back to icon-only, above it to `expandedMin`. */
	expandedSnap: number;
	/** Width the rail's search button widens to. */
	defaultWidth: number;
}

const grow = (base: number, scale: number, cap: number) =>
	Math.max(base, Math.min(Math.round(base * scale), cap));

export const textScaledListBounds = (
	textScale: number,
	viewportWidth: number
): ListWidthBounds => {
	const { EXPANDED_MIN_WIDTH, EXPANDED_MAX_WIDTH, ICON_ONLY_THRESHOLD } =
		SESSIONS_LIST_RESIZE;
	const scale = Number.isFinite(textScale) ? Math.max(1, textScale) : 1;
	const cap = Math.round(viewportWidth * LIST_WIDTH_VIEWPORT_SHARE);
	const expandedMin = grow(EXPANDED_MIN_WIDTH, scale, cap);
	const expandedMax = Math.max(
		expandedMin,
		grow(EXPANDED_MAX_WIDTH, scale, cap)
	);
	const defaultWidth = Math.min(
		Math.max(grow(DEFAULT_LIST_WIDTH, scale, cap), expandedMin),
		expandedMax
	);
	return {
		expandedMin,
		expandedMax,
		expandedSnap: Math.floor((ICON_ONLY_THRESHOLD + expandedMin) / 2),
		defaultWidth
	};
};

/**
 * A self-set expanded width below the scaled floor is shown at the floor; the
 * icon rail and the icon-only column stay as the person chose them. Showing
 * it wider does not save it: a width the person never touched at the larger
 * size comes back at 100 %. A width they resize at that size is saved as set.
 */
export const adjustListWidthUpward = (
	width: number,
	{ expandedMin }: Pick<ListWidthBounds, 'expandedMin'>
): number =>
	width > SESSIONS_LIST_RESIZE.ICON_ONLY_THRESHOLD
		? Math.max(width, expandedMin)
		: width;

/**
 * The floor the resize handle snaps to. When the scaled floor does not fit
 * under the column's current maximum (a side pane is open), the handle keeps
 * today's px band, so dragging and the arrow keys can still narrow the list.
 */
export const scaledExpandedSnap = (
	{
		expandedMin,
		expandedSnap
	}: Pick<ListWidthBounds, 'expandedMin' | 'expandedSnap'>,
	maxWidth: number
): ExpandedSnap =>
	expandedMin <= maxWidth
		? { expandedMin, expandedSnap }
		: DEFAULT_EXPANDED_SNAP;
