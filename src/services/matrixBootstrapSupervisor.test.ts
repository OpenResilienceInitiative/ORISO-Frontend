import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { MatrixBootstrapThrottledError } from './matrixBootstrapRetry';
import {
	MatrixBootstrapStalledError,
	superviseMatrixBootstrap
} from './matrixBootstrapSupervisor';

/** A start that only finishes when the test says so. */
const controllableStart = () => {
	const signals: AbortSignal[] = [];
	const finishers: Array<() => void> = [];
	const start = vi.fn((signal: AbortSignal) => {
		signals.push(signal);
		return new Promise<void>((resolve) => finishers.push(resolve));
	});
	return { start, signals, finishers };
};

describe('superviseMatrixBootstrap (#2868)', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('stops waiting after 15 s but lets a slow start finish, so sync still begins', async () => {
		const { start, signals, finishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);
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
			new AbortController().signal
		);
		const waited = vi.fn();
		void bootstrap.waited.then(waited);
		await vi.advanceTimersByTimeAsync(0);
		expect(waited).toHaveBeenCalled();
		await bootstrap.settled;
	});

	it('replaces a start that hangs for 60 s with one fresh start', async () => {
		const { start, signals, finishers } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);

		await vi.advanceTimersByTimeAsync(59_999);
		expect(signals[0].aborted).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		// The hung attempt is stopped so it cannot publish a second client.
		expect(signals[0].aborted).toBe(true);
		expect(start).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(5_000);
		expect(start).toHaveBeenCalledTimes(2);
		finishers[1]();
		await expect(bootstrap.settled).resolves.toBeUndefined();
		expect(signals[1].aborted).toBe(false);
	});

	it('gives up with an error after the fresh start hangs too', async () => {
		const { start, signals } = controllableStart();
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);
		const failure = expect(bootstrap.settled).rejects.toBeInstanceOf(
			MatrixBootstrapStalledError
		);

		await vi.advanceTimersByTimeAsync(60_000 + 5_000 + 60_000);
		await failure;
		expect(start).toHaveBeenCalledTimes(2);
		expect(signals[1].aborted).toBe(true);
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('reports an ordinary start failure without retrying', async () => {
		const error = new Error('crypto store failed');
		const start = vi.fn().mockRejectedValue(error);
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);
		await expect(bootstrap.settled).rejects.toBe(error);
		await vi.runAllTimersAsync();
		expect(start).toHaveBeenCalledTimes(1);
	});

	it('still waits for the advertised time when the device login is throttled', async () => {
		const start = vi
			.fn<(signal: AbortSignal) => Promise<void>>()
			.mockRejectedValueOnce(new MatrixBootstrapThrottledError(21_000))
			.mockResolvedValueOnce(undefined);
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);

		await vi.advanceTimersByTimeAsync(20_999);
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		await bootstrap.settled;
		expect(start).toHaveBeenCalledTimes(2);
	});

	it('stops waiting at once when the device login is throttled, so the app can open', async () => {
		const start = vi
			.fn<(signal: AbortSignal) => Promise<void>>()
			.mockRejectedValueOnce(new MatrixBootstrapThrottledError(21_000))
			.mockResolvedValueOnce(undefined);
		const bootstrap = superviseMatrixBootstrap(
			start,
			new AbortController().signal
		);
		const waited = vi.fn();
		void bootstrap.waited.then(waited);

		await vi.advanceTimersByTimeAsync(0);
		expect(waited).toHaveBeenCalled();
		expect(start).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(21_000);
		await bootstrap.settled;
	});

	it('stops the running start and starts nothing new when the app is left', async () => {
		const { start, signals } = controllableStart();
		const app = new AbortController();
		const bootstrap = superviseMatrixBootstrap(start, app.signal);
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
