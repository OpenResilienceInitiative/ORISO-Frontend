import {
	getValueFromCookie,
	hasAuthCookie
} from '../components/sessionCookie/accessSessionCookie';
import { parseJwt } from '../utils/parseJWT';

// Every composer render asks for the identity (useSyncExternalStore), i.e.
// on every keystroke; decoding the same JWT each time made typing on phones
// sluggish. The result depends on the token text alone, so the last few
// decoded tokens (access + refresh) are remembered.
const identityByToken = new Map<string, string | null>();
const IDENTITY_CACHE_SIZE = 4;

/** Drop cached JWTs when this document leaves its authenticated session. */
export const clearDraftAuthSessionCache = (): void => {
	identityByToken.clear();
};

const readIdentity = (token: string): string | null => {
	if (identityByToken.has(token)) {
		return identityByToken.get(token) ?? null;
	}
	const identity = decodeIdentity(token);
	if (identityByToken.size >= IDENTITY_CACHE_SIZE) {
		const oldest = identityByToken.keys().next().value;
		if (oldest !== undefined) identityByToken.delete(oldest);
	}
	identityByToken.set(token, identity);
	return identity;
};

function decodeIdentity(token: string): string | null {
	const { iss, sub, sid, session_state } = parseJwt(token);
	const session = sid || session_state;
	return [iss, sub, session].every(
		(value) => typeof value === 'string' && value.length > 0
	)
		? JSON.stringify([iss, sub, session])
		: null;
}

/** In-memory identity of the current App login, stable across token renewal. */
export const getDraftAuthSessionIdentity = (): string | null => {
	if (typeof document === 'undefined') return null;
	const accessIdentity = readIdentity(getValueFromCookie('keycloak'));
	if (hasAuthCookie('keycloak')) return accessIdentity;

	// A large access token can legitimately fall back to the storage mirror.
	// It must match a real refresh cookie to establish an active session.
	return hasAuthCookie('refreshToken') &&
		readIdentity(getValueFromCookie('refreshToken')) === accessIdentity
		? accessIdentity
		: null;
};
