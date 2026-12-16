/**
 * Pure math behind `ResizableHandle` (list ↔ chat and, since T2, chat ↔
 * side panel). The handle sits on one edge of the element it resizes:
 *
 * - `anchor: 'end'`   — handle on the right edge, the element grows with
 *                       the pointer moving right (session list column);
 * - `anchor: 'start'` — handle on the left edge, the element grows with
 *                       the pointer moving left (side panel).
 */
import { SESSIONS_LIST_RESIZE } from './sessionsListResize.constants';

export type ResizeAnchor = 'start' | 'end';

export interface PointerWidthInput {
	clientX: number;
	/** Bounding box of the element being resized. */
	left: number;
	right: number;
	anchor: ResizeAnchor;
}

export const widthFromPointer = ({
	clientX,
	left,
	right,
	anchor
}: PointerWidthInput): number =>
	Math.round(anchor === 'start' ? right - clientX : clientX - left);

export const clampWidth = (width: number, minWidth: number, maxWidth: number) =>
	Math.min(Math.max(width, minWidth), maxWidth);

export interface ExpandedSnap {
	/** Narrowest expanded width (grows with the text size). */
	expandedMin: number;
	/** Midpoint between icon-only and `expandedMin`. */
	expandedSnap: number;
}

/** The px bounds of today, used at 100 % text size and by other handles. */
export const DEFAULT_EXPANDED_SNAP: ExpandedSnap = {
	expandedMin: SESSIONS_LIST_RESIZE.EXPANDED_MIN_WIDTH,
	expandedSnap: SESSIONS_LIST_RESIZE.EXPANDED_SNAP_THRESHOLD
};

/**
 * Session-list rule: never strand the column in the truncated mid-range —
 * it is either the icon rail or at least the expanded minimum (Figma 115).
 */
export const snapSessionsListWidth = (
	width: number,
	minWidth: number,
	maxWidth: number,
	{ expandedMin, expandedSnap }: ExpandedSnap = DEFAULT_EXPANDED_SNAP
): number => {
	const { ICON_ONLY_THRESHOLD, SNAP_THRESHOLD } = SESSIONS_LIST_RESIZE;
	let next = clampWidth(width, minWidth, maxWidth);
	if (next > minWidth && next < ICON_ONLY_THRESHOLD) {
		next = next < SNAP_THRESHOLD ? minWidth : ICON_ONLY_THRESHOLD;
	}
	if (next > ICON_ONLY_THRESHOLD && next < expandedMin) {
		next =
			next < expandedSnap
				? ICON_ONLY_THRESHOLD
				: Math.min(expandedMin, maxWidth);
	}
	return next;
};

export const getToggledSidebarWidth = (
	currentWidth: number,
	minWidth: number,
	expandedMinWidth: number
) => (currentWidth <= minWidth + 1 ? expandedMinWidth : minWidth);

/**
 * T5 / Frank (*****): "drag/halten macht das Einklappen". Pressing the handle
 * and holding still for this long toggles the pane (collapse ↔ expand);
 * moving the pointer beyond the tolerance first turns the press into a drag.
 */
export const HOLD_TO_COLLAPSE_MS = 450;
export const HOLD_TOLERANCE_PX = 4;

export const isHoldGesture = ({ movedPx }: { movedPx: number }): boolean =>
	movedPx < HOLD_TOLERANCE_PX;
