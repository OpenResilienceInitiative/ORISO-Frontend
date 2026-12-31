import { beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	getAuthenticatedAccountIdentity,
	getAuthenticatedTenantId
} from './authenticatedTenant';

const cookie = vi.hoisted((): { value: string | null } => ({ value: null }));
const parseJwt = vi.hoisted(() => vi.fn());

vi.mock('../components/sessionCookie/accessSessionCookie', () => ({
	AUTH_SESSION_CHANGE_EVENT: 'oriso:auth-session-change',
	getValueFromCookie: () => cookie.value
}));
vi.mock('./parseJWT', () => ({ parseJwt }));

describe('getAuthenticatedTenantId', () => {
	beforeEach(() => {
		cookie.value = null;
		parseJwt.mockReset();
	});

	it('distinguishes issuers even with the same subject and tenant', () => {
		cookie.value = 'issuer-a';
		parseJwt.mockReturnValue({ sub: 'user', iss: 'a', tenantId: 3 });
		const original = getAuthenticatedAccountIdentity();
		cookie.value = 'refreshed';
		parseJwt.mockReturnValue({ sub: 'user', iss: 'a', tenantId: '3' });
		expect(getAuthenticatedAccountIdentity()).toBe(original);
		cookie.value = 'issuer-b';
		parseJwt.mockReturnValue({ sub: 'user', iss: 'b', tenantId: 3 });
		expect(getAuthenticatedAccountIdentity()).not.toBe(original);
	});

	it('is null without a session', () => {
		expect(getAuthenticatedTenantId()).toBeNull();
		expect(parseJwt).not.toHaveBeenCalled();
	});

	// #2860: it is a useSyncExternalStore snapshot, read on every render of every
	// message; the token is decoded once, not on each read.
	it('decodes one token once and answers later reads from it', () => {
		cookie.value = 'token-a';
		parseJwt.mockReturnValue({ tenantId: '14' });

		expect(getAuthenticatedTenantId()).toBe(14);
		expect(getAuthenticatedTenantId()).toBe(14);
		expect(getAuthenticatedTenantId()).toBe(14);
		expect(parseJwt).toHaveBeenCalledTimes(1);
	});

	it('decodes again when the token changes', () => {
		cookie.value = 'token-b';
		parseJwt.mockReturnValue({ tenantId: 3 });
		expect(getAuthenticatedTenantId()).toBe(3);

		cookie.value = 'token-c';
		parseJwt.mockReturnValue({ tenantId: 'not a tenant' });
		expect(getAuthenticatedTenantId()).toBeNull();
		expect(parseJwt).toHaveBeenCalledTimes(2);
	});
});
