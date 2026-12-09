/**
 * Unread axis (#1147) — reactivity for the client-side unread derivation.
 *
 * Returns a version counter that bumps whenever the Matrix client reports a
 * change that can flip a room between read and unread: unread notification
 * counts and read receipts. Consumers include the returned value in their
 * memo/effect dependencies so `isChatItemUnread` (utils/sessionUnread) is
 * re-evaluated without polling the backend, whose `messagesRead` field is a
 * hard-coded constant.
 */

import { useContext, useEffect, useState } from 'react';
import { RoomEvent } from 'matrix-js-sdk';
import type { MatrixEvent, Room } from 'matrix-js-sdk';
import { MatrixClientContext } from '../globalState/context/MatrixClientContext';
import { getMatrixClientService } from '../services/matrixClientRegistry';
import { isCallRoom } from '../services/callRoom';

export const useUnreadVersion = (): number => {
	// Context (when rendered inside MatrixClientProvider) re-renders us once
	// the client finishes bootstrapping; the registry covers everything else.
	const context = useContext(MatrixClientContext);
	const service = context?.matrixClientService ?? getMatrixClientService();

	const [version, setVersion] = useState(0);

	useEffect(() => {
		const bump = () => setVersion((current) => current + 1);
		// A room emits a receipt as `(event, room)` and the client's re-emitter
		// appends the room once more. A call room is never a session card, so
		// its receipts cannot change one; they arrive in bursts while people
		// join a call and re-rendered the whole list each time (#2860).
		const onReceipt = (_event: MatrixEvent, room?: Room) => {
			if (!isCallRoom(room)) bump();
		};
		let client: ReturnType<NonNullable<typeof service>['getClient']> = null;
		const detach = () => {
			client?.removeListener(RoomEvent.UnreadNotifications as any, bump);
			client?.removeListener(RoomEvent.Receipt as any, onReceipt);
		};
		const bindCurrentClient = () => {
			const next = service?.getClient?.() ?? null;
			if (next === client) return;
			detach();
			client = next;
			// matrix-js-sdk 38.4 does not forward `Room.UnreadNotifications` to the
			// client (the re-emit list in its sync.ts), so this listener is idle
			// today. Once it is forwarded, it must skip call rooms as receipts do.
			client?.on(RoomEvent.UnreadNotifications as any, bump);
			client?.on(RoomEvent.Receipt as any, onReceipt);
			// A replacement may already hold unread state before another event.
			bump();
		};
		const unsubscribe = service?.onClientChange?.(bindCurrentClient);
		bindCurrentClient();

		return () => {
			unsubscribe?.();
			detach();
		};
	}, [service]);

	return version;
};
