import { useCallback, useEffect, useMemo, useState } from 'react';
import {
	apiGetSessionAppointments,
	SessionAppointment
} from '../../api/apiSessionAppointments';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import {
	addEventListener,
	EVENT_SESSION_TEARDOWN
} from '../../utils/eventHandler';
import { activityEventSessionId } from './activityEvent';
import { APPOINTMENT_TIME_EVENT_TYPES } from './eventDescriptors/renderEventStrings';

type Starts = ReadonlyMap<string, string>;

type FeedRow = Pick<
	NotificationFeedItem,
	'id' | 'eventType' | 'sourceSessionId' | 'params'
>;

const EMPTY: Starts = new Map();

/**
 * One request per conversation and set of wanted appointments: several cards
 * of one conversation share it, and a new card about another appointment of
 * that conversation loads again. A failed or forbidden load answers with no
 * times, so the card keeps its wording without a time; it is not cached, so
 * the next change of the wanted set tries again, but it never loops.
 */
const startsByKey = new Map<string, Promise<Starts>>();
/** Bumped on teardown, so a load still in flight is not shown afterwards. */
let generation = 0;

const cacheKey = (sessionId: number, appointmentIds: readonly string[]) =>
	`${sessionId}|${[...appointmentIds].sort().join(',')}`;

export const loadAppointmentStarts = (
	sessionId: number,
	appointmentIds: readonly string[] = []
): Promise<Starts> => {
	const key = cacheKey(sessionId, appointmentIds);
	let pending = startsByKey.get(key);
	if (!pending) {
		pending = apiGetSessionAppointments(sessionId)
			.then(
				(appointments: SessionAppointment[] | null | undefined) =>
					new Map(
						(Array.isArray(appointments) ? appointments : [])
							.filter((a) => a?.id && a?.startTime)
							.map((a): [string, string] => [
								String(a.id),
								a.startTime
							])
					)
			)
			.catch(() => {
				startsByKey.delete(key);
				return EMPTY;
			});
		startsByKey.set(key, pending);
	}
	return pending;
};

/** Forget what was loaded: on session teardown and in tests. */
export const resetAppointmentStartsCache = () => {
	startsByKey.clear();
	generation += 1;
};

// Appointment times belong to the signed-in person, not to the next one.
addEventListener(EVENT_SESSION_TEARDOWN, async (args) => {
	resetAppointmentStartsCache();
	return args;
});

const appointmentOf = (
	row: FeedRow
): { sessionId: number; appointmentId: string } | null => {
	if (!APPOINTMENT_TIME_EVENT_TYPES.has(String(row?.eventType))) return null;
	const appointmentId = row?.params?.appointmentId;
	const sessionId = activityEventSessionId(row);
	return appointmentId && sessionId !== null
		? { sessionId, appointmentId: String(appointmentId) }
		: null;
};

/**
 * The start of the appointment a feed card is about, once loaded; undefined
 * for every other card and while (or if) it cannot be loaded.
 */
export const useAppointmentStarts = (feed: FeedRow[]) => {
	const [starts, setStarts] = useState<Record<string, string>>({});
	const wanted = useMemo(() => {
		const bySession = new Map<number, Set<string>>();
		(feed || []).forEach((row) => {
			const ref = appointmentOf(row);
			if (!ref) return;
			const ids = bySession.get(ref.sessionId) ?? new Set<string>();
			ids.add(ref.appointmentId);
			bySession.set(ref.sessionId, ids);
		});
		return [...bySession.entries()]
			.sort(([a], [b]) => a - b)
			.map(([sessionId, ids]) => ({
				sessionId,
				appointmentIds: [...ids].sort()
			}));
	}, [feed]);
	const wantedKey = wanted
		.map(({ sessionId, appointmentIds }) =>
			cacheKey(sessionId, appointmentIds)
		)
		.join(';');

	useEffect(() => {
		let active = true;
		const startedIn = generation;
		wanted.forEach(({ sessionId, appointmentIds }) => {
			void loadAppointmentStarts(sessionId, appointmentIds).then(
				(loaded) => {
					if (
						!active ||
						startedIn !== generation ||
						loaded.size === 0
					)
						return;
					setStarts((current) => {
						let changed = false;
						const next = { ...current };
						loaded.forEach((start, id) => {
							if (next[id] !== start) {
								next[id] = start;
								changed = true;
							}
						});
						return changed ? next : current;
					});
				}
			);
		});
		return () => {
			active = false;
		};
		// The wanted appointments, not the array identity, decide a load.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [wantedKey]);

	return useCallback(
		(row: FeedRow | null | undefined): string | undefined => {
			const ref = row ? appointmentOf(row) : null;
			return ref ? starts[ref.appointmentId] : undefined;
		},
		[starts]
	);
};
