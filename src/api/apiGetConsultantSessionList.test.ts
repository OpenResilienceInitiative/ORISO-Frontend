import { describe, expect, it, vi } from 'vite-plus/test';
import {
	apiGetConsultantSessionList,
	SESSION_COUNT,
	TIMEOUT
} from './apiGetConsultantSessionList';
import {
	SESSION_LIST_TAB_ARCHIVE,
	SESSION_LIST_TYPES
} from '../components/session/sessionHelpers';
import { fetchData } from './fetchData';
import { firstAwakeLiveChatEnquiry } from '../components/sessionsList/liveChatQueuePresence';
import { refetchEnquiryListState } from '../components/sessionsList/refetchEnquiryList';
import { STATUS_ENQUIRY } from '../globalState/interfaces/SessionsDataInterface';

vi.mock('../resources/scripts/endpoints', () => ({
	endpoints: {
		consultantEnquiriesBase:
			'https://api.oriso-dev.site/service/conversations/consultants/enquiries/',
		consultantSessions:
			'https://api.oriso-dev.site/service/users/sessions/consultants?status=2&',
		myMessagesBase:
			'https://api.oriso-dev.site/service/conversations/consultants/mymessages/'
	}
}));

vi.mock('./fetchData', () => ({
	FETCH_ERRORS: {
		EMPTY: 'EMPTY',
		ABORT: 'ABORT',
		FORBIDDEN: 'FORBIDDEN',
		UNAUTHORIZED: 'UNAUTHORIZED'
	},
	FETCH_METHODS: { GET: 'GET' },
	fetchData: vi.fn()
}));

vi.mock('../utils/authenticatedTenant', () => ({
	getAuthenticatedAccountIdentity: () => null
}));

describe('apiGetConsultantSessionList', () => {
	const queuePresence = { asleep: false, secondsUntilRemoved: 700 };
	const guest = (id: number) => ({
		id,
		status: STATUS_ENQUIRY,
		postcode: '00000',
		conversationType: null
	});

	it('keeps the registered fields and the anonymous queue presence for the next awake guest', async () => {
		const registered = {
			session: { ...guest(7), createDate: '2026-12-03T10:00:00Z' },
			language: 'de'
		};
		vi.mocked(fetchData)
			.mockReset()
			.mockResolvedValueOnce({ sessions: [registered], total: 1 })
			.mockResolvedValueOnce({
				sessions: [
					{ session: guest(7), language: 'en', queuePresence }
				],
				total: 1
			});
		const page = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});
		expect(firstAwakeLiveChatEnquiry(page.sessions)).toEqual({
			...registered,
			queuePresence
		});
		expect(page.sessions).toHaveLength(1);
		expect(page.count).toBe(1);
	});

	it.each(['204', 'empty page'])(
		'propagates failure of the only populated anonymous feed after registered %s',
		async (registered) => {
			vi.mocked(fetchData)
				.mockReset()
				.mockImplementation(async ({ url }) => {
					const { pathname, searchParams } = new URL(url);
					if (pathname.endsWith('/registered')) {
						if (registered === '204') throw new Error('EMPTY');
						return { sessions: [], total: 0 };
					}
					if (searchParams.get('offset') === '15') {
						throw new Error('Queue unavailable');
					}
					return { sessions: [{ session: { id: 5 } }], total: 16 };
				});
			const type = SESSION_LIST_TYPES.ENQUIRY;
			const first = await apiGetConsultantSessionList({ type });
			expect(first.sessions[0].session.id).toBe(5);
			await expect(
				apiGetConsultantSessionList({ type, offset: 15 })
			).rejects.toThrow('Queue unavailable');
		}
	);

	it.each([
		['error', new Error('Queue unavailable for synthetic-user-7')],
		[
			'response',
			new Response('Synthetic private message', {
				status: 500,
				headers: { 'X-User': 'synthetic-user-7' }
			})
		]
	])(
		'keeps registered rows without logging the anonymous feed %s',
		async (_kind, failure) => {
			const log = vi.spyOn(console, 'error').mockImplementation(() => {});
			try {
				const registered = { session: { id: 7 } };
				vi.mocked(fetchData)
					.mockReset()
					.mockResolvedValueOnce({ sessions: [registered], total: 1 })
					.mockRejectedValueOnce(failure);
				const page = await apiGetConsultantSessionList({
					type: SESSION_LIST_TYPES.ENQUIRY
				});
				expect(page.sessions).toEqual([registered]);
				expect(log.mock.calls).toEqual([
					[
						'Anonymous enquiry feed failed. Live chat enquiries may be missing from the list.'
					]
				]);
			} finally {
				log.mockRestore();
			}
		}
	);

	describe('refreshing more than 1,000 loaded rows', () => {
		const rows = Array.from({ length: 1005 }, (_, i) => ({
			session: { id: i + 1 }
		}));
		const first = {
			offset: 0,
			count: 1000,
			total: 1005,
			sessions: rows.slice(0, 1000)
		};
		const last = {
			offset: 1000,
			count: 5,
			total: 1005,
			sessions: rows.slice(1000)
		};
		const requests = () =>
			vi.mocked(fetchData).mock.calls.map(([{ url }]) => {
				const { pathname, searchParams } = new URL(url);
				return [
					pathname.split('/').pop(),
					Number(searchParams.get('offset')),
					Number(searchParams.get('count')),
					searchParams.get('filter')
				];
			});

		it.each([SESSION_COUNT, 1005])(
			'keeps the existing queue if the only populated feed fails during a %i-row refresh',
			async (count) => {
				const fetch = vi
					.mocked(fetchData)
					.mockReset()
					.mockRejectedValueOnce(new Error('EMPTY'));
				if (count > 1000) fetch.mockResolvedValueOnce(first);
				fetch.mockRejectedValueOnce(new Error('Queue unavailable'));
				const replaceSessions = vi.fn();
				const setTotalItems = vi.fn();
				const setCurrentOffset = vi.fn();
				await refetchEnquiryListState({
					fetchPage: () =>
						apiGetConsultantSessionList({
							type: SESSION_LIST_TYPES.ENQUIRY,
							count
						}),
					replaceSessions,
					setTotalItems,
					setCurrentOffset
				});
				expect(replaceSessions).not.toHaveBeenCalled();
				expect(setTotalItems).not.toHaveBeenCalled();
				expect(setCurrentOffset).not.toHaveBeenCalled();
			}
		);

		it.each([
			['active', undefined, 'consultants', 'all'],
			['archived', SESSION_LIST_TAB_ARCHIVE, 'archive', null]
		] as const)(
			'reloads the entire %s session window in bounded requests',
			async (_label, sessionListTab, path, filter) => {
				vi.mocked(fetchData)
					.mockReset()
					.mockResolvedValueOnce(first)
					.mockResolvedValueOnce(last);
				const result = await apiGetConsultantSessionList({
					type: SESSION_LIST_TYPES.MY_SESSION,
					sessionListTab,
					count: 1005
				});
				expect(requests()).toEqual([
					[path, 0, 1000, filter],
					[path, 1000, 5, filter]
				]);
				expect(result).toEqual({
					offset: 0,
					count: 1005,
					total: 1005,
					sessions: rows
				});
			}
		);

		it.each([
			['active', undefined],
			['archived', SESSION_LIST_TAB_ARCHIVE]
		] as const)(
			'deduplicates shifting %s pages without conflating chat and session IDs',
			async (_label, sessionListTab) => {
				const moved = { session: { id: 1000 }, language: 'de' };
				const chat = { chat: { id: 1000, matrixRoomId: '!new:test' } };
				const total = 2002;
				vi.mocked(fetchData)
					.mockReset()
					.mockResolvedValueOnce({ ...first, total })
					.mockResolvedValueOnce({
						offset: 1000,
						count: 1000,
						total,
						sessions: [
							moved,
							{ chat: { id: 1000, matrixRoomId: '!old:test' } },
							...Array.from({ length: 998 }, (_, i) => ({
								session: { id: 1001 + i }
							}))
						]
					})
					.mockResolvedValueOnce({
						offset: 2000,
						count: 2,
						total,
						sessions: [chat, { session: { id: 1999 } }]
					});
				const result = await apiGetConsultantSessionList({
					type: SESSION_LIST_TYPES.MY_SESSION,
					sessionListTab,
					count: total
				});
				expect(requests().map(([, offset]) => offset)).toEqual([
					0, 1000, 2000
				]);
				expect(result.total).toBe(total);
				expect(result.count).toBe(2000);
				expect(result.sessions).toHaveLength(2000);
				expect(result.sessions.slice(999, 1001)).toEqual([moved, chat]);
				expect(result.sessions.at(-1)).toEqual({
					session: { id: 1999 }
				});
			}
		);

		it('pages only the longer feed and lets registered rows win across batches', async () => {
			const registered = { session: guest(1005), source: 'registered' };
			vi.mocked(fetchData)
				.mockReset()
				.mockResolvedValueOnce({
					offset: 0,
					count: 1000,
					total: 1,
					sessions: [registered]
				})
				.mockResolvedValueOnce(first)
				.mockResolvedValueOnce({
					...last,
					sessions: [
						...last.sessions.slice(0, -1),
						{ session: guest(1005), queuePresence }
					]
				});
			const result = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.ENQUIRY,
				count: 1005
			});
			expect(requests()).toEqual([
				['registered', 0, 1000, 'all'],
				['anonymous', 0, 1000, 'all'],
				['anonymous', 1000, 5, 'all']
			]);
			expect(firstAwakeLiveChatEnquiry(result.sessions)).toEqual({
				...registered,
				queuePresence
			});
			expect(result.sessions).toEqual([
				{ ...registered, queuePresence },
				...rows.slice(0, 1004)
			]);
			expect(result.total).toBe(1005);
		});

		it('keeps already returned rows if the last page disappears during a refresh', async () => {
			vi.mocked(fetchData)
				.mockReset()
				.mockResolvedValueOnce(first)
				.mockRejectedValueOnce(new Error('EMPTY'));
			const result = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.MY_SESSION,
				count: 1005
			});
			expect(result.total).toBe(1000);
			expect(result.count).toBe(1000);
			expect(result.sessions).toEqual(first.sessions);
		});

		it('does not request another batch after cancellation', async () => {
			const controller = new AbortController();
			vi.mocked(fetchData)
				.mockReset()
				.mockImplementationOnce(async () => {
					controller.abort();
					return first;
				});
			await expect(
				apiGetConsultantSessionList({
					type: SESSION_LIST_TYPES.MY_SESSION,
					count: 1005,
					signal: controller.signal
				})
			).rejects.toThrow('ABORT');
			expect(fetchData).toHaveBeenCalledTimes(1);
		});
	});

	it.each(['registered', 'anonymous'])(
		'ignores a replayed last page from the shorter %s feed at the exact requested offset',
		async (shorter) => {
			vi.mocked(fetchData)
				.mockReset()
				.mockImplementation(async ({ url }) =>
					url.includes(`/${shorter}?`)
						? {
								sessions: [{ session: { id: 5 } }],
								offset: 0,
								count: 10,
								total: 5
							}
						: {
								sessions: [{ session: { id: 6 } }],
								offset: 5,
								count: 10,
								total: 6
							}
				);
			const page = await apiGetConsultantSessionList({
				type: SESSION_LIST_TYPES.ENQUIRY,
				offset: 5,
				count: 10
			});
			expect(page).toEqual({
				sessions: [{ session: { id: 6 } }],
				offset: 5,
				count: 1,
				total: 6
			});
			const queries = vi
				.mocked(fetchData)
				.mock.calls.map(([{ url }]) => new URL(url).search);
			expect(queries).toEqual([
				'?count=10&filter=all&offset=5',
				'?count=10&filter=all&offset=5'
			]);
		}
	);

	it('returns no repeated rows beyond the end of both feeds', async () => {
		vi.mocked(fetchData).mockResolvedValue({
			sessions: [{ session: { id: 23 } }],
			offset: 20,
			count: 10,
			total: 23
		});
		const page = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY,
			offset: 30,
			count: 10
		});
		expect(page).toEqual({
			sessions: [],
			offset: 30,
			count: 0,
			total: 23
		});
	});

	it('retains further pages when the anonymous feed is longer', async () => {
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) =>
			url.includes('/anonymous')
				? {
						sessions: [{ session: { id: 2 } }],
						total: 31,
						offset: 0,
						count: 15
					}
				: {
						sessions: [{ session: { id: 1 } }],
						total: 1,
						offset: 0,
						count: 15
					}) as any);
		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});
		expect(result.total).toBeGreaterThan(15);
	});

	it('uses a shared requested offset for both feeds even when their pages overlap', async () => {
		vi.mocked(fetchData).mockReset();
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) =>
			url.includes('/anonymous')
				? {
						sessions: [
							{ session: { id: 7 } },
							{ session: { id: 8 } }
						],
						total: 33
					}
				: { sessions: [{ session: { id: 7 } }], total: 16 }) as any);
		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY,
			offset: 15,
			count: 15
		});
		expect(result.sessions.map((row) => row.session.id)).toEqual([7, 8]);
		expect(result.total).toBe(33);
		expect(result.count).toBe(2);
		expect(
			vi
				.mocked(fetchData)
				.mock.calls.every(([arg]) => arg.url.includes('offset=15'))
		).toBe(true);
	});
	it('loads both registered and anonymous enquiries for the enquiry tab', async () => {
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) =>
			url.includes('/anonymous')
				? { sessions: [{ session: { id: 2 } }], total: 1 }
				: { sessions: [{ session: { id: 1 } }], total: 1 }) as any);

		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});

		const calledUrls = vi
			.mocked(fetchData)
			.mock.calls.map(([arg]: any) => arg.url);
		expect(calledUrls).toContain(
			`https://api.oriso-dev.site/service/conversations/consultants/enquiries/registered?count=${SESSION_COUNT}&filter=all&offset=0`
		);
		expect(calledUrls).toContain(
			`https://api.oriso-dev.site/service/conversations/consultants/enquiries/anonymous?count=${SESSION_COUNT}&filter=all&offset=0`
		);
		// Both feeds are merged so true-anonymous live-chat sessions appear alongside registered ones.
		expect(result.sessions.map((s: any) => s.session.id).sort()).toEqual([
			1, 2
		]);
	});

	it('dedupes sessions present in both enquiry feeds by session id', async () => {
		vi.mocked(fetchData).mockResolvedValue({
			sessions: [{ session: { id: 7 } }],
			total: 1
		});

		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});

		expect(result.sessions.map((s: any) => s.session.id)).toEqual([7]);
	});

	it('keeps live-chat enquiries when the registered feed is empty (204/EMPTY)', async () => {
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) => {
			if (url.includes('/registered')) {
				throw new Error('EMPTY');
			}
			return {
				sessions: [{ session: { id: 42 } }],
				offset: 0,
				count: 1,
				total: 1
			};
		}) as any);

		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});

		// Regression: an empty registered feed must not discard the anonymous
		// live-chat queue ("Aktuell liegen keine Erstanfragen vor" bug).
		expect(result.sessions.map((s: any) => s.session.id)).toEqual([42]);
		expect(result.total).toBe(1);
	});

	it('keeps registered enquiries when the anonymous feed is empty (204/EMPTY)', async () => {
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) => {
			if (url.includes('/anonymous')) {
				throw new Error('EMPTY');
			}
			return { sessions: [{ session: { id: 7 } }], total: 1 };
		}) as any);

		const result = await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.ENQUIRY
		});

		expect(result.sessions.map((s: any) => s.session.id)).toEqual([7]);
	});

	it('rethrows EMPTY only when both enquiry feeds are empty', async () => {
		vi.mocked(fetchData).mockImplementation((async () => {
			throw new Error('EMPTY');
		}) as any);

		await expect(
			apiGetConsultantSessionList({ type: SESSION_LIST_TYPES.ENQUIRY })
		).rejects.toThrow('EMPTY');
	});

	it('propagates hard failures of the registered feed', async () => {
		vi.mocked(fetchData).mockImplementation((async ({ url }: any) => {
			if (url.includes('/registered')) {
				throw new Error('Internal Server Error');
			}
			return { sessions: [{ session: { id: 2 } }], total: 1 };
		}) as any);

		await expect(
			apiGetConsultantSessionList({ type: SESSION_LIST_TYPES.ENQUIRY })
		).rejects.toThrow('Internal Server Error');
	});

	it('loads consultant sessions with pagination', async () => {
		vi.mocked(fetchData).mockResolvedValue({ sessions: [], total: 0 });

		await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			offset: 30,
			count: 10
		});

		expect(fetchData).toHaveBeenCalledWith({
			url: 'https://api.oriso-dev.site/service/users/sessions/consultants?status=2&count=10&filter=all&offset=30',
			method: 'GET',
			responseHandling: ['EMPTY', 'FORBIDDEN'],
			isCurrentRequest: expect.any(Function),
			timeout: TIMEOUT
		});
	});

	it('loads archived sessions without sending the filter query param', async () => {
		vi.mocked(fetchData).mockResolvedValue({ sessions: [], total: 0 });

		await apiGetConsultantSessionList({
			type: SESSION_LIST_TYPES.MY_SESSION,
			sessionListTab: SESSION_LIST_TAB_ARCHIVE,
			count: 5,
			offset: 10
		});

		expect(fetchData).toHaveBeenCalledWith({
			url: 'https://api.oriso-dev.site/service/conversations/consultants/mymessages/archive?count=5&offset=10',
			method: 'GET',
			responseHandling: ['EMPTY', 'FORBIDDEN'],
			isCurrentRequest: expect.any(Function),
			timeout: TIMEOUT
		});
	});
});
