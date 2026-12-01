// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { LOGIN_MATRIX_BUILD_AFTER_MS } from './loginMatrixTiming';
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

// #2688: the server answers in about 250 ms; building the scene on the press
// blocked the main thread for ~90 ms although nothing of it showed yet.
it('builds nothing on the press and nothing at all when a quick answer comes', async () => {
	const { rerender, unmount } = renderHook(
		({ pending }) => useLoginMatrixFeedback(ref, pending),
		{ initialProps: { pending: true } }
	);
	expect(host.dataset.matrixPhase).toBe('loading');
	await act(async () => {
		vi.advanceTimersByTime(250);
	});
	await flush();
	expect(startLoginMatrix).not.toHaveBeenCalled();

	rerender({ pending: false });
	await act(async () => {
		vi.advanceTimersByTime(LOGIN_MATRIX_BUILD_AFTER_MS * 2);
	});
	await flush();
	expect(startLoginMatrix).not.toHaveBeenCalled();
	unmount();
});

it('builds the scene shortly before it shows, on the timeline of the press', async () => {
	const pressed = performance.now();
	const { result, rerender, unmount } = renderHook(
		({ pending }) => useLoginMatrixFeedback(ref, pending),
		{ initialProps: { pending: true } }
	);
	await act(async () => {
		vi.advanceTimersByTime(LOGIN_MATRIX_BUILD_AFTER_MS);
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
	expect(startedAt).toBeLessThan(pressed + LOGIN_MATRIX_BUILD_AFTER_MS);
	expect(result.current).toBe(true);

	rerender({ pending: false });
	expect(scene.leave).toHaveBeenCalledTimes(1);
	unmount();
});
