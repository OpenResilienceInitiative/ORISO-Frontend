// @vitest-environment node

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'postcss-scss';
import { describe, expect, it } from 'vite-plus/test';

/**
 * Text and icon colours come from a role, never from a fixed colour
 * (FE#1134). A fixed ink belongs to no fill: `color: #ffe2de` on the selected
 * card's appointment button read on red in light mode and vanished on the
 * light salmon fill in dark mode, because the fill switched and the ink did
 * not. The paired-ink lint only sees a fill and an ink inside one rule; this
 * ratchet catches the ink set alone. Existing fixed inks are counted per file
 * in the baseline and may only go down. Run with UPDATE_LITERAL_INK=1 after
 * removing some, to lock the lower count in.
 */
const ROOT = join(__dirname, '../../..');
const BASELINE = join(__dirname, 'literalInk.baseline.json');
// The sign-in page keeps its own stage and is owned elsewhere.
const SKIP = /^src\/components\/login\//;

const scssFiles = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return scssFiles(path);
		return name.endsWith('.scss') ? [path] : [];
	});

const INK = /^(?:color|fill|stroke|-webkit-text-fill-color|caret-color)$/;
// A colour literal at the start of the value: hex, rgb()/hsl(), or a name.
const LITERAL =
	/^(?:#[0-9a-f]{3,8}\b|(?:rgb|rgba|hsl|hsla)\(|(?:white|black)\b)/i;

const literalInks = (scss: string): number[] => {
	const lines: number[] = [];
	parse(scss).walkDecls((decl) => {
		if (INK.test(decl.prop) && LITERAL.test(decl.value.trim()))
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
						literalInks(readFileSync(join(ROOT, file), 'utf8'))
							.length
					] as const
			)
			.filter(([, count]) => count > 0)
			.sort(([a], [b]) => a.localeCompare(b))
	);

describe('fixed ink colours', () => {
	it('finds a fixed ink and leaves role inks alone', () => {
		expect(
			literalInks(`
				.a { color: #ffe2de; }
				.b { fill: rgba(0, 0, 0, 0.5); }
				.c { color: var(--m3-on-primary, #ffffff); }
				.d { color: currentColor; background: #fff; }
				.e { stroke: white; }
			`)
		).toEqual([2, 3, 6]);
	});

	it('adds no fixed ink to any stylesheet', () => {
		const now = census();
		if (process.env.UPDATE_LITERAL_INK) {
			writeFileSync(BASELINE, `${JSON.stringify(now, null, '\t')}\n`);
		}
		const baseline: Record<string, number> = JSON.parse(
			readFileSync(BASELINE, 'utf8')
		);
		const grown = Object.entries(now)
			.filter(([file, count]) => count > (baseline[file] ?? 0))
			.map(
				([file, count]) =>
					`${file}: ${count} fixed ink(s), baseline ${baseline[file] ?? 0}`
			);
		expect(
			grown,
			'Use the ink of the fill you sit on (an --m3-on-* ink or an --oriso- role)'
		).toEqual([]);
	});
});
