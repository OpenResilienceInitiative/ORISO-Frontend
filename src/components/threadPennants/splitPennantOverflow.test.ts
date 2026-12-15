import { describe, expect, it } from 'vite-plus/test';
import { splitPennantOverflow, splitPennantRow } from './splitPennantOverflow';

const base = { gap: 8, moreWidth: 40 };

describe('splitPennantOverflow', () => {
	it('shows every pennant when the row has room for all of them', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100, 100],
				available: 316
			})
		).toEqual({ visible: [0, 1, 2], hidden: [] });
	});

	it('moves the rest into the menu once the row hits the wall', () => {
		// 100 + 8 + 100 + 8 + 40 (more) = 256 fits, a third does not.
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100, 100, 100],
				available: 300
			})
		).toEqual({ visible: [0, 1], hidden: [2, 3] });
	});

	it('reserves room for the menu pennant, not just for the items', () => {
		// All three would fit without the menu (316), but not two plus it.
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100, 100, 100],
				available: 255
			})
		).toEqual({ visible: [0], hidden: [1, 2, 3] });
	});

	it('puts everything into the menu when not even one fits beside it', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100],
				available: 120
			})
		).toEqual({ visible: [], hidden: [0, 1] });
	});

	it('keeps the active pennant in the row, swapping out the last one', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100, 100, 100, 100],
				available: 300,
				pinnedIndex: 4
			})
		).toEqual({ visible: [0, 4], hidden: [1, 2, 3] });
	});

	it('drops more than one to make room for a wide active pennant', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [60, 60, 60, 60, 200],
				available: 320,
				pinnedIndex: 4
			})
		).toEqual({ visible: [0, 4], hidden: [1, 2, 3] });
	});

	it('keeps the active pennant in the row even when it alone overflows', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [60, 60, 400],
				available: 320,
				pinnedIndex: 2
			})
		).toEqual({ visible: [2], hidden: [0, 1] });
	});

	it('shows all when unmeasured (no width yet)', () => {
		expect(
			splitPennantOverflow({
				...base,
				itemWidths: [100, 100],
				available: null
			})
		).toEqual({ visible: [0, 1], hidden: [] });
	});

	it('handles no threads', () => {
		expect(
			splitPennantOverflow({ ...base, itemWidths: [], available: 200 })
		).toEqual({ visible: [], hidden: [] });
	});
});

describe('splitPennantRow', () => {
	// Dev, 10 Dec (#2848): side panel open, row 198px. The open thread's
	// pennant (167) and "+7" (39) need 214px, so the row overflowed by 16px.
	const narrow = {
		gap: 8,
		available: 198,
		itemWidths: [167, 167, 167, 167, 167, 167, 167, 167],
		moreWidth: 39,
		pinnedIndex: 7
	};
	const compact = {
		itemWidths: [59, 59, 59, 59, 59, 59, 59, 59],
		moreWidth: 35
	};

	it('keeps the full pennants while the row has room for them', () => {
		expect(
			splitPennantRow({
				full: { ...base, itemWidths: [100, 100, 100], available: 316 },
				compact: { itemWidths: [40, 40, 40], moreWidth: 30 }
			})
		).toEqual({ visible: [0, 1, 2], hidden: [], compact: false });
	});

	it('switches to compact pennants when the open one and "+n" do not fit', () => {
		expect(splitPennantRow({ full: narrow, compact })).toEqual({
			visible: [0, 7],
			hidden: [1, 2, 3, 4, 5, 6],
			compact: true
		});
	});

	it('stays full when only "+n" is in the row and it fits', () => {
		expect(
			splitPennantRow({
				full: { ...base, itemWidths: [100, 100], available: 45 },
				compact: { itemWidths: [60, 60], moreWidth: 40 }
			})
		).toEqual({ visible: [], hidden: [0, 1], compact: false });
	});

	it('keeps the full split when no compact widths are measured', () => {
		expect(splitPennantRow({ full: narrow })).toEqual({
			visible: [7],
			hidden: [0, 1, 2, 3, 4, 5, 6],
			compact: false
		});
	});
});
