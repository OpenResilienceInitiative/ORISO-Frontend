import fs from 'node:fs';
import path from 'node:path';
import i18next from 'i18next';
import { describe, expect, it } from 'vite-plus/test';
import en from './en/common.json';

const DIR = path.join(process.cwd(), 'src/resources/i18n');

const dottedKeys = (node: unknown, trail: string[] = []): string[] =>
	node && typeof node === 'object'
		? Object.entries(node).flatMap(([key, value]) => [
				...(key.includes('.') ? [[...trail, key].join(' > ')] : []),
				...dottedKeys(value, [...trail, key])
			])
		: [];

describe('translation keys stay reachable (FE#1103)', () => {
	it('no catalogue uses a dot inside a key name', () => {
		// i18next splits every lookup on ".", so such a key can never be read.
		const offenders = fs
			.readdirSync(DIR, { recursive: true, encoding: 'utf8' })
			.filter((file) => file.endsWith('.json'))
			.flatMap((file) =>
				dottedKeys(
					JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'))
				).map((key) => `${file}: ${key}`)
			);

		expect(offenders).toEqual([]);
	});

	it('resolves the English consulting-type select label', async () => {
		const instance = i18next.createInstance();
		await instance.init({
			lng: 'en',
			resources: { en: { translation: en } }
		});

		expect(
			instance.t(
				'registration.consultingTypeAgencySelection.consultingType.select.label'
			)
		).toBe('Topic');
	});
});
