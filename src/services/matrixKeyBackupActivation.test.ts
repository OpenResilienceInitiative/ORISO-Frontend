import { describe, expect, it, vi } from 'vite-plus/test';
import {
	decideKeyBackupActivation,
	ensureKeyBackupActive
} from './matrixKeyBackupActivation';

/**
 * #2710 gap 4 (new device): the SDK only downloads a missing room key from
 * the server backup on its own (per-session download on a decryption
 * failure) while key backup is ACTIVE on this device. After a recovery on a
 * new device the backup key is cached, but nothing re-checks the backup, so
 * it stays inactive until the next reload. All SDK calls are mocked.
 */

const KEY = new Uint8Array(32).fill(3);

const buildCrypto = (
	overrides: Record<string, unknown> = {},
	activeAfterEnable: string | null = '7'
) => {
	let active: string | null = null;
	return {
		getKeyBackupInfo: vi.fn().mockResolvedValue({ version: '7' }),
		// The SDK hands out a fresh copy on every call.
		getSessionBackupPrivateKey: vi.fn(async () => KEY.slice()),
		getActiveSessionBackupVersion: vi.fn(async () => active),
		// A completed check resolves with the backup and its trust.
		checkKeyBackupAndEnable: vi.fn(async () => {
			active = activeAfterEnable;
			return {
				backupInfo: { version: '7' },
				trustInfo: {
					trusted: false,
					matchesDecryptionKey: activeAfterEnable !== null
				}
			};
		}),
		...overrides
	};
};

const buildClient = (crypto: unknown) => ({ getCrypto: () => crypto }) as any;

describe('decideKeyBackupActivation', () => {
	it('has nothing to do without a backup on the server', () => {
		expect(
			decideKeyBackupActivation({
				serverVersion: null,
				activeVersion: null,
				hasDecryptionKey: true
			})
		).toBe('no-server-backup');
	});

	it('needs the backup key when this device has none', () => {
		expect(
			decideKeyBackupActivation({
				serverVersion: '7',
				activeVersion: null,
				hasDecryptionKey: false
			})
		).toBe('needs-backup-key');
	});

	it('enables the backup when the key is here but the backup is inactive', () => {
		expect(
			decideKeyBackupActivation({
				serverVersion: '7',
				activeVersion: null,
				hasDecryptionKey: true
			})
		).toBe('enable');
	});

	it('re-checks when this device backs up to an outdated version', () => {
		expect(
			decideKeyBackupActivation({
				serverVersion: '7',
				activeVersion: '6',
				hasDecryptionKey: true
			})
		).toBe('enable');
	});

	it('leaves an active, current backup alone', () => {
		expect(
			decideKeyBackupActivation({
				serverVersion: '7',
				activeVersion: '7',
				hasDecryptionKey: true
			})
		).toBe('active');
	});
});

describe('ensureKeyBackupActive', () => {
	it('enables an inactive backup once the decryption key is cached', async () => {
		const crypto = buildCrypto();

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'enabled'
		);
		expect(crypto.checkKeyBackupAndEnable).toHaveBeenCalledTimes(1);
	});

	it('does not touch an already active backup', async () => {
		const crypto = buildCrypto({
			getActiveSessionBackupVersion: vi.fn().mockResolvedValue('7')
		});

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'active'
		);
		expect(crypto.checkKeyBackupAndEnable).not.toHaveBeenCalled();
	});

	it('never creates a backup when the server has none', async () => {
		const crypto = buildCrypto({
			getKeyBackupInfo: vi.fn().mockResolvedValue(null),
			resetKeyBackup: vi.fn()
		});

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'no-server-backup'
		);
		expect(crypto.checkKeyBackupAndEnable).not.toHaveBeenCalled();
		expect(crypto.resetKeyBackup).not.toHaveBeenCalled();
	});

	it('leaves the unlock to the user-facing recovery when the key is missing', async () => {
		const crypto = buildCrypto({
			getSessionBackupPrivateKey: vi.fn().mockResolvedValue(null)
		});

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'needs-backup-key'
		);
		expect(crypto.checkKeyBackupAndEnable).not.toHaveBeenCalled();
	});

	it('reports a backup the SDK refuses to trust', async () => {
		const crypto = buildCrypto({}, null);

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'untrusted'
		);
	});

	/* matrix-js-sdk resolves checkKeyBackupAndEnable() with null, without
	   throwing, when its request for the server backup fails (offline). That is
	   not a backup the SDK refuses to trust. */
	it('reports a check that could not complete as an error, not as untrusted', async () => {
		const crypto = buildCrypto({
			checkKeyBackupAndEnable: vi.fn().mockResolvedValue(null)
		});
		const report = vi.fn();

		await expect(
			ensureKeyBackupActive(buildClient(crypto), report)
		).resolves.toBe('error');
		expect(report).toHaveBeenCalledWith({ result: 'error' });
	});

	it('does not keep a copy of the backup key it only checked for', async () => {
		const copy = new Uint8Array(32).fill(5);
		const crypto = buildCrypto({
			getSessionBackupPrivateKey: vi.fn().mockResolvedValue(copy)
		});

		await ensureKeyBackupActive(buildClient(crypto));

		expect(Array.from(copy).every((byte) => byte === 0)).toBe(true);
	});

	it('wipes the key copy even when another read fails', async () => {
		const copy = new Uint8Array(32).fill(5);
		const crypto = buildCrypto({
			getKeyBackupInfo: vi.fn().mockRejectedValue(new Error('offline')),
			getSessionBackupPrivateKey: vi.fn().mockResolvedValue(copy)
		});

		await expect(ensureKeyBackupActive(buildClient(crypto))).resolves.toBe(
			'error'
		);

		expect(Array.from(copy).every((byte) => byte === 0)).toBe(true);
	});

	it('never throws, and never reports key material', async () => {
		const crypto = buildCrypto({
			checkKeyBackupAndEnable: vi
				.fn()
				.mockRejectedValue(new Error(`leak ${KEY.join(',')}`))
		});
		const report = vi.fn();

		await expect(
			ensureKeyBackupActive(buildClient(crypto), report)
		).resolves.toBe('error');
		expect(report).toHaveBeenCalledWith({
			result: 'error',
			errorName: 'Error'
		});
		expect(JSON.stringify(report.mock.calls)).not.toContain(KEY.join(','));
	});

	it('reports no-crypto for a client without crypto', async () => {
		await expect(
			ensureKeyBackupActive(buildClient(undefined))
		).resolves.toBe('no-crypto');
	});
});
