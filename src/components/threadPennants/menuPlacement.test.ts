import { describe, expect, it } from 'vitest';
import { menuLeftWithinViewport } from './menuPlacement';

describe('menuLeftWithinViewport', () => {
	it('hangs right-aligned under the anchor when there is room', () => {
		// Desktop: anchor 900–940, menu 320 wide → starts at 620.
		expect(menuLeftWithinViewport({ left: 900, right: 940 }, 1280)).toBe(
			-280
		);
	});

	it('moves right so it does not leave the left edge', () => {
		// Anchor near the start: 40–80, menu would start at -240 → 16.
		expect(menuLeftWithinViewport({ left: 40, right: 80 }, 1280)).toBe(-24);
	});

	it('stays on a 390px phone wherever the anchor sits', () => {
		// 320 wide on a 390px phone: it may start between 16 and 54.
		for (const left of [20, 150, 250, 330]) {
			const start =
				left + menuLeftWithinViewport({ left, right: left + 40 }, 390);
			expect(start).toBeGreaterThanOrEqual(16);
			expect(start + 320).toBeLessThanOrEqual(374);
		}
	});

	it('shrinks with the viewport and keeps both edges', () => {
		// 320px viewport: menu 288 wide, exactly 16..304.
		expect(10 + menuLeftWithinViewport({ left: 10, right: 50 }, 320)).toBe(
			16
		);
	});
});
