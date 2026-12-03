// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const emit = vi.hoisted(() => vi.fn());
vi.mock('../../services/messageEventEmitter', () => ({
	messageEventEmitter: { emit }
}));

const {
	ENDED_LIVE_CHAT_REFRESH_DELAY_MS,
	resetEndedLiveChatRefreshForTests,
	useRefreshListWhenLiveChatEnds
} = await import('./endedLiveChatRefresh');

/*
 * Staging demo, Dec 2026: a guest left and deleted their access, and their
 * live chat stayed in the counsellor's list. The card already hears the
 * "chat ended" notice live; it now asks the list to reload, and the reload
 * drops the finished live chat.
 */
describe("a counsellor's live-chat card that hears the chat ended", () => {
	afterEach(() => {
		emit.mockReset();
		resetEndedLiveChatRefreshForTests();
		vi.useRealTimers();
	});

	it('reloads the list once, shortly after, so the server has the end', () => {
		vi.useFakeTimers();
		const view = renderHook(
			({ ended }) =>
				useRefreshListWhenLiveChatEnds({
					enabled: true,
					sessionId: 7,
					ended
				}),
			{ initialProps: { ended: false } }
		);
		expect(emit).not.toHaveBeenCalled();

		view.rerender({ ended: true });
		expect(emit).not.toHaveBeenCalled();
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS);
		expect(emit).toHaveBeenCalledTimes(1);
		expect(emit).toHaveBeenCalledWith({
			refreshSessionList: true,
			sessionId: 7
		});

		// More messages after the end do not reload again.
		view.rerender({ ended: true });
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS * 2);
		expect(emit).toHaveBeenCalledTimes(1);
	});

	it('does nothing for other chats or for the guest', () => {
		vi.useFakeTimers();
		renderHook(() =>
			useRefreshListWhenLiveChatEnds({
				enabled: false,
				sessionId: 7,
				ended: true
			})
		);
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS * 2);
		expect(emit).not.toHaveBeenCalled();
	});

	it('reloads only once per chat, even when the card mounts again', () => {
		// Code review, Dec 2026: the reload removes the row and can bring it
		// back while the server has not stored the end yet; a new card must
		// not start another reload, or the list reloads every 1.5 seconds.
		vi.useFakeTimers();
		const props = { enabled: true, sessionId: 8, ended: true };
		const first = renderHook(() => useRefreshListWhenLiveChatEnds(props));
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS);
		first.unmount();
		renderHook(() => useRefreshListWhenLiveChatEnds(props));
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS * 3);
		expect(emit).toHaveBeenCalledTimes(1);
	});

	it('does not reload after the card is gone', () => {
		vi.useFakeTimers();
		const view = renderHook(() =>
			useRefreshListWhenLiveChatEnds({
				enabled: true,
				sessionId: 7,
				ended: true
			})
		);
		view.unmount();
		vi.advanceTimersByTime(ENDED_LIVE_CHAT_REFRESH_DELAY_MS * 2);
		expect(emit).not.toHaveBeenCalled();
	});
});
