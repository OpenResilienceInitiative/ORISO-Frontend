import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

test('the react-dom shim names every react-dom export', () => {
	const shim = readFileSync(
		new URL('../src/react-dom-shim.ts', import.meta.url),
		'utf8'
	);
	const [, names] = shim.match(/export const \{([^}]*)\} = ReactDOM;/);
	const expected = Object.keys(createRequire(import.meta.url)('react-dom'));
	assert.deepEqual(
		names
			.split(',')
			.map((name) => name.trim())
			.filter(Boolean)
			.sort(),
		expected.sort()
	);
});
