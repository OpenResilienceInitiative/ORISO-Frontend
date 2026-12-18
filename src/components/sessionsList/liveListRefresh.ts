/**
 * Helpers for keeping a session list live when a message arrives (#1206).
 *
 * `touchSessionsByRids` can only update a session the list already holds — it
 * drops an unknown room. So a message from a room the list has never loaded (a
 * new enquiry, or a session that just became a chat) changed nothing on screen
 * and the counsellor had to hard-refresh. The caller uses `isRoomInSessions`
 * to detect that case and refetch instead, and `createRefreshThrottle` so a
 * burst of messages from the same unknown room causes one refetch, not ten.
 */
interface SessionLike {
	session?: { matrixRoomId?: string } | null;
	chat?: { matrixRoomId?: string } | null;
}

export const isRoomInSessions = (
	sessions: ReadonlyArray<SessionLike | null> | undefined,
	roomId: string
): boolean => {
	if (!roomId || !sessions?.length) {
		return false;
	}
	return sessions.some(
		(item) =>
			item?.session?.matrixRoomId === roomId ||
			item?.chat?.matrixRoomId === roomId
	);
};

export interface RefreshThrottle {
	/** True when a refresh may run now; false while inside the cooldown. */
	shouldRefresh: (now?: number) => boolean;
}

export const createRefreshThrottle = (
	windowMs: number = 3000
): RefreshThrottle => {
	let lastRefreshAt: number | null = null;
	return {
		shouldRefresh: (now = Date.now()) => {
			if (lastRefreshAt !== null && now - lastRefreshAt < windowMs) {
				return false;
			}
			lastRefreshAt = now;
			return true;
		}
	};
};

/**
 * Collects room ids and hands them over once per window (#2480).
 *
 * On page load the Matrix sync replays many messages per room, and each one
 * used to ask the UserService for its room on its own: 104 single-room
 * requests for 14 rooms on one counsellor load on Dev. Queued ids are
 * de-duplicated and flushed together after `windowMs`.
 */
export interface RoomRefreshQueue {
	add: (roomId: string) => void;
	cancel: () => void;
}

export const createRoomRefreshQueue = (
	flush: (roomIds: string[]) => void,
	windowMs: number = 300
): RoomRefreshQueue => {
	const pending = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	return {
		add: (roomId) => {
			if (!roomId) return;
			pending.add(roomId);
			if (timer) return;
			timer = setTimeout(() => {
				timer = null;
				const roomIds = [...pending];
				pending.clear();
				flush(roomIds);
			}, windowMs);
		},
		cancel: () => {
			if (timer) clearTimeout(timer);
			timer = null;
			pending.clear();
		}
	};
};

/** Limit simultaneous fallback requests without changing the order of the results. */
export const mapRoomLookups = async <T, R>(
	items: T[],
	read: (item: T) => Promise<R>
): Promise<R[]> => {
	const results: R[] = [];
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const index = next++;
			results[index] = await read(items[index]);
		}
	};
	await Promise.all(
		Array.from({ length: Math.min(4, items.length) }, worker)
	);
	return results;
};

/**
 * Looks up several rooms together (#2480).
 *
 * Resolves each room id to its session, or to `null` when the UserService has
 * no session for it (a closed group chat). A room the batch answer does not
 * clearly match, or a failed batch, falls back to the single-room request
 * this list always used. If the single read fails too, leave the key
 * absent so a transient failure cannot remove the row. Returning null
 * from fetchRooms stops retries for a cancelled or unavailable batch.
 */
export const lookUpSessionRooms = async <T extends SessionLike>(
	roomIds: string[],
	fetchRooms: (roomIds: string[]) => Promise<{ sessions: T[] } | null>
): Promise<Map<string, T | null>> => {
	const found = new Map<string, T | null>();
	const lookUpOne = async (roomId: string) => {
		try {
			const sessions = (await fetchRooms([roomId]))?.sessions;
			if (Array.isArray(sessions)) found.set(roomId, sessions[0] ?? null);
		} catch {
			// No evidence that this room was removed.
		}
	};

	if (roomIds.length === 1) {
		await lookUpOne(roomIds[0]);
		return found;
	}

	const byRoom = new Map<string, T>();
	try {
		const batch = await fetchRooms(roomIds);
		if (!batch) return found;
		for (const row of batch.sessions ?? []) {
			for (const id of [
				row?.session?.matrixRoomId,
				row?.chat?.matrixRoomId
			]) {
				if (id && !byRoom.has(id)) byRoom.set(id, row);
			}
		}
	} catch {
		// Preserve the single-room fallback for failed batches (#2480).
	}

	const unresolved: string[] = [];
	for (const roomId of roomIds) {
		const match = byRoom.get(roomId);
		if (match) found.set(roomId, match);
		else unresolved.push(roomId);
	}
	await mapRoomLookups(unresolved, lookUpOne);
	return found;
};
