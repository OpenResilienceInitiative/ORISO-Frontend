// @vitest-environment node

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse, type Declaration, type Rule } from 'postcss-scss';
import { describe, expect, it } from 'vite-plus/test';

/**
 * A component's own colour variable must point at a scheme role (Frank,
 * 2 Dec 2026). The shared switch declared `--switch-outline: #747878` and
 * `--switch-surface-container-highest: #e4e2e2` and painted with
 * `var(--switch-…)`. Every other check saw only `var()` and let it pass, and
 * the switch stayed light grey in dark mode: the literal was laundered
 * through a local variable. This ratchet counts custom properties that are
 * set to a bare colour literal outside the scheme roots (`:root`, `html…`,
 * `[data-oriso-…]`), per file; the baseline may only go down. Write the role
 * with the literal as fallback instead: `--switch-outline: var(--m3-outline,
 * #747878)`. Run with UPDATE_SCHEME_CONTROL_TOKENS=1 after removing some.
 */
const ROOT = join(__dirname, '../../..');
const BASELINE = join(__dirname, 'schemeControlTokens.baseline.json');
const SKIP = /^src\/components\/login\//;

const scssFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return scssFiles(path);
		return name.endsWith('.scss') ? [path] : [];
	});

const LITERAL =
	/^(?:#[0-9a-f]{3,8}\b|(?:rgb|rgba|hsl|hsla)\(|(?:white|black)\b)/i;
/** Where the scheme itself is defined: the literal *is* the role there. */
const SCHEME_ROOT = /(?:^|[\s,])(?::root|html)\b|\[data-oriso-/;

const insideSchemeRoot = (decl: Declaration): boolean => {
	let node = decl.parent as Rule | undefined;
	while (node) {
		if (node.type === 'rule' && SCHEME_ROOT.test(node.selector))
			return true;
		node = node.parent as Rule | undefined;
	}
	return false;
};

export const literalControlTokens = (scss: string): number[] => {
	const lines: number[] = [];
	parse(scss).walkDecls((decl) => {
		if (
			decl.prop.startsWith('--') &&
			LITERAL.test(decl.value.trim()) &&
			!insideSchemeRoot(decl)
		)
			lines.push(decl.source?.start?.line ?? 0);
	});
	return lines;
};

const census = (): Record<string, number> =>
	Object.fromEntries(
		scssFiles(join(ROOT, 'src'))
			.map((path) => relative(ROOT, path))
			.filter((file) => !SKIP.test(file))
			.map(
				(file) =>
					[
						file,
						literalControlTokens(
							readFileSync(join(ROOT, file), 'utf8')
						).length
					] as const
			)
			.filter(([, count]) => count > 0)
			.sort(([a], [b]) => a.localeCompare(b))
	);

describe('component colour variables follow the scheme', () => {
	it('finds a literal colour variable and leaves roles and roots alone', () => {
		expect(
			literalControlTokens(`
				.a { --a-track: #e4e2e2; }
				.b { --b-track: var(--m3-surface-container-highest, #e4e2e2); }
				:root { --m3-outline: #747878; }
				html[data-oriso-personal-scheme='dark'] { --x: #000; }
				.c { --c-ink: rgba(0, 0, 0, 0.4); --c-size: 12px; }
			`)
		).toEqual([2, 6]);
	});

	it('the shared switch draws from scheme roles only', () => {
		const switchScss = readFileSync(
			join(ROOT, 'src/components/Switch/switch.module.scss'),
			'utf8'
		);
		expect(literalControlTokens(switchScss)).toEqual([]);
	});

	it('adds no literal colour variable to any stylesheet', () => {
		const now = census();
		if (process.env.UPDATE_SCHEME_CONTROL_TOKENS) {
			writeFileSync(BASELINE, `${JSON.stringify(now, null, '\t')}\n`);
		}
		const baseline: Record<string, number> = JSON.parse(
			readFileSync(BASELINE, 'utf8')
		);
		const grown = Object.entries(now)
			.filter(([file, count]) => count > (baseline[file] ?? 0))
			.map(
				([file, count]) =>
					`${file}: ${count} literal colour variable(s), baseline ${baseline[file] ?? 0}`
			);
		expect(
			grown,
			'Point the variable at a scheme role: --x: var(--m3-…, <fallback>)'
		).toEqual([]);
	});
});
