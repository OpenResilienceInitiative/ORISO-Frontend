import { useEffect, useState } from 'react';

const MINUTE_MS = 60_000;

/**
 * The current time, refreshed every minute while `enabled`. For what is
 * computed from the clock at render time: waiting times, relative times such
 * as "vor 2 Min." and windows such as "knocked within the last two hours".
 * A consumer whose data keeps its identity between polls (#2860) re-renders
 * through this clock instead.
 */
export const useMinuteClock = (enabled: boolean): number => {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		if (!enabled) {
			return undefined;
		}
		setNow(Date.now());
		const timer = window.setInterval(() => setNow(Date.now()), MINUTE_MS);
		return () => window.clearInterval(timer);
	}, [enabled]);
	return now;
};
