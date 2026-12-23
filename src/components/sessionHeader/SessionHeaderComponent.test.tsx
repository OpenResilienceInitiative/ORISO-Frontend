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

describe('live-chat guest header (#3107)', () => {
	const COUNSELLOR_MATRIX_ID = '@berater1:qa.invalid';
	const renderGuest = (consultant: {
		displayName?: string;
		username: string;
	}) => {
		const session = mockActiveSession1on1();
		const userData = mockUserData({
			userId: 'asker-1',
			userName: 'fuchs_shin_4211',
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
									id: 3363,
									conversationType: 'LIVE_CHAT',
									consultantMatrixUserId: COUNSELLOR_MATRIX_ID
								},
								user: {
									...session.user,
									username: 'fuchs_shin_4211',
									displayName: 'fuchs_shin_4211'
								},
								consultant: {
									...session.consultant,
									...consultant
								}
							}
						}}
					>
						<SessionHeaderComponent bannedUsers={[]} />
					</ActiveSessionContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);
	};

	it('names the counsellor, not the guest', () => {
		renderGuest({ displayName: 'Kim Beispiel', username: 'berater1' });
		expect(
			screen.getByRole('heading', { name: 'Kim Beispiel' })
		).toBeTruthy();
		expect(
			screen.queryByRole('heading', { name: 'fuchs_shin_4211' })
		).toBeNull();
	});

	it('shows the neutral label instead of a login', () => {
		renderGuest({ displayName: 'berater1', username: 'berater1' });
		expect(
			screen.getByRole('heading', { name: 'Ihre Beratungsperson' })
		).toBeTruthy();
		expect(screen.queryByText('berater1')).toBeNull();
	});

	it('names both avatars safely: no login, and the guest by their own name', () => {
		matrixClient.mockReturnValue({
			getClient: () => ({
				getRoom: () => ({
					getJoinedMembers: () => [
						{ userId: COUNSELLOR_MATRIX_ID, name: 'berater1' },
						{ userId: MOCK_ASKER_MATRIX_ID, name: 'matrix alias' }
					]
				})
			})
		});
		renderGuest({ displayName: 'berater1', username: 'berater1' });
		const nameOf = (userId: string) =>
			screen
				.getAllByRole('img')
				.find((element) => element.dataset.userId === userId)
				?.getAttribute('aria-label');
		expect(nameOf(COUNSELLOR_MATRIX_ID)).toBe('Ihre Beratungsperson');
		expect(nameOf(MOCK_ASKER_MATRIX_ID)).toBe('fuchs_shin_4211');
		expect(screen.queryByRole('img', { name: 'berater1' })).toBeNull();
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
										matrixRoomId: `!room${id}:oriso.example`,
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
		expect(liveChatLeave.enter).toHaveBeenLastCalledWith(
			expect.objectContaining({
				sessionId: 6101,
				name: 'guest6101',
				roomId: '!room6101:oriso.example'
			})
		);

		view.rerender(renderLiveChat(6102));
		expect(liveChatLeave.leave).toHaveBeenCalledWith(6101);
		expect(liveChatLeave.enter).toHaveBeenLastCalledWith(
			expect.objectContaining({
				sessionId: 6102,
				name: 'guest6102',
				roomId: '!room6102:oriso.example'
			})
		);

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
