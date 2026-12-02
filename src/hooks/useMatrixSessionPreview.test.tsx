// @vitest-environment oriso-jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { chatTransportService } from '../services/chatTransportService';
import {
	useMatrixSessionEvents,
	useMatrixSessionPreview
} from './useMatrixSessionPreview';

vi.mock('../services/chatTransportService', () => ({
	chatTransportService: {
		getMatrixRoomMessages: vi.fn(),
		onMatrixTimeline: vi.fn(),
		onMatrixInitialSync: vi.fn()
	}
}));

describe('useMatrixSessionPreview', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.mocked(chatTransportService.getMatrixRoomMessages).mockReturnValue(
			[]
		);
		vi.mocked(chatTransportService.onMatrixTimeline).mockReturnValue(
			vi.fn()
		);
		vi.mocked(chatTransportService.onMatrixInitialSync).mockReturnValue(
			vi.fn()
		);
	});

	it('keeps the timeline subscription stable across unrelated rerenders', () => {
		const { rerender } = renderHook(
			({ roomId, unrelated }) => {
				void unrelated;
				return useMatrixSessionPreview(roomId, true);
			},
			{
				initialProps: { roomId: '!room:example.org', unrelated: 1 }
			}
		);

		rerender({ roomId: '!room:example.org', unrelated: 2 });

		expect(chatTransportService.onMatrixTimeline).toHaveBeenCalledTimes(1);
	});

	it('refreshes from decrypted timeline updates and detaches on disable', () => {
		const detach = vi.fn();
		let timelineListener: (() => void) | undefined;
		vi.mocked(chatTransportService.onMatrixTimeline).mockImplementation(
			(_roomId, listener) => {
				timelineListener = listener;
				return detach;
			}
		);
		vi.mocked(chatTransportService.getMatrixRoomMessages)
			.mockReturnValueOnce([])
			.mockReturnValueOnce([
				{
					getType: () => 'm.room.message',
					getContent: () => ({ body: 'decrypted later' })
				} as never
			]);

		const { result, rerender } = renderHook(
			({ enabled }) =>
				useMatrixSessionPreview('!room:example.org', enabled),
			{ initialProps: { enabled: true } }
		);

		expect(result.current).toBeNull();
		act(() => timelineListener?.());
		expect(result.current).toBe('decrypted later');

		rerender({ enabled: false });
		expect(detach).toHaveBeenCalledTimes(1);
		expect(result.current).toBeNull();
	});

	it('loads one event snapshot that callers can reuse for several selectors', () => {
		const events = [{ id: 'main' }, { id: 'thread' }] as never[];
		vi.mocked(chatTransportService.getMatrixRoomMessages).mockReturnValue(
			events
		);

		const { result } = renderHook(() =>
			useMatrixSessionEvents('!room:example.org', true)
		);

		expect(result.current).toBe(events);
		expect(
			chatTransportService.getMatrixRoomMessages
		).toHaveBeenCalledTimes(1);
		expect(chatTransportService.onMatrixTimeline).toHaveBeenCalledTimes(1);
	});

	// Dev, 1 Dec 2026: during the first sync the SDK announces every event of
	// a new room, but stores the room only after the last one. Reading the
	// store on each event returned nothing, and no later event came, so the
	// card stayed empty ("Nachricht verschlüsselt") although the room held a
	// readable message.
	it('reads the room the timeline event belongs to, not the store', () => {
		let timelineListener:
			| ((event: unknown, room: unknown, toStart: boolean) => void)
			| undefined;
		vi.mocked(chatTransportService.onMatrixTimeline).mockImplementation(
			(_roomId, listener) => {
				timelineListener = listener as typeof timelineListener;
				return vi.fn();
			}
		);
		const left = {
			getType: () => 'm.room.message',
			getContent: () => ({ msgtype: 'm.text', body: 'still readable' })
		};
		const unstoredRoom = {
			roomId: '!room:example.org',
			timeline: [{ getType: () => 'm.room.member' }, left]
		};

		const { result } = renderHook(() =>
			useMatrixSessionEvents('!room:example.org', true)
		);
		expect(result.current).toEqual([]);

		act(() => timelineListener?.(left, unstoredRoom, false));

		expect(result.current).toEqual(unstoredRoom.timeline);
	});

	it('reads the room again once the first sync is done', () => {
		let onSynced: (() => boolean | void) | undefined;
		vi.mocked(chatTransportService.onMatrixInitialSync).mockImplementation(
			(callback) => {
				onSynced = callback;
				return vi.fn();
			}
		);
		const events = [{ id: 'after-sync' }] as never[];
		vi.mocked(chatTransportService.getMatrixRoomMessages)
			.mockReturnValueOnce([])
			.mockReturnValue(events);

		const { result } = renderHook(() =>
			useMatrixSessionEvents('!room:example.org', true)
		);
		expect(result.current).toEqual([]);

		act(() => {
			onSynced?.();
		});

		expect(result.current).toBe(events);
	});
});
