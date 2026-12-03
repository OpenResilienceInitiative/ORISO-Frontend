// @vitest-environment oriso-jsdom
import { describe, expect, it } from 'vite-plus/test';
import { entryMenuFrame, entryMenuPosition } from './AppointmentSplitButton';

const anchor = (top: number, right = 400) =>
	({ top, bottom: top + 40, right }) as DOMRect;
const viewport = { width: 1440, height: 900 };

describe('entryMenuPosition', () => {
	it('opens below the arrow when the menu fits there', () => {
		expect(entryMenuPosition(anchor(100), 380, viewport)).toEqual({
			top: 148,
			left: 80
		});
	});

	it('opens above the arrow when it would leave the window below', () => {
		// Measured on Dev: arrow at 623, menu 382 high, window 900.
		expect(entryMenuPosition(anchor(623), 382, viewport).top).toBe(233);
	});

	it('stays whole and covers the arrow when it fits neither way', () => {
		// Measured in Storybook: a low window cut the framed menu off at the bottom.
		expect(entryMenuPosition(anchor(300), 800, viewport)).toEqual({
			top: 92,
			left: 80
		});
		expect(entryMenuPosition(anchor(600), 800, viewport)).toEqual({
			top: 92,
			left: 80
		});
	});

	it('keeps the menu inside the window horizontally', () => {
		expect(entryMenuPosition(anchor(100, 200), 300, viewport).left).toBe(8);
		expect(entryMenuPosition(anchor(100, 2000), 300, viewport).left).toBe(
			1112
		);
	});
});

describe('entryMenuFrame', () => {
	it('keeps the window frame without a host', () => {
		const a = { top: 100, bottom: 140, right: 400 };
		expect(entryMenuFrame(a, null)).toEqual({
			anchor: a,
			viewport: { width: window.innerWidth, height: window.innerHeight }
		});
	});

	it('moves the anchor into a scaled host (the demo phone)', () => {
		// A 320 px phone shown at half size, its screen at (500, 200).
		const host = {
			clientWidth: 320,
			clientHeight: 640,
			getBoundingClientRect: () =>
				({ top: 200, left: 500, width: 160, height: 320 }) as DOMRect
		} as unknown as HTMLElement;
		expect(
			entryMenuFrame({ top: 260, bottom: 280, right: 640 }, host)
		).toEqual({
			anchor: { top: 120, bottom: 160, right: 280 },
			viewport: { width: 320, height: 640 }
		});
	});
});
