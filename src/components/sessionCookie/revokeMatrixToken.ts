import { getMatrixHomeserverUrl } from '../../resources/scripts/runtimeConfig';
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

/**
 * Ends the Matrix device whose token this browser persisted. Sign-out calls it just before it
 * forgets the token and the device id: the next sign-in asks for a new device, so a device left
 * on the server would never be used again, yet every room key would still be sent to it (B9).
 *
 * The running client signs its own device out; this covers the tab where none runs, the usual
 * case when someone comes back after their session expired. When both end the same device, the
 * second request is answered 401 and changes nothing.
 */
export const revokePersistedMatrixDevice = (): void => {
	let accessToken: string | null = null;
	try {
		accessToken = localStorage.getItem(MATRIX_ACCESS_TOKEN_STORAGE_KEY);
	} catch {
		return;
	}
	const homeserverUrl = getMatrixHomeserverUrl();
	if (accessToken && homeserverUrl) {
		revokeMatrixToken(homeserverUrl, accessToken);
	}
};
