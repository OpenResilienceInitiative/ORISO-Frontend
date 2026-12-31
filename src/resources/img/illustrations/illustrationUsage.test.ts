import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const SRC = path.join(process.cwd(), 'src');
const DIR = path.join(SRC, 'resources/img/illustrations');

const walk = (dir: string): string[] =>
	fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const full = path.join(dir, entry.name);
		return entry.isDirectory() ? walk(full) : [full];
	});

const isProductionSource = (file: string) =>
	/\.(tsx?|scss)$/.test(file) && !/\.(test|spec)\.tsx?$/.test(file);

describe('illustrations ship only when a screen uses them', () => {
	it('every artwork file is imported by the app or a story (FE#938)', () => {
		const sources = walk(SRC)
			.filter(isProductionSource)
			.map((file) => fs.readFileSync(file, 'utf8'))
			.join('\n');

		const unused = walk(DIR)
			.filter((file) => !/\.tsx?$/.test(file))
			.map((file) => path.relative(DIR, file))
			// The quote closes the path in both `from '…'` and `url('…')`.
			.filter((name) => !sources.includes(`illustrations/${name}'`));

		expect(unused).toEqual([]);
	});
});
