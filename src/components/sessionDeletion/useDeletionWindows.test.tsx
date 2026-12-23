// @vitest-environment oriso-jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { apiGetDeletionWindows } from '../../api/apiGetDeletionWindows';
import {
	useDeletionWindows,
	useSeekerDeletionWindows
} from './useDeletionWindows';

vi.mock('../../api/apiGetDeletionWindows', () => ({
	apiGetDeletionWindows: vi.fn()
}));

const HOUR = 60 * 60 * 1000;

afterEach(() => {
	vi.mocked(apiGetDeletionWindows).mockReset();
});

describe('useSeekerDeletionWindows (ADR-049 D1)', () => {
	it('reads the windows the server applies, afresh each time a dialog opens', async () => {
		vi.mocked(apiGetDeletionWindows).mockResolvedValue({
			sessionReadWindow: 'P14D',
			groupChatReadWindow: 'PT36H'
		});
		const { result, rerender } = renderHook(
			(open: boolean) => useSeekerDeletionWindows(open),
			{ initialProps: true }
		);
		await waitFor(() =>
			expect(result.current).toEqual({
				session: 14 * 24 * HOUR,
				groupChat: 36 * HOUR
			})
		);

		// The platform changes the setting while the page stays open.
		vi.mocked(apiGetDeletionWindows).mockResolvedValue({
			sessionReadWindow: 'PT0S',
			groupChatReadWindow: 'PT0S'
		});
		rerender(false);
		expect(result.current).toEqual({ session: null, groupChat: null });
		rerender(true);
		// Never the old number while the new answer is on its way.
		expect(result.current).toEqual({ session: null, groupChat: null });
		await waitFor(() =>
			expect(result.current).toEqual({ session: 0, groupChat: 0 })
		);
		expect(apiGetDeletionWindows).toHaveBeenCalledTimes(2);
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

	it('does not ask while no delete dialog is open', () => {
		const { result } = renderHook(() => useSeekerDeletionWindows(false));
		expect(apiGetDeletionWindows).not.toHaveBeenCalled();
		expect(result.current.session).toBeNull();
	});
});

describe('useDeletionWindows', () => {
	it('keeps the 48 hours of a live chat', () => {
		const { result } = renderHook(() => useDeletionWindows());
		expect(result.current).toEqual({ liveChat: 48 * HOUR });
	});
});
