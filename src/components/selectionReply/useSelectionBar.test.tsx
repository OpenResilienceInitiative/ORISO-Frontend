// @vitest-environment oriso-jsdom
import React, { useRef } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { useSelectionBar, type SelectionBarHandlers } from './useSelectionBar';

const Bar = (handlers: SelectionBarHandlers) => {
	const barRef = useRef<HTMLDivElement>(null);
	useSelectionBar({ inside: () => [barRef.current], ...handlers });
	return (
		<>
			<div ref={barRef} data-testid="bar" />
			<div data-testid="elsewhere" />
		</>
	);
};

const pointerDown = (target: Element) =>
	target.dispatchEvent(new Event('pointerdown', { bubbles: true }));

describe('useSelectionBar: the shared behaviour of a bar over marked text', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('reports a press elsewhere, not a press on the bar', () => {
		const onPressOutside = vi.fn();
		const view = render(<Bar onPressOutside={onPressOutside} />);
		pointerDown(view.getByTestId('bar'));
		expect(onPressOutside).not.toHaveBeenCalled();
		pointerDown(view.getByTestId('elsewhere'));
		expect(onPressOutside).toHaveBeenCalledTimes(1);
	});

	it('reports Escape only, and a collapsed selection only', () => {
		const onEscape = vi.fn();
		const onSelectionCollapse = vi.fn();
		render(
			<Bar
				onEscape={onEscape}
				onSelectionCollapse={onSelectionCollapse}
			/>
		);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(onEscape).toHaveBeenCalledTimes(1);

		vi.spyOn(window, 'getSelection').mockReturnValue({
			isCollapsed: false
		} as Selection);
		document.dispatchEvent(new Event('selectionchange'));
		expect(onSelectionCollapse).not.toHaveBeenCalled();
		vi.spyOn(window, 'getSelection').mockReturnValue({
			isCollapsed: true
		} as Selection);
		document.dispatchEvent(new Event('selectionchange'));
		expect(onSelectionCollapse).toHaveBeenCalledTimes(1);
	});

	it('follows on a scroll anywhere (captured) and on resize', () => {
		const onFollow = vi.fn();
		const view = render(<Bar onFollow={onFollow} />);
		view.getByTestId('elsewhere').dispatchEvent(new Event('scroll'));
		window.dispatchEvent(new Event('resize'));
		expect(onFollow).toHaveBeenCalledTimes(2);
	});

	it('listens for nothing while a handler is left out, and uses the latest handler', () => {
		const first = vi.fn();
		const latest = vi.fn();
		const view = render(<Bar />);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		view.rerender(<Bar onEscape={first} />);
		view.rerender(<Bar onEscape={latest} />);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(first).not.toHaveBeenCalled();
		expect(latest).toHaveBeenCalledTimes(1);
		view.rerender(<Bar />);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(latest).toHaveBeenCalledTimes(1);
	});
});
