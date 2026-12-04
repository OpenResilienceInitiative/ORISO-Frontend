import { describe, expect, it } from 'vite-plus/test';
import {
	SESSION_CARD_GEOMETRY,
	sessionCardBodyHeight,
	sessionCardPreviewIndents,
	sessionCardShapeOutside
} from './sessionCardGeometry';

// Signed-off v4 card, measured in the browser: lines start 60 / 51 / 42 px from the
// avatar's left edge; body 92 px (card 142 px with 48 px chip row and 2 px border).
describe('session card geometry', () => {
	it('steps the preview in on a diagonal around the 48 px avatar', () => {
		expect(sessionCardPreviewIndents(SESSION_CARD_GEOMETRY)).toEqual([
			60, 51, 42
		]);
	});

	it('closes the body one inset below the marks on the third line', () => {
		expect(sessionCardBodyHeight(SESSION_CARD_GEOMETRY)).toBe(92);
	});

	it('draws one polygon step per preview line', () => {
		expect(sessionCardShapeOutside(SESSION_CARD_GEOMETRY)).toBe(
			// Indents in px, line steps 16/32/48 px in rem (root 16 px).
			'polygon(0 0, 60px 0, 60px 1rem, 51px 1rem, 51px 2rem, 42px 2rem, 42px 3rem, 0 3rem)'
		);
	});

	it('derives the steps from the gap instead of hardcoding them', () => {
		expect(
			sessionCardPreviewIndents({ ...SESSION_CARD_GEOMETRY, gap: 16 })
		).toEqual([64, 55, 46]);
	});
});
