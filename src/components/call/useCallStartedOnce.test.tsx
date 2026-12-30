// @vitest-environment oriso-jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vite-plus/test';
import { useCallStartedOnce } from './useCallStartedOnce';

/*
 * #2901 review: the loader shows only before a call's first `ready`. The
 * widget's `ready` drops while its channel is set up again (the iframe
 * re-attached), and the call is still running then.
 */
it('stays started for the same call when ready drops, and starts afresh for a new one', () => {
	const { result, rerender } = renderHook(
		({ callKey, ready }: { callKey: string | null; ready: boolean }) =>
			useCallStartedOnce(callKey, ready, true),
		{ initialProps: { callKey: 'call-1', ready: false } }
	);
	expect(result.current).toBe(false);

	rerender({ callKey: 'call-1', ready: true });
	expect(result.current).toBe(true);

	rerender({ callKey: 'call-1', ready: false });
	expect(result.current).toBe(true);

	rerender({ callKey: 'call-2', ready: false });
	expect(result.current).toBe(false);

	rerender({ callKey: null, ready: false });
	expect(result.current).toBe(false);
});

/*
 * CodeRabbit on #2901: leaving and joining the same group call again keeps
 * its call id. The latch belongs to one join: once the call's address is
 * gone (left), the next join shows the loader and its × until its own
 * `ready`.
 */
it('starts again after leaving and joining the same call', () => {
	const { result, rerender } = renderHook(
		({ ready, joined }: { ready: boolean; joined: boolean }) =>
			useCallStartedOnce('call-1', ready, joined),
		{ initialProps: { ready: true, joined: true } }
	);
	expect(result.current).toBe(true);

	rerender({ ready: false, joined: false });
	expect(result.current).toBe(false);

	rerender({ ready: false, joined: true });
	expect(result.current).toBe(false);

	rerender({ ready: true, joined: true });
	expect(result.current).toBe(true);
});
