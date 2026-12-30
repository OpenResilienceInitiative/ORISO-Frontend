// @vitest-environment node
/**
 * FE#2926 (Frank, 21 Dec 2026): the calendar toolbar had a pill of its own
 * for every control (48, 42, 40, 34, 28 px), text at 12.5 px and weight 600
 * and a hover in a literal wine red. One ORISO control height now: 40 px
 * (5 × the 8 px grid) from one shared mixin, like the header icon buttons of
 * the consultant chat; the date pair and the view switch are the canonical
 * `SplitButton`. Touch layouts keep their 44 px targets (test finding C25),
 * from the same mixin.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const read = (path: string) =>
	readFileSync(resolve(process.cwd(), path), 'utf8');

const scss = read('src/components/calendar/calendar.styles.scss');
const page = read('src/components/calendar/CalendarPage.tsx');

interface Declaration {
	path: string[];
	property: string;
	value: string;
}

/** Every declaration with the selectors it sits under; comments dropped. */
const declarations = (source: string): Declaration[] => {
	const text = source
		.replace(/\/\*[\s\S]*?\*\//g, '')
		.replace(/(^|[^:])\/\/.*$/gm, '$1');
	const out: Declaration[] = [];
	const stack: string[] = [];
	let chunk = '';
	for (const char of text) {
		if (char === '{') {
			stack.push(chunk.trim());
			chunk = '';
		} else if (char === '}') {
			stack.pop();
			chunk = '';
		} else if (char === ';') {
			const match = chunk.trim().match(/^([\w$@-]+)\s*:?\s*([\s\S]*)$/);
			if (match)
				out.push({
					path: [...stack],
					property: match[1],
					value: match[2].trim()
				});
			chunk = '';
		} else chunk += char;
	}
	return out;
};

const all = declarations(scss);

/** The controls of the header and the date bar. */
const CONTROLS = [
	'create',
	'round',
	'navButton',
	'segmented',
	'person',
	'digits'
] as const;
/** Everything in the toolbar that carries text. */
const TOOLBAR =
	/\.calendarStage__(create|createLabel|round|viewButton|viewLabel|digits?|toolbar|nav|navButton|todayPair|today|jump|range|segmented|segment|zoomButton|person|agency|viewSplit|todaySplit)(?![\w-])/;
const inToolbar = (d: Declaration) => d.path.some((s) => TOOLBAR.test(s));

describe('calendar toolbar: one ORISO control (FE#2926)', () => {
	it('defines one control height on the 8 px grid, in one mixin', () => {
		expect(scss).toMatch(/^\$cal-control-height:\s*\$grid-base \* 5;/m);
		expect(scss).toMatch(/@mixin cal-control\(/);
	});

	it.each(CONTROLS)('builds .calendarStage__%s from the mixin', (name) => {
		const own = all.filter(
			(d) =>
				d.path.length === 1 &&
				d.path[0] === `.calendarStage__${name}` &&
				d.property === '@include'
		);
		expect(own.map((d) => d.value)).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/^cal-(icon-)?control\b/)
			])
		);
	});

	it('sizes no toolbar control with a literal height or width', () => {
		const literal = all
			.filter(inToolbar)
			.filter((d) => /^(min-|max-)?(height|width)$/.test(d.property))
			.filter((d) => /^\d+(\.\d+)?(px|rem)$/.test(d.value))
			.map((d) => `${d.path.join(' ')} { ${d.property}: ${d.value} }`);
		expect(literal).toEqual([]);
	});

	it('rounds the toolbar from the control, not with 999px', () => {
		const pills = all
			.filter(inToolbar)
			.filter(
				(d) => d.property === 'border-radius' && d.value === '999px'
			)
			.map((d) => d.path.join(' '));
		expect(pills).toEqual([]);
	});

	it('keeps the toolbar text on the type scale: no 12.5 px, no 600', () => {
		const off = all
			.filter(inToolbar)
			.filter(
				(d) =>
					(d.property === 'font-size' &&
						/\d+\.\d+px/.test(d.value)) ||
					(d.property === 'font-weight' &&
						!/^(400|500|700|\$font-weight-\w+|inherit)$/.test(
							d.value
						))
			)
			.map((d) => `${d.path.join(' ')} { ${d.property}: ${d.value} }`);
		expect(off).toEqual([]);
	});

	it('hovers with a state layer or a token, not a literal wine red', () => {
		expect(scss).not.toMatch(/rgba\(\s*65,\s*0,\s*1/);
	});

	it('highlights "Heute ▾" with ORISO tokens (Frank, 22 Dec 2026)', () => {
		const today = declarations(scss).filter(
			({ path }) =>
				path.includes('.calendarPage:not(.calendarPage--compact)') &&
				path.some((part) => part.includes('calendarStage__todaySplit'))
		);
		const value = (property: string) =>
			today.find((entry) => entry.property === property)?.value;
		expect(value('background')).toBe(
			'var(--m3-primary-fixed-dim, #ffb4aa)'
		);
		expect(value('color')).toBe('var(--m3-on-primary-fixed, #410001)');
	});

	it('takes "Heute ▾" and the view switch from the canonical SplitButton', () => {
		expect(page).toMatch(
			/import \{ SplitButton \} from '\.\.\/splitButton\/SplitButton';/
		);
		expect(page).toMatch(/mainDataCy="calendar-today"/);
		expect(page).toMatch(/trailingDataCy="calendar-jump"/);
		expect(page).toMatch(/mainDataCy="calendar-view-menu"/);
		for (const old of [
			'calendarStage__today"',
			'calendarStage__jump"',
			'calendarStage__viewButton"'
		])
			expect(page).not.toContain(`className="${old}`);
	});
});
