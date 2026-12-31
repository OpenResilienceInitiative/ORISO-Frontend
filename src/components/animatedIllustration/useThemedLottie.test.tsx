// @vitest-environment oriso-jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { useThemedLottie } from './useThemedLottie';
import { THEME_APPLIED_EVENT } from '../../utils/theme/themeEvents';

const ACCENT_VAR = '--test-lottie-accent';
const BASE_VAR = '--test-lottie-base';

// One accent (#33cccc) and one secondary (#000000) fill, the two source roles
// `recolorLottieAccent` rewrites.
const sourceAnimation = {
	ip: 0,
	op: 10,
	layers: [
		{ shapes: [{ ty: 'fl', c: { a: 0, k: [0.2, 0.8, 0.8, 1] } }] },
		{ shapes: [{ ty: 'fl', c: { a: 0, k: [0, 0, 0, 1] } }] }
	]
};

const fillColors = (data: Record<string, any>) =>
	data.layers.map((layer: Record<string, any>) =>
		(layer.shapes[0].c.k as number[])
			.slice(0, 3)
			.map((channel) =>
				Math.round(channel * 255)
					.toString(16)
					.padStart(2, '0')
			)
			.join('')
	);

const stubReducedMotion = (matches: boolean) =>
	vi.stubGlobal(
		'matchMedia',
		vi.fn().mockReturnValue({
			matches,
			media: '(prefers-reduced-motion: reduce)',
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
			addListener: vi.fn(),
			removeListener: vi.fn()
		} as unknown as MediaQueryList)
	);

const renderThemedLottie = () =>
	renderHook(() =>
		useThemedLottie({
			animationData: sourceAnimation,
			accentColorVar: ACCENT_VAR,
			baseColorVar: BASE_VAR,
			fallbackAccentColor: '#a5000a',
			fallbackBaseColor: '#1a1c1e'
		})
	);

describe('useThemedLottie', () => {
	const html = document.documentElement;

	afterEach(() => {
		vi.unstubAllGlobals();
		html.style.removeProperty(ACCENT_VAR);
		html.style.removeProperty(BASE_VAR);
	});

	it('recolours the source roles to the fallbacks when no token resolves', () => {
		stubReducedMotion(false);
		const { result } = renderThemedLottie();

		expect(result.current.accentColor).toBe('#a5000a');
		expect(result.current.baseColor).toBe('#1a1c1e');
		expect(fillColors(result.current.animationData)).toEqual([
			'a5000a',
			'1a1c1e'
		]);
		// The source file stays untouched for the next theme.
		expect(fillColors(sourceAnimation)).toEqual(['33cccc', '000000']);
	});

	it('re-colours when the palette changes and the theme event fires', () => {
		stubReducedMotion(false);
		const { result } = renderThemedLottie();

		act(() => {
			html.style.setProperty(ACCENT_VAR, '#ffb4aa');
			html.style.setProperty(BASE_VAR, '#e2e2e5');
			window.dispatchEvent(new Event(THEME_APPLIED_EVENT));
		});

		expect(result.current.accentColor).toBe('#ffb4aa');
		expect(result.current.baseColor).toBe('#e2e2e5');
		expect(fillColors(result.current.animationData)).toEqual([
			'ffb4aa',
			'e2e2e5'
		]);
	});

	it('keeps the same themed data while the palette stays the same', () => {
		stubReducedMotion(false);
		const { result, rerender } = renderThemedLottie();
		const first = result.current.animationData;

		rerender();
		act(() => {
			window.dispatchEvent(new Event(THEME_APPLIED_EVENT));
		});

		expect(result.current.animationData).toBe(first);
	});

	it('stops listening for theme changes after unmount', () => {
		stubReducedMotion(false);
		const removeListener = vi.spyOn(window, 'removeEventListener');
		const { unmount } = renderThemedLottie();

		unmount();

		expect(removeListener).toHaveBeenCalledWith(
			THEME_APPLIED_EVENT,
			expect.any(Function)
		);
		removeListener.mockRestore();
	});

	it.each([true, false])(
		'reports prefers-reduced-motion = %s',
		(prefersReducedMotion) => {
			stubReducedMotion(prefersReducedMotion);
			const { result } = renderThemedLottie();

			expect(result.current.reduceMotion).toBe(prefersReducedMotion);
		}
	);
});
