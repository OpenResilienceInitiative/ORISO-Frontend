// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { focusKnockConversation } from './knockConversationFocus';

const knock = { sessionId: 9, matrixRoomId: '!room:oriso' };

describe('focusKnockConversation (Codex review, 9 Dec 2026)', () => {
	it('in the knock’s own conversation: focuses the composer at once', () => {
		const navigate = vi.fn();
		const focus = vi.fn(() => true);
		focusKnockConversation({
			pathname: '/sessions/user/view/!room:oriso/9',
			knock,
			navigate,
			focus
		});
		expect(navigate).not.toHaveBeenCalled();
		expect(focus).toHaveBeenCalledTimes(1);
	});

	it('in another conversation: opens the knock’s conversation first, never the other composer', () => {
		vi.useFakeTimers();
		try {
			const navigate = vi.fn();
			const focus = vi.fn(() => true);
			focusKnockConversation({
				pathname: '/sessions/user/view/!other:oriso/12',
				knock,
				navigate,
				focus
			});
			expect(navigate).toHaveBeenCalledWith(
				'/sessions/user/view/!room:oriso/9'
			);
			expect(focus).not.toHaveBeenCalled();
			vi.advanceTimersByTime(150);
			expect(focus).toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it('without the room to open: focuses nothing rather than the wrong conversation', () => {
		const navigate = vi.fn();
		const focus = vi.fn(() => true);
		focusKnockConversation({
			pathname: '/sessions/user/view/!other:oriso/12',
			knock: { sessionId: 9, matrixRoomId: null },
			navigate,
			focus
		});
		expect(navigate).not.toHaveBeenCalled();
		expect(focus).not.toHaveBeenCalled();
	});
});
