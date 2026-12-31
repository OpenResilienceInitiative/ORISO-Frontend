// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	firstAwakeLiveChatEnquiry,
	formatQueueCountdown,
	useQueueCountdown
} from './liveChatQueuePresence';

/*
 * Staging demo, Dec 2026: a guest who left the waiting page is asleep. The
 * counsellor sees it with the time their place is still held, and "the next
 * person" is the first guest who is awake.
 */
const enquiry = (
	id: number,
	createDate: string,
	queuePresence?: { asleep: boolean; secondsUntilRemoved: number }
) =>
	({
		session: { id, createDate, status: 1, registrationType: 'ANONYMOUS' },
		queuePresence
	}) as any;

describe('the next guest to take', () => {
	it('is the earliest guest who is awake, skipping sleeping ones', () => {
		expect(
			firstAwakeLiveChatEnquiry([
				enquiry(3, '2026-12-03T10:02:00Z', {
					asleep: false,
					secondsUntilRemoved: 900
				}),
				enquiry(1, '2026-12-03T10:00:00Z', {
					asleep: true,
					secondsUntilRemoved: 600
				}),
				enquiry(2, '2026-12-03T10:01:00Z', {
					asleep: false,
					secondsUntilRemoved: 900
				})
			])?.session?.id
		).toBe(2);
	});

	it('is nobody when everyone is asleep or the queue is empty', () => {
		expect(firstAwakeLiveChatEnquiry([])).toBeNull();
		expect(
			firstAwakeLiveChatEnquiry([
				enquiry(1, '2026-12-03T10:00:00Z', {
					asleep: true,
					secondsUntilRemoved: 30
				})
			])
		).toBeNull();
	});

	it('is never a request this counsellor could not accept', () => {
		const awake = { asleep: false, secondsUntilRemoved: 900 };
		const blocked = {
			...enquiry(1, '2026-12-03T10:00:00Z', awake),
			acceptBlockedReason: 'CENTRE_INACTIVE'
		};
		const free = enquiry(2, '2026-12-03T10:01:00Z', awake);
		expect(firstAwakeLiveChatEnquiry([blocked, free])).toBe(free);
		expect(firstAwakeLiveChatEnquiry([blocked])).toBeNull();
	});

	it('ignores entries that are not live-chat queue entries', () => {
		expect(
			firstAwakeLiveChatEnquiry([enquiry(1, '2026-12-03T10:00:00Z')])
		).toBeNull();
	});
});

describe('the countdown on a sleeping guest', () => {
	afterEach(() => vi.useRealTimers());

	it('reads as minutes and seconds', () => {
		expect(formatQueueCountdown(754)).toBe('12:34');
		expect(formatQueueCountdown(59)).toBe('0:59');
		expect(formatQueueCountdown(-5)).toBe('0:00');
	});

	it('runs down every second from what the server said, and restarts on a new answer', () => {
		vi.useFakeTimers();
		const view = renderHook(({ seconds }) => useQueueCountdown(seconds), {
			initialProps: { seconds: 600 as number | null }
		});
		expect(view.result.current).toBe(600);
		act(() => {
			vi.advanceTimersByTime(3000);
		});
		expect(view.result.current).toBe(597);

		view.rerender({ seconds: 590 });
		expect(view.result.current).toBe(590);

		view.rerender({ seconds: null });
		expect(view.result.current).toBeNull();
	});
});
