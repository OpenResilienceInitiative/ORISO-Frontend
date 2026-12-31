/**
 * Client side of the matrix-content-scanner protocol
 * (epic ORISO-Admin#366 phase 2, issue #1072, ADR-019).
 *
 * ADR-019 promises a fail-closed scan: an unchecked or rejected file must be
 * inaccessible, not merely hidden. That promise was written while Matrix
 * crypto was off, when a proxying scanner could simply read the file. E2EE is
 * permanently on now, so a plain proxy sees ciphertext and would clear
 * everything it cannot understand.
 *
 * The scanner therefore offers an encrypted-media path: the client seals the
 * file's decryption keys to the scanner's published public key and POSTs them,
 * and the scanner fetches, decrypts, scans and only then releases the file.
 *
 * Two rules hold everywhere in this module:
 *
 *   1. **Never in the clear.** The protocol also accepts an unsealed `file`
 *      body. We do not use it. If the public key cannot be fetched, the media
 *      stays blocked — we do not trade the file keys for a preview.
 *   2. **No verdict means blocked.** Every failure — unreachable scanner,
 *      timeout, unparseable answer, media repository down — resolves to a
 *      verdict that keeps the file away from the user.
 *
 * The module is inert until an environment configures a scanner URL.
 */
import {
	getMediaScannerAiUrl,
	getMediaScannerAiVerdictUrl,
	getMediaScannerUrl,
	isMediaImageCheckConfigured
} from '../resources/scripts/runtimeConfig';
import { getMatrixClientService } from './matrixClientRegistry';
import {
	decryptMatrixAttachment,
	type MatrixEncryptedFile
} from '../utils/matrixEncryptedAttachment';
import {
	deadlineSignal,
	MEDIA_TRANSFER_TIMEOUT_MS
} from '../utils/mediaDeadline';

/**
 * `safe` carries locally decrypted bytes from a verified scanner download.
 * `blocked` means the scanner judged the file and rejected it. `error` keeps
 * the media withheld when a verdict or verified download is unavailable.
 */
export type MediaScanOutcome =
	| { verdict: 'safe'; data: ArrayBuffer }
	| { verdict: 'blocked'; reason: string }
	| { verdict: 'error'; reason: string };

/** Verdicts the scanner returns about the file itself, rather than about its own health. */
const REJECTION_REASONS = ['MCS_MEDIA_NOT_CLEAN', 'MCS_MIME_TYPE_FORBIDDEN'];

const isTrustedScannerOrigin = (base: string, homeserver: string): boolean => {
	try {
		const scannerUrl = new URL(base, globalThis.location?.href);
		const homeserverUrl = new URL(homeserver);
		return (
			(scannerUrl.protocol === 'https:' ||
				scannerUrl.protocol === 'http:') &&
			scannerUrl.origin === homeserverUrl.origin
		);
	} catch {
		return false;
	}
};

const MXC_PREFIX = 'mxc://';

/** One public key per scanner deployment: the AI path has its own. */
const publicKeyRequests = new Map<string, Promise<string>>();

const trimBase = (value: string | undefined): string =>
	(value || '').replace(/\/+$/, '');

const scannerBaseUrl = (): string => trimBase(getMediaScannerUrl());

/** Whether this environment routes media through a content scanner at all. */
export const isMediaContentScannerEnabled = (): boolean =>
	Boolean(scannerBaseUrl());

/** Whether images are also judged by the AI image check, not only for viruses. */
export const isMediaImageCheckEnabled = (): boolean =>
	isMediaContentScannerEnabled() && isMediaImageCheckConfigured();

const parseMxcUri = (
	contentUrl: string
): { serverName: string; mediaId: string } | null => {
	if (!contentUrl?.startsWith(MXC_PREFIX)) {
		return null;
	}
	const [serverName, mediaId] = contentUrl
		.substring(MXC_PREFIX.length)
		.split('/');
	if (!serverName || !mediaId) {
		return null;
	}
	return { serverName, mediaId };
};

/**
 * Scanner URL for unencrypted media, or `null` when there is nothing to route
 * to — callers then keep their previous path. Legacy media from before the
 * E2EE migration reaches the same scanner through this endpoint.
 */
export const getScannedMediaDownloadPath = (
	contentUrl: string
): string | null => {
	const base = scannerBaseUrl();
	if (!base) {
		return null;
	}
	const mxc = parseMxcUri(contentUrl);
	if (!mxc) {
		return null;
	}
	return `${base}/download/${mxc.serverName}/${mxc.mediaId}`;
};

/** A key is a few bytes; no large file is behind it. */
const KEY_TIMEOUT_MS = 30_000;

const fetchScannerPublicKey = async (base: string): Promise<string> => {
	const response = await fetch(`${base}/public_key`, {
		redirect: 'error',
		signal: deadlineSignal(KEY_TIMEOUT_MS)
	});
	if (!response.ok) {
		throw new Error(
			`Content scanner public key request failed: ${response.status}`
		);
	}
	const payload = await response.json();
	const publicKey = payload?.public_key;
	if (typeof publicKey !== 'string' || !publicKey) {
		throw new Error('Content scanner returned no public key');
	}
	return publicKey;
};

/**
 * The key is stable for the lifetime of a scanner deployment, so it is fetched
 * once per session. A failed fetch is not remembered — the next attachment
 * tries again rather than staying blocked because of one bad moment.
 */
const getScannerPublicKey = (base: string): Promise<string> => {
	let request = publicKeyRequests.get(base);
	if (!request) {
		request = fetchScannerPublicKey(base).catch((error) => {
			publicKeyRequests.delete(base);
			throw error;
		});
		publicKeyRequests.set(base, request);
	}
	return request;
};

/** Test seam; also lets a re-login pick up a redeployed scanner. */
export const resetMediaContentScannerSession = (): void => {
	publicKeyRequests.clear();
};

const sealRequestBody = async (
	payload: unknown,
	publicKey: string
): Promise<{ ciphertext: string; mac: string; ephemeral: string }> => {
	const { Curve25519PublicKey, PkEncryption, initAsync } = await import(
		'@matrix-org/matrix-sdk-crypto-wasm'
	);
	await initAsync();
	const encryption = PkEncryption.fromKey(new Curve25519PublicKey(publicKey));
	const sealed = encryption.encryptString(JSON.stringify(payload)).toBase64();
	return {
		ciphertext: sealed.ciphertext,
		mac: sealed.mac,
		ephemeral: sealed.ephemeralKey
	};
};

const readRejectionReason = async (response: Response): Promise<string> => {
	try {
		const payload = await response.json();
		return typeof payload?.reason === 'string' ? payload.reason : '';
	} catch {
		return '';
	}
};

/**
 * What one scanner deployment answered, before a caller words it as a
 * verdict. `rejected` is a judgement on the file; `failed` is the scanner (or
 * the way to it) not judging at all.
 */
type ScannerAnswer =
	| { kind: 'released'; data: ArrayBuffer }
	| { kind: 'rejected'; reason: string }
	| { kind: 'failed'; reason: string };

/** The Matrix session the scanner request may use, if it is trusted. */
const scannerSession = (
	base: string
): { client: MatrixClientLike; accessToken: string } | { reason: string } => {
	const client = getMatrixClientService()?.getClient();
	const accessToken = client?.getAccessToken();
	if (!client || !accessToken) {
		return { reason: 'matrix-session-unavailable' };
	}
	if (!isTrustedScannerOrigin(base, client.getHomeserverUrl())) {
		return { reason: 'untrusted-scanner-origin' };
	}
	return { client, accessToken };
};

type MatrixClientLike = {
	getAccessToken: () => string | null;
	getHomeserverUrl: () => string;
};

const askScanner = async (
	base: string,
	encryptedFile: MatrixEncryptedFile,
	signal?: AbortSignal
): Promise<ScannerAnswer> => {
	const session = scannerSession(base);
	if ('reason' in session) {
		return { kind: 'failed', reason: session.reason };
	}
	const { client, accessToken } = session;

	let encryptedBody;
	try {
		const publicKey = await getScannerPublicKey(base);
		encryptedBody = await sealRequestBody(
			{ file: encryptedFile },
			publicKey
		);
	} catch (error) {
		// Deliberately no unsealed fallback: a preview is not worth handing the
		// file keys to whatever sits between the client and the scanner.
		return {
			kind: 'failed',
			reason: `key-forwarding-unavailable: ${(error as Error)?.message}`
		};
	}

	// Key retrieval can outlive the active Matrix session. Do not submit
	// credentials for an attachment owned by a previous login.
	if (
		getMatrixClientService()?.getClient() !== client ||
		client.getAccessToken() !== accessToken
	) {
		return { kind: 'failed', reason: 'matrix-session-unavailable' };
	}
	// So can the consent (#2976): withdrawn meanwhile, the file stays here.
	if (signal?.aborted) {
		return { kind: 'failed', reason: 'no-longer-wanted' };
	}

	let response: Response;
	try {
		response = await fetch(`${base}/download_encrypted`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'Authorization': `Bearer ${accessToken}`
			},
			body: JSON.stringify({ encrypted_body: encryptedBody }),
			redirect: 'error',
			signal
		});
	} catch (error) {
		return {
			kind: 'failed',
			reason: `scanner-unreachable: ${(error as Error)?.message}`
		};
	}

	if (response.ok) {
		let ciphertext: ArrayBuffer;
		try {
			ciphertext = await response.arrayBuffer();
		} catch (error) {
			return {
				kind: 'failed',
				reason: `unreadable-response: ${(error as Error)?.message}`
			};
		}
		try {
			const data = await decryptMatrixAttachment(
				ciphertext,
				encryptedFile
			);
			return { kind: 'released', data };
		} catch {
			return { kind: 'failed', reason: 'invalid-encrypted-response' };
		}
	}

	const reason = await readRejectionReason(response);
	if (REJECTION_REASONS.includes(reason)) {
		return { kind: 'rejected', reason };
	}

	// Everything else — 401/404/500/502, or a body we cannot parse — is the
	// scanner failing to judge, not the file being cleared.
	return {
		kind: 'failed',
		reason: reason || `scan-failed-${response.status}`
	};
};

/** `askScanner`, given up after the deadline or once `signal` aborts. */
const askScannerWithDeadline = async (
	base: string,
	encryptedFile: MatrixEncryptedFile,
	timeoutMs: number,
	signal?: AbortSignal
): Promise<ScannerAnswer> => {
	const controller = new AbortController();
	const stop = () => controller.abort();
	const stopped = new Promise<ScannerAnswer>((resolve) => {
		controller.signal.addEventListener('abort', () =>
			resolve({ kind: 'failed', reason: 'scan-stopped' })
		);
	});
	if (signal?.aborted) stop();
	signal?.addEventListener('abort', stop);
	const deadline = setTimeout(() => {
		// A key request that stalled must not hold up the next attempt too.
		publicKeyRequests.delete(base);
		stop();
	}, timeoutMs);
	try {
		return await Promise.race([
			askScanner(base, encryptedFile, controller.signal),
			stopped
		]);
	} finally {
		clearTimeout(deadline);
		signal?.removeEventListener('abort', stop);
	}
};

/**
 * Ask the scanner for a file the client cannot show without it.
 *
 * Resolves rather than throws: every caller has to render *something*, and a
 * thrown error is far too easy to swallow into an accidental reveal.
 */
export const downloadScannedEncryptedMedia = async (
	encryptedFile: MatrixEncryptedFile
): Promise<MediaScanOutcome> => {
	const base = scannerBaseUrl();
	if (!base) {
		return { verdict: 'error', reason: 'no-scanner-configured' };
	}
	const answer = await askScannerWithDeadline(
		base,
		encryptedFile,
		MEDIA_TRANSFER_TIMEOUT_MS
	);
	switch (answer.kind) {
		case 'released':
			return { verdict: 'safe', data: answer.data };
		case 'rejected':
			return { verdict: 'blocked', reason: answer.reason };
		default:
			return { verdict: 'error', reason: answer.reason };
	}
};

/**
 * Outcome of the AI image check path (#2976). Each maps to one state in the
 * chat:
 *
 * - `safe`: ClamAV and the AI cleared it; plaintext from the verified download.
 * - `notSafe`: withheld from everyone. `retryable` when the refusal could not
 *   be explained (verdict missing or unreadable): it is still withheld
 *   (fail-closed), but asking again may explain it.
 * - `uncertain`: the AI could not decide; anyone may fetch it at own risk.
 * - `unreachable`: nothing judged it (AI path not deployed, down, or the
 *   check itself unavailable); retry, or fetch it at own risk.
 */
export type MediaAiScanOutcome =
	| { state: 'safe'; data: ArrayBuffer }
	| { state: 'notSafe'; reason: string; retryable: boolean }
	| { state: 'uncertain'; reason: string }
	| { state: 'unreachable'; reason: string };

const AI_VERDICTS = [
	'clean',
	'virus',
	'unsafe',
	'uncertain',
	'unavailable'
] as const;
type AiVerdict = (typeof AI_VERDICTS)[number];

/** A verdict is a stored answer; one that takes longer is not coming. */
const VERDICT_TIMEOUT_MS = 15_000;

/** `null` whenever the verdict cannot be read: the caller fails closed. */
const fetchAiVerdict = async (
	contentUrl: string | undefined
): Promise<AiVerdict | null> => {
	const base = trimBase(getMediaScannerAiVerdictUrl());
	const mxc = parseMxcUri(contentUrl || '');
	if (!base || !mxc) {
		return null;
	}
	const session = scannerSession(base);
	if ('reason' in session) {
		return null;
	}
	// Covers the answer's body too: it can stall as well.
	const controller = new AbortController();
	const deadline = setTimeout(() => controller.abort(), VERDICT_TIMEOUT_MS);
	try {
		const response = await fetch(
			`${base}/${encodeURIComponent(mxc.serverName)}/${encodeURIComponent(mxc.mediaId)}`,
			{
				headers: { Authorization: `Bearer ${session.accessToken}` },
				redirect: 'error',
				signal: controller.signal
			}
		);
		if (!response.ok) {
			return null;
		}
		const verdict = (await response.json())?.verdict;
		return AI_VERDICTS.includes(verdict) ? verdict : null;
	} catch {
		return null;
	} finally {
		clearTimeout(deadline);
	}
};

/** Longer than the scanner route itself waits for the AI (120 s). */
const AI_SCAN_TIMEOUT_MS = 130_000;

/**
 * Fetch a picture through the AI image check path (#2976). Only for rooms
 * whose Träger switched the check on for the chat type; the recipient's
 * client decides that. With the path not deployed the picture stays withheld
 * — never routed through the virus-only scanner behind the person's back.
 * Aborting `signal` keeps a file that was not sent yet from being sent.
 */
export const downloadAiScannedEncryptedMedia = async (
	encryptedFile: MatrixEncryptedFile,
	signal?: AbortSignal
): Promise<MediaAiScanOutcome> => {
	const base = trimBase(getMediaScannerAiUrl());
	if (!base) {
		return { state: 'unreachable', reason: 'no-ai-scanner-configured' };
	}
	const answer = await askScannerWithDeadline(
		base,
		encryptedFile,
		AI_SCAN_TIMEOUT_MS,
		signal
	);
	if (answer.kind === 'released') {
		return { state: 'safe', data: answer.data };
	}
	if (answer.kind === 'failed') {
		return { state: 'unreachable', reason: answer.reason };
	}
	if (answer.reason !== 'MCS_MEDIA_NOT_CLEAN') {
		// A forbidden file type is a judgement of its own; no verdict to ask.
		return { state: 'notSafe', reason: answer.reason, retryable: false };
	}
	const verdict = await fetchAiVerdict(encryptedFile.url);
	switch (verdict) {
		case 'virus':
		case 'unsafe':
			return { state: 'notSafe', reason: verdict, retryable: false };
		case 'uncertain':
			return { state: 'uncertain', reason: verdict };
		case 'unavailable':
			return { state: 'unreachable', reason: 'ai-check-unavailable' };
		default:
			// Unknown, unreadable, or "clean" for a file that was refused:
			// withheld, but it may be asked again.
			return {
				state: 'notSafe',
				reason: `verdict-${verdict ?? 'unavailable'}`,
				retryable: true
			};
	}
};

/** Whether "download at your own risk" has a virus-checked path to use. */
export const isOwnRiskDownloadAvailable = (): boolean =>
	isMediaContentScannerEnabled();

/**
 * "Download at your own risk" (#2976, amends ADR-019 fail-closed): the same
 * file through the virus-only scanner. Only offered from the uncertain and
 * unreachable states, after the person confirmed it.
 */
export const downloadOwnRiskEncryptedMedia = (
	encryptedFile: MatrixEncryptedFile
): Promise<MediaScanOutcome> => downloadScannedEncryptedMedia(encryptedFile);
