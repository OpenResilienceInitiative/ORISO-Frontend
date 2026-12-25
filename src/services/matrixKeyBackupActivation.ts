import type { MatrixClient } from 'matrix-js-sdk';

/**
 * #2710 gap 4 (new device or browser): make sure this device actually USES
 * the account's server-side key backup (ADR-019) once it holds the backup
 * decryption key.
 *
 * Only while key backup is active does matrix-js-sdk (Rust crypto)
 * - upload the room keys this device receives to the encrypted backup, and
 * - download a missing room key from the backup by itself when a message
 *   fails to decrypt (its per-session backup downloader), so the message
 *   decrypts instead of staying "auf diesem Gerät nicht verfügbar".
 *
 * The SDK checks the backup once at start-up. A device that loads the backup
 * key later (recovery with the login password or the recovery key on a fresh
 * login) is not re-checked, so the backup stays inactive until the next
 * reload. This closes that gap. It never creates or replaces a backup:
 * creation stays with the silent bootstrap of ADR-019.
 *
 * Privacy: the backup stays end-to-end encrypted; this only asks the SDK to
 * use it. Nothing here logs or reports key material. The SDK can only say
 * whether this device holds the backup key by handing out a copy of it; that
 * copy is checked for presence and wiped at once.
 */

export type KeyBackupActivationDecision =
	| 'no-server-backup'
	| 'needs-backup-key'
	| 'enable'
	| 'active';

export type KeyBackupActivationResult =
	| 'active'
	| 'enabled'
	| 'untrusted'
	| 'no-server-backup'
	| 'needs-backup-key'
	| 'no-crypto'
	| 'error';

/** What one attempt did. Never carries key material or SDK error text. */
export interface KeyBackupActivationOutcome {
	result: KeyBackupActivationResult;
	errorName?: string;
}

export const decideKeyBackupActivation = ({
	serverVersion,
	activeVersion,
	hasDecryptionKey
}: {
	serverVersion: string | null;
	activeVersion: string | null;
	hasDecryptionKey: boolean;
}): KeyBackupActivationDecision => {
	if (!serverVersion) return 'no-server-backup';
	if (activeVersion === serverVersion) return 'active';
	// Without the key only the user can unlock the backup (password sign-in
	// or recovery key); the existing recovery prompts cover that.
	if (!hasDecryptionKey) return 'needs-backup-key';
	return 'enable';
};

/** How long sign-in and recovery wait for the activation before going on. */
export const KEY_BACKUP_ACTIVATION_TIMEOUT_MS = 10_000;

/** Never throws: a failed activation must not fail a sign-in or recovery. */
export const ensureKeyBackupActive = async (
	client: MatrixClient,
	report: (outcome: KeyBackupActivationOutcome) => void = () => undefined
): Promise<KeyBackupActivationResult> => {
	const done = (outcome: KeyBackupActivationOutcome) => {
		try {
			report(outcome);
		} catch {
			/* reporting must never break recovery */
		}
		return outcome.result;
	};
	const crypto = client.getCrypto();
	if (!crypto) return done({ result: 'no-crypto' });
	try {
		// Wipe the key copy as soon as its read settles, even if another read
		// rejects or stalls: only its presence is needed here.
		const [backupInfo, activeVersion, hasDecryptionKey] = await Promise.all(
			[
				crypto.getKeyBackupInfo(),
				crypto.getActiveSessionBackupVersion(),
				crypto.getSessionBackupPrivateKey().then((key) => {
					key?.fill(0);
					return key !== null;
				})
			]
		);
		const serverVersion = backupInfo?.version ?? null;
		const decision = decideKeyBackupActivation({
			serverVersion,
			activeVersion,
			hasDecryptionKey
		});
		if (decision !== 'enable') return done({ result: decision });
		// The SDK resolves null instead of throwing when it could not reach the
		// server backup (offline) or found none: the check did not complete.
		if (!(await crypto.checkKeyBackupAndEnable()))
			return done({ result: 'error' });
		const enabled =
			(await crypto.getActiveSessionBackupVersion()) === serverVersion;
		return done({ result: enabled ? 'enabled' : 'untrusted' });
	} catch (error) {
		return done({
			result: 'error',
			errorName: error instanceof Error ? error.name : undefined
		});
	}
};
