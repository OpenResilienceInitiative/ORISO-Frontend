// @vitest-environment oriso-jsdom
/**
 * Unread axis (#1147) — reactivity for the client-side unread derivation.
 *
 * `useUnreadVersion` bumps whenever the Matrix client reports a change that
 * can flip a room between read and unread (notification counts, receipts),
 * so list consumers re-run `isChatItemUnread` without polling the backend.
 */

import React from 'react';
import {
	act,
	cleanup,
	render,
	screen,
	renderHook
} from '@testing-library/react';
import { RoomEvent } from 'matrix-js-sdk';
import { afterEach, describe, expect, it } from 'vite-plus/test';
import { setMatrixClientServiceRef } from '../services/matrixClientRegistry';
import { useUnreadVersion } from './useUnreadVersion';
import { getRoomUnreadCount } from '../utils/sessionUnread';

type Listener = (...args: unknown[]) => void;

const buildFakeClient = () => {
	const listeners = new Map<string, Set<Listener>>();
	return {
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
		listenerCount: (event: string) => listeners.get(event)?.size ?? 0
	};
};

describe('useUnreadVersion', () => {
	afterEach(() => {
		cleanup();
		setMatrixClientServiceRef(null);
	});

	it('bumps when the Matrix client reports changed unread notifications', () => {
		const client = buildFakeClient();
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { result } = renderHook(() => useUnreadVersion());
		const initial = result.current;

		act(() => {
			client.emit(RoomEvent.UnreadNotifications);
		});

		expect(result.current).not.toBe(initial);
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
		const callRoom = {
			roomId: '!call:x',
			currentState: {
				getStateEvents: (type: string) =>
					type === 'org.oriso.call.binding' ? {} : null
			}
		};
		const chatRoom = {
			roomId: '!chat:x',
			currentState: { getStateEvents: () => null }
		};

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

	it('unsubscribes from the client on unmount', () => {
		const client = buildFakeClient();
		setMatrixClientServiceRef({ getClient: () => client } as any);

		const { unmount } = renderHook(() => useUnreadVersion());
		expect(client.listenerCount(RoomEvent.UnreadNotifications)).toBe(1);

		unmount();

		expect(client.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
		expect(client.listenerCount(RoomEvent.Receipt)).toBe(0);
	});

	it('updates the mounted Conversations unread count after the same service replaces its Matrix client', () => {
		const first = buildFakeClient();
		const replacement = buildFakeClient();
		let client: ReturnType<typeof buildFakeClient> | null = first;
		let unread = 0;
		const clientChanges = new Set<Listener>();
		setMatrixClientServiceRef({
			getClient: () => client,
			getRoom: () =>
				client ? { getUnreadNotificationCount: () => unread } : null,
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
			unread = 3;
			clientChanges.forEach((listener) => listener(replacement));
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('3');
		act(() => {
			unread = 4;
			first.emit(RoomEvent.UnreadNotifications);
			first.emit(RoomEvent.Receipt);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('3');
		act(() => {
			unread = 2;
			replacement.emit(RoomEvent.UnreadNotifications);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('2');
		expect(first.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
		expect(first.listenerCount(RoomEvent.Receipt)).toBe(0);
		act(() => {
			unread = 0;
			replacement.emit(RoomEvent.Receipt);
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('0');
		act(() => {
			client = null;
			clientChanges.forEach((listener) => listener(null));
		});
		expect(replacement.listenerCount(RoomEvent.UnreadNotifications)).toBe(
			0
		);
		expect(replacement.listenerCount(RoomEvent.Receipt)).toBe(0);
		const recovered = buildFakeClient();
		act(() => {
			client = recovered;
			unread = 6;
			clientChanges.forEach((listener) => listener(recovered));
		});
		expect(screen.getByLabelText('Unread messages').textContent).toBe('6');
		unmount();
		expect(recovered.listenerCount(RoomEvent.UnreadNotifications)).toBe(0);
		expect(recovered.listenerCount(RoomEvent.Receipt)).toBe(0);
		expect(replacement.listenerCount(RoomEvent.UnreadNotifications)).toBe(
			0
		);
		expect(replacement.listenerCount(RoomEvent.Receipt)).toBe(0);
		expect(clientChanges.size).toBe(0);
	});

	it('stays inert without a Matrix client', () => {
		setMatrixClientServiceRef(null);

		const { result } = renderHook(() => useUnreadVersion());

		expect(result.current).toBe(0);
	});
});
