// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { useLoginMatrixFeedback } from './useLoginMatrixFeedback';

const scene = { duration: 0, pause: vi.fn(), dispose: vi.fn(), leave: vi.fn() };
const startLoginMatrix = vi.fn(() => scene);
vi.mock('./loginMatrixDissolve', () => ({
	startLoginMatrix,
	warmSigns: vi.fn()
}));

const host = document.createElement('form');
const ref = { current: host };
const flush = () => act(async () => await Promise.resolve());

beforeEach(() => {
	vi.useFakeTimers();
	startLoginMatrix.mockClear();
	scene.leave.mockClear();
});
afterEach(() => {
	vi.useRealTimers();
});

// #2774: the sign animation is the press's answer and part of the show, so
// it starts on the next frame, also when the server answers quickly. The
// scene builds one piece per frame, so the press itself stays short.
it('builds the scene on the frame after the press, on the timeline of the press', async () => {
	const pressed = performance.now();
	const { result, rerender, unmount } = renderHook(
		({ pending }) => useLoginMatrixFeedback(ref, pending),
		{ initialProps: { pending: true } }
	);
	expect(host.dataset.matrixPhase).toBe('loading');
	expect(startLoginMatrix).not.toHaveBeenCalled();
	await act(async () => {
		vi.advanceTimersByTime(20);
	});
	await flush();
	await flush();
	expect(startLoginMatrix).toHaveBeenCalledTimes(1);
	const [form, startedAt] = startLoginMatrix.mock.calls[0] as unknown as [
		HTMLElement,
		number
	];
	expect(form).toBe(host);
	expect(startedAt).toBeGreaterThanOrEqual(pressed);
	expect(startedAt).toBeLessThan(pressed + 20);
	expect(result.current).toBe(true);

	// A quick answer fades the signs back into the page.
	rerender({ pending: false });
	expect(scene.leave).toHaveBeenCalledTimes(1);
	unmount();
});

it('builds nothing when the answer comes before the next frame', async () => {
	const { rerender, unmount } = renderHook(
		({ pending }) => useLoginMatrixFeedback(ref, pending),
		{ initialProps: { pending: true } }
	);
	rerender({ pending: false });
	await act(async () => {
		vi.advanceTimersByTime(100);
	});
	await flush();
	expect(startLoginMatrix).not.toHaveBeenCalled();
	unmount();
});
