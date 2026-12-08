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
import { forgetKnockDeclines } from '../call/knockFallback/knockFallback';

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

const answer = (status: string, id = 21) => ({
	id,
	sessionId: 9,
	status,
	medium: 'VIDEO',
	requestedAt: '2026-12-08T10:00:00Z'
});

const knockedAgain = {
	sessionId: 9,
	medium: 'VIDEO',
	admission: 'KNOCK',
	created: false,
	knockId: 22,
	knockStatus: 'PENDING'
};

beforeEach(() => {
	tracker.recordKnockFallbackOffered.mockClear();
	tracker.recordKnockFallbackChosen.mockClear();
	sessionStorage.clear();
	forgetKnockDeclines();
	rememberPendingKnock(knock);
});
afterEach(() => vi.useRealTimers());

describe('B14: a knock never ends in a dead end', () => {
	it('offers no message in the first minute, then offers it while still waiting', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const getKnock = vi.fn().mockResolvedValue(answer('PENDING'));
		const { result } = renderHook(() =>
			useDirectLinkKnock(knock, { getKnock, account: () => ASKER }, 10)
		);
		expect(result.current.messageOffer).toBeNull();

		await act(async () => {
			vi.advanceTimersByTime(60_000);
		});

		expect(result.current.phase).toBe('waiting');
		expect(result.current.messageOffer).toBe('unanswered');
		// Counted once, however often the dialog renders.
		expect(tracker.recordKnockFallbackOffered.mock.calls).toEqual([
			['unanswered']
		]);
	});

	it('offers the message after a refusal, and says at once that the counsellor cannot talk when the person knocks again', async () => {
		const getKnock = vi.fn().mockResolvedValue(answer('DECLINED'));
		const start = vi.fn().mockResolvedValue(knockedAgain);
		const { result } = renderHook(() =>
			useDirectLinkKnock(
				knock,
				{ getKnock, start, account: () => ASKER },
				10
			)
		);
		await waitFor(() => expect(result.current.phase).toBe('declined'));
		expect(result.current.messageOffer).toBe('declined');

		getKnock.mockResolvedValue(answer('PENDING', 22));
		act(() => result.current.knockAgain());
		await waitFor(() => expect(result.current.knockId).toBe(22));

		expect(result.current.phase).toBe('waiting');
		expect(result.current.messageOffer).toBe('quiet');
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
		await act(async () => {
			vi.advanceTimersByTime(60_000);
		});

		act(() => result.current.leaveMessage());

		expect(cancelKnock).toHaveBeenCalledWith(21);
		expect(tracker.recordKnockFallbackChosen).toHaveBeenCalledWith(
			'unanswered'
		);
		expect(result.current.gone).toBe(true);
		expect(readPendingKnock()).toBeNull();
		await act(async () => {
			vi.runOnlyPendingTimers();
		});
		expect(focusComposer).toHaveBeenCalledTimes(1);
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
