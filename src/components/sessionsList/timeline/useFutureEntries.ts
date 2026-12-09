/**
 * Loads what the list shows above "Jetzt" (ADR-021): the dates of every
 * group series in the list and the viewer's 1:1 appointments, three months
 * ahead like the old future strip. Failures (a backend without the endpoint,
 * too) leave that source out; the list never waits for them.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
	apiGetChatOccurrences,
	type ChatOccurrence
} from '../../../api/apiGetChatOccurrences';
import {
	apiGetUpcomingAppointments,
	type SessionAppointment
} from '../../../api/apiSessionAppointments';
import {
	occurrenceWindowStart,
	toSeriesApiTimestamp
} from '../futureTimelineTime';
import {
	appointmentToBooking,
	appointmentsEpoch,
	onAppointmentsChanged,
	rememberUpcomingAppointments
} from './conversationAppointments';
import {
	buildFutureEntries,
	type FutureEntry,
	type TimelineSession
} from './timelineModel';

export const FUTURE_MONTHS = 3;
const OCCURRENCE_LIMIT = 100;

export interface UseFutureEntriesOptions {
	/** Group sessions with a series (`item.id` is the series id). */
	series: TimelineSession[];
	/** The list's 1:1 conversations: an appointment's twin takes their name and room. */
	conversations: TimelineSession[];
	enabled: boolean;
}

export const useFutureEntries = ({
	series,
	conversations,
	enabled
}: UseFutureEntriesOptions) => {
	const [occurrences, setOccurrences] = useState<ChatOccurrence[]>([]);
	const [appointments, setAppointments] = useState<SessionAppointment[]>([]);
	const [reload, setReload] = useState(0);
	const [cancelled, setCancelled] = useState<Set<string>>(new Set());
	// List polling rebuilds equal arrays: load again only when the series change.
	const seriesKey = series.map((s) => s.sessionId).join(',');
	// Permissions can change while the series stay the same (owner moved,
	// moderator added): rebuild the entries, but do not load again.
	const seriesPermissionKey = series
		.map((s) => `${s.sessionId}:${s.canModerate}:${s.canConfigure}`)
		.join(',');
	const conversationsKey = conversations
		.map((c) => `${c.sessionId}:${c.title}:${c.matrixRoomId}`)
		.join(',');

	useEffect(() => onAppointmentsChanged(() => setReload((n) => n + 1)), []);

	useEffect(() => {
		if (!enabled) {
			setOccurrences([]);
			setAppointments([]);
			return undefined;
		}
		let active = true;
		const now = new Date();
		const to = new Date(now);
		to.setMonth(to.getMonth() + FUTURE_MONTHS);
		// #2787: a circle that is due but not over yet started before now.
		const from = occurrenceWindowStart(now);
		Promise.all(
			series.map((s) =>
				apiGetChatOccurrences(
					s.sessionId,
					toSeriesApiTimestamp(from),
					toSeriesApiTimestamp(to),
					OCCURRENCE_LIMIT
				).catch(() => [] as ChatOccurrence[])
			)
		).then((results) => active && setOccurrences(results.flat()));
		const epoch = appointmentsEpoch();
		apiGetUpcomingAppointments()
			.then(
				(items) => {
					// Only a successful, still current answer is shared with
					// the room header; a superseded one must not replace it.
					if (active && Array.isArray(items))
						rememberUpcomingAppointments(items, epoch);
					return items;
				},
				() => [] as SessionAppointment[]
			)
			.then((items) => {
				if (!active || !Array.isArray(items)) return;
				setAppointments(
					items.filter((a) => new Date(a.startTime) < to)
				);
			});
		return () => {
			active = false;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [enabled, seriesKey, reload]);

	const entries = useMemo<FutureEntry[]>(
		() =>
			buildFutureEntries({
				now: new Date(),
				occurrences,
				bookings: appointments.map(appointmentToBooking),
				seriesToSession: Object.fromEntries(
					series.map((s) => [s.sessionId, s.sessionId])
				),
				sessions: [...series, ...conversations]
			}).filter((entry) => !cancelled.has(entry.key)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[
			occurrences,
			appointments,
			seriesKey,
			seriesPermissionKey,
			conversationsKey,
			cancelled
		]
	);

	const markCancelled = useCallback(
		(entry: FutureEntry) =>
			setCancelled((current) => new Set(current).add(entry.key)),
		[]
	);

	return { entries, markCancelled };
};
