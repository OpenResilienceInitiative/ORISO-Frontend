import { describe, expect, it } from 'vite-plus/test';
import { shouldCollapseRailExtras } from './railExtrasOverflow';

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
