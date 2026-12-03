/**
 * Pure composer-resize math. Frank/Figma rule (node 18:1989): the input
 * field may be dragged up to at most two thirds of the viewport height and
 * always spans the chat window width — width is never part of the resize.
 */

export const COMPOSER_MAX_VIEWPORT_FRACTION = 2 / 3;
export const COMPOSER_MOBILE_BREAKPOINT = 899;

// T10 (05.09.): on the phone the composer opens as ONE line and grows while
// typing (auto-grow below). 66 px toolbar strip to the editor top + one
// 20 px line (D1: 14 px × 1.4) + 10 px bottom inset + 2 × 2 px card border
// = 100 px — no dock under the card, no spare line under the placeholder
// (stage v3 review). Desktop keeps its Figma baseline …
const MIN_HEIGHT_MOBILE = 100;
const MIN_HEIGHT_DESKTOP = 196;
// … except in dual mode (T35, side panel open): both composers rest at ONE
// line and grow while typing, like the phone. 1 px border + 16 px dock +
// 66 px toolbar strip = 84 px to the editor, one 20 px line, then 18 px
// editor inset + 16 px dock + 1 px border (+ rounding) = 36 px → 138 px.
const MIN_HEIGHT_COMPACT_DESKTOP = 138;
// T40 (Frank, round 6): in dual mode the composer has NO outer frame any
// more — the field sits directly in the 16 px dock (`flushCorner`). 1 px
// field border + 66 px toolbar strip + one 20 px line + 18 px editor inset
// + 1 px border = 106 px. Flush implies the one-line rule.
const MIN_HEIGHT_FLUSH_DESKTOP = 106;
// Reply/edit bar in a flush composer: 16 px inset + 32 px bar + 4 px gap. The
// stylesheet adds this on top of `--composer-height`, so auto-grow must not
// count it as chrome too (`--withContextBar` in the composer styles).
export const FLUSH_CONTEXT_BAR_RESERVE = 52;

// One-row composer (product owner, 02.12.2026): on the desktop the default
// action bar and the text share ONE row — tools at the start and the end,
// the text between them, the send button in the corner. The field is
// 56 px: 1 px border + 44 px buttons with 5 px above and below + 1 px
// border; the one 20 px line sits at 18 px from the top (centred on the
// buttons) with 18 px below. Framed: + 2 × (16 px dock + 1 px card border)
// = 90 px. Flush: the field fills the shell = 56 px. It grows while typing
// like every other composer (auto-grow measures the chrome).
const MIN_HEIGHT_ONE_ROW_FRAMED_DESKTOP = 90;
const MIN_HEIGHT_ONE_ROW_FLUSH_DESKTOP = 56;
/** Room the text keeps between the two button groups before the row breaks. */
export const ONE_ROW_MIN_TEXT_WIDTH = 160;
/** Space between a button group and the text, on either side. */
export const ONE_ROW_TEXT_GAP = 12;

/**
 * Whether the default action bar and the text fit on one row. `startInset`
 * runs from the field's start edge to the end of the leading group (back /
 * scroll arrow); `endInset` from the field's end edge to the start of the
 * trailing group (send button, its gap and the trailing tools). Too narrow
 * (a 320 px side room, a phone) keeps the bar above the text.
 * `textScale` is the personal text size (1 = 100 %): the buttons keep
 * their px size, but the text room grows with the text, so a larger text
 * size moves the bar above the text sooner instead of wrapping a few words.
 */
export const fitsOneRow = ({
	fieldWidth,
	startInset,
	endInset,
	textScale = 1
}: {
	fieldWidth: number;
	startInset: number;
	endInset: number;
	textScale?: number;
}): boolean =>
	fieldWidth > 0 &&
	fieldWidth - startInset - endInset - 2 * ONE_ROW_TEXT_GAP >=
		ONE_ROW_MIN_TEXT_WIDTH * Math.max(1, textScale);

/**
 * T41 (Frank, 14.09.): whatever the composer grows to, this much of the
 * timeline stays visible above it. The composer is absolutely positioned
 * over the timeline, so without a floor the two-thirds rule let it cover
 * the chat in the dual view, where a pane is half a window tall.
 */
export const MIN_TIMELINE_VISIBLE = 200;

const STEP_SMALL = 24;
const STEP_LARGE = 48;

export interface ComposerHeightBounds {
	minHeight: number;
	maxHeight: number;
}

export const COMPOSER_AUTO_GROW_MAX_LINES = 14;

export const calculateAutoComposerHeight = ({
	contentHeight,
	lineHeight,
	composerChromeHeight,
	bounds
}: {
	contentHeight: number;
	lineHeight: number;
	composerChromeHeight: number;
	bounds: ComposerHeightBounds;
}): number => {
	const safeLineHeight = Math.max(1, lineHeight);
	const maxContentHeight = safeLineHeight * COMPOSER_AUTO_GROW_MAX_LINES;
	const desiredHeight =
		composerChromeHeight + Math.min(contentHeight, maxContentHeight);
	return clampComposerHeight(
		Math.max(bounds.minHeight, desiredHeight),
		bounds
	);
};

export const getEffectiveComposerHeight = (
	manualHeight: number | null,
	autoHeight: number | null,
	minHeight: number
): number | null => {
	if (manualHeight !== null) {
		return Math.max(manualHeight, autoHeight || 0);
	}
	if (!autoHeight || autoHeight <= minHeight) {
		return null;
	}
	return autoHeight;
};

export const getComposerHeightBounds = ({
	viewportWidth,
	viewportHeight,
	compact = false,
	flush = false,
	oneRow = false,
	hostHeight
}: {
	viewportWidth: number;
	viewportHeight: number;
	/** T35: one line at rest on the desktop too (dual mode). */
	compact?: boolean;
	/** T40: dual mode without the outer frame — one line, 32 px less inset. */
	flush?: boolean;
	/**
	 * Desktop: the action bar shares the text's row (`fitsOneRow`). Rests
	 * at one line whether or not the field is focused.
	 */
	oneRow?: boolean;
	/**
	 * T41: height of the scrolling timeline the composer lies over
	 * (`.session__content` / `.sidePanel__timeline`, measured by
	 * `useComposerDock`). In the dual view that is far shorter than the
	 * window, so the two-thirds rule alone would hand the composer more room
	 * than the chat has. Omitted (or 0) → viewport rule only, as before.
	 */
	hostHeight?: number;
}): ComposerHeightBounds => {
	const minHeight =
		viewportWidth <= COMPOSER_MOBILE_BREAKPOINT
			? MIN_HEIGHT_MOBILE
			: oneRow
				? flush
					? MIN_HEIGHT_ONE_ROW_FLUSH_DESKTOP
					: MIN_HEIGHT_ONE_ROW_FRAMED_DESKTOP
				: flush
					? MIN_HEIGHT_FLUSH_DESKTOP
					: compact
						? MIN_HEIGHT_COMPACT_DESKTOP
						: MIN_HEIGHT_DESKTOP;
	const viewportCap = Math.round(
		viewportHeight * COMPOSER_MAX_VIEWPORT_FRACTION
	);
	const hostCap =
		hostHeight && hostHeight > 0
			? hostHeight - MIN_TIMELINE_VISIBLE
			: viewportCap;
	const maxHeight = Math.max(minHeight, Math.min(viewportCap, hostCap));
	return { minHeight, maxHeight };
};

export const clampComposerHeight = (
	height: number,
	{ minHeight, maxHeight }: ComposerHeightBounds
): number => Math.round(Math.min(Math.max(height, minHeight), maxHeight));

export const stepComposerHeight = (
	currentHeight: number,
	{ key, shiftKey }: { key: string; shiftKey: boolean },
	bounds: ComposerHeightBounds
): number | null => {
	const step = shiftKey ? STEP_LARGE : STEP_SMALL;
	switch (key) {
		case 'ArrowUp':
			return clampComposerHeight(currentHeight + step, bounds);
		case 'ArrowDown':
			return clampComposerHeight(currentHeight - step, bounds);
		case 'Home':
			return bounds.minHeight;
		case 'End':
			return bounds.maxHeight;
		default:
			return null;
	}
};
