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

const sound = vi.hoisted(() => ({
	playQueueAlert: vi.fn(),
	speakQueueAlert: vi.fn(),
	stopQueueAlert: vi.fn(),
	unlockQueueAudio: vi.fn()
}));
vi.mock('./queueAlertSound', async (importOriginal) => ({
	...(await importOriginal<typeof import('./queueAlertSound')>()),
	...sound
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de@informal' }
	})
}));

const {
	ASLEEP_AFTER_MS,
	LAST_MINUTE_AFTER_MS,
	useQueueInactivityWarning,
	useQueueReadyAnnouncement
} = await import('./useQueueInactivityWarning');

/*
 * Staging demo, Dec 2026: a guest who leaves the waiting page (another tab,
 * the browser in the background) is asleep after 15 seconds. They hear it,
 * and hear again one minute before their place is released.
 */
let hidden = false;
const setHidden = (value: boolean) => {
	hidden = value;
	act(() => {
		document.dispatchEvent(new Event('visibilitychange'));
	});
};

beforeEach(() => {
	vi.useFakeTimers();
	hidden = false;
	Object.defineProperty(document, 'hidden', {
		configurable: true,
		get: () => hidden
	});
	document.title = 'Beratung';
});
afterEach(() => {
	cleanup();
	Object.values(sound).forEach((mock) => mock.mockReset());
	vi.useRealTimers();
});

describe('a guest waiting in the live-chat queue', () => {
	it('is warned when the page has been in the background for 15 seconds', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);

		vi.advanceTimersByTime(ASLEEP_AFTER_MS - 1);
		expect(sound.playQueueAlert).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(sound.playQueueAlert).toHaveBeenCalledTimes(1);
		expect(sound.speakQueueAlert).toHaveBeenCalledWith(
			'liveChat.queue.inactiveSpeech',
			'de-DE'
		);
		expect(document.title).toBe('liveChat.queue.inactiveTitle');
	});

	it('is warned again one minute before the place is released', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(LAST_MINUTE_AFTER_MS);
		expect(LAST_MINUTE_AFTER_MS).toBe(14 * 60 * 1000);
		expect(sound.playQueueAlert).toHaveBeenCalledTimes(2);
		expect(sound.speakQueueAlert).toHaveBeenLastCalledWith(
			'liveChat.queue.lastMinuteSpeech',
			'de-DE'
		);
		expect(document.title).toBe('liveChat.queue.lastMinuteTitle');
	});

	it('hears nothing more once back, and the tab title returns', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS);
		setHidden(false);
		expect(document.title).toBe('Beratung');
		expect(sound.stopQueueAlert).toHaveBeenCalled();

		vi.advanceTimersByTime(LAST_MINUTE_AFTER_MS);
		expect(sound.playQueueAlert).toHaveBeenCalledTimes(1);
	});

	it('a short look elsewhere warns nobody', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(5000);
		setHidden(false);
		vi.advanceTimersByTime(LAST_MINUTE_AFTER_MS);
		expect(sound.playQueueAlert).not.toHaveBeenCalled();
	});

	it('nothing happens once the guest is no longer waiting', () => {
		const view = renderHook(
			({ waiting }) => useQueueInactivityWarning(waiting),
			{
				initialProps: { waiting: true }
			}
		);
		view.rerender({ waiting: false });
		setHidden(true);
		vi.advanceTimersByTime(LAST_MINUTE_AFTER_MS);
		expect(sound.playQueueAlert).not.toHaveBeenCalled();
	});

	it('stops speaking at once when accepted while away', () => {
		const view = renderHook(
			({ waiting }) => useQueueInactivityWarning(waiting),
			{ initialProps: { waiting: true } }
		);
		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS);
		sound.stopQueueAlert.mockClear();

		view.rerender({ waiting: false });

		expect(sound.stopQueueAlert).toHaveBeenCalled();
	});

	it('prepares sound as soon as waiting starts, right after the click that started it', () => {
		renderHook(() => useQueueInactivityWarning(true));
		expect(sound.unlockQueueAudio).toHaveBeenCalled();
	});

	it('unlocks sound on the guest’s first touch, as browsers require', () => {
		renderHook(() => useQueueInactivityWarning(true));
		act(() => {
			document.dispatchEvent(new Event('pointerdown'));
		});
		expect(sound.unlockQueueAudio).toHaveBeenCalled();
	});

	it('is told on return that they are active again, after having been inactive', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		expect(view.result.current.backFromInactive).toBe(false);

		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS);
		setHidden(false);
		expect(view.result.current.backFromInactive).toBe(true);

		act(() => view.result.current.dismissBack());
		expect(view.result.current.backFromInactive).toBe(false);
	});

	it('a short look elsewhere needs no "active again"', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS - 1000);
		setHidden(false);
		expect(view.result.current.backFromInactive).toBe(false);
	});
});

describe('the counsellor takes the guest', () => {
	it('announces that the conversation is ready, once', () => {
		const view = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);
		expect(sound.playQueueAlert).not.toHaveBeenCalled();

		view.rerender({ accepted: true });
		expect(sound.playQueueAlert).toHaveBeenCalledTimes(1);
		expect(sound.speakQueueAlert).toHaveBeenCalledWith(
			'liveChat.queue.readySpeech',
			'de-DE'
		);
		expect(document.title).toBe('liveChat.queue.readyTitle');

		view.rerender({ accepted: true });
		expect(sound.playQueueAlert).toHaveBeenCalledTimes(1);
	});

	it('gives the tab its title back once the guest looks', () => {
		const view = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);
		setHidden(true);
		view.rerender({ accepted: true });
		setHidden(false);
		expect(document.title).toBe('Beratung');
	});

	it('says nothing for a chat that was already running on load', () => {
		renderHook(() => useQueueReadyAnnouncement(true));
		expect(sound.playQueueAlert).not.toHaveBeenCalled();
	});
});
