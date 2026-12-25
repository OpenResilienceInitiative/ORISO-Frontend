import { describe, expect, it, vi } from 'vite-plus/test';
import {
	reportDeviceDehydrationOutcome,
	startDeviceDehydration
} from './matrixDeviceDehydration';

/**
 * B3 follow-up: a login that should park a dehydrated device but does not
 * left no trace. The outcome is now reported, without any secret: only the
 * result, where it was started, and the class name of a thrown error.
 */
const buildClient = (crypto: unknown) => ({ getCrypto: () => crypto }) as any;

describe('device dehydration outcome (B3)', () => {
	it('reports the outcome of every attempt, with only the error class name on failure', async () => {
		const report = vi.fn();
		const failure = new TypeError('secret material must not leak: s3cr3t');
		const crypto = {
			isDehydrationSupported: vi.fn().mockResolvedValue(true),
			isSecretStorageReady: vi.fn().mockResolvedValue(true),
			startDehydration: vi.fn().mockRejectedValue(failure)
		};

		const result = await startDeviceDehydration(
			buildClient(crypto),
			true,
			report
		);

		expect(result).toBe('error');
		expect(report).toHaveBeenCalledWith({
			result: 'error',
			errorName: 'TypeError'
		});
		expect(JSON.stringify(report.mock.calls)).not.toContain('s3cr3t');
	});

	it('reports a successful start too', async () => {
		const report = vi.fn();
		const crypto = {
			isDehydrationSupported: vi.fn().mockResolvedValue(true),
			isSecretStorageReady: vi.fn().mockResolvedValue(true),
			startDehydration: vi.fn().mockResolvedValue(undefined)
		};

		await startDeviceDehydration(buildClient(crypto), true, report);

		expect(report).toHaveBeenCalledWith({ result: 'started' });
	});

	it('raises an error report when a recovery scope fails to park a device', () => {
		const log = vi.fn();
		const postError = vi.fn().mockResolvedValue(undefined);

		reportDeviceDehydrationOutcome(
			'recovery',
			{ result: 'not-ready' },
			{ log, postError }
		);

		expect(log).toHaveBeenCalledWith(
			'[e2ee] device dehydration (recovery): not-ready'
		);
		expect(postError).toHaveBeenCalledWith(
			expect.objectContaining({
				name: 'DeviceDehydrationNotStarted',
				message: 'context=recovery result=not-ready',
				level: 'WARN'
			})
		);
	});

	it('only logs at startup, where an uncached key is the normal case', () => {
		const log = vi.fn();
		const postError = vi.fn();

		reportDeviceDehydrationOutcome(
			'startup',
			{ result: 'not-ready' },
			{ log, postError }
		);

		expect(log).toHaveBeenCalled();
		expect(postError).not.toHaveBeenCalled();
	});

	it('does not raise an error report when dehydration is off or unsupported', () => {
		const postError = vi.fn();
		for (const result of ['started', 'disabled', 'unsupported'] as const)
			reportDeviceDehydrationOutcome(
				'recovery',
				{ result },
				{ log: vi.fn(), postError }
			);
		expect(postError).not.toHaveBeenCalled();
	});
});
