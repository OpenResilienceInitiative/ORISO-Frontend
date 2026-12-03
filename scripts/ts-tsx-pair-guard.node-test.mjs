// Guard: no `Foo.ts` next to `Foo.tsx` under src/ (node:test, outside vitest on purpose).
// Run: npm run test:ts-tsx-pairs (part of lint:scripts)
//
// Why: an import without extension (`./Foo`) resolves to `Foo.ts` first in
// Vite, so the `.tsx` file is silently ignored. Storybook then shows its red
// error page ("… does not provide an export named 'Foo'") and agents send that
// page around as a screenshot. Existing pairs are ratcheted below; remove an
// entry once the pair is merged, never add one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const KNOWN_PAIRS = new Set([
	'src/components/Switch/Switch.stories',
	'src/components/form/OrisoTextField.stories'
]);

// Pure: takes repo-relative paths, returns the stems that exist as .ts and .tsx.
export const findTsTsxPairs = (files) => {
	const all = new Set(files);
	return files
		.filter((f) => f.endsWith('.ts') && !f.endsWith('.d.ts'))
		.map((f) => f.slice(0, -'.ts'.length))
		.filter((stem) => all.has(`${stem}.tsx`))
		.sort();
};

// Tracked files only, so stray untracked files in a checkout cannot fail or pass the gate.
const trackedSrcFiles = () =>
	execFileSync('git', ['ls-files', '-z', '--', 'src'], {
		cwd: root,
		encoding: 'utf8'
	})
		.split('\0')
		.filter(Boolean);

test('the scan finds a .ts/.tsx pair and ignores .d.ts', () => {
	assert.deepEqual(
		findTsTsxPairs([
			'src/a/Foo.ts',
			'src/a/Foo.tsx',
			'src/a/Bar.d.ts',
			'src/a/Bar.tsx',
			'src/a/Baz.ts'
		]),
		['src/a/Foo']
	);
});

test('no new Foo.ts next to Foo.tsx under src/', () => {
	const pairs = findTsTsxPairs(trackedSrcFiles());
	const added = pairs.filter((p) => !KNOWN_PAIRS.has(p));
	assert.deepEqual(
		added,
		[],
		`Rename or merge these so only one of Foo.ts / Foo.tsx exists (Vite resolves .ts first):\n${added.join('\n')}`
	);
	const gone = [...KNOWN_PAIRS].filter((p) => !pairs.includes(p));
	assert.deepEqual(
		gone,
		[],
		`Pair resolved — delete it from KNOWN_PAIRS:\n${gone.join('\n')}`
	);
});
