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
	getAccountRevision,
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
	syncGuestReturn,
	dropSessionMemory,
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
	it('publishes the return selector only for a confirmed window, never extending on a reload', async () => {
		await login();
		const until = Date.now() + 120000;
		request.mockResolvedValueOnce({
			ok: true,
			status: 200,
			json: async () => ({ remainingMs: until - Date.now() + 30 })
		});
		await syncGuestReturn(until);
		const sent = JSON.parse(request.mock.calls.at(-1)[1].body);
		expect(sent.remainingMs).toBeGreaterThan(110000);
		expect(sent.remainingMs).toBeLessThanOrEqual(120000);
		expect(sent.until).toBeUndefined();
		const selectorName = '__Host-oriso-return';
		expect(cookies.get(selectorName)).toBe(selector);
		expect(
			writes.find((v) => v.startsWith(selectorName + '=' + selector))
		).toContain('Expires=' + new Date(until).toUTCString());
		dropSessionMemory();
		cookies.delete(SESSION_SELECTOR);
		await restoreSession();
		expect(request).toHaveBeenLastCalledWith(
			'/app-session/return',
			expect.objectContaining({ body: '{}' })
		);
		expect(protectedId()).toBe(selector);
		expect(cookies.get(SESSION_SELECTOR)).toBe(selector);
		expect(
			writes.filter((v) => v.startsWith(selectorName + '=' + selector))
		).toHaveLength(1);
		await syncGuestReturn(0);
		expect(cookies.has(selectorName)).toBe(false);
		expect(currentSession()?.id).toBe(selector);
	});
	it('cannot reinstall a return selector after sign-out or session replacement', async () => {
		await login();
		const until = Date.now() + 10000;
		let finish!: () => void;
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				finish = () =>
					resolve({
						ok: true,
						status: 200,
						json: async () => ({
							remainingMs: until - Date.now() + 30
						})
					});
			})
		);
		const pending = syncGuestReturn(until);
		removeAllCookies();
		finish();
		await pending;
		expect(protectedId()).toBeNull();
		expect(cookies.has('__Host-oriso-return')).toBe(false);
	});
	it('keeps a denied or unavailable guest return out of persistent storage', async () => {
		await login();
		request.mockResolvedValueOnce({ ok: false, status: 403 });
		await syncGuestReturn(Date.now() + 10000);
		request.mockRejectedValueOnce(new Error('offline'));
		await syncGuestReturn(Date.now() + 10000);
		expect(cookies.has('__Host-oriso-return')).toBe(false);
		expect(currentSession()?.id).toBe(selector);
	});

	it('does not inherit a previous guest expiry or their return link on a fresh protected login', async () => {
		saved.set(
			'oriso.liveChat.resumeUntil',
			JSON.stringify({
				sub: 'retired',
				until: Date.now() - 1,
				origin: '/invite/previous'
			})
		);
		await login();
		expect(saved.has('oriso.liveChat.resumeUntil')).toBe(false);
	});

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
			referrerPolicy: 'origin'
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
	it('never falls back to storage when a tab cannot use localStorage', async () => {
		const denied = () => {
			throw new Error('Storage unavailable');
		};
		vi.stubGlobal('localStorage', {
			removeItem: denied,
			setItem: denied,
			getItem: denied
		});
		expect(await login()).toBe(true);
		expect(currentSession()?.id).toBe(selector);
		expect(getValueFromCookie('refreshToken')).toBe('');
		expect(
			getTokenExpiryFromLocalStorage().accessTokenValidUntilTime
		).toBeGreaterThan(Date.now());
		expect(getDraftAuthSessionIdentity()).toBeTruthy();
		removeAllCookies();
		expect(getValueFromCookie('keycloak')).toBe('');
	});

	it('keeps account changes visible even when the new login is for the same person', async () => {
		await login();
		const previous = currentSession();
		const previousRevision = getAccountRevision();
		request.mockResolvedValue(good(response(other, token('new'))));
		await login();
		expect(currentSession()).not.toBe(previous);
		expect(getAccountRevision()).not.toBe(previousRevision);
		expect(currentSession()?.id).toBe(other);
		expect(getDraftAuthSessionIdentity()).toBe(
			JSON.stringify(['issuer', 'user', 'new'])
		);
		const [, options] = request.mock.calls.find(
			([url]) => url === '/app-session/end'
		);
		expect(options.headers['X-Oriso-Session']).toBe(selector);
	});

	it('stops startup before a replaced selector could be mistaken for an anonymous session', async () => {
		cookies.set(SESSION_SELECTOR, selector);
		request.mockImplementationOnce(async () => {
			cookies.set(SESSION_SELECTOR, other);
			return good();
		});
		await expect(restoreSession()).rejects.toThrow();
		expect(currentSession()).toBeNull();
		expect(protectedId()).toBe(other);
	});
	it('an old tab never clears or revokes the replacing login', async () => {
		await login();
		cookies.set(SESSION_SELECTOR, other);
		removeAllCookies();
		expect(protectedId()).toBe(other);
		expect(getValueFromCookie('keycloak')).toBe('');
		expect(
			request.mock.calls.some(([path]) => path === '/app-session/end')
		).toBe(false);
	});
	it('drops a retired selector only on an explicit response from the session service', async () => {
		cookies.set(SESSION_SELECTOR, selector);
		request.mockResolvedValueOnce({ ok: false, status: 404 });
		await expect(restoreSession()).rejects.toThrow();
		expect(protectedId()).toBe(selector);
		request.mockResolvedValueOnce({
			ok: false,
			status: 410,
			headers: new Headers({ 'X-Oriso-Session-Mode': 'off' })
		});
		await restoreSession();
		expect(protectedId()).toBeNull();
	});

	it('leaves legacy sign-out available after the protected session is gone', async () => {
		await login();
		await endSession(selector);
		removeAllCookies();
		setValueInCookie('keycloak', token('legacy'));
		expect(getValueFromCookie('keycloak')).toBe(token('legacy'));
	});
});
