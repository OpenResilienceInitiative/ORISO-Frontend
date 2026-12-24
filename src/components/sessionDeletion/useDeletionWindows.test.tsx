// @vitest-environment oriso-jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetDeletionWindows } from '../../api/apiGetDeletionWindows';
import {
	resetSeekerDeletionWindows,
	useDeletionWindows,
	useSeekerDeletionWindows
} from './useDeletionWindows';

vi.mock('../../api/apiGetDeletionWindows', () => ({
	apiGetDeletionWindows: vi.fn()
}));

const HOUR = 60 * 60 * 1000;

afterEach(() => {
	resetSeekerDeletionWindows();
	vi.mocked(apiGetDeletionWindows).mockReset();
});

describe('useSeekerDeletionWindows (ADR-049 D1)', () => {
	it('reads the windows the server applies, and asks only once', async () => {
		vi.mocked(apiGetDeletionWindows).mockResolvedValue({
			sessionReadWindow: 'P14D',
			groupChatReadWindow: 'PT36H'
		});
		const first = renderHook(() => useSeekerDeletionWindows(true));
		await waitFor(() =>
			expect(first.result.current).toEqual({
				session: 14 * 24 * HOUR,
				groupChat: 36 * HOUR
			})
		);
		const second = renderHook(() => useSeekerDeletionWindows(true));
		await waitFor(() =>
			expect(second.result.current.session).toBe(14 * 24 * HOUR)
		);
		expect(apiGetDeletionWindows).toHaveBeenCalledOnce();
	});

	it('stays unknown on an error and asks again next time', async () => {
		vi.mocked(apiGetDeletionWindows).mockRejectedValueOnce(
			new Error('CATCH_ALL')
		);
		const failed = renderHook(() => useSeekerDeletionWindows(true));
		await waitFor(() => expect(apiGetDeletionWindows).toHaveBeenCalled());
		expect(failed.result.current).toEqual({
			session: null,
			groupChat: null
		});

		vi.mocked(apiGetDeletionWindows).mockResolvedValue({
			sessionReadWindow: 'PT90M'
		});
		const retried = renderHook(() => useSeekerDeletionWindows(true));
		await waitFor(() =>
			expect(retried.result.current.session).toBe(1.5 * HOUR)
		);
	});

	it('does not ask for someone who cannot delete a chat', () => {
		const { result } = renderHook(() => useSeekerDeletionWindows(false));
		expect(apiGetDeletionWindows).not.toHaveBeenCalled();
		expect(result.current.session).toBeNull();
	});
});

describe('useDeletionWindows', () => {
	it('names no account window yet and keeps the 48 hours of a live chat', () => {
		const { result } = renderHook(() => useDeletionWindows());
		expect(result.current).toEqual({ account: null, liveChat: 48 * HOUR });
	});
});
