import { useState } from 'react';

/**
 * Whether a call has started: true from the first `ready` of a join on, for
 * as long as that join lasts (#2901 review). The widget's `ready` drops while
 * its channel is set up again (the iframe re-attached); the call is still
 * running then, and the loader must not come back over it.
 *
 * A join lasts while the call has its address (`joined`). Leaving and joining
 * the same group call again keeps its call id (CodeRabbit on #2901): the
 * address goes away in between, so the next join waits for its own `ready`,
 * with the loader and its ×. A new call key starts afresh as well.
 */
export const useCallStartedOnce = (
	callKey: string | null,
	ready: boolean,
	joined: boolean
): boolean => {
	const [startedFor, setStartedFor] = useState<string | null>(null);
	// Derived during render (React's "adjusting state on a prop change"):
	// the latch is set in the render that sees the first `ready`, and dropped
	// in the render that sees the address go.
	if (!joined && startedFor !== null) {
		setStartedFor(null);
	} else if (joined && ready && callKey !== null && startedFor !== callKey) {
		setStartedFor(callKey);
	}
	return joined && (ready || (callKey !== null && startedFor === callKey));
};
