// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JUMP_HOLD_MS, jumpToPassage } from '../selectionReply/passageRange';
import { useStayAtBottomOnResize } from './useStayAtBottomOnResize';

let resized: () => void = () => {};

/** A timeline at the newest message whose height the test sets. */
const timeline = () => {
	const container = document.createElement('div');
	let height = 600;
	Object.defineProperty(container, 'clientHeight', { get: () => height });
	Object.defineProperty(container, 'scrollHeight', { get: () => 2000 });
	container.scrollTop = 1400;
	return {
		container,
		/** The focus ring takes 2 px while a smooth scroll has just begun. */
		shrinkMidScroll: () => {
			container.scrollTop = 1398;
			height -= 2;
			act(() => resized());
		}
	};
};

const attach = (container: HTMLElement, atBottom = true) =>
	renderHook(() =>
		useStayAtBottomOnResize(
			{ current: container },
			{ current: atBottom },
			'!room'
		)
	);

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				resized = callback;
			}
			observe() {}
			disconnect() {}
		}
	);
});
/** A real quote jump to a message that is there. */
const jump = () => {
	const scope = document.createElement('div');
	scope.innerHTML =
		'<div data-message-id="$a"><div class="messageItem__message">quoted</div></div>';
	Element.prototype.scrollIntoView = () => {};
	jumpToPassage(scope, '$a', 'quoted');
};

afterEach(() => {
	vi.advanceTimersByTime(JUMP_HOLD_MS);
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('useStayAtBottomOnResize', () => {
	it('keeps a resting reader at the newest message', () => {
		const { container, shrinkMidScroll } = timeline();
		attach(container);

		shrinkMidScroll();

		expect(container.scrollTop).toBe(2000);
	});

	it('does not cancel a jump to a quoted passage (#2380)', () => {
		const { container, shrinkMidScroll } = timeline();
		attach(container);

		jump();
		shrinkMidScroll();

		expect(container.scrollTop).toBe(1398);
	});

	it('catches up once the jump is over', () => {
		const { container, shrinkMidScroll } = timeline();
		attach(container);

		jump();
		shrinkMidScroll();
		// The jump went nowhere: the reader still rests at the bottom.
		vi.advanceTimersByTime(JUMP_HOLD_MS);

		expect(container.scrollTop).toBe(2000);
	});

	it('leaves a reader who scrolled up where they are', () => {
		const { container, shrinkMidScroll } = timeline();
		attach(container, false);

		shrinkMidScroll();

		expect(container.scrollTop).toBe(1398);
	});
});
