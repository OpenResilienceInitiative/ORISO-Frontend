// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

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
