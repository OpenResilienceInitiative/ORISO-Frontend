import { useCallback, useEffect, useRef } from 'react';

/**
 * A stable getter of `value` as of the latest render, read when it is
 * called, not when the component rendered. For a step that waits (a device
 * permission prompt) and has to look again afterwards: `startRoomCall`'s
 * `isStillAllowed`.
 */
export const useLatestValue = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useEffect(() => {
		latest.current = value;
	});
	return useCallback(() => latest.current, []);
};
