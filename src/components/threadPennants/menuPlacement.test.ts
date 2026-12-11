// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	clippingBoundsOf,
	menuLeftWithinViewport,
	menuPlacementWithin
} from './menuPlacement';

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
		const { left, width } = menuPlacementWithin(
			anchor,
			{ left: 517, right: 838 },
			1280
		);
		const start = anchor.left + left;
		expect(width).toBe(289);
		expect(start).toBeGreaterThanOrEqual(517 + 16);
		expect(start + width).toBeLessThanOrEqual(838 - 16);
	});

	it('matches the viewport placement when the bounds are the viewport', () => {
		const anchor = { left: 900, right: 940 };
		expect(
			menuPlacementWithin(anchor, { left: 0, right: 1280 }, 1280)
		).toEqual({
			left: menuLeftWithinViewport(anchor, 1280),
			width: 320
		});
	});

	it('ignores a box too narrow to read and uses the viewport', () => {
		const anchor = { left: 900, right: 940 };
		const placement = menuPlacementWithin(
			anchor,
			{ left: 880, right: 1000 },
			1280
		);
		expect(placement).toEqual(
			menuPlacementWithin(anchor, { left: 0, right: 1280 }, 1280)
		);
		expect(placement.width).toBeGreaterThan(0);
	});
});

describe('clippingBoundsOf', () => {
	afterEach(() => {
		document.body.innerHTML = '';
		vi.restoreAllMocks();
	});

	const box = (
		overflowX: string,
		left: number,
		width: number,
		clientLeft = 0
	) => {
		const el = document.createElement('div');
		el.style.overflowX = overflowX;
		vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
			left,
			right: left + width,
			width,
			top: 0,
			bottom: 0,
			height: 0,
			x: left,
			y: 0,
			toJSON: () => ({})
		} as DOMRect);
		Object.defineProperty(el, 'clientLeft', { value: clientLeft });
		Object.defineProperty(el, 'clientWidth', { value: width - clientLeft });
		return el;
	};

	it('narrows to every clipping ancestor, not only the nearest', () => {
		Object.defineProperty(document.documentElement, 'clientWidth', {
			value: 1280,
			configurable: true
		});
		const card = box('hidden', 517, 739);
		const column = box('visible', 400, 900);
		const scroller = box('auto', 450, 800);
		const anchor = document.createElement('span');
		card.append(column);
		column.append(scroller);
		scroller.append(anchor);
		document.body.append(card);
		// The scroller (450–1250) is wider than the card (517–1256) on the left.
		expect(clippingBoundsOf(anchor)).toEqual({ left: 517, right: 1250 });
	});

	it('is the viewport when nothing clips', () => {
		Object.defineProperty(document.documentElement, 'clientWidth', {
			value: 390,
			configurable: true
		});
		const parent = box('visible', 0, 390);
		const anchor = document.createElement('span');
		parent.append(anchor);
		document.body.append(parent);
		expect(clippingBoundsOf(anchor)).toEqual({ left: 0, right: 390 });
	});

	it('stays inside the chat pane even when only the whole card clips', () => {
		// Dev (#2958 review): the card (517–1256) clips and holds the chat pane
		// (517–838) and the side panel; the pane itself does not clip.
		Object.defineProperty(document.documentElement, 'clientWidth', {
			value: 1280,
			configurable: true
		});
		const card = box('hidden', 517, 739);
		const pane = box('visible', 517, 321);
		pane.className = 'chatStage__mainPane';
		const anchor = document.createElement('span');
		card.append(pane);
		pane.append(anchor);
		document.body.append(card);
		expect(clippingBoundsOf(anchor)).toEqual({ left: 517, right: 838 });
	});
});
