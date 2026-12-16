import { describe, expect, it } from 'vite-plus/test';
import {
	shouldCollapseRailExtras,
	shouldForgetRailMore
} from './railExtrasOverflow';

describe('shouldCollapseRailExtras', () => {
	it('keeps the optional items in a rail tall enough for everything', () => {
		expect(
			shouldCollapseRailExtras({
				available: 900,
				top: 500,
				core: 160,
				extras: 220,
				more: 80
			})
		).toBe(false);
	});

	it('moves them into "Mehr" once they would push the items above into scrolling', () => {
		expect(
			shouldCollapseRailExtras({
				available: 800,
				top: 500,
				core: 160,
				extras: 220,
				more: 80
			})
		).toBe(true);
	});

	it('ignores sub-pixel rounding at the exact fit', () => {
		expect(
			shouldCollapseRailExtras({
				available: 879.6,
				top: 500,
				core: 160,
				extras: 220,
				more: 80
			})
		).toBe(false);
	});

	it('never collapses when there is nothing optional to move', () => {
		expect(
			shouldCollapseRailExtras({
				available: 300,
				top: 500,
				core: 160,
				extras: 0,
				more: 80
			})
		).toBe(false);
	});

	it('keeps a lone item that is no taller than "Mehr" in the rail', () => {
		expect(
			shouldCollapseRailExtras({
				available: 600,
				top: 500,
				core: 160,
				extras: 60,
				more: 80
			})
		).toBe(false);
	});
});

describe('shouldForgetRailMore', () => {
	const inMehr = { collapsed: true, remeasuring: false };
	const measuring = { collapsed: false, remeasuring: true };
	const inRail = { collapsed: false, remeasuring: false };

	it('forgets an open "Mehr" when the rail grows or the breakpoint changes', () => {
		expect(shouldForgetRailMore(inMehr, inRail)).toBe(true);
	});

	it('keeps it while the extras only came back to be measured', () => {
		expect(shouldForgetRailMore(inMehr, measuring)).toBe(false);
	});

	it('keeps it when the re-measurement puts them back into "Mehr"', () => {
		expect(shouldForgetRailMore(measuring, inMehr)).toBe(false);
	});

	it('forgets it when the re-measurement confirms they fit in the rail', () => {
		expect(shouldForgetRailMore(measuring, inRail)).toBe(true);
	});

	it('has nothing to forget while the extras stay in the rail', () => {
		expect(shouldForgetRailMore(inRail, inRail)).toBe(false);
	});
});
