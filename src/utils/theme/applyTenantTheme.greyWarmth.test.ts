// @vitest-environment oriso-jsdom
/**
 * "Grautonwärme" in the live app (ORISO-Frontend#2926 C): the stored
 * `theming.greyWarmth` and the Theme Builder preview param
 * `themePreviewWarmth` reach the engine; anything invalid is ignored.
 */
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { computeOrisoPalette } from './orisoScheme';
import {
	applyPreviewFromLocation,
	applyTenantPalette,
	readPreviewSeeds,
	readTenantSeeds,
	resolveTenantSeeds
} from './applyTenantTheme';

const PRIMARY = '#a5000a';

afterEach(() => {
	vi.restoreAllMocks();
});

describe('tenant greyWarmth', () => {
	it.each([-12, -1, 0, 3, 12])('reads %i', (greyWarmth) => {
		expect(
			readTenantSeeds({ primaryColor: PRIMARY, greyWarmth })?.greyWarmth
		).toBe(greyWarmth);
	});

	it.each([null, undefined, 13, -13, 2.5, Number.NaN])(
		'ignores %s',
		(greyWarmth) => {
			const seeds = readTenantSeeds({
				primaryColor: PRIMARY,
				greyWarmth
			});
			expect(seeds).not.toBeNull();
			expect(seeds).not.toHaveProperty('greyWarmth');
		}
	);

	it('ignores a string from a loose payload', () => {
		expect(
			readTenantSeeds({
				primaryColor: PRIMARY,
				greyWarmth: '6' as unknown as number
			})
		).not.toHaveProperty('greyWarmth');
	});

	it('resolveTenantSeeds keeps a valid warmth', () => {
		expect(
			resolveTenantSeeds({ primaryColor: PRIMARY, greyWarmth: -6 })
		).toEqual({ primary: PRIMARY, greyWarmth: -6 });
	});

	it.each(['light', 'dark'] as const)(
		'applyTenantPalette paints the warm surfaces (%s)',
		(scheme) => {
			const root = document.createElement('div');
			applyTenantPalette(
				{ primaryColor: PRIMARY, greyWarmth: 12 },
				root,
				scheme
			);
			const expected = computeOrisoPalette(
				{ primary: PRIMARY, greyWarmth: 12 },
				scheme
			).tokens;
			expect(root.style.getPropertyValue('--m3-surface')).toBe(
				expected['--m3-surface']
			);
			expect(root.style.getPropertyValue('--m3-outline')).toBe(
				expected['--m3-outline']
			);
			expect(expected['--m3-surface']).not.toBe(
				computeOrisoPalette({ primary: PRIMARY }, scheme).tokens[
					'--m3-surface'
				]
			);
		}
	);

	it('a null warmth paints exactly today’s palette', () => {
		const root = document.createElement('div');
		applyTenantPalette({ primaryColor: PRIMARY, greyWarmth: null }, root);
		const today = computeOrisoPalette({ primary: PRIMARY }, 'light').tokens;
		for (const [name, value] of Object.entries(today)) {
			expect(root.style.getPropertyValue(name)).toBe(value);
		}
	});
});

describe('themePreviewWarmth (Theme Builder preview)', () => {
	it.each([
		['-12', -12],
		['-6', -6],
		['0', 0],
		['5', 5],
		['12', 12],
		['07', 7]
	] as const)('accepts %s', (param, expected) => {
		expect(
			readPreviewSeeds(
				`?themePreviewPrimary=a5000a&themePreviewWarmth=${param}`
			)
		).toEqual({ primary: PRIMARY, greyWarmth: expected });
	});

	it.each([
		'13',
		'-13',
		'99',
		'123',
		'+5',
		'5.0',
		'1e1',
		' 5',
		'abc',
		'',
		'--5',
		'5;alert(1)'
	])('ignores %j', (param) => {
		const seeds = readPreviewSeeds(
			`?themePreviewPrimary=a5000a&themePreviewWarmth=${encodeURIComponent(param)}`
		);
		expect(seeds).toEqual({ primary: PRIMARY });
		expect(seeds).not.toHaveProperty('greyWarmth');
	});

	it('warmth alone, without a primary, is no preview', () => {
		expect(readPreviewSeeds('?themePreviewWarmth=6')).toBeNull();
	});

	it('applyPreviewFromLocation paints the warm palette', () => {
		const root = document.createElement('div');
		expect(
			applyPreviewFromLocation(
				'?themePreviewPrimary=a5000a&themePreviewWarmth=-12',
				root
			)
		).toBe(true);
		expect(root.style.getPropertyValue('--m3-surface')).toBe(
			computeOrisoPalette({ primary: PRIMARY, greyWarmth: -12 }, 'light')
				.tokens['--m3-surface']
		);
	});
});
