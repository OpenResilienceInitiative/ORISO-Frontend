import { useLayoutEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';
import {
	splitPennantOverflow,
	type PennantOverflowSplit
} from './splitPennantOverflow';

export interface MeasuredOverflowOptions {
	/** The row the pennants may fill; its width is the wall. */
	rowRef: RefObject<HTMLElement | null>;
	/**
	 * An invisible copy of the row holding every pennant, then the menu
	 * pennant last. Its children are measured, never shown.
	 */
	measureRef: RefObject<HTMLElement | null>;
	/** Number of pennants; a change measures again. */
	count: number;
	/** Changes whenever a pennant's text may change width. */
	contentKey: string;
	pinnedIndex?: number;
}

const allVisible = (count: number): PennantOverflowSplit => ({
	visible: Array.from({ length: count }, (_, i) => i),
	hidden: []
});

/**
 * Splits pennants into row and menu by their measured widths. Before the
 * first measurement (and without ResizeObserver, e.g. old browsers) all
 * pennants show; the row then simply clips as before.
 */
export const useMeasuredOverflow = ({
	rowRef,
	measureRef,
	count,
	contentKey,
	pinnedIndex
}: MeasuredOverflowOptions): PennantOverflowSplit => {
	const [split, setSplit] = useState<PennantOverflowSplit>(() =>
		allVisible(count)
	);

	useLayoutEffect(() => {
		const row = rowRef.current;
		const measure = measureRef.current;
		if (!row || !measure || typeof ResizeObserver === 'undefined') {
			setSplit(allVisible(count));
			return;
		}
		const update = () => {
			// The gap comes from the stylesheet, so JS and CSS cannot drift.
			const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
			const widths = Array.from(measure.children).map(
				(child) => (child as HTMLElement).getBoundingClientRect().width
			);
			const moreWidth = widths.length > count ? widths[count] : 0;
			const next = splitPennantOverflow({
				itemWidths: widths.slice(0, count),
				available: row.getBoundingClientRect().width,
				gap,
				moreWidth,
				pinnedIndex
			});
			setSplit((previous) =>
				previous.visible.join() === next.visible.join() &&
				previous.hidden.join() === next.hidden.join()
					? previous
					: next
			);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(row);
		// Each pennant on its own: one growing while another shrinks leaves
		// the copy's total width unchanged.
		Array.from(measure.children).forEach((child) =>
			observer.observe(child)
		);
		return () => observer.disconnect();
	}, [rowRef, measureRef, count, contentKey, pinnedIndex]);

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
		return { visible, hidden };
	}, [split, count]);
};
