import { useCallback, useEffect, useRef, useState } from 'react';

type Poll = { timer?: number };

export const useWatcher = (
	fn: () => Promise<void> | void,
	interval = 2000,
	{ delayFirst = false } = {}
): [() => void, () => void, boolean] => {
	const active = useRef<Poll | null>(null);
	const callback = useRef(fn);
	const [isRunning, setIsRunning] = useState(false);

	useEffect(() => {
		callback.current = fn;
	}, [fn]);

	const stopWatcher = useCallback(() => {
		if (!active.current) return;
		window.clearTimeout(active.current.timer);
		active.current = null;
		setIsRunning(false);
	}, []);

	useEffect(() => stopWatcher, [stopWatcher]);

	const startWatcher = useCallback(() => {
		if (active.current) return;
		const poll: Poll = {};
		active.current = poll;
		setIsRunning(true);

		const schedule = () => {
			// A previous request may finish after a stop and restart.
			if (active.current === poll)
				poll.timer = window.setTimeout(tick, interval);
		};
		const tick = () => {
			if (active.current !== poll) return;
			const pending = callback.current();
			if (pending) void pending.then(schedule, schedule);
			else schedule();
		};

		if (delayFirst) schedule();
		else tick();
	}, [delayFirst, interval]);

	return [startWatcher, stopWatcher, isRunning];
};
