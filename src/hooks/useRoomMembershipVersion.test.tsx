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
		has: (name: string) => (listeners.get(name)?.size ?? 0) > 0,
		emitMembership: (roomId: string, membership = 'join') =>
			listeners
				.get(RoomMemberEvent.Membership)
				?.forEach((fn) => fn({}, { roomId, membership }, 'invite'))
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

		act(() => client.emitMembership('!other:example.org'));
		expect(result.current).toBe(initial);

		act(() => client.emitMembership('!group:example.org'));
		const afterJoin = result.current;
		expect(afterJoin).not.toBe(initial);

		act(() => client.emitMembership('!group:example.org', 'leave'));
		expect(result.current).not.toBe(afterJoin);
	});

	it('ignores member state that is not a membership change (names, back-pagination)', () => {
		const client = fakeClient();
		const { service } = fakeService(client);
		renderHook(() =>
			useRoomMembershipVersion(service as any, '!group:example.org')
		);
		expect(client.has(RoomMemberEvent.Membership)).toBe(true);
		expect(client.has(RoomStateEvent.Members)).toBe(false);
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
		act(() => second.emitMembership('!group:example.org'));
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
