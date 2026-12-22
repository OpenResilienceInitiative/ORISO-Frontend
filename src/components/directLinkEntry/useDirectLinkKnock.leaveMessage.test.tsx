// @vitest-environment oriso-jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useDirectLinkKnock } from './useDirectLinkKnock';
import { readPendingKnock, rememberPendingKnock } from './directLinkEntryFlow';
import { forgetKnockBlocks } from '../call/knockFallback/knockFallback';

const tracker = vi.hoisted(() => ({
	recordKnockFallbackOffered: vi.fn(),
	recordKnockFallbackChosen: vi.fn()
}));
vi.mock('../../utils/observability/knockFallbackTracker', () => tracker);

const ASKER = '@ratsuchende:oriso';

const knock = {
	token: 'tok',
	knockId: 21,
	sessionId: 9,
	matrixRoomId: '!room:oriso',
	medium: 'VIDEO' as const,
	status: 'PENDING' as const
};

const answer = (status: string, over: object = {}) => ({
	id: 21,
	sessionId: 9,
	status,
	medium: 'VIDEO',
	requestedAt: '2026-12-08T10:00:00Z',
	...over
});

beforeEach(() => {
	tracker.recordKnockFallbackOffered.mockClear();
	tracker.recordKnockFallbackChosen.mockClear();
	sessionStorage.clear();
	forgetKnockBlocks();
	rememberPendingKnock(knock);
});

// A failed assertion must not leave fake timers behind (CodeRabbit review).
afterEach(() => vi.useRealTimers());

describe('B14: a knock never ends in a dead end (Frank, 8 Dec 2026)', () => {
	it('offers "Nachricht hinterlassen" from the first second of waiting, counted once', async () => {
		const getKnock = vi.fn().mockResolvedValue(answer('PENDING'));
		const { result } = renderHook(() =>
			useDirectLinkKnock(knock, { getKnock, account: () => ASKER }, 10)
		);

		expect(result.current.phase).toBe('waiting');
		expect(result.current.messageOffer).toBe('waiting');
		await waitFor(() => expect(getKnock).toHaveBeenCalled());
		expect(tracker.recordKnockFallbackOffered.mock.calls).toEqual([
			['waiting']
		]);
	});

	it('after a plain "Ablehnen" offers the message and still lets the person knock again', async () => {
		const getKnock = vi.fn().mockResolvedValue(answer('DECLINED'));
		const { result } = renderHook(() =>
			useDirectLinkKnock(knock, { getKnock, account: () => ASKER }, 10)
		);
		await waitFor(() => expect(result.current.phase).toBe('declined'));

		expect(result.current.messageOffer).toBe('declined');
		expect(result.current.blockedUntilMs).toBeNull();
	});

	it('while the counsellor blocks knocks, says until when, and no knocking again — also after reopening', async () => {
		const until = Date.now() + 30 * 60_000;
		const getKnock = vi.fn().mockResolvedValue(
			answer('DECLINED', {
				blockedUntil: new Date(until).toISOString()
			})
		);
		const { result, unmount } = renderHook(() =>
			useDirectLinkKnock(knock, { getKnock, account: () => ASKER }, 10)
		);
		await waitFor(() =>
			expect(result.current.messageOffer).toBe('blocked')
		);
		expect(result.current.blockedUntilMs).toBe(until);
		unmount();

		// Reopened on this device: the block is known before any answer.
		const again = renderHook(() =>
			useDirectLinkKnock(
				{ ...knock, knockId: 22, status: 'DECLINED' as const },
				{ getKnock: vi.fn(), account: () => ASKER },
				10
			)
		);
		expect(again.result.current.messageOffer).toBe('blocked');
	});

	it('"Nachricht hinterlassen" withdraws a waiting knock and puts the cursor into the conversation', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const getKnock = vi.fn().mockResolvedValue(answer('PENDING'));
		const cancelKnock = vi.fn().mockResolvedValue(undefined);
		const focusComposer = vi.fn(() => true);
		const { result } = renderHook(() =>
			useDirectLinkKnock(
				knock,
				{ getKnock, cancelKnock, focusComposer, account: () => ASKER },
				10
			)
		);

		act(() => result.current.leaveMessage());

		expect(cancelKnock).toHaveBeenCalledWith(21);
		expect(tracker.recordKnockFallbackChosen).toHaveBeenCalledWith(
			'waiting'
		);
		expect(result.current.gone).toBe(true);
		expect(readPendingKnock()).toBeNull();
		await act(async () => {
			vi.runOnlyPendingTimers();
		});
		expect(focusComposer).toHaveBeenCalledTimes(1);
		vi.useRealTimers();
	});

	it('after a refusal "Nachricht hinterlassen" only closes: there is nothing left to withdraw', async () => {
		const getKnock = vi.fn().mockResolvedValue(answer('DECLINED'));
		const cancelKnock = vi.fn().mockResolvedValue(undefined);
		const focusComposer = vi.fn(() => true);
		const { result } = renderHook(() =>
			useDirectLinkKnock(
				knock,
				{ getKnock, cancelKnock, focusComposer, account: () => ASKER },
				10
			)
		);
		await waitFor(() => expect(result.current.phase).toBe('declined'));

		act(() => result.current.leaveMessage());

		expect(cancelKnock).not.toHaveBeenCalled();
		expect(result.current.gone).toBe(true);
		await waitFor(() => expect(focusComposer).toHaveBeenCalledTimes(1));
	});
});
