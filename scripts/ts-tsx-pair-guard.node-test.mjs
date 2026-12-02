// Guard: no `Foo.ts` next to `Foo.tsx` under src/ (node:test, outside vitest on purpose).
// Run: npm run test:ts-tsx-pairs (part of lint:scripts)
//
// Why: an import without extension (`./Foo`) resolves to `Foo.ts` first in
// Vite, so the `.tsx` file is silently ignored. Storybook then shows its red
// error page ("… does not provide an export named 'Foo'") and agents send that
// page around as a screenshot. Existing pairs are ratcheted below; remove an
// entry once the pair is merged, never add one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const KNOWN_PAIRS = new Set([
	'src/components/calendar/calendarQuickEntry.test',
	'src/components/call/askerCallInfo/askerSelfBooking.test',
	'src/components/Switch/Switch.stories',
	'src/components/form/OrisoTextField.stories'
]);

export const findTsTsxPairs = (dir, base = dir) =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const file = path.join(dir, entry.name);
		if (entry.isDirectory()) return findTsTsxPairs(file, base);
		if (!entry.name.endsWith('.ts') || entry.name.endsWith('.d.ts'))
			return [];
		const stem = file.slice(0, -'.ts'.length);
		return fs.existsSync(`${stem}.tsx`)
			? [path.relative(base, stem).split(path.sep).join('/')]
			: [];
	});

test('the scan finds a .ts/.tsx pair and ignores .d.ts', () => {
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pair-guard-'));
	try {
		fs.mkdirSync(path.join(tmp, 'src/a'), { recursive: true });
		for (const f of [
			'a/Foo.ts',
			'a/Foo.tsx',
			'a/Bar.d.ts',
			'a/Bar.tsx',
			'a/Baz.ts'
		])
			fs.writeFileSync(path.join(tmp, 'src', f), '');
		assert.deepEqual(findTsTsxPairs(path.join(tmp, 'src'), tmp), [
			'src/a/Foo'
		]);
	} finally {
		fs.rmSync(tmp, { recursive: true, force: true });
	}
});

test('no new Foo.ts next to Foo.tsx under src/', () => {
	const pairs = findTsTsxPairs(path.join(root, 'src'), root);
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
