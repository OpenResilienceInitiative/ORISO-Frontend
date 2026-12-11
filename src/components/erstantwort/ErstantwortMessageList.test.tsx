// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	ErstantwortMessageList,
	useStaggeredReveal
} from './ErstantwortMessageList';

vi.mock('lottie-web', () => ({
	default: {
		loadAnimation: () => ({
			destroy() {},
			addEventListener() {},
			play() {},
			stop() {}
		})
	}
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('useStaggeredReveal', () => {
	it('keeps the messages already shown when one more message joins mid-reveal (#2838 review)', () => {
		const { result, rerender } = renderHook(
			({ total }) =>
				useStaggeredReveal({
					total,
					staggerMs: 450,
					skipAnimation: false
				}),
			{ initialProps: { total: 2 } }
		);
		act(() => vi.advanceTimersByTime(900));
		expect(result.current.revealed).toBe(2);

		// A notification-choice message appears once the channel state settles.
		rerender({ total: 3 });
		expect(result.current.revealed).toBe(2);

		act(() => vi.advanceTimersByTime(450));
		expect(result.current.revealed).toBe(3);
	});
});

describe('ErstantwortMessageList follows its own growth', () => {
	let observed: ResizeObserverCallback | null = null;

	beforeEach(() => {
		observed = null;
		vi.stubGlobal(
			'ResizeObserver',
			class {
				constructor(callback: ResizeObserverCallback) {
					observed = callback;
				}
				observe() {}
				unobserve() {}
				disconnect() {}
			}
		);
	});

	/** A timeline whose metrics the test sets, with the list inside it. */
	const mountInTimeline = ({
		scrollTop,
		composerText = ''
	}: {
		scrollTop: number;
		composerText?: string;
	}) => {
		const metrics = { scrollTop, scrollHeight: 1000, clientHeight: 400 };
		const view = render(
			<div className="session">
				<div id="session-scroll-container">
					<ErstantwortMessageList
						messages={[
							{ key: 'a', content: 'first' },
							{ key: 'b', content: 'second' }
						]}
						revealed={1}
						animate
						subtitle="Carimat"
					/>
				</div>
				<div className="textarea__wrapper-send-message">
					<div contentEditable="true">{composerText}</div>
				</div>
			</div>
		);
		const container = view.container.querySelector(
			'#session-scroll-container'
		) as HTMLElement;
		Object.defineProperties(container, {
			scrollTop: { get: () => metrics.scrollTop, configurable: true },
			scrollHeight: {
				get: () => metrics.scrollHeight,
				configurable: true
			},
			clientHeight: {
				get: () => metrics.clientHeight,
				configurable: true
			}
		});
		const scrollTo = vi.fn();
		container.scrollTo = scrollTo as unknown as typeof container.scrollTo;
		const list = view.container.querySelector(
			'.erstantwort'
		) as HTMLElement;
		let height = 200;
		/** The next bubble opens: the list and the timeline grow by `by`. */
		const grow = (by: number) => {
			height += by;
			metrics.scrollHeight += by;
			act(() =>
				observed?.(
					[
						{
							target: list,
							contentRect: { height } as DOMRectReadOnly
						} as unknown as ResizeObserverEntry
					],
					{} as ResizeObserver
				)
			);
		};
		grow(0);
		return { grow, scrollTo };
	};

	it('carries a reader who rests at the bottom to the bubble that just opened', () => {
		const { grow, scrollTo } = mountInTimeline({ scrollTop: 600 });
		grow(80);
		expect(scrollTo).toHaveBeenCalledWith(0, 1080);
	});

	it('leaves a reader who scrolled up where they are', () => {
		const { grow, scrollTo } = mountInTimeline({ scrollTop: 100 });
		grow(80);
		expect(scrollTo).not.toHaveBeenCalled();
	});

	it('leaves a reader who is writing where they are', () => {
		const { grow, scrollTo } = mountInTimeline({
			scrollTop: 600,
			composerText: 'Hallo'
		});
		grow(80);
		expect(scrollTo).not.toHaveBeenCalled();
	});
});
