// @vitest-environment oriso-jsdom
/**
 * Unread axis (#1147) — reactivity for the client-side unread derivation.
 *
 * `useUnreadVersion` bumps whenever the Matrix client reports a change that
 * can flip a room between read and unread (a room's notification count,
 * receipts), so list consumers re-run `isChatItemUnread` without polling the
 * backend.
 */

import React from 'react';
import { EventEmitter } from 'node:events';
import {
	act,
	cleanup,
	render,
	screen,
	renderHook
} from '@testing-library/react';
import { ClientEvent, RoomEvent } from 'matrix-js-sdk';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { setMatrixClientServiceRef } from '../services/matrixClientRegistry';
import { useUnreadVersion } from './useUnreadVersion';
import { getRoomUnreadCount } from '../utils/sessionUnread';

type Listener = (...args: unknown[]) => void;

/** A room as the SDK keeps it: its own emitter and notification count. */
const buildFakeRoom = (roomId: string, { callRoom = false } = {}) => {
	const room = Object.assign(new EventEmitter(), {
		roomId,
		unread: 0,
		getUnreadNotificationCount: () => room.unread,
		currentState: {
			getStateEvents: (type: string) =>
				callRoom && type === 'org.oriso.call.binding' ? {} : null
		},
		/** What `setUnreadNotificationCount` does: store, then always emit. */
		setUnread: (count: number) => {
			room.unread = count;
			room.emit(RoomEvent.UnreadNotifications);
		}
	});
	return room;
};

const buildFakeClient = (rooms: ReturnType<typeof buildFakeRoom>[] = []) => {
	const listeners = new Map<string, Set<Listener>>();
	const known = [...rooms];
	const client = {
		on: (event: string, cb: Listener) => {
			if (!listeners.has(event)) {
				listeners.set(event, new Set());
			}
			listeners.get(event)!.add(cb);
		},
		removeListener: (event: string, cb: Listener) => {
			listeners.get(event)?.delete(cb);
		},
		emit: (event: string, ...args: unknown[]) => {
			listeners.get(event)?.forEach((cb) => cb(...args));
		},
		listenerCount: (event: string) => listeners.get(event)?.size ?? 0,
		getRooms: () => known,
		/** The SDK stores a room it learns about, then announces it. */
		addRoom: (room: ReturnType<typeof buildFakeRoom>) => {
			known.push(room);
			client.emit(ClientEvent.Room, room);
		}
	};
	return client;
};

describe('useUnreadVersion', () => {
	afterEach(() => {
		cleanup();
		setMatrixClientServiceRef(null);
	});

	// matrix-js-sdk 38.4 does not forward `Room.UnreadNotifications` to the
	// client. In an encrypted room the count rises only once a message is
	// decrypted, and that moment reaches the list only through the room.
	it('bumps when a room raises its unread count, as after a message is decrypted', () => {
		const room = buildFakeRoom('!chat:x');
		const client = buildFakeClient([room]);
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		act(() => {
			room.setUnread(1);
		});

		expect(result.current).not.toBe(initial);
	});

	// The SDK sets the counts of every room in a sync batch, changed or not.
	it('ignores a count event that leaves the count unchanged', () => {
		const room = buildFakeRoom('!chat:x');
		room.unread = 2;
		const client = buildFakeClient([room]);
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		act(() => {
			room.setUnread(2);
		});
		expect(result.current).toBe(initial);

		act(() => {
			room.setUnread(0);
		});
		expect(result.current).not.toBe(initial);
	});

	it('watches a room the client learns about later', () => {
		const client = buildFakeClient();
		setMatrixClientServiceRef({ getClient: () => client } as any);
		const { result } = renderHook(() => useUnreadVersion());
		const later = buildFakeRoom('!later:x');

		act(() => {
			client.addRoom(later);
		});
		const beforeMessage = result.current;
		act(() => {
			later.setUnread(1);
		});

		expect(result.current).not.toBe(beforeMessage);
	});

	it('stops watching a room the client deletes', () => {
		const room = buildFakeRoom('!gone:x');
		const client = buildFakeClient([room]);
		setMatrixClientServiceRef({ getClient: () => client } as any);
		renderHook(() => useUnreadVersion());
		expect(room.listenerCount(RoomEvent.UnreadNotifications)).toBe(1);

		act(() => {
			client.emit(ClientEvent.DeleteRoom, '!gone:x');
		});

		expect(room.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
	});

	it('ignores count changes of a dedicated call room', () => {
		const callRoom = buildFakeRoom('!call:x', { callRoom: true });
		const client = buildFakeClient([callRoom]);
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		act(() => {
			callRoom.setUnread(3);
		});

		expect(result.current).toBe(initial);
	});

	it('bumps when a read receipt arrives (own or another device)', () => {
		const client = buildFakeClient();
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		act(() => {
			client.emit(RoomEvent.Receipt);
		});

		expect(result.current).not.toBe(initial);
	});

	// #2860: a call room's receipts arrive in bursts while people join a call;
	// they cannot change a session card and must not re-render the list.
	it('ignores read receipts of a dedicated call room', () => {
		const client = buildFakeClient();
		setMatrixClientServiceRef({ getClient: () => client } as any);
		const callRoom = buildFakeRoom('!call:x', { callRoom: true });
		const chatRoom = buildFakeRoom('!chat:x');

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		// As the client delivers it: the room emits `(event, room)` and the
		// re-emitter appends the room.
		act(() => {
			client.emit(RoomEvent.Receipt, {}, callRoom, callRoom);
		});
		expect(result.current).toBe(initial);

		act(() => {
			client.emit(RoomEvent.Receipt, {}, chatRoom, chatRoom);
		});
		expect(result.current).not.toBe(initial);
	});

	// Every session card reads the version; one listener per card and room
	// would grow with cards × rooms.
	it('shares one set of listeners between all consumers', () => {
		const room = buildFakeRoom('!chat:x');
		const client = buildFakeClient([room]);
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const first = renderHook(() => useUnreadVersion());
		const second = renderHook(() => useUnreadVersion());
		expect(client.listenerCount(RoomEvent.Receipt)).toBe(1);
		expect(room.listenerCount(RoomEvent.UnreadNotifications)).toBe(1);

		act(() => {
			room.setUnread(1);
		});
		expect(first.result.current).toBe(second.result.current);

		first.unmount();
		expect(client.listenerCount(RoomEvent.Receipt)).toBe(1);
		second.unmount();
		expect(client.listenerCount(RoomEvent.Receipt)).toBe(0);
	});

	it('unsubscribes from the client and its rooms on unmount', () => {
		const room = buildFakeRoom('!chat:x');
		const client = buildFakeClient([room]);
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { unmount } = renderHook(() => useUnreadVersion());
		expect(client.listenerCount(RoomEvent.Receipt)).toBe(1);
		expect(client.listenerCount(ClientEvent.Room)).toBe(1);

		unmount();

		expect(client.listenerCount(RoomEvent.Receipt)).toBe(0);
		expect(client.listenerCount(ClientEvent.Room)).toBe(0);
		expect(client.listenerCount(ClientEvent.DeleteRoom)).toBe(0);
		expect(room.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
	});

	it('updates the mounted Conversations unread count after the same service replaces its Matrix client', () => {
		const firstRoom = buildFakeRoom('!live:oriso');
		const first = buildFakeClient([firstRoom]);
		const replacementRoom = buildFakeRoom('!live:oriso');
		const replacement = buildFakeClient([replacementRoom]);
		const recoveredRoom = buildFakeRoom('!live:oriso');
		recoveredRoom.unread = 6;
		const recovered = buildFakeClient([recoveredRoom]);
		const roomOf = new Map<unknown, ReturnType<typeof buildFakeRoom>>([
			[first, firstRoom],
			[replacement, replacementRoom],
			[recovered, recoveredRoom]
		]);
		let client: ReturnType<typeof buildFakeClient> | null = first;
		const clientChanges = new Set<Listener>();
		setMatrixClientServiceRef({
			getClient: () => client,
			getRoom: () => roomOf.get(client) ?? null,
			onClientChange: (listener: Listener) => {
				clientChanges.add(listener);
				return () => clientChanges.delete(listener);
			}
		} as any);
		const ConversationsUnread = () => {
			useUnreadVersion();
			return (
				<output aria-label="Unread messages">
					{getRoomUnreadCount('!live:oriso')}
				</output>
			);
		};
		const { unmount } = render(<ConversationsUnread />);
		expect(screen.getByLabelText('Unread messages').textContent).toBe('0');
		act(() => {
			client = replacement;
			replacementRoom.unread = 3;
			clientChanges.forEach((listener) => listener(replacement));
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('3');
		act(() => {
			firstRoom.setUnread(4);
			first.emit(RoomEvent.Receipt);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('3');
		expect(firstRoom.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
		expect(first.listenerCount(RoomEvent.Receipt)).toBe(0);
		act(() => {
			replacementRoom.setUnread(2);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('2');
		act(() => {
			replacementRoom.unread = 0;
			replacement.emit(RoomEvent.Receipt);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('0');
		act(() => {
			client = null;
			clientChanges.forEach((listener) => listener(null));
		});
		expect(
			replacementRoom.listenerCount(RoomEvent.UnreadNotifications)
		).toBe(0);
		expect(replacement.listenerCount(RoomEvent.Receipt)).toBe(0);
		act(() => {
			client = recovered;
			clientChanges.forEach((listener) => listener(recovered));
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('6');
		unmount();
		expect(recovered.listenerCount(RoomEvent.Receipt)).toBe(0);
		expect(recoveredRoom.listenerCount(RoomEvent.UnreadNotifications)).toBe(
			0
		);
		expect(clientChanges.size).toBe(0);
	});

	it('stays inert without a Matrix client', () => {
		setMatrixClientServiceRef(null);

		const { result } = renderHook(() => useUnreadVersion());

		expect(result.current).toBe(0);
	});
});
