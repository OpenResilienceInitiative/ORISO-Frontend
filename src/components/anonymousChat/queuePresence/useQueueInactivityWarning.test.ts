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
import {
	enterPracticeMode,
	exitPracticeMode
} from '../../../practice/practiceMode';

const sound = vi.hoisted(() => ({
	playQueueTone: vi.fn(),
	unlockQueueAudio: vi.fn(),
	setQueueSoundMuted: vi.fn(),
	isQueueSoundMuted: vi.fn(() => false)
}));
vi.mock('./queueAlertSound', async (importOriginal) => ({
	...(await importOriginal<typeof import('./queueAlertSound')>()),
	...sound
}));
const i18nMock = vi.hoisted(() => ({ language: 'de@informal' }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: i18nMock
	})
}));

const {
	ASLEEP_AFTER_MS,
	IDLE_INACTIVE_AFTER_MS,
	IDLE_PING_AFTER_MS,
	LAST_MINUTE_AFTER_MS,
	QUEUE_LEFT_AT_KEY,
	queueIdleSeconds,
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
	localStorage.clear();
});
afterEach(() => {
	cleanup();
	exitPracticeMode();
	Object.values(sound).forEach((mock) => mock.mockReset());
	vi.useRealTimers();
});

describe('a guest waiting in the live-chat queue', () => {
	it('is warned when the page has been in the background for 15 seconds', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);

		vi.advanceTimersByTime(ASLEEP_AFTER_MS - 1);
		expect(sound.playQueueTone).not.toHaveBeenCalled();

		vi.advanceTimersByTime(1);
		expect(sound.playQueueTone).toHaveBeenCalledTimes(1);
		expect(sound.playQueueTone).toHaveBeenCalledWith('notice');
		expect(document.title).toBe('liveChat.queue.inactiveTitle');
	});

	it('is warned again one minute before the place is released', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		advance(LAST_MINUTE_AFTER_MS);
		expect(LAST_MINUTE_AFTER_MS).toBe(14 * 60 * 1000);
		expect(sound.playQueueTone).toHaveBeenCalledTimes(2);
		expect(sound.playQueueTone).toHaveBeenLastCalledWith('urgent');
		expect(document.title).toBe('liveChat.queue.lastMinuteTitle');
		// A hidden tab is not read out; coming back says "back" instead.
		expect(view.result.current.notice).toBeNull();
	});

	it('hears nothing more once back, and the tab title returns', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS);
		setHidden(false);
		expect(document.title).toBe('Beratung');

		// Back on the page, the visible-page clock starts afresh.
		vi.advanceTimersByTime(IDLE_PING_AFTER_MS - 1000);
		expect(sound.playQueueTone).toHaveBeenCalledTimes(1);
	});

	it('a short look elsewhere warns nobody', () => {
		renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(5000);
		setHidden(false);
		vi.advanceTimersByTime(IDLE_PING_AFTER_MS - 1000);
		expect(sound.playQueueTone).not.toHaveBeenCalled();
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
		expect(sound.playQueueTone).not.toHaveBeenCalled();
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
		expect(view.result.current.notice).toBeNull();

		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS);
		setHidden(false);
		expect(view.result.current.notice).toBe('back');

		act(() => view.result.current.dismissNotice());
		expect(view.result.current.notice).toBeNull();
	});

	it('a short look elsewhere needs no "active again"', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		setHidden(true);
		vi.advanceTimersByTime(ASLEEP_AFTER_MS - 1000);
		setHidden(false);
		expect(view.result.current.notice).toBeNull();
	});
});

const touch = (type = 'pointerdown', target: EventTarget = document) =>
	act(() => {
		target.dispatchEvent(new Event(type, { bubbles: true }));
	});
const advance = (ms: number) =>
	act(() => {
		vi.advanceTimersByTime(ms);
	});

/*
 * Staging demo, Dec 2026: a guest who stays on the page but does nothing is
 * asked "Sind Sie noch da?" after 2:30, and is inactive after 3:00 — counted
 * from their last activity, so 12 of the 15 minutes are left. Any touch,
 * key, scroll or zoom keeps them active.
 */
describe('a guest idle on the visible waiting page', () => {
	it('is asked whether they are still there after two and a half minutes', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		expect(IDLE_PING_AFTER_MS).toBe(150 * 1000);

		advance(IDLE_PING_AFTER_MS - 1);
		expect(view.result.current.notice).toBeNull();

		advance(1);
		expect(view.result.current.notice).toBe('ping');
		expect(sound.playQueueTone).toHaveBeenCalledTimes(1);
		expect(sound.playQueueTone).toHaveBeenCalledWith('question');
		expect(document.title).toBe('liveChat.queue.idlePingTitle');
	});

	it('is inactive after three minutes, with 12 of the 15 minutes left', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		expect(IDLE_INACTIVE_AFTER_MS).toBe(180 * 1000);

		advance(IDLE_INACTIVE_AFTER_MS);
		expect(view.result.current.notice).toBe('inactive');
		expect(view.result.current.minutesLeft).toBe(12);
		expect(sound.playQueueTone).toHaveBeenLastCalledWith('notice');
		expect(document.title).toBe('liveChat.queue.inactiveTitle');
	});

	it('hears the last-minute warning 14 minutes after the last activity', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		advance(LAST_MINUTE_AFTER_MS);
		expect(sound.playQueueTone).toHaveBeenLastCalledWith('urgent');
		// Review on #2956: also in words on the page, not by tone alone.
		expect(view.result.current.notice).toBe('lastMinute');
	});

	it.each(['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'])(
		'stays active while they use the page (%s)',
		(type) => {
			const view = renderHook(() => useQueueInactivityWarning(true));
			advance(IDLE_PING_AFTER_MS - 1000);
			touch(type);
			advance(IDLE_PING_AFTER_MS - 1000);
			expect(view.result.current.notice).toBeNull();
			expect(sound.playQueueTone).not.toHaveBeenCalled();
		}
	);

	it('counts scrolling inside the page as activity', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		const panel = document.createElement('div');
		document.body.appendChild(panel);
		advance(IDLE_PING_AFTER_MS - 1000);
		// Scroll events do not bubble.
		act(() => {
			panel.dispatchEvent(new Event('scroll'));
		});
		advance(IDLE_PING_AFTER_MS - 1000);
		expect(view.result.current.notice).toBeNull();
		panel.remove();
	});

	it('keeps reporting the idle time of a waiting page when another one stops', () => {
		renderHook(() => useQueueInactivityWarning(true));
		const other = renderHook(() => useQueueInactivityWarning(true));
		advance(200 * 1000);
		other.unmount();
		expect(queueIdleSeconds()).toBe(200);
	});

	it('counts zooming and scrolling as activity', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		advance(IDLE_PING_AFTER_MS - 1000);
		touch('scroll', window);
		advance(IDLE_PING_AFTER_MS - 1000);
		touch('resize', window);
		advance(IDLE_PING_AFTER_MS - 1000);
		expect(view.result.current.notice).toBeNull();
	});

	it('the question goes away with the next touch, and the clock starts again', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		advance(IDLE_PING_AFTER_MS);
		touch();
		expect(view.result.current.notice).toBeNull();
		expect(document.title).toBe('Beratung');

		advance(IDLE_INACTIVE_AFTER_MS - IDLE_PING_AFTER_MS);
		expect(view.result.current.notice).toBeNull();
	});

	it('is told they are active again when they come back from inactive', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		advance(IDLE_INACTIVE_AFTER_MS);
		touch();
		expect(view.result.current.notice).toBe('back');
	});

	it('tells the waiting page how long the guest has been idle', () => {
		renderHook(() => useQueueInactivityWarning(true));
		advance(200 * 1000);
		expect(queueIdleSeconds()).toBe(200);
		touch();
		expect(queueIdleSeconds()).toBe(0);
	});

	it('is not thrown out by a jump of the computer clock (code review, Dec 2026)', () => {
		renderHook(() => useQueueInactivityWarning(true));
		advance(10 * 1000);
		// NTP correction or a resumed VM: the wall clock leaps 20 minutes.
		vi.setSystemTime(Date.now() + 20 * 60 * 1000);
		expect(queueIdleSeconds()).toBe(10);
	});

	it('reports nothing once the guest is no longer waiting', () => {
		const view = renderHook(
			({ waiting }) => useQueueInactivityWarning(waiting),
			{ initialProps: { waiting: true } }
		);
		view.rerender({ waiting: false });
		expect(queueIdleSeconds()).toBeUndefined();
	});

	it('a touch on the notice itself does not close it before its button is pressed', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		const notice = document.createElement('div');
		notice.setAttribute('data-queue-idle-notice', '');
		document.body.appendChild(notice);
		advance(IDLE_PING_AFTER_MS);
		touch('pointerdown', notice);
		expect(view.result.current.notice).toBe('ping');
		notice.remove();
	});
});

describe('tones only (Frank, 9 Dec 2026)', () => {
	// Speech itself is ruled out where the tones are made (queueAlertSound,
	// orisoTones); here the waiting page asks for a tone at every event.
	it('every reminder and the ready call are tones', () => {
		renderHook(() => useQueueInactivityWarning(true));
		const ready = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);

		advance(LAST_MINUTE_AFTER_MS);
		ready.rerender({ accepted: true });

		expect(sound.playQueueTone.mock.calls.map(([tone]) => tone)).toEqual([
			'question',
			'notice',
			'urgent',
			'ready'
		]);
	});
});

describe('hiding the page while asked whether they are still there', () => {
	it('stops the question and gives the tab its title back', () => {
		renderHook(() => useQueueInactivityWarning(true));
		advance(IDLE_PING_AFTER_MS);
		setHidden(true);
		expect(document.title).toBe('Beratung');
	});
});

describe('sound in the waiting page', () => {
	it('can be switched off from the notice, which counts as being there', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		advance(IDLE_PING_AFTER_MS);

		act(() => view.result.current.toggleMute());

		expect(sound.setQueueSoundMuted).toHaveBeenCalledWith(true);
		expect(view.result.current.muted).toBe(true);
		expect(view.result.current.notice).toBeNull();
	});
});

/*
 * A closed tab (by accident): the sign-in survives for 15 minutes, and on
 * return the guest hears they are active again.
 */
describe('back after closing the tab', () => {
	it('says they are active again when they were away for a while', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		act(() => {
			window.dispatchEvent(new Event('pagehide'));
		});
		view.unmount();
		expect(localStorage.getItem(QUEUE_LEFT_AT_KEY)).not.toBeNull();

		vi.advanceTimersByTime(60 * 1000);
		const back = renderHook(() => useQueueInactivityWarning(true));
		expect(back.result.current.notice).toBe('back');
		expect(localStorage.getItem(QUEUE_LEFT_AT_KEY)).toBeNull();
	});

	it('says nothing after a quick reload', () => {
		const view = renderHook(() => useQueueInactivityWarning(true));
		act(() => {
			window.dispatchEvent(new Event('pagehide'));
		});
		view.unmount();
		vi.advanceTimersByTime(3000);
		const back = renderHook(() => useQueueInactivityWarning(true));
		expect(back.result.current.notice).toBeNull();
	});

	it('keeps the leaving time until the real waiting room opens', () => {
		const leftAt = String(Date.now() - 60 * 1000);
		localStorage.setItem(QUEUE_LEFT_AT_KEY, leftAt);
		const view = renderHook(
			({ waiting }) => useQueueInactivityWarning(waiting),
			{ initialProps: { waiting: false }, reactStrictMode: true }
		);
		expect(view.result.current.notice).toBeNull();
		expect(localStorage.getItem(QUEUE_LEFT_AT_KEY)).toBe(leftAt);

		view.rerender({ waiting: true });
		expect(view.result.current.notice).toBe('back');
		expect(localStorage.getItem(QUEUE_LEFT_AT_KEY)).toBeNull();
	});

	it('leaves real queue state and alerts alone in a practice run', () => {
		const leftAt = String(Date.now() - 60 * 1000);
		localStorage.setItem(QUEUE_LEFT_AT_KEY, leftAt);
		enterPracticeMode({ tourId: 'consultant-walkthrough' });
		const view = renderHook(
			({ accepted }) => {
				const inactivity = useQueueInactivityWarning(!accepted);
				useQueueReadyAnnouncement(accepted);
				return inactivity;
			},
			{ initialProps: { accepted: false } }
		);
		expect(view.result.current.notice).toBeNull();
		expect(queueIdleSeconds()).toBeUndefined();
		expect(sound.isQueueSoundMuted).not.toHaveBeenCalled();
		touch('pagehide', window);
		advance(IDLE_INACTIVE_AFTER_MS);
		act(() => view.result.current.toggleMute());
		view.rerender({ accepted: true });

		expect(localStorage.getItem(QUEUE_LEFT_AT_KEY)).toBe(leftAt);
		expect(document.title).toBe('Beratung');
		expect(sound.playQueueTone).not.toHaveBeenCalled();
		expect(sound.setQueueSoundMuted).not.toHaveBeenCalled();
	});

	it('says nothing once the place has run out', () => {
		localStorage.setItem(
			QUEUE_LEFT_AT_KEY,
			String(Date.now() - 16 * 60 * 1000)
		);
		const back = renderHook(() => useQueueInactivityWarning(true));
		expect(back.result.current.notice).toBeNull();
	});
});

describe('the counsellor takes the guest', () => {
	it('announces that the conversation is ready, once', () => {
		const view = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);
		expect(sound.playQueueTone).not.toHaveBeenCalled();

		view.rerender({ accepted: true });
		expect(sound.playQueueTone).toHaveBeenCalledTimes(1);
		expect(sound.playQueueTone).toHaveBeenCalledWith('ready', {
			evenWhenMuted: true
		});
		expect(document.title).toBe('liveChat.queue.readyTitle');

		view.rerender({ accepted: true });
		expect(sound.playQueueTone).toHaveBeenCalledTimes(1);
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

	it('gives the title back when the chat ends before the guest looks', () => {
		const view = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);
		setHidden(true);
		view.rerender({ accepted: true });
		expect(document.title).toBe('liveChat.queue.readyTitle');
		view.rerender({ accepted: false });
		expect(document.title).toBe('Beratung');
	});

	it('still announces it when the guest switched the reminders off', () => {
		const view = renderHook(
			({ accepted }) => useQueueReadyAnnouncement(accepted),
			{ initialProps: { accepted: false } }
		);
		view.rerender({ accepted: true });
		expect(sound.playQueueTone).toHaveBeenCalledWith('ready', {
			evenWhenMuted: true
		});
	});

	it('says nothing for a chat that was already running on load', () => {
		renderHook(() => useQueueReadyAnnouncement(true));
		expect(sound.playQueueTone).not.toHaveBeenCalled();
	});
});
