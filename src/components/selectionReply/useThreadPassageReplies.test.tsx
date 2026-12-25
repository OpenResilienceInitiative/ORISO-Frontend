// @vitest-environment oriso-jsdom
import { describe, expect, it, vi } from 'vite-plus/test';
import { act, renderHook } from '@testing-library/react';

import { useThreadPassageReplies } from './useThreadPassageReplies';
import type { SelectionAnswer } from './SelectionReplyLayer';

const { sendPassageReplies } = vi.hoisted(() => ({
	sendPassageReplies: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		sendPassageReplies: (...args: unknown[]) => sendPassageReplies(...args)
	}
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({ t: (key: string) => key })
}));

const answer: SelectionAnswer = {
	passage: { eventId: '$t1', author: 'Lena', text: 'im Thread' },
	text: 'Danke',
	voice: null
};

type Props = { matrixRoomId: string | null; openThreadRootId: string | null };

const setup = (initialProps: Props) =>
	renderHook(
		(props: Props) => useThreadPassageReplies({ ...props, canReply: true }),
		{ initialProps }
	);

describe('useThreadPassageReplies', () => {
	it('offers nothing before a thread was opened', () => {
		const { result } = setup({
			matrixRoomId: '!room:oriso',
			openThreadRootId: null
		});
		expect(result.current.enabled).toBe(false);
	});

	it('keeps the answers of a closed thread panel for that thread', async () => {
		sendPassageReplies.mockClear();
		const { result, rerender } = setup({
			matrixRoomId: '!room:oriso',
			openThreadRootId: '$root'
		});
		act(() => result.current.collect(answer));

		// "In Supervision antworten" closes the thread panel.
		rerender({ matrixRoomId: '!room:oriso', openThreadRootId: null });
		expect(result.current.pending).toHaveLength(1);

		await act(() => result.current.sendCollected(''));
		expect(sendPassageReplies).toHaveBeenCalledWith(
			expect.objectContaining({
				matrixRoomId: '!room:oriso',
				threadRootId: '$root'
			})
		);
	});

	it('another conversation drops the last thread as target', () => {
		const { result, rerender } = setup({
			matrixRoomId: '!room:oriso',
			openThreadRootId: '$root'
		});
		act(() => result.current.collect(answer));
		rerender({ matrixRoomId: '!room:oriso', openThreadRootId: null });

		rerender({ matrixRoomId: '!other:oriso', openThreadRootId: null });
		expect(result.current.pending).toHaveLength(0);
		expect(result.current.enabled).toBe(false);
	});

	it('opening another thread makes it the target', async () => {
		sendPassageReplies.mockClear();
		const { result, rerender } = setup({
			matrixRoomId: '!room:oriso',
			openThreadRootId: '$root'
		});
		rerender({ matrixRoomId: '!room:oriso', openThreadRootId: '$other' });
		await act(() => result.current.sendNow(answer));
		expect(sendPassageReplies).toHaveBeenCalledWith(
			expect.objectContaining({ threadRootId: '$other' })
		);
	});
});
