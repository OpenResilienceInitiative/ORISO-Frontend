// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stopGroupChat, stopGroupChatConfirmation } from './groupChatStop';
import { stopGroupChatSecurityOverlayItem } from '../sessionMenu/sessionMenuHelpers';
import { takeSelfLeave } from './selfLeaveGuard';

const { apiPutGroupChatMock } = vi.hoisted(() => ({
	apiPutGroupChatMock: vi.fn()
}));

vi.mock('../../api', () => ({
	apiPutGroupChat: apiPutGroupChatMock,
	GROUP_CHAT_API: { STOP: '/stop', LEAVE: '/leave' }
}));

const translate = (key: string) => key;

// Review (Codex, PR #2644): the header menu and the list card stop a group
// through this one transition, so the two cannot drift apart.
describe('stopGroupChatConfirmation', () => {
	it('uses the series copy for a self-help group', () => {
		const item = stopGroupChatConfirmation(
			{ isGroup: true, item: { conversationType: 'SELF_HELP' } } as never,
			translate
		);
		expect(item.copy).toBe('groupChat.stopChat.securityOverlay.copyRepeat');
	});

	it('uses the single copy otherwise and leaves the shared item untouched', () => {
		const before = stopGroupChatSecurityOverlayItem.copy;
		const item = stopGroupChatConfirmation(
			{
				isGroup: true,
				item: { conversationType: 'INTERNAL_GROUP' }
			} as never,
			translate
		);
		expect(item.copy).toBe('groupChat.stopChat.securityOverlay.copySingle');
		expect(item).not.toBe(stopGroupChatSecurityOverlayItem);
		expect(stopGroupChatSecurityOverlayItem.copy).toBe(before);
	});
});

describe('stopGroupChat', () => {
	beforeEach(() => {
		apiPutGroupChatMock.mockReset();
	});

	it('stops the chat and returns the ids to drop from the list', async () => {
		apiPutGroupChatMock.mockResolvedValue(undefined);
		await expect(
			stopGroupChat({ id: 7, matrixRoomId: '!r:x', repetitive: false })
		).resolves.toEqual(['!r:x']);
		expect(apiPutGroupChatMock).toHaveBeenCalledWith(7, '/stop');
	});

	it('keeps a repeating series in the list', async () => {
		apiPutGroupChatMock.mockResolvedValue(undefined);
		await expect(
			stopGroupChat({ id: 7, matrixRoomId: '!r:x', repetitive: true })
		).resolves.toBeNull();
	});

	it('marks the room as a self-leave when asked', async () => {
		apiPutGroupChatMock.mockResolvedValue(undefined);
		await stopGroupChat(
			{ id: 1, matrixRoomId: '!ok:x' },
			{ guardSelfLeave: true }
		);
		expect(takeSelfLeave('!ok:x')).toBe(true);
	});

	it('clears the self-leave mark and rethrows when the stop fails', async () => {
		apiPutGroupChatMock.mockRejectedValue(new Error('stop failed'));
		await expect(
			stopGroupChat(
				{ id: 2, matrixRoomId: '!ko:x' },
				{ guardSelfLeave: true }
			)
		).rejects.toThrow('stop failed');
		expect(takeSelfLeave('!ko:x')).toBe(false);
	});

	it('does not mark the room without the guard', async () => {
		apiPutGroupChatMock.mockResolvedValue(undefined);
		await stopGroupChat({ id: 3, matrixRoomId: '!plain:x' });
		expect(takeSelfLeave('!plain:x')).toBe(false);
	});
});
