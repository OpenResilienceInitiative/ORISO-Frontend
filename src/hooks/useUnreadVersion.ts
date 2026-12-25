/**
 * Unread axis (#1147) — reactivity for the client-side unread derivation.
 *
 * Returns a version counter that bumps whenever the Matrix client reports a
 * change that can flip a room between read and unread: a room's unread
 * notification count and read receipts. Consumers include the returned value
 * in their memo/effect dependencies so `isChatItemUnread` (utils/sessionUnread)
 * is re-evaluated without polling the backend, whose `messagesRead` field is a
 * hard-coded constant.
 */

import { useCallback, useContext, useSyncExternalStore } from 'react';
import { ClientEvent, RoomEvent } from 'matrix-js-sdk';
import type { MatrixClient, MatrixEvent, Room } from 'matrix-js-sdk';
import { MatrixClientContext } from '../globalState/context/MatrixClientContext';
import { getMatrixClientService } from '../services/matrixClientRegistry';
import type { MatrixClientService } from '../services/matrixClientService';
import { isCallRoom } from '../services/callRoom';

type UnreadClientService = Pick<MatrixClientService, 'getClient'> &
	Partial<Pick<MatrixClientService, 'onClientChange'>>;

type UnreadStore = {
	subscribe: (onChange: () => void) => () => void;
	getVersion: () => number;
};

/**
 * One subscription per client service, shared by every consumer: each
 * session card reads the version, and a listener per card and room would
 * grow with cards × rooms.
 */
const createUnreadStore = (service: UnreadClientService): UnreadStore => {
	let version = 0;
	const consumers = new Set<() => void>();
	let client: MatrixClient | null = null;
	let unsubscribeService: (() => void) | undefined;
	const watchedRooms = new Map<Room, () => void>();
	const lastCounts = new Map<Room, number>();

	const bump = () => {
		version += 1;
		consumers.forEach((onChange) => onChange());
	};

	// A room emits a receipt as `(event, room)` and the client's re-emitter
	// appends the room once more. A call room is never a session card, so its
	// receipts cannot change one; they arrive in bursts while people join a
	// call and re-rendered the whole list each time (B8, #2860).
	const onReceipt = (_event: MatrixEvent, room?: Room) => {
		if (!isCallRoom(room)) bump();
	};

	// matrix-js-sdk 38.4 does not forward `Room.UnreadNotifications` to the
	// client (the re-emit list in its sync.ts), so the count is watched per
	// room. In an encrypted room the SDK raises it only once a message is
	// decrypted, and nothing else announces that moment: the card stayed
	// "read" although the message was in it. The room emits on every sync
	// even when nothing changed, so only a changed count bumps.
	const watchRoom = (room: Room) => {
		if (watchedRooms.has(room)) return;
		const onCounts = () => {
			const count = room.getUnreadNotificationCount();
			if (lastCounts.get(room) === count) return;
			lastCounts.set(room, count);
			if (!isCallRoom(room)) bump();
		};
		lastCounts.set(room, room.getUnreadNotificationCount());
		room.on(RoomEvent.UnreadNotifications, onCounts);
		watchedRooms.set(room, onCounts);
	};

	const unwatchRoomId = (roomId: string) => {
		watchedRooms.forEach((onCounts, room) => {
			if (room.roomId !== roomId) return;
			room.off(RoomEvent.UnreadNotifications, onCounts);
			watchedRooms.delete(room);
			lastCounts.delete(room);
		});
	};

	const detachClient = () => {
		client?.removeListener(RoomEvent.Receipt, onReceipt);
		client?.removeListener(ClientEvent.Room, watchRoom);
		client?.removeListener(ClientEvent.DeleteRoom, unwatchRoomId);
		watchedRooms.forEach((onCounts, room) =>
			room.off(RoomEvent.UnreadNotifications, onCounts)
		);
		watchedRooms.clear();
		lastCounts.clear();
	};

	const bindCurrentClient = () => {
		const next = service.getClient?.() ?? null;
		if (next === client) return;
		detachClient();
		client = next;
		if (client) {
			client.on(RoomEvent.Receipt, onReceipt);
			client.on(ClientEvent.Room, watchRoom);
			client.on(ClientEvent.DeleteRoom, unwatchRoomId);
			client.getRooms().forEach(watchRoom);
		}
		// A replacement may already hold unread state before another event.
		bump();
	};

	return {
		subscribe: (onChange) => {
			consumers.add(onChange);
			if (consumers.size === 1) {
				unsubscribeService =
					service.onClientChange?.(bindCurrentClient);
				bindCurrentClient();
			}
			return () => {
				consumers.delete(onChange);
				if (consumers.size > 0) return;
				unsubscribeService?.();
				unsubscribeService = undefined;
				detachClient();
				client = null;
			};
		},
		getVersion: () => version
	};
};

const stores = new WeakMap<UnreadClientService, UnreadStore>();

const storeFor = (service: UnreadClientService): UnreadStore => {
	let store = stores.get(service);
	if (!store) {
		store = createUnreadStore(service);
		stores.set(service, store);
	}
	return store;
};

const noSubscription = () => () => undefined;
const noVersion = () => 0;

export const useUnreadVersion = (): number => {
	// Context (when rendered inside MatrixClientProvider) re-renders us once
	// the client finishes bootstrapping; the registry covers everything else.
	const context = useContext(MatrixClientContext);
	const service = context?.matrixClientService ?? getMatrixClientService();
	const store = service ? storeFor(service) : null;

	const subscribe = useCallback(
		(onChange: () => void) =>
			store ? store.subscribe(onChange) : noSubscription(),
		[store]
	);
	return useSyncExternalStore(subscribe, store?.getVersion ?? noVersion);
};
