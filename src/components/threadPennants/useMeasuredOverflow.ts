import { useLayoutEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import { splitPennantRow, type PennantRowSplit } from './splitPennantOverflow';

export interface MeasuredOverflowOptions {
	/** The row the pennants may fill; its width is the wall. */
	rowRef: RefObject<HTMLElement | null>;
	/**
	 * An invisible copy of the row holding every pennant, then the menu
	 * pennant last. Its children are measured, never shown.
	 */
	measureRef: RefObject<HTMLElement | null>;
	/** The same copy with compact pennants (bubble and count only). */
	compactMeasureRef?: RefObject<HTMLElement | null>;
	/** Number of pennants; a change measures again. */
	count: number;
	/** Changes whenever a pennant's text may change width. */
	contentKey: string;
	pinnedIndex?: number;
}

/** The split, plus the narrowest the row may get (see `minWidth`). */
export interface MeasuredPennantRow extends PennantRowSplit {
	/**
	 * Width in px the row needs for its least: the open thread's pennant and
	 * "+n", both compact (without an open thread only "+n"; a single thread: its
	 * pennant). Set as the row's
	 * `min-inline-size`, so pennants beside it (the counselling centre, the
	 * topic) shorten with an ellipsis instead of pushing the row to 0px and
	 * the threads past the chat column (#2848, QA on Dev 11 Dec).
	 */
	minWidth: number;
}

/**
 * Least room for the open thread's pennant and "+n" (or for all pennants,
 * when that is less). Without an open thread it is "+n" alone (a single
 * thread: its pennant). With 0 the row collapsed on the phone and "+n" ran
 * past the screen edge (#2848, QA on Dev 11 Dec, 320 and 390px); the
 * counselling centre's name beside it shortens instead.
 */
export const rowMinWidth = ({
	widths,
	count,
	gap,
	pinnedIndex
}: {
	widths: number[];
	count: number;
	gap: number;
	pinnedIndex?: number;
}): number => {
	if (count === 0) return 0;
	const pennants = widths.slice(0, count);
	const all =
		pennants.reduce((sum, width) => sum + width, 0) + gap * (count - 1);
	const more = count > 1 ? (widths[count] ?? 0) : 0;
	if (pinnedIndex === undefined) {
		return Math.ceil(Math.min(all, more > 0 ? more : all));
	}
	const pinned = pennants[pinnedIndex] ?? 0;
	return Math.ceil(Math.min(all, pinned + (more > 0 ? gap + more : 0)));
};

const allVisible = (count: number): PennantRowSplit => ({
	visible: Array.from({ length: count }, (_, i) => i),
	hidden: [],
	compact: false
});

const widthsOf = (copy: HTMLElement) =>
	Array.from(copy.children, (child) => child.getBoundingClientRect().width);

/**
 * Splits pennants into row and menu by their measured widths. Before the
 * first measurement (and without ResizeObserver, e.g. old browsers) all
 * pennants show; the row then simply clips as before.
 */
export const useMeasuredOverflow = ({
	rowRef,
	measureRef,
	compactMeasureRef,
	count,
	contentKey,
	pinnedIndex
}: MeasuredOverflowOptions): MeasuredPennantRow => {
	const [split, setSplit] = useState<PennantRowSplit>(() =>
		allVisible(count)
	);
	const [minWidth, setMinWidth] = useState(0);

	useLayoutEffect(() => {
		const row = rowRef.current;
		const measure = measureRef.current;
		const compactMeasure = compactMeasureRef?.current ?? null;
		if (!row || !measure || typeof ResizeObserver === 'undefined') {
			setSplit(allVisible(count));
			setMinWidth(0);
			return;
		}
		const update = () => {
			// The gap comes from the stylesheet, so JS and CSS cannot drift.
			const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
			const widths = widthsOf(measure);
			const compactWidths = compactMeasure
				? widthsOf(compactMeasure)
				: null;
			const next = splitPennantRow({
				full: {
					itemWidths: widths.slice(0, count),
					available: row.getBoundingClientRect().width,
					gap,
					moreWidth: widths.length > count ? widths[count] : 0,
					pinnedIndex
				},
				compact: compactWidths
					? {
							itemWidths: compactWidths.slice(0, count),
							moreWidth:
								compactWidths.length > count
									? compactWidths[count]
									: 0
						}
					: undefined
			});
			setMinWidth(
				rowMinWidth({
					widths: compactWidths ?? widths,
					count,
					gap,
					pinnedIndex
				})
			);
			setSplit((previous) =>
				previous.visible.join() === next.visible.join() &&
				previous.hidden.join() === next.hidden.join() &&
				previous.compact === next.compact
					? previous
					: next
			);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(row);
		// Each pennant on its own: one growing while another shrinks leaves
		// the copy's total width unchanged.
		[measure, compactMeasure].forEach((copy) =>
			Array.from(copy?.children ?? []).forEach((child) =>
				observer.observe(child)
			)
		);
		return () => observer.disconnect();
	}, [rowRef, measureRef, compactMeasureRef, count, contentKey, pinnedIndex]);

	// The split is from the last measurement. Until the next one runs, fewer
	// threads may exist than it names: never hand out an index past the end.
	return useMemo(() => {
		const visible = split.visible.filter((index) => index < count);
		const known = new Set([...visible, ...split.hidden]);
		const hidden = [
			...split.hidden.filter((index) => index < count),
			...Array.from({ length: count }, (_, i) => i).filter(
				(index) => !known.has(index)
			)
		].sort((a, b) => a - b);
		return { visible, hidden, compact: split.compact, minWidth };
	}, [split, count, minWidth]);
};
