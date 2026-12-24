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
import { FINISH_RETRY_MS, useLiveChatAccount } from './lastingLiveChatAccount';

const status = vi.hoisted(() => vi.fn());
vi.mock('./liveChatConversionApi', () => ({ getConversionStatus: status }));

const answer = (state: string) => ({ userId: 'guest-1', state });
const settle = (ms = 0) =>
	act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});

describe('useLiveChatAccount (FE#2798)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => {
		cleanup();
		status.mockReset();
		vi.useRealTimers();
	});

	it('answers without loaded user data, as in the entry room', async () => {
		status.mockResolvedValue(answer('ELIGIBLE'));
		const { result } = renderHook(() =>
			useLiveChatAccount(true, undefined)
		);
		await settle();
		expect(result.current.conversionOffered).toBe(true);
	});

	it('asks again while the chat is being finished', async () => {
		status
			.mockResolvedValueOnce(answer('FINISH_PENDING'))
			.mockResolvedValue(answer('ANONYMOUS_FINISHED'));
		const { result } = renderHook(() =>
			useLiveChatAccount(true, 'guest-1')
		);
		await settle();
		expect(result.current.answered).toBe(false);
		await settle(FINISH_RETRY_MS);
		expect(result.current.conversionOffered).toBe(true);
	});

	it('stops asking when the finish never completes', async () => {
		status.mockResolvedValue(answer('FINISH_PENDING'));
		const { result } = renderHook(() =>
			useLiveChatAccount(true, 'guest-1')
		);
		await settle(FINISH_RETRY_MS * 30);
		expect(result.current.answered).toBe(true);
		expect(result.current.conversionOffered).toBe(false);
		expect(status).toHaveBeenCalledTimes(16);
	});
});
