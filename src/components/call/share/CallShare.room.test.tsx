// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { CallShare } from './CallShare';

/*
 * #2900 review: the popover keeps to the room above the button only where
 * that room is useful. In the call the button sits in the box's top corner;
 * capping there left a panel a few pixels high.
 */
let anchorTop = 600;
const reports: (() => void)[] = [];
beforeEach(() => {
	reports.length = 0;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				reports.push(callback);
			}
			observe() {}
			disconnect() {}
		}
	);
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
		function (this: HTMLElement) {
			const top = this.classList.contains('callShare__trigger')
				? anchorTop
				: 0;
			return {
				top,
				bottom: top + 48,
				left: 0,
				right: 48,
				width: 48,
				height: 48,
				x: 0,
				y: top,
				toJSON: () => ({})
			} as DOMRect;
		}
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const paper = () =>
	screen
		.getByTestId('call-share-panel')
		.closest('.callShare__popover') as HTMLElement;

const openAt = (top: number) => {
	anchorTop = top;
	render(
		<CallShare
			link="https://app.oriso.test/c/abc"
			layout="desktop"
			defaultOpen
			webShare={null}
		/>
	);
	act(() => reports.forEach((report) => report()));
};

it('keeps to the room above a button low on the screen', () => {
	openAt(600);
	expect(paper().style.maxHeight).toBe('572px');
});

it('does not cap the panel under a button near the top', () => {
	openAt(40);
	expect(paper().style.maxHeight).toBe('');
});

it('measures the room again when the window is resized', () => {
	openAt(600);
	anchorTop = 500;
	act(() => window.dispatchEvent(new Event('resize')));
	expect(paper().style.maxHeight).toBe('472px');
});
