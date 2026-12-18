/**
 * "Grautonwärme" per Träger (ORISO-Frontend#2926 decision C, spec
 * ORISO-Admin#1374): `greyWarmth` tints the surface greys red (w > 0) or blue
 * (w < 0) with chroma |w|; lines and text (the neutral-variant family) take
 * the opposite hue, very subtly (chroma 4 → 8). Unset keeps today's palette
 * bit for bit.
 */
import { Hct, argbFromHex } from '@material/material-color-utilities';
import { describe, expect, it } from 'vite-plus/test';
import {
	computeOrisoPalette,
	greyWarmthPalettes,
	type ContrastLevel,
	type OrisoSchemeName
} from './orisoScheme';
import {
	GREY_WARMTH_COOL_HUE,
	GREY_WARMTH_WARM_HUE,
	NEUTRAL,
	NEUTRAL_VARIANT
} from './orisoTuning';
import { wcagContrast } from './wcagContrast';

const PRIMARY = '#a5000a';
const SCHEMES: OrisoSchemeName[] = ['light', 'dark', 'inverted'];
const LEVELS: ContrastLevel[] = ['standard', 'medium', 'high'];

const hct = (colour: string) => Hct.fromInt(argbFromHex(colour));
const hueDistance = (a: number, b: number): number => {
	const d = Math.abs(a - b) % 360;
	return d > 180 ? 360 - d : d;
};

describe('greyWarmth unset keeps the palette bit for bit', () => {
	it.each(
		SCHEMES.flatMap((scheme) => LEVELS.map((level) => [scheme, level]))
	)('%s / %s: null, undefined and NaN equal no field', (scheme, level) => {
		const s = scheme as OrisoSchemeName;
		const l = level as ContrastLevel;
		const base = computeOrisoPalette({ primary: PRIMARY }, s, l).tokens;
		for (const greyWarmth of [null, undefined, Number.NaN]) {
			expect(
				computeOrisoPalette({ primary: PRIMARY, greyWarmth }, s, l)
					.tokens
			).toStrictEqual(base);
		}
	});

	it('unset uses today’s NEUTRAL and NEUTRAL_VARIANT constants', () => {
		const { neutral, variant } = greyWarmthPalettes(null);
		expect([neutral.hue, neutral.chroma]).toEqual([
			NEUTRAL.hue,
			NEUTRAL.chroma
		]);
		expect([variant.hue, variant.chroma]).toEqual([
			NEUTRAL_VARIANT.hue,
			NEUTRAL_VARIANT.chroma
		]);
	});
});

describe('greyWarmth mapping', () => {
	it('documents the two hues: warm red-orange, cool blue', () => {
		expect(GREY_WARMTH_WARM_HUE).toBeGreaterThanOrEqual(40);
		expect(GREY_WARMTH_WARM_HUE).toBeLessThanOrEqual(60);
		expect(GREY_WARMTH_COOL_HUE).toBe(NEUTRAL.hue);
	});

	it.each([1, 3, 6, 12])('+%i: surfaces warm, lines/text cool', (w) => {
		const { neutral, variant } = greyWarmthPalettes(w);
		expect(neutral.hue).toBe(GREY_WARMTH_WARM_HUE);
		expect(neutral.chroma).toBe(w);
		expect(variant.hue).toBe(GREY_WARMTH_COOL_HUE);
	});

	it.each([-1, -3, -6, -12])('%i: surfaces cool, lines/text warm', (w) => {
		const { neutral, variant } = greyWarmthPalettes(w);
		expect(neutral.hue).toBe(GREY_WARMTH_COOL_HUE);
		expect(neutral.chroma).toBe(-w);
		expect(variant.hue).toBe(GREY_WARMTH_WARM_HUE);
	});

	it('0 is neutral grey on both families', () => {
		const { neutral, variant } = greyWarmthPalettes(0);
		expect(neutral.chroma).toBe(0);
		expect(variant.chroma).toBe(0);
	});

	it('lines/text chroma runs linearly from 4 (|w|=1) to 8 (|w|=12)', () => {
		expect(greyWarmthPalettes(1).variant.chroma).toBeCloseTo(4, 10);
		expect(greyWarmthPalettes(-1).variant.chroma).toBeCloseTo(4, 10);
		expect(greyWarmthPalettes(12).variant.chroma).toBeCloseTo(8, 10);
		expect(greyWarmthPalettes(-12).variant.chroma).toBeCloseTo(8, 10);
		expect(greyWarmthPalettes(6).variant.chroma).toBeCloseTo(
			4 + (5 * 4) / 11,
			10
		);
	});

	it('clamps to -12..12 and rounds to an integer', () => {
		expect(greyWarmthPalettes(40)).toEqual(greyWarmthPalettes(12));
		expect(greyWarmthPalettes(-40)).toEqual(greyWarmthPalettes(-12));
		expect(greyWarmthPalettes(5.6)).toEqual(greyWarmthPalettes(6));
	});

	it('surface chroma never exceeds 12', () => {
		for (let w = -30; w <= 30; w += 1) {
			expect(greyWarmthPalettes(w).neutral.chroma).toBeLessThanOrEqual(
				12
			);
			expect(greyWarmthPalettes(w).variant.chroma).toBeLessThanOrEqual(8);
		}
	});

	it('+12 tints the light surfaces warm and the outline cool (and back)', () => {
		const warm = computeOrisoPalette(
			{ primary: PRIMARY, greyWarmth: 12 },
			'light'
		).tokens;
		const cool = computeOrisoPalette(
			{ primary: PRIMARY, greyWarmth: -12 },
			'light'
		).tokens;
		const surface = '--m3-surface-container-high';
		expect(
			hueDistance(hct(warm[surface]).hue, GREY_WARMTH_WARM_HUE)
		).toBeLessThan(20);
		expect(
			hueDistance(hct(cool[surface]).hue, GREY_WARMTH_COOL_HUE)
		).toBeLessThan(20);
		expect(
			hueDistance(hct(warm['--m3-outline']).hue, GREY_WARMTH_COOL_HUE)
		).toBeLessThan(20);
		expect(
			hueDistance(hct(cool['--m3-outline']).hue, GREY_WARMTH_WARM_HUE)
		).toBeLessThan(20);
	});

	it('leaves the brand and slate families untouched', () => {
		const base = computeOrisoPalette({ primary: PRIMARY }, 'light').tokens;
		const warm = computeOrisoPalette(
			{ primary: PRIMARY, greyWarmth: 12 },
			'light'
		).tokens;
		for (const role of [
			'--m3-primary',
			'--m3-secondary',
			'--m3-tertiary',
			'--m3-on-tertiary-fixed',
			'--m3-error'
		]) {
			expect(warm[role]).toBe(base[role]);
		}
	});
});

/** Ink on the neutral surfaces it is drawn on; each must reach AA (4.5:1). */
const SURFACES = [
	'--m3-surface',
	'--m3-surface-container-lowest',
	'--m3-surface-container-low',
	'--m3-surface-container',
	'--m3-surface-container-high',
	'--m3-surface-container-highest',
	'--m3-surface-bright',
	'--m3-surface-dim'
];
const TEXT_PAIRS: Array<[string, string]> = [
	...SURFACES.map((s): [string, string] => ['--m3-on-surface', s]),
	...SURFACES.filter((s) => s !== '--m3-surface-dim').map(
		(s): [string, string] => ['--m3-on-surface-variant', s]
	),
	...SURFACES.slice(0, 6).map((s): [string, string] => [
		'--oriso-primary-text',
		s
	]),
	['--m3-on-background', '--m3-background'],
	['--m3-inverse-on-surface', '--m3-inverse-surface'],
	['--m3-on-surface-variant', '--m3-surface-variant'],
	['--oriso-on-selected-surface', '--oriso-selected-surface'],
	['--oriso-call-audio-ink', '--oriso-call-audio-surface']
];

describe('greyWarmth keeps every ink at AA', () => {
	it.each(
		(['light', 'dark'] as const).flatMap((scheme) =>
			[-12, -6, 0, 6, 12].map((w) => [scheme, w] as const)
		)
	)('%s, w = %i', (scheme, w) => {
		const tokens = computeOrisoPalette(
			{ primary: PRIMARY, greyWarmth: w },
			scheme
		).tokens;
		const failures = TEXT_PAIRS.filter(
			([ink, fill]) => wcagContrast(tokens[ink], tokens[fill]) < 4.5
		).map(
			([ink, fill]) =>
				`${ink} on ${fill}: ${wcagContrast(tokens[ink], tokens[fill]).toFixed(2)}`
		);
		expect(failures).toEqual([]);
	});

	it('the AA pairs hold for today’s default palette too (baseline)', () => {
		for (const scheme of ['light', 'dark'] as const) {
			const tokens = computeOrisoPalette(
				{ primary: PRIMARY },
				scheme
			).tokens;
			for (const [ink, fill] of TEXT_PAIRS) {
				expect(
					wcagContrast(tokens[ink], tokens[fill])
				).toBeGreaterThanOrEqual(4.5);
			}
		}
	});
});
