import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';

/* The public legal page drops paragraphs of the login popup's platform note by
   position (LegalPageWrapper): the first ("not signed in with a Beratungsstelle
   yet") and, for the imprint, the last ("you see its imprint once you have
   chosen one"). That only holds while every locale keeps the same paragraph
   count and order — a translator merging two paragraphs would silently drop
   the wrong sentence. */
const I18N = join(__dirname, '../../resources/i18n');
const locales = readdirSync(I18N, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => entry.name);

const paragraphs = (locale: string, key: 'impressum' | 'dataprotection') => {
	const json = JSON.parse(
		readFileSync(join(I18N, locale, 'common.json'), 'utf8')
	);
	const note: string | undefined = json?.login?.legal?.platform?.[key];
	return note?.split('\n\n') ?? null;
};

const reference = {
	impressum: paragraphs('de', 'impressum')!.length,
	dataprotection: paragraphs('de', 'dataprotection')!.length
};

describe.each(locales)('platform legal note in %s', (locale) => {
	it.each(['impressum', 'dataprotection'] as const)(
		'%s has the paragraph count of the German note (or is absent)',
		(key) => {
			const note = paragraphs(locale, key);
			if (note) {
				expect(note).toHaveLength(reference[key]);
			}
		}
	);
});
