import {
	AUTH_SESSION_CHANGE_EVENT,
	getValueFromCookie
} from '../components/sessionCookie/accessSessionCookie';
import { tokenAccount } from './tokenAccount';

// #2860: this is a useSyncExternalStore snapshot, read on every render of
// every message. Decode each access token once for all identity checks.
let lastToken: string | null = null;
let lastAccount: ReturnType<typeof tokenAccount> | null = null;
const currentAccount = () => {
	const token = getValueFromCookie('keycloak');
	if (token !== lastToken) {
		lastToken = token;
		lastAccount = token ? tokenAccount(token) : null;
	}
	return lastAccount;
};

/**
 * The tenant the *signed-in* user belongs to, taken from the access token.
 *
 * Under single-domain multitenancy the host says nothing about the tenant: every
 * Träger is served from the same domain, so the subdomain only ever resolves to
 * the main tenant. The token is the one place that names the user's own tenant,
 * and the backend gates features against exactly that (a counsellor of tenant 14
 * was offered the Gesprächskreis of tenant 1 and got a bare 403 on create).
 *
 * `null` means "no session": an anonymous visitor, or a token without the claim.
 */
export const getAuthenticatedTenantId = (): number | null =>
	currentAccount()?.tenantId ?? null;

/**
 * Notifies when the auth session changes, so tenant-derived state can be
 * re-resolved. Signing in does not remount the providers above the router —
 * without this the app keeps the tenant it resolved on the login screen.
 */
export const subscribeToAuthenticatedTenant = (listener: () => void) => {
	window.addEventListener(AUTH_SESSION_CHANGE_EVENT, listener);
	return () =>
		window.removeEventListener(AUTH_SESSION_CHANGE_EVENT, listener);
};

/** Identity scope for async account work; access-token refreshes keep the same key. */
export const getAuthenticatedAccountIdentity = (): string | null =>
	currentAccount()?.identity ?? null;

/** A browser preference outlives token refreshes and belongs to one issuer. */
export const getAuthenticatedPreferenceIdentity = (): string | null => {
	const account = currentAccount();
	return account?.issuer ? account.identity : null;
};
