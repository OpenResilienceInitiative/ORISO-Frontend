// @vitest-environment oriso-jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useWatcher } from './useWatcher';

describe('useWatcher while loading another page', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		cleanup();
		vi.clearAllTimers();
		vi.useRealTimers();
	});

	it('reports a stopped poll even if the response has not arrived', async () => {
		const read = Promise.withResolvers<void>();
		const { result } = renderHook(() =>
			useWatcher(() => read.promise, 5000)
		);
		act(() => result.current[0]());
		expect(result.current[2]).toBe(true);
		act(() => result.current[1]());
		expect(result.current[2]).toBe(false);
		await act(async () => read.resolve());
		expect(vi.getTimerCount()).toBe(0);
	});

	it('does not let the previous response reschedule a restarted poll', async () => {
		const previous = Promise.withResolvers<void>();
		const current = Promise.withResolvers<void>();
		const load = vi
			.fn()
			.mockReturnValueOnce(previous.promise)
			.mockReturnValueOnce(current.promise);
		const { result } = renderHook(() => useWatcher(load, 5000));
		act(() => result.current[0]());
		act(() => result.current[1]());
		act(() => result.current[0]());
		await act(async () => previous.resolve());
		await act(async () => {
			await vi.advanceTimersByTimeAsync(5000);
		});
		expect(load).toHaveBeenCalledTimes(2);
		await act(async () => current.resolve());
		await act(async () => {
			await vi.advanceTimersByTimeAsync(5000);
		});
		expect(load).toHaveBeenCalledTimes(3);
	});

	it('starts immediately by default and ignores repeated starts during a poll', async () => {
		const read = Promise.withResolvers<void>();
		const load = vi.fn(() => read.promise);
		const { result } = renderHook(() => useWatcher(load));
		act(() => result.current[0]());
		act(() => result.current[0]());
		expect(load).toHaveBeenCalledTimes(1);
		await act(async () => read.resolve());
		await act(async () => {
			await vi.advanceTimersByTimeAsync(2000);
		});
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('releases a scheduled poll on unmount', async () => {
		const load = vi.fn(async () => {});
		const { result, unmount } = renderHook(() => useWatcher(load, 1000));
		await act(async () => {
			result.current[0]();
		});
		unmount();
		await vi.advanceTimersByTimeAsync(1000);
		expect(load).toHaveBeenCalledTimes(1);
	});
});
