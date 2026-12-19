// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionHeaderComponent } from './SessionHeaderComponent';
import { ActiveSessionContext, UserDataContext } from '../../globalState';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockUserData
} from '../message/MessageItemComponent.mocks';
import { STATUS_ENQUIRY } from '../../globalState/interfaces/SessionsDataInterface';

const {
	matrixClient,
	responsive,
	mainInteractionIconProps,
	headerPlusMenuProps,
	sessionMenuProps,
	overlayProps,
	finishAnonymousConversation,
	liveChatLeave
} = vi.hoisted(() => ({
	matrixClient: vi.fn(),
	responsive: { untilL: false, untilM: false },
	mainInteractionIconProps: { current: null as Record<string, any> | null },
	headerPlusMenuProps: { current: null as Record<string, any> | null },
	sessionMenuProps: { current: null as Record<string, any> | null },
	overlayProps: { current: null as Record<string, any> | null },
	finishAnonymousConversation: vi.fn(),
	liveChatLeave: {
		enter: vi.fn(),
		leave: vi.fn(),
		ended: vi.fn()
	}
}));
const guestEnd = vi.hoisted(() => ({ mark: vi.fn() }));
vi.mock('../session/guestLiveChatEnd', () => ({
	markGuestLiveChatEnded: guestEnd.mark
}));
vi.mock('../session/liveChatLeave', () => ({
	enterRunningLiveChat: liveChatLeave.enter,
	leaveRunningLiveChat: liveChatLeave.leave,
	markLiveChatEnded: liveChatLeave.ended
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) =>
			key === 'consultant.assignedLabel' ? 'Ihre Beratungsperson' : key
	})
}));

vi.mock('../../globalState', async () => {
	const ReactModule = await import('react');
	return {
		AUTHORITIES: {
			ASKER_DEFAULT: 'AUTHORIZATION_USER_DEFAULT',
			ANONYMOUS_DEFAULT: 'AUTHORIZATION_ANONYMOUS_DEFAULT',
			CONSULTANT_DEFAULT: 'AUTHORIZATION_CONSULTANT_DEFAULT'
		},
		hasUserAuthority: (authority: string, userData: any) =>
			Boolean(userData?.grantedAuthorities?.includes(authority)),
		getContact: (session: ReturnType<typeof mockActiveSession1on1>) =>
			session.user ?? session.consultant ?? null,
		useConsultingType: () => null,
		useTopic: () => ({ name: 'Debt' }),
		REMOVE_SESSIONS: 'REMOVE_SESSIONS',
		NOTIFICATION_TYPE_SUCCESS: 'success',
		NOTIFICATION_TYPE_ERROR: 'error',
		NotificationsContext: ReactModule.createContext({
			addNotification: () => {},
			addEventNotification: () => {}
		}),
		SessionsDataContext: ReactModule.createContext(null),
		SessionTypeContext: ReactModule.createContext({}),
		UserDataContext: ReactModule.createContext(null),
		ActiveSessionContext: ReactModule.createContext(null)
	};
});

vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({ matrixClientService: matrixClient() })
}));
vi.mock('../../hooks/useAppConfig', () => ({ useAppConfig: () => ({}) }));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => responsive
}));
vi.mock('../../addons/AddonSessionActions', () => ({
	AddonSessionActions: () => <div data-testid="addon-header-actions" />
}));
vi.mock('../sessionMenu/SessionMenu', () => ({
	SessionMenu: (props: Record<string, any>) => {
		sessionMenuProps.current = props;
		return null;
	}
}));
vi.mock('../overlay/Overlay', async (importOriginal) => ({
	...(await importOriginal<typeof import('../overlay/Overlay')>()),
	Overlay: (props: Record<string, any>) => {
		overlayProps.current = props;
		return null;
	}
}));
vi.mock('../../api/apiFinishAnonymousConversation', () => ({
	apiFinishAnonymousConversation: finishAnonymousConversation
}));
vi.mock('./ChatroomMainInteractionIcon', () => ({
	ChatroomMainInteractionIcon: (props: Record<string, any>) => {
		mainInteractionIconProps.current = props;
		return null;
	}
}));
vi.mock('./HeaderPlusMenu', () => ({
	HeaderPlusMenu: (props: Record<string, any>) => {
		headerPlusMenuProps.current = props;
		return null;
	}
}));

afterEach(() => {
	cleanup();
	matrixClient.mockReset();
	responsive.untilL = false;
	responsive.untilM = false;
	mainInteractionIconProps.current = null;
	headerPlusMenuProps.current = null;
	sessionMenuProps.current = null;
	overlayProps.current = null;
	finishAnonymousConversation.mockReset();
	liveChatLeave.enter.mockReset();
	liveChatLeave.leave.mockReset();
	liveChatLeave.ended.mockReset();
	guestEnd.mark.mockReset();
});

describe('SessionHeaderComponent', () => {
	// #1845: a session without an agency id (0) rendered a stray "0" under the
	// advice seeker's header chips.
	it('renders no stray "0" for an advice seeker whose session has agencyId 0', () => {
		const activeSession = {
			isSession: true,
			item: {
				id: 4401,
				agencyId: 0,
				status: STATUS_ENQUIRY,
				consultingType: 1,
				topic: { id: 1 }
			}
		} as any;
		const userData = {
			userId: 'asker-1',
			grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
		} as any;

		render(
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={{ activeSession } as any}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		expect(screen.getByText('Debt')).toBeTruthy();
		expect(screen.queryByText('0')).toBeNull();
	});

	it('offers a Teamberatung takeover from the header menu on phone layouts', () => {
		responsive.untilL = true;
		responsive.untilM = true;
		const activeSession = mockActiveSession1on1();
		const userData = mockUserData();
		const onRequest = vi.fn();

		render(
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={{ activeSession } as any}
					>
						<SessionHeaderComponent
							bannedUsers={[]}
							teamTakeover={{ pending: false, onRequest }}
						/>
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		expect(mainInteractionIconProps.current?.onAddClick).toBeTypeOf(
			'function'
		);
		act(() => {
			mainInteractionIconProps.current?.onAddClick({
				currentTarget: document.createElement('button')
			});
		});
		expect(headerPlusMenuProps.current?.teamTakeover).toEqual({
			pending: false,
			onRequest
		});
	});
});

describe('SessionHeaderComponent add-on actions', () => {
	const renderCounsellorHeader = () =>
		render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{ userData: mockUserData() } as any}
				>
					<ActiveSessionContext.Provider
						value={
							{ activeSession: mockActiveSession1on1() } as any
						}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

	it('keeps them as header buttons on a roomy header', () => {
		renderCounsellorHeader();
		expect(screen.queryByTestId('addon-header-actions')).not.toBeNull();
		expect(sessionMenuProps.current?.addonActionsInMenu).toBe(false);
	});

	it('moves them into the session menu on a phone', () => {
		responsive.untilL = true;
		responsive.untilM = true;
		renderCounsellorHeader();
		expect(screen.queryByTestId('addon-header-actions')).toBeNull();
		expect(sessionMenuProps.current?.addonActionsInMenu).toBe(true);
	});
});

it('shows the active live-session alias instead of an account alias or stale local cache', () => {
	const session = mockActiveSession1on1();
	const userData = mockUserData({
		userId: 'asker-1',
		userName: 'unchanged_login_1234',
		displayName: 'Account alias from another session',
		grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
	});
	const renderSession = (id: number, displayName: string) => (
		<MemoryRouter>
			<UserDataContext.Provider
				value={{
					userData,
					setUserData: () => {},
					reloadUserData: async () => userData
				}}
			>
				<ActiveSessionContext.Provider
					value={{
						activeSession: {
							...session,
							item: {
								...session.item,
								id,
								conversationType: 'LIVE_CHAT'
							},
							user: {
								...session.user,
								username: 'unchanged_login_1234',
								displayName
							}
						}
					}}
				>
					<SessionHeaderComponent bannedUsers={[]} />
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
	sessionStorage.setItem(
		'anonymous-pseudonym-name-3363',
		'Stale cached alias'
	);
	try {
		const view = render(renderSession(3363, 'First session alias'));
		expect(
			screen.getByRole('heading', { name: 'First session alias' })
		).toBeTruthy();
		view.rerender(renderSession(3364, 'Second session alias'));
		expect(
			screen.getByRole('heading', { name: 'Second session alias' })
		).toBeTruthy();
		expect(screen.queryByText('First session alias')).toBeNull();
		expect(
			screen.queryByText('Account alias from another session')
		).toBeNull();
		view.rerender(renderSession(3365, ' '));
		expect(
			screen.getByRole('heading', { name: 'unchanged_login_1234' })
		).toBeTruthy();
		sessionStorage.setItem('anonymous-pseudonym-name-3365', 'anon_chosen');
		view.rerender(renderSession(3365, ''));
		expect(
			screen.getByRole('heading', { name: 'anon_chosen' })
		).toBeTruthy();
	} finally {
		sessionStorage.removeItem('anonymous-pseudonym-name-3363');
		sessionStorage.removeItem('anonymous-pseudonym-name-3365');
	}
});

/* #2988 (Dirk, Staging, 11 Dec 2026, point 5): on the guest's phone the
   header read like the counsellor's. The guest's header names the guest, or
   nobody, and carries no "Berater:in" line under the guest's own name. */
describe('a live-chat guest reads only their own name in the header', () => {
	const renderGuest = (username?: string) => {
		const session = mockActiveSession1on1();
		const userData = mockUserData({
			userId: 'asker-1',
			userName: username,
			grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
		});
		return render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{
						userData,
						setUserData: () => {},
						reloadUserData: async () => userData
					}}
				>
					<ActiveSessionContext.Provider
						value={{
							activeSession: {
								...session,
								item: {
									...session.item,
									id: 4411,
									conversationType: 'LIVE_CHAT'
								},
								user: {
									...session.user,
									username,
									displayName: ''
								},
								consultant: {
									id: 'consultant-1',
									username: 'beraterin1',
									displayName: ''
								} as any
							}
						}}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);
	};
	afterEach(cleanup);

	it('shows the guest login without the counsellor role line', () => {
		renderGuest('baer_jules_3873');
		expect(
			screen.getByRole('heading', { name: 'baer_jules_3873' })
		).toBeTruthy();
		expect(
			screen.queryByText('groupChat.info.subscribers.role.consultant')
		).toBeNull();
	});

	it('never borrows the counsellor login when the guest name is not known yet', () => {
		renderGuest(undefined);
		expect(screen.queryByText('beraterin1')).toBeNull();
	});
});

describe('registered asker public counsellor identity', () => {
	const login = 'counsellor_at_qa.invalid';
	const consultantMatrixId = `@${login}:qa.invalid`;
	const legacyName = 'matrix-counsellor@qa.invalid';
	const assignedLabel = 'Ihre Beratungsperson';
	const assignedAvatar = (name: string) =>
		screen
			.getAllByRole('img', { name })
			.find((element) => element.dataset.userId === consultantMatrixId);
	const userData = mockUserData({
		userId: 'asker-1',
		grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
	});
	const renderSession = (
		activeSession: ReturnType<typeof mockActiveSession1on1>
	) =>
		render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{
						userData,
						setUserData: () => {},
						reloadUserData: async () => userData
					}}
				>
					<ActiveSessionContext.Provider value={{ activeSession }}>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);
	const session = (displayName?: string, username = login) => {
		const base = mockActiveSession1on1();
		if (!base.item || !base.consultant) {
			throw new Error('Expected an assigned counselling fixture');
		}
		return {
			...base,
			user: undefined,
			item: {
				...base.item,
				consultantMatrixUserId: consultantMatrixId
			},
			consultant: { ...base.consultant, username, displayName }
		};
	};

	it.each([
		{ connected: false, internalMarker: false },
		{ connected: true, internalMarker: false },
		{ connected: true, internalMarker: true }
	])(
		'uses a safe title and avatar name (Matrix: $connected, internal marker: $internalMarker)',
		({ connected, internalMarker }) => {
			if (connected) {
				matrixClient.mockReturnValue({
					getClient: () => ({
						getUserId: () => MOCK_ASKER_MATRIX_ID,
						getRoom: () => ({
							getJoinedMembers: () => [
								{
									userId: consultantMatrixId,
									name: legacyName
								},
								{
									userId: MOCK_ASKER_MATRIX_ID,
									name: 'Asker alias'
								}
							]
						})
					})
				});
			}
			const activeSession = session();
			if (internalMarker) {
				activeSession.item.supervision = {
					supervisedByMe: false,
					supervisorConsultantIds: [],
					supervisorDisplayNames: [],
					counsellorDisplayName: 'Private staff label'
				};
			}
			renderSession(activeSession);

			const avatar = assignedAvatar(assignedLabel);
			expect(avatar).toBeDefined();
			if (!avatar)
				throw new Error('Assigned counsellor avatar is missing');
			expect(
				screen.getByRole('heading', { name: assignedLabel })
			).toBeTruthy();
			expect(avatar.getAttribute('data-user-id')).toBe(
				consultantMatrixId
			);
			fireEvent.focus(avatar);
			expect(screen.getByRole('tooltip').textContent).toBe(assignedLabel);
			expect(screen.queryByRole('img', { name: legacyName })).toBeNull();
			expect(screen.queryByText(login)).toBeNull();
			expect(screen.queryByText('Private staff label')).toBeNull();
			if (connected) {
				expect(
					screen
						.getAllByRole('img', { name: 'Asker alias' })
						.some(
							(element) =>
								element.dataset.userId === MOCK_ASKER_MATRIX_ID
						)
				).toBe(true);
			}
		}
	);

	// Follow-up to #2963: a username is a login, even a plain one like
	// "nora-p"; without a configured display name the header is neutral.
	it.each([
		['Nora P.', login, 'Nora P.'],
		[undefined, 'nora-p', assignedLabel],
		['counsellor@qa.invalid', 'nora-p', assignedLabel]
	])(
		'shows only the configured display name (%s)',
		(displayName, username, expected) => {
			renderSession(session(displayName, username));

			expect(
				screen.getByRole('heading', { name: expected })
			).toBeTruthy();
			expect(assignedAvatar(expected)).toBeDefined();
		}
	);

	it('keeps the enquiry-phase label when no counsellor is assigned', () => {
		const enquiry = session();
		renderSession({
			...enquiry,
			consultant: undefined,
			item: {
				...enquiry.item,
				status: STATUS_ENQUIRY,
				consultantMatrixUserId: undefined
			}
		});

		expect(
			screen.getByRole('heading', {
				name: 'sessionList.user.consultantUnknown'
			})
		).toBeTruthy();
	});
});

describe('counsellor ends one live chat after another', () => {
	// Staging demo, Dec 2026: the header stays mounted from one guest to the
	// next, and "finished" carried over, so "Chat beenden" was gone for every
	// guest after the first.
	it('offers "Chat beenden" again in the next live chat', async () => {
		finishAnonymousConversation.mockResolvedValue(undefined);
		const userData = mockUserData();
		const base = mockActiveSession1on1();
		const renderLiveChat = (id: number) => (
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: {
									...base,
									isEnquiry: false,
									isSession: true,
									consultant: {
										...base.consultant,
										id: userData.userId
									},
									item: {
										...base.item,
										id,
										registrationType: 'ANONYMOUS',
										conversationType: 'LIVE_CHAT'
									}
								}
							} as any
						}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		const view = render(renderLiveChat(5101));
		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			true
		);

		act(() => {
			sessionMenuProps.current?.onMobileEndAnonymousChatAction();
		});
		await act(async () => {
			overlayProps.current?.handleOverlay('FINISH_ANONYMOUS_CHAT');
		});
		expect(finishAnonymousConversation).toHaveBeenCalledWith(5101);
		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			false
		);

		// The next guest: the same header, another session.
		view.rerender(renderLiveChat(5102));
		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			true
		);
		expect(sessionMenuProps.current?.mobileEndAnonymousChatDisabled).toBe(
			false
		);

		// Back to the finished one: still finished.
		view.rerender(renderLiveChat(5101));
		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			false
		);
	});

	// Product owner, 4 Dec 2026: the counsellor ends the chat; "Konto
	// löschen" is the guest's wording for the same step and does not belong
	// in the counsellor's menu. A 404 on finish is NOT an ended chat: the
	// server gives it for a running chat of another tenant.
	it('offers the counsellor "Chat beenden" only, and a 404 does not count as ended', async () => {
		finishAnonymousConversation.mockRejectedValue(new Error('NO_MATCH'));
		const userData = mockUserData();
		const base = mockActiveSession1on1();
		render(
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: {
									...base,
									isEnquiry: false,
									isSession: true,
									consultant: {
										...base.consultant,
										id: userData.userId
									},
									item: {
										...base.item,
										id: 5201,
										registrationType: 'ANONYMOUS',
										conversationType: 'LIVE_CHAT'
									}
								}
							} as any
						}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			true
		);
		expect(sessionMenuProps.current?.endAnonymousChatAsCounsellor).toBe(
			true
		);
		expect(sessionMenuProps.current).not.toHaveProperty(
			'showMobileDeleteAnonymousAccountAction'
		);

		act(() => {
			sessionMenuProps.current?.onMobileEndAnonymousChatAction();
		});
		await act(async () => {
			overlayProps.current?.handleOverlay('FINISH_ANONYMOUS_CHAT');
		});
		expect(finishAnonymousConversation).toHaveBeenCalledWith(5201);
		// Not ended: the action stays, so the counsellor can try again.
		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			true
		);
	});

	// One live chat at a time (3 Dec 2026): the header tells the leave
	// dialog which running chat the counsellor is in and when it ended.
	it('reports entering, leaving and ending a running live chat', async () => {
		finishAnonymousConversation.mockResolvedValue(undefined);
		const userData = mockUserData();
		const base = mockActiveSession1on1();
		const renderLiveChat = (id: number) => (
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: {
									...base,
									isEnquiry: false,
									isSession: true,
									consultant: {
										...base.consultant,
										id: userData.userId
									},
									user: {
										...base.user,
										username: `guest${id}`,
										displayName: undefined
									},
									item: {
										...base.item,
										id,
										status: 2,
										registrationType: 'ANONYMOUS',
										conversationType: 'LIVE_CHAT'
									}
								}
							} as any
						}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		const view = render(renderLiveChat(6101));
		expect(liveChatLeave.enter).toHaveBeenLastCalledWith({
			sessionId: 6101,
			name: 'guest6101'
		});

		view.rerender(renderLiveChat(6102));
		expect(liveChatLeave.leave).toHaveBeenCalledWith(6101);
		expect(liveChatLeave.enter).toHaveBeenLastCalledWith({
			sessionId: 6102,
			name: 'guest6102'
		});

		act(() => {
			sessionMenuProps.current?.onMobileEndAnonymousChatAction();
		});
		await act(async () => {
			overlayProps.current?.handleOverlay('FINISH_ANONYMOUS_CHAT');
		});
		expect(liveChatLeave.ended).toHaveBeenCalledWith(6102);
	});
});

describe('a guest ends their own live chat', () => {
	// 3 Dec 2026: the guest then gets the same hard choice as when the
	// counsellor ends it (delete access or keep the user name), not a
	// "Schließen" overlay that sent them away.
	it('hands over to the live chat ended dialog instead of a success overlay', async () => {
		finishAnonymousConversation.mockResolvedValue(undefined);
		const base = mockActiveSession1on1();
		const userData = mockUserData({
			userId: 'guest-1',
			grantedAuthorities: ['AUTHORIZATION_ANONYMOUS_DEFAULT']
		});
		render(
			<MemoryRouter>
				<UserDataContext.Provider value={{ userData } as any}>
					<ActiveSessionContext.Provider
						value={
							{
								activeSession: {
									...base,
									isEnquiry: false,
									isSession: true,
									item: {
										...base.item,
										id: 7301,
										status: 2,
										registrationType: 'ANONYMOUS',
										conversationType: 'LIVE_CHAT'
									}
								}
							} as any
						}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		expect(sessionMenuProps.current?.showMobileEndAnonymousChatAction).toBe(
			true
		);
		act(() => {
			sessionMenuProps.current?.onMobileEndAnonymousChatAction();
		});
		await act(async () => {
			overlayProps.current?.handleOverlay('FINISH_ANONYMOUS_CHAT');
		});

		expect(finishAnonymousConversation).toHaveBeenCalledWith(7301);
		expect(guestEnd.mark).toHaveBeenCalledWith(7301);
		expect(overlayProps.current?.item?.headline).not.toBe(
			'sessionHeader.anonymous.endChat.success.headline'
		);
	});
});
