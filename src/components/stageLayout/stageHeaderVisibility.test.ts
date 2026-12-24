import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * #3073: `StageLayout` hides its header row below `lg` with an Emotion `sx`
 * rule. A stylesheet rule of the same specificity that sets `display` wins as
 * soon as a route chunk adds the stylesheet after Emotion's styles, and the
 * phone then shows the heading twice.
 */
describe('StageLayout header row', () => {
	it('leaves the visibility of the header row to the component', () => {
		const scss = readFileSync(
			new URL('StageLayout.styles.scss', import.meta.url),
			'utf8'
		);
		const blocks = [...scss.matchAll(/^\t&__header \{\n([\s\S]*?)^\t\}/gm)];

		expect(blocks).toHaveLength(1);
		expect(blocks[0][1]).not.toMatch(/^\s*display\s*:/m);
	});
});
