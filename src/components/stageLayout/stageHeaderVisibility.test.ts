import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * #3073: `StageLayout` hides its header row below `lg` with an Emotion `sx`
 * rule. A stylesheet rule of the same specificity that sets `display` wins
 * when the sheet lands after Emotion's styles, as it does behind the
 * registration handover still, and the phone then shows the heading twice.
 */
const headerRulesSettingDisplay = (scss: string) => {
	const source = scss.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
	const open: { selector: string; own: string }[] = [];
	const offending: string[] = [];
	let text = '';
	for (const char of source.replace(/#\{[^}]*\}/g, 'x')) {
		if (char === '{') {
			const end = text.lastIndexOf(';') + 1;
			if (open.length) open[open.length - 1].own += text.slice(0, end);
			open.push({ selector: text.slice(end).trim(), own: '' });
			text = '';
		} else if (char === '}') {
			const rule = open.pop()!;
			const targetsRow = rule.selector
				.split(',')
				.some((s) => /(\.stageLayout|&)__header$/.test(s.trim()));
			if (targetsRow && /(^|;)\s*display\s*:/.test(rule.own + text)) {
				offending.push(rule.selector);
			}
			text = '';
		} else {
			text += char;
		}
	}
	return offending;
};

describe('StageLayout header row', () => {
	it('leaves the visibility of the header row to the component', () => {
		const scss = readFileSync(
			new URL('StageLayout.styles.scss', import.meta.url),
			'utf8'
		);

		expect(headerRulesSettingDisplay(scss)).toEqual([]);
	});
});
