// @vitest-environment node

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'postcss-scss';
import { describe, expect, it } from 'vite-plus/test';

/**
 * The calendar takes its colours from the ORISO roles (FE#2926). A bare hex
 * colour belongs to no role: it keeps its light tone in dark mode and on a
 * tenant's own scheme, which is why the appointment module looked "not
 * ORISO". A hex is fine only as the fallback of a `var(--role, #hex)`, the
 * repo-wide convention for when a token is missing.
 *
 * The one exception is the avatar tone palette: six categorical tones, one
 * per person, with white initials on them. No token family exists for a
 * categorical palette, so it stays literal and is named here.
 */
const FILE = join(__dirname, 'calendar.styles.scss');

/** `prop` or `selector › prop` of the declarations allowed to hold hex. */
const ALLOWED = new Set([
	'$cal-avatar-tones',
	'.calAvatar--tone-#{$i - 1} › color'
]);

const HEX = /#[0-9a-f]{3,8}\b/gi;

/**
 * The hex colours in a value that are not the fallback of a `var()`.
 * Walks the parentheses: a hex inside `var(` after its first comma is a
 * fallback; anywhere else it is bare.
 */
const bareHexes = (value: string): string[] => {
	const found: string[] = [];
	// One frame per open parenthesis: is it a var(), and are we past its comma?
	const stack: { isVar: boolean; pastComma: boolean }[] = [];
	for (let i = 0; i < value.length; i += 1) {
		const ch = value[i];
		if (ch === '(') {
			stack.push({
				isVar: /var\s*$/i.test(value.slice(0, i)),
				pastComma: false
			});
		} else if (ch === ')') {
			stack.pop();
		} else if (ch === ',' && stack.length) {
			stack[stack.length - 1].pastComma = true;
		} else if (ch === '#') {
			HEX.lastIndex = i;
			const match = HEX.exec(value);
			if (match && match.index === i) {
				const top = stack[stack.length - 1];
				// `#{...}` interpolation is not a colour and does not match.
				if (!(top?.isVar && top.pastComma)) found.push(match[0]);
				i += match[0].length - 1;
			}
		}
	}
	return found;
};

const bareHexDeclarations = (scss: string): string[] => {
	const hits: string[] = [];
	parse(scss).walkDecls((decl) => {
		const parent = decl.parent as { selector?: string } | undefined;
		const key = parent?.selector
			? `${parent.selector} › ${decl.prop}`
			: decl.prop;
		if (ALLOWED.has(key) || ALLOWED.has(decl.prop)) return;
		for (const hex of bareHexes(decl.value)) {
			hits.push(`line ${decl.source?.start?.line}: ${key}: ${hex}`);
		}
	});
	return hits;
};

describe('calendar colour tokens (FE#2926)', () => {
	it('tells a bare hex from a token fallback', () => {
		expect(bareHexes('var(--m3-primary, #a5000a)')).toEqual([]);
		expect(
			bareHexes('var(--a, var(--m3-primary-fixed, #ffdad5))')
		).toEqual([]);
		expect(
			bareHexes(
				'color-mix(in srgb, var(--m3-primary, #a5000a) 8%, transparent)'
			)
		).toEqual([]);
		expect(bareHexes('0 0 0 1.5px #f4f2f2')).toEqual(['#f4f2f2']);
		expect(bareHexes('color-mix(in srgb, #fff 8%, transparent)')).toEqual(
			['#fff']
		);
		expect(bareHexes('#{$i - 1}')).toEqual([]);
	});

	it('has no bare hex colour outside the avatar tone palette', () => {
		expect(
			bareHexDeclarations(readFileSync(FILE, 'utf8')),
			'Use an ORISO role: var(--m3-…, #fallback)'
		).toEqual([]);
	});
});
