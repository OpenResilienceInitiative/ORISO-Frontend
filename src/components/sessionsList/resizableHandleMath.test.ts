import { describe, expect, it } from 'vite-plus/test';
import {
	clampWidth,
	snapSessionsListWidth,
	widthFromPointer
} from './resizableHandleMath';

describe('widthFromPointer (T2: one handle, two anchors)', () => {
	it('grows the session list with the pointer moving right (end anchor)', () => {
		expect(
			widthFromPointer({
				clientX: 420,
				left: 0,
				right: 397,
				anchor: 'end'
			})
		).toBe(420);
	});

	it('grows the side panel with the pointer moving left (start anchor)', () => {
		// Panel spans 880–1280; pointer at 800 → 480 wide.
		expect(
			widthFromPointer({
				clientX: 800,
				left: 880,
				right: 1280,
				anchor: 'start'
			})
		).toBe(480);
	});

	it('rounds to whole pixels', () => {
		expect(
			widthFromPointer({
				clientX: 10.4,
				left: 0,
				right: 0,
				anchor: 'end'
			})
		).toBe(10);
	});
});

describe('clampWidth', () => {
	it('keeps a width inside [min, max]', () => {
		expect(clampWidth(700, 80, 600)).toBe(600);
		expect(clampWidth(10, 80, 600)).toBe(80);
		expect(clampWidth(300, 80, 600)).toBe(300);
	});
});

describe('snapSessionsListWidth (unchanged list rule)', () => {
	it('snaps the truncated mid-range to rail or icon-only', () => {
		expect(snapSessionsListWidth(120, 80, 600)).toBe(80);
		expect(snapSessionsListWidth(180, 80, 600)).toBe(220);
	});

	it('snaps between icon-only and the expanded minimum', () => {
		expect(snapSessionsListWidth(260, 80, 600)).toBe(220);
		expect(snapSessionsListWidth(350, 80, 600)).toBe(397);
	});

	it('leaves the expanded band alone', () => {
		expect(snapSessionsListWidth(450, 80, 600)).toBe(450);
	});
});

describe('snapSessionsListWidth with a text-scaled floor (Frank, 9 Dec 2026)', () => {
	const scaled = { expandedMin: 596, expandedSnap: 408 };

	it('snaps the gap below a scaled floor to that floor', () => {
		expect(snapSessionsListWidth(450, 80, 700, scaled)).toBe(596);
	});

	it('snaps the lower half of the gap back to icon-only', () => {
		expect(snapSessionsListWidth(400, 80, 700, scaled)).toBe(220);
	});

	it('leaves the scaled expanded band alone', () => {
		expect(snapSessionsListWidth(650, 80, 700, scaled)).toBe(650);
	});

	it('never returns more than the maximum it was given', () => {
		expect(snapSessionsListWidth(450, 80, 519, scaled)).toBe(519);
	});
});
