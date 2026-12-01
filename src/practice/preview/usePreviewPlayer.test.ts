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
import { usePreviewPlayer } from './usePreviewPlayer';

const STEPS = [
	{ id: 'a', durationMs: 2500 },
	{ id: 'b', durationMs: 2500 },
	{ id: 'c', durationMs: 2500 }
] as const;

describe('usePreviewPlayer', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('resumes a paused step with the rest of its time, not all of it', () => {
		const { result } = renderHook(() => usePreviewPlayer(STEPS));
		act(() => vi.advanceTimersByTime(2000));
		act(() => result.current.pause());
		act(() => result.current.play());
		act(() => vi.advanceTimersByTime(499));
		expect(result.current.step.id).toBe('a');
		act(() => vi.advanceTimersByTime(1));
		expect(result.current.step.id).toBe('b');
	});

	it('keeps the time already shown when the speed changes', () => {
		const { result } = renderHook(() => usePreviewPlayer(STEPS));
		act(() => vi.advanceTimersByTime(1500));
		act(() => result.current.setSpeed(2));
		// 1000 ms left at 1× are 500 ms at 2×.
		act(() => vi.advanceTimersByTime(499));
		expect(result.current.step.id).toBe('a');
		act(() => vi.advanceTimersByTime(1));
		expect(result.current.step.id).toBe('b');
	});

	it('gives a step chosen by hand its full time', () => {
		const { result } = renderHook(() => usePreviewPlayer(STEPS));
		act(() => vi.advanceTimersByTime(2000));
		act(() => result.current.goTo('b'));
		act(() => vi.advanceTimersByTime(2499));
		expect(result.current.step.id).toBe('b');
		act(() => vi.advanceTimersByTime(1));
		expect(result.current.step.id).toBe('c');
		expect(result.current.playing).toBe(false);
	});
});
