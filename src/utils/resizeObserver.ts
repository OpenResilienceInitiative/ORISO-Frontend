import { ResizeObserver as PolyfillResizeObserver } from '@juggle/resize-observer';

/**
 * The browser's own ResizeObserver, the polyfill only where there is none
 * (jsdom, very old browsers). Importing `ResizeObserver` from
 * `@juggle/resize-observer` always gives the polyfill, which re-measures every
 * observed element after any DOM mutation and many global events — in the chat
 * that ran on every keystroke and while scrolling (performance, 03.12.2026).
 */
export const ResizeObserverImpl: typeof PolyfillResizeObserver =
	(typeof globalThis !== 'undefined' &&
		(globalThis.ResizeObserver as unknown as
			| typeof PolyfillResizeObserver
			| undefined)) ||
	PolyfillResizeObserver;
