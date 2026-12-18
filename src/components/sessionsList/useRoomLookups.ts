import { useCallback, useRef } from 'react';
import { apiGetChatRoomById } from '../../api/apiGetChatRoomById';
import { roomQueries } from '../../api/sessionRoomQueries';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import { isConsultantAccessDenied } from '../../api/consultantListAccess';
import { FETCH_ERRORS } from '../../api/fetchData';
import { lookUpSessionRooms, mapRoomLookups } from './liveListRefresh';
import type { ListItemInterface } from '../../globalState/interfaces';
import { getPracticeListWorld } from '../../practice/practiceListAccess';
import { getAuthenticatedAccountIdentity } from '../../utils/authenticatedTenant';

export const roomIdOf = (row?: ListItemInterface) =>
	row?.chat?.matrixRoomId || row?.session?.matrixRoomId;

/** Capture the owner before any timer or asynchronous request can outlive it. */
export const captureRoomOwner = () => {
	const identity = getAuthenticatedAccountIdentity();
	const practice = getPracticeListWorld();
	return () =>
		getAuthenticatedAccountIdentity() === identity &&
		getPracticeListWorld() === practice;
};

/**
 * A denied room must disappear, even for a recurring group. A temporary
 * outage must neither remove rows nor fan out into a retry for every room.
 */
export const readRoomEvents = async (
	ids: string[],
	signal: AbortSignal,
	isCurrent: () => boolean
) => {
	const denied = new Set<string>();
	const found = new Map<string, ListItemInterface | null>();
	let stopped = false;
	const read = async (roomIds: string[]) => {
		if (stopped || !isCurrent()) return null;
		try {
			return await apiGetSessionRoomsByRoomIds(
				roomIds,
				signal,
				isCurrent
			);
		} catch (error) {
			const status = error instanceof Response ? error.status : undefined;
			if (
				status === 404 ||
				(error instanceof Error && error.message === FETCH_ERRORS.EMPTY)
			)
				return { sessions: [] };
			// Only the rejected part of a malformed or overlong batch needs a fallback.
			if (status === 400 || status === 414) throw error;
			if (
				status === 401 ||
				status === 403 ||
				(error instanceof Error && isConsultantAccessDenied(error))
			) {
				roomIds.forEach((id) => denied.add(id));
			}
			stopped = true;
			return null;
		}
	};

	// Events are independent. Keep successful results and leave unrequested
	// rooms untouched if the next request is denied or unavailable.
	for (const batch of roomQueries(ids)) {
		if (stopped || !isCurrent()) break;
		const part = await lookUpSessionRooms<ListItemInterface>(
			batch.ids,
			read
		);
		for (const [id, row] of part) found.set(id, row);
	}
	for (const id of denied) found.set(id, null);
	return { found, denied };
};

type RoomScope = {
	controller: AbortController;
	sequence: number;
	applied: Map<string, number>;
};

/**
 * A list can have page, message and group refreshes in flight at once.
 * Compare the start order of successful results per room. A pending or
 * failed request must not suppress an earlier answer for the same room.
 */
export const useRoomLookups = () => {
	const current = useRef<RoomScope>(null);
	const cancelRoomLookups = useCallback(() => {
		const old = current.current;
		current.current = null;
		old?.controller.abort();
	}, []);

	const startRoomLookup = useCallback(() => {
		const scope = (current.current ??= {
			controller: new AbortController(),
			sequence: 0,
			applied: new Map<string, number>()
		});
		const { signal } = scope.controller;
		const sequence = ++scope.sequence;
		const ownsRooms = captureRoomOwner();
		const isCurrent = () => !signal.aborted && ownsRooms();

		// Check account ownership once per batch, then only the room keys.
		const isFresh = (id: string) =>
			!!id && (scope.applied.get(id) ?? 0) <= sequence;
		const accept = (id: string, replacement = id) => {
			if (!isFresh(id) || !isFresh(replacement)) return false;
			scope.applied.set(id, sequence);
			if (replacement !== id) scope.applied.set(replacement, sequence);
			return true;
		};

		// A recurring group can move to a new room. Its lookup by chat ID
		// belongs to the original request, even if the fallback started later.
		const reloadGroups = async (
			groups: ListItemInterface[],
			apply: (rows: ListItemInterface[]) => void
		) => {
			if (!groups.length || !isCurrent()) return;
			const results = await mapRoomLookups(groups, async ({ chat }) => {
				const id = chat.matrixRoomId;
				if (!isCurrent() || !isFresh(id)) return null;
				try {
					const { sessions } = await apiGetChatRoomById(
						chat.id,
						signal,
						isCurrent
					);
					return { id, sessions };
				} catch {
					// A missing group does not affect the other results.
					return null;
				}
			});
			if (!isCurrent()) return;
			const updates = results.flatMap((result) => {
				if (!Array.isArray(result?.sessions)) return [];
				return result.sessions.filter((row) =>
					accept(result.id, roomIdOf(row))
				);
			});
			if (updates.length) apply(updates);
		};

		return { signal, isCurrent, accept, reloadGroups };
	}, []);

	return { startRoomLookup, cancelRoomLookups };
};
