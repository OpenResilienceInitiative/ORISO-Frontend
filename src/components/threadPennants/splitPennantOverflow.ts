export interface PennantOverflowInput {
	/** Measured width of each pennant, in row order. */
	itemWidths: readonly number[];
	/** Width the row may use; null while not measured yet. */
	available: number | null;
	/** Space between two pennants. */
	gap: number;
	/** Width of the "more" pennant that opens the menu. */
	moreWidth: number;
	/** The active pennant: it stays in the row even if it came late. */
	pinnedIndex?: number;
}

export interface PennantOverflowSplit {
	/** Indexes shown in the row, in row order. */
	visible: number[];
	/** Indexes offered in the menu, in row order. */
	hidden: number[];
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * Which pennants fit in the header row and which go into the menu
 * (Frank, 2026-12-04: "die sollten einfach in die Reihe lang gehen … sobald
 * sie irgendwie eine Wand haben, kommen die halt als Menü an").
 *
 * All fit: no menu. Otherwise the row keeps room for the menu pennant and
 * fills up from the left. The active pennant always stays in the row, so the
 * marked one is never hidden: the last ones give way for it.
 */
export const splitPennantOverflow = ({
	itemWidths,
	available,
	gap,
	moreWidth,
	pinnedIndex
}: PennantOverflowInput): PennantOverflowSplit => {
	const all = range(itemWidths.length);
	if (available === null) return { visible: all, hidden: [] };

	const total =
		itemWidths.reduce((sum, width) => sum + width, 0) +
		gap * Math.max(0, itemWidths.length - 1);
	if (total <= available) return { visible: all, hidden: [] };

	// Each pennant in the row is followed by a gap, then the menu pennant.
	const widthOf = (indexes: number[]) =>
		moreWidth +
		indexes.reduce((sum, index) => sum + itemWidths[index] + gap, 0);

	const visible: number[] = [];
	for (const index of all) {
		if (widthOf([...visible, index]) > available) break;
		visible.push(index);
	}

	const pinned =
		pinnedIndex !== undefined &&
		pinnedIndex >= 0 &&
		pinnedIndex < itemWidths.length &&
		!visible.includes(pinnedIndex)
			? pinnedIndex
			: undefined;
	if (pinned !== undefined) {
		while (
			visible.length > 0 &&
			widthOf([...visible, pinned]) > available
		) {
			visible.pop();
		}
		// Even when nothing else fits, the open thread stays in the row: the
		// pressed pennant must never hide in the menu (spec #2848).
		visible.push(pinned);
		visible.sort((a, b) => a - b);
	}

	return {
		visible,
		hidden: all.filter((index) => !visible.includes(index))
	};
};
