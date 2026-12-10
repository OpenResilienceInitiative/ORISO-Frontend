// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { CallSharePanel } from './CallSharePanel';

/*
 * #2900: the desktop popover is placed once, from the panel's height at that
 * moment. Text that wraps differently once a font has loaded made the panel
 * taller afterwards, and it slid over the toolbar. Every change of the
 * panel's size asks the popover to place it again.
 */
let observed: Element[];
let report: (() => void) | undefined;
beforeEach(() => {
	observed = [];
	report = undefined;
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				report = callback;
			}
			observe(element: Element) {
				observed.push(element);
			}
			disconnect() {
				observed = [];
			}
		}
	);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
});

it('places the popover again whenever the panel changes size', () => {
	const onContentResize = vi.fn();
	const view = render(
		<CallSharePanel
			link="https://app.oriso.test/c/abc"
			settings={{ knock: true, guestAccountMode: 'GUEST_CHOOSES' }}
			onSettingsChange={() => {}}
			onClose={() => {}}
			webShare={null}
			onContentResize={onContentResize}
		/>
	);
	expect(observed).toEqual([view.getByTestId('call-share-panel')]);
	onContentResize.mockClear();

	act(() => report?.());

	expect(onContentResize).toHaveBeenCalledTimes(1);
	view.unmount();
	expect(observed).toEqual([]);
});
