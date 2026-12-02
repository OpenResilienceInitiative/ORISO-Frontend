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
 * use it. Nothing here reads, logs or reports key material.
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
		const [backupInfo, activeVersion, decryptionKey] = await Promise.all([
			crypto.getKeyBackupInfo(),
			crypto.getActiveSessionBackupVersion(),
			crypto.getSessionBackupPrivateKey()
		]);
		const serverVersion = backupInfo?.version ?? null;
		const decision = decideKeyBackupActivation({
			serverVersion,
			activeVersion,
			hasDecryptionKey: decryptionKey !== null
		});
		if (decision !== 'enable') return done({ result: decision });
		await crypto.checkKeyBackupAndEnable();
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
