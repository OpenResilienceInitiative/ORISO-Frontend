// @vitest-environment oriso-jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { RoomMemberEvent, RoomStateEvent } from 'matrix-js-sdk';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { useRoomMembershipVersion } from './useRoomMembershipVersion';

afterEach(cleanup);

const fakeClient = () => {
	const listeners = new Map<string, Set<(...args: any[]) => void>>();
	return {
		on: vi.fn((name: string, listener: (...args: any[]) => void) => {
			if (!listeners.has(name)) listeners.set(name, new Set());
			listeners.get(name)!.add(listener);
		}),
		off: vi.fn((name: string, listener: (...args: any[]) => void) =>
			listeners.get(name)?.delete(listener)
		),
		count: () =>
			Array.from(listeners.values()).reduce(
				(total, set) => total + set.size,
				0
			),
		emitMembers: (roomId: string) =>
			listeners
				.get(RoomStateEvent.Members)
				?.forEach((fn) => fn({}, { roomId }, { roomId })),
		emitMembership: (roomId: string) =>
			listeners
				.get(RoomMemberEvent.Membership)
				?.forEach((fn) => fn({}, { roomId }, 'invite'))
	};
};

const fakeService = (client: ReturnType<typeof fakeClient> | null) => {
	let change: (next: any) => void = () => {};
	const unsubscribe = vi.fn();
	return {
		service: {
			getClient: () => client,
			onClientChange: (listener: typeof change) => {
				change = listener;
				return unsubscribe;
			}
		},
		replace: (next: any) => change(next),
		unsubscribe
	};
};

describe('useRoomMembershipVersion (#2800)', () => {
	it('changes when somebody joins or leaves the room, and only for that room', () => {
		const client = fakeClient();
		const { service } = fakeService(client);
		const { result } = renderHook(() =>
			useRoomMembershipVersion(service as any, '!group:example.org')
		);
		const initial = result.current;

		act(() => client.emitMembers('!other:example.org'));
		expect(result.current).toBe(initial);

		act(() => client.emitMembers('!group:example.org'));
		const afterJoin = result.current;
		expect(afterJoin).not.toBe(initial);

		act(() => client.emitMembership('!group:example.org'));
		expect(result.current).not.toBe(afterJoin);
	});

	it('follows a replaced Matrix client and detaches on unmount', () => {
		const first = fakeClient();
		const second = fakeClient();
		const { service, replace, unsubscribe } = fakeService(first);
		const { result, unmount } = renderHook(() =>
			useRoomMembershipVersion(service as any, '!group:example.org')
		);
		act(() => replace(second));
		expect(first.count()).toBe(0);
		const before = result.current;
		act(() => second.emitMembers('!group:example.org'));
		expect(result.current).not.toBe(before);

		unmount();
		expect(second.count()).toBe(0);
		expect(unsubscribe).toHaveBeenCalled();
	});

	it('stays inert without a room or a client', () => {
		const client = fakeClient();
		const { service } = fakeService(client);
		renderHook(() => useRoomMembershipVersion(service as any, null));
		expect(client.on).not.toHaveBeenCalled();
		const { result } = renderHook(() =>
			useRoomMembershipVersion(null, '!group:example.org')
		);
		expect(result.current).toBe(0);
	});
});
