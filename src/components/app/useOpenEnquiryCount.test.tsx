/**
 * FE#1435: the "Anfragen" nav badge counts open enquiries. It loads once,
 * reloads when a new enquiry arrives or one is taken here (the enquiry-list
 * refresh signal), drops when a colleague takes one (Matrix acceptance
 * notice), and re-checks every 30 s while the tab is visible as a fallback.
 * Signals in quick succession (app start) share one request per second.
 *
 * @vitest-environment oriso-jsdom
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	ENQUIRY_COUNT_MIN_INTERVAL_MS,
	ENQUIRY_COUNT_POLL_MS,
	useOpenEnquiryCount
} from './useOpenEnquiryCount';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { AUTH_SESSION_CHANGE_EVENT } from '../sessionCookie/accessSessionCookie';

const apiGetConsultantEnquiryCount = vi.fn();
vi.mock('../../api/apiGetConsultantSessionList', () => ({
	apiGetConsultantEnquiryCount: (...args: unknown[]) =>
		apiGetConsultantEnquiryCount(...args)
}));

let visibility: DocumentVisibilityState = 'visible';

/** Fake timers: let `ms` pass and settle the requests that started. */
const pass = async (ms = 0) => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
};

describe('useOpenEnquiryCount (FE#1435)', () => {
	beforeEach(() => {
		apiGetConsultantEnquiryCount.mockReset();
		visibility = 'visible';
		vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
			() => visibility
		);
	});

	afterEach(() => {
		cleanup();
		document.cookie = 'keycloak=; max-age=0';
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it.each(['FORBIDDEN', 'UNAUTHORIZED'])(
		'removes a previous count on %s',
		async (message) => {
			vi.useFakeTimers();
			apiGetConsultantEnquiryCount
				.mockResolvedValueOnce(7)
				.mockRejectedValueOnce(new Error(message));
			const { result } = renderHook(() => useOpenEnquiryCount(true));
			await pass();
			expect(result.current).toBe(7);
			await pass(ENQUIRY_COUNT_POLL_MS);
			expect(result.current).toBeNull();
		}
	);

	it('clears a stale count on a new account and ignores the earlier denial', async () => {
		vi.useFakeTimers();
		const signIn = (sub: string, iat: number) => {
			document.cookie = `keycloak=h.${btoa(JSON.stringify({ sub, tenantId: 1, iat }))}.s`;
			window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
		};
		signIn('first', 1);
		const stale = Promise.withResolvers<number>();
		apiGetConsultantEnquiryCount
			.mockResolvedValueOnce(7)
			.mockReturnValueOnce(stale.promise)
			.mockResolvedValueOnce(2);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass(ENQUIRY_COUNT_POLL_MS);
		act(() => signIn('first', 2));
		expect(result.current).toBe(7);
		act(() => signIn('second', 3));
		expect(result.current).toBeNull();
		expect(apiGetConsultantEnquiryCount.mock.calls[1][0].aborted).toBe(
			true
		);
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);
		expect(result.current).toBe(2);
		stale.reject(new Error('FORBIDDEN'));
		await pass();
		expect(result.current).toBe(2);
	});

	it('does nothing for someone who is not a counsellor', () => {
		const { result } = renderHook(() => useOpenEnquiryCount(false));
		expect(result.current).toBeNull();
		expect(apiGetConsultantEnquiryCount).not.toHaveBeenCalled();
	});

	it('waits for visibility even on mount and on enquiry signals', async () => {
		vi.useFakeTimers();
		visibility = 'hidden';
		apiGetConsultantEnquiryCount.mockResolvedValue(3);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		act(() => messageEventEmitter.emit({ refreshEnquiryList: true }));
		await pass(ENQUIRY_COUNT_POLL_MS);
		expect(apiGetConsultantEnquiryCount).not.toHaveBeenCalled();
		visibility = 'visible';
		document.dispatchEvent(new Event('visibilitychange'));
		await pass();
		expect(result.current).toBe(3);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});

	it('drops a queued reload when the tab becomes hidden', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(4);
		renderHook(() => useOpenEnquiryCount(true));
		await pass();
		act(() => messageEventEmitter.emit({ refreshEnquiryList: true }));
		visibility = 'hidden';
		document.dispatchEvent(new Event('visibilitychange'));
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});

	it('discards a slow reply and a pending rerun when hidden', async () => {
		vi.useFakeTimers();
		const stale = Promise.withResolvers<number>();
		apiGetConsultantEnquiryCount
			.mockReturnValueOnce(stale.promise)
			.mockResolvedValueOnce(3);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);
		act(() => messageEventEmitter.emit({ refreshEnquiryList: true }));
		visibility = 'hidden';
		document.dispatchEvent(new Event('visibilitychange'));
		stale.resolve(9);
		await pass();
		expect(result.current).toBeNull();
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
		expect(apiGetConsultantEnquiryCount.mock.calls[0][0].aborted).toBe(
			true
		);
		visibility = 'visible';
		document.dispatchEvent(new Event('visibilitychange'));
		await pass();
		expect(result.current).toBe(3);
	});

	it('does not expose the previous count or accept its late reply after re-enabling', async () => {
		vi.useFakeTimers();
		const stale = Promise.withResolvers<number>();
		apiGetConsultantEnquiryCount
			.mockResolvedValueOnce(7)
			.mockReturnValueOnce(stale.promise)
			.mockResolvedValueOnce(2);
		const { result, rerender } = renderHook(
			(enabled) => useOpenEnquiryCount(enabled),
			{ initialProps: true }
		);
		await pass(ENQUIRY_COUNT_POLL_MS);
		expect(result.current).toBe(7);
		rerender(false);
		rerender(true);
		expect(result.current).toBeNull();
		// A quick reactivation still shares the one-second rate limit.
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS - 1);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		await pass(1);
		expect(result.current).toBe(2);
		stale.resolve(9);
		await pass();
		expect(result.current).toBe(2);
		expect(apiGetConsultantEnquiryCount.mock.calls[1][0].aborted).toBe(
			true
		);
	});

	it('loads the count once on mount', async () => {
		apiGetConsultantEnquiryCount.mockResolvedValue(2);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await waitFor(() => expect(result.current).toBe(2));
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});

	it('goes up when a new enquiry arrives and down when one is taken here', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(0);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass();
		expect(result.current).toBe(0);
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);

		// The feed saw request.new and asks every enquiry consumer to reload.
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		act(() => {
			messageEventEmitter.emit({
				refreshEnquiryList: true,
				source: 'notification-feed'
			});
		});
		await pass();
		expect(result.current).toBe(1);
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);

		// Accepting an enquiry removes its row (sessionId) and reloads lists.
		apiGetConsultantEnquiryCount.mockResolvedValue(0);
		act(() => {
			messageEventEmitter.emit({ sessionId: 246 });
		});
		await pass();
		expect(result.current).toBe(0);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(3);
	});

	it('ignores plain message traffic', async () => {
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		renderHook(() => useOpenEnquiryCount(true));
		await waitFor(() =>
			expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1)
		);
		act(() => {
			messageEventEmitter.emit({ roomId: '!room', timestamp: 1 });
			messageEventEmitter.emit({});
		});
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});

	it('drops at once when a colleague takes an enquiry (Matrix acceptance notice)', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(2);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass();
		expect(result.current).toBe(2);
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);

		// A single signal after a quiet second loads without any wait.
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		act(() => {
			messageEventEmitter.emit({
				roomId: '!enquiry',
				isOwnMessage: false,
				enquiryAccepted: true
			});
		});
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		await pass();
		expect(result.current).toBe(1);

		// One signal, one request: nothing follows when the second is over.
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS * 5);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
	});

	it('loads once at once and once more for a burst of signals inside one second', async () => {
		vi.useFakeTimers();
		expect(ENQUIRY_COUNT_MIN_INTERVAL_MS).toBe(1000);
		apiGetConsultantEnquiryCount.mockResolvedValue(3);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass();
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);

		// App start: every ended live-chat card and Matrix event signals.
		for (let signal = 0; signal < 10; signal++) {
			apiGetConsultantEnquiryCount.mockResolvedValue(3 - (signal % 2));
			act(() => {
				messageEventEmitter.emit({
					refreshSessionList: true,
					sessionId: 100 + signal
				});
			});
			await pass(50);
		}
		// Only the first of them has loaded so far ...
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		expect(result.current).toBe(3);

		// ... and the rest share one load when the second is over.
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS - 10 * 50 - 1);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		await pass(1);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(3);
		expect(result.current).toBe(2);

		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS * 5);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(3);
	});

	it('reloads after a slow request when a signal arrived meanwhile', async () => {
		vi.useFakeTimers();
		let answer: (count: number) => void = () => undefined;
		apiGetConsultantEnquiryCount.mockImplementation(
			() =>
				new Promise<number>((resolve) => {
					answer = resolve;
				})
		);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS * 2);
		act(() => {
			messageEventEmitter.emit({ refreshEnquiryList: true });
			messageEventEmitter.emit({ refreshEnquiryList: true });
		});
		// Never two requests at the same time.
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);

		await act(async () => {
			answer(4);
			await vi.advanceTimersByTimeAsync(0);
		});
		expect(result.current).toBe(4);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		await act(async () => {
			answer(5);
			await vi.advanceTimersByTimeAsync(0);
		});
		expect(result.current).toBe(5);
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS * 5);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
	});

	it('re-checks every 30 s while visible, as a fallback when no signal arrives', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await act(async () => {
			await Promise.resolve();
		});
		expect(result.current).toBe(1);

		apiGetConsultantEnquiryCount.mockResolvedValue(0);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(ENQUIRY_COUNT_POLL_MS);
		});
		expect(ENQUIRY_COUNT_POLL_MS).toBe(30000);
		expect(result.current).toBe(0);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);

		// A hidden tab does not poll; coming back checks at once.
		visibility = 'hidden';
		await act(async () => {
			await vi.advanceTimersByTimeAsync(ENQUIRY_COUNT_POLL_MS * 2);
		});
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		visibility = 'visible';
		apiGetConsultantEnquiryCount.mockResolvedValue(3);
		await act(async () => {
			document.dispatchEvent(new Event('visibilitychange'));
			await Promise.resolve();
		});
		expect(result.current).toBe(3);
	});

	it('keeps the last count when a reload fails', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(2);
		const { result } = renderHook(() => useOpenEnquiryCount(true));
		await pass();
		expect(result.current).toBe(2);

		// Inside the first second: the reload waits until it is over.
		apiGetConsultantEnquiryCount.mockRejectedValue(new Error('500'));
		act(() => {
			messageEventEmitter.emit({ refreshEnquiryList: true });
		});
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(2);
		expect(result.current).toBe(2);
	});

	it('stops listening after unmount', async () => {
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		const { unmount } = renderHook(() => useOpenEnquiryCount(true));
		await waitFor(() =>
			expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1)
		);
		unmount();
		messageEventEmitter.emit({ refreshEnquiryList: true });
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});

	it('drops a waiting reload on unmount', async () => {
		vi.useFakeTimers();
		apiGetConsultantEnquiryCount.mockResolvedValue(1);
		const { unmount } = renderHook(() => useOpenEnquiryCount(true));
		await pass();
		// Inside the first second, so this one waits for its end.
		act(() => {
			messageEventEmitter.emit({ refreshEnquiryList: true });
		});
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
		unmount();
		await pass(ENQUIRY_COUNT_MIN_INTERVAL_MS * 5);
		expect(apiGetConsultantEnquiryCount).toHaveBeenCalledTimes(1);
	});
});
