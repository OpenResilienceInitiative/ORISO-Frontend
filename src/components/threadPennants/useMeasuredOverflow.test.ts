import { describe, expect, it } from 'vite-plus/test';
import { rowMinWidth } from './useMeasuredOverflow';

// Widths as the measured copy holds them: the pennants, then "+n" last.
describe('rowMinWidth', () => {
	it('is the open pennant, the gap and "+n"', () => {
		expect(
			rowMinWidth({
				widths: [30, 44, 50, 36],
				count: 3,
				gap: 8,
				pinnedIndex: 2
			})
		).toBe(94);
	});

	it('asks for no more than all pennants need without "+n"', () => {
		expect(
			rowMinWidth({
				widths: [40, 40, 52],
				count: 2,
				gap: 8,
				pinnedIndex: 1
			})
		).toBe(88);
	});

	it('keeps room for "+n" when no thread is open', () => {
		// Dev, phone 320/390, no thread open (#2848): with 0 the row collapsed
		// and "+8" ran past the screen edge.
		expect(
			rowMinWidth({ widths: [30, 44, 50, 36], count: 3, gap: 8 })
		).toBe(36);
	});

	it('keeps room for a single thread when none is open', () => {
		expect(rowMinWidth({ widths: [30.4, 36], count: 1, gap: 8 })).toBe(31);
	});

	it('needs no "+n" for a single thread and nothing for none', () => {
		expect(
			rowMinWidth({
				widths: [42.2, 36],
				count: 1,
				gap: 8,
				pinnedIndex: 0
			})
		).toBe(43);
		expect(
			rowMinWidth({ widths: [36], count: 0, gap: 8, pinnedIndex: 0 })
		).toBe(0);
	});
});
