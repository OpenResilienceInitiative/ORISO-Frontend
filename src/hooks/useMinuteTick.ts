import { useEffect, useState } from 'react';

const MINUTE_MS = 60_000;

const currentMinuteMs = () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS;

/**
 * Re-renders the calling component once a minute, and returns the start of
 * the current minute in milliseconds (#2860).
 *
 * For what is computed from the clock at render time: relative times such as
 * "vor 2 Min." and time windows such as "knocked within the last two hours".
 * They used to stay current because the notification feed was a new array
 * after every 15 s poll and re-rendered its consumers. The feed now keeps its
 * identity when a poll brings nothing new, so without this tick such values
 * would show the moment of the last real change.
 */
export const useMinuteTick = (): number => {
	const [minuteMs, setMinuteMs] = useState(currentMinuteMs);
	useEffect(() => {
		const timer = window.setInterval(
			() => setMinuteMs(currentMinuteMs()),
			MINUTE_MS
		);
		return () => window.clearInterval(timer);
	}, []);
	return minuteMs;
};
