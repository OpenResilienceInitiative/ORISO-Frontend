import { useEffect, useState } from 'react';
import { chatTransportService } from '../services/chatTransportService';
import { getMatrixClientService } from '../services/matrixClientRegistry';

const RETRY_INITIAL_DELAY_MS = 500;
const RETRY_MAX_DELAY_MS = 8000;
const RETRY_MAX_ATTEMPTS = 8;

/** Where the full membership of a room stands. */
export type RoomMembersLoad = 'idle' | 'loading' | 'loaded' | 'failed';

/**
 * Fetches the full membership of a room, such as the team discussion
 * (#1998) or a Gesprächskreis (#2800). The client syncs with
 * lazyLoadMembers, so without this a joined member is missing from
 * room.getMembers() until they next write. The room can also reach the sync
 * store only after the caller has joined it, so a miss is retried with
 * backoff, up to a bound. A replaced Matrix client (token refresh) brings a
 * fresh, lazily loaded room, so the load starts over.
 *
 * Returns where the load stands, so a caller can tell "still loading" and
 * "gave up" apart from "the room is there".
 */
export const useLoadRoomMembers = (roomId?: string | null): RoomMembersLoad => {
	const [state, setState] = useState<{
		roomId: string;
		status: RoomMembersLoad;
	} | null>(null);
	useEffect(() => {
		if (!roomId) {
			return;
		}
		let cancelled = false;
		let retryTimer: number | null = null;
		let attempt = 0;
		const publish = (status: RoomMembersLoad) => {
			if (!cancelled) {
				setState({ roomId, status });
			}
		};

		const load = () => {
			chatTransportService
				.loadMatrixRoomMembers(roomId)
				.catch(() => [])
				.then(() => {
					const loaded = Boolean(
						(
							chatTransportService.getMatrixRoom(roomId) as any
						)?.membersLoaded?.()
					);
					if (cancelled) {
						return;
					}
					if (loaded) {
						publish('loaded');
						return;
					}
					if (attempt >= RETRY_MAX_ATTEMPTS) {
						publish('failed');
						return;
					}
					const delay = Math.min(
						RETRY_INITIAL_DELAY_MS * 2 ** attempt,
						RETRY_MAX_DELAY_MS
					);
					attempt += 1;
					retryTimer = window.setTimeout(load, delay);
				});
		};
		const start = () => {
			if (retryTimer) {
				window.clearTimeout(retryTimer);
				retryTimer = null;
			}
			attempt = 0;
			publish('loading');
			load();
		};
		start();
		const unsubscribe = getMatrixClientService()?.onClientChange?.(start);

		return () => {
			cancelled = true;
			unsubscribe?.();
			if (retryTimer) {
				window.clearTimeout(retryTimer);
			}
		};
	}, [roomId]);
	if (!roomId) {
		return 'idle';
	}
	return state?.roomId === roomId ? state.status : 'loading';
};
