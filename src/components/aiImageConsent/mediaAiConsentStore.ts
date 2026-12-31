import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
	apiGetMediaAiConsent,
	apiGiveMediaAiConsent,
	apiRevokeMediaAiConsent,
	type MediaAiConsent
} from '../../api/apiMediaAiConsent';
import { forgetSenderAiConsents } from '../../services/mediaAiSenderConsent';

/**
 * #2976: the person's consent to the AI image check, per room, cached in
 * memory for the session. The server (UserService) is the record; this only
 * spares a request per picture. A failed read is not cached.
 */
const consents = new Map<string, MediaAiConsent>();
const reads = new Map<string, Promise<MediaAiConsent>>();
const listeners = new Set<() => void>();

/** The running change of a room: the next one waits, so the last one counts. */
const changes = new Map<string, Promise<unknown>>();
/** Rooms whose consent the person took back; the server may not know yet. */
const withdrawn = new Set<string>();
/** How often a room was changed: an answer asked for before is out of date. */
const versions = new Map<string, number>();
/** Counts logouts: an answer asked for before belongs to someone else. */
let login = 0;

const notify = () => listeners.forEach((listener) => listener());

const publish = (consent: MediaAiConsent) => {
	consents.set(consent.roomId, consent);
	notify();
	return consent;
};

const assertSameLogin = (askedIn: number) => {
	if (askedIn !== login) throw new Error('Logged out meanwhile');
};

export const getCachedMediaAiConsent = (
	roomId: string | undefined
): MediaAiConsent | undefined => (roomId ? consents.get(roomId) : undefined);

/**
 * Whether a picture may go out without asking. Not from the moment the person
 * takes the consent back, even while (or if) the server does not store that.
 */
export const isMediaAiConsentGiven = (roomId: string): boolean =>
	!withdrawn.has(roomId) && consents.get(roomId)?.consented === true;

export const loadMediaAiConsent = (roomId: string): Promise<MediaAiConsent> => {
	const cached = consents.get(roomId);
	if (cached) return Promise.resolve(cached);
	let read = reads.get(roomId);
	if (!read) {
		const askedIn = login;
		const version = versions.get(roomId);
		read = apiGetMediaAiConsent(roomId)
			.then((consent) => {
				assertSameLogin(askedIn);
				const newer =
					versions.get(roomId) !== version && consents.get(roomId);
				return newer || publish(consent);
			})
			.finally(() => {
				if (reads.get(roomId) === read) reads.delete(roomId);
			});
		reads.set(roomId, read);
	}
	return read;
};

/**
 * A change decides at once which pictures the AI may still get. Also after a
 * failed request: the server may have stored it before the answer got lost.
 */
const change = (
	roomId: string,
	request: (roomId: string) => Promise<MediaAiConsent>
): Promise<MediaAiConsent> => {
	const askedIn = login;
	versions.set(roomId, (versions.get(roomId) ?? 0) + 1);
	const run = () => {
		assertSameLogin(askedIn);
		return request(roomId);
	};
	const before = changes.get(roomId);
	const changed = (before ? before.then(run, run) : run())
		.then((consent) => {
			assertSameLogin(askedIn);
			return publish(consent);
		})
		.finally(() => {
			if (changes.get(roomId) === changed) changes.delete(roomId);
			forgetSenderAiConsents(roomId);
			notify();
		});
	changes.set(roomId, changed);
	notify();
	return changed;
};

export const giveMediaAiConsent = (roomId: string) => {
	const given = change(roomId, apiGiveMediaAiConsent);
	const version = versions.get(roomId);
	return given.then((consent) => {
		// Unless it was taken back again while this was being stored.
		if (versions.get(roomId) === version) withdrawn.delete(roomId);
		notify();
		return consent;
	});
};

/** Holds back pictures at once; if storing it fails, they ask again. */
export const revokeMediaAiConsent = (roomId: string) => {
	withdrawn.add(roomId);
	return change(roomId, apiRevokeMediaAiConsent);
};

export const subscribeMediaAiConsents = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/** Logout and tests. */
export const forgetMediaAiConsents = () => {
	login += 1;
	consents.clear();
	reads.clear();
	changes.clear();
	withdrawn.clear();
	versions.clear();
	forgetSenderAiConsents();
	notify();
};

export type MediaAiConsentStatus = 'loading' | 'ready' | 'error';

export interface MediaAiConsentState {
	consent: MediaAiConsent | undefined;
	status: MediaAiConsentStatus;
	/** Taken back here, but the server did not store that. */
	withdrawalFailed: boolean;
	/** Asks the server again after an `error`. */
	retry: () => void;
}

/**
 * The consent for one room, loaded when `enabled`. `error` when the server
 * could not be asked; the caller then treats it as "not given". A consent that
 * was taken back is shown as not given from that moment, as the gate treats it.
 */
export const useMediaAiConsent = (
	roomId: string | undefined,
	enabled: boolean
): MediaAiConsentState => {
	const consent = useSyncExternalStore(subscribeMediaAiConsents, () =>
		getCachedMediaAiConsent(roomId)
	);
	const isWithdrawn = useSyncExternalStore(subscribeMediaAiConsents, () =>
		Boolean(
			roomId &&
				consents.get(roomId)?.consented &&
				!isMediaAiConsentGiven(roomId)
		)
	);
	const isChanging = useSyncExternalStore(subscribeMediaAiConsents, () =>
		Boolean(roomId && changes.has(roomId))
	);
	const [failedRoom, setFailedRoom] = useState<string | null>(null);
	useEffect(() => {
		if (!enabled || !roomId || consent || failedRoom === roomId) return;
		let current = true;
		loadMediaAiConsent(roomId).catch(() => {
			if (current) setFailedRoom(roomId);
		});
		return () => {
			current = false;
		};
	}, [consent, enabled, failedRoom, roomId]);
	const retry = useCallback(() => setFailedRoom(null), []);
	return {
		consent:
			consent && isWithdrawn
				? { ...consent, consented: false, consentedAt: null }
				: consent,
		withdrawalFailed: isWithdrawn && !isChanging,
		retry,
		status: consent ? 'ready' : failedRoom === roomId ? 'error' : 'loading'
	};
};
