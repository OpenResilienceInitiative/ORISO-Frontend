import { describe, expect, it } from 'vite-plus/test';
import {
	calculateAutoComposerHeight,
	clampComposerHeight,
	COMPOSER_MAX_VIEWPORT_FRACTION,
	getEffectiveComposerHeight,
	fitsOneRow,
	getComposerHeightBounds,
	stepComposerHeight,
	MIN_TIMELINE_VISIBLE
} from './composerResize';

describe('calculateAutoComposerHeight', () => {
	const bounds = { minHeight: 196, maxHeight: 600 };

	it('keeps the 196px default while content fits', () => {
		expect(
			calculateAutoComposerHeight({
				contentHeight: 44.8,
				lineHeight: 22.4,
				composerChromeHeight: 122,
				bounds
			})
		).toBe(196);
	});

	it('grows with content up to fourteen lines', () => {
		expect(
			calculateAutoComposerHeight({
				contentHeight: 224,
				lineHeight: 22.4,
				composerChromeHeight: 122,
				bounds
			})
		).toBe(346);
	});

	it('caps automatic growth at fourteen lines before scrolling', () => {
		expect(
			calculateAutoComposerHeight({
				contentHeight: 448,
				lineHeight: 22.4,
				composerChromeHeight: 122,
				bounds
			})
		).toBe(436);
	});

	it('lets an explicit drag height override automatic growth', () => {
		expect(getEffectiveComposerHeight(520, 436, 196)).toBe(520);
		expect(getEffectiveComposerHeight(300, 436, 196)).toBe(436);
		expect(getEffectiveComposerHeight(null, 196, 196)).toBeNull();
		// A compact drag start must not jump when focus raises the default minimum.
		expect(getEffectiveComposerHeight(140, null, 196)).toBe(140);
	});
});

describe('getComposerHeightBounds', () => {
	it('caps the composer at two thirds of the viewport height', () => {
		const bounds = getComposerHeightBounds({
			viewportWidth: 1280,
			viewportHeight: 900
		});
		expect(bounds.maxHeight).toBe(600);
		expect(COMPOSER_MAX_VIEWPORT_FRACTION).toBeCloseTo(2 / 3);
	});

	it('uses the one-line mobile minimum below the breakpoint (T10)', () => {
		// Toolbar strip (66 px to the editor top) + one 20 px line (D1:
		// 14 px × 1.4) + 10 px bottom inset + 2 × 2 px card border = 100 px
		// — no dock, no spare line under the placeholder (stage v3 review).
		expect(
			getComposerHeightBounds({ viewportWidth: 375, viewportHeight: 812 })
				.minHeight
		).toBe(100);
		expect(
			getComposerHeightBounds({
				viewportWidth: 1280,
				viewportHeight: 900
			}).minHeight
		).toBe(196);
	});

	it('T35: compact (dual mode) desktop composers rest at one line', () => {
		// 84 px from the card top to the editor (1 px border + 16 px dock +
		// 66 px toolbar strip) + one 20 px line (D1) + 36 px below (18 px
		// editor inset + 16 px dock + 1 px border + rounding) = 138 px — the
		// same one-line rule as the phone, with the desktop's insets.
		expect(
			getComposerHeightBounds({
				viewportWidth: 1280,
				viewportHeight: 900,
				compact: true
			}).minHeight
		).toBe(138);
		// The phone already rests at one line; compact changes nothing there.
		expect(
			getComposerHeightBounds({
				viewportWidth: 375,
				viewportHeight: 812,
				compact: true
			}).minHeight
		).toBe(100);
		// Off by default.
		expect(
			getComposerHeightBounds({
				viewportWidth: 1280,
				viewportHeight: 900,
				compact: false
			}).minHeight
		).toBe(196);
	});

	it('T40: flush (dual mode, no outer frame) desktop composers rest at one line', () => {
		// No outer card: 1 px field border + 66 px toolbar strip + one 20 px
		// line + 18 px editor inset + 1 px border = 106 px. Flush implies
		// the one-line rule; the phone keeps its own 100.
		expect(
			getComposerHeightBounds({
				viewportWidth: 1280,
				viewportHeight: 900,
				compact: true,
				flush: true
			}).minHeight
		).toBe(106);
		expect(
			getComposerHeightBounds({
				viewportWidth: 1280,
				viewportHeight: 900,
				flush: true
			}).minHeight
		).toBe(106);
		expect(
			getComposerHeightBounds({
				viewportWidth: 375,
				viewportHeight: 812,
				flush: true
			}).minHeight
		).toBe(100);
	});

	it('never returns a max below the min (tiny viewports)', () => {
		const bounds = getComposerHeightBounds({
			viewportWidth: 1280,
			viewportHeight: 240
		});
		expect(bounds.maxHeight).toBe(bounds.minHeight);
	});
});

describe('clampComposerHeight', () => {
	const bounds = { minHeight: 196, maxHeight: 600 };

	it('clamps above the two-thirds maximum', () => {
		expect(clampComposerHeight(2000, bounds)).toBe(600);
	});

	it('clamps below the minimum', () => {
		expect(clampComposerHeight(10, bounds)).toBe(196);
	});

	it('rounds in-range values', () => {
		expect(clampComposerHeight(300.6, bounds)).toBe(301);
	});
});

describe('stepComposerHeight', () => {
	const bounds = { minHeight: 196, maxHeight: 600 };

	it('grows with ArrowUp and shrinks with ArrowDown', () => {
		expect(
			stepComposerHeight(300, { key: 'ArrowUp', shiftKey: false }, bounds)
		).toBe(324);
		expect(
			stepComposerHeight(
				300,
				{ key: 'ArrowDown', shiftKey: false },
				bounds
			)
		).toBe(276);
	});

	it('uses the large step with shift', () => {
		expect(
			stepComposerHeight(300, { key: 'ArrowUp', shiftKey: true }, bounds)
		).toBe(348);
	});

	it('jumps to min/max with Home and End', () => {
		expect(
			stepComposerHeight(300, { key: 'Home', shiftKey: false }, bounds)
		).toBe(196);
		expect(
			stepComposerHeight(300, { key: 'End', shiftKey: false }, bounds)
		).toBe(600);
	});

	it('clamps stepped values at the bounds', () => {
		expect(
			stepComposerHeight(590, { key: 'ArrowUp', shiftKey: true }, bounds)
		).toBe(600);
	});

	it('returns null for unhandled keys', () => {
		expect(
			stepComposerHeight(300, { key: 'Enter', shiftKey: false }, bounds)
		).toBeNull();
	});
});

describe('getComposerHeightBounds — the timeline keeps its floor (Frank, 14.09.)', () => {
	it('never lets the composer eat the whole timeline', () => {
		// `hostHeight` is the scrolling timeline the composer lies over, not
		// the whole card (the card also carries the header). Dual view at
		// 1280×720, measured: a 587 px timeline. The two-thirds rule alone
		// would hand the composer 480 px and leave ~100 px of chat.
		const bounds = getComposerHeightBounds({
			viewportWidth: 1280,
			viewportHeight: 720,
			flush: true,
			hostHeight: 587
		});
		expect(bounds.maxHeight).toBe(587 - MIN_TIMELINE_VISIBLE);
	});

	it('still obeys the two-thirds rule when the timeline is tall', () => {
		const bounds = getComposerHeightBounds({
			viewportWidth: 1440,
			viewportHeight: 900,
			hostHeight: 852
		});
		expect(bounds.maxHeight).toBe(600);
	});

	it('never returns a maximum below the resting height', () => {
		const bounds = getComposerHeightBounds({
			viewportWidth: 1280,
			viewportHeight: 400,
			flush: true,
			hostHeight: 260
		});
		expect(bounds.maxHeight).toBeGreaterThanOrEqual(bounds.minHeight);
	});

	it('falls back to the viewport rule when no timeline height is known', () => {
		const bounds = getComposerHeightBounds({
			viewportWidth: 1440,
			viewportHeight: 900
		});
		expect(bounds.maxHeight).toBe(600);
	});
});

describe('one-row composer (product owner, 02.12.2026)', () => {
	it('rests at one line on the desktop, focused or not: 90 framed, 56 flush', () => {
		const desktop = { viewportWidth: 1440, viewportHeight: 900 };
		expect(
			getComposerHeightBounds({ ...desktop, oneRow: true }).minHeight
		).toBe(90);
		expect(
			getComposerHeightBounds({ ...desktop, oneRow: true, compact: true })
				.minHeight
		).toBe(90);
		expect(
			getComposerHeightBounds({ ...desktop, oneRow: true, flush: true })
				.minHeight
		).toBe(56);
		// The phone keeps its own one-line layout.
		expect(
			getComposerHeightBounds({
				viewportWidth: 390,
				viewportHeight: 844,
				oneRow: true
			}).minHeight
		).toBe(100);
	});

	it('keeps the bar above the text when the row leaves under 160 px for it', () => {
		// Main chat at 1440: 863 px field, scroll arrow ~60, tools + send ~400.
		expect(
			fitsOneRow({ fieldWidth: 863, startInset: 60, endInset: 400 })
		).toBe(true);
		// 320 px side room: 288 px field.
		expect(
			fitsOneRow({ fieldWidth: 288, startInset: 60, endInset: 400 })
		).toBe(false);
		expect(fitsOneRow({ fieldWidth: 0, startInset: 0, endInset: 0 })).toBe(
			false
		);
	});

	it('keeps more text room on one row at a larger personal text size', () => {
		// 160 px of text room at 100 % …
		const row = { fieldWidth: 644, startInset: 60, endInset: 400 };
		expect(fitsOneRow(row)).toBe(true);
		// … is only a few words at 200 %: the bar goes above the text.
		expect(fitsOneRow({ ...row, textScale: 2 })).toBe(false);
		expect(fitsOneRow({ ...row, fieldWidth: 804, textScale: 2 })).toBe(
			true
		);
		// A smaller text size never shrinks the room below 160 px.
		expect(fitsOneRow({ ...row, fieldWidth: 643, textScale: 0.5 })).toBe(
			false
		);
	});
});
