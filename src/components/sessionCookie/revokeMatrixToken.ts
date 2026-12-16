import { getMatrixHomeserverUrl } from '../../resources/scripts/runtimeConfig';
import { getCurrentAuthSubject } from './currentAuthSubject';
import { MATRIX_ACCESS_TOKEN_STORAGE_KEY } from '../../utils/matrixStorageKeys';

/** Ends the session behind a token. Matrix logout deletes that token's device, so only use it on a
 * token of another device or after this browser was signed out. */
export const revokeMatrixToken = (homeserverUrl: string, accessToken: string) =>
	void fetch(`${homeserverUrl}/_matrix/client/v3/logout`, {
		method: 'POST',
		// Survives the navigation that usually follows sign-out.
		keepalive: true,
		headers: { Authorization: `Bearer ${accessToken}` }
	}).catch(() => undefined);

const warnDeviceLeftBehind = (reason: string | number) =>
	console.warn(
		`[matrix] The previous device could not be signed out (${reason}); it stays on the homeserver until it is deleted as stale.`
	);

/**
 * Ends the Matrix device whose token this browser persisted, once the Keycloak session is over.
 * Teardown calls it, when no Matrix client runs in the tab, just before it forgets the token and
 * the device id: the next sign-in asks for a new device, so a device left on the server would
 * never be used again, yet every room key would still be sent to it (B9). That is the case when
 * someone comes back after their session expired.
 *
 * While a Keycloak session is still valid it does nothing: a stale tab must not end the device
 * of a session that another tab has just signed in.
 *
 * It sends the request the SDK sends on "Abmelden", without `keepalive`: the login form follows in
 * place, or the redirect waits a second after sign-out. The token is gone from storage right
 * after, so a refusal cannot be retried; it is only reported (never with the token).
 */
export const revokePersistedMatrixDevice = (): void => {
	if (getCurrentAuthSubject() !== null) return;
	let accessToken: string | null = null;
	try {
		accessToken = localStorage.getItem(MATRIX_ACCESS_TOKEN_STORAGE_KEY);
	} catch {
		return;
	}
	const homeserverUrl = getMatrixHomeserverUrl();
	if (!accessToken || !homeserverUrl) return;
	void fetch(`${homeserverUrl}/_matrix/client/v3/logout`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${accessToken}` }
	}).then(
		(response) => {
			// 401: the device is already gone (signed out elsewhere, or deleted as stale).
			if (!response.ok && response.status !== 401) {
				warnDeviceLeftBehind(response.status);
			}
		},
		() => warnDeviceLeftBehind('network error')
	);
};
