import { describe, expect, it } from 'vite-plus/test';
import { computeOrisoPalette, type OrisoSeeds } from './orisoScheme';
import { wcagContrast } from './wcagContrast';
import { resolveTenantSeeds } from './applyTenantTheme';

// FE#1134 (Frank, 2026-11-30): in dark, the accent is the brand colour made
// darker (ORISO red #a5000a → #7e0005), one logic for every surface, the
// sign-in stage included. The Träger can override it (`primaryDark`); an
// override that cannot carry readable ink at the chosen level falls back.
const seeds: Record<string, OrisoSeeds> = {
	platform: { primary: '#a5000a' },
	blue: { primary: '#0b66c3' },
	yellow: { primary: '#f2c200' },
	green: { primary: '#2e7d32' }
};
const levels = ['standard', 'medium', 'high'] as const;
const minimum = { standard: 4.5, medium: 5.5, high: 7 } as const;
const surfaces = [
	'--m3-surface',
	'--m3-surface-container-lowest',
	'--m3-surface-container-low',
	'--m3-surface-container'
];

// Any brand colour a Träger might pick: every hue, pale, mid, deep, grey,
// plus overrides from very dark to "total hell".
const anyBrand: OrisoSeeds[] = [
	...Array.from({ length: 12 }, (_, i) => i * 30).flatMap((hue) =>
		[35, 55, 75].map((lightness) => ({
			primary: hslHex(hue, 80, lightness)
		}))
	),
	{ primary: '#777777' },
	{ primary: '#111111' },
	{ primary: '#f5f5f5' },
	{ primary: '#a5000a', primaryDark: '#000000' },
	{ primary: '#a5000a', primaryDark: '#3a1f4d' },
	{ primary: '#a5000a', primaryDark: '#777777' },
	{ primary: '#a5000a', primaryDark: '#ffd1d1' },
	{ primary: '#a5000a', primaryDark: '#ffffff' },
	// The accent colour, same pattern (accent made darker, `accentDark` wins).
	...Array.from({ length: 12 }, (_, i) => i * 30).flatMap((hue) =>
		[35, 75].map((lightness) => ({
			primary: '#a5000a',
			accent: hslHex(hue, 80, lightness)
		}))
	),
	{ primary: '#a5000a', accentDark: '#000000' },
	{ primary: '#a5000a', accentDark: '#1f3a4d' },
	{ primary: '#a5000a', accent: '#0b66c3', accentDark: '#777777' },
	{ primary: '#a5000a', accent: '#0b66c3', accentDark: '#ffffff' }
];

function hslHex(h: number, s: number, l: number): string {
	const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
	const f = (n: number) => {
		const k = (n + h / 30) % 12;
		const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(c * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

describe('dark accent token logic (FE#1134)', () => {
	it('darkens ORISO red instead of turning it brown', () => {
		const t = computeOrisoPalette(seeds.platform, 'dark').tokens;
		expect(t['--m3-primary-fixed']).toBe('#7e0005');
		expect(t['--oriso-stage-brand']).toBe('#7e0005');
		expect(t['--oriso-stage-hero']).toBe('#7e0005');
	});

	// Frank, 1 Dec (*5): the selected card took the full brand fill and read as
	// "something is happening". It now takes the supervision header's tone:
	// 25 % of the brand fill on the lowest surface, so every Träger gets a calm,
	// clearly branded selection, and the topic pill stays visible on it.
	it.each(['#a5000a', '#1d4f91', '#2e7d32'])(
		'gives the selected card the supervision header tone (%s)',
		(primary) => {
			const t = computeOrisoPalette({ primary }, 'dark').tokens;
			const mix = (a: string, b: string, share: number) =>
				'#' +
				[1, 3, 5]
					.map((i) =>
						Math.round(
							parseInt(a.slice(i, i + 2), 16) * share +
								parseInt(b.slice(i, i + 2), 16) * (1 - share)
						)
							.toString(16)
							.padStart(2, '0')
					)
					.join('');
			expect(t['--oriso-selected-surface']).toBe(
				mix(
					t['--m3-primary-fixed'],
					t['--m3-surface-container-lowest'],
					0.25
				)
			);
			expect(t['--oriso-selected-surface']).not.toBe(
				t['--oriso-topic-tag-bg']
			);
			expect(t['--oriso-selected-surface-focus']).toBe(
				t['--oriso-selected-surface']
			);
		}
	);

	it('keeps a brand that is already dark as it is', () => {
		const t = computeOrisoPalette({ primary: '#3a1f4d' }, 'dark').tokens;
		expect(t['--m3-primary-fixed']).toBe('#3a1f4d');
	});

	it('lifts the chat surface off near-black, but not in high contrast', () => {
		const calm = computeOrisoPalette(seeds.platform, 'dark').tokens;
		const deep = computeOrisoPalette(seeds.platform, 'dark', 'high').tokens;
		expect(calm['--m3-surface-container-lowest']).toBe('#1d1d1e');
		expect(deep['--m3-surface-container-lowest']).toBe('#0e0e0f');
	});

	it('uses a readable Träger override for dark only', () => {
		const withOverride = { primary: '#a5000a', primaryDark: '#3a1f4d' };
		const dark = computeOrisoPalette(withOverride, 'dark').tokens;
		expect(dark['--m3-primary-fixed']).toBe('#3a1f4d');
		expect(computeOrisoPalette(withOverride, 'light').tokens).toEqual(
			computeOrisoPalette(seeds.platform, 'light').tokens
		);
	});

	it('honours even a very light override, with dark ink on it', () => {
		const t = computeOrisoPalette(
			{ primary: '#a5000a', primaryDark: '#ffd1d1' },
			'dark'
		).tokens;
		expect(t['--m3-primary-fixed']).toBe('#ffd1d1');
		expect(
			wcagContrast(t['--m3-on-primary-fixed'], '#ffd1d1')
		).toBeGreaterThanOrEqual(4.5);
	});

	it('drops an override that misses the level threshold', () => {
		const grey = { primary: '#a5000a', primaryDark: '#777777' };
		expect(
			computeOrisoPalette(grey, 'dark').tokens['--m3-primary-fixed']
		).toBe('#777777');
		for (const level of ['medium', 'high'] as const) {
			expect(
				computeOrisoPalette(grey, 'dark', level).tokens[
					'--m3-primary-fixed'
				]
			).toBe('#7e0005');
		}
	});

	it('reads the override from the tenant theming and drops an invalid one', () => {
		expect(
			resolveTenantSeeds({
				primaryColor: '#a5000a',
				darkModeMainColor: '#3A1F4D'
			})?.primaryDark
		).toBe('#3a1f4d');
		expect(
			resolveTenantSeeds({
				primaryColor: '#a5000a',
				darkModeMainColor: 'not-a-colour'
			})
		).toEqual({ primary: '#a5000a' });
	});

	it('darkens the accent colour the same way, overridable (accentDark)', () => {
		const blue = { primary: '#a5000a', accent: '#0b66c3' };
		const light = computeOrisoPalette(blue, 'light').tokens;
		const dark = computeOrisoPalette(blue, 'dark').tokens;
		// Light keeps the pale tone 90; dark takes the accent made darker.
		expect(dark['--m3-secondary-fixed']).not.toBe(
			light['--m3-secondary-fixed']
		);
		expect(
			wcagContrast(dark['--m3-secondary-fixed'], '#000000')
		).toBeLessThan(wcagContrast(light['--m3-secondary-fixed'], '#000000'));
		const own = computeOrisoPalette(
			{ ...blue, accentDark: '#1F3A4D' },
			'dark'
		).tokens;
		expect(own['--m3-secondary-fixed']).toBe('#1f3a4d');
		expect(
			computeOrisoPalette({ ...blue, accentDark: '#1f3a4d' }, 'light')
				.tokens['--m3-secondary-fixed']
		).toBe(light['--m3-secondary-fixed']);
		// Grey cannot carry 7:1 ink: high contrast falls back to the derived one.
		expect(
			computeOrisoPalette(
				{ ...blue, accentDark: '#777777' },
				'dark',
				'high'
			).tokens['--m3-secondary-fixed']
		).toBe(
			computeOrisoPalette(blue, 'dark', 'high').tokens[
				'--m3-secondary-fixed'
			]
		);
		expect(
			resolveTenantSeeds({
				primaryColor: '#a5000a',
				darkModeAccentColor: '#1F3A4D'
			})?.accentDark
		).toBe('#1f3a4d');
		expect(
			resolveTenantSeeds({
				primaryColor: '#a5000a',
				darkModeAccentColor: 'nope'
			})
		).toEqual({ primary: '#a5000a' });
	});

	it('leaves light as it was', () => {
		const t = computeOrisoPalette(seeds.platform, 'light').tokens;
		expect(t['--oriso-rail-badge-surface']).toBe('#ffffff');
		expect(t['--oriso-card-divider']).toBe('#ffffff');
		expect(t['--oriso-outline-rest']).toBe(t['--m3-primary-fixed-dim']);
		expect(t['--oriso-selected-surface']).toBe(
			t['--m3-surface-container-low']
		);
		expect(t['--oriso-live-surface']).toBe(t['--m3-on-primary-fixed']);
		expect(t['--oriso-stage-brand']).toBe('#a5000a');
	});

	it('keeps the drag handle neutral grey in every scheme and level', () => {
		for (const scheme of ['light', 'dark', 'inverted'] as const) {
			for (const level of levels) {
				const t = computeOrisoPalette(
					seeds.platform,
					scheme,
					level
				).tokens;
				expect(t['--oriso-drag-handle'], `${scheme} ${level}`).toBe(
					t['--m3-outline']
				);
			}
		}
	});

	// The global guard: whatever colour a Träger sets, no dark pair breaks.
	it.each(anyBrand.map((seed) => [JSON.stringify(seed), seed] as const))(
		'%s stays readable in every dark level',
		(_name, seed) => {
			for (const level of levels) {
				const t = computeOrisoPalette(seed, 'dark', level).tokens;
				const text = minimum[level];
				const pairs: [string, string, number][] = [
					['--m3-on-primary-fixed', '--m3-primary-fixed', text],
					['--oriso-fixed-accent-ink', '--m3-primary-fixed', text],
					['--oriso-fixed-quiet-ink', '--m3-primary-fixed', text],
					[
						'--oriso-primary-text-on-fixed',
						'--m3-primary-fixed',
						4.5
					],
					[
						'--oriso-on-selected-surface',
						'--oriso-selected-surface',
						text
					],
					['--m3-on-surface', '--oriso-selected-surface', 4.5],
					[
						'--m3-on-surface-variant',
						'--oriso-selected-surface',
						4.5
					],
					['--m3-on-surface', '--oriso-selected-surface-focus', 4.5],
					['--oriso-stage-brand-on', '--oriso-stage-brand', text],
					[
						'--oriso-stage-brand-on',
						'--oriso-stage-brand-container',
						text
					],
					[
						'--oriso-stage-brand-on',
						'--oriso-stage-brand-edge',
						text
					],
					['--oriso-stage-hero-on', '--oriso-stage-hero', text],
					['--oriso-on-live-surface', '--oriso-live-surface', 7],
					['--oriso-deep-brand-ink', '--oriso-live-surface', 7],
					[
						'--oriso-on-primary-fixed-variant',
						'--oriso-rail-badge-surface',
						4.5
					],
					['--oriso-call-video-ink', '--oriso-call-video-surface', 3],
					['--oriso-call-audio-ink', '--oriso-call-audio-surface', 3],
					['--m3-on-secondary-fixed', '--m3-secondary-fixed', text],
					[
						'--m3-on-secondary-fixed-variant',
						'--m3-secondary-fixed',
						text
					]
				];
				for (const [ink, fill, min] of pairs) {
					expect(
						wcagContrast(t[ink], t[fill]),
						`${ink} on ${fill} (${level})`
					).toBeGreaterThanOrEqual(min);
				}
				for (const marker of [
					'#fff59d',
					'#ffcc80',
					'#ffcdd2',
					'#b2f2bb',
					'#b3e5fc',
					'#ffe69b'
				]) {
					expect(
						wcagContrast(t['--oriso-on-pale-marker'], marker),
						`marker ink on ${marker} (${level})`
					).toBeGreaterThanOrEqual(text);
				}
				for (const s of surfaces) {
					expect(
						wcagContrast(t['--oriso-accent-outline-rest'], t[s]),
						`accent outline on ${s} (${level})`
					).toBeGreaterThanOrEqual(3);
					expect(
						wcagContrast(t['--oriso-outline-rest'], t[s]),
						`outline on ${s} (${level})`
					).toBeGreaterThanOrEqual(3);
					expect(
						wcagContrast(t['--oriso-drag-handle'], t[s]),
						`handle on ${s} (${level})`
					).toBeGreaterThanOrEqual(3);
				}
			}
		}
	);

	it('keeps standalone dark highlights visible and their text readable', () => {
		for (const level of levels) {
			const t = computeOrisoPalette(seeds.platform, 'dark', level).tokens;
			const fill = t['--oriso-highlight-fill'];
			expect(
				wcagContrast(fill, t['--m3-surface-container-high'])
			).toBeGreaterThanOrEqual(3);
			expect(
				wcagContrast(t['--oriso-highlight-ink'], fill)
			).toBeGreaterThanOrEqual(4.5);
		}
	});

	it.each(['#a5000a', '#f2c200', '#d8c4f0'])(
		'keeps highlights readable on an outgoing bubble for %s',
		(primary) => {
			const t = computeOrisoPalette({ primary }, 'dark').tokens;
			const fill = t['--oriso-own-highlight-fill'];
			expect(
				wcagContrast(fill, t['--m3-primary-fixed'])
			).toBeGreaterThanOrEqual(4.5);
			expect(
				wcagContrast(t['--oriso-own-highlight-ink'], fill)
			).toBeGreaterThanOrEqual(4.5);
		}
	);
});
