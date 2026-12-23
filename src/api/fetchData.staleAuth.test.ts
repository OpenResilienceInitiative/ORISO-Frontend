// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

import * as protectedSession from '../components/sessionCookie/protectedSession';
import * as auth from '../components/auth/auth';
import { setAppConfig } from '../utils/appConfig';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from './fetchData';

const logout = vi.fn();
vi.mock('../components/logout/logout', () => ({
	logout: (...args: unknown[]) => logout(...args)
}));

const reload = vi.fn();

const setPathname = (pathname: string) => {
	Object.defineProperty(window, 'location', {
		configurable: true,
		writable: true,
		value: { ...window.location, pathname, reload }
	});
};

// jsdom's AbortSignal is not the one the platform Request constructor accepts,
// so stand in a minimal Request that only records url, init and headers.
class TestRequest {
	url: string;
	headers: Headers;
	signal: AbortSignal;

	constructor(
		url: string,
		init: { headers?: HeadersInit; signal: AbortSignal }
	) {
		this.url = url;
		this.headers = new Headers(init.headers);
		this.signal = init.signal;
	}
}

const headerOf = (call: unknown[], name: string) => {
	const request = call[0] as TestRequest;
	return request.headers.get(name);
};

beforeEach(() => {
	document.cookie = 'keycloak=stale';
	setPathname('/registration');
	vi.stubGlobal('Request', TestRequest);
});

afterEach(() => {
	document.cookie = 'keycloak=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

describe('protected App on wake', () => {
	const old = {
		id: 'p'.repeat(32),
		access: 'short',
		accessUntil: Date.now() - 15,
		refreshUntil: Date.now() + 300000
	};
	const write = (signal?: AbortSignal, timeout?: number) =>
		fetchData({
			url: 'https://api.test.local/service/users/sessions/room',
			method: FETCH_METHODS.POST,
			signal,
			timeout,
			bodyData: '{}'
		});
	const ready = { ...old, access: 'fresh', accessUntil: Date.now() + 300000 };
	let active = old;
	const transport = vi.fn();
	const pending = vi.fn();

	beforeEach(() => {
		active = old;
		transport
			.mockReset()
			.mockResolvedValue(new Response(null, { status: 204 }));
		pending.mockReset();
		vi.stubGlobal('fetch', transport);
		vi.spyOn(protectedSession, 'currentSession').mockImplementation(
			() => active
		);
		vi.spyOn(protectedSession, 'protectedId').mockImplementation(
			() => active.id
		);
		vi.spyOn(auth, 'refreshForRequest').mockImplementation(pending);
		document.cookie = 'keycloak=short';
	});
	afterEach(() => {
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('submits the write once after the scheduled wake-up renewal finished', async () => {
		const gate = Promise.withResolvers<void>();
		pending.mockReturnValue(gate.promise);
		const result = write();
		expect(transport).not.toHaveBeenCalled();
		active = ready;
		gate.resolve();
		await result;
		expect(transport).toHaveBeenCalledOnce();
		expect(headerOf(transport.mock.calls[0], 'Authorization')).toBe(
			'Bearer fresh'
		);
	});
	it('does not send an anonymous write from a tab that lost its login', async () => {
		vi.mocked(protectedSession.currentSession).mockReturnValue(null);
		await expect(write()).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(transport).not.toHaveBeenCalled();
	});

	it('never submits the delayed write on a different login', async () => {
		pending.mockImplementation(async () => {
			active = { ...ready, id: 's'.repeat(32) };
		});
		await expect(write()).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(transport).not.toHaveBeenCalled();
		expect(logout).not.toHaveBeenCalled();
	});
	it('does not send an expired bearer during a temporary outage', async () => {
		pending.mockResolvedValue(undefined);
		await expect(write()).rejects.toThrow(
			'Token refresh temporarily unavailable'
		);
		expect(transport).not.toHaveBeenCalled();
		expect(logout).not.toHaveBeenCalled();
	});
	it.each(['cancel', 'timeout'])(
		'keeps %s while waiting for renewal',
		async (reason) => {
			vi.useFakeTimers();
			const gate = Promise.withResolvers<void>();
			pending.mockReturnValue(gate.promise);
			const controller = new AbortController();
			const failure = expect(
				write(controller.signal, 50)
			).rejects.toThrow(
				reason === 'cancel' ? FETCH_ERRORS.ABORT : FETCH_ERRORS.TIMEOUT
			);
			if (reason === 'cancel') controller.abort();
			else await vi.advanceTimersByTimeAsync(60);
			await failure;
			active = ready;
			gate.resolve();
			await vi.advanceTimersByTimeAsync(0);
			expect(transport).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		}
	);
	it('does not retry a protected write anonymously on the registration page', async () => {
		active = ready;
		document.cookie = 'keycloak=fresh';
		transport.mockResolvedValue(new Response(null, { status: 401 }));
		await expect(write()).rejects.toThrow(FETCH_ERRORS.UNAUTHORIZED);
		expect(transport).toHaveBeenCalledOnce();
		expect(logout).not.toHaveBeenCalled();
	});

	it('discards a late 401 after another account took over', async () => {
		active = ready;
		document.cookie = 'keycloak=fresh';
		setPathname('/sessions');
		transport.mockImplementationOnce(async () => {
			active = { ...ready, id: 'x'.repeat(32) };
			return new Response(null, { status: 401 });
		});
		await expect(write()).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(logout).not.toHaveBeenCalled();
	});
});

describe('a 401 belongs to the login that submitted the request', () => {
	const jwt = (iat: number, overrides: object) =>
		'h.' +
		btoa(
			JSON.stringify({
				iss: 'example',
				sid: 'first',
				sub: 'one',
				tenantId: 1,
				iat,
				...overrides
			})
		) +
		'.s';
	it.each([
		['different-session', { sid: 'second' }],
		['different-revision', {}],
		['different-tenant', { tenantId: 2 }],
		['different-account', { sub: 'two' }],
		['different-issuer', { iss: 'other' }],
		['missing-session', { sid: undefined }],
		['unscoped', { sid: undefined }],
		['same-session', { tenantId: '1' }]
	] as const)(
		'handles a late response for %s in the existing browser mode',
		async (change, next) => {
			setPathname('/sessions');
			setAppConfig({
				urls: { toLogin: 'https://app.test.local/login' }
			} as never);
			const key = 'oriso.accountRevision';
			document.cookie =
				'keycloak=' + jwt(1, change === 'unscoped' ? next : {});
			localStorage.setItem(key, 'first');
			vi.stubGlobal(
				'fetch',
				vi.fn(async () => {
					document.cookie = 'keycloak=' + jwt(2, next);
					if (change === 'different-revision')
						localStorage.setItem(key, 'second');
					return new Response(null, { status: 401 });
				})
			);
			try {
				const result = fetchData({
					url: 'https://api.test.local/service/sessions',
					method: FETCH_METHODS.GET,
					responseHandling: [FETCH_ERRORS.EMPTY]
				});
				await expect(result).rejects.toThrow(
					change === 'same-session'
						? FETCH_ERRORS.UNAUTHORIZED
						: FETCH_ERRORS.ABORT
				);
				expect(logout).toHaveBeenCalledTimes(
					change === 'same-session' ? 1 : 0
				);
			} finally {
				localStorage.removeItem(key);
			}
		}
	);
});

describe('fetchData with a long-lived list controller', () => {
	const read = (signal: AbortSignal, method = FETCH_METHODS.GET) =>
		fetchData({
			method,
			signal,
			url: 'https://api.test.local/service/users/sessions/room',
			timeout: 100,
			responseHandling: [
				FETCH_ERRORS.EMPTY,
				FETCH_ERRORS.CATCH_ALL_WITH_RESPONSE
			]
		});

	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('detaches each finished read from the shared signal and cancels its timer', async () => {
		const owner = new AbortController();
		const calls: AbortSignal[] = [];
		vi.stubGlobal('fetch', async ({ signal }: TestRequest) => {
			calls.push(signal);
			return Response.json({ sessions: [] });
		});
		for (let i = 0; i < 25; i++) await read(owner.signal);
		expect(calls).toHaveLength(25);
		owner.abort();
		expect(calls.filter((signal) => signal.aborted)).toHaveLength(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it.each(['network', 'json', 'denied', 'empty'])(
		'releases a failed %s request',
		async (kind) => {
			const owner = new AbortController();
			const transport = vi.fn(async (_req: TestRequest) => {
				if (kind === 'network') throw new Error('Unavailable');
				if (kind === 'json') return new Response('{');
				return new Response(null, {
					status: kind === 'empty' ? 204 : 403
				});
			});
			vi.stubGlobal('fetch', transport);
			await expect(read(owner.signal)).rejects.toBeDefined();
			owner.abort();
			expect(transport.mock.calls[0][0].signal.aborted).toBe(false);
			expect(vi.getTimerCount()).toBe(0);
		}
	);

	it('skips a request cancelled before it was submitted', async () => {
		const owner = new AbortController();
		owner.abort();
		const transport = vi.fn(async () => Response.json({}));
		vi.stubGlobal('fetch', transport);
		await expect(read(owner.signal)).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(transport).not.toHaveBeenCalled();
		expect(vi.getTimerCount()).toBe(0);
	});

	it.each(['cancel', 'timeout'])(
		'keeps %s active while reading JSON',
		async (kind) => {
			const owner = new AbortController();
			const started = Promise.withResolvers<void>();
			const decoded = Promise.withResolvers<unknown>();
			const transport = vi.fn(async (_req: TestRequest) => ({
				status: 200,
				json: () => {
					started.resolve();
					return decoded.promise;
				}
			}));
			vi.stubGlobal('fetch', transport);
			const result = read(owner.signal);
			await started.promise;
			const child = transport.mock.calls[0][0].signal;
			expect(child.aborted).toBe(false);
			if (kind === 'cancel') owner.abort();
			else await vi.advanceTimersByTimeAsync(100);
			expect(child.aborted).toBe(true);
			decoded.resolve({ sessions: [] });
			await result;
			expect(vi.getTimerCount()).toBe(0);
		}
	);

	it('keeps caller cancellation available for an unread response body', async () => {
		const owner = new AbortController();
		const transport = vi.fn(
			async (_req: TestRequest) => new Response('still streaming')
		);
		vi.stubGlobal('fetch', transport);
		const result = await read(owner.signal, FETCH_METHODS.POST);
		expect(result.bodyUsed).toBe(false);
		owner.abort();
		expect(transport.mock.calls[0][0].signal.aborted).toBe(true);
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe('parallel reads on a public auth page', () => {
	const start = (
		options: Partial<Parameters<typeof fetchData>[0]> = {},
		handledFirst = false
	) => {
		const early = Promise.withResolvers<Response>();
		const late = Promise.withResolvers<Response>();
		const transport = vi
			.fn()
			.mockReturnValueOnce(early.promise)
			.mockReturnValueOnce(late.promise)
			.mockImplementation(async ({ url }: TestRequest) =>
				Response.json({ url })
			);
		vi.stubGlobal('fetch', transport);
		const first = fetchData({
			url: 'https://api.test.local/service/topics',
			method: FETCH_METHODS.GET,
			responseHandling: handledFirst
				? [FETCH_ERRORS.BAD_REQUEST]
				: undefined
		});
		const second = fetchData({
			url: 'https://api.test.local/service/registration',
			method: FETCH_METHODS.GET,
			responseHandling: handledFirst
				? undefined
				: [FETCH_ERRORS.BAD_REQUEST],
			...options
		});
		expect(transport).toHaveBeenCalledTimes(2);
		early.resolve(new Response(null, { status: 401 }));
		return { first, second, late, transport };
	};

	it.each(['/registration', '/login', '/invite/abc'])(
		'retries both GETs once without a token after one stale login was cleared on %s',
		async (path) => {
			setPathname(path);
			const { first, second, late, transport } = start(
				{},
				path === '/login'
			);
			await expect(first).resolves.toEqual({
				url: 'https://api.test.local/service/topics'
			});
			// A second clearing would erase state set by the first anonymous reply.
			document.cookie = 'publicPreference=kept;path=/';
			late.resolve(new Response(null, { status: 401 }));
			await expect(second).resolves.toEqual({
				url: 'https://api.test.local/service/registration'
			});
			expect(
				transport.mock.calls.map((call) =>
					headerOf(call, 'Authorization')
				)
			).toEqual(['Bearer stale', 'Bearer stale', null, null]);
			expect(document.cookie).toContain('publicPreference=kept');
			expect(logout).not.toHaveBeenCalled();
			expect(reload).not.toHaveBeenCalled();
			document.cookie = 'publicPreference=;path=/;max-age=0';
		}
	);

	it.each([
		'new-login',
		'revision',
		'left-page',
		'cancelled',
		'post',
		'opt-out',
		'custom-auth',
		'explicit-logout'
	])('does not replay the late request after %s', async (change) => {
		const { first, second, late, transport } = start({
			...(change === 'post' && { method: FETCH_METHODS.POST }),
			...(change === 'opt-out' && { recoverOnPublicAuthRoute: false }),
			...(change === 'custom-auth' && {
				headersData: { Authorization: 'Bearer separate' }
			}),
			isCurrentRequest: () => change !== 'cancelled'
		});
		await first;
		if (change === 'new-login') document.cookie = 'keycloak=next;path=/';
		if (change === 'revision')
			localStorage.setItem('oriso.accountRevision', 'another');
		if (change === 'left-page') setPathname('/sessions');
		if (change === 'explicit-logout') protectedSession.forgetSession();
		late.resolve(new Response(null, { status: 401 }));
		await expect(second).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(transport).toHaveBeenCalledTimes(3);
		expect(logout).not.toHaveBeenCalled();
		if (change === 'new-login')
			expect(document.cookie).toContain('keycloak=next');
		localStorage.removeItem('oriso.accountRevision');
	});

	it.each(['POST', 'PATCH', 'PUT', 'DELETE', 'explicit bearer'])(
		'does not repeat %s even when its 401 arrives first',
		async (kind) => {
			const transport = vi
				.fn()
				.mockResolvedValue(new Response(null, { status: 401 }));
			vi.stubGlobal('fetch', transport);
			const custom = kind === 'explicit bearer';
			const result = fetchData({
				method: custom ? FETCH_METHODS.GET : kind,
				headersData: custom
					? { aUThorization: 'Bearer custom' }
					: undefined,
				url: 'https://api.test.local/service/registration'
			});
			await expect(result).rejects.toThrow(FETCH_ERRORS.UNAUTHORIZED);
			expect(transport).toHaveBeenCalledOnce();
			if (custom) expect(document.cookie).toContain('keycloak=stale');
		}
	);

	it.each(['abort', 'timeout'])(
		'keeps %s while an anonymous retry is in flight',
		async (kind) => {
			vi.useFakeTimers();
			const owner = new AbortController();
			try {
				const transport = vi
					.fn()
					.mockResolvedValueOnce(new Response(null, { status: 401 }))
					.mockImplementationOnce(
						({ signal }: TestRequest) =>
							new Promise((_, reject) => {
								signal.addEventListener(
									'abort',
									() =>
										reject(
											new DOMException(
												'cancelled',
												'AbortError'
											)
										),
									{ once: true }
								);
							})
					);
				vi.stubGlobal('fetch', transport);
				const result = fetchData({
					method: FETCH_METHODS.GET,
					url: 'https://api.test.local/service/topics',
					timeout: 100,
					signal: owner.signal
				});
				const promised = expect(result).rejects.toThrow(
					kind === 'abort' ? FETCH_ERRORS.ABORT : FETCH_ERRORS.TIMEOUT
				);
				await vi.advanceTimersByTimeAsync(0);
				expect(transport).toHaveBeenCalledTimes(2);
				if (kind === 'abort') owner.abort();
				else await vi.advanceTimersByTimeAsync(100);
				await promised;
				expect(vi.getTimerCount()).toBe(0);
			} finally {
				vi.useRealTimers();
			}
		}
	);

	it('retries a protected pair of reads once after the public-page recovery', async () => {
		const session = {
			id: 'p'.repeat(32),
			access: 'stale',
			accessUntil: Date.now() + 60000,
			refreshUntil: Date.now() + 60100
		};
		let active = true;
		vi.spyOn(protectedSession, 'protectedId').mockImplementation(() =>
			active ? session.id : null
		);
		vi.spyOn(protectedSession, 'currentSession').mockImplementation(() =>
			active ? session : null
		);
		const clear = vi
			.spyOn(protectedSession, 'forgetSession')
			.mockImplementation(() => {
				active = false;
			});
		try {
			const { first, second, late, transport } = start();
			await first;
			late.resolve(new Response(null, { status: 401 }));
			await expect(second).resolves.toEqual({
				url: 'https://api.test.local/service/registration'
			});
			expect(clear).toHaveBeenCalledOnce();
			expect(
				transport.mock.calls.map((call) =>
					headerOf(call, 'Authorization')
				)
			).toEqual(['Bearer stale', 'Bearer stale', null, null]);
		} finally {
			vi.restoreAllMocks();
		}
	});

	it.each(['custom bearer', 'anonymous'])(
		'keeps the active login when a %s request fails first',
		async (kind) => {
			const transport = vi
				.fn()
				.mockResolvedValueOnce(new Response(null, { status: 401 }))
				.mockResolvedValueOnce(Response.json({ ok: true }));
			vi.stubGlobal('fetch', transport);
			const read = {
				url: 'https://api.test.local/service/topics',
				method: FETCH_METHODS.GET
			};
			const custom = kind === 'custom bearer';
			const first = fetchData({
				...read,
				...(custom
					? {
							headersData: {
								Authorization: 'Bearer independent'
							},
							responseHandling: [FETCH_ERRORS.BAD_REQUEST]
						}
					: { skipAuth: true })
			});
			const second = fetchData(read);
			await expect(first).rejects.toThrow(FETCH_ERRORS.UNAUTHORIZED);
			await expect(second).resolves.toEqual({ ok: true });
			expect(document.cookie).toContain('keycloak=stale');
			expect(
				transport.mock.calls.map((call) =>
					headerOf(call, 'Authorization')
				)
			).toEqual([custom ? 'Bearer independent' : null, 'Bearer stale']);
		}
	);

	it('does not associate a late 401 with another login cleared on the same page', async () => {
		const late = Promise.withResolvers<Response>();
		const transport = vi
			.fn()
			.mockReturnValueOnce(late.promise)
			.mockResolvedValueOnce(new Response(null, { status: 401 }))
			.mockResolvedValueOnce(Response.json({ ok: true }));
		vi.stubGlobal('fetch', transport);
		const read = () =>
			fetchData({
				url: 'https://api.test.local/service/topics',
				method: FETCH_METHODS.GET
			});
		const old = read();
		document.cookie = 'keycloak=unrelated;path=/';
		await expect(read()).resolves.toEqual({ ok: true });
		late.resolve(new Response(null, { status: 401 }));
		await expect(old).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(transport).toHaveBeenCalledTimes(3);
	});
});

describe('fetchData on a 401 with a stale token on a public auth route', () => {
	it('retries once anonymously instead of reloading the page', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce({ status: 401 })
			.mockResolvedValueOnce({
				status: 200,
				json: () => Promise.resolve({ ok: true })
			});
		vi.stubGlobal('fetch', fetchMock);

		await expect(
			fetchData({
				url: 'https://api.test.local/service/registration',
				method: FETCH_METHODS.GET
			})
		).resolves.toEqual({ ok: true });

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(headerOf(fetchMock.mock.calls[0], 'Authorization')).toBe(
			'Bearer stale'
		);
		expect(headerOf(fetchMock.mock.calls[1], 'Authorization')).toBeNull();
		expect(reload).not.toHaveBeenCalled();
	});

	it('rejects as unauthorized when the anonymous retry also fails', async () => {
		const fetchMock = vi.fn().mockResolvedValue({ status: 401 });
		vi.stubGlobal('fetch', fetchMock);

		await expect(
			fetchData({
				url: 'https://api.test.local/service/registration',
				method: FETCH_METHODS.GET
			})
		).rejects.toThrow('UNAUTHORIZED');

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(reload).not.toHaveBeenCalled();
	});

	/* `apiGetTopicsData` and `apiGetIsUsernameAvailable` hand in a
	   `responseHandling`, and that path used to end in `logout`: the retry
	   would have emptied `sessionStorage` — the half-filled registration with
	   it — and sent the person to the login page. */
	it('does not log out or leave the page when a handled call fails twice', async () => {
		const fetchMock = vi.fn().mockResolvedValue({ status: 401 });
		vi.stubGlobal('fetch', fetchMock);
		sessionStorage.setItem('registrationData', '{"step":2}');

		await expect(
			fetchData({
				url: 'https://api.test.local/service/topics',
				method: FETCH_METHODS.GET,
				responseHandling: [FETCH_ERRORS.BAD_REQUEST]
			})
		).rejects.toThrow(FETCH_ERRORS.UNAUTHORIZED);

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(logout).not.toHaveBeenCalled();
		expect(reload).not.toHaveBeenCalled();
		expect(sessionStorage.getItem('registrationData')).toBe('{"step":2}');
		expect(window.location.pathname).toBe('/registration');
	});
});
