import {
	MatrixBootstrapThrottledError,
	retryMatrixBootstrap,
	waitForRetry
} from './matrixBootstrapRetry';

/** How long the app waits for chat before it opens without it. */
export const MATRIX_BOOTSTRAP_WAIT_MS = 15_000;
/** A start still running after this long is treated as hung and replaced. */
export const MATRIX_BOOTSTRAP_STALL_MS = 60_000;
export const MATRIX_BOOTSTRAP_RESTART_DELAY_MS = 5_000;

export class MatrixBootstrapStalledError extends Error {
	constructor() {
		super('Matrix bootstrap stalled');
	}
}

export type MatrixBootstrapStart = (signal: AbortSignal) => Promise<void>;

export interface SupervisedMatrixBootstrap {
	/** Resolves when the app should stop waiting for chat. Never rejects. */
	waited: Promise<void>;
	/** Resolves once chat started (or the app was left); rejects on final failure. */
	settled: Promise<void>;
}

/**
 * One start attempt with its own abort signal. The attempt is stopped only
 * when the app is left or when it hangs past the stall limit, never because
 * the app stopped waiting for it (#2868).
 */
const runAttempt = async (
	start: MatrixBootstrapStart,
	signal: AbortSignal
): Promise<void> => {
	if (signal.aborted) return;
	const attempt = new AbortController();
	let stallTimer: ReturnType<typeof setTimeout> | undefined;
	let onLeave: (() => void) | undefined;
	try {
		await Promise.race([
			start(attempt.signal),
			new Promise<never>((_resolve, reject) => {
				stallTimer = setTimeout(
					() => reject(new MatrixBootstrapStalledError()),
					MATRIX_BOOTSTRAP_STALL_MS
				);
			}),
			new Promise<void>((resolve) => {
				onLeave = () => {
					attempt.abort();
					resolve();
				};
				signal.addEventListener('abort', onLeave, { once: true });
			})
		]);
	} catch (error) {
		// A hung or failed attempt must not publish a client later.
		attempt.abort();
		throw error;
	} finally {
		clearTimeout(stallTimer);
		if (onLeave) signal.removeEventListener('abort', onLeave);
	}
};

const runWithOneRestart = async (
	start: MatrixBootstrapStart,
	signal: AbortSignal
): Promise<void> => {
	try {
		await runAttempt(start, signal);
	} catch (error) {
		if (!(error instanceof MatrixBootstrapStalledError)) throw error;
		if (!(await waitForRetry(MATRIX_BOOTSTRAP_RESTART_DELAY_MS, signal))) {
			return;
		}
		await runAttempt(start, signal);
	}
};

/**
 * Starts the Matrix client for the authenticated app. The app waits at most
 * MATRIX_BOOTSTRAP_WAIT_MS, but a slower start keeps running in the
 * background so the client still begins to sync; a hung start is replaced
 * once; a throttled device login waits for its advertised time.
 */
export const superviseMatrixBootstrap = (
	start: MatrixBootstrapStart,
	signal: AbortSignal
): SupervisedMatrixBootstrap => {
	let stopWaiting = () => {};
	const waited = new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, MATRIX_BOOTSTRAP_WAIT_MS);
		stopWaiting = () => {
			clearTimeout(timer);
			resolve();
		};
	});
	const connect = () => runWithOneRestart(start, signal);
	const settled = (async () => {
		try {
			await connect();
		} catch (error) {
			if (!(error instanceof MatrixBootstrapThrottledError)) throw error;
			// The app (and its sign-out) opens while the throttled login waits.
			stopWaiting();
			await retryMatrixBootstrap(connect, error, signal);
		}
	})();
	settled.then(stopWaiting, stopWaiting);
	return { waited, settled };
};
