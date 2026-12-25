import { describe, expect, it } from 'vite-plus/test';
import de from '../../resources/i18n/de/common.json';
import deInformal from '../../resources/i18n/de@informal/common.json';
import en from '../../resources/i18n/en/common.json';
import fr from '../../resources/i18n/fr/common.json';
import ru from '../../resources/i18n/ru/common.json';
import ti from '../../resources/i18n/ti/common.json';
import tr from '../../resources/i18n/tr/common.json';

/*
 * W14 (Dev flow test, 1 Dec 2026): Help > Video call told askers that
 * "Element Call nutzt WebRTC und LiveKit". People seeking advice do not need
 * the product and protocol names; the help says in plain words that the call
 * is encrypted and runs in the browser.
 */
const TECHNICAL = /WebRTC|LiveKit|Element Call/;

const textsOf = (node: unknown): string[] =>
	typeof node === 'string'
		? [node]
		: node && typeof node === 'object'
			? Object.values(node).flatMap(textsOf)
			: [];

describe('video call help copy (W14)', () => {
	for (const [locale, catalog] of Object.entries({
		de,
		'de@informal': deInformal,
		en,
		fr,
		ru,
		ti,
		tr
	})) {
		it(`names no technical components in ${locale}`, () => {
			const help = (catalog as { help?: { videoCall?: unknown } }).help
				?.videoCall as { elementCall?: unknown } | undefined;
			const texts = textsOf(help?.elementCall);
			expect(texts.filter((text) => TECHNICAL.test(text))).toEqual([]);
		});
	}

	it('tells the asker in German that the call is encrypted and runs in the browser', () => {
		expect(de.help.videoCall.elementCall.asker.intro).toContain(
			'verschlüsselt'
		);
		expect(de.help.videoCall.elementCall.asker.intro).toContain('Browser');
	});
});
