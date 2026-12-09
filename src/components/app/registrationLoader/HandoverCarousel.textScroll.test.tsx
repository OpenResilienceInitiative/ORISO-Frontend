// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { HandoverCardText } from './HandoverCarousel';

/**
 * Text longer than its card scrolls inside the card. Safari does not let the
 * keyboard reach a scroll box without a focusable child, so the box itself
 * takes focus while it overflows, named by the card's heading (#2842 review).
 */

let resize: ResizeObserverCallback | null = null;
beforeEach(() => {
	resize = null;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: ResizeObserverCallback) {
				resize = callback;
			}
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

const setHeights = (box: HTMLElement, scrollHeight: number) => {
	Object.defineProperty(box, 'scrollHeight', {
		get: () => scrollHeight,
		configurable: true
	});
	Object.defineProperty(box, 'clientHeight', {
		get: () => 120,
		configurable: true
	});
	act(() => resize?.([], {} as ResizeObserver));
};

const renderCard = () =>
	render(
		<HandoverCardText title="Sicher anmelden">
			<p>Ein langer Text</p>
		</HandoverCardText>
	);

it('is a named, focusable region while its text overflows', () => {
	renderCard();
	const box = screen.getByTestId('handover-card-text');
	setHeights(box, 300);
	expect(box.getAttribute('tabindex')).toBe('0');
	expect(screen.getByRole('region', { name: 'Sicher anmelden' })).toBe(box);
});

it('adds no tab stop while the text fits', () => {
	renderCard();
	const box = screen.getByTestId('handover-card-text');
	setHeights(box, 120);
	expect(box.hasAttribute('tabindex')).toBe(false);
	expect(screen.queryByRole('region')).toBeNull();
});

it.each([
	[121, false],
	[122, true]
])(
	'treats a %i px text in a 120 px box as overflowing: %s',
	(height, overflows) => {
		renderCard();
		const box = screen.getByTestId('handover-card-text');
		setHeights(box, height);
		expect(box.hasAttribute('tabindex')).toBe(overflows);
	}
);
