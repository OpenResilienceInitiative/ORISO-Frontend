// @vitest-environment oriso-jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { LOGIN_STEP_MIN_MS, LOGIN_STEPS, useLoginSteps } from './loginSteps';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** One word after another: each change schedules the next one. */
const wait = (words: number) => {
	for (let i = 0; i < words; i++)
		act(() => vi.advanceTimersByTime(LOGIN_STEP_MIN_MS));
};

const run = (pending: boolean, reached: number) =>
	renderHook(({ pending, reached }) => useLoginSteps(pending, reached), {
		initialProps: { pending, reached }
	});

it('names the real steps in their order', () => {
	expect(LOGIN_STEPS).toEqual([
		'secure',
		'verify',
		'keys',
		'decrypt',
		'session'
	]);
});

it('shows the first word at once, then walks in order, each word long enough to read', () => {
	const { result, rerender } = run(true, 1);
	expect(result.current).toBe(0);
	act(() => vi.advanceTimersByTime(LOGIN_STEP_MIN_MS - 1));
	expect(result.current).toBe(0);
	act(() => vi.advanceTimersByTime(1));
	expect(result.current).toBe(1);
	// The sign-in jumps ahead: the words still come one by one.
	rerender({ pending: true, reached: 4 });
	expect(result.current).toBe(1);
	wait(1);
	expect(result.current).toBe(2);
	wait(5);
	expect(result.current).toBe(4);
});

it('never runs ahead of the sign-in', () => {
	const { result } = run(true, 1);
	wait(10);
	expect(result.current).toBe(1);
});

it('is gone at once when the answer comes, and starts over on the next press', () => {
	const { result, rerender } = run(true, 2);
	wait(3);
	expect(result.current).toBe(2);
	rerender({ pending: false, reached: 2 });
	expect(result.current).toBe(-1);
	rerender({ pending: true, reached: 1 });
	expect(result.current).toBe(0);
});
