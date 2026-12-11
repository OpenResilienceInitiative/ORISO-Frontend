// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatTransportService } from '../services/chatTransportService';
import { getMatrixClientService } from '../services/matrixClientRegistry';
import { useLoadRoomMembers } from './useLoadRoomMembers';

vi.mock('../services/matrixClientRegistry', () => ({
	getMatrixClientService: vi.fn(() => null)
}));

vi.mock('../services/chatTransportService', () => ({
	chatTransportService: {
		loadMatrixRoomMembers: vi.fn(),
		getMatrixRoom: vi.fn()
	}
}));

const load = vi.mocked(chatTransportService.loadMatrixRoomMembers);
const getRoom = vi.mocked(chatTransportService.getMatrixRoom);
const flush = async (ms: number) => {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(ms);
	});
};

describe('useLoadRoomMembers', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		load.mockResolvedValue([]);
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('does nothing without a room', () => {
		renderHook(() => useLoadRoomMembers(undefined));
		expect(load).not.toHaveBeenCalled();
	});

	it('loads the members once when they arrive (#1998)', async () => {
		getRoom.mockReturnValue({ membersLoaded: () => true } as any);
		renderHook(() => useLoadRoomMembers('!team:dev.example'));
		await flush(20000);
		expect(load).toHaveBeenCalledTimes(1);
		expect(load).toHaveBeenCalledWith('!team:dev.example');
	});

	it('retries until the room reached the sync store, then stops', async () => {
		getRoom.mockReturnValueOnce(null);
		getRoom.mockReturnValue({ membersLoaded: () => true } as any);
		renderHook(() => useLoadRoomMembers('!team:dev.example'));
		await flush(20000);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('reports the full membership as loaded only after the load (#2800)', async () => {
		let loaded = false;
		getRoom.mockImplementation(
			() => ({ membersLoaded: () => loaded }) as any
		);
		load.mockImplementation(async () => {
			loaded = true;
			return [];
		});
		const { result, rerender } = renderHook(
			({ roomId }) => useLoadRoomMembers(roomId),
			{
				initialProps: {
					roomId: '!group:dev.example' as string | undefined
				}
			}
		);
		expect(result.current).toBe('loading');
		await flush(0);
		expect(result.current).toBe('loaded');

		loaded = false;
		rerender({ roomId: '!other:dev.example' });
		expect(result.current).toBe('loading');
		rerender({ roomId: undefined });
		expect(result.current).toBe('idle');
	});

	it('says it gave up once the retries are used up (#2800)', async () => {
		getRoom.mockReturnValue({ membersLoaded: () => false } as any);
		const { result } = renderHook(() =>
			useLoadRoomMembers('!group:dev.example')
		);
		await flush(120000);
		expect(result.current).toBe('failed');
	});

	it('starts over when the Matrix client is replaced (#2800)', async () => {
		let replaceClient: () => void = () => {};
		vi.mocked(getMatrixClientService).mockReturnValue({
			onClientChange: (listener: () => void) => {
				replaceClient = listener;
				return () => {};
			}
		} as any);
		getRoom.mockReturnValue({ membersLoaded: () => true } as any);
		const { result } = renderHook(() =>
			useLoadRoomMembers('!group:dev.example')
		);
		await flush(0);
		expect(result.current).toBe('loaded');
		expect(load).toHaveBeenCalledTimes(1);

		getRoom.mockReturnValue({ membersLoaded: () => false } as any);
		act(() => replaceClient());
		expect(result.current).toBe('loading');
		expect(load).toHaveBeenCalledTimes(2);
		vi.mocked(getMatrixClientService).mockReturnValue(null as any);
	});

	it('gives up after a bound and stops on unmount', async () => {
		getRoom.mockReturnValue(null);
		const { unmount } = renderHook(() =>
			useLoadRoomMembers('!team:dev.example')
		);
		await flush(600);
		const callsBeforeUnmount = load.mock.calls.length;
		unmount();
		await flush(120000);
		expect(load).toHaveBeenCalledTimes(callsBeforeUnmount);

		load.mockClear();
		renderHook(() => useLoadRoomMembers('!team:dev.example'));
		await flush(120000);
		expect(load).toHaveBeenCalledTimes(9);
	});
});
