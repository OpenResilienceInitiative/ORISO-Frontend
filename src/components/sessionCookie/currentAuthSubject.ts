import { getValueFromCookie } from './accessSessionCookie';
import { parseJwt } from '../../utils/parseJWT';

/** The Keycloak subject of the signed-in session, or null once its access token has expired. */
export const getCurrentAuthSubject = (): string | null => {
	try {
		const keycloakToken = getValueFromCookie('keycloak');
		if (!keycloakToken) {
			return null;
		}

		const claims = parseJwt(keycloakToken) as unknown;
		if (typeof claims !== 'object' || claims === null) {
			return null;
		}
		const authClaims = claims as {
			exp?: unknown;
			sub?: unknown;
		};
		if (
			typeof authClaims.sub !== 'string' ||
			authClaims.sub.length === 0 ||
			typeof authClaims.exp !== 'number' ||
			authClaims.exp * 1000 <= Date.now()
		) {
			return null;
		}

		return authClaims.sub;
	} catch {
		return null;
	}
};
