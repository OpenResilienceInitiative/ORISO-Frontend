// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

const emit = vi.fn();

const { LIVE_CHAT_QUEUE_REFRESH_MS, useLiveChatQueueRefresh } = await import(
	'./liveChatQueueRefresh'
);

/*
 * A guest falling asleep is no event the server sends: the counsellor's
 * queue asks again every few seconds while it is on screen.
 */
const setHidden = (hidden: boolean) =>
	Object.defineProperty(document, 'hidden', {
		configurable: true,
		get: () => hidden
	});

describe('the counsellor’s live-chat queue', () => {
	afterEach(() => {
		emit.mockReset();
		setHidden(false);
		vi.useRealTimers();
	});

	it('reloads every few seconds while shown', () => {
		vi.useFakeTimers();
		const view = renderHook(() => useLiveChatQueueRefresh(true, emit));
		vi.advanceTimersByTime(LIVE_CHAT_QUEUE_REFRESH_MS * 2);
		expect(emit).toHaveBeenCalledTimes(2);
		view.unmount();
		vi.advanceTimersByTime(LIVE_CHAT_QUEUE_REFRESH_MS * 2);
		expect(emit).toHaveBeenCalledTimes(2);
	});

	it('does not reload in a background tab or for other lists', () => {
		vi.useFakeTimers();
		renderHook(() => useLiveChatQueueRefresh(false, emit));
		setHidden(true);
		renderHook(() => useLiveChatQueueRefresh(true, emit));
		vi.advanceTimersByTime(LIVE_CHAT_QUEUE_REFRESH_MS * 3);
		expect(emit).not.toHaveBeenCalled();
	});
});
