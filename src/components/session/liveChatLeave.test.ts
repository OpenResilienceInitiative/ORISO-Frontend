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
	leaveRunningLiveChat,
	markLiveChatEnded,
	onRunningLiveChatLeft,
	resetLiveChatLeaveForTests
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

	it('ignores a leave for a chat that was never entered', () => {
		leaveRunningLiveChat(9);
		vi.runAllTimers();
		expect(left).not.toHaveBeenCalled();
	});
});
