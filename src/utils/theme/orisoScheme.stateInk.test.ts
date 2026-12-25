/**
 * Hover regression (dev v2.0.18, 2026-12-01): "Nochmal starten" on the
 * Rundgänge card turned light pink with a white label. The dark scheme's
 * `--m3-primary-hover` is a light tone; only its paired ink
 * `--m3-on-primary` is readable on it. This guard pins every state fill a
 * button, chip or list row paints to the ink the stylesheets pair it with
 * (enforced there by the `oriso/paired-ink` stylelint rule), for every
 * scheme, contrast level and a spread of Träger colours.
 */
import { describe, expect, it } from 'vite-plus/test';
import {
	computeOrisoPalette,
	type ContrastLevel,
	type OrisoSchemeName
} from './orisoScheme';
import { wcagContrast } from './wcagContrast';

const SEEDS = [
	'#a5000a', // ORISO red
	'#b4ddee', // Träger 2, light blue
	'#ffd700',
	'#4eb3a0',
	'#3f5f90',
	'#f7c6d9'
];
const SCHEMES: OrisoSchemeName[] = ['light', 'dark', 'inverted'];
const LEVELS: ContrastLevel[] = ['standard', 'medium', 'high'];

/** [fill, ink] as the stylesheets pair them in rest, hover, focus and pressed. */
const STATE_PAIRS: Array<[string, string]> = [
	['--m3-primary', '--m3-on-primary'],
	['--m3-primary-hover', '--m3-on-primary'],
	['--m3-primary-container', '--m3-on-primary-container'],
	['--m3-secondary', '--m3-on-secondary'],
	['--m3-secondary-container', '--m3-on-secondary-container'],
	['--m3-inverse-surface', '--m3-inverse-on-surface'],
	['--m3-error', '--m3-on-error'],
	['--m3-success', '--m3-on-success']
];

const cases = SEEDS.flatMap((seed) =>
	SCHEMES.flatMap((scheme) =>
		LEVELS.map((level) => [seed, scheme, level] as const)
	)
);

describe('every state fill carries a readable ink (hover regression)', () => {
	it.each(cases)('%s %s %s', (seed, scheme, level) => {
		const { tokens } = computeOrisoPalette(
			{ primary: seed },
			scheme,
			level
		);
		const failures = STATE_PAIRS.flatMap(([fill, ink]) => {
			expect(tokens[fill], fill).toBeDefined();
			expect(tokens[ink], ink).toBeDefined();
			const ratio = wcagContrast(tokens[ink], tokens[fill]);
			return ratio >= 4.5
				? []
				: [
						`${ink} ${tokens[ink]} on ${fill} ${tokens[fill]}: ${ratio.toFixed(2)}`
					];
		});
		expect(failures).toEqual([]);
	});

	it('white is not an ink for the dark hover fill (why literals are banned)', () => {
		const { tokens } = computeOrisoPalette({ primary: '#a5000a' }, 'dark');
		expect(
			wcagContrast('#ffffff', tokens['--m3-primary-hover'])
		).toBeLessThan(3);
	});
});
