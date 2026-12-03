/**
 * #2792: the call entry room was German prototype copy; on an English phone
 * it mixed German and English. Every word now comes from
 * `registration.callEntry.*` (or the knock wait dialog's keys) in each
 * catalogue.
 */
import { flatten } from 'flat';
import i18next from 'i18next';
import { describe, expect, it } from 'vite-plus/test';
import de from '../../../resources/i18n/de/common.json';
import deInformal from '../../../resources/i18n/de@informal/common.json';
import en from '../../../resources/i18n/en/common.json';
import fr from '../../../resources/i18n/fr/common.json';
import ru from '../../../resources/i18n/ru/common.json';
import ti from '../../../resources/i18n/ti/common.json';
import tr from '../../../resources/i18n/tr/common.json';
import { callEntryCopyOf } from './callEntryCopy';

type Catalogue = Record<string, unknown>;
const PREFIX = 'registration.callEntry.';

const keysOf = (catalogue: Catalogue) =>
	Object.entries(flatten<Catalogue, Record<string, unknown>>(catalogue))
		.filter(([key]) => key.startsWith(PREFIX))
		.reduce<Record<string, string>>((all, [key, value]) => {
			all[key] = String(value);
			return all;
		}, {});

const german = keysOf(de);
const full: Record<string, Catalogue> = { en, fr, ru, tr };

/*
 * Privacy promises ("nobody sees you until you join", "nobody nearby
 * listens in") have no native-reviewed Tigrinya text yet; as with
 * `knockWait.ready.description`, `ti` falls back to German for them.
 */
const TI_PRIVACY_KEYS = [
	`${PREFIX}intro.video`,
	`${PREFIX}intro.audio`,
	`${PREFIX}headsetTip`
];

const instanceFor = async (lng: string, catalogue: Catalogue) => {
	const instance = i18next.createInstance();
	await instance.init({
		lng,
		fallbackLng: { 'de@informal': ['de'], 'default': ['de'] },
		defaultNS: 'common',
		resources: { de: { common: de }, [lng]: { common: catalogue } },
		interpolation: { escapeValue: false }
	});
	return instance;
};

const placeholders = (text: string) =>
	(text.match(/{{\w+}}/g) ?? []).sort().join(',');

describe('call entry copy in every language (#2792)', () => {
	it('has German copy for the room', () => {
		expect(Object.keys(german).length).toBeGreaterThan(50);
	});

	it.each(Object.keys(full))('%s has every key, filled in', (lng) => {
		const translated = keysOf(full[lng]);
		for (const key of Object.keys(german)) {
			expect(translated[key], `${lng} ${key}`).toBeTruthy();
			expect(placeholders(translated[key]), `${lng} ${key}`).toBe(
				placeholders(german[key])
			);
		}
	});

	it('ti has every key but the privacy promises', () => {
		const translated = keysOf(ti);
		for (const key of Object.keys(german)) {
			if (TI_PRIVACY_KEYS.includes(key)) {
				expect(translated[key], key).toBeUndefined();
			} else {
				expect(translated[key], `ti ${key}`).toBeTruthy();
				expect(placeholders(translated[key])).toBe(
					placeholders(german[key])
				);
			}
		}
	});

	it('the informal German overrides every sentence that says "Sie"', () => {
		const informal = keysOf(deInformal);
		for (const [key, text] of Object.entries(german)) {
			if (/\b(Sie|Ihr\w*)\b/.test(text)) {
				expect(informal[key], key).toBeTruthy();
				expect(informal[key]).not.toMatch(/\b(Sie|Ihr\w*)\b/);
			}
		}
	});

	it('an English page has no German left and no raw key', async () => {
		const copy = callEntryCopyOf((await instanceFor('en', en)).t);
		const texts = JSON.stringify(copy) + copy.missing('User-ID');
		expect(texts).not.toMatch(/registration\.callEntry|knockWait\./);
		expect(texts).not.toMatch(
			/Sie |beitreten|Mikrofon|Gespräch|Noch offen|Erneut prüfen/
		);
		expect(copy.missing('Password')).toBe('Still missing: Password');
		expect(copy.blocker.permissionDenied.steps.at(-1)).toBe(
			'Then choose “Check again”.'
		);
		expect(copy.blocker.permissionDenied.action).toBe('Check again');
	});

	it.each(TI_PRIVACY_KEYS)('%s shows the German text for ti', async (key) => {
		const instance = await instanceFor('ti', ti);
		expect(instance.t(key)).toBe(german[key]);
	});
});
