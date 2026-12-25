import isEqual from 'lodash/isEqual';
import { useCallback, useContext, useEffect, type RefObject } from 'react';
import { useLocation } from 'react-router-dom';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import {
	SessionsDataContext,
	REMOVE_SESSIONS,
	UPDATE_SESSIONS
} from '../../globalState';
import type { ListItemInterface } from '../../globalState/interfaces';
import { useWatcher } from '../../hooks/useWatcher';
import { getModality, Modality } from '../session/getModality';
import { roomIdOf, type useRoomLookups } from './useRoomLookups';

/** Inactive groups do not receive the ordinary Matrix updates. */
export const useGroupWatcher = (
	isLoading: boolean,
	sessionsRef: RefObject<ListItemInterface[]>,
	ownsVisibleRooms: RefObject<() => boolean>,
	startRoomLookup: ReturnType<typeof useRoomLookups>['startRoomLookup']
) => {
	const { dispatch } = useContext(SessionsDataContext);
	const isEditMode = useLocation().state?.isEditMode === true;

	const refreshInactiveGroupSessions = useCallback(async () => {
		if (isEditMode || !ownsVisibleRooms.current?.()) return;
		const inactive = sessionsRef.current.filter(
			(row) => row.chat && !row.chat.subscribed
		);
		if (!inactive.length) return;
		const lookup = startRoomLookup();
		const apply = (rows: ListItemInterface[]) =>
			dispatch({ type: UPDATE_SESSIONS, sessions: rows });
		const rooms = await apiGetSessionRoomsByRoomIds(
			inactive.map(roomIdOf),
			lookup.signal,
			lookup.isCurrent
		).catch(() => null);
		if (!lookup.isCurrent() || !Array.isArray(rooms?.sessions)) return;

		const byRoom = new Map<string, ListItemInterface>();
		for (const row of rooms.sessions) byRoom.set(roomIdOf(row), row);
		// An earlier event can commit while the poll is pending. Compare
		// against the group the user currently sees.
		const current = new Map(
			sessionsRef.current.map((row) => [roomIdOf(row), row])
		);
		const updates: ListItemInterface[] = [];
		const removed: string[] = [];
		const reloads: ListItemInterface[] = [];
		for (const previous of inactive) {
			const id = roomIdOf(previous);
			const displayed = current.get(id);
			if (!displayed?.chat || displayed.chat.id !== previous.chat.id)
				continue;
			const row = byRoom.get(id);
			if (!row && getModality(previous) === Modality.SELF_HELP) {
				reloads.push(previous);
				continue;
			}
			if (row && !row.chat) continue;
			if (!lookup.accept(id)) continue;
			if (!row) removed.push(id);
			// Accepting a poll supersedes older message events, including
			// changes to fields other than membership and activity.
			else if (!isEqual(row, displayed)) updates.push(row);
		}
		if (updates.length) apply(updates);
		if (removed.length) dispatch({ type: REMOVE_SESSIONS, ids: removed });
		return lookup.reloadGroups(reloads, apply);
	}, [dispatch, isEditMode, ownsVisibleRooms, sessionsRef, startRoomLookup]);

	// A newly loaded page has just read its room state.
	const [startWatcher, stopWatcher] = useWatcher(
		refreshInactiveGroupSessions,
		5000,
		{ delayFirst: true }
	);

	useEffect(() => {
		if (isLoading) return;
		startWatcher();
		return stopWatcher;
	}, [isLoading, startWatcher, stopWatcher]);
};
