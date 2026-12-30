// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import {
	detectLiveChatEnd,
	markGuestLiveChatEnded,
	resetGuestLiveChatEndForTests,
	useGuestLiveChatEnded
} from './guestLiveChatEnd';

const userLeft = (endedBy?: string) => ({
	message: `[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'USER_LEFT_CHAT',
		username: 'Fuchs',
		...(endedBy ? { endedBy } : {})
	})}`
});
const text = (message: string) => ({ message });

describe('a guest learns that the live chat ended', () => {
	afterEach(resetGuestLiveChatEndForTests);

	it('from the "chat ended" notice the server posts, with who ended it', () => {
		expect(
			detectLiveChatEnd([text('Hallo'), userLeft('CONSULTANT')], 2)
		).toEqual({ endedBy: 'CONSULTANT' });
		expect(detectLiveChatEnd([userLeft('ADVICE_SEEKER')], 2)).toEqual({
			endedBy: 'ADVICE_SEEKER'
		});
		expect(detectLiveChatEnd([userLeft()], 2)).toEqual({ endedBy: null });
	});

	it('from the session status DONE when the notice is missing', () => {
		expect(detectLiveChatEnd([text('Hallo')], 3)).toEqual({
			endedBy: null
		});
		expect(detectLiveChatEnd(undefined, '3')).toEqual({ endedBy: null });
		// An ended live chat a counsellor accepted goes straight to the archive.
		expect(detectLiveChatEnd([text('Hallo')], 4)).toEqual({
			endedBy: null
		});
		expect(detectLiveChatEnd(undefined, '4')).toEqual({ endedBy: null });
	});

	it('not while the chat runs or waits', () => {
		expect(detectLiveChatEnd([text('Hallo')], 2)).toBeNull();
		expect(detectLiveChatEnd([], 1)).toBeNull();
		expect(detectLiveChatEnd(undefined, undefined)).toBeNull();
	});

	it('at once when the guest ended it here, before any notice arrives', () => {
		const { result } = renderHook(() => useGuestLiveChatEnded(12));
		expect(result.current).toBe(false);
		act(() => markGuestLiveChatEnded(12));
		expect(result.current).toBe(true);

		const other = renderHook(() => useGuestLiveChatEnded(13));
		expect(other.result.current).toBe(false);
	});
});

describe('the end state a guest view acts on', () => {
	afterEach(resetGuestLiveChatEndForTests);

	const notice = `[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'USER_LEFT_CHAT',
		endedBy: 'CONSULTANT'
	})}`;

	it('is the counsellor ending the chat for a guest', async () => {
		const { useGuestLiveChatEnd } = await import('./guestLiveChatEnd');
		const { result } = renderHook(() =>
			useGuestLiveChatEnd({
				isGuest: true,
				sessionId: 5,
				messages: [{ message: notice }],
				status: 2
			})
		);
		expect(result.current).toEqual({ endedBy: 'CONSULTANT' });
	});

	it('is the guest ending it here, before the notice arrives', async () => {
		const { useGuestLiveChatEnd } = await import('./guestLiveChatEnd');
		const { result } = renderHook(() =>
			useGuestLiveChatEnd({
				isGuest: true,
				sessionId: 5,
				messages: [],
				status: 2
			})
		);
		expect(result.current).toBeNull();
		act(() => markGuestLiveChatEnded(5));
		expect(result.current).toEqual({ endedBy: 'ADVICE_SEEKER' });
	});

	it('is nothing for a counsellor or a converted, lasting account', async () => {
		const { useGuestLiveChatEnd } = await import('./guestLiveChatEnd');
		const { result } = renderHook(() =>
			useGuestLiveChatEnd({
				isGuest: false,
				sessionId: 5,
				messages: [{ message: notice }],
				status: 3
			})
		);
		expect(result.current).toBeNull();
	});
});
