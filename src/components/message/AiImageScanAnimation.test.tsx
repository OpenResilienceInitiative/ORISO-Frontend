// @vitest-environment oriso-jsdom

import * as React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { AiImageScanAnimation } from './AiImageScanAnimation';
import { THEME_APPLIED_EVENT } from '../../utils/theme/themeEvents';

const goToAndStop = vi.fn();

vi.mock('lottie-react', () => ({
	default: function MockLottie({
		animationData,
		autoplay,
		loop,
		lottieRef,
		onDOMLoaded
	}: {
		animationData: Record<string, any>;
		autoplay: boolean;
		loop: boolean;
		lottieRef: { current: unknown };
		onDOMLoaded?: () => void;
	}) {
		React.useEffect(() => {
			lottieRef.current = { goToAndStop };
			onDOMLoaded?.();
		}, [lottieRef, onDOMLoaded]);
		return (
			<div
				data-lottie="true"
				data-autoplay={String(autoplay)}
				data-loop={String(loop)}
				data-colors={JSON.stringify(collectColors(animationData))}
			/>
		);
	}
}));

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

const toHex = (channels: number[]) =>
	`#${channels
		.slice(0, 3)
		.map((channel) =>
			Math.round(channel * 255)
				.toString(16)
				.padStart(2, '0')
		)
		.join('')}`;

function collectColors(value: unknown, found = new Set<string>()) {
	if (Array.isArray(value)) {
		value.forEach((item) => collectColors(item, found));
		return [...found];
	}

	if (value && typeof value === 'object') {
		Object.entries(value as Record<string, unknown>).forEach(
			([key, item]) => {
				const candidate = (item as { k?: unknown })?.k;

				if (
					(key === 'c' || key === 'v') &&
					Array.isArray(candidate) &&
					candidate.length === 4 &&
					candidate.every((channel) => typeof channel === 'number')
				) {
					found.add(toHex(candidate as number[]));
				}

				collectColors(item, found);
			}
		);
	}

	return [...found];
}

describe('AiImageScanAnimation', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		goToAndStop.mockClear();
		document.documentElement.style.removeProperty('--m3-primary');
	});

	it('loops while the check runs', () => {
		stubReducedMotion(false);
		const { container } = render(<AiImageScanAnimation />);
		const player = container.querySelector('[data-lottie="true"]');

		expect(
			container.querySelector('.aiImageScan')?.getAttribute('data-loop')
		).toBe('true');
		expect(player?.getAttribute('data-loop')).toBe('true');
		expect(player?.getAttribute('data-autoplay')).toBe('true');
		expect(goToAndStop).not.toHaveBeenCalled();
	});

	it('shows still frame 22 under prefers-reduced-motion', () => {
		stubReducedMotion(true);
		const { container } = render(<AiImageScanAnimation />);
		const player = container.querySelector('[data-lottie="true"]');

		expect(
			container.querySelector('.aiImageScan')?.getAttribute('data-loop')
		).toBe('false');
		expect(player?.getAttribute('data-loop')).toBe('false');
		expect(player?.getAttribute('data-autoplay')).toBe('false');
		expect(goToAndStop).toHaveBeenCalledWith(22, true);
	});

	it('re-colours the scan when the theme changes', () => {
		stubReducedMotion(false);
		const { container } = render(<AiImageScanAnimation />);
		const colors = () =>
			JSON.parse(
				container
					.querySelector('[data-lottie="true"]')
					?.getAttribute('data-colors') ?? '[]'
			);

		// jsdom resolves no custom properties: the component's fallbacks.
		expect(colors()).toContain('#a5000a');
		expect(colors()).not.toContain('#33cccc');
		expect(colors()).not.toContain('#ffb4aa');

		act(() => {
			document.documentElement.style.setProperty(
				'--m3-primary',
				'#ffb4aa'
			);
			window.dispatchEvent(new Event(THEME_APPLIED_EVENT));
		});

		expect(colors()).toContain('#ffb4aa');
		expect(colors()).not.toContain('#a5000a');
	});
});
