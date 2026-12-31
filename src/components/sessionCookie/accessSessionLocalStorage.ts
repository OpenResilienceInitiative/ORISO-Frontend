import { currentSession, protectedId } from './protectedSession';

export const ACCESS_TOKEN_VALID_UNTIL_KEY = 'auth.access_token_valid_until';
export const REFRESH_TOKEN_VALID_UNTIL_KEY = 'auth.refresh_token_valid_until';

export type LocalStorageKey =
	| typeof ACCESS_TOKEN_VALID_UNTIL_KEY
	| typeof REFRESH_TOKEN_VALID_UNTIL_KEY;

export const getLocalStorageItem = (key: LocalStorageKey): string => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
};

export const removeLocalStorageItem = (key: LocalStorageKey): void => {
	try {
		localStorage.removeItem(key);
	} catch {
		// Browser policy can deny storage while cookie cleanup is available.
	}
};

export const setTokenExpiryInLocalStorage = (
	key: LocalStorageKey,
	expiresInMs: number
) => {
	const validUntilTime = new Date().getTime() + expiresInMs * 1000;
	localStorage.setItem(key, validUntilTime.toString());
};

export const getTokenExpiryFromLocalStorage = () => {
	if (protectedId()) {
		const session = currentSession();
		return {
			accessTokenValidUntilTime: session?.accessUntil ?? 0,
			refreshTokenValidUntilTime: session?.refreshUntil ?? 0
		};
	}
	return {
		accessTokenValidUntilTime: parseInt(
			getLocalStorageItem(ACCESS_TOKEN_VALID_UNTIL_KEY) ?? '0'
		),
		refreshTokenValidUntilTime: parseInt(
			getLocalStorageItem(REFRESH_TOKEN_VALID_UNTIL_KEY) ?? '0'
		)
	};
};

export const removeTokenExpiryFromLocalStorage = () => {
	removeLocalStorageItem(ACCESS_TOKEN_VALID_UNTIL_KEY);
	removeLocalStorageItem(REFRESH_TOKEN_VALID_UNTIL_KEY);
};
