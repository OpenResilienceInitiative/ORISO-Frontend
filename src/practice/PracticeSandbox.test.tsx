// @vitest-environment oriso-jsdom
import * as React from 'react';
import { StrictMode, useContext } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { PracticeSandbox, usePracticeSandbox } from './PracticeSandbox';
import { PracticeBlockedRequestError } from './networkGuard';
import { practiceCounsellorFixture } from './fixtures/practiceCounsellorFixture';
import { endpoints } from '../resources/scripts/endpoints';
import { MatrixClientContext } from '../globalState/context/MatrixClientContext';
import {
	getMatrixClientService,
	setMatrixClientServiceRef
} from '../services/matrixClientRegistry';
import {
	isRestorableSessionPath,
	rememberLastOpenSession
} from '../utils/lastOpenSession';
import {
	PRACTICE_ENQUIRY_SESSION_ID,
	PRACTICE_MAIN_ROOM_ID,
	PRACTICE_TEAM_ROOM_ID,
	PRACTICE_TOPIC_ID
} from './practiceIds';
import { TopicsContext } from '../globalState/provider/TopicsProvider';
import { NotificationsContext } from '../globalState/provider/NotificationsProvider';
import { FakeMatrixService } from './fakeMatrix/FakeMatrixService';
import { I18nextProvider } from 'react-i18next';
import {
	createPracticeTestI18n,
	createTestScript
} from './script/scriptTestSupport';
import {
	endPractice,
	enterPracticeMode,
	exitPracticeMode,
	isPracticeMode
} from './practiceMode';
import {
	SessionsDataContext,
	SET_SESSIONS
} from '../globalState/provider/SessionsDataProvider';
import { fetchData, FETCH_ERRORS, FETCH_METHODS } from '../api/fetchData';
import {
	apiGetConsultantEnquiryCount,
	apiGetConsultantSessionList
} from '../api/apiGetConsultantSessionList';
import { SESSION_LIST_TYPES } from '../components/session/sessionHelpers';
import { redirectToErrorPage } from '../components/error/errorHandling';

vi.mock('../components/error/errorHandling', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../components/error/errorHandling')
	>()),
	redirectToErrorPage: vi.fn()
}));

const realService = { real: true } as any;
const counsellor = practiceCounsellorFixture();
const enquiryFeed = `${endpoints.consultantEnquiriesBase}registered?count=15&filter=all&offset=0`;
let baseFetch: ReturnType<typeof vi.fn>;
let pageFetch: typeof window.fetch;

beforeEach(() => {
	baseFetch = vi.fn(async () => new Response('real', { status: 200 }));
	pageFetch = vi.fn(async () => new Response('page', { status: 200 }));
	window.fetch = pageFetch;
	setMatrixClientServiceRef(realService);
	(window as any).__activeSessionContext = { real: true };
});
afterEach(async () => {
	cleanup();
	await settle();
	setMatrixClientServiceRef(null);
	delete (window as any).__activeSessionContext;
	vi.restoreAllMocks();
});

/** Uninstall waits one macrotask so the practice tree's own cleanups drain. */
const settle = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const sandbox = (children: React.ReactNode = null) => (
	<PracticeSandbox
		counsellor={counsellor}
		script={createTestScript()}
		baseFetch={baseFetch as any}
	>
		{children}
	</PracticeSandbox>
);

describe('PracticeSandbox', () => {
	describe('consultant enquiry reads', () => {
		const list = () =>
			apiGetConsultantSessionList({ type: SESSION_LIST_TYPES.ENQUIRY });
		const page = (
			id = PRACTICE_ENQUIRY_SESSION_ID,
			matrixRoomId = PRACTICE_MAIN_ROOM_ID
		) =>
			Response.json({
				sessions: [{ session: { id, matrixRoomId } }],
				total: 1,
				count: 1,
				offset: 0
			});
		const empty = () => new Response(null, { status: 204 });
		const mount = (start: 'enquiry' | 'liveChat' = 'enquiry') => {
			let rest: ReturnType<typeof usePracticeSandbox>['world']['rest'];
			const Probe = () => {
				rest = usePracticeSandbox().world.rest;
				return null;
			};
			const view = render(
				<PracticeSandbox
					counsellor={counsellor}
					start={start}
					script={createTestScript()}
					baseFetch={baseFetch}
				>
					<Probe />
				</PracticeSandbox>
			);
			return { view, rest };
		};

		afterEach(async () => {
			cleanup();
			await settle();
			exitPracticeMode();
		});

		const cases = [
			{ start: 'enquiry', guarded: false },
			{ start: 'liveChat', guarded: false },
			{ start: 'enquiry', guarded: true },
			{ start: 'liveChat', guarded: true }
		] as const;
		it.each(cases)(
			'loads the $start case and count from memory (guarded $guarded)',
			async ({ start, guarded }) => {
				if (guarded)
					enterPracticeMode({ tourId: 'consultant-walkthrough' });
				mount(start);
				await expect(apiGetConsultantEnquiryCount()).resolves.toBe(1);
				await expect(list()).resolves.toMatchObject({
					count: 1,
					total: 1,
					sessions: [
						{
							session: {
								id: PRACTICE_ENQUIRY_SESSION_ID,
								matrixRoomId: PRACTICE_MAIN_ROOM_ID
							}
						}
					]
				});
				expect(baseFetch).not.toHaveBeenCalled();
				expect(pageFetch).not.toHaveBeenCalled();
			}
		);

		it.each(cases)(
			'uses the legacy $start feeds from memory (guarded $guarded)',
			async ({ start, guarded }) => {
				if (guarded)
					enterPracticeMode({ tourId: 'consultant-walkthrough' });
				const { rest } = mount(start);
				vi.spyOn(rest, 'handle').mockResolvedValueOnce(
					new Response(null, { status: 404 })
				);
				await expect(apiGetConsultantEnquiryCount()).resolves.toBe(1);
				expect(baseFetch).not.toHaveBeenCalled();
				expect(pageFetch).not.toHaveBeenCalled();
			}
		);

		it.each([
			[0, PRACTICE_MAIN_ROOM_ID],
			[-7, PRACTICE_MAIN_ROOM_ID],
			[PRACTICE_ENQUIRY_SESSION_ID, '!real:test'],
			[PRACTICE_ENQUIRY_SESSION_ID, PRACTICE_TEAM_ROOM_ID]
		] as const)(
			'rejects invalid practice session %i in room %s',
			async (id, room) => {
				const { rest } = mount();
				vi.spyOn(rest, 'handle')
					.mockResolvedValueOnce(page(id, room))
					.mockResolvedValueOnce(empty());
				await expect(list()).rejects.toThrow(
					'Invalid consultant list response'
				);
			}
		);

		it('rejects the exact reserved pair from a live response', async () => {
			vi.mocked(pageFetch)
				.mockResolvedValueOnce(page())
				.mockResolvedValueOnce(empty());
			await expect(list()).rejects.toThrow(
				'Invalid consultant list response'
			);
		});

		it('rejects the reserved pair when the unmounted sandbox is draining', async () => {
			const { view } = mount();
			baseFetch
				.mockResolvedValueOnce(page())
				.mockResolvedValueOnce(empty());
			view.unmount();
			await expect(list()).rejects.toThrow(
				'Invalid consultant list response'
			);
			expect(baseFetch).toHaveBeenCalledTimes(2);
		});

		it('rejects a live request overtaken by practice', async () => {
			const pending = Promise.withResolvers<Response>();
			vi.mocked(pageFetch)
				.mockReturnValueOnce(pending.promise)
				.mockResolvedValueOnce(empty());
			const read = list();
			mount();
			pending.resolve(page());
			await expect(read).rejects.toThrow(FETCH_ERRORS.ABORT);
		});

		it('never sends an obsolete practice fallback to the live list', async () => {
			const { rest, view } = mount();
			const pending = Promise.withResolvers<Response>();
			vi.spyOn(rest, 'handle').mockReturnValueOnce(pending.promise);
			const read = apiGetConsultantEnquiryCount();
			view.unmount();
			pending.resolve(new Response(null, { status: 405 }));
			await expect(read).rejects.toThrow(FETCH_ERRORS.ABORT);
			expect(baseFetch).not.toHaveBeenCalled();
			expect(pageFetch).not.toHaveBeenCalled();
		});
	});

	it('answers practice endpoints from memory and passes everything else to the base fetch', async () => {
		render(sandbox());

		const practice = await window.fetch(new Request(enquiryFeed));
		const other = await window.fetch(new Request(endpoints.userData));

		expect((await practice.json()).sessions[0].session.id).toBe(
			PRACTICE_ENQUIRY_SESSION_ID
		);
		expect(await other.text()).toBe('real');
		expect(baseFetch).toHaveBeenCalledTimes(1);
		expect(pageFetch).not.toHaveBeenCalled();
	});

	it('never passes on a read for a practice id the fake does not know: it is answered empty in the page', async () => {
		render(sandbox());

		const unknownCase = await window.fetch(
			`${endpoints.sessionRooms}?rcGroupIds=-7`
		);
		const search = await window.fetch(
			`${endpoints.caseHandoverCandidates}?query=-7&offset=0&count=15`
		);
		const room = await window.fetch(
			`${endpoints.sessionBase}/${encodeURIComponent('!practice-9:practice.invalid')}/x`
		);

		expect([unknownCase.status, room.status]).toEqual([204, 204]);
		// The case search is the fake's anyway (FE#2545): it finds nothing.
		expect(await search.json()).toMatchObject({ sessions: [], total: 0 });
		expect(baseFetch).not.toHaveBeenCalled();
	});

	it('keeps the real view off the error page when the fake does not know a practice id', async () => {
		render(sandbox());

		await expect(
			fetchData({
				url: `${endpoints.sessionBase}/-7/supervisors`,
				method: FETCH_METHODS.GET
			})
		).resolves.toEqual({});
		await expect(
			fetchData({
				url: `${endpoints.sessionBase}/-7/archive`,
				method: FETCH_METHODS.PUT
			})
		).rejects.toThrow(/blocked PUT/);

		expect(redirectToErrorPage).not.toHaveBeenCalled();
		expect(baseFetch).not.toHaveBeenCalled();
	});

	it('patches fetch during render so the first child effect already reaches the fake', async () => {
		const seen: number[] = [];
		const Child = () => {
			React.useEffect(() => {
				void window
					.fetch(new Request(enquiryFeed))
					.then((response) => seen.push(response.status));
			}, []);
			return null;
		};

		render(sandbox(<Child />));
		await act(async () => undefined);

		expect(seen).toEqual([200]);
		expect(baseFetch).not.toHaveBeenCalled();
	});

	it('provides the fake Matrix service to context and registry and restores the real one on exit', async () => {
		let fromContext: unknown;
		const Probe = () => {
			fromContext = useContext(MatrixClientContext)?.matrixClientService;
			return null;
		};

		const view = render(sandbox(<Probe />));

		expect(fromContext).toBeInstanceOf(FakeMatrixService);
		expect(getMatrixClientService()).toBe(fromContext);
		view.unmount();
		await settle();
		expect(getMatrixClientService()).toBe(realService);
		expect(window.fetch).toBe(pageFetch);
	});

	it('stays installed through StrictMode effect replays and uninstalls once on exit', async () => {
		const view = render(<StrictMode>{sandbox()}</StrictMode>);
		await settle();

		expect(window.fetch).not.toBe(pageFetch);
		expect(getMatrixClientService()).toBeInstanceOf(FakeMatrixService);

		view.unmount();
		await settle();

		expect(window.fetch).toBe(pageFetch);
		expect(getMatrixClientService()).toBe(realService);
	});

	it('keeps practice cleanup requests away from the network while unmounting', async () => {
		const activeView = () =>
			window.fetch(
				new Request(`${endpoints.eventNotifications}/active-view`, {
					method: 'PATCH',
					body: JSON.stringify({
						roomId: PRACTICE_MAIN_ROOM_ID,
						active: false
					})
				})
			);
		let cleanupRequest: Promise<Response> | undefined;
		const Child = () => {
			React.useEffect(
				() => () => {
					cleanupRequest = activeView();
				},
				[]
			);
			return null;
		};

		const view = render(sandbox(<Child />));
		view.unmount();

		expect((await cleanupRequest)?.status).toBe(204);
		expect(baseFetch).not.toHaveBeenCalled();
	});

	it('hides the practice session from window.__activeSessionContext and restores the real one', async () => {
		const view = render(sandbox());

		(window as any).__activeSessionContext = { practice: true };
		expect((window as any).__activeSessionContext).toEqual({ real: true });

		view.unmount();
		await settle();
		expect((window as any).__activeSessionContext).toEqual({ real: true });
		(window as any).__activeSessionContext = { next: true };
		expect((window as any).__activeSessionContext).toEqual({ next: true });
	});

	it('never touches browser storage', async () => {
		const setItem = vi.spyOn(Storage.prototype, 'setItem');
		const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
		const clear = vi.spyOn(Storage.prototype, 'clear');
		const openDb = vi.fn();
		vi.stubGlobal('indexedDB', { open: openDb });

		const view = render(sandbox());
		await window.fetch(new Request(enquiryFeed));
		view.unmount();
		await settle();

		expect(setItem).not.toHaveBeenCalled();
		expect(removeItem).not.toHaveBeenCalled();
		expect(clear).not.toHaveBeenCalled();
		expect(openDb).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});

	it('never remembers a practice session as the last open session', () => {
		const setItem = vi.spyOn(Storage.prototype, 'setItem');
		const practicePaths = [
			`/sessions/consultant/sessionView/${PRACTICE_MAIN_ROOM_ID}/${PRACTICE_ENQUIRY_SESSION_ID}`,
			`/sessions/consultant/sessionView/session/${PRACTICE_ENQUIRY_SESSION_ID}`
		];

		practicePaths.forEach((path) => {
			expect(isRestorableSessionPath(path)).toBe(false);
			rememberLastOpenSession(counsellor.userId, path);
		});

		expect(setItem).not.toHaveBeenCalled();
	});

	it('keeps practice list data out of the app-level sessions store', () => {
		const outer = { sessions: [{ real: true }], dispatch: vi.fn() };
		let inner: any;
		const Probe = () => {
			inner = useContext(SessionsDataContext);
			return null;
		};
		render(
			<SessionsDataContext.Provider value={outer as any}>
				{sandbox(<Probe />)}
			</SessionsDataContext.Provider>
		);

		act(() =>
			inner.dispatch({
				type: SET_SESSIONS,
				sessions: [{ session: { id: PRACTICE_ENQUIRY_SESSION_ID } }]
			})
		);

		expect(inner.sessions).toEqual([
			{ session: { id: PRACTICE_ENQUIRY_SESSION_ID } }
		]);
		expect(outer.dispatch).not.toHaveBeenCalled();
	});

	it('shows the practice view only the practice topic', () => {
		let topics: any;
		const Probe = () => {
			topics = useContext(TopicsContext)?.topics;
			return null;
		};
		render(
			<TopicsContext.Provider
				value={{
					topics: [{ id: 7, name: 'Real' }] as any,
					refreshTopics() {}
				}}
			>
				{sandbox(<Probe />)}
			</TopicsContext.Provider>
		);

		expect(topics.map(({ id }) => id)).toEqual([PRACTICE_TOPIC_ID]);
	});

	it('keeps practice events out of the real notification feed but still shows toasts', () => {
		const outer = {
			notifications: [],
			addNotification: vi.fn(),
			addEventNotification: vi.fn()
		};
		let inner: any;
		const Probe = () => {
			inner = useContext(NotificationsContext);
			return null;
		};
		render(
			<NotificationsContext.Provider value={outer as any}>
				{sandbox(<Probe />)}
			</NotificationsContext.Provider>
		);

		inner.addEventNotification({
			eventType: 'supervisor.added',
			title: 'x'
		});
		inner.addNotification({ title: 'Supervision hinzugefügt' });

		expect(outer.addEventNotification).not.toHaveBeenCalled();
		expect(outer.addNotification).toHaveBeenCalledWith({
			title: 'Supervision hinzugefügt'
		});
	});

	describe('ending practice on top of the guard', () => {
		afterEach(() => exitPracticeMode());

		it('holds the exit until it has drained and uninstalled, so the guard unwinds cleanly', async () => {
			enterPracticeMode({ tourId: 'consultant-walkthrough' });
			const view = render(
				<PracticeSandbox
					counsellor={counsellor}
					script={createTestScript()}
				>
					{null}
				</PracticeSandbox>
			);
			await settle();

			// The surface unmounts the sandbox on "closing", after the call.
			const ended = endPractice();
			view.unmount();
			await act(() => ended);

			expect(window.fetch).toBe(pageFetch);
			expect(getMatrixClientService()).toBe(realService);
		});

		it('keeps the guard on until a practice request still in flight at the end is answered by the fake', async () => {
			enterPracticeMode({ tourId: 'consultant-walkthrough' });
			const view = render(
				<PracticeSandbox
					counsellor={counsellor}
					script={createTestScript()}
				>
					{null}
				</PracticeSandbox>
			);
			await settle();
			let finishBody = () => undefined as void;
			const body = new ReadableStream<Uint8Array>({
				start(controller) {
					finishBody = () => {
						controller.enqueue(
							new TextEncoder().encode(
								JSON.stringify({
									roomId: PRACTICE_MAIN_ROOM_ID,
									active: false
								})
							)
						);
						controller.close();
					};
				}
			});
			const inFlight = window.fetch(
				new Request(`${endpoints.eventNotifications}/active-view`, {
					method: 'PATCH',
					body,
					duplex: 'half'
				} as RequestInit)
			);

			const ended = endPractice();
			view.unmount();
			await settle();
			await settle();
			expect(isPracticeMode()).toBe(true);

			finishBody();
			expect((await inFlight).status).toBe(204);
			await act(() => ended);

			expect(isPracticeMode()).toBe(false);
			expect(window.fetch).toBe(pageFetch);
			expect(pageFetch).not.toHaveBeenCalled();
		});

		it('never passes a Gesprächskreis create on to the real backend while practice drains', async () => {
			enterPracticeMode({ tourId: 'consultant-group-circle' });
			const view = render(
				<PracticeSandbox
					counsellor={counsellor}
					script={createTestScript()}
					start="groupCircle"
					baseFetch={baseFetch as any}
				>
					{null}
				</PracticeSandbox>
			);
			await settle();
			// A practice request still in flight keeps the sandbox draining.
			let finishBody = () => undefined as void;
			const body = new ReadableStream<Uint8Array>({
				start(controller) {
					finishBody = () => {
						controller.enqueue(
							new TextEncoder().encode(
								JSON.stringify({
									roomId: PRACTICE_MAIN_ROOM_ID,
									active: false
								})
							)
						);
						controller.close();
					};
				}
			});
			const inFlight = window.fetch(
				new Request(`${endpoints.eventNotifications}/active-view`, {
					method: 'PATCH',
					body,
					duplex: 'half'
				} as RequestInit)
			);
			const ended = endPractice();
			view.unmount();
			await settle();

			// The create URL carries no practice id: unanswered, it would
			// fall through to the base fetch.
			await expect(
				window.fetch(
					new Request(`${endpoints.groupChatBase}v2/new`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify({ topic: 'Übung' })
					})
				)
			).rejects.toBeInstanceOf(PracticeBlockedRequestError);
			expect(baseFetch).not.toHaveBeenCalled();

			finishBody();
			await inFlight;
			await act(() => ended);
			expect(baseFetch).not.toHaveBeenCalled();
		});
	});

	it('keeps the real Zeitstrahl out of the practice view: no rows, no counts, no feed actions', () => {
		const realRow = {
			id: '7',
			title: 'Neue Nachricht von Kim',
			readAt: null
		};
		const outer = {
			notifications: [],
			notificationFeed: [realRow],
			unreadNotificationCount: 3,
			serverUnreadTotal: 3,
			hasUnreadNotifications: true,
			visibleUnreadCount: 3,
			hiddenUnreadInLoadedPages: 1,
			hasOlderNotifications: true,
			addNotification: vi.fn(),
			addEventNotification: vi.fn(),
			refreshNotificationFeed: vi.fn(),
			loadOlderNotifications: vi.fn(),
			markNotificationAsRead: vi.fn(),
			markNotificationsReadConfirmed: vi.fn(),
			markAllNotificationsAsRead: vi.fn(),
			clearNotificationFeed: vi.fn()
		};
		let inner: any;
		const Probe = () => {
			inner = useContext(NotificationsContext);
			return null;
		};
		render(
			<NotificationsContext.Provider value={outer as any}>
				{sandbox(<Probe />)}
			</NotificationsContext.Provider>
		);

		expect(inner.notificationFeed).toEqual([]);
		expect(inner.unreadNotificationCount).toBe(0);
		expect(inner.visibleUnreadCount).toBe(0);
		expect(inner.hasUnreadNotifications).toBe(false);
		expect(inner.hasOlderNotifications).toBe(false);
		inner.markNotificationAsRead('7');
		inner.markAllNotificationsAsRead();
		inner.clearNotificationFeed();
		inner.loadOlderNotifications();
		inner.refreshNotificationFeed();
		expect(outer.markNotificationAsRead).not.toHaveBeenCalled();
		expect(outer.markAllNotificationsAsRead).not.toHaveBeenCalled();
		expect(outer.clearNotificationFeed).not.toHaveBeenCalled();
		expect(outer.loadOlderNotifications).not.toHaveBeenCalled();
		expect(outer.refreshNotificationFeed).not.toHaveBeenCalled();
	});

	it('restarts from fresh fixtures', async () => {
		let restart: () => void = () => undefined;
		const Probe = () => {
			restart = usePracticeSandbox().restart;
			return null;
		};
		render(sandbox(<Probe />));
		await window.fetch(
			new Request(
				`${endpoints.sessionBase}/new/${PRACTICE_ENQUIRY_SESSION_ID}`,
				{ method: 'PUT' }
			)
		);
		expect((await window.fetch(new Request(enquiryFeed))).status).toBe(204);

		act(() => restart());

		expect((await window.fetch(new Request(enquiryFeed))).status).toBe(200);
	});

	describe('script language', () => {
		const inPageLanguage = (
			i18n: ReturnType<typeof createPracticeTestI18n>,
			children: React.ReactNode
		) => (
			<I18nextProvider i18n={i18n}>
				<PracticeSandbox
					counsellor={counsellor}
					baseFetch={baseFetch as any}
				>
					{children}
				</PracticeSandbox>
			</I18nextProvider>
		);

		it('builds the script from the language the page is in when practice starts', () => {
			let world: any;
			let topics: any;
			const Probe = () => {
				world = usePracticeSandbox().world;
				topics = useContext(TopicsContext)?.topics;
				return null;
			};

			render(inPageLanguage(createPracticeTestI18n('fr'), <Probe />));

			expect(world.script.locale).toBe('fr');
			expect(world.rest.getCase().user.displayName).toBe(
				'Sam Muster (exercice)'
			);
			expect(topics.map(({ name }) => name)).toEqual(['Exercice']);
		});

		it('keeps that language through a switch of the page and through a restart', async () => {
			const i18n = createPracticeTestI18n('en');
			let world: any;
			let restart: () => void = () => undefined;
			const Probe = () => {
				({ world, restart } = usePracticeSandbox());
				return null;
			};
			const view = render(inPageLanguage(i18n, <Probe />));

			await act(async () => {
				await i18n.changeLanguage('tr');
			});
			view.rerender(inPageLanguage(i18n, <Probe />));
			act(() => restart());

			expect(world.script.locale).toBe('en');
			expect(world.rest.getCase().user.displayName).toBe(
				'Sam Muster (practice)'
			);
		});

		it('refuses to start without a script and without an i18n instance', () => {
			vi.spyOn(console, 'error').mockImplementation(() => undefined);

			expect(() =>
				render(
					<PracticeSandbox counsellor={counsellor}>
						{null}
					</PracticeSandbox>
				)
			).toThrow(/i18n/);
		});
	});
});
