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
import { COPIED_FEEDBACK_MS, useCopiedFeedback } from './useCopiedFeedback';

describe('useCopiedFeedback', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('marks the copied value only after the write succeeded, then fades', async () => {
		const { result } = renderHook(() => useCopiedFeedback<'a' | 'b'>());
		await act(async () => {
			await result.current.copy('a', () => Promise.resolve());
		});
		expect(result.current.copied).toBe('a');
		act(() => {
			vi.advanceTimersByTime(COPIED_FEEDBACK_MS);
		});
		expect(result.current.copied).toBeNull();
	});

	it('says "failed" when the browser refused', async () => {
		const { result } = renderHook(() => useCopiedFeedback<'a'>());
		let ok = true;
		await act(async () => {
			ok = await result.current.copy('a', () =>
				Promise.reject(new Error('denied'))
			);
		});
		expect(ok).toBe(false);
		expect(result.current.copied).toBe('failed');
	});
});
