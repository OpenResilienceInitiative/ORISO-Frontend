// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render as renderWithoutRouter,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi
} from 'vite-plus/test';

/* Every view here runs inside a real router (FE#2483 review). */
const ROOM_PATH = '/sessions/consultant/sessionView/room/15';
const render = (ui: React.ReactElement) =>
	renderWithoutRouter(ui, {
		wrapper: ({ children }) => (
			<MemoryRouter initialEntries={[ROOM_PATH]}>{children}</MemoryRouter>
		)
	});

/* The advice seeker's waiting room inside the app hands its join request back
   to the room, so the closing animation keeps the screen covered until the
   session has been reloaded (ORISO-Frontend#1737). */

const reloadActiveSession = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({
	userData: {
		userName: 'asker',
		grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
	} as Record<string, unknown>,
	item: { id: 15, active: true, consultingType: 1 } as Record<
		string,
		unknown
	>,
	tenantSettings: {} as Record<string, unknown>
}));

vi.mock('../../globalState', async () => {
	const React = await import('react');
	return {
		AUTHORITIES: {
			CREATE_NEW_CHAT: 'AUTHORIZATION_CREATE_NEW_CHAT',
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			userData?.grantedAuthorities?.includes(authority),
		useConsultingType: () => undefined,
		useTenant: () => ({ settings: state.tenantSettings }),
		SessionTypeContext: React.createContext({ path: '/sessions' }),
		UserDataContext: React.createContext({ userData: state.userData }),
		NotificationsContext: React.createContext(null),
		ActiveSessionContext: React.createContext({
			activeSession: { item: state.item },
			reloadActiveSession
		})
	};
});
vi.mock('../../hooks/useConversationFeatureSettings', () => ({
	useConversationFeatureSettingsSettled: () => true
}));
vi.mock('../../api', () => ({
	apiGetGroupChatInfo: vi.fn(() => new Promise(() => undefined)),
	apiPutGroupChat: vi.fn(),
	FETCH_ERRORS: {
		NO_MATCH: 'NO_MATCH',
		USER_BANNED_FROM_CHAT: 'USER_BANNED_FROM_CHAT'
	},
	GROUP_CHAT_API: { JOIN: '/join', START: '/start' }
}));
vi.mock('../../api/apiGetChatOccurrences', () => ({
	apiGetChatOccurrences: vi.fn()
}));
vi.mock('../../hooks/useWatcher', () => ({
	useWatcher: () => [vi.fn(), vi.fn(), false]
}));
vi.mock('../../hooks/useSearchParams', () => ({
	useSearchParam: () => null
}));
vi.mock('../../hooks/useTimeoutOverlay', () => ({
	useTimeoutOverlay: () => ({ visible: false, overlay: null })
}));
vi.mock('../../hooks/usePrefersReducedMotion', () => ({
	usePrefersReducedMotion: () => false
}));
vi.mock('../../utils/counsellingDpaNotification', () => ({
	getCounsellingDpaNotification: () => null
}));
vi.mock('../app/navigationHandler', () => ({ mobileListView: vi.fn() }));
vi.mock('../logout/logout', () => ({ logout: vi.fn() }));
vi.mock('../overlay/Overlay', () => ({
	Overlay: ({ item }: { item?: { headline?: string } }) =>
		item?.headline ? <p role="dialog">{item.headline}</p> : null,
	OVERLAY_FUNCTIONS: {
		CLOSE: 'CLOSE',
		REDIRECT: 'REDIRECT',
		LOGOUT: 'LOGOUT'
	}
}));
vi.mock('../button/Button', () => ({
	BUTTON_TYPES: { PRIMARY: 'PRIMARY', SECONDARY: 'SECONDARY' }
}));
/* The counsellor's own waiting area presses the platform's gate directly. */
const gateProps = vi.hoisted(() => ({
	value: undefined as
		| { closing?: string; onEnter?: () => unknown }
		| undefined
}));
vi.mock('../app/registrationLoader/HandoverGateButton', () => ({
	HandoverGateButton: (props: {
		closing?: string;
		onEnter?: () => unknown;
	}) => {
		gateProps.value = props;
		return null;
	}
}));
vi.mock('../sessionHeader/SessionHeaderComponent', () => ({
	SessionHeaderComponent: () => null
}));
const authorContent = vi.hoisted(() => ({ hintMessage: '' }));
vi.mock('./useGroupChatAuthorContent', () => ({
	useGroupChatAuthorContent: () => ({
		hintMessage: authorContent.hintMessage,
		rules: []
	})
}));
vi.mock('./WaitingAreaRules', () => ({ WaitingAreaRules: () => null }));
vi.mock('./waitingClock/WaitingAreaCountdown', () => ({
	WaitingAreaCountdown: () => null
}));
vi.mock('./GroupChatCalendarMenu', () => ({
	GroupChatCalendarMenu: () => null
}));
vi.mock('./groupChatHelpers', () => ({
	getGroupChatWaitingAreaVisibility: () => ({
		showCountdown: false,
		showRules: false,
		showRulesHeadline: false
	})
}));
vi.mock('./joinChat.styles', () => ({}));
/* One `t` for every render: the view puts it into memo dependencies. */
const i18n = vi.hoisted(() => ({ t: (key: string) => key }));
vi.mock('react-i18next', () => ({ useTranslation: () => i18n }));
vi.mock('../../resources/img/icons/i.svg', () => ({
	ReactComponent: () => null
}));
vi.mock('../../resources/img/illustrations/x.svg', () => ({
	ReactComponent: () => null
}));

/* What the room's onJoin hands back, as the closing animation sees it. */
const joinResult = vi.hoisted(() => ({ value: undefined as unknown }));
/* #2237: what the waiting hook was told, and its "let in" for the test. */
const admission = vi.hoisted(() => ({
	options: undefined as
		| {
				chatId: number;
				enabled: boolean;
				onAdmitted: () => void;
				onRefused?: () => void;
				attempt?: number;
		  }
		| undefined
}));
vi.mock('./waitingAdmission/useGroupWaitingAdmission', () => ({
	useGroupWaitingAdmission: (options: {
		chatId: number;
		enabled: boolean;
		onAdmitted: () => void;
		onRefused?: () => void;
		attempt?: number;
	}) => {
		admission.options = options;
		return { phase: options.enabled ? 'waiting' : 'idle' };
	}
}));
vi.mock('./entryRoom/GroupWaitingRoom', () => ({
	GroupWaitingRoom: (props: {
		onJoin: () => unknown;
		joinBlocked: boolean;
		plannedStart: Date | null;
		openBeforeStart?: boolean;
		admissionWaiting?: string;
		joinNotice?: string;
	}) => (
		<button
			data-notice={props.joinNotice ?? ''}
			data-blocked={String(Boolean(props.joinBlocked))}
			data-planned={props.plannedStart?.toISOString()}
			data-open-before-start={String(Boolean(props.openBeforeStart))}
			data-waiting={props.admissionWaiting ?? ''}
			onClick={() => {
				joinResult.value = props.onJoin();
			}}
		>
			join
		</button>
	)
}));

const { JoinGroupChatView } = await import('./JoinGroupChatView');
const { GroupCallStartRequest } = await import(
	'../sessionHeader/GroupChatHeader/GroupCallStartRequest'
);
const { apiPutGroupChat } = await import('../../api');
const { enterPracticeMode, exitPracticeMode } = await import('../../practice');
const { getPracticeCallState, leavePracticeCall } = await import(
	'../../practice/practiceCallStore'
);
const { apiGetChatOccurrences } = await import(
	'../../api/apiGetChatOccurrences'
);
const { notifyAppointmentsChanged } = await import(
	'../sessionsList/timeline/conversationAppointments'
);
const { UserDataContext, ActiveSessionContext } = await import(
	'../../globalState'
);

describe('JoinGroupChatView — the embedded room hands its join request back', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		joinResult.value = undefined;
		state.userData = {
			userName: 'asker',
			grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
		};
		gateProps.value = undefined;
		admission.options = undefined;
		window.sessionStorage.clear();
		reloadActiveSession.mockReset();
	});
	afterEach(cleanup);

	/* #2237 (Frank, 2026-11-12): in an audio or video group the person agrees
	   while waiting and the moderator's "Reinlassen" in the call is the only
	   click: then the chat opens and the call joins by itself. */
	describe("a call group lets the waiting person in on the moderator's click", () => {
		const videoGroup = { ...state.item, active: false, modality: 'VIDEO' };
		const renderIn = (item: Record<string, unknown>) =>
			render(
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: { item },
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			);

		it('opens the waiting room for consent before the group starts', () => {
			renderIn(videoGroup);
			expect(screen.getByText('join').dataset.openBeforeStart).toBe(
				'true'
			);
			expect(admission.options?.enabled).toBe(false);
		});

		it('waits instead of joining once the person agreed', async () => {
			renderIn(videoGroup);
			fireEvent.click(screen.getByText('join'));
			expect(joinResult.value).toBe(false);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			expect(admission.options?.chatId).toBe(15);
			expect(screen.getByText('join').dataset.waiting).toBe(
				'groupChat.waitingAdmission.waiting'
			);
		});

		it('joins the group and marks its call once the moderator lets the person in', async () => {
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			renderIn({ ...videoGroup, active: true });
			fireEvent.click(screen.getByText('join'));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			await act(async () => admission.options?.onAdmitted());
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
			expect(reloadActiveSession).toHaveBeenCalled();
			const { shouldAutoJoinCall } = await import(
				'./waitingAdmission/callAutoJoin'
			);
			expect(shouldAutoJoinCall(15)).toBe(true);
		});

		/* Dev, 4 Dec 2026: the admission holds for ten minutes. When it has
		   run out the server refuses the join; that is no "error, try
		   again": the person is back in the waiting room. */
		it('puts the person back into the waiting room when the admission has run out', async () => {
			vi.mocked(apiPutGroupChat).mockRejectedValue(
				new Error('GROUP_ADMISSION_REQUIRED')
			);
			renderIn({ ...videoGroup, active: true });
			fireEvent.click(screen.getByText('join'));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			expect(admission.options?.attempt).toBe(0);
			await act(async () => admission.options?.onAdmitted());

			const room = screen.getByText('join');
			await waitFor(() =>
				expect(room.dataset.notice).toBe(
					'groupChat.joinError.admissionExpired'
				)
			);
			expect(admission.options?.enabled).toBe(true);
			expect(admission.options?.attempt).toBe(1);
			expect(room.dataset.waiting).toBe(
				'groupChat.waitingAdmission.waiting'
			);
			expect(room.dataset.blocked).toBe('false');
			expect(screen.queryByRole('dialog')).toBeNull();
			expect(reloadActiveSession).not.toHaveBeenCalled();
		});

		it('stops waiting and says the circle needs an invitation when the waiting room refuses the person', async () => {
			renderIn(videoGroup);
			fireEvent.click(screen.getByText('join'));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			await act(async () => admission.options?.onRefused?.());

			const room = screen.getByText('join');
			expect(room.dataset.notice).toBe('groupChat.joinError.noAccess');
			expect(room.dataset.blocked).toBe('true');
			expect(room.dataset.waiting).toBe('');
			expect(admission.options?.enabled).toBe(false);
			fireEvent.click(room);
			expect(admission.options?.enabled).toBe(false);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
		});

		it('neither waits nor joins once the circle is deleted (#2730)', async () => {
			const item = { ...videoGroup, active: true };
			const deleted = { ...item, deletionDueAt: '2099-12-25T09:00:00Z' };
			const view = (shown: Record<string, unknown>) => (
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: { item: shown },
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			);
			const { rerender } = render(view(item));
			fireEvent.click(screen.getByText('join'));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));

			rerender(view(deleted));
			expect(admission.options?.enabled).toBe(false);
			await act(async () => admission.options?.onAdmitted());
			fireEvent.click(screen.getByText('join'));
			expect(joinResult.value).toBe(false);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
		});

		it('keeps a text group as it was: agree and join', () => {
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			renderIn({ ...state.item, modality: 'TEXT' });
			fireEvent.click(screen.getByText('join'));
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
			expect(admission.options?.enabled).toBe(false);
		});

		/* Live circle, 4 Dec 2026: pressed before the start, nobody joins;
		   the person waits and enters once the moderation starts it. */
		it('never joins a group that has not started, and says it waits', () => {
			renderIn({ ...state.item, active: false, modality: 'TEXT' });
			const join = screen.getByText('join');
			expect(join.dataset.openBeforeStart).toBe('true');
			fireEvent.click(join);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			expect(screen.getByText('join').dataset.waiting).toBe(
				'groupChat.waitingAdmission.waitingForStart'
			);
		});

		/* Codex and CodeRabbit on FE#2812: the start also starts the
		   caller-ban check. Entry waits for its answer, then goes ahead. */
		it('enters by itself once the circle starts and the ban check has cleared', async () => {
			const { apiGetGroupChatInfo } = await import('../../api');
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			const reply =
				Promise.withResolvers<
					Awaited<ReturnType<typeof apiGetGroupChatInfo>>
				>();
			vi.mocked(apiGetGroupChatInfo).mockReturnValueOnce(reply.promise);
			const text = {
				...state.item,
				active: false,
				modality: 'TEXT',
				matrixRoomId: '!room:oriso'
			};
			const view = (item: Record<string, unknown>) => (
				<UserDataContext.Provider
					value={
						{
							userData: { ...state.userData, userId: 'asker-id' }
						} as never
					}
				>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: { item },
								reloadActiveSession
							} as never
						}
					>
						<JoinGroupChatView />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			);
			const { rerender } = render(view(text));
			fireEvent.click(screen.getByText('join'));
			expect(apiPutGroupChat).not.toHaveBeenCalled();

			rerender(view({ ...text, active: true }));
			await act(async () => undefined);
			expect(
				apiPutGroupChat,
				'the ban check is still open'
			).not.toHaveBeenCalled();

			await act(async () =>
				reply.resolve({
					active: true,
					id: 15,
					matrixRoomId: '!room:oriso',
					callerBanState: 'NOT_BANNED'
				} as Awaited<ReturnType<typeof apiGetGroupChatInfo>>)
			);
			await waitFor(() =>
				expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join')
			);
			expect(apiPutGroupChat).toHaveBeenCalledTimes(1);
		});

		/* CodeRabbit on FE#2812: the wait belongs to the circle it was
		   pressed in. Another circle shown in the same view is not joined. */
		it('does not join another circle that is shown while the person waits', async () => {
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			const { rerender } = renderIn({
				...state.item,
				active: false,
				modality: 'TEXT'
			});
			fireEvent.click(screen.getByText('join'));
			rerender(
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									...state.item,
									id: 16,
									active: true,
									modality: 'TEXT'
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			);
			await act(async () => undefined);
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			expect(screen.getByText('join').dataset.waiting).toBe('');
		});

		/* Code review on FE#2812: an admission used before the start would
		   have run out by then. The person knocks again at the start and
		   enters on that answer, so the call still opens by itself. */
		it('knocks again at the start after an early admission, and joins on that answer', async () => {
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			const video = { ...state.item, active: false, modality: 'VIDEO' };
			const view = (item: Record<string, unknown>) => (
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: { item },
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			);
			const { rerender } = render(view(video));
			fireEvent.click(screen.getByText('join'));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			await act(async () => admission.options?.onAdmitted());
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			expect(admission.options?.enabled, 'parked until the start').toBe(
				false
			);

			rerender(view({ ...video, active: true }));
			await waitFor(() => expect(admission.options?.enabled).toBe(true));
			expect(admission.options?.attempt).toBe(1);
			expect(
				apiPutGroupChat,
				'no join on the old admission'
			).not.toHaveBeenCalled();

			await act(async () => admission.options?.onAdmitted());
			expect(apiPutGroupChat).toHaveBeenCalledTimes(1);
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
		});

		it('does not join a call group let in before it started', () => {
			renderIn({ ...state.item, active: false, modality: 'VIDEO' });
			fireEvent.click(screen.getByText('join'));
			act(() => admission.options?.onAdmitted());
			expect(apiPutGroupChat).not.toHaveBeenCalled();
			expect(screen.getByText('join').dataset.waiting).toBe(
				'groupChat.waitingAdmission.waitingForStart'
			);
		});
	});

	/* Frank, 21 Nov 2026 ("Call direkt starten"), FE#2482: in an audio or
	   video circle the moderator starts the call from the waiting room. The
	   chat starts, the session reloads into the group chat, and the group
	   header (GroupCallStartRequest, real StartCallRequest, real router)
	   takes the request with its own checks. */
	describe('a moderator starts a call circle with its call', () => {
		const counsellor = {
			userName: 'counsellor',
			grantedAuthorities: ['AUTHORIZATION_CREATE_NEW_CHAT']
		};
		const call = {
			start: vi.fn(),
			offer: vi.fn(),
			refuse: vi.fn(),
			where: '' as string
		};
		const setGesture = (isActive: boolean) =>
			Object.defineProperty(navigator, 'userActivation', {
				value: { isActive },
				configurable: true
			});
		/* The app's own swap: the join view until the reload says the chat
		   is active, then the group chat with its header's call request. */
		const Handoff = ({
			modality,
			gates = { video: true, audio: true }
		}: {
			modality: string;
			gates?: { video: boolean; audio: boolean };
		}) => {
			const [item, setItem] = React.useState<Record<string, unknown>>({
				id: 15,
				active: false,
				modality
			});
			const reload = React.useCallback(
				() =>
					new Promise<void>((resolve) =>
						setTimeout(() => {
							setItem((current) => ({
								...current,
								active: true
							}));
							resolve();
						}, 20)
					),
				[]
			);
			const location = useLocation();
			const navigate = useNavigate();
			call.where = location.pathname;
			return (
				<UserDataContext.Provider
					value={{ userData: counsellor } as never}
				>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: { item },
								reloadActiveSession: reload
							} as never
						}
					>
						<button
							onClick={() =>
								navigate(
									'/sessions/consultant/sessionView/other/16'
								)
							}
						>
							leave
						</button>
						{item.active ? (
							<GroupCallStartRequest
								sessionId={item.id as number}
								video={gates.video}
								audio={gates.audio}
								start={call.start}
								offer={call.offer}
								refuse={call.refuse}
							/>
						) : (
							<JoinGroupChatView />
						)}
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			);
		};
		const pressStart = async () => {
			const enter = gateProps.value?.onEnter;
			if (enter) await act(async () => void (await enter()));
			else
				await act(async () => {
					fireEvent.click(screen.getByText('join'));
					await joinResult.value;
				});
		};

		beforeEach(() => {
			call.start.mockReset();
			call.offer.mockReset();
			call.refuse.mockReset();
			vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
			setGesture(true);
		});

		it.each([
			['VIDEO', true],
			['AUDIO', false]
		])(
			'starts the %s call once, through the group header, after the chat started',
			async (modality, isVideo) => {
				render(<Handoff modality={modality} />);
				await pressStart();
				expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/start');
				await waitFor(() =>
					expect(call.start).toHaveBeenCalledTimes(1)
				);
				expect(call.start).toHaveBeenCalledWith(isVideo);
				expect(call.offer).not.toHaveBeenCalled();
				expect(call.refuse).not.toHaveBeenCalled();
				// The request is gone from the history entry: no second start.
				await new Promise((resolve) => setTimeout(resolve, 50));
				expect(call.start).toHaveBeenCalledTimes(1);
			}
		);

		/* Practice (FE#2545 D3): the start opens the practice call stage
		   only where the tour shows its call steps; a tenant without group
		   video calls finishes the circle tour without a call. */
		describe('in practice', () => {
			afterEach(() => {
				leavePracticeCall();
				exitPracticeMode();
				state.tenantSettings = {};
			});

			it('opens the practice call stage when the tenant allows group video calls', async () => {
				enterPracticeMode({ tourId: 'consultant-group-circle' });
				render(<Handoff modality="VIDEO" />);
				await pressStart();
				expect(getPracticeCallState().status).toBe('open');
				expect(call.start).not.toHaveBeenCalled();
			});

			it.each([
				'featureCallsEnabled',
				'featureVideoCallsEnabled',
				'featureVideoCallsGroupChatsEnabled'
			])(
				'opens no call stage and asks for no media when %s is off',
				async (flag) => {
					state.tenantSettings = { [flag]: false };
					const getUserMedia = vi.fn();
					Object.defineProperty(navigator, 'mediaDevices', {
						configurable: true,
						value: { getUserMedia }
					});
					enterPracticeMode({ tourId: 'consultant-group-circle' });
					render(<Handoff modality="VIDEO" />);
					await pressStart();
					expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/start');
					expect(getPracticeCallState().status).toBe('closed');
					expect(getUserMedia).not.toHaveBeenCalled();
					expect(call.start).not.toHaveBeenCalled();
				}
			);
		});

		it('points at the call button when the click no longer counts as a gesture', async () => {
			setGesture(false);
			render(<Handoff modality="VIDEO" />);
			await pressStart();
			await waitFor(() =>
				expect(call.offer).toHaveBeenCalledWith('video')
			);
			expect(call.start).not.toHaveBeenCalled();
		});

		it("refuses when the group's own checks do not allow the call", async () => {
			render(
				<Handoff
					modality="VIDEO"
					gates={{ video: false, audio: true }}
				/>
			);
			await pressStart();
			await waitFor(() =>
				expect(call.refuse).toHaveBeenCalledWith('video')
			);
			expect(call.start).not.toHaveBeenCalled();
		});

		it('keeps a text circle as it was: the chat starts, no call', async () => {
			render(<Handoff modality="TEXT" />);
			await pressStart();
			expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/start');
			await new Promise((resolve) => setTimeout(resolve, 60));
			expect(call.start).not.toHaveBeenCalled();
			expect(call.offer).not.toHaveBeenCalled();
			expect(call.refuse).not.toHaveBeenCalled();
		});

		it('asks for no call when the moderator left the room while the start was pending', async () => {
			let answer: () => void = () => undefined;
			vi.mocked(apiPutGroupChat).mockImplementation(
				() =>
					new Promise((resolve) => {
						answer = () => resolve(undefined as never);
					}) as never
			);
			render(<Handoff modality="VIDEO" />);
			const enter = gateProps.value?.onEnter;
			let pending: unknown;
			act(() => {
				pending = enter
					? enter()
					: (fireEvent.click(screen.getByText('join')),
						joinResult.value);
			});
			fireEvent.click(screen.getByText('leave'));
			expect(call.where).toBe(
				'/sessions/consultant/sessionView/other/16'
			);
			await act(async () => {
				answer();
				await pending;
				await new Promise((resolve) => setTimeout(resolve, 60));
			});
			expect(call.where).toBe(
				'/sessions/consultant/sessionView/other/16'
			);
			expect(call.start).not.toHaveBeenCalled();
			expect(call.offer).not.toHaveBeenCalled();
			expect(call.refuse).not.toHaveBeenCalled();
		});

		it('asks for no call when the start is refused', async () => {
			vi.mocked(apiPutGroupChat).mockRejectedValue(new Error('CONFLICT'));
			render(<Handoff modality="VIDEO" />);
			await pressStart();
			await new Promise((resolve) => setTimeout(resolve, 60));
			expect(call.start).not.toHaveBeenCalled();
			expect(call.refuse).not.toHaveBeenCalled();
		});
	});

	it('refreshes the waiting date when its original occurrence is cancelled', async () => {
		const start = new Date(Date.now() + 86_400_000).toISOString();
		const next = new Date(Date.now() + 8 * 86_400_000).toISOString();
		const item = {
			...state.item,
			active: false,
			startDateWithTime: start,
			chatInterval: 'WEEKLY',
			repeatCount: 2
		};
		const occurrence = (value: string, occurrenceIndex: number) => ({
			seriesId: 15,
			occurrenceIndex,
			start: value,
			originalStart: value,
			duration: 60,
			modality: 'TEXT' as const
		});
		vi.mocked(apiGetChatOccurrences)
			.mockResolvedValueOnce([occurrence(start, 0), occurrence(next, 1)])
			.mockResolvedValueOnce([occurrence(next, 1)])
			.mockRejectedValueOnce(new Error('offline'));
		render(
			<ActiveSessionContext.Provider
				value={
					{ activeSession: { item }, reloadActiveSession } as never
				}
			>
				<JoinGroupChatView />
			</ActiveSessionContext.Provider>
		);
		const waiting = screen.getByText('join');
		await waitFor(() => expect(waiting.dataset.planned).toBe(start));
		act(notifyAppointmentsChanged);
		await waitFor(() => expect(waiting.dataset.planned).toBe(next));
		// A later known schedule edit must not bring an obsolete date back offline.
		await act(async () => notifyAppointmentsChanged());
		expect(apiGetChatOccurrences).toHaveBeenCalledTimes(3);
		expect(waiting.dataset.planned).toBeUndefined();
	});

	it('holds the closing animation until the join request is done and the session has been reloaded', async () => {
		let settleRequest: () => void = () => undefined;
		let settleReload: () => void = () => undefined;
		vi.mocked(apiPutGroupChat).mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					settleRequest = resolve;
				}) as never
		);
		reloadActiveSession.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					settleReload = resolve;
				})
		);

		render(<JoinGroupChatView />);
		fireEvent.click(screen.getByText('join'));

		const handed = joinResult.value as Promise<unknown>;
		expect(handed).toBeInstanceOf(Promise);
		expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
		let over = false;
		void handed.then(() => {
			over = true;
		});

		await act(async () => settleRequest());
		expect(reloadActiveSession).toHaveBeenCalledTimes(1);
		expect(over, 'the session is still being reloaded').toBe(false);

		await act(async () => settleReload());
		await handed;
		expect(over).toBe(true);
	});

	it("closes the counsellor's own waiting area over the chat too, and holds the red until the chat has started", async () => {
		let settleReload: () => void = () => undefined;
		vi.mocked(apiPutGroupChat).mockResolvedValue(undefined as never);
		reloadActiveSession.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					settleReload = resolve;
				})
		);

		// The contexts above hold the advice seeker; this one is the counsellor
		// who opens a room that is not active yet.
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							grantedAuthorities: [
								'AUTHORIZATION_CREATE_NEW_CHAT'
							]
						}
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									id: 15,
									active: false,
									consultingType: 1
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		);
		expect(gateProps.value?.closing).toBe('messageField');

		const handed = gateProps.value!.onEnter!() as Promise<unknown>;
		expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/start');
		let over = false;
		void handed.then(() => {
			over = true;
		});
		await act(async () => undefined);
		expect(over, 'the session is still being reloaded').toBe(false);

		await act(async () => settleReload());
		await handed;
		expect(over).toBe(true);
	});

	it('tells the closing animation the person stays when the request fails', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(new Error('boom'));

		render(<JoinGroupChatView />);
		fireEvent.click(screen.getByText('join'));

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		expect(reloadActiveSession).not.toHaveBeenCalled();
	});

	/* Dev, 4 Dec 2026: an advice seeker without an invitation got "An error
	   has occurred. Please try again." The server had simply said no. */
	it('says the circle needs an invitation, without an error dialog, and keeps join shut', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(
			new Error('FORBIDDEN_WITHOUT_REASON')
		);

		render(<JoinGroupChatView />);
		const room = screen.getByText('join');
		fireEvent.click(room);

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		await waitFor(() =>
			expect(room.dataset.notice).toBe('groupChat.joinError.noAccess')
		);
		expect(room.dataset.blocked).toBe('true');
		expect(screen.queryByRole('dialog')).toBeNull();
		vi.mocked(apiPutGroupChat).mockClear();
		fireEvent.click(room);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('keeps the general error dialog for a failure the server gave no such answer to', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(new Error('CATCH_ALL'));

		render(<JoinGroupChatView />);
		fireEvent.click(screen.getByText('join'));

		expect((await screen.findByRole('dialog')).textContent).toBe(
			'groupChat.joinError.overlay.headline'
		);
		expect(screen.getByText('join').dataset.notice).toBe('');
	});

	it('does not read a refused start as a missing invitation', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(
			new Error('FORBIDDEN_WITHOUT_REASON')
		);
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							grantedAuthorities: [
								'AUTHORIZATION_CREATE_NEW_CHAT'
							]
						}
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									id: 15,
									active: false,
									consultingType: 1
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		);
		await act(async () => void (await gateProps.value!.onEnter!()));
		expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/start');
		expect((await screen.findByRole('dialog')).textContent).toBe(
			'groupChat.joinError.overlay.headline'
		);
	});

	it("says it in a dialog in the plain view, which has no bar: a counsellor's team chat", async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(
			new Error('FORBIDDEN_WITHOUT_REASON')
		);
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							grantedAuthorities: [
								'AUTHORIZATION_CREATE_NEW_CHAT'
							]
						}
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									id: 15,
									active: true,
									consultingType: 1
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		);
		await act(async () => void (await gateProps.value!.onEnter!()));
		expect(apiPutGroupChat).toHaveBeenCalledWith(15, '/join');
		expect((await screen.findByRole('dialog')).textContent).toBe(
			'groupChat.joinError.noAccess'
		);
	});

	it('shows markup in the welcome text of a team chat as plain text', () => {
		onTestFinished(() => {
			authorContent.hintMessage = '';
		});
		authorContent.hintMessage = 'Welcome <b>team</b>';
		render(
			<UserDataContext.Provider
				value={
					{
						userData: {
							userName: 'counsellor',
							grantedAuthorities: [
								'AUTHORIZATION_CREATE_NEW_CHAT'
							]
						}
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									id: 15,
									active: true,
									consultingType: 1
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		);
		expect(screen.getByText('Welcome <b>team</b>')).toBeTruthy();
		expect(document.querySelector('b')).toBeNull();
	});

	it('tells it the person stays when a banned person presses join', () => {
		render(<JoinGroupChatView bannedUsers={['asker']} />);
		fireEvent.click(screen.getByText('join'));

		expect(joinResult.value).toBe(false);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	it('holds the inline join while loading and blocks a confirmed ban without a join request', async () => {
		const { apiGetGroupChatInfo } = await import('../../api');
		const reply =
			Promise.withResolvers<
				Awaited<ReturnType<typeof apiGetGroupChatInfo>>
			>();
		vi.mocked(apiGetGroupChatInfo).mockReturnValueOnce(reply.promise);
		render(
			<UserDataContext.Provider
				value={
					{
						userData: { ...state.userData, userId: 'asker-id' }
					} as never
				}
			>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: {
								item: {
									...state.item,
									matrixRoomId: '!room:oriso'
								}
							},
							reloadActiveSession
						} as never
					}
				>
					<JoinGroupChatView />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		);
		const join = screen.getByText('join');
		expect(join.dataset.blocked).toBe('true');
		fireEvent.click(join);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
		await act(async () =>
			reply.resolve({
				active: true,
				id: 15,
				matrixRoomId: '!room:oriso',
				callerBanState: 'BANNED'
			} as Awaited<ReturnType<typeof apiGetGroupChatInfo>>)
		);
		expect(join.dataset.blocked).toBe('true');
		fireEvent.click(join);
		expect(apiPutGroupChat).not.toHaveBeenCalled();
	});

	// #1923: the server answers a banned member with a reason; join stays closed.
	it('blocks joining again when the server says the person was removed', async () => {
		vi.mocked(apiPutGroupChat).mockRejectedValue(
			new Error('USER_BANNED_FROM_CHAT')
		);

		render(<JoinGroupChatView />);
		fireEvent.click(screen.getByText('join'));

		await expect(joinResult.value as Promise<unknown>).resolves.toBe(false);
		await waitFor(() =>
			expect(screen.getByText('join').dataset.blocked).toBe('true')
		);
	});
});
