import { useEffect, useState } from 'react';
import {
	RoomMemberEvent,
	RoomStateEvent,
	type MatrixClient
} from 'matrix-js-sdk';

type MembershipClientService = {
	getClient: () => MatrixClient | null | undefined;
	onClientChange?: (
		listener: (client: MatrixClient | null) => void
	) => () => void;
};

/**
 * A number that changes whenever somebody joins, is invited to, leaves or is
 * removed from one Matrix room. Derived state that reads the room's members
 * (the composer's recipients and @-mention list) puts it in its dependencies,
 * so a person who joins a Gesprächskreis after the composer opened is
 * offered without a reload (#2800).
 *
 * It only listens; it never loads members. A token refresh replaces the
 * client, so the listeners move with it.
 */
export const useRoomMembershipVersion = (
	service: MembershipClientService | null | undefined,
	roomId: string | null | undefined
): number => {
	const [version, setVersion] = useState(0);
	useEffect(() => {
		if (!service || !roomId) {
			return;
		}
		let detach = () => {};
		const bind = (client: MatrixClient | null | undefined) => {
			detach();
			detach = () => {};
			if (!client?.on) {
				return;
			}
			const onChange = (
				_event: unknown,
				source: { roomId?: string } | null | undefined
			) => {
				if (source?.roomId === roomId) {
					setVersion((previous) => previous + 1);
				}
			};
			client.on(RoomStateEvent.Members, onChange as never);
			client.on(RoomMemberEvent.Membership, onChange as never);
			detach = () => {
				client.off?.(RoomStateEvent.Members, onChange as never);
				client.off?.(RoomMemberEvent.Membership, onChange as never);
			};
			// The client may have changed since the last render.
			setVersion((previous) => previous + 1);
		};
		const unsubscribe = service.onClientChange?.(bind);
		bind(service.getClient());
		return () => {
			detach();
			unsubscribe?.();
		};
	}, [service, roomId]);
	return version;
};
