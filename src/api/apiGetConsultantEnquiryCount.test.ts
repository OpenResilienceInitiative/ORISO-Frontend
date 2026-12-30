// @vitest-environment oriso-jsdom
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { logout } from '../components/logout/logout';
import { setAppConfig } from '../utils/appConfig';
import {
	apiGetConsultantEnquiryCount,
	apiGetConsultantSessionList
} from './apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from '../components/session/sessionHelpers';
import { apiGetChatRoomById } from './apiGetChatRoomById';
import { apiGetSessionRoomsByRoomIds } from './apiGetSessionRooms';
import { FETCH_ERRORS } from './fetchData';
import { readRoomEvents } from '../components/sessionsList/useRoomLookups';

vi.mock('../components/logout/logout', () => ({ logout: vi.fn() }));

// Keep fetchData's response and auth handling. Node's Request constructor
// cannot take jsdom's AbortSignal.
class TestRequest {
	constructor(
		readonly url: string,
		readonly init: RequestInit
	) {}
}

const request = vi.fn<(request: TestRequest) => Promise<Response>>();
const base = '/service/conversations/consultants/enquiries/';
const paths = () =>
	request.mock.calls.map(([{ url }]) => {
		const { pathname, search } = new URL(url);
		return pathname + search;
	});
const ok = (count: number) => ({ available: true, count });
const legacyPage = (total: number) =>
	Response.json({
		sessions: [{ session: { id: 7 } }],
		count: 1,
		offset: 0,
		total
	});
const status = (code: number) => new Response(null, { status: code });

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal('Request', TestRequest);
	request.mockReset().mockImplementation(async () => status(500));
	vi.stubGlobal('fetch', request);
	setAppConfig({ urls: { toLogin: '/login' } } as never);
	document.cookie = 'keycloak=fixture';
});

afterEach(() => {
	document.cookie = 'keycloak=; max-age=0';
	setAppConfig(null);
	vi.clearAllMocks();
	vi.clearAllTimers();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('apiGetConsultantEnquiryCount', () => {
	it('reports a denied count distinctly without trying the lists', async () => {
		request.mockResolvedValueOnce(status(403));
		await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
			FETCH_ERRORS.FORBIDDEN
		);
		expect(paths()).toEqual([`${base}counts`]);
	});

	it('counts a registered guest in both feeds once using the server’s unique count', async () => {
		request.mockResolvedValueOnce(
			Response.json({
				registered: ok(3),
				anonymous: ok(2),
				uniqueCount: 4
			})
		);
		await expect(apiGetConsultantEnquiryCount()).resolves.toBe(4);
		expect(paths()).toEqual([`${base}counts`]);
	});

	it.each([0, 2, 3.5, 6, '4'])(
		'rejects an inconsistent unique count %j without fetching the lists',
		async (uniqueCount) => {
			request.mockResolvedValueOnce(
				Response.json({
					registered: ok(3),
					anonymous: ok(2),
					uniqueCount
				})
			);
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it('adds both totals from a single authenticated GET without a list query', async () => {
		request.mockResolvedValueOnce(
			Response.json({ registered: ok(3), anonymous: ok(2) })
		);
		await expect(apiGetConsultantEnquiryCount()).resolves.toBe(5);
		expect(paths()).toEqual([`${base}counts`]);
		const { init } = request.mock.calls[0][0];
		expect(init.method).toBe('GET');
		expect(new Headers(init.headers).get('Authorization')).toBe(
			'Bearer fixture'
		);
	});

	it.each([0, 3])(
		'supports an empty registered feed with %i live chats',
		async (count) => {
			request.mockResolvedValueOnce(
				Response.json({ registered: ok(0), anonymous: ok(count) })
			);
			await expect(apiGetConsultantEnquiryCount()).resolves.toBe(count);
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it.each([
		{ available: false, count: null },
		{ available: false, count: 7 },
		{ count: 3 },
		ok(-1),
		ok(1.5),
		ok(Number.MAX_SAFE_INTEGER + 1),
		{ available: true, count: '2' },
		null
	])(
		'rejects an unavailable or invalid registered count %j',
		async (registered) => {
			request.mockResolvedValueOnce(
				Response.json({ registered, anonymous: ok(2) })
			);
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it.each([{ available: false }, { available: false, count: null }, ok(-1)])(
		'keeps a positive registered subtotal when anonymous is %j',
		async (anonymous) => {
			request.mockResolvedValueOnce(
				Response.json({ registered: ok(4), anonymous })
			);
			await expect(apiGetConsultantEnquiryCount()).resolves.toBe(4);
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it('does not clear a live notice on an uncertain zero', async () => {
		request.mockResolvedValueOnce(
			Response.json({
				registered: ok(0),
				anonymous: { available: false }
			})
		);
		await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
		expect(paths()).toEqual([`${base}counts`]);
	});

	it.each([204, 400, 401, 403, 429, 500, 503, 504])(
		'does not fetch lists after HTTP %i',
		async (code) => {
			request.mockResolvedValueOnce(status(code));
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
			expect(paths()).toEqual([`${base}counts`]);
			if (code === 401) expect(logout).toHaveBeenCalledTimes(1);
		}
	);

	it('does not fetch lists after a timeout', async () => {
		request.mockRejectedValueOnce(
			new DOMException('timeout', 'AbortError')
		);
		await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
			FETCH_ERRORS.TIMEOUT
		);
		expect(paths()).toEqual([`${base}counts`]);
	});

	it.each(['404', 'NO_MATCH', 'METHOD_NOT_ALLOWED'])(
		'does not mistake a transport error message %s for an HTTP response',
		async (message) => {
			request.mockRejectedValueOnce(new TypeError(message));
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
				message
			);
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it('never starts a request with an already cancelled signal', async () => {
		const controller = new AbortController();
		controller.abort();
		await expect(
			apiGetConsultantEnquiryCount(controller.signal)
		).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(request).not.toHaveBeenCalled();
	});

	it('does not start a fallback after the caller cancelled the request', async () => {
		request.mockResolvedValueOnce(status(404));
		const controller = new AbortController();
		const result = apiGetConsultantEnquiryCount(controller.signal);
		controller.abort();
		await expect(result).rejects.toThrow();
		expect(request.mock.calls[0][0].init.signal.aborted).toBe(true);
		expect(paths()).toEqual([`${base}counts`]);
	});

	it.each([404, 405])(
		'uses one row from each legacy feed on HTTP %i',
		async (code) => {
			request
				.mockResolvedValueOnce(status(code))
				.mockResolvedValueOnce(legacyPage(3))
				.mockResolvedValueOnce(legacyPage(2));
			await expect(apiGetConsultantEnquiryCount()).resolves.toBe(5);
			expect(paths()).toEqual([
				`${base}counts`,
				`${base}registered?count=1&filter=all&offset=0`,
				`${base}anonymous?count=1&filter=all&offset=0`
			]);
		}
	);

	it('counts legacy 204 responses as confirmed zeroes', async () => {
		request
			.mockResolvedValueOnce(status(404))
			.mockResolvedValueOnce(status(204))
			.mockResolvedValueOnce(status(204));
		await expect(apiGetConsultantEnquiryCount()).resolves.toBe(0);
	});

	it('keeps a registered subtotal on a legacy anonymous failure', async () => {
		request
			.mockResolvedValueOnce(status(404))
			.mockResolvedValueOnce(legacyPage(2))
			.mockResolvedValueOnce(status(500));
		await expect(apiGetConsultantEnquiryCount()).resolves.toBe(2);
	});

	it('does not turn a cancelled legacy request into a registered subtotal', async () => {
		const controller = new AbortController();
		request
			.mockResolvedValueOnce(status(405))
			.mockResolvedValueOnce(legacyPage(3))
			.mockImplementationOnce(async () => {
				controller.abort();
				throw new DOMException('cancelled', 'AbortError');
			});
		await expect(
			apiGetConsultantEnquiryCount(controller.signal)
		).rejects.toThrow(FETCH_ERRORS.ABORT);
	});

	it.each([
		['failed', status(500)],
		['incomplete', Response.json({ sessions: [] })]
	] as const)(
		'rejects the %s legacy registered response',
		async (_case, registered) => {
			request
				.mockResolvedValueOnce(status(404))
				.mockResolvedValueOnce(registered)
				.mockResolvedValueOnce(legacyPage(4));
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
			expect(request).toHaveBeenCalledTimes(3);
		}
	);
});

describe('consultant reads stay within one account', () => {
	const batch = (offset: number) => {
		const count = Math.min(1000, 1005 - offset);
		return Response.json({
			count,
			offset,
			total: 1005,
			sessions: Array.from({ length: count }, (_, i) => ({
				session: { id: offset + i + 1 }
			}))
		});
	};
	const signIn = (sub = 'first', tenantId = 1, iat = 1) => {
		// Keep the issuer and login stable when only the token rotates.
		const claims = {
			iss: 'https://issuer.test',
			sid: 'current',
			sub,
			tenantId,
			iat
		};
		document.cookie = `keycloak=h.${btoa(JSON.stringify(claims))}.s`;
	};
	const list = (signal?: AbortSignal) =>
		apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			count: 1005,
			signal
		});
	const transitions = [
		['account change', () => signIn('second')],
		['tenant change', () => signIn('first', 2)],
		['logout', () => (document.cookie = 'keycloak=; max-age=0')]
	] as const;

	it.each(['ordinary', 'deleted guest'])(
		'prevents a stale %s 401 from logging out a replacement account',
		async (kind) => {
			signIn();
			request.mockImplementationOnce(async () => {
				signIn('second');
				return new Response(null, {
					status: 401,
					headers:
						kind === 'ordinary'
							? {}
							: { 'X-Reason': 'TEMPORARY_ACCOUNT_DELETED' }
				});
			});
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
				FETCH_ERRORS.ABORT
			);
			expect(logout).not.toHaveBeenCalled();
		}
	);

	it('ignores a late 401 after the list request was cancelled', async () => {
		const controller = new AbortController();
		request.mockImplementationOnce(async () => {
			controller.abort();
			return status(401);
		});
		await expect(list(controller.signal)).rejects.toThrow(
			FETCH_ERRORS.ABORT
		);
		expect(logout).not.toHaveBeenCalled();
	});

	it('ignores a deleted-guest 401 after the owning room lookup became obsolete', async () => {
		request.mockResolvedValueOnce(
			new Response(null, {
				status: 401,
				headers: { 'X-Reason': 'TEMPORARY_ACCOUNT_DELETED' }
			})
		);
		await expect(
			apiGetSessionRoomsByRoomIds(['!guest:test'], undefined, () => false)
		).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(logout).not.toHaveBeenCalled();
	});

	it('ignores a deleted-guest 401 from an obsolete group reload', async () => {
		request.mockResolvedValueOnce(
			new Response(null, {
				status: 401,
				headers: { 'X-Reason': 'TEMPORARY_ACCOUNT_DELETED' }
			})
		);
		await expect(
			apiGetChatRoomById(42, undefined, () => false)
		).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(logout).not.toHaveBeenCalled();
	});

	it.each([401, 403, 404, 503])(
		'retains status %i for an owned room lookup',
		async (code) => {
			request.mockResolvedValueOnce(status(code));
			await expect(
				apiGetSessionRoomsByRoomIds(
					['!guest:test'],
					undefined,
					() => true
				)
			).rejects.toMatchObject({ status: code });
		}
	);

	it('retains normal 401 handling after a same-account token rotation', async () => {
		signIn();
		request.mockImplementationOnce(async () => {
			signIn('first', 1, 2);
			return status(401);
		});
		await expect(list()).rejects.toThrow(FETCH_ERRORS.UNAUTHORIZED);
		expect(logout).toHaveBeenCalledTimes(1);
	});

	it.each([
		{},
		{ total: 0 },
		{ sessions: {}, total: 0 },
		{ sessions: [] },
		{ sessions: [], total: -1 },
		{ sessions: [], total: 1.5 },
		{ sessions: [], total: '0' },
		{ sessions: [], total: Number.MAX_SAFE_INTEGER + 1 }
	])('rejects an invalid first list window %j', async (invalid) => {
		request.mockResolvedValueOnce(Response.json(invalid));
		await expect(list()).rejects.toThrow(
			'Invalid consultant list response'
		);
	});

	it('rejects an invalid later batch instead of discarding confirmed rows', async () => {
		request
			.mockResolvedValueOnce(batch(0))
			.mockResolvedValueOnce(Response.json({ total: 0 }));
		await expect(list()).rejects.toThrow(
			'Invalid consultant list response'
		);
	});

	it('keeps a group chat without a session in the active list', async () => {
		const group = { chat: { id: 17, matrixRoomId: '!group:test' } };
		request.mockResolvedValueOnce(
			Response.json({ sessions: [group], total: 1, count: 1, offset: 0 })
		);
		await expect(list()).resolves.toMatchObject({ sessions: [group] });
	});

	it.each([
		{},
		null,
		{ session: {} },
		{ session: { id: '7' } },
		{ session: { id: 1.5 } },
		{ session: { id: 0 } },
		{ session: { id: -7 } }
	])(
		'refuses to merge an enquiry without a valid session ID %j',
		async (row) => {
			request
				.mockResolvedValueOnce(
					Response.json({
						sessions: [row],
						total: 1,
						count: 1,
						offset: 0
					})
				)
				.mockResolvedValueOnce(status(204));
			await expect(
				apiGetConsultantSessionList({
					type: SESSION_LIST_TYPES.ENQUIRY
				})
			).rejects.toThrow('Invalid consultant list response');
		}
	);

	it('rejects a malformed enquiry on the second batch', async () => {
		request
			.mockResolvedValueOnce(batch(0))
			.mockResolvedValueOnce(status(204))
			.mockResolvedValueOnce(
				Response.json({
					sessions: [{}],
					total: 1001,
					count: 1,
					offset: 1000
				})
			);
		await expect(
			apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.ENQUIRY,
				count: 1005
			})
		).rejects.toThrow('Invalid consultant list response');
	});

	it('rejects a legacy total backed by a row without a session ID', async () => {
		request
			.mockResolvedValueOnce(status(405))
			.mockResolvedValueOnce(
				Response.json({ sessions: [{}], total: 1, count: 1, offset: 0 })
			)
			.mockResolvedValueOnce(status(204));
		await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
			'Invalid consultant list response'
		);
	});

	describe.each(['registered', 'anonymous'])(
		'invalid %s feed with an empty peer',
		(feed) => {
			const enqueueInvalidPage = () => {
				const missingRows = Response.json({ total: 0 });
				request
					.mockResolvedValueOnce(
						feed === 'registered' ? missingRows : status(204)
					)
					.mockResolvedValueOnce(
						feed === 'anonymous' ? missingRows : status(204)
					);
			};
			it('does not replace a loaded list with empty rows', async () => {
				enqueueInvalidPage();
				await expect(
					apiGetConsultantSessionList({
						type: SESSION_LIST_TYPES.ENQUIRY
					})
				).rejects.toThrow('Invalid consultant list response');
			});
			it('does not count missing rows as a legacy zero', async () => {
				request.mockResolvedValueOnce(status(404));
				enqueueInvalidPage();
				await expect(apiGetConsultantEnquiryCount()).rejects.toThrow();
			});
		}
	);

	it.each(transitions)(
		'stops before the second batch on %s',
		async (_label, change) => {
			signIn();
			request
				.mockImplementationOnce(async () => {
					change();
					return batch(0);
				})
				.mockResolvedValueOnce(batch(1000));
			await expect(list()).rejects.toThrow(FETCH_ERRORS.ABORT);
			expect(request).toHaveBeenCalledTimes(1);
		}
	);

	it.each(transitions)(
		'does not start the fallback on %s',
		async (_label, change) => {
			signIn();
			request.mockImplementationOnce(async () => {
				change();
				return status(404);
			});
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
				FETCH_ERRORS.ABORT
			);
			expect(paths()).toEqual([`${base}counts`]);
		}
	);

	it('allows same-account token rotation between batches', async () => {
		signIn();
		request
			.mockImplementationOnce(async () => {
				signIn('first', 1, 2);
				return batch(0);
			})
			.mockResolvedValueOnce(batch(1000));
		await expect(list()).resolves.toMatchObject({ count: 1005 });
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('discards the completed last page if the account changed', async () => {
		signIn();
		request
			.mockResolvedValueOnce(batch(0))
			.mockImplementationOnce(async () => {
				signIn('second');
				return batch(1000);
			});
		await expect(list()).rejects.toThrow(FETCH_ERRORS.ABORT);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('discards a successful count returned after a tenant change', async () => {
		signIn();
		request.mockImplementationOnce(async () => {
			signIn('first', 2);
			return Response.json({ registered: ok(1), anonymous: ok(1) });
		});
		await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
			FETCH_ERRORS.ABORT
		);
	});

	it('does not start an already cancelled list', async () => {
		const controller = new AbortController();
		controller.abort();
		await expect(list(controller.signal)).rejects.toThrow(
			FETCH_ERRORS.ABORT
		);
		expect(request).not.toHaveBeenCalled();
	});

	it('does not start another batch on a slow feed after its peer denied access', async () => {
		const pending = Promise.withResolvers<Response>();
		request
			.mockResolvedValueOnce(status(403))
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce(batch(1000));
		await expect(
			apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.ENQUIRY,
				count: 1005
			})
		).rejects.toThrow(FETCH_ERRORS.FORBIDDEN);
		pending.resolve(batch(0));
		await vi.advanceTimersByTimeAsync(0);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('rejects a response that resolved despite cancellation', async () => {
		const controller = new AbortController();
		request.mockImplementationOnce(async () => {
			controller.abort();
			return legacyPage(2);
		});
		await expect(list(controller.signal)).rejects.toThrow(
			FETCH_ERRORS.ABORT
		);
	});

	it.each([
		[401, FETCH_ERRORS.UNAUTHORIZED],
		[403, FETCH_ERRORS.FORBIDDEN]
	] as const)(
		'propagates anonymous HTTP %i with either registered response',
		async (code, message) => {
			for (const registered of [status(204), legacyPage(3)]) {
				request
					.mockResolvedValueOnce(registered)
					.mockResolvedValueOnce(status(code));
				await expect(
					apiGetConsultantSessionList({
						type: SESSION_LIST_TYPES.ENQUIRY
					})
				).rejects.toThrow(message);
			}
		}
	);

	it.each([
		[401, FETCH_ERRORS.UNAUTHORIZED],
		[403, FETCH_ERRORS.FORBIDDEN]
	] as const)(
		'propagates legacy anonymous HTTP %i without a subtotal',
		async (code, message) => {
			request
				.mockResolvedValueOnce(status(404))
				.mockResolvedValueOnce(legacyPage(3))
				.mockResolvedValueOnce(status(code));
			await expect(apiGetConsultantEnquiryCount()).rejects.toThrow(
				message
			);
		}
	);

	it.each(['list', 'fallback'])(
		'prioritizes a concurrent denial over a transient registered error for the %s',
		async (path) => {
			if (path === 'fallback') request.mockResolvedValueOnce(status(404));
			request
				.mockResolvedValueOnce(status(500))
				.mockResolvedValueOnce(status(403));
			const result =
				path === 'fallback'
					? apiGetConsultantEnquiryCount()
					: apiGetConsultantSessionList({
							type: SESSION_LIST_TYPES.ENQUIRY
						});
			await expect(result).rejects.toThrow(FETCH_ERRORS.FORBIDDEN);
		}
	);
});

describe('room updates after loading several pages', () => {
	const ids = Array.from(
		{ length: 1001 },
		(_, i) => '!room' + i + ':example.invalid'
	);
	const readIds = (url: string) =>
		new URL(url).searchParams.get('roomIds[]').split(',');
	const reply = async ({ url }: TestRequest) =>
		Response.json({
			sessions: readIds(url).map((matrixRoomId) => ({
				chat: { matrixRoomId }
			}))
		});
	const read = (roomIds = ids, owns = () => true) =>
		apiGetSessionRoomsByRoomIds(roomIds, undefined, owns);

	const longIds = Array.from(
		{ length: 12 },
		(_, i) => '!room' + i + '%'.repeat(230) + ':test'
	);
	it.each([403, 429, 503])(
		'limits a later %i to the affected room notifications',
		async (code) => {
			request
				.mockImplementationOnce(reply)
				.mockResolvedValueOnce(status(code))
				.mockImplementation(reply);
			const { found, denied } = await readRoomEvents(
				longIds,
				new AbortController().signal,
				() => true
			);
			expect(request).toHaveBeenCalledTimes(2);
			const [first, second] = request.mock.calls.map(([{ url }]) =>
				readIds(url)
			);
			expect(denied).toEqual(new Set(code === 403 ? second : []));
			expect(
				first.every((id) => found.get(id)?.chat?.matrixRoomId === id)
			).toBe(true);
			expect(
				second.every(
					(id) => found.get(id) === (code === 403 ? null : undefined)
				)
			).toBe(true);
			expect(found.has(longIds.at(-1))).toBe(false);
		}
	);
	it.each([400, 414])(
		'does not repeat successful rooms after a later %i',
		async (code) => {
			request
				.mockImplementationOnce(reply)
				.mockResolvedValueOnce(status(code))
				.mockImplementation(reply);
			const { found } = await readRoomEvents(
				longIds,
				new AbortController().signal,
				() => true
			);
			expect(found.size).toBe(longIds.length);
			const batches = request.mock.calls.map(([{ url }]) => readIds(url));
			const rejected = batches[1];
			const allSuccessful = batches.filter((_, i) => i !== 1).flat();
			expect(rejected.length).toBeGreaterThan(1);
			expect(allSuccessful).toEqual(longIds);
		}
	);

	it.each([
		['ordinary', ids],
		['escaped', ids.slice(0, 80).map((id) => id + '+@=%ü'.repeat(6))]
	] as const)(
		'limits the encoded query and sends every %s room once',
		async (_, rows) => {
			request.mockImplementation(reply);
			const { sessions } = await read(rows);
			const urls = request.mock.calls.map(([{ url }]) => url);
			const lengths = urls.map((url) => new URL(url).search.length);
			expect(Math.max(...lengths)).toBeLessThanOrEqual(4096);
			expect(urls.length).toBeGreaterThan(1);
			expect(urls.length).toBeLessThanOrEqual(12);
			expect(urls.flatMap(readIds)).toEqual(rows);
			expect(sessions.map((row) => row.chat.matrixRoomId)).toEqual(rows);
		}
	);

	it('keeps a short room lookup in one request with the original format', async () => {
		request.mockImplementation(reply);
		await read(['!a:test', '!b:test']);
		expect(paths()).toEqual([
			'/service/users/sessions/room?roomIds%5B%5D=%21a%3Atest%2C%21b%3Atest'
		]);
	});

	it('continues after an empty chunk and keeps all other matches', async () => {
		request.mockResolvedValueOnce(status(204)).mockImplementation(reply);
		const { sessions } = await read();
		const first = readIds(request.mock.calls[0][0].url);
		expect(sessions.length).toBeGreaterThan(0);
		expect(sessions.map((row) => row.chat.matrixRoomId)).toEqual(
			ids.slice(first.length)
		);
	});

	it('reports the original empty result when all chunks are empty', async () => {
		request.mockImplementation(async () => status(204));
		await expect(read()).rejects.toThrow(FETCH_ERRORS.EMPTY);
		expect(request.mock.calls.length).toBeGreaterThan(1);
	});

	it.each([403, 429, 503])(
		'stops on %i without returning an incomplete room list',
		async (code) => {
			request
				.mockImplementationOnce(reply)
				.mockResolvedValueOnce(status(code))
				.mockImplementation(reply);
			await expect(read()).rejects.toMatchObject({ status: code });
			expect(request).toHaveBeenCalledTimes(2);
		}
	);

	it('does not start another chunk after an account change during decoding', async () => {
		let owned = true;
		request.mockImplementationOnce(async (req) => {
			const response = await reply(req);
			const decode = response.json.bind(response);
			vi.spyOn(response, 'json').mockImplementation(async () => {
				owned = false;
				return decode();
			});
			return response;
		});
		await expect(read(ids, () => owned)).rejects.toThrow(
			FETCH_ERRORS.ABORT
		);
		expect(request).toHaveBeenCalledOnce();
	});

	it('leaves a malformed chunk unresolved instead of treating its rooms as closed', async () => {
		request
			.mockImplementationOnce(reply)
			.mockResolvedValueOnce(Response.json({}))
			.mockImplementation(reply);
		await expect(read()).rejects.toThrow();
		expect(request).toHaveBeenCalledTimes(2);
	});
});
