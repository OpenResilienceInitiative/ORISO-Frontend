// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	enterRunningLiveChat,
	forgetEndedLiveChatLeaves,
	leaveRunningLiveChat,
	markLiveChatEnded,
	onRunningLiveChatLeft,
	resetLiveChatLeaveForTests,
	settleHeldLiveChatLeaves
} from './liveChatLeave';

describe('leaving a running live chat', () => {
	let left: ReturnType<typeof vi.fn>;
	let unsubscribe: () => void;

	beforeEach(() => {
		vi.useFakeTimers();
		left = vi.fn();
		unsubscribe = onRunningLiveChatLeft(left);
	});
	afterEach(() => {
		unsubscribe();
		resetLiveChatLeaveForTests();
		vi.useRealTimers();
	});

	it('reports the chat the counsellor walked away from', () => {
		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		leaveRunningLiveChat(7);
		vi.runAllTimers();
		expect(left).toHaveBeenCalledWith({ sessionId: 7, name: 'Fuchs' });
	});

	it('stays quiet when the same chat is shown again at once (a re-render)', () => {
		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		leaveRunningLiveChat(7);
		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		vi.runAllTimers();
		expect(left).not.toHaveBeenCalled();
	});

	it('stays quiet for a chat that was ended', () => {
		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		leaveRunningLiveChat(7);
		markLiveChatEnded(7);
		vi.runAllTimers();
		expect(left).not.toHaveBeenCalled();

		// Ended first, then left: also quiet.
		enterRunningLiveChat({ sessionId: 8, name: 'Igel' });
		markLiveChatEnded(8);
		leaveRunningLiveChat(8);
		vi.runAllTimers();
		expect(left).not.toHaveBeenCalled();
	});

	it('reports a chat once per leave, and again after coming back', () => {
		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		leaveRunningLiveChat(7);
		leaveRunningLiveChat(7);
		vi.runAllTimers();
		expect(left).toHaveBeenCalledTimes(1);

		enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
		leaveRunningLiveChat(7);
		vi.runAllTimers();
		expect(left).toHaveBeenCalledTimes(2);
	});

	describe('while the address still shows the chat (#3106)', () => {
		const goTo = (path: string) =>
			window.history.replaceState(null, '', path);
		beforeEach(() => {
			goTo('/sessions/consultant/sessionView/!room:oriso.test/7');
			enterRunningLiveChat({
				sessionId: 7,
				name: 'Fuchs'
			});
			leaveRunningLiveChat(7);
			vi.runAllTimers();
		});
		afterEach(() => goTo('/'));

		it.each([
			'/sessions/consultant/sessionView/!other:oriso.test/77',
			'/sessions/consultant/sessionView/session/8',
			'/sessions/consultant/sessionPreview',
			'/sessions/consultant/sessionView'
		])('stays quiet when moving on to %s (#3039)', (path) => {
			goTo(path);
			settleHeldLiveChatLeaves();
			expect(left).not.toHaveBeenCalled();
			// Leaving the conversations from there still asks, once.
			goTo('/termine');
			settleHeldLiveChatLeaves();
			settleHeldLiveChatLeaves();
			expect(left).toHaveBeenCalledTimes(1);
		});

		it.each([false, true])(
			'asks only about the last of several chats (from it: %s)',
			(straightFromIt) => {
				goTo('/sessions/consultant/sessionView/!r8:oriso.test/8');
				enterRunningLiveChat({ sessionId: 8, name: 'Igel' });
				if (!straightFromIt) {
					leaveRunningLiveChat(8);
					goTo('/sessions/consultant/sessionView');
					vi.runAllTimers();
				}
				goTo('/termine');
				if (straightFromIt) leaveRunningLiveChat(8);
				settleHeldLiveChatLeaves();
				vi.runAllTimers();
				settleHeldLiveChatLeaves();
				expect(left.mock.calls).toEqual([
					[{ sessionId: 8, name: 'Igel' }]
				]);
			}
		);

		it('stays quiet for a chat the server no longer lists as running', () => {
			forgetEndedLiveChatLeaves([7]);
			forgetEndedLiveChatLeaves([]);
			goTo('/termine');
			settleHeldLiveChatLeaves();
			expect(left).not.toHaveBeenCalled();
		});

		it('stays quiet, however long the conversation takes to reload', () => {
			settleHeldLiveChatLeaves();
			expect(left).not.toHaveBeenCalled();
			enterRunningLiveChat({ sessionId: 7, name: 'Fuchs' });
			goTo('/sessions/consultant/sessionPreview');
			settleHeldLiveChatLeaves();
			expect(left, 'the header is back').not.toHaveBeenCalled();
		});

		it('asks once when the counsellor goes elsewhere before it is back', () => {
			goTo('/termine');
			settleHeldLiveChatLeaves();
			settleHeldLiveChatLeaves();
			expect(left).toHaveBeenCalledTimes(1);
			expect(left).toHaveBeenCalledWith(
				expect.objectContaining({ sessionId: 7, name: 'Fuchs' })
			);
		});

		it('stays quiet when the chat ended meanwhile', () => {
			markLiveChatEnded(7);
			goTo('/termine');
			settleHeldLiveChatLeaves();
			expect(left).not.toHaveBeenCalled();
		});
	});

	it('ignores a leave for a chat that was never entered', () => {
		leaveRunningLiveChat(9);
		vi.runAllTimers();
		expect(left).not.toHaveBeenCalled();
	});
});
