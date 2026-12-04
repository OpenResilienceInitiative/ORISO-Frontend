import { useCallback, useEffect, useMemo, useState } from 'react';
import {
	apiGetSessionAppointments,
	SessionAppointment
} from '../../api/apiSessionAppointments';
import type { NotificationFeedItem } from '../../globalState/provider/NotificationsProvider';
import { activityEventSessionId } from './activityEvent';

/**
 * ORISO-UserService#1874: feed events whose appointment time is not stored
 * in the plaintext feed. They carry only `appointmentId`; the card loads the
 * time here.
 */
export const APPOINTMENT_TIME_EVENT_TYPES: ReadonlySet<string> = new Set([
	'appointment.cancelled.absence'
]);

type Starts = ReadonlyMap<string, string>;

type FeedRow = Pick<
	NotificationFeedItem,
	'id' | 'eventType' | 'sourceSessionId' | 'params'
>;

const EMPTY: Starts = new Map();

/**
 * One request per conversation for the whole page life: several cards of
 * one conversation share it. A failed or forbidden load answers with no
 * times, so the card keeps its wording without a time and is not retried in
 * a loop.
 */
const startsBySession = new Map<number, Promise<Starts>>();

export const loadAppointmentStarts = (sessionId: number): Promise<Starts> => {
	let pending = startsBySession.get(sessionId);
	if (!pending) {
		pending = apiGetSessionAppointments(sessionId)
			.then(
				(appointments: SessionAppointment[] | null | undefined) =>
					new Map(
						(Array.isArray(appointments) ? appointments : [])
							.filter((a) => a?.id && a?.startTime)
							.map((a) => [String(a.id), a.startTime])
					) as Starts
			)
			.catch(() => EMPTY);
		startsBySession.set(sessionId, pending);
	}
	return pending;
};

/** For tests: forget what was loaded. */
export const resetAppointmentStartsCache = () => startsBySession.clear();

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
		const sessions = new Set<number>();
		(feed || []).forEach((row) => {
			const ref = appointmentOf(row);
			if (ref) sessions.add(ref.sessionId);
		});
		return [...sessions].sort((a, b) => a - b);
	}, [feed]);
	const wantedKey = wanted.join(',');

	useEffect(() => {
		let active = true;
		wanted.forEach((sessionId) => {
			void loadAppointmentStarts(sessionId).then((loaded) => {
				if (!active || loaded.size === 0) return;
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
			});
		});
		return () => {
			active = false;
		};
		// The list of conversations, not the array identity, decides a load.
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
