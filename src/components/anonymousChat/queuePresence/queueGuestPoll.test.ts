// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

const api = vi.hoisted(() => ({ apiGetAskerSessionList: vi.fn() }));
vi.mock('../../../api/apiGetAskerSessionList', () => api);

const { HIDDEN_CHECK_MS, acceptedWhileAway, startQueueGuestPoll } =
	await import('./queueGuestPoll');

/*
 * Staging demo, Dec 2026: the waiting page's poll is the guest's sign of
 * life, so it pauses while the page is hidden. A counsellor may still take a
 * sleeping guest when nobody awake waits: the guest must learn it at once
 * when back, and the page checks now and then while away, without a sign of
 * life, so the warnings stop.
 */
let hidden = false;
const setHidden = (value: boolean) => {
	hidden = value;
	document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
	vi.useFakeTimers();
	hidden = false;
	Object.defineProperty(document, 'hidden', {
		configurable: true,
		get: () => hidden
	});
});
afterEach(() => {
	vi.useRealTimers();
	api.apiGetAskerSessionList.mockReset();
});

describe('the waiting page poll', () => {
	it('polls right away and every interval while the page is shown', () => {
		const poll = vi.fn();
		const stop = startQueueGuestPoll({
			poll,
			intervalMs: 4000,
			checkWhileAway: vi.fn()
		});
		expect(poll).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(8000);
		expect(poll).toHaveBeenCalledTimes(3);
		stop();
	});

	it('gives no sign of life while hidden, and polls at once when back', () => {
		const poll = vi.fn();
		const stop = startQueueGuestPoll({
			poll,
			intervalMs: 4000,
			checkWhileAway: vi.fn()
		});
		poll.mockClear();
		setHidden(true);
		vi.advanceTimersByTime(60000);
		expect(poll).not.toHaveBeenCalled();

		setHidden(false);
		expect(poll).toHaveBeenCalledTimes(1);
		stop();
	});

	it('checks for an accept now and then while away, and stops when done', () => {
		const checkWhileAway = vi.fn();
		const stop = startQueueGuestPoll({
			poll: vi.fn(),
			intervalMs: 4000,
			checkWhileAway
		});
		vi.advanceTimersByTime(HIDDEN_CHECK_MS);
		expect(checkWhileAway).not.toHaveBeenCalled();

		setHidden(true);
		vi.advanceTimersByTime(HIDDEN_CHECK_MS);
		expect(checkWhileAway).toHaveBeenCalledTimes(1);

		stop();
		vi.advanceTimersByTime(HIDDEN_CHECK_MS * 3);
		setHidden(false);
		expect(checkWhileAway).toHaveBeenCalledTimes(1);
	});
});

describe('was the guest accepted while away', () => {
	it('reads the guest’s own sessions, which give no sign of life', async () => {
		api.apiGetAskerSessionList.mockResolvedValue({
			sessions: [{ session: { id: 7, status: 2 } }]
		});
		await expect(acceptedWhileAway(7)).resolves.toBe(true);
		expect(api.apiGetAskerSessionList).toHaveBeenCalledWith({
			strict: true
		});
	});

	it('is no while still waiting, or when the answer fails', async () => {
		api.apiGetAskerSessionList.mockResolvedValue({
			sessions: [{ session: { id: 7, status: 1 } }]
		});
		await expect(acceptedWhileAway(7)).resolves.toBe(false);
		api.apiGetAskerSessionList.mockRejectedValue(new Error('offline'));
		await expect(acceptedWhileAway(7)).resolves.toBe(false);
	});
});
