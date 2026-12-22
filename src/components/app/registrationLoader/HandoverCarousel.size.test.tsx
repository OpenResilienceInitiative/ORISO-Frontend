// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const { HandoverCarousel } = await import('./HandoverCarousel');

/**
 * Frank, 2026-10-15: the live-chat cards have the right desktop proportion,
 * every other waiting room had the phone one. The size is now the carousel's
 * own, so there is nothing left for a room to forget.
 */
describe('HandoverCarousel card size', () => {
	afterEach(cleanup);

	it('is the live-chat size with no per-room parameter', () => {
		const { container } = render(<HandoverCarousel />);
		const card = container.querySelector('[data-cy="handover-card-write"]');
		expect(card).not.toBeNull();
		const css = [...document.querySelectorAll('style')]
			.map((node) => node.textContent)
			.join('');
		// The card's emotion class carries both breakpoint widths, in rem and
		// clamp() — never a fixed px width (Frank, 2026-11-13).
		expect(css).toContain('width:18.75rem');
		expect(css).toMatch(/width:clamp\(12rem,/);
		expect(css).not.toMatch(/width:(300|372)px/);
	});

	/* Frank, 2026-12-04: on a phone the cards kept their own height and pushed
	   the encryption note and the breathing game's entry behind the bar. */
	it("takes the free height on a phone too, never the cards' own", () => {
		render(<HandoverCarousel />);
		const css = [...document.querySelectorAll('style')]
			.map((node) => node.textContent)
			.join('');
		// The block is sized by the layout at every width (no `sm` gate).
		expect(css).toMatch(/[{;]contain:size[;}]/);
		// The card height comes from the block's height on phones as well.
		expect(css).toContain(
			'height:max(calc(var(--handover-block-h) - 2rem), 13.5rem)'
		);
	});

	/* #2781: at 1280×633 and 125 % zoom the desktop card shrank to 7rem,
	   lower than its own title and text, and its row cut it off. */
	it('keeps room for the smallest whole card on a desktop too', () => {
		render(<HandoverCarousel />);
		const css = [...document.querySelectorAll('style')]
			.map((node) => node.textContent)
			.join('');
		expect(css).not.toMatch(/, 7rem\)/);
		// The motif strip: 3rem, or what a picture's words need at this
		// card width; the card adds the words at their reserved size.
		expect(css).toMatch(
			/min-height:max\(3rem, \(clamp\(12rem,.*\) \* 0\.105\)/
		);
		expect(css).toMatch(
			/height:max\(calc\(var\(--handover-block-h\) - 2rem\), calc\(max\(3rem,/
		);
		// The block keeps that card plus the dots row, so the page scrolls.
		expect(css).toMatch(/min-height:calc\(calc\(max\(3rem,.*\) \+ 2rem\)/);
	});

	it('never clips the card text without a way to read it', () => {
		render(<HandoverCarousel />);
		const css = [...document.querySelectorAll('style')]
			.map((node) => node.textContent)
			.join('');
		expect(css).not.toMatch(/-webkit-line-clamp/);
	});
});
