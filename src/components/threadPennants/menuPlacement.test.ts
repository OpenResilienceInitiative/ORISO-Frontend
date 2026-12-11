import { describe, expect, it } from 'vitest';
import { menuLeftWithinViewport, menuPlacementWithin } from './menuPlacement';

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

describe('menuPlacementWithin', () => {
	it('stays inside a narrow chat column beside the side panel', () => {
		// Dev, 10 Dec (#2848): column 517–838, "+n" at 762–801. Clamped to the
		// viewport the menu started at 482 and lost 35px under the column edge.
		const anchor = { left: 762, right: 801 };
		const { left, width } = menuPlacementWithin(anchor, {
			left: 517,
			right: 838
		});
		const start = anchor.left + left;
		expect(width).toBe(289);
		expect(start).toBeGreaterThanOrEqual(517 + 16);
		expect(start + width).toBeLessThanOrEqual(838 - 16);
	});

	it('matches the viewport placement when the bounds are the viewport', () => {
		const anchor = { left: 900, right: 940 };
		expect(menuPlacementWithin(anchor, { left: 0, right: 1280 })).toEqual({
			left: menuLeftWithinViewport(anchor, 1280),
			width: 320
		});
	});
});
