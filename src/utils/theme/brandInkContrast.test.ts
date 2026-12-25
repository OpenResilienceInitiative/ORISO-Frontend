import { describe, expect, it } from 'vite-plus/test';
import { computeOrisoPalette } from './orisoScheme';
import { wcagContrast } from './wcagContrast';

/**
 * Any Träger colour is allowed, yellow included. Fills keep the exact
 * colour; text, icons and strokes use the brand inks, which must read on
 * the surface in every scheme. This is the guard the stylelint rule
 * `oriso/brand-text-contrast` relies on.
 */
const SEEDS = [
	'#a5000a', // Caritas red
	'#f9a825', // amber yellow
	'#ffeb3b', // lemon yellow
	'#00796b', // teal
	'#80deea', // light cyan
	'#f8bbd0', // pale pink
	'#2e7d32', // green
	'#1565c0' // blue
];
const INKS = ['--oriso-primary-text', '--oriso-primary-container-text'];

describe('brand inks stay legible for any Träger colour', () => {
	for (const scheme of ['light', 'dark'] as const) {
		it.each(SEEDS)(`%s reads as text on the ${scheme} surface`, (seed) => {
			const { tokens } = computeOrisoPalette({ primary: seed }, scheme);
			for (const ink of INKS) {
				expect(
					wcagContrast(tokens[ink], tokens['--m3-surface']),
					`${ink} ${tokens[ink]} on ${tokens['--m3-surface']}`
				).toBeGreaterThanOrEqual(4.5);
			}
		});
	}

	it('keeps the Caritas look: inks equal the brand colours where they already read', () => {
		const { tokens } = computeOrisoPalette({ primary: '#a5000a' }, 'light');
		expect(tokens['--oriso-primary-text']).toBe(tokens['--m3-primary']);
		expect(tokens['--oriso-primary-container-text']).toBe(
			tokens['--m3-primary-container']
		);
	});

	it('keeps the yellow fill and darkens only the ink', () => {
		const { tokens } = computeOrisoPalette({ primary: '#f9a825' }, 'light');
		expect(tokens['--m3-primary']).toBe('#f9a825');
		expect(tokens['--oriso-primary-text']).not.toBe('#f9a825');
	});
});
