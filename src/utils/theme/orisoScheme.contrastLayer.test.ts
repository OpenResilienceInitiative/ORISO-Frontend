import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import { computeOrisoPalette, type ContrastLevel } from './orisoScheme';
import { wcagContrast } from './wcagContrast';

/*
 * FE#1134 (Frank, 4 Dec 2026): contrast is a LAYER, not a few darker inks.
 * Medium and High change how the whole app is drawn: every surface gets a
 * visible edge, High drops the soft grey fills and shadows for flat surfaces
 * with strong edges, and links are underlined. Standard keeps today's look,
 * and the calm grey dark stays the default dark.
 */
const seeds = ['#a5000a', '#0b66c3', '#f2c200', '#2e7d32', '#9ed2ee'];
const schemes = ['light', 'dark'] as const;
const levels: ContrastLevel[] = ['standard', 'medium', 'high'];
const surfaces = [
	'--m3-surface',
	'--m3-surface-container-lowest',
	'--m3-surface-container-low',
	'--m3-surface-container',
	'--m3-surface-container-high',
	'--m3-surface-container-highest'
];
const layer = (
	primary: string,
	scheme: (typeof schemes)[number],
	level: ContrastLevel
) => computeOrisoPalette({ primary }, scheme, level).tokens;

describe('contrast layer (FE#1134)', () => {
	it.each(schemes)('adds no layer colour in %s standard', (scheme) => {
		expect(layer('#a5000a', scheme, 'standard')).not.toHaveProperty(
			'--oriso-layer-edge'
		);
	});

	it.each(schemes)(
		'gives every surface a 1px edge of at least 3:1 in %s medium',
		(scheme) => {
			seeds.forEach((primary) => {
				const tokens = layer(primary, scheme, 'medium');
				surfaces.forEach((surface) =>
					expect(
						wcagContrast(
							tokens['--oriso-layer-edge'],
							tokens[surface]
						),
						`${primary} ${scheme} edge on ${surface}`
					).toBeGreaterThanOrEqual(3)
				);
			});
		}
	);

	it.each(schemes)(
		'draws strong edges, flat surfaces and no shadows in %s high',
		(scheme) => {
			seeds.forEach((primary) => {
				const tokens = layer(primary, scheme, 'high');
				surfaces.forEach((surface) =>
					expect(
						wcagContrast(
							tokens['--oriso-layer-edge'],
							tokens[surface]
						),
						`${primary} ${scheme} edge on ${surface}`
					).toBeGreaterThanOrEqual(7)
				);
				// One flat surface: the layer separates by edges, not by grey steps.
				expect(
					new Set(surfaces.map((surface) => tokens[surface])).size
				).toBe(1);
				expect(tokens['--oriso-card-divider']).toBe(
					tokens['--oriso-layer-edge']
				);
			});
		}
	);

	it.each(schemes)(
		'outlines the selected item in the brand ink in %s medium and high',
		(scheme) => {
			seeds.forEach((primary) =>
				(['medium', 'high'] as const).forEach((level) => {
					const tokens = layer(primary, scheme, level);
					expect(tokens['--oriso-outline-rest']).toBe(
						tokens['--oriso-primary-text']
					);
					surfaces.forEach((surface) =>
						expect(
							wcagContrast(
								tokens['--oriso-outline-rest'],
								tokens[surface]
							),
							`${primary} ${scheme} ${level} selection on ${surface}`
						).toBeGreaterThanOrEqual(level === 'high' ? 7 : 4.5)
					);
				})
			);
		}
	);

	it('makes light high white and dark high near black', () => {
		expect(layer('#a5000a', 'light', 'high')['--m3-surface']).toBe(
			'#ffffff'
		);
		expect(
			wcagContrast(
				layer('#a5000a', 'dark', 'high')['--m3-surface'],
				'#000000'
			)
		).toBeLessThan(1.2);
	});

	it('changes the look visibly between every level of one scheme', () => {
		schemes.forEach((scheme) => {
			const [standard, medium, high] = levels.map((level) =>
				layer('#a5000a', scheme, level)
			);
			const keys = [
				'--oriso-layer-edge',
				'--oriso-card-divider',
				'--m3-surface-container-low',
				'--m3-on-surface-variant'
			];
			const differs = (a: typeof standard, b: typeof standard) =>
				keys.filter((key) => a[key] !== b[key]).length;
			expect(differs(standard, medium)).toBeGreaterThanOrEqual(2);
			expect(differs(medium, high)).toBeGreaterThanOrEqual(2);
		});
	});

	it('keeps the calm grey dark for standard and medium', () => {
		(['standard', 'medium'] as const).forEach((level) =>
			expect(layer('#a5000a', 'dark', level)['--m3-surface']).toBe(
				'#1f1f20'
			)
		);
	});

	it('keeps every text ink at 7:1 on the flat high surfaces', () => {
		seeds.forEach((primary) =>
			schemes.forEach((scheme) => {
				const tokens = layer(primary, scheme, 'high');
				[
					'--m3-on-surface',
					'--m3-on-surface-variant',
					'--oriso-primary-text'
				].forEach((ink) =>
					expect(
						wcagContrast(tokens[ink], tokens['--m3-surface']),
						`${primary} ${scheme} ${ink}`
					).toBeGreaterThanOrEqual(7)
				);
			})
		);
	});

	describe('the layer stylesheet', () => {
		const css = readFileSync(
			resolve(__dirname, '../../resources/styles/_contrastLayer.scss'),
			'utf8'
		);
		const block = (level: string) =>
			css.match(
				new RegExp(
					`html\\[data-oriso-contrast-level='${level}'\\]\\s*\\{([^}]*)\\}`
				)
			)?.[1] ?? '';

		it('sets no edge in standard', () => {
			expect(css).toMatch(
				/:root\s*\{[^}]*--oriso-layer-edge-width:\s*0px/
			);
			expect(css).toMatch(
				/:root\s*\{[^}]*--oriso-layer-edge:\s*transparent/
			);
		});

		it('draws 1px edges in medium', () => {
			expect(block('medium')).toMatch(/--oriso-layer-edge-width:\s*1px/);
		});

		it('draws strong edges, no shadows and underlined links in high', () => {
			const high = block('high');
			expect(high).toMatch(/--oriso-layer-edge-width:\s*1px/);
			expect(high).toMatch(/--oriso-layer-control-edge-width:\s*2px/);
			expect(high).toMatch(/--oriso-layer-shadow:\s*none/);
			expect(high).toMatch(/--oriso-layer-link-decoration:\s*underline/);
		});

		it('is loaded by the global stylesheet', () => {
			const global = readFileSync(
				resolve(__dirname, '../../resources/styles/styles.scss'),
				'utf8'
			);
			expect(global).toMatch(/@(use|import) ['"][^'"]*contrastLayer['"]/);
		});
	});
});
