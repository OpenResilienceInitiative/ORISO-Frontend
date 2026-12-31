/**
 * How long a media transfer may take before it counts as failed, so that an
 * attachment reaches its error state instead of loading for good. Generous on
 * purpose: an upload is capped at 10 MB, which takes about four minutes at
 * 45 kB/s.
 */
export const MEDIA_TRANSFER_TIMEOUT_MS = 5 * 60_000;

/**
 * A signal that aborts after `timeoutMs`. It stays armed after the response
 * headers, so reading the body is covered too; aborting a finished request
 * does nothing.
 */
export const deadlineSignal = (
	timeoutMs: number = MEDIA_TRANSFER_TIMEOUT_MS
): AbortSignal => {
	const controller = new AbortController();
	setTimeout(() => controller.abort(), timeoutMs);
	return controller.signal;
};
