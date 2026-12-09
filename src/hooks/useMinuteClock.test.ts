// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useMinuteClock } from './useMinuteClock';

describe('useMinuteClock', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-12-08T10:00:30Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('renders again once a minute, so clock-based text stays current', () => {
		let renders = 0;
		const { result } = renderHook(() => {
			renders += 1;
			return useMinuteClock(true);
		});
		const first = result.current;
		const rendersBefore = renders;

		act(() => {
			vi.advanceTimersByTime(30_000);
		});
		expect(renders).toBe(rendersBefore);

		act(() => {
			vi.advanceTimersByTime(30_000);
		});
		expect(result.current).toBe(first + 60_000);
		expect(renders).toBe(rendersBefore + 1);
	});

	it('does not tick while disabled', () => {
		renderHook(() => useMinuteClock(false));
		expect(vi.getTimerCount()).toBe(0);
	});

	it('stops when the component goes away', () => {
		const { unmount } = renderHook(() => useMinuteClock(true));
		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});
});
