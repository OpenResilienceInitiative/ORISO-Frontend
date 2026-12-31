// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';

vi.mock('lottie-web', () => ({ default: {} }));
vi.mock('lottie-react', () => ({ default: () => null }));
const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
	const actual =
		await vi.importActual<typeof import('react-router-dom')>(
			'react-router-dom'
		);
	return { ...actual, useNavigate: () => navigate };
});

const sessionState = vi.hoisted(() => ({
	ready: true,
	item: {
		id: 15,
		active: false,
		matrixRoomId: '!room:oriso',
		consultingType: 1,
		topic: 'Trauerbegleitung',
		assignedAgencies: [{ name: 'Caritas Berlin' }],
		startDate: '2026-09-07',
		startTime: '18:00',
		duration: 90,
		hintMessage: 'Willkommen.'
	} as Record<string, unknown> | null
}));
vi.mock('../../../api', () => ({
	apiGetAskerSessionList: vi.fn(() =>
		Promise.resolve({
			sessions: sessionState.item ? [{ chat: sessionState.item }] : []
		})
	),
	apiGetGroupChatInfo: vi.fn(() =>
		Promise.resolve({ active: false, id: 15, matrixRoomId: '!room:oriso' })
	),
	apiPutGroupChat: vi.fn(() => Promise.resolve()),
	GROUP_CHAT_API: { JOIN: '/join', ASSIGN: '/assign' },
	FETCH_ERRORS: { USER_BANNED_FROM_CHAT: 'USER_BANNED_FROM_CHAT' }
}));
const invite = vi.hoisted(() => ({
	subject: 'guest-1',
	binding: 'current-policy',
	record: vi.fn<() => Promise<void>>()
}));
vi.mock('../../sessionCookie/currentAuthSubject', () => ({
	getCurrentAuthSubject: () => invite.subject
}));
vi.mock('../consent/useGroupConsent', () => ({
	useGroupConsent: (agencyId?: number) => ({
		readable: true,
		invitePolicy: agencyId ? { agencyId, binding: invite.binding } : null,
		record: invite.record
	})
}));
const waiting = vi.hoisted(() => ({ status: 'WAITING' as string }));
vi.mock('../../../api/apiGroupWaitingRoom', () => ({
	apiWaitInGroupChat: vi.fn(() =>
		Promise.resolve({ id: 77, status: waiting.status })
	)
}));
vi.mock('../../../api/apiDirectLinks', () => ({
	apiCancelOwnCallKnock: vi.fn(() => Promise.resolve())
}));
vi.mock('../../../api/apiGetChatRoomById', () => ({
	apiGetChatRoomById: vi.fn(() => Promise.resolve({ sessions: [] }))
}));
vi.mock('../../../api/apiGetChatOccurrences', () => ({
	apiGetChatOccurrences: vi.fn()
}));
vi.mock('../useGroupChatAuthorContent', () => ({
	useGroupChatAuthorContent: () => ({
		hintMessage: 'Willkommen.',
		rules: ['Regel eins']
	})
}));
vi.mock('../../waitingRoom/WaitingRoomFrame', () => ({
	WaitingRoomFrame: ({ children }: { children: React.ReactNode }) => (
		<>{children}</>
	)
}));
/* What the room's onJoin hands back: the closing animation holds the screen
   covered for it (ORISO-Frontend#1737). */
const joinResult = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('./GroupWaitingRoom', () => ({
	GroupWaitingRoom: (props: {
		topicName?: string;
		agencyName?: string;
		active: boolean;
		joinBlocked?: boolean;
		joinRetry?: boolean;
		consentRecorded?: boolean;
		joinNotice?: string;
		plannedStart: Date | null;
		onJoin: () => unknown;
		admissionWaiting?: string;
		openBeforeStart?: boolean;
		deletionDueAt?: string | null;
	}) => (
		<div
			data-testid="waiting-room"
			data-deletion-due-at={props.deletionDueAt ?? ''}
			data-planned={props.plannedStart?.toISOString()}
			data-consent-recorded={String(Boolean(props.consentRecorded))}
		>
			{props.joinNotice && <p role="alert">{props.joinNotice}</p>}
			{props.admissionWaiting && (
				<p data-testid="admission-waiting">{props.admissionWaiting}</p>
			)}
			<span>{props.topicName}</span>
			<span>{props.agencyName}</span>
			<button
				onClick={() => {
					joinResult.value = props.onJoin();
				}}
				disabled={
					(!props.active && !props.openBeforeStart) ||
					props.joinBlocked
				}
			>
				{props.joinRetry ? 'retry join' : 'join'}
			</button>
		</div>
	)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (_key: string, fallback?: string) => fallback ?? _key
	})
}));

const { GroupEntryRoom } = await import('./GroupEntryRoom');
const { appSnackbarStack } = await import('../../m3Snackbar/snackbarStack');
const { rememberGroupInviteJoin, readGroupInviteJoin } = await import(
	'../waitingAdmission/groupInviteJoinIntent'
);
const { shouldAutoJoinCall } = await import('../waitingAdmission/callAutoJoin');
const { apiGetChatOccurrences } = await import(
	'../../../api/apiGetChatOccurrences'
);
const { apiWaitInGroupChat } = await import('../../../api/apiGroupWaitingRoom');
const { apiPutGroupChat, apiGetAskerSessionList, apiGetGroupChatInfo } =
	await import('../../../api');
const { UserDataContext } = await import(
	'../../../globalState/context/UserDataContext'
);

/* #1499: a counsellor who reaches the client's entry room (old link,
   bookmark) goes on to the group in her own session view. */
const renderRoomAsCounsellor = (path = '/groups/15/entry') =>
	render(
		<UserDataContext.Provider
			value={
				{
					userData: {
						grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT']
					}
				} as any
			}
		>
			<MemoryRouter initialEntries={[path]}>
				<Routes>
					<Route
						path="/groups/:chatId/entry"
						element={<GroupEntryRoom />}
					/>
					<Route
						path="/sessions/consultant/sessionView/chat/:chatId"
						element={<div data-testid="counsellor-group" />}
					/>
					<Route
						path="/sessions/consultant/sessionView"
						element={<div data-testid="counsellor-list" />}
					/>
				</Routes>
			</MemoryRouter>
		</UserDataContext.Provider>
	);

const CLIENT = { grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT'] };
/* The client's agreement to the group's privacy statement is on record. */
const CLIENT_AGREED = {
	...CLIENT,
	dataPrivacyConfirmation: '2026-09-23T10:00:00Z'
};
const COUNSELLOR = { grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'] };

const roomFor = (userData: unknown) => (
	<UserDataContext.Provider value={{ userData } as any}>
		<MemoryRouter initialEntries={['/groups/15/entry']}>
			<Routes>
				<Route
					path="/groups/:chatId/entry"
					element={<GroupEntryRoom />}
				/>
				<Route
					path="/sessions/consultant/sessionView/chat/:chatId"
					element={<div data-testid="counsellor-group" />}
				/>
			</Routes>
		</MemoryRouter>
	</UserDataContext.Provider>
);

const renderRoom = (userData: unknown = CLIENT_AGREED) =>
	render(roomFor(userData));

describe('GroupEntryRoom', () => {
	afterEach(cleanup);
	beforeEach(() => {
		vi.clearAllMocks();
		sessionStorage.clear();
		invite.subject = 'guest-1';
		invite.binding = 'current-policy';
		invite.record.mockReset().mockResolvedValue(undefined);
		// Cases below change these answers; every case starts from the defaults.
		vi.mocked(apiGetAskerSessionList).mockImplementation(() =>
			Promise.resolve({
				sessions: sessionState.item ? [{ chat: sessionState.item }] : []
			} as never)
		);
		vi.mocked(apiGetGroupChatInfo).mockImplementation(() =>
			Promise.resolve({
				active: false,
				id: 15,
				matrixRoomId: '!room:oriso'
			} as never)
		);
		sessionState.ready = true;
		sessionState.item = { ...sessionState.item, active: false };
		delete (sessionState.item as Record<string, unknown>).modality;
		waiting.status = 'WAITING';
	});

	it('stays usable after the centre was refused for its legal texts (#3068)', async () => {
		sessionState.item = { ...sessionState.item, active: true };
		vi.mocked(apiPutGroupChat).mockImplementation(() =>
			Promise.reject(
				new Response('', {
					status: 403,
					headers: { 'X-Reason': 'CENTRE_LEGAL_TEXTS_MISSING' }
				})
			)
		);
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await act(async () => {
			expect(await joinResult.value).toBe(false);
		});
		expect(appSnackbarStack.getSnapshot().map(({ id }) => id)).toEqual([
			'counselling.legalTexts.blocked'
		]);

		fireEvent.click(screen.getByText('join'));
		await waitFor(() => expect(apiPutGroupChat).toHaveBeenCalledTimes(2));
		await act(async () => {
			await joinResult.value;
		});
		appSnackbarStack.clear();
		vi.mocked(apiPutGroupChat).mockImplementation(
			() => Promise.resolve() as never
		);
	});

	/* ORISO-UserService#1747 flow 2: someone who came through a video or
	   audio circle's invitation link knocks like everyone else (#2237). The
	   room used to join at once, so the moderator never saw them. */
	it('knocks in a video circle instead of joining, and joins once let in', async () => {
		sessionState.item = {
			...sessionState.item,
			active: true,
			modality: 'VIDEO'
		};
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(apiWaitInGroupChat).toHaveBeenCalledWith(15)
		);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
		expect(await screen.findByTestId('admission-waiting')).toBeTruthy();
	});

	it('joins the video circle and opens the chat after the moderator let the person in', async () => {
		sessionState.item = {
			...sessionState.item,
			active: true,
			modality: 'AUDIO'
		};
		waiting.status = 'ADMITTED';
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join')
		);
		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(
				'/sessions/user/view/!room%3Aoriso/15',
				{ replace: true }
			)
		);
	});

	/* Live circle, 4 Dec 2026: a guest pressed before the start and was in
	   the chat at once. Nobody enters before the moderation starts it; the
	   person waits and goes in by themselves once it runs. */
	it('does not join a video circle before it starts, even when let in early', async () => {
		sessionState.item = {
			...sessionState.item,
			active: false,
			modality: 'VIDEO'
		};
		waiting.status = 'ADMITTED';
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(
				screen.getByTestId('admission-waiting').textContent
			).toContain('Angemeldet')
		);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	/* Code review on FE#2812: an admission used before the start would have
	   run out by then. At the start the person knocks again and only that
	   answer lets them in. */
	it('knocks again at the start of a video circle after an early admission', async () => {
		sessionState.item = {
			...sessionState.item,
			active: false,
			modality: 'VIDEO'
		};
		waiting.status = 'ADMITTED';
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(
				screen.getByTestId('admission-waiting').textContent
			).toContain('Angemeldet')
		);
		expect(apiWaitInGroupChat).toHaveBeenCalledTimes(1);

		// The moderation starts the circle; the room notices on its next poll.
		waiting.status = 'WAITING';
		sessionState.item = { ...sessionState.item, active: true };
		vi.mocked(apiGetGroupChatInfo).mockResolvedValue({
			active: true,
			id: 15,
			matrixRoomId: '!room:oriso'
		} as never);
		await waitFor(
			() => expect(apiWaitInGroupChat).toHaveBeenCalledTimes(2),
			{ timeout: 7000 }
		);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	}, 10_000);

	it('waits for the start of a text circle and then joins by itself', async () => {
		sessionState.item = {
			...sessionState.item,
			active: false,
			modality: 'TEXT'
		};
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		expect(
			(await screen.findByTestId('admission-waiting')).textContent
		).toContain('Angemeldet');
		expect(apiPutGroupChat).not.toHaveBeenCalled();

		// The moderation starts the circle; the room notices on its next poll.
		sessionState.item = { ...sessionState.item, active: true };
		vi.mocked(apiGetGroupChatInfo).mockResolvedValue({
			active: true,
			id: 15,
			matrixRoomId: '!room:oriso'
		} as never);
		await waitFor(
			() => expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join'),
			{ timeout: 7000 }
		);
	}, 10_000);

	/* CodeRabbit on FE#2812: the wait belongs to the circle it was pressed
	   in. Another circle opened in the same room is not joined for it (the
	   client room is keyed by the circle's id, so its wait starts afresh). */
	it('does not join another circle opened while the person waits', async () => {
		const first = { ...sessionState.item, active: false, modality: 'TEXT' };
		const second = {
			...first,
			id: 16,
			active: true,
			matrixRoomId: '!other:oriso',
			topic: 'Zweiter Kreis'
		};
		vi.mocked(apiGetAskerSessionList).mockResolvedValue({
			sessions: [{ chat: first }, { chat: second }]
		} as never);
		vi.mocked(apiGetGroupChatInfo).mockImplementation(
			(id: number) =>
				Promise.resolve({
					active: id === 16,
					id,
					matrixRoomId: id === 16 ? '!other:oriso' : '!room:oriso',
					callerBanState: 'NOT_BANNED'
				}) as never
		);
		render(
			<UserDataContext.Provider
				value={{ userData: { ...CLIENT_AGREED, userId: 'u1' } } as any}
			>
				<MemoryRouter initialEntries={['/groups/15/entry']}>
					<Link to="/groups/16/entry">other</Link>
					<Routes>
						<Route
							path="/groups/:chatId/entry"
							element={<GroupEntryRoom />}
						/>
					</Routes>
				</MemoryRouter>
			</UserDataContext.Provider>
		);
		fireEvent.click(await screen.findByText('join'));
		expect(
			(await screen.findByTestId('admission-waiting')).textContent
		).toContain('Angemeldet');

		fireEvent.click(screen.getByText('other'));
		await screen.findByText('Zweiter Kreis');
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
		});
		expect(apiPutGroupChat).not.toHaveBeenCalled();
		expect(screen.queryByTestId('admission-waiting')).toBeNull();
	});

	describe('final submit from a registered circle invite', () => {
		beforeEach(() => {
			sessionState.item = {
				...sessionState.item,
				active: true,
				modality: 'VIDEO',
				assignedAgencies: [{ id: 88, name: 'Caritas Berlin' }]
			};
		});

		const submitInvite = (binding = 'current-policy') =>
			rememberGroupInviteJoin(15, { agencyId: 88, binding });

		/* The registration's waiting room hands over to this room: while the
		   group loads it keeps the gate's words, no "Please wait" and no
		   "Join" between the two. */
		it('keeps the gate words while the group loads, without a loader or "Join"', async () => {
			submitInvite();
			vi.mocked(apiGetAskerSessionList).mockImplementation(
				() => new Promise(() => {})
			);

			renderRoom(CLIENT);
			await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

			const gate = document.querySelector(
				'[data-cy="group-entry-loading-gate"]'
			);
			expect(gate?.textContent).toContain('Wird vorbereitet …');
			expect(gate?.textContent).not.toContain('Beitreten');
			expect(document.querySelector('.loading')).toBeNull();
		});

		it('waits automatically after one submit and opens the call only after admission', async () => {
			submitInvite();
			let admit: () => void;
			vi.mocked(apiWaitInGroupChat).mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						admit = () =>
							resolve({ id: 77, status: 'ADMITTED' } as never);
					})
			);

			renderRoom(CLIENT);

			// The request goes out in an effect after the waiting text shows.
			await screen.findByTestId('admission-waiting');
			await waitFor(() =>
				expect(apiWaitInGroupChat).toHaveBeenCalledWith(15)
			);
			expect(invite.record).toHaveBeenCalledTimes(1);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			expect(shouldAutoJoinCall(15)).toBe(false);

			await act(async () => admit());
			await waitFor(() =>
				expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join')
			);
			expect(shouldAutoJoinCall(15)).toBe(true);
			expect(readGroupInviteJoin(15)).toBeNull();
		});

		it('retries saving the same agreement without asking for it again', async () => {
			invite.record.mockRejectedValueOnce(
				new Error('Temporary save failure')
			);
			submitInvite();
			renderRoom(CLIENT);

			const retry = await screen.findByRole('button', {
				name: 'retry join'
			});
			expect(
				screen
					.getByTestId('waiting-room')
					.getAttribute('data-consent-recorded')
			).toBe('true');
			expect(readGroupInviteJoin(15)).not.toBeNull();
			expect(apiWaitInGroupChat).not.toHaveBeenCalled();

			fireEvent.click(retry);
			await screen.findByTestId('admission-waiting');
			await waitFor(() =>
				expect(apiWaitInGroupChat).toHaveBeenCalledTimes(1)
			);
			expect(invite.record).toHaveBeenCalledTimes(2);
			await waitFor(() => expect(readGroupInviteJoin(15)).toBeNull());
		});

		it('does not enter an ended circle or record a new consent', async () => {
			sessionState.item = {
				...sessionState.item,
				active: false,
				startDate: '2000-09-07'
			};
			submitInvite();
			renderRoom(CLIENT);

			await screen.findByTestId('waiting-room');
			expect(invite.record).not.toHaveBeenCalled();
			expect(apiWaitInGroupChat).not.toHaveBeenCalled();
			expect(apiPutGroupChat).not.toHaveBeenCalled();
		});

		it('keeps the normal join available when the policy changes before continuing', async () => {
			submitInvite('older policy');
			renderRoom(CLIENT);

			// The room drops the old invite in an effect after it shows.
			await screen.findByTestId('waiting-room');
			await waitFor(() => expect(readGroupInviteJoin(15)).toBeNull());
			expect(invite.record).not.toHaveBeenCalled();
			expect(apiWaitInGroupChat).not.toHaveBeenCalled();
		});

		it('does not reuse another account’s consent', async () => {
			submitInvite();
			invite.subject = 'guest-2';
			renderRoom(CLIENT);

			await screen.findByTestId('waiting-room');
			expect(invite.record).not.toHaveBeenCalled();
			expect(apiWaitInGroupChat).not.toHaveBeenCalled();
		});
	});

	it('keeps "agree and join" for a text circle', async () => {
		sessionState.item = {
			...sessionState.item,
			active: true,
			modality: 'TEXT'
		};
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join')
		);
		expect(apiWaitInGroupChat).not.toHaveBeenCalled();
	});

	it('feeds the room from the chat: topic and agency come from the item', async () => {
		renderRoom();
		const room = await screen.findByTestId('waiting-room');
		expect(room.textContent).toContain('Trauerbegleitung');
		expect(room.textContent).toContain('Caritas Berlin');
	});

	it('uses the next server occurrence when the first date was cancelled', async () => {
		const original = sessionState.item;
		const savedStart = new Date(Date.now() + 86_400_000).toISOString();
		const nextStart = new Date(Date.now() + 8 * 86_400_000).toISOString();
		sessionState.item = {
			...sessionState.item,
			startDateWithTime: savedStart,
			chatInterval: 'WEEKLY',
			repeatCount: 2
		};
		vi.mocked(apiGetChatOccurrences).mockResolvedValueOnce([
			{
				seriesId: 15,
				occurrenceIndex: 1,
				start: nextStart,
				originalStart: nextStart,
				duration: 90,
				modality: 'TEXT'
			}
		]);

		try {
			renderRoom();
			const room = await screen.findByTestId('waiting-room');
			await waitFor(() => expect(room.dataset.planned).toBe(nextStart));
		} finally {
			sessionState.item = original;
		}
	});

	it.each([
		[404, true],
		[501, true],
		[503, false],
		[403, false]
	] as const)(
		'handles unavailable occurrence data (HTTP %s) without leaving the room',
		async (status, legacy) => {
			const original = sessionState.item;
			const savedStart = new Date(Date.now() + 86_400_000).toISOString();
			sessionState.item = {
				...original,
				startDateWithTime: savedStart,
				chatInterval: 'WEEKLY',
				repeatCount: 2
			};
			const load = Promise.withResolvers<never>();
			vi.mocked(apiGetChatOccurrences).mockReturnValueOnce(load.promise);
			try {
				renderRoom();
				const room = await screen.findByTestId('waiting-room');
				expect(room.dataset.planned).toBeUndefined();
				await act(async () => {
					load.reject(new Response(null, { status }));
					await load.promise.catch(() => {});
				});
				expect(room.dataset.planned).toBe(
					legacy ? savedStart : undefined
				);
				expect(navigate).not.toHaveBeenCalled();
			} finally {
				sessionState.item = original;
			}
		}
	);

	it('hides the topic until the client has agreed to the privacy statement', async () => {
		renderRoom(CLIENT);
		const room = await screen.findByTestId('waiting-room');
		expect(room.textContent).not.toContain('Trauerbegleitung');
		// Everything else about the group stays.
		expect(room.textContent).toContain('Caritas Berlin');
	});

	it('treats a blank agreement as none', async () => {
		renderRoom({ ...CLIENT, dataPrivacyConfirmation: '  ' });
		const room = await screen.findByTestId('waiting-room');
		expect(room.textContent).not.toContain('Trauerbegleitung');
	});

	it('joins on "Beitreten" and hands over to the chat route', async () => {
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom();
		fireEvent.click(await screen.findByText('join'));
		await waitFor(() =>
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join')
		);
		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(
				'/sessions/user/view/!room%3Aoriso/15',
				{ replace: true }
			)
		);
	});

	it('hands the join request back to the room, so the closing animation can hold the screen for it', async () => {
		let settle: () => void = () => undefined;
		vi.mocked(apiPutGroupChat).mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					settle = resolve;
				}) as never
		);
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		const handed = joinResult.value as Promise<unknown>;
		expect(handed).toBeInstanceOf(Promise);
		expect(
			navigate,
			'not before the request settles'
		).not.toHaveBeenCalled();
		settle();
		await handed;
		expect(navigate).toHaveBeenCalledTimes(1);
	});

	it('tells the room the person stays when the join fails, so the closing animation does not wait for a chat', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValueOnce(new Error('full'));
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('holds the registered join and shows the existing removal notice for a fresh banned participant', async () => {
		const { apiGetGroupChatInfo } = await import('../../../api');
		const reply =
			Promise.withResolvers<
				Awaited<ReturnType<typeof apiGetGroupChatInfo>>
			>();
		vi.mocked(apiGetGroupChatInfo).mockReturnValueOnce(reply.promise);
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom({ ...CLIENT_AGREED, userId: 'asker-id' });

		const join = await screen.findByText('join');
		expect(join.hasAttribute('disabled')).toBe(true);
		expect(screen.queryByRole('alert')).toBeNull();
		reply.resolve({
			active: true,
			id: 15,
			matrixRoomId: '!room:oriso',
			callerBanState: 'BANNED'
		} as Awaited<ReturnType<typeof apiGetGroupChatInfo>>);
		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.removed.overlay.headline'
		);
		expect(join.hasAttribute('disabled')).toBe(true);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('lets the authoritative join reject a ban when the older read gives no caller state', async () => {
		const { apiGetGroupChatInfo } = await import('../../../api');
		vi.mocked(apiGetGroupChatInfo).mockResolvedValueOnce({
			id: 15,
			active: true,
			matrixRoomId: '!room:oriso'
		});
		vi.mocked(apiPutGroupChat).mockRejectedValueOnce(
			new Error('USER_BANNED_FROM_CHAT')
		);
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom({ ...CLIENT_AGREED, userId: 'asker-id' });

		const join = await screen.findByText('join');
		await waitFor(() => expect(join.hasAttribute('disabled')).toBe(false));
		expect(screen.queryByRole('alert')).toBeNull();
		fireEvent.click(join);
		expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.removed.overlay.headline'
		);
	});

	// #1923: a banned asker got "an error occurred" and could press join again.
	it('says the person was removed and blocks joining when the server refuses a banned member', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValueOnce(
			new Error('USER_BANNED_FROM_CHAT')
		);
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.removed.overlay.headline'
		);
		expect(screen.getByText('join').hasAttribute('disabled')).toBe(true);
	});

	/* Dev, 4 Dec 2026: these refusals are no "error, try again". */
	it('says the circle needs an invitation and blocks joining when the server gives no access', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValueOnce(
			new Error('FORBIDDEN_WITHOUT_REASON')
		);
		sessionState.item = { ...sessionState.item, active: true };
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.joinError.noAccess'
		);
		expect(screen.getByText('join').hasAttribute('disabled')).toBe(true);
	});

	it('stops waiting in a video circle the person has no access to', async () => {
		vi.mocked(apiWaitInGroupChat).mockRejectedValueOnce(
			new Error('FORBIDDEN_WITHOUT_REASON')
		);
		sessionState.item = {
			...sessionState.item,
			active: true,
			modality: 'VIDEO'
		};
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.joinError.noAccess'
		);
		expect(screen.queryByTestId('admission-waiting')).toBeNull();
		expect(screen.getByText('join').hasAttribute('disabled')).toBe(true);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('waits again in a video circle when the admission has run out before the join', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValueOnce(
			new Error('GROUP_ADMISSION_REQUIRED')
		);
		vi.mocked(apiWaitInGroupChat)
			.mockResolvedValueOnce({ id: 77, status: 'ADMITTED' } as never)
			.mockResolvedValue({ id: 78, status: 'PENDING' } as never);
		sessionState.item = {
			...sessionState.item,
			active: true,
			modality: 'VIDEO'
		};
		renderRoom();
		fireEvent.click(await screen.findByText('join'));

		expect((await screen.findByRole('alert')).textContent).toBe(
			'groupChat.joinError.admissionExpired'
		);
		await waitFor(() =>
			expect(apiWaitInGroupChat).toHaveBeenCalledTimes(2)
		);
		expect(await screen.findByTestId('admission-waiting')).toBeTruthy();
		expect(apiPutGroupChat).toHaveBeenCalledTimes(1);
		expect(navigate).not.toHaveBeenCalled();
	});

	it('says so when the chat is gone', async () => {
		sessionState.item = null;
		renderRoom();
		expect(await screen.findByText(/gibt es nicht mehr/)).toBeTruthy();
	});

	it('sends a counsellor on to the group in her own session view', async () => {
		renderRoomAsCounsellor();

		expect(await screen.findByTestId('counsellor-group')).toBeTruthy();
		expect(screen.queryByTestId('waiting-room')).toBeNull();
		expect(apiGetAskerSessionList).not.toHaveBeenCalled();
	});

	it('waits for the user before choosing the client or the counsellor side', async () => {
		const view = render(roomFor(null));

		expect(
			document.querySelector('[data-cy="group-entry-loading"]')
		).not.toBeNull();
		expect(apiGetAskerSessionList).not.toHaveBeenCalled();

		view.rerender(roomFor(COUNSELLOR));

		expect(await screen.findByTestId('counsellor-group')).toBeTruthy();
		expect(apiGetAskerSessionList).not.toHaveBeenCalled();
	});

	it('shows the loader and "Join" while a group opened without an invitation loads', async () => {
		vi.mocked(apiGetAskerSessionList).mockImplementation(
			() => new Promise(() => {})
		);

		renderRoom(CLIENT);
		await act(() => new Promise((resolve) => setTimeout(resolve, 300)));

		expect(
			document.querySelector('[data-cy="group-entry-loading-gate"]')
				?.textContent
		).toContain('Beitreten');
		expect(document.querySelector('.loading')).not.toBeNull();
	});

	it('sends a counsellor to her list when the group id is not a number', async () => {
		renderRoomAsCounsellor('/groups/abc/entry');

		expect(await screen.findByTestId('counsellor-list')).toBeTruthy();
	});
});

// #3181: the invitation link leads here as well.
describe('GroupEntryRoom: deleted circle', () => {
	afterEach(cleanup);

	it('hands the room the deletion date and joins nobody, invite included', async () => {
		vi.clearAllMocks();
		sessionStorage.clear();
		sessionState.ready = true;
		sessionState.item = {
			id: 15,
			active: true,
			matrixRoomId: '!room:oriso',
			consultingType: 1,
			topic: 'Trauerbegleitung',
			deletionDueAt: '2027-01-13T09:00:00Z'
		};
		vi.mocked(apiGetAskerSessionList).mockImplementation(() =>
			Promise.resolve({
				sessions: [{ chat: sessionState.item }]
			} as never)
		);
		renderRoom();

		const room = await screen.findByTestId('waiting-room');
		expect(room.getAttribute('data-deletion-due-at')).toBe(
			'2027-01-13T09:00:00Z'
		);
		fireEvent.click(screen.getByText('join'));
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});
});
