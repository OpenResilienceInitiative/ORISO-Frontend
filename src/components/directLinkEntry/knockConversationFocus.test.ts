// @vitest-environment oriso-jsdom
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	focusKnockConversation,
	isKnockConversationPath
} from './knockConversationFocus';

const knock = { sessionId: 9, matrixRoomId: '!room:oriso' };
const OWN = '/sessions/user/view/!room:oriso/9';

afterEach(() => vi.useRealTimers());

describe('isKnockConversationPath (review, 9 Dec 2026)', () => {
	it('matches the knock’s own room and session exactly', () => {
		expect(isKnockConversationPath(OWN, knock)).toBe(true);
		expect(
			isKnockConversationPath(encodeURI(OWN) + '/groupChatInfo', knock)
		).toBe(true);
	});

	it('does not match another conversation that merely contains the number', () => {
		expect(
			isKnockConversationPath('/sessions/user/view/chat/9', knock)
		).toBe(false);
		expect(isKnockConversationPath('/sessions/user/view/9/12', knock)).toBe(
			false
		);
		expect(
			isKnockConversationPath('/sessions/user/view/!other:oriso/9', knock)
		).toBe(false);
	});
});

describe('focusKnockConversation (Codex review, 9 Dec 2026)', () => {
	it('in the knock’s own conversation: focuses at once and says whether it did', () => {
		const navigate = vi.fn();
		const result = focusKnockConversation({
			currentPath: () => OWN,
			knock,
			navigate,
			focus: () => false
		});
		expect(navigate).not.toHaveBeenCalled();
		expect(result.focused).toBe(false);
	});

	it('in another conversation: opens the knock’s conversation, focuses only once it is open', () => {
		vi.useFakeTimers();
		let path = '/sessions/user/view/!other:oriso/12';
		const navigate = vi.fn((to: string) => {
			// The route changes a moment later.
			window.setTimeout(() => {
				path = to;
			}, 250);
		});
		const focus = vi.fn(() => true);
		const result = focusKnockConversation({
			currentPath: () => path,
			knock,
			navigate,
			focus
		});
		expect(navigate).toHaveBeenCalledWith(OWN);
		expect(result.focused).toBe(false);
		vi.advanceTimersByTime(200);
		// Still the other conversation: its composer is never focused.
		expect(focus).not.toHaveBeenCalled();
		vi.advanceTimersByTime(200);
		expect(focus).toHaveBeenCalledTimes(1);
	});

	it('cancelled (navigation away, unmount): no late focus anywhere', () => {
		vi.useFakeTimers();
		let path = '/sessions/user/view/!other:oriso/12';
		const focus = vi.fn(() => true);
		const result = focusKnockConversation({
			currentPath: () => path,
			knock,
			navigate: (to) => {
				path = to;
			},
			focus
		});
		result.cancel();
		vi.advanceTimersByTime(3000);
		expect(focus).not.toHaveBeenCalled();
	});

	it('without the room to open: focuses nothing rather than the wrong conversation', () => {
		const navigate = vi.fn();
		const focus = vi.fn(() => true);
		const result = focusKnockConversation({
			currentPath: () => '/sessions/user/view/!other:oriso/12',
			knock: { sessionId: 9, matrixRoomId: null },
			navigate,
			focus
		});
		expect(navigate).not.toHaveBeenCalled();
		expect(focus).not.toHaveBeenCalled();
		expect(result.focused).toBe(false);
	});
});
