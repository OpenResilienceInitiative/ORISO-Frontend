import { clearStoredDraftKeys } from '../../services/draftKeyStore';
import { sameTokenAccount } from '../../utils/tokenAccount';
import {
	guestSignInMaxAgeSeconds,
	removeGuestResumeWindow
} from './guestResumeStorage';
import {
	beginSession,
	currentSession,
	forgetSession,
	hasPeerSession,
	protectedId
} from './protectedSession';

const AUTH_STORAGE_KEYS: Record<string, string> = {
	keycloak: 'auth.keycloak',
	refreshToken: 'auth.refreshToken'
};

const getAuthStorageKey = (name: string) => AUTH_STORAGE_KEYS[name];

/**
 * Fired whenever the auth session is written or cleared here. Signing in does
 * not remount the providers above the router, so anything derived from the
 * token — first of all the user's tenant — has to be told to re-resolve.
 */
export const AUTH_SESSION_CHANGE_EVENT = 'oriso:auth-session-change';

const setAuthStorageValue = (name: string, value: string) => {
	const storageKey = getAuthStorageKey(name);
	if (!storageKey) return;

	try {
		window.localStorage.setItem(storageKey, value);
	} catch {
		// Keep cookie-only behavior if localStorage is unavailable.
	}
};

const getAuthStorageValue = (name: string) => {
	const storageKey = getAuthStorageKey(name);
	if (!storageKey) return '';

	try {
		return window.localStorage.getItem(storageKey) ?? '';
	} catch {
		return '';
	}
};

const removeAuthStorageValue = (name: string) => {
	const storageKey = getAuthStorageKey(name);
	if (!storageKey) return;

	try {
		window.localStorage.removeItem(storageKey);
	} catch {
		// Keep cookie cleanup working if localStorage is unavailable.
	}
};

/**
 * Session cookies are written by the frontend, so they cannot be HttpOnly (FE-H01).
 * SameSite=Strict and, on https, the secure flag are the part we can enforce here:
 * they keep the cookie out of cross-site requests and off plaintext connections.
 * The secure flag is omitted on http so local development keeps working.
 */
const getCookieSecurityAttributes = () => {
	const secure = window.location.protocol === 'https:' ? '; secure' : '';
	return `SameSite=Strict${secure}`;
};

const readCookieValue = (targetValue: string): string | null => {
	const targetName = targetValue + '=';
	let decodedCookie: string;
	try {
		decodedCookie = decodeURIComponent(document.cookie);
	} catch {
		// A single cookie with a stray `%` makes decodeURIComponent throw for
		// the whole jar. Reading raw still finds our own values, which are
		// written unencoded, and never takes a cookie write down with it.
		decodedCookie = document.cookie;
	}

	const ca = decodedCookie.split(';');

	for (let i = 0; i < ca.length; i++) {
		let c = ca[i];
		while (c.charAt(0) === ' ') {
			c = c.substring(1);
		}
		if (c.indexOf(targetName) === 0) {
			return c.substring(targetName.length, c.length);
		}
	}
	return null;
};

// A pending send must notice even an A → B → A login in another tab,
// before any storage event is delivered. Share only an opaque revision.
const ACCOUNT_REVISION = 'oriso.accountRevision';
export const getAccountRevision = () => {
	const fallback = readCookieValue(ACCOUNT_REVISION) ?? '';
	try {
		return (
			fallback +
			'/' +
			(window.localStorage.getItem(ACCOUNT_REVISION) ?? '')
		);
	} catch {
		return fallback;
	}
};

const notifyAuthSessionChange = (previous?: string, newSession = false) => {
	if (
		previous !== undefined &&
		(newSession ||
			!sameTokenAccount(previous, getValueFromCookie('keycloak')))
	) {
		const revision = crypto.getRandomValues(new Uint32Array(3)).join('-');
		try {
			window.localStorage.setItem(ACCOUNT_REVISION, revision);
		} catch {
			// Storage writes can be blocked independently of session cookies.
			document.cookie =
				ACCOUNT_REVISION +
				'=' +
				revision +
				';path=/;' +
				getCookieSecurityAttributes();
		}
	}
	window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
};

/**
 * Tokens belong in the cookie alone (#1071 task 5, #196): on the shared PCs
 * counselling agencies run, a mirrored copy in localStorage is a second thing
 * the next person at the machine can read, and unlike the cookie it is not
 * cleared by the browser's own session handling.
 *
 * The mirror is kept as a *fallback*, not as a default. Browsers silently drop
 * a cookie larger than roughly 4 KB, and a Keycloak access token carrying many
 * agency/consultant roles can cross that line — which is what the mirror was
 * introduced for (cb814cb0, "login failed after 273 merge"). So the write is
 * verified by reading it back: when the cookie holds the token, no copy is
 * stored and any earlier copy is dropped; only when the cookie did not survive
 * does the token fall back to Web Storage, keeping those users logged in.
 */
export const setValueInCookie = (
	name: string,
	value: string,
	path: string = '/'
) => {
	const previous = name === 'keycloak' ? getValueFromCookie(name) : undefined;
	// A cookie rewrite must never persist the in-memory bearer.
	if (getAuthStorageKey(name) && protectedId()) return;
	// A live-chat guest's sign-in may outlive the browser for a short window
	// (`guestResumeWindow`); every other cookie ends with the browser.
	const maxAge = getAuthStorageKey(name)
		? guestSignInMaxAgeSeconds(
				name === 'keycloak' ? value : readCookieValue('keycloak')
			)
		: null;
	document.cookie = `${name}=${value};path=${path};${getCookieSecurityAttributes()}${
		maxAge === null ? '' : `;max-age=${maxAge}`
	}`;

	if (!getAuthStorageKey(name)) {
		return;
	}

	if (readCookieValue(name) === value) {
		removeAuthStorageValue(name);
	} else {
		setAuthStorageValue(name, value);
	}
	notifyAuthSessionChange(previous);
};

export const deleteCookieByName = (name: string, path: string = '/') => {
	const previous = name === 'keycloak' ? getValueFromCookie(name) : undefined;
	document.cookie = `${name}=; path=${path}; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
	removeAuthStorageValue(name);

	if (getAuthStorageKey(name)) {
		notifyAuthSessionChange(previous);
	}
};

export const getValueFromCookie = (targetValue: string) => {
	if (getAuthStorageKey(targetValue) && protectedId()) {
		return targetValue === 'keycloak'
			? (currentSession()?.access ?? '')
			: '';
	}
	return readCookieValue(targetValue) ?? getAuthStorageValue(targetValue);
};

export const acceptProtectedGrant = async (
	access: string,
	refresh: string,
	isCurrent: () => boolean
) => {
	const previous = getValueFromCookie('keycloak');
	if (!(await beginSession(access, refresh, isCurrent))) return false;
	// This is a new login. A prior guest's expired window or invite link
	// must not be inherited on a shared browser.
	removeGuestResumeWindow();
	for (const name of Object.keys(AUTH_STORAGE_KEYS)) {
		document.cookie =
			name + '=; Path=/; Max-Age=0; Secure; SameSite=Strict';
		removeAuthStorageValue(name);
	}
	try {
		window.localStorage.removeItem('auth.access_token_valid_until');
		window.localStorage.removeItem('auth.refresh_token_valid_until');
	} catch {
		// Expiry for this login is kept in memory.
	}
	notifyAuthSessionChange(previous, true);
	return true;
};

/**
 * Cookie-only variant: no localStorage mirror fallback. Use it where the
 * question is "is there an auth session *right now*" — during sign-out the
 * cookie is removed first and the mirror may lag, so `getValueFromCookie`
 * would still answer with the stale token.
 */
export const hasAuthCookie = (name: string): boolean => {
	if (getAuthStorageKey(name) && protectedId()) {
		return name === 'keycloak' && Boolean(currentSession());
	}
	return Boolean(readCookieValue(name));
};

export const removeAllCookies = (allowlist: string[] = []) => {
	if (hasPeerSession()) return;
	const previous = getValueFromCookie('keycloak');
	forgetSession();
	// #3140: the kept draft key must not outlive the login.
	void clearStoredDraftKeys();
	const retainedCookies = [
		...allowlist,
		...(process.env.REACT_APP_COOKIES_ALLOWEDLIST ?? '').split(',')
	];

	document.cookie.split(';').forEach(function (c) {
		const name = c.trim().split('=')[0];
		if (retainedCookies.includes(name)) return;

		document.cookie =
			name + '=;path=/; expires=Thu, 27 May 1992 08:32:00 MET;';
	});

	Object.keys(AUTH_STORAGE_KEYS).forEach((name) => {
		if (!retainedCookies.includes(name)) {
			removeAuthStorageValue(name);
		}
	});

	notifyAuthSessionChange(previous);
};
