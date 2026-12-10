import { describe, expect, it } from 'vite-plus/test';
import { SESSIONS_LIST_RESIZE } from './sessionsListResize.constants';
import {
	LIST_WIDTH_VIEWPORT_SHARE,
	adjustListWidthUpward,
	scaledExpandedSnap,
	textScaledListBounds
} from './textScaledListBounds';

const {
	EXPANDED_MIN_WIDTH,
	EXPANDED_MAX_WIDTH,
	EXPANDED_SNAP_THRESHOLD,
	ICON_ONLY_THRESHOLD
} = SESSIONS_LIST_RESIZE;

describe('textScaledListBounds (Frank, 9 Dec 2026: option A)', () => {
	it('keeps today’s pixel bounds at 100 % on every desktop width', () => {
		for (const viewport of [1024, 1280, 1440, 1920]) {
			expect(textScaledListBounds(1, viewport)).toEqual({
				expandedMin: EXPANDED_MIN_WIDTH,
				expandedMax: EXPANDED_MAX_WIDTH,
				expandedSnap: EXPANDED_SNAP_THRESHOLD,
				defaultWidth: 420
			});
		}
	});

	it('never shrinks the list below today’s bounds for small text', () => {
		expect(textScaledListBounds(0.5, 1280)).toEqual(
			textScaledListBounds(1, 1280)
		);
		expect(textScaledListBounds(0.75, 1280)).toEqual(
			textScaledListBounds(1, 1280)
		);
	});

	it('grows the expanded floor with the text size at 150 %', () => {
		// 397 × 1.5 = 596, inside the 45 % cap of a 1440 px screen (648).
		const bounds = textScaledListBounds(1.5, 1440);
		expect(bounds.expandedMin).toBe(596);
		expect(bounds.expandedMax).toBe(648);
		expect(bounds.defaultWidth).toBe(630);
	});

	it('caps the growth at a share of the screen so the chat keeps room', () => {
		// 200 % on 1280 px: 794 wanted, capped at 45 % = 576.
		const bounds = textScaledListBounds(2, 1280);
		const cap = Math.round(1280 * LIST_WIDTH_VIEWPORT_SHARE);
		expect(cap).toBe(576);
		expect(bounds.expandedMin).toBe(cap);
		expect(bounds.expandedMax).toBe(cap);
		expect(bounds.defaultWidth).toBe(cap);
	});

	it('never drops below today’s bounds on a narrow desktop, even capped', () => {
		// 45 % of 1024 = 461: below the 500 px maximum of today.
		const bounds = textScaledListBounds(2, 1024);
		expect(bounds.expandedMin).toBe(461);
		expect(bounds.expandedMax).toBe(EXPANDED_MAX_WIDTH);
	});

	it('moves the icon-only ↔ expanded snap midpoint with the floor', () => {
		const bounds = textScaledListBounds(1.5, 1440);
		expect(bounds.expandedSnap).toBe(
			Math.floor((ICON_ONLY_THRESHOLD + bounds.expandedMin) / 2)
		);
	});
});

describe('adjustListWidthUpward (a self-set width is raised, not replaced)', () => {
	const bounds = textScaledListBounds(1.5, 1440);

	it('raises an expanded self-set width to the scaled floor', () => {
		expect(adjustListWidthUpward(420, bounds)).toBe(596);
	});

	it('keeps a self-set width that is already wide enough', () => {
		expect(adjustListWidthUpward(640, bounds)).toBe(640);
	});

	it('keeps the icon rail and the icon-only column as the person chose', () => {
		expect(adjustListWidthUpward(80, bounds)).toBe(80);
		expect(adjustListWidthUpward(ICON_ONLY_THRESHOLD, bounds)).toBe(
			ICON_ONLY_THRESHOLD
		);
	});
});

describe('scaledExpandedSnap (the handle’s floor beside an open pane)', () => {
	const bounds = textScaledListBounds(2, 1280);

	it('uses the scaled floor while it fits under the maximum', () => {
		expect(scaledExpandedSnap(bounds, 576)).toEqual({
			expandedMin: 576,
			expandedSnap: bounds.expandedSnap
		});
	});

	it('falls back to today’s band when a side pane leaves less room', () => {
		// 1280 px with a pane open allows 519 px: a 576 px floor would lock
		// the keys and the drag at 519.
		expect(scaledExpandedSnap(bounds, 519)).toEqual({
			expandedMin: EXPANDED_MIN_WIDTH,
			expandedSnap: EXPANDED_SNAP_THRESHOLD
		});
	});
});
