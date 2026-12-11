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
}: MeasuredOverflowOptions): PennantRowSplit => {
	const [split, setSplit] = useState<PennantRowSplit>(() =>
		allVisible(count)
	);

	useLayoutEffect(() => {
		const row = rowRef.current;
		const measure = measureRef.current;
		const compactMeasure = compactMeasureRef?.current ?? null;
		if (!row || !measure || typeof ResizeObserver === 'undefined') {
			setSplit(allVisible(count));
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
		return { visible, hidden, compact: split.compact };
	}, [split, count]);
};
