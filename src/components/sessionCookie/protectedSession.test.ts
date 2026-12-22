// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	getValueFromCookie,
	hasAuthCookie,
	removeAllCookies,
	setValueInCookie,
	acceptProtectedGrant
} from './accessSessionCookie';
import { getTokenExpiryFromLocalStorage } from './accessSessionLocalStorage';
import {
	protectedId,
	currentSession,
	restoreSession,
	renewSession,
	SESSION_SELECTOR,
	endSession
} from './protectedSession';
import { apiKeycloakLogout } from '../../api/apiLogoutKeycloak';
import { getDraftAuthSessionIdentity } from '../../services/draftAuthSession';
import { getAppSessionScope } from './observeAppSession';

vi.mock('../../resources/scripts/endpoints', () => ({ endpoints: {} }));

const request = vi.fn();
const selector = 'a'.repeat(32);
const other = 'b'.repeat(32);
const token = (sid = 'one', padding = '') =>
	'header.' +
	btoa(JSON.stringify({ iss: 'issuer', sub: 'user', sid, padding })) +
	'.test';
const response = (id = selector, access = token()) => ({
	id,
	access,
	accessUntil: Date.now() + 100000,
	refreshUntil: Date.now() + 200000
});
const cookies = new Map<string, string>();
const writes: string[] = [];
const saved = new Map<string, string>();
const browser = {
	getItem: (k: string) => saved.get(k) ?? null,
	removeItem: (k: string) => saved.delete(k),
	setItem: (k: string, v: string) => saved.set(k, v)
};
const original = Object.getOwnPropertyDescriptor(document, 'cookie');
const location = window.location;
const login = (isCurrent = () => true) =>
	acceptProtectedGrant('initial-grant', 'initial-refresh', isCurrent);
const good = (value = response()) => ({
	status: 200,
	ok: true,
	json: async () => value
});

beforeEach(() => {
	cookies.clear();
	writes.length = 0;
	saved.clear();
	Object.defineProperty(document, 'cookie', {
		configurable: true,
		get: () => [...cookies].map(([k, v]) => k + '=' + v).join('; '),
		set: (value: string) => {
			writes.push(value);
			const [name, ...parts] = value.split(';')[0].split('=');
			const v = parts.join('=');
			if (!v) cookies.delete(name);
			else cookies.set(name, v);
		}
	});
	Object.defineProperty(window, 'location', {
		configurable: true,
		value: {
			...location,
			protocol: 'https:',
			origin: 'https://app.example.test'
		}
	});
	vi.stubGlobal('localStorage', browser);
	vi.stubGlobal('fetch', request.mockReset().mockResolvedValue(good()));
});
afterEach(() => {
	removeAllCookies();
	if (original) Object.defineProperty(document, 'cookie', original);
	else Reflect.deleteProperty(document, 'cookie');
	Object.defineProperty(window, 'location', {
		configurable: true,
		value: location
	});
	vi.unstubAllGlobals();
});

describe('protected grants', () => {
	it('keeps large tokens out of cookies and web storage and hands drafts the live identity', async () => {
		cookies.set('keycloak', 'previous');
		cookies.set('refreshToken', 'old');
		saved.set('auth.keycloak', 'previous');
		saved.set('auth.refreshToken', 'old');
		const access = token('one', 'x'.repeat(7000));
		const session = response(selector, access);
		request.mockResolvedValue(good(session));
		expect(await login()).toBe(true);
		expect(protectedId()).toBe(selector);
		expect(getValueFromCookie('keycloak')).toBe(access);
		expect(getValueFromCookie('refreshToken')).toBe('');
		expect(hasAuthCookie('keycloak')).toBe(true);
		expect(getDraftAuthSessionIdentity()).toBe(
			JSON.stringify(['issuer', 'user', 'one'])
		);
		expect(getAppSessionScope()?.stable).toBe(true);
		expect(
			getTokenExpiryFromLocalStorage().refreshTokenValidUntilTime
		).toBe(session.refreshUntil);
		expect([...cookies.keys()]).not.toContain('keycloak');
		expect([...cookies.keys()]).not.toContain('refreshToken');
		expect([...saved.keys()].filter((k) => k.startsWith('auth.'))).toEqual(
			[]
		);
		const all = JSON.stringify([writes, [...saved]]);
		for (const value of [access, 'initial-grant', 'initial-refresh'])
			expect(all).not.toContain(value);
		expect(
			writes.find((v) => v.startsWith(SESSION_SELECTOR + '=' + selector))
		).toMatch(/Secure.*SameSite=Strict/);
		expect(request.mock.calls[0][0]).toBe('/app-session/begin');
		expect(request.mock.calls[0][1]).toMatchObject({
			method: 'POST',
			credentials: 'same-origin',
			cache: 'no-store',
			redirect: 'error',
			referrerPolicy: 'no-referrer'
		});
		expect(request.mock.calls[1][0]).toBe('/app-session/resume');
	});
	it('never falls back to writing a bearer when the server or the cookie confirmation fails', async () => {
		request
			.mockResolvedValueOnce(good())
			.mockResolvedValueOnce({ status: 401, ok: false });
		await expect(login()).rejects.toThrow();
		expect(protectedId()).toBeNull();
		expect(getValueFromCookie('keycloak')).toBe('');
		expect(saved.has('auth.refreshToken')).toBe(false);
		request.mockRejectedValueOnce(new Error('offline'));
		await expect(login()).rejects.toThrow();
		expect(protectedId()).toBeNull();
	});
	it('does not adopt a cancelled login and releases its private cookie', async () => {
		let active = true;
		request.mockImplementationOnce(async () => {
			active = false;
			return good();
		});
		expect(await login(() => active)).toBe(false);
		expect(currentSession()).toBeNull();
		expect(request.mock.calls.at(-1)?.[0]).toBe('/app-session/end');
	});
	it('restores a page from the public revision and keeps it during a transient outage', async () => {
		cookies.set(SESSION_SELECTOR, selector);
		request.mockResolvedValueOnce({ ok: false, status: 503 });
		await expect(restoreSession()).rejects.toThrow();
		expect(protectedId()).toBe(selector);
		await restoreSession();
		expect(currentSession()?.access).toBe(token());
		request.mockResolvedValueOnce({ ok: false, status: 401 });
		await restoreSession();
		expect(protectedId()).toBeNull();
		expect(currentSession()).toBeNull();
	});
	it('ignores a late refresh after the other tab switches accounts', async () => {
		await login();
		request.mockImplementationOnce(async () => {
			cookies.set(SESSION_SELECTOR, other);
			return good();
		});
		expect(await renewSession(() => true)).toBe(false);
		expect(getValueFromCookie('keycloak')).toBe('');
		expect(protectedId()).toBe(other);
	});
	it('keeps a late refresh from undoing sign-out and closes the matching server login once', async () => {
		await login();
		let complete: (value: ReturnType<typeof good>) => void;
		request.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					complete = resolve;
				})
		);
		const pending = renewSession(() => true);
		const ending = apiKeycloakLogout();
		removeAllCookies();
		complete!(good());
		await ending;
		expect(await pending).toBe(false);
		expect(protectedId()).toBeNull();
		expect(currentSession()).toBeNull();
		expect(
			request.mock.calls.filter(([url]) => url === '/app-session/end')
		).toHaveLength(1);
	});
	it('does not extend a protected login into legacy storage during sign-in cookie rewrites', async () => {
		await login();
		setValueInCookie('keycloak', token());
		expect(cookies.has('keycloak')).toBe(false);
		expect(saved.has('auth.keycloak')).toBe(false);
	});
	it('leaves legacy sign-out available after the protected session is gone', async () => {
		await login();
		await endSession(selector);
		removeAllCookies();
		setValueInCookie('keycloak', token('legacy'));
		expect(getValueFromCookie('keycloak')).toBe(token('legacy'));
	});
});
