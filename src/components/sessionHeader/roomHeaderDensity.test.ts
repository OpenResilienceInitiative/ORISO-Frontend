import { describe, expect, it } from 'vite-plus/test';
import {
	HEADER_COMPACT_WIDTH,
	HEADER_TITLE_MIN_SHARE,
	HEADER_TITLE_MIN_WIDTH,
	fittingStackFaces,
	resolveRoomHeaderDensity,
	titleShareOf
} from './roomHeaderDensity';
import {
	HEADER_STACK_MAX_VISIBLE,
	STACK_MAX_VISIBLE_PHONE
} from '../message/participantStack';

describe('resolveRoomHeaderDensity', () => {
	it('gives a roomy pane the card stack: three faces before the badge', () => {
		const density = resolveRoomHeaderDensity({ width: 840 });
		expect(density.compact).toBe(false);
		expect(density.callsInMenu).toBe(false);
		expect(density.stackMaxVisible).toBe(HEADER_STACK_MAX_VISIBLE);
	});

	/**
	 * Measured on the running stage (1280 × 820, story (d)): with the calls
	 * inline the main header spends 136 px on the type pill + avatar stack
	 * and 134 px on the menu, so the title column is `pane − 302`. D8's own
	 * rule — the title keeps at least 40 % of the row — breaks at 482 px;
	 * at 480 px the name is the first thing to be clipped (9 px). Hence the
	 * threshold.
	 */
	it('moves the calls into the kebab as soon as the title would fall under 40 % of the row', () => {
		expect(HEADER_COMPACT_WIDTH).toBe(480);
		expect(HEADER_TITLE_MIN_SHARE).toBe(0.4);
		const density = resolveRoomHeaderDensity({
			width: HEADER_COMPACT_WIDTH - 1
		});
		expect(density.compact).toBe(true);
		expect(density.callsInMenu).toBe(true);
		expect(density.stackMaxVisible).toBe(STACK_MAX_VISIBLE_PHONE);
	});

	it('is compact all the way down to the 320 px drag floor', () => {
		const density = resolveRoomHeaderDensity({ width: 320 });
		expect(density.compact).toBe(true);
		expect(density.callsInMenu).toBe(true);
		expect(density.stackMaxVisible).toBe(STACK_MAX_VISIBLE_PHONE);
	});

	it('keeps the phone compact whatever its width reports (T4/D8)', () => {
		const density = resolveRoomHeaderDensity({ width: 900, phone: true });
		expect(density.compact).toBe(true);
		expect(density.callsInMenu).toBe(true);
		expect(density.stackMaxVisible).toBe(STACK_MAX_VISIBLE_PHONE);
	});

	it('waits for the first measurement instead of guessing compact', () => {
		const density = resolveRoomHeaderDensity({ width: null });
		expect(density.compact).toBe(false);
		expect(density.stackMaxVisible).toBe(HEADER_STACK_MAX_VISIBLE);
		expect(resolveRoomHeaderDensity({ width: 0 }).compact).toBe(false);
		expect(resolveRoomHeaderDensity({ width: NaN }).compact).toBe(false);
	});

	it('titleShareOf reports what is left of the row for the name', () => {
		// 840 px pane: 32 px header inset, 136 px stack, 134 px menu.
		expect(titleShareOf({ rowWidth: 808, chromeWidth: 270 })).toBeCloseTo(
			(808 - 270) / 808,
			5
		);
		expect(titleShareOf({ rowWidth: 0, chromeWidth: 270 })).toBe(0);
	});
});

/**
 * Frank, 1 Dec 2026: on a phone or narrow pane one face is fine, but the
 * "+N" badge sits right next to it; the name gives way (down to
 * HEADER_TITLE_MIN_WIDTH, then "…") so more faces show where they fit.
 */
describe('fittingStackFaces', () => {
	const chromeWidth = 74;
	it('keeps the floor (one face) before the first measurement', () => {
		expect(
			fittingStackFaces({
				total: 6,
				rowWidth: null,
				chromeWidth,
				floor: 1
			})
		).toBe(1);
	});

	it('shows three faces when the name still has room', () => {
		expect(
			fittingStackFaces({
				total: 6,
				rowWidth: 400,
				chromeWidth,
				floor: 1
			})
		).toBe(3);
	});

	it('shows two faces when a third would squeeze the name under its minimum', () => {
		expect(
			fittingStackFaces({
				total: 6,
				rowWidth: 250,
				chromeWidth,
				floor: 1
			})
		).toBe(2);
	});

	it('falls back to one face + badge on the narrowest rows', () => {
		expect(
			fittingStackFaces({
				total: 6,
				rowWidth: 200,
				chromeWidth,
				floor: 1
			})
		).toBe(1);
	});

	it('never shows more faces than people and never folds below the floor', () => {
		expect(
			fittingStackFaces({
				total: 2,
				rowWidth: 400,
				chromeWidth,
				floor: 1
			})
		).toBe(2);
		expect(
			fittingStackFaces({
				total: 6,
				rowWidth: 400,
				chromeWidth,
				floor: 3
			})
		).toBe(3);
	});

	it('keeps D8: the name never drops under 40 % of the shared width', () => {
		expect(HEADER_TITLE_MIN_WIDTH).toBe(96);
		for (const rowWidth of [200, 250, 300, 350, 400, 480]) {
			const faces = fittingStackFaces({
				total: 27,
				rowWidth,
				chromeWidth,
				floor: 1
			});
			if (faces === 1) continue;
			const stack = 48 + (faces - 1) * 24 + 8;
			const shared = rowWidth - chromeWidth;
			expect((shared - stack) / shared).toBeGreaterThanOrEqual(
				HEADER_TITLE_MIN_SHARE
			);
		}
	});
});
