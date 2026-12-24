import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/** #968: the catalogues must not name one welfare organisation as the provider. */
describe('provider name in the translation catalogues', () => {
	const locales = fs
		.readdirSync(__dirname, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name);

	it.each(locales)('%s does not name a welfare organisation', (locale) => {
		const folder = path.join(__dirname, locale);
		const offending = fs
			.readdirSync(folder)
			.filter((file) => file.endsWith('.json'))
			.filter((file) =>
				/caritas|каритас|diakoni|диакон/i.test(
					fs.readFileSync(path.join(folder, file), 'utf8')
				)
			);
		expect(offending).toEqual([]);
	});
});
