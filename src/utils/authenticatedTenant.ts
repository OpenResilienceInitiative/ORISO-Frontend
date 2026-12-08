import {
	AUTH_SESSION_CHANGE_EVENT,
	getValueFromCookie
} from '../components/sessionCookie/accessSessionCookie';
import { parseJwt } from './parseJWT';

const tenantIdOf = (accessToken: string): number | null => {
	const claim = parseJwt(accessToken)?.tenantId;
	// Keycloak serialises the claim as a number on some realms and as a string
	// on others; both mean the same tenant.
	const tenantId =
		typeof claim === 'number'
			? claim
			: typeof claim === 'string' && claim.trim() !== ''
				? Number(claim)
				: Number.NaN;

	return Number.isFinite(tenantId) && tenantId > 0 ? tenantId : null;
};

// #2860: this is a `useSyncExternalStore` snapshot, read on every render of
// every message; decoding the token once per token is enough.
let lastToken: string | null = null;
let lastTenantId: number | null = null;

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
export const getAuthenticatedTenantId = (): number | null => {
	const accessToken = getValueFromCookie('keycloak');
	if (!accessToken) {
		return null;
	}
	if (accessToken === lastToken) return lastTenantId;
	lastToken = accessToken;
	lastTenantId = tenantIdOf(accessToken);
	return lastTenantId;
};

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
export const getAuthenticatedAccountIdentity = (): string | null => {
	const subject = parseJwt(getValueFromCookie('keycloak') ?? '')?.sub;
	return typeof subject === 'string' && subject
		? JSON.stringify([subject, getAuthenticatedTenantId()])
		: null;
};

/** A browser preference outlives token refreshes and belongs to one issuer. */
export const getAuthenticatedPreferenceIdentity = (): string | null => {
	const claims = parseJwt(getValueFromCookie('keycloak') ?? '');
	const issuer = claims?.iss;
	const subject = claims?.sub;
	return typeof issuer === 'string' &&
		issuer &&
		typeof subject === 'string' &&
		subject
		? JSON.stringify([issuer, subject, getAuthenticatedTenantId()])
		: null;
};
