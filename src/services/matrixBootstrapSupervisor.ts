import {
	ChatLoginFailedError,
	MatrixBootstrapThrottledError,
	retryMatrixBootstrap,
	waitForRetry
} from './matrixBootstrapRetry';

/** How long the app waits for chat before it opens without it. */
export const MATRIX_BOOTSTRAP_WAIT_MS = 15_000;
/**
 * A start that has not published its client after this long is treated as
 * hung. It is stopped, and replaced once it has really let go.
 */
export const MATRIX_BOOTSTRAP_STALL_MS = 60_000;
export const MATRIX_BOOTSTRAP_RESTART_DELAY_MS = 5_000;

export class MatrixBootstrapStalledError extends Error {
	constructor(
		/** False while the stopped start still holds its crypto store. */
		readonly released: boolean
	) {
		super('Matrix bootstrap stalled');
	}
}

/**
 * Starts the Matrix client. `published` is called once the app holds the
 * client; from then on the start is never treated as hung.
 */
export type MatrixBootstrapStart = (
	signal: AbortSignal,
	published: () => void
) => Promise<void>;

export interface MatrixBootstrapScope {
	/** Aborted when the app is left (logout, unmount). */
	signal: AbortSignal;
	/** False once this bootstrap no longer belongs to the signed-in person. */
	isCurrent: () => boolean;
}

export interface SupervisedMatrixBootstrap {
	/** Resolves when the app should stop waiting for chat. Never rejects. */
	waited: Promise<void>;
	/** Resolves once chat started (or the app was left); rejects on final failure. */
	settled: Promise<void>;
}

const isLive = ({ signal, isCurrent }: MatrixBootstrapScope) =>
	!signal.aborted && isCurrent();

/**
 * One start attempt with its own abort signal. It is stopped only when the
 * app is left or when it hangs before publishing its client, never because
 * the app stopped waiting for it (#2868).
 */
const runAttempt = (
	start: MatrixBootstrapStart,
	scope: MatrixBootstrapScope
): Promise<void> =>
	new Promise<void>((resolve, reject) => {
		if (!isLive(scope)) {
			resolve();
			return;
		}
		const attempt = new AbortController();
		let releaseTimer: ReturnType<typeof setTimeout> | undefined;
		let finished = false;
		let stalled = false;
		const finish = (failure?: Error) => {
			if (finished) return;
			finished = true;
			clearTimeout(stallTimer);
			clearTimeout(releaseTimer);
			scope.signal.removeEventListener('abort', leave);
			if (failure === undefined) resolve();
			else reject(failure);
		};
		const leave = () => {
			attempt.abort();
			finish();
		};
		const stallTimer = setTimeout(() => {
			stalled = true;
			attempt.abort();
			// Wait until the stopped start lets go of its crypto store before
			// a replacement opens the same store.
			releaseTimer = setTimeout(
				() => finish(new MatrixBootstrapStalledError(false)),
				MATRIX_BOOTSTRAP_STALL_MS
			);
			running.then(
				() => finish(new MatrixBootstrapStalledError(true)),
				() => finish(new MatrixBootstrapStalledError(true))
			);
		}, MATRIX_BOOTSTRAP_STALL_MS);
		scope.signal.addEventListener('abort', leave, { once: true });
		const running = start(attempt.signal, () => clearTimeout(stallTimer));
		running.then(
			() => {
				if (!stalled) finish();
			},
			(error) => {
				if (stalled) return;
				// A failed attempt must not publish a client later.
				attempt.abort();
				finish(
					error instanceof Error
						? error
						: new Error('Matrix bootstrap failed', { cause: error })
				);
			}
		);
	});

const runWithOneRestart = async (
	start: MatrixBootstrapStart,
	scope: MatrixBootstrapScope,
	stopWaiting: () => void
): Promise<void> => {
	try {
		await runAttempt(start, scope);
	} catch (error) {
		const released =
			error instanceof MatrixBootstrapStalledError && error.released;
		if (!released && !(error instanceof ChatLoginFailedError)) throw error;
		stopWaiting();
		if (
			!(await waitForRetry(
				MATRIX_BOOTSTRAP_RESTART_DELAY_MS,
				scope.signal
			)) ||
			!isLive(scope)
		) {
			return;
		}
		await runAttempt(start, scope);
	}
};

/**
 * Starts the Matrix client for the authenticated app. The app waits at most
 * MATRIX_BOOTSTRAP_WAIT_MS, but a slower start keeps running in the
 * background so the client still begins to sync; a start that hangs before
 * publishing, or whose device login fails, is replaced once; a throttled
 * device login opens the app at once and waits for its advertised time.
 */
export const superviseMatrixBootstrap = (
	start: MatrixBootstrapStart,
	scope: MatrixBootstrapScope
): SupervisedMatrixBootstrap => {
	let stopWaiting = () => {};
	const waited = new Promise<void>((resolve) => {
		const timer = setTimeout(resolve, MATRIX_BOOTSTRAP_WAIT_MS);
		stopWaiting = () => {
			clearTimeout(timer);
			resolve();
		};
	});
	const connect = async () => {
		if (!isLive(scope)) return;
		await runWithOneRestart(start, scope, stopWaiting);
	};
	const settled = (async () => {
		try {
			await connect();
		} catch (error) {
			if (!(error instanceof MatrixBootstrapThrottledError)) throw error;
			// The app (and its sign-out) opens while the throttled login waits.
			stopWaiting();
			await retryMatrixBootstrap(connect, error, scope.signal);
		}
	})();
	settled.then(stopWaiting, stopWaiting);
	return { waited, settled };
};
