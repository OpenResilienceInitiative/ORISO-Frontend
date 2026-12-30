import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

const I18N = join(__dirname, '../../resources/i18n');
const LOCALES = ['de', 'en', 'fr', 'ru', 'tr', 'ti'];

/* Every `message.forwarded.*` key the forwarding components ask for. */
const usedKeys = (): string[] => {
	const keys = new Set<string>();
	const dirs = [__dirname, join(__dirname, '../message')];
	dirs.forEach((dir) =>
		readdirSync(dir)
			.filter(
				(file) =>
					/\.tsx?$/.test(file) && !/\.(test|stories)\./.test(file)
			)
			.forEach((file) => {
				const source = readFileSync(join(dir, file), 'utf8');
				for (const match of source.matchAll(
					/'message\.forwarded\.([A-Za-z]+)'/g
				)) {
					keys.add(match[1]);
				}
			})
	);
	return [...keys].sort();
};

describe('forwarding texts (FE#2926)', () => {
	const keys = usedKeys();

	it('finds the keys it guards', () => {
		expect(keys).toEqual(
			expect.arrayContaining([
				'label',
				'loading',
				'loadFailed',
				'partialText'
			])
		);
	});

	it.each(LOCALES)('has every forwarding text in %s', (locale) => {
		const catalogue = JSON.parse(
			readFileSync(join(I18N, locale, 'common.json'), 'utf8')
		);
		const forwarded = catalogue.message?.forwarded ?? {};
		expect(keys.filter((key) => !forwarded[key])).toEqual([]);
	});
});
