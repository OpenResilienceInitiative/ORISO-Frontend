import type { MatrixClient } from 'matrix-js-sdk';
import { appConfig } from '../utils/appConfig';

export type DeviceDehydrationResult =
	| 'started'
	| 'disabled'
	| 'unsupported'
	| 'not-ready'
	| 'no-crypto'
	| 'error';

/** What one attempt did. Never carries key material or SDK error text. */
export interface DeviceDehydrationOutcome {
	result: DeviceDehydrationResult;
	errorName?: string;
}

/** Where an attempt was started; only the recovery scopes must park a device. */
export type DeviceDehydrationContext = 'recovery' | 'setup' | 'startup';

/**
 * #439 MSC3814 "dehydrated devices". A dehydrated device is a sleeping
 * pseudo-device parked server-side; its secret sits in secret storage behind
 * the recovery key, so the server cannot read it. Senders encrypt Megolm room
 * keys to it like to any device, so messages sent while the user has no active
 * device are still delivered to it. On the next real login the client
 * *rehydrates* it — reads the accumulated to-device messages (the room keys)
 * and the whole offline gap becomes readable — then parks a fresh one.
 *
 * This matters because our clients' normal pattern is weeks-long login pauses:
 * without dehydration, everything sent during a gap is permanently
 * undecryptable after the Megolm cutover.
 *
 * `startDehydration({ rehydrate: true })` does the whole cycle in one call:
 * rehydrate the existing device, create a new dehydration key if needed
 * (stored in secret storage), create a fresh dehydrated device, and schedule
 * periodic re-creation. It must only run once cross-signing + secret storage
 * are set up (the dehydration key lives in 4S), and only when the server
 * supports MSC3814 — hence the two guards.
 *
 * The dehydration itself is matrix-js-sdk (Apache-2.0); we only choose when to
 * start it, behind the `enableDeviceDehydration` release toggle. Hard-depends
 * on #437 key backup / secret storage. Best-effort: must never break login.
 *
 * @returns what happened, for logging/telemetry — never throws.
 */
export const startDeviceDehydration = async (
	client: MatrixClient,
	enabled: boolean,
	report: (outcome: DeviceDehydrationOutcome) => void = () => undefined
): Promise<DeviceDehydrationResult> => {
	const done = (outcome: DeviceDehydrationOutcome) => {
		try {
			report(outcome);
		} catch {
			/* reporting must never break login */
		}
		return outcome.result;
	};
	if (!enabled) {
		return done({ result: 'disabled' });
	}
	const crypto = client.getCrypto?.();
	if (!crypto) {
		return done({ result: 'no-crypto' });
	}
	try {
		if (!(await crypto.isDehydrationSupported())) {
			return done({ result: 'unsupported' });
		}
		// The dehydration key is stored in secret storage; without 4S set up
		// (i.e. before the user has completed recovery setup) we can't start.
		if (!(await crypto.isSecretStorageReady())) {
			return done({ result: 'not-ready' });
		}
		await crypto.startDehydration({ rehydrate: true });
		return done({ result: 'started' });
	} catch (error) {
		// Only the class name: SDK messages may name devices or keys.
		return done({
			result: 'error',
			errorName: error instanceof Error ? error.name : 'NonErrorThrown'
		});
	}
};

const QUIET_RESULTS: ReadonlySet<DeviceDehydrationResult> = new Set([
	'started',
	'disabled',
	'unsupported'
]);

/**
 * B3: a recovery scope that does not park a device leaves the counsellor
 * unable to read enquiries sent while they are offline, and used to do so
 * silently. Log every outcome; raise an error report when a recovery or
 * setup scope, where the key is in hand, still did not start.
 */
export const reportDeviceDehydrationOutcome = (
	context: DeviceDehydrationContext,
	outcome: DeviceDehydrationOutcome,
	sinks: {
		log: (line: string) => void;
		postError: (report: {
			name: string;
			message: string;
			level: 'WARN';
		}) => Promise<void>;
	} = {
		log: (line) => console.info(line),
		// Loaded on demand: the error API touches window at import time.
		postError: (report) =>
			import('../api/apiPostError').then(async ({ apiPostError }) => {
				await apiPostError(report);
			})
	}
): void => {
	const suffix = outcome.errorName ? ` (${outcome.errorName})` : '';
	sinks.log(
		`[e2ee] device dehydration (${context}): ${outcome.result}${suffix}`
	);
	if (context === 'startup' || QUIET_RESULTS.has(outcome.result)) return;
	void sinks
		.postError({
			name: 'DeviceDehydrationNotStarted',
			message: `context=${context} result=${outcome.result}${
				outcome.errorName ? ` error=${outcome.errorName}` : ''
			}`,
			level: 'WARN'
		})
		.catch(() => undefined);
};

/**
 * FE#2637 (B3): the dehydration key lives in secret storage, and this app
 * serves the secret-storage key only inside a recovery scope
 * (`withSecretStorageKeys`). A fresh login gets a new device with an empty
 * crypto store, so it must rehydrate while that scope is open: right after
 * recovery (password or recovery key) or the first setup. Outside a scope
 * this only succeeds once the SDK has cached the key on this device.
 */
export const startConfiguredDeviceDehydration = (
	client: MatrixClient,
	context: DeviceDehydrationContext = 'startup'
): Promise<DeviceDehydrationResult> =>
	startDeviceDehydration(
		client,
		appConfig?.releaseToggles?.enableDeviceDehydration === true,
		(outcome) => reportDeviceDehydrationOutcome(context, outcome)
	);
