import { describe, expect, it } from 'vite-plus/test';
import {
	calculateAutoComposerHeight,
	clampComposerHeight,
	COMPOSER_MAX_VIEWPORT_FRACTION,
	getEffectiveComposerHeight,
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

	it('grows with content up to six lines', () => {
		expect(
			calculateAutoComposerHeight({
				contentHeight: 112,
				lineHeight: 22.4,
				composerChromeHeight: 122,
				bounds
			})
		).toBe(234);
	});

	it('caps automatic growth at six lines, then the text scrolls inside (P0, 03.12.2026)', () => {
		// Like Slack: 6 × 22.4 + 122 = 256.4. Fourteen lines (436) filled a
		// phone screen above the keyboard.
		expect(
			calculateAutoComposerHeight({
				contentHeight: 448,
				lineHeight: 22.4,
				composerChromeHeight: 122,
				bounds
			})
		).toBeCloseTo(256.4, 0);
		// The phone: one-line rest (100) + five more 19.6 px lines.
		expect(
			calculateAutoComposerHeight({
				contentHeight: 20 * 19.6,
				lineHeight: 19.6,
				composerChromeHeight: 80,
				bounds: { minHeight: 100, maxHeight: 541 }
			})
		).toBeCloseTo(197.6, 0);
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
