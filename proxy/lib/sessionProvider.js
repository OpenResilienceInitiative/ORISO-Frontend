const { createRemoteJWKSet, jwtVerify, errors } = require('jose');

class InvalidSession extends Error {}

// Only use the installation's own Keycloak realm. A request can never supply
// an origin, a token URL, a client, a grant type or signing keys.
function createProvider({ issuer, fetchImpl = fetch, jwks }) {
	const url = new URL(issuer);
	if (
		url.protocol !== 'https:' ||
		url.username ||
		url.password ||
		!/^\/(?:auth\/)?realms\/[a-zA-Z0-9._-]+$/.test(url.pathname) ||
		issuer !== url.origin + url.pathname
	)
		throw new Error('Invalid session issuer');
	const base = issuer + '/protocol/openid-connect/';
	const keys =
		jwks ??
		createRemoteJWKSet(new URL(base + 'certs'), { timeoutDuration: 3000 });

	async function verify(token) {
		let claims;
		try {
			const result = await jwtVerify(token, keys, {
				issuer,
				algorithms: ['RS256'],
				requiredClaims: ['exp', 'sub', 'sid', 'azp', 'typ']
			});
			claims = result.payload;
		} catch (error) {
			if (
				error instanceof errors.JWTExpired ||
				error instanceof errors.JWTInvalid ||
				error instanceof errors.JWTClaimValidationFailed ||
				error instanceof errors.JWSInvalid ||
				error instanceof errors.JWSSignatureVerificationFailed ||
				error instanceof errors.JOSEAlgNotAllowed
			) {
				throw new InvalidSession();
			}
			throw new Error('Identity check unavailable');
		}
		const { sub, sid, azp, typ, tenantId, exp } = claims;
		const roles = claims.realm_access?.roles ?? [];
		if (
			!Array.isArray(roles) ||
			roles.some((role) => typeof role !== 'string')
		)
			throw new InvalidSession();
		if (
			azp !== 'app' ||
			typ !== 'Bearer' ||
			!Number.isSafeInteger(exp) ||
			![sub, sid].every((v) => typeof v === 'string' && v.trim()) ||
			(tenantId != null &&
				typeof tenantId !== 'string' &&
				!Number.isSafeInteger(tenantId))
		) {
			throw new InvalidSession();
		}
		return {
			identity: JSON.stringify([
				issuer,
				sub,
				sid,
				tenantId ?? null,
				roles.includes('consultant')
			]),
			subject: sub,
			expires: exp * 1000
		};
	}

	function submit(route, refresh, extra = {}) {
		return fetchImpl(base + route, {
			method: 'POST',
			credentials: 'omit',
			cache: 'no-store',
			redirect: 'error',
			signal: AbortSignal.timeout(5000),
			body: new URLSearchParams({
				client_id: 'app',
				refresh_token: refresh,
				...extra
			})
		});
	}

	async function renew(identity, refresh) {
		const now = Date.now();
		const reply = await submit('token', refresh, {
			grant_type: 'refresh_token'
		});
		if (
			reply.status === 400 &&
			(await reply.json()).error === 'invalid_grant'
		) {
			throw new InvalidSession();
		}
		if (reply.status !== 200)
			throw new Error('Sign-in service unavailable');
		const data = await reply.json();
		if (
			![data.access_token, data.refresh_token].every(
				(t) => typeof t === 'string' && t && t.length <= 32768
			) ||
			![data.expires_in, data.refresh_expires_in].every(
				(n) => Number.isSafeInteger(n) && n > 0
			)
		) {
			throw new InvalidSession();
		}
		const verified = await verify(data.access_token);
		if (verified.identity !== identity) throw new InvalidSession();
		return {
			identity,
			subject: verified.subject,
			access: data.access_token,
			refresh: data.refresh_token,
			accessUntil: Math.min(
				verified.expires,
				now + data.expires_in * 1000
			),
			refreshUntil: now + data.refresh_expires_in * 1000
		};
	}

	return {
		async begin(access, refresh) {
			return renew((await verify(access)).identity, refresh);
		},
		renew,
		async guest(origin, { subject, access }) {
			// The realm uses "user" for both permanent and guest accounts.
			// Ask the signed-in user's status without touching queue presence.
			const reply = await fetchImpl(
				origin + '/service/users/live-chat-account/conversion',
				{
					method: 'GET',
					credentials: 'omit',
					cache: 'no-store',
					redirect: 'error',
					headers: { Authorization: 'Bearer ' + access },
					signal: AbortSignal.timeout(3000)
				}
			);
			if (reply.status === 401 || reply.status === 403) return false;
			if (reply.status !== 200)
				throw new Error('Guest status unavailable');
			const data = await reply.json();
			return (
				data.userId === subject &&
				data.finishedOrigin === false &&
				['ELIGIBLE', 'PROMOTION_PENDING'].includes(data.state)
			);
		},
		async end(refresh) {
			const response = await submit('logout', refresh);
			if (!response.ok) throw new Error('Sign-out unavailable');
		}
	};
}

module.exports = { createProvider, InvalidSession };
