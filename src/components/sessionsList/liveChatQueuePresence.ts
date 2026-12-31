import { useEffect, useState } from 'react';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';

/**
 * A live-chat guest who left the waiting page is asleep (Staging demo, Dec
 * 2026; ORISO-UserService#1862). The server says so per queue entry
 * (`queuePresence`), with the seconds their place is still held: one time for
 * both sides, and the server's clock, not the counsellor's.
 */

const arrival = (raw: ListItemInterface): number => {
	const time = Date.parse(raw.session?.createDate ?? '');
	return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
};

/**
 * The guest a counsellor takes next: the earliest live-chat queue entry whose
 * guest is awake. Sleeping guests keep their place but are skipped, and so is a
 * request this counsellor could not accept (ORISO-Frontend#3138).
 */
export const firstAwakeLiveChatEnquiry = (
	sessions: ReadonlyArray<ListItemInterface>
): ListItemInterface | null => {
	const awake = sessions
		.filter(
			(raw) =>
				raw.queuePresence &&
				!raw.queuePresence.asleep &&
				!raw.acceptBlockedReason
		)
		.sort(
			(a, b) =>
				arrival(a) - arrival(b) ||
				(a.session?.id ?? 0) - (b.session?.id ?? 0)
		);
	return awake[0] ?? null;
};

/** 754 → "12:34". */
export const formatQueueCountdown = (seconds: number): string => {
	const safe = Math.max(0, Math.floor(seconds));
	return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

/**
 * Seconds left, running down every second from the last server answer;
 * a new answer starts it again. Null when there is nothing to count.
 */
export const useQueueCountdown = (seconds: number | null): number | null => {
	// Seconds run down since `seconds` arrived; a new answer starts at zero.
	const [elapsed, setElapsed] = useState({ base: seconds, seconds: 0 });
	useEffect(() => {
		if (seconds === null) return undefined;
		const at = Date.now();
		const timer = window.setInterval(() => {
			setElapsed({
				base: seconds,
				seconds: Math.floor((Date.now() - at) / 1000)
			});
		}, 1000);
		return () => window.clearInterval(timer);
	}, [seconds]);
	if (seconds === null) return null;
	const run = elapsed.base === seconds ? elapsed.seconds : 0;
	return Math.max(0, seconds - run);
};
