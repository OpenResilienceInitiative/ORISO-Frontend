import isString from 'lodash/isString';
import { parseJwt } from './parseJWT';

type AccountClaims = { tenantId?: number | string; sub?: string; iss?: string };

// Token serials and expiration change during refresh. The account does not.
// Keycloak may issue the same tenant ID as a number or a string.
export const tokenAccount = (token: string) => {
	const claims: AccountClaims = parseJwt(token) ?? {};
	const id = isString(claims.tenantId)
		? Number(claims.tenantId)
		: claims.tenantId;
	const tenantId = Number.isFinite(id) && id > 0 ? id : null;
	const issuer = (isString(claims.iss) && claims.iss) || null;
	const subject = (isString(claims.sub) && claims.sub) || null;
	const identity = subject
		? JSON.stringify([issuer, subject, tenantId])
		: null;
	return { tenantId, issuer, identity };
};

export const sameTokenAccount = (previous: string, next: string) => {
	if (previous === next) return true;
	if (!previous || !next) return false;
	const { identity } = tokenAccount(previous);
	return !!identity && identity === tokenAccount(next).identity;
};

// A refresh rotates the JWT, while a fresh login gets a different session ID.
export const tokenSessionScope = (token: string): string | null => {
	const { iss, sid } = parseJwt(token) ?? {};
	if (!isString(iss) || !iss.trim() || !isString(sid) || !sid.trim()) {
		return null;
	}
	return JSON.stringify([iss, sid]);
};

export const sameSessionToken = (before: string, current: string) => {
	if (before === current) return true;
	const scope = tokenSessionScope(before);
	return Boolean(
		scope &&
			scope === tokenSessionScope(current) &&
			sameTokenAccount(before, current)
	);
};
