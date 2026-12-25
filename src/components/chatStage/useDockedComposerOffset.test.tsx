// @vitest-environment oriso-jsdom

import * as React from 'react';
import { useRef } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	COMPOSER_FALLBACK_HEIGHT,
	FAB_GAP,
	useDockedComposerOffset
} from './useDockedComposerOffset';

const rect = (top: number, bottom: number) =>
	({
		top,
		bottom,
		left: 0,
		right: 0,
		width: 0,
		height: bottom - top
	}) as DOMRect;

/** The pane is 0–800 px tall; a composer, when present, starts at `composerTop`. */
const Pane = ({ composerTop }: { composerTop?: number }) => {
	const ref = useRef<HTMLDivElement>(null);
	const offset = useDockedComposerOffset(ref);
	return (
		<div ref={ref} data-testid="pane">
			<output data-testid="offset">{offset}</output>
			{composerTop !== undefined && (
				<div
					className="textarea__wrapper-send-message"
					data-top={composerTop}
				/>
			)}
		</div>
	);
};

describe('useDockedComposerOffset', () => {
	const original = HTMLElement.prototype.getBoundingClientRect;
	beforeEach(() => {
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe() {}
				disconnect() {}
			}
		);
		HTMLElement.prototype.getBoundingClientRect = function () {
			const top = this.dataset.top;
			return top !== undefined ? rect(Number(top), 800) : rect(0, 800);
		};
	});
	afterEach(() => {
		cleanup();
		HTMLElement.prototype.getBoundingClientRect = original;
		vi.unstubAllGlobals();
	});

	it('clears the composer when there is one', () => {
		render(<Pane composerTop={600} />);
		expect(screen.getByTestId('offset').textContent).toBe(
			String(200 + FAB_GAP)
		);
	});

	// Frank 2026-11-30 (*10): a chat without a composer (read-only, archived)
	// kept the FAB floating mid-right at the fallback height.
	it('docks to the pane corner when the chat has no composer', () => {
		render(<Pane />);
		expect(screen.getByTestId('offset').textContent).toBe(String(FAB_GAP));
		expect(FAB_GAP).toBeLessThan(COMPOSER_FALLBACK_HEIGHT);
	});

	it('drops to the corner when the composer goes away', async () => {
		const { rerender } = render(<Pane composerTop={600} />);
		rerender(<Pane />);
		// The mutation is measured on the next animation frame.
		await act(
			() =>
				new Promise((resolve) => window.requestAnimationFrame(resolve))
		);
		await act(
			() =>
				new Promise((resolve) => window.requestAnimationFrame(resolve))
		);
		expect(screen.getByTestId('offset').textContent).toBe(String(FAB_GAP));
	});
});
