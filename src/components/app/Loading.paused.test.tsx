// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { Loading } from './Loading';

/* jsdom has no canvas: a 2D context whose every method is a no-op. */
const fakeContext = () =>
	new Proxy({} as Record<string, unknown>, {
		get: (target, key) =>
			key in target ? target[key as string] : () => undefined,
		set: (target, key, value) => {
			target[key as string] = value;
			return true;
		}
	});

let frames: FrameRequestCallback[];
beforeEach(() => {
	frames = [];
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
		() => fakeContext() as never
	);
	vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
		frames.push(cb);
		return frames.length;
	});
	vi.stubGlobal('cancelAnimationFrame', () => undefined);
	vi.stubGlobal('IntersectionObserver', undefined);
});
afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

it('keeps a paused loader still and draws on once it is released', () => {
	const { rerender, container } = render(
		<Loading label="Verbindet…" delayMs={0} paused />
	);
	expect(container.querySelector('canvas')).not.toBeNull();
	expect(frames).toHaveLength(0);

	rerender(<Loading label="Verbindet…" delayMs={0} paused={false} />);
	expect(frames.length).toBeGreaterThan(0);
});
