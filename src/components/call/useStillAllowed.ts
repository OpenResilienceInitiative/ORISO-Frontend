import { useCallback, useEffect, useRef } from 'react';

/**
 * A stable check whether `allowed` still holds, read when it is called, not
 * when the component rendered. For a step that waits (a device permission
 * prompt) and has to look again afterwards: `startRoomCall`'s
 * `isStillAllowed`.
 */
export const useStillAllowed = (allowed: boolean): (() => boolean) => {
	const latest = useRef(allowed);
	useEffect(() => {
		latest.current = allowed;
	}, [allowed]);
	return useCallback(() => latest.current, []);
};
