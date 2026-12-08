import { useState } from 'react';

/**
 * Whether a call has started: true from its first `ready` on, for as long as
 * it is the same call (#2901 review). The widget's `ready` drops while its
 * channel is set up again (the iframe re-attached); the call is still
 * running then, and the loader must not come back over it. A new call key
 * starts again from its own first `ready`.
 */
export const useCallStartedOnce = (
	callKey: string | null,
	ready: boolean
): boolean => {
	const [startedFor, setStartedFor] = useState<string | null>(null);
	// Derived during render (React's "adjusting state on a prop change"):
	// the latch is set in the same render that sees the first `ready`.
	if (ready && callKey !== null && startedFor !== callKey) {
		setStartedFor(callKey);
	}
	return ready || (callKey !== null && startedFor === callKey);
};
