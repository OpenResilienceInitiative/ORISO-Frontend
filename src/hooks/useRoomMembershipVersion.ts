import { useEffect, useState } from 'react';
import {
	RoomMemberEvent,
	type MatrixClient,
	type MatrixEvent,
	type RoomMember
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
 * Only a real membership change counts (RoomMemberEvent.Membership fires
 * when old and new membership differ), not a display-name edit or the
 * member events replayed while scrolling back. It only listens; it never
 * loads members. A token refresh replaces the client, so the listener moves
 * with it.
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
		const bump = () => setVersion((previous) => previous + 1);
		let detach = () => {};
		const bind = (client: MatrixClient | null | undefined) => {
			detach();
			detach = () => {};
			if (!client?.on) {
				return;
			}
			const onMembership = (_event: MatrixEvent, member: RoomMember) => {
				if (member?.roomId === roomId) {
					bump();
				}
			};
			client.on(RoomMemberEvent.Membership, onMembership);
			detach = () =>
				client.off?.(RoomMemberEvent.Membership, onMembership);
		};
		// A replaced client brings its own room: read the members again.
		const unsubscribe = service.onClientChange?.((client) => {
			bind(client);
			bump();
		});
		bind(service.getClient());
		return () => {
			detach();
			unsubscribe?.();
		};
	}, [service, roomId]);
	return version;
};
