import { FETCH_ERRORS } from '../../api/fetchData';

/**
 * Which page a failed list load has to repeat. A first page that never
 * arrived must be asked for again; "load more" must not skip to page two.
 */
export type ListReloadTarget = 'firstPage' | 'nextPage';

/** Back-off for the automatic retry of a failed list load (ms). */
export const LIST_RETRY_DELAYS_MS = [3_000, 6_000, 12_000, 24_000, 30_000];

export const listRetryDelay = (attempt: number): number =>
	LIST_RETRY_DELAYS_MS[
		Math.min(Math.max(0, attempt), LIST_RETRY_DELAYS_MS.length - 1)
	];

/**
 * How the list treats a rejected load.
 * - `ignore`: the request was replaced or cancelled; the newer one owns the UI.
 * - `empty`: the server answered "nothing here" (204) — a real empty list.
 * - `failed`: the source was slow or broken; say so and retry.
 */
export const classifyListLoadError = (
	error: unknown
): 'ignore' | 'empty' | 'failed' => {
	const message = (error as Error | undefined)?.message;
	if (message === FETCH_ERRORS.ABORT) return 'ignore';
	if (message === FETCH_ERRORS.EMPTY) return 'empty';
	return 'failed';
};
