import { useEffect, useState, useSyncExternalStore } from 'react';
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

const publish = (consent: MediaAiConsent) => {
	consents.set(consent.roomId, consent);
	listeners.forEach((listener) => listener());
	return consent;
};

export const getCachedMediaAiConsent = (
	roomId: string | undefined
): MediaAiConsent | undefined => (roomId ? consents.get(roomId) : undefined);

export const loadMediaAiConsent = (roomId: string): Promise<MediaAiConsent> => {
	const cached = consents.get(roomId);
	if (cached) return Promise.resolve(cached);
	let read = reads.get(roomId);
	if (!read) {
		read = apiGetMediaAiConsent(roomId)
			.then(publish)
			.finally(() => reads.delete(roomId));
		reads.set(roomId, read);
	}
	return read;
};

/**
 * A change decides at once which pictures the AI may still get. Also after a
 * failed request: the server may have stored it before the answer got lost.
 */
const change = (roomId: string, request: Promise<MediaAiConsent>) =>
	request.then(publish).finally(() => forgetSenderAiConsents(roomId));

export const giveMediaAiConsent = (roomId: string) =>
	change(roomId, apiGiveMediaAiConsent(roomId));

export const revokeMediaAiConsent = (roomId: string) =>
	change(roomId, apiRevokeMediaAiConsent(roomId));

export const subscribeMediaAiConsents = (listener: () => void) => {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
};

/** Logout and tests. */
export const forgetMediaAiConsents = () => {
	consents.clear();
	reads.clear();
	forgetSenderAiConsents();
	listeners.forEach((listener) => listener());
};

export type MediaAiConsentStatus = 'loading' | 'ready' | 'error';

export interface MediaAiConsentState {
	consent: MediaAiConsent | undefined;
	status: MediaAiConsentStatus;
}

/**
 * The consent for one room, loaded when `enabled`. `error` when the server
 * could not be asked; the caller then treats it as "not given".
 */
export const useMediaAiConsent = (
	roomId: string | undefined,
	enabled: boolean
): MediaAiConsentState => {
	const consent = useSyncExternalStore(subscribeMediaAiConsents, () =>
		getCachedMediaAiConsent(roomId)
	);
	const [failedRoom, setFailedRoom] = useState<string | null>(null);
	useEffect(() => {
		if (!enabled || !roomId || consent) return;
		let current = true;
		loadMediaAiConsent(roomId).catch(() => {
			if (current) setFailedRoom(roomId);
		});
		return () => {
			current = false;
		};
	}, [consent, enabled, roomId]);
	return {
		consent,
		status: consent ? 'ready' : failedRoom === roomId ? 'error' : 'loading'
	};
};
