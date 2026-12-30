import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	ChatLoginFailedError,
	MatrixBootstrapThrottledError
} from './matrixBootstrapRetry';
import {
	MatrixBootstrapStalledError,
	type MatrixBootstrapStart,
	superviseMatrixBootstrap
} from './matrixBootstrapSupervisor';

/** A start that only finishes, or publishes, when the test says so. */
const controllableStart = () => {
	const signals: AbortSignal[] = [];
	const finishers: Array<() => void> = [];
	const publishers: Array<() => void> = [];
	const start = vi.fn<MatrixBootstrapStart>((signal, published) => {
		signals.push(signal);
		publishers.push(published);
		return new Promise<void>((resolve) => finishers.push(resolve));
	});
	return { start, signals, finishers, publishers };
};

const scope = (
	signal = new AbortController().signal,
	isCurrent = () => true
) => ({
	signal,
	isCurrent
});

describe('superviseMatrixBootstrap (#2868)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('stops waiting after 15 s but lets a slow start finish, so sync still begins', async () => {
		const { start, signals, finishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(start, scope());
		const settled = vi.fn();
		bootstrap.settled.then(settled);
		const waited = vi.fn();
		void bootstrap.waited.then(waited);

		await vi.advanceTimersByTimeAsync(15_000);
		expect(waited).toHaveBeenCalled();
		// The slow start (one reload on Dev took ~40 s) must not be killed.
		expect(signals[0].aborted).toBe(false);

		await vi.advanceTimersByTimeAsync(25_000);
		finishers[0]();
		await vi.advanceTimersByTimeAsync(0);
		expect(settled).toHaveBeenCalled();
		expect(start).toHaveBeenCalledTimes(1);
		expect(signals[0].aborted).toBe(false);
	});

	it('stops waiting as soon as a fast start finishes', async () => {
		const bootstrap = superviseMatrixBootstrap(
			() => Promise.resolve(),
			scope()
		);
		const waited = vi.fn();
		void bootstrap.waited.then(waited);
		await vi.advanceTimersByTimeAsync(0);
		expect(waited).toHaveBeenCalled();
		await bootstrap.settled;
	});

	it('replaces a start that hangs for 60 s, once it has let go, with one fresh start', async () => {
		const { start, signals, finishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(start, scope());

		await vi.advanceTimersByTimeAsync(59_999);
		expect(signals[0].aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		// The hung attempt is stopped so it cannot publish a client later.
		expect(signals[0].aborted).toBe(true);

		// It still holds its crypto store: no second start yet.
		await vi.advanceTimersByTimeAsync(10_000);
		expect(start).toHaveBeenCalledTimes(1);

		finishers[0]();
		await vi.advanceTimersByTimeAsync(4_999);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(start).toHaveBeenCalledTimes(2);
		finishers[1]();
		await expect(bootstrap.settled).resolves.toBeUndefined();
		expect(signals[1].aborted).toBe(false);
	});

	it('never opens a second start while the hung one keeps its crypto store', async () => {
		const { start } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(start, scope());
		const failure = expect(bootstrap.settled).rejects.toMatchObject({
			released: false
		});

		await vi.advanceTimersByTimeAsync(120_000);
		await failure;
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('does not treat a start as hung once its client is published', async () => {
		const { start, signals, finishers, publishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(start, scope());

		await vi.advanceTimersByTimeAsync(55_000);
		publishers[0]();
		// Live-event setup after publication is slow; the client stays.
		await vi.advanceTimersByTimeAsync(30_000);
		expect(signals[0].aborted).toBe(false);
		finishers[0]();
		await bootstrap.settled;
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('gives up with an error after the fresh start hangs too', async () => {
		const { start, signals, finishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(start, scope());
		const failure = expect(bootstrap.settled).rejects.toBeInstanceOf(
			MatrixBootstrapStalledError
		);

		await vi.advanceTimersByTimeAsync(60_000);
		finishers[0]();
		await vi.advanceTimersByTimeAsync(5_000 + 60_000);
		finishers[1]();
		await failure;
		expect(start).toHaveBeenCalledTimes(2);
		expect(signals[1].aborted).toBe(true);
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('reports an ordinary start failure without retrying', async () => {
		const error = new Error('crypto store failed');
		const start = vi.fn<MatrixBootstrapStart>().mockRejectedValue(error);
		const bootstrap = superviseMatrixBootstrap(start, scope());
		await expect(bootstrap.settled).rejects.toBe(error);
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('opens the app and tries a failed device login once more by itself', async () => {
		const start = vi
			.fn<MatrixBootstrapStart>()
			.mockRejectedValueOnce(new ChatLoginFailedError('TIMEOUT'))
			.mockResolvedValueOnce();
		const bootstrap = superviseMatrixBootstrap(start, scope());
		await bootstrap.waited;
		expect(start).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(5_000);
		await bootstrap.settled;
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('gives up when the second device login fails too', async () => {
		const error = new ChatLoginFailedError('TIMEOUT');
		const start = vi.fn<MatrixBootstrapStart>().mockRejectedValue(error);
		const failed = expect(
			superviseMatrixBootstrap(start, scope()).settled
		).rejects.toBe(error);
		await vi.runAllTimersAsync();
		await failed;
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('still waits for the advertised time when the device login is throttled', async () => {
		const start = vi
			.fn<MatrixBootstrapStart>()
			.mockRejectedValueOnce(new MatrixBootstrapThrottledError(21_000))
			.mockResolvedValueOnce(undefined);
		const bootstrap = superviseMatrixBootstrap(start, scope());

		await vi.advanceTimersByTimeAsync(20_999);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		await bootstrap.settled;
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('stops waiting at once when the device login is throttled, so the app can open', async () => {
		const start = vi
			.fn<MatrixBootstrapStart>()
			.mockRejectedValueOnce(new MatrixBootstrapThrottledError(21_000))
			.mockResolvedValueOnce(undefined);
		const bootstrap = superviseMatrixBootstrap(start, scope());
		const waited = vi.fn();
		void bootstrap.waited.then(waited);

		await vi.advanceTimersByTimeAsync(0);
		expect(waited).toHaveBeenCalled();
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(21_000);
		await bootstrap.settled;
	});

	it('starts nothing new once the session is no longer current', async () => {
		let current = true;
		const start = vi
			.fn<MatrixBootstrapStart>()
			.mockRejectedValueOnce(new MatrixBootstrapThrottledError(21_000));
		const bootstrap = superviseMatrixBootstrap(
			start,
			scope(undefined, () => current)
		);

		await vi.advanceTimersByTimeAsync(0);
		current = false;
		await vi.advanceTimersByTimeAsync(21_000);
		await bootstrap.settled;
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('stops the running start and starts nothing new when the app is left', async () => {
		const { start, signals } = controllableStart();
		const app = new AbortController();
		const bootstrap = superviseMatrixBootstrap(start, scope(app.signal));
		const settled = vi.fn();
		const failed = vi.fn();
		bootstrap.settled.then(settled, failed);

		await vi.advanceTimersByTimeAsync(20_000);
		app.abort();
		expect(signals[0].aborted).toBe(true);
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(1);
		expect(failed).not.toHaveBeenCalled();
		expect(settled).toHaveBeenCalled();
	});
});
