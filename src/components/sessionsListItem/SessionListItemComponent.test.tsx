// @vitest-environment oriso-jsdom
/**
 * #1189 — reachability tests for the "Chat settings" entry in the group-chat
 * list-row menu. These tests MUST fail if the <SessionListItemMenu> is removed
 * from the group-chat early-return branch, proving the original no-op bug
 * cannot be reintroduced silently.
 */
import * as React from 'react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { generatePath, MemoryRouter } from 'react-router-dom';
import {
	UserDataContext,
	SessionTypeContext,
	ActiveSessionContext,
	SessionsDataContext,
	E2EEContext,
	AUTHORITIES
} from '../../globalState';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { STATUS_ACTIVE } from '../../globalState/interfaces';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { SessionListItemComponent } from './SessionListItemComponent';
import { SessionListRailProvider } from '../sessionsList/SessionListRailContext';
import { buildCallLifecycleContent } from '../../utils/callLifecycleMessage';

const {
	matrixPreviewMock,
	roomUnreadCountMock,
	groupMembersMock,
	localeState,
	apiPutArchiveMock,
	apiPutDearchiveMock,
	apiPutGroupChatMock,
	caseHandoverStatusMock
} = vi.hoisted(() => ({
	caseHandoverStatusMock: vi.fn<(sessionId: number) => Promise<any>>(() =>
		Promise.resolve(null)
	),
	apiPutArchiveMock: vi.fn(),
	apiPutDearchiveMock: vi.fn(),
	apiPutGroupChatMock: vi.fn(),
	groupMembersMock: vi.fn(() => ({
		status: 'ready',
		members: [] as any[]
	})),
	matrixPreviewMock: vi.fn(),
	localeState: { realEnglish: false },
	roomUnreadCountMock: vi.fn<(roomId?: string) => number>(() => 0)
}));

afterEach(() => {
	cleanup();
	localeState.realEnglish = false;
	matrixPreviewMock.mockReset();
	groupMembersMock.mockReset();
	groupMembersMock.mockReturnValue({ status: 'ready', members: [] });
	roomUnreadCountMock.mockReset();
	roomUnreadCountMock.mockReturnValue(0);
	apiPutArchiveMock.mockReset();
	apiPutGroupChatMock.mockReset();
	sessionsDispatch.mockClear();
});

// Global state: keep real context, only stub the hooks that need values
vi.mock('../../globalState', async (importOriginal) => ({
	...(await importOriginal<any>()),
	useConsultingType: () => ({ registration: { autoSelectPostcode: false } }),
	useTopic: () => null
}));

// Leaf hooks — return minimal stable values
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({
		key: null,
		keyID: null,
		encrypted: false,
		ready: true
	})
}));

vi.mock('../../hooks/useGroupCardMembers', () => ({
	useGroupCardMembers: groupMembersMock
}));

vi.mock('../../hooks/useMatrixSessionPreview', () => ({
	useMatrixSessionPreview: matrixPreviewMock,
	useMatrixSessionEvents: (roomId: string) => matrixPreviewMock(roomId) || []
}));

vi.mock('../../services/matrixClientRegistry', () => ({
	getMatrixClientService: () => ({
		getRoom: (roomId: string) => ({
			getUnreadNotificationCount: () => roomUnreadCountMock(roomId)
		})
	})
}));

vi.mock('../../utils/sessionUnread', async (importOriginal) => ({
	...(await importOriginal<any>()),
	getRoomUnreadCount: roomUnreadCountMock
}));

vi.mock('../../hooks/useUnreadVersion', () => ({
	useUnreadVersion: () => 0
}));

vi.mock('../../hooks/useActiveListItem', () => ({
	useActiveListItem: () => ({ isActive: () => false })
}));

// API stubs
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<any>()),
	apiGetCaseHandoverStatus: (sessionId: number) =>
		caseHandoverStatusMock(sessionId),
	apiPutArchive: (...args: unknown[]) => apiPutArchiveMock(...args),
	apiPutGroupChat: (...args: unknown[]) => apiPutGroupChatMock(...args),
	apiPutDearchive: (...args: unknown[]) => apiPutDearchiveMock(...args)
}));

// Tenant settings
vi.mock('../../utils/tenantSettingsHelper', () => ({
	getTenantSettings: () => ({})
}));

// i18n
vi.mock('react-i18next', async () => {
	const catalogue = (await import('../../resources/i18n/en/common.json'))
		.default;
	return {
		useTranslation: () => ({
			i18n: { language: 'en' },
			t: (k: string, opts?: any) => {
				if (localeState.realEnglish) {
					const value = k
						.split('.')
						.reduce(
							(current: any, key) => current?.[key],
							catalogue
						);
					if (typeof value === 'string') return value;
				}
				return opts && typeof opts === 'object' && opts.name
					? `${k}:${opts.name}`
					: k;
			}
		})
	};
});

// Lottie — imported transitively through AnimatedIllustration; crashes in jsdom
vi.mock('../../api/apiCallState', () => ({
	// Never answers: the card's own word stands (see `useRunningCall`).
	apiCallState: () => new Promise(() => undefined),
	apiCallStateRead: () => new Promise(() => undefined)
}));

vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('lottie-web', () => ({ default: {} }));

// SVG / image assets
vi.mock('../../resources/img/icons', () => ({
	CrossMarkIcon: () => <span />,
	MenuVerticalIcon: () => <span data-testid="menu-vertical-icon" />,
	ShowPasswordIcon: () => <span data-testid="silent-member-eye" />
}));
vi.mock('../../resources/img/icons/inbox.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/trash.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/i.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/gear.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/chat.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/call.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/video-call.svg', () => ({
	ReactComponent: () => <span />
}));
vi.mock('../../resources/img/icons/chatroom/mail_conv_type_200.svg', () => ({
	default: ''
}));
vi.mock(
	'../../resources/img/icons/chatroom/internal_conversation_200.svg',
	() => ({
		default: ''
	})
);
vi.mock(
	'../../resources/img/icons/session-toolbar/supervision_chats.svg',
	() => ({
		default: ''
	})
);
vi.mock('../../resources/img/illustrations/Team.svg', () => ({
	default: ''
}));

// Heavy sub-components that import assets or start Matrix subscriptions
vi.mock('../message/UserAvatar', () => ({
	UserAvatar: ({ pictureOwnerId }: { pictureOwnerId?: string }) => (
		<span data-testid="user-avatar" data-picture-owner={pictureOwnerId} />
	)
}));
vi.mock('../message/MessageAvatar', () => ({
	MessageAvatar: () => <span data-testid="message-avatar" />
}));
vi.mock('../sessionHeader/ConsultantSearchLoader', () => ({
	ConsultantSearchLoader: () => <span />
}));
vi.mock('../teamDiscussion/TeamDiscussionBadge', () => ({
	TeamDiscussionBadge: ({ onOpen }: { onOpen?: () => void }) => (
		<button
			data-testid="team-discussion-badge"
			disabled={!onOpen}
			onClick={onOpen}
		/>
	),
	getCachedTeamDiscussion: () => Promise.resolve(null)
}));
vi.mock('./SessionListItemLastMessage', () => ({
	SessionListItemLastMessage: ({
		lastMessage,
		maskLoginsFor
	}: {
		lastMessage: string;
		maskLoginsFor?: unknown;
	}) => (
		<span data-masks-logins={maskLoginsFor ? 'yes' : undefined}>
			{lastMessage}
		</span>
	)
}));
vi.mock('./SessionListItemAttachment', () => ({
	SessionListItemAttachment: () => <span />
}));
vi.mock('./SessionListItemVideoCall', () => ({
	SessionListItemVideoCall: () => <span />
}));
vi.mock('./CaseHandoverActionButton', () => ({
	CaseHandoverActionButton: () => <span data-testid="case-handover-action" />
}));
vi.mock('../overlay/Overlay', () => ({
	Overlay: ({
		item,
		handleOverlay
	}: {
		item: { copy?: string; headline?: string; buttonSet?: any[] };
		handleOverlay: (fn: string) => void;
	}) => (
		<div data-testid="overlay">
			<span>{item.copy ?? item.headline}</span>
			{(item.buttonSet ?? []).map((b) => (
				<button
					key={b.function}
					onClick={() => handleOverlay(b.function)}
				>
					{b.label}
				</button>
			))}
			<button onClick={() => handleOverlay('CLOSE')}>
				close-overlay
			</button>
		</div>
	),
	OVERLAY_FUNCTIONS: {
		CLOSE: 'CLOSE',
		ARCHIVE: 'ARCHIVE',
		LEAVE_GROUP_CHAT: 'LEAVE_GROUP_CHAT',
		REDIRECT: 'REDIRECT',
		LOGOUT: 'LOGOUT'
	}
}));
/* The legal dialog and the menu's legal entries stay inert unless a test
   switches `legalMenu.entries` on; then the dialog's props are recorded. */
const legalMenu = vi.hoisted(() => ({
	entries: false,
	modalProps: null as null | Record<string, unknown>
}));
vi.mock('../legalLinks/LegalLinkModal', () => ({
	LegalLinkModal: (props: Record<string, unknown>) => {
		legalMenu.modalProps = props;
		return <span />;
	}
}));
vi.mock('../legalLinks/LegalLinkMenuIcon', () => ({
	LegalLinkMenuIcon: () => <span />
}));
vi.mock('../legalLinks/LegalLinks', () => ({
	default: ({
		children
	}: {
		children: (label: string, url: string, rawLabel: string) => unknown;
	}) =>
		legalMenu.entries ? (
			<>{children('label', '/datenschutz', 'raw.label')}</>
		) : (
			<span />
		)
}));
vi.mock('../app/navigationHandler', () => ({
	mobileListView: vi.fn()
}));

// Capture navigate calls
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async (importOriginal) => ({
	...(await importOriginal<any>()),
	useNavigate: () => mockNavigate
}));

// Fixtures

/** Consultant user who owns the group chat. */
const OWNER_USER_ID = 'consultant-owner-42';

const makeUserData = (userId = OWNER_USER_ID) => ({
	userId,
	userName: 'testConsultant',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	agencies: []
});

/**
 * Minimal ExtendedSessionInterface for a group chat row.
 * Mirrors buildExtendedSession output: `item` comes from `chat`
 * (GroupChatItemInterface), `isGroup = true`, `isSession = false`.
 */
const makeGroupSession = ({
	consultantId = OWNER_USER_ID,
	active = false,
	matrixRoomId = '!abc:matrix.example.org',
	topic = 'Test group chat',
	repetitive = false,
	moderators = [] as string[],
	assignedAgencies = [] as { name: string }[]
} = {}) => ({
	item: {
		id: 101,
		matrixRoomId,
		active,
		messageDate: 1700000000,
		createDate: '2023-11-14T12:00:00Z',
		topic,
		moderators,
		consultingType: 1,
		subscribed: true,
		repetitive,
		startDate: '2023-11-14',
		startTime: '12:00',
		createdAt: '2023-11-14T12:00:00Z',
		messagesRead: true,
		assignedAgencies,
		duration: 0,
		hintMessage: '',
		lastMessage: '',
		attachment: null,
		videoCallMessageDTO: null
	},
	rid: matrixRoomId,
	type: 'groupChat' as const,
	isGroup: true,
	isSession: false,
	isEnquiry: false,
	isEmptyEnquiry: false,
	isNonEmptyEnquiry: false,
	isArchive: false,
	consultant: { id: consultantId },
	user: null,
	agency: { id: 1 }
});

/**
 * Minimal ExtendedSessionInterface for a 1:1 agency-counselling row
 * (`isSession = true`, `isGroup = false`), optionally carrying the ADR-008
 * supervision marker.
 */
const makeSession = ({
	consultantId = OWNER_USER_ID,
	supervision = undefined as any,
	matrixRoomId = '!session:matrix.example.org',
	directLinkMedium = undefined as 'CHAT' | 'AUDIO' | 'VIDEO' | undefined
} = {}) => ({
	item: {
		id: 202,
		matrixRoomId,
		agencyId: 1,
		askerMatrixUserId: '@asker:matrix.example.org',
		consultingType: 1,
		status: STATUS_ACTIVE,
		messageDate: 1700000000,
		createDate: '2023-11-14T12:00:00Z',
		messagesRead: true,
		registrationType: 'REGISTERED',
		postcode: 12345,
		lastMessage: 'Hallo',
		attachment: null,
		videoCallMessageDTO: null,
		topic: { id: 1, name: 'Topic', description: '' },
		...(supervision !== undefined ? { supervision } : {}),
		...(directLinkMedium !== undefined ? { directLinkMedium } : {})
	},
	rid: matrixRoomId,
	type: 'singleChat' as const,
	isGroup: false,
	isSession: true,
	isEnquiry: false,
	isEmptyEnquiry: false,
	isNonEmptyEnquiry: false,
	isArchive: false,
	consultant: { id: consultantId, username: 'owner', displayName: 'Owner' },
	user: { username: 'asker', displayName: 'Asker', sessionData: {} },
	agency: { id: 1 }
});

const sessionsDispatch = vi.fn();

const renderItem = (
	activeSession: any,
	userData = makeUserData(),
	{
		rail = false,
		index = 0,
		datePlacement,
		cardProps = {},
		route = '/sessions/consultant/sessionView'
	}: {
		rail?: boolean;
		index?: number;
		datePlacement?: 'corner' | 'line' | 'off';
		cardProps?: Record<string, unknown>;
		route?: string;
	} = {}
) => {
	const sessionTypeValue = {
		type: SESSION_LIST_TYPES.MY_SESSION,
		path: '/sessions/consultant/sessionView'
	};
	const sessionsDataValue = {
		sessions: [],
		ready: true,
		dispatch: sessionsDispatch
	};
	const e2eeValue = {
		key: null,
		reloadPrivateKey: () => {},
		isE2eeEnabled: false,
		e2EEReady: true
	};

	return render(
		<MemoryRouter initialEntries={[route]}>
			<UserDataContext.Provider
				value={{
					userData,
					setUserData: vi.fn(),
					reloadUserData: vi.fn() as any
				}}
			>
				<SessionTypeContext.Provider value={sessionTypeValue}>
					<ActiveSessionContext.Provider
						value={{ activeSession, reloadActiveSession: vi.fn() }}
					>
						<SessionsDataContext.Provider value={sessionsDataValue}>
							<E2EEContext.Provider value={e2eeValue}>
								<LegalLinksContext.Provider value={[]}>
									<SessionListRailProvider rail={rail}>
										<SessionListItemComponent
											defaultLanguage="de"
											index={index}
											datePlacement={datePlacement}
											{...cardProps}
										/>
									</SessionListRailProvider>
								</LegalLinksContext.Provider>
							</E2EEContext.Provider>
						</SessionsDataContext.Provider>
					</ActiveSessionContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
};

// Tests

describe('SessionListItemComponent — group-chat Chat settings reachability (#1189)', () => {
	afterEach(() => {
		mockNavigate.mockReset();
	});

	it('test 1: group-chat owner sees the three-dot trigger and can open "Chat settings"', async () => {
		renderItem(makeGroupSession({ repetitive: true }));

		// The trigger button must be present in the group-chat early-return branch
		const trigger = screen.getByRole('button', {
			name: 'groupChat.info.settings.headline'
		});
		expect(trigger).toBeTruthy();

		// Open the flyout
		fireEvent.click(trigger);

		// The chat-settings entry must now be visible (rendered via portal into body)
		const chatSettingsBtn = document.querySelector(
			'[data-cy="session-list-menu-chat-settings"]'
		);
		expect(chatSettingsBtn).not.toBeNull();
	});

	it('test 2: clicking "Chat settings" navigates to the editGroupChat route with correct state', async () => {
		const matrixRoomId = '!abc:matrix.example.org';
		const session = makeGroupSession({ matrixRoomId, repetitive: true });
		renderItem(session);

		// Open the flyout
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);

		// Click the chat settings button
		const chatSettingsBtn = document.querySelector(
			'[data-cy="session-list-menu-chat-settings"]'
		) as HTMLElement;
		expect(chatSettingsBtn).not.toBeNull();
		fireEvent.click(chatSettingsBtn);

		const expectedPath = generatePath(
			`/sessions/consultant/sessionView/:groupId/:id/:subRoute?/:extraPath?`,
			{
				groupId: matrixRoomId,
				id: '101',
				subRoute: 'editGroupChat'
			}
		);

		// Assert the chat-settings handler navigated with the correct path and state.
		// generatePath percent-encodes colons: '!abc:matrix' → '!abc%3Amatrix'.
		expect(mockNavigate).toHaveBeenCalledWith(expectedPath, {
			state: { isEditMode: true, prevIsInfoPage: false }
		});

		// The room id must be percent-encoded in the path
		expect(expectedPath).toContain('%3A');
	});

	// Interna P0 (1 Dec 2026): every counsellor group card has a ⋮ menu that
	// mirrors the header; the circle settings entry stays owner-only.
	const openMenu = () =>
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);
	const entry = (cy: string) =>
		document.querySelector(`[data-cy="${cy}"]`) as HTMLElement | null;

	it('test 3: a non-owner consultant gets the menu with group info, without chat settings', () => {
		const session = makeGroupSession({
			consultantId: 'other-consultant-99',
			repetitive: true
		});
		renderItem(session, makeUserData(OWNER_USER_ID));

		openMenu();

		expect(entry('session-list-menu-group-info')).not.toBeNull();
		expect(entry('session-list-menu-chat-settings')).toBeNull();
	});

	it('test 4: the owner of a RUNNING group chat gets no chat settings entry', () => {
		const session = makeGroupSession({ active: true, repetitive: true });
		renderItem(session);

		openMenu();

		expect(entry('session-list-menu-chat-settings')).toBeNull();
	});

	it('hides the circle settings entry for an internal group owner, keeps the menu', () => {
		renderItem(makeGroupSession());

		openMenu();

		expect(entry('session-list-menu-chat-settings')).toBeNull();
		expect(entry('session-list-menu-group-info')).not.toBeNull();
	});

	it('opens "Informationen & Einstellungen" from the card', () => {
		const matrixRoomId = '!abc:matrix.example.org';
		renderItem(makeGroupSession({ matrixRoomId }));

		openMenu();
		fireEvent.click(entry('session-list-menu-group-info')!);

		expect(mockNavigate).toHaveBeenCalledWith(
			expect.stringContaining('groupChatInfo')
		);
	});

	it('lets a moderator end a running internal group after confirming', async () => {
		apiPutGroupChatMock.mockResolvedValue(undefined);
		renderItem(
			makeGroupSession({
				active: true,
				moderators: [OWNER_USER_ID, 'colleague-2']
			})
		);

		openMenu();
		fireEvent.click(entry('session-list-menu-stop-group')!);
		fireEvent.click(
			await screen.findByText(
				'groupChat.stopChat.securityOverlay.button1Label',
				{ exact: false }
			)
		);

		await waitFor(() =>
			expect(apiPutGroupChatMock).toHaveBeenCalledWith(101, '/stop')
		);
	});

	it('tags an Interna card with its Beratungsstelle', () => {
		const { container } = renderItem(
			makeGroupSession({
				assignedAgencies: [{ name: 'Ankerpunkt Moabit' }]
			})
		);

		expect(
			container.querySelector('.sessionsListItem__topic')?.textContent
		).toBe('Ankerpunkt Moabit');
		expect(
			container.querySelector('.sessionsListItem__date')
		).not.toBeNull();
	});

	// Review (CodeRabbit, PR #2644): the Interna date follows datePlacement.
	it.each([
		['corner', true, false],
		['line', false, true],
		['off', false, false]
	] as const)(
		'puts the Interna date where datePlacement=%s says',
		(datePlacement, corner, line) => {
			const { container } = renderItem(
				makeGroupSession({
					assignedAgencies: [{ name: 'Ankerpunkt Moabit' }]
				}),
				undefined,
				{ datePlacement }
			);

			expect(
				container.querySelector('.sessionsListItem__date') !== null
			).toBe(corner);
			expect(
				container.querySelector(
					'[data-cy="session-card-date-line"]'
				) !== null
			).toBe(line);
		}
	);

	it('keeps the circle card without the Interna tag', () => {
		const { container } = renderItem(
			makeGroupSession({
				repetitive: true,
				assignedAgencies: [{ name: 'Ankerpunkt Moabit' }]
			})
		);

		expect(container.textContent).not.toContain('Ankerpunkt Moabit');
	});

	// Review (Codex P2, PR #2644): every entry of a running group's menu is
	// reachable by keyboard; Tab past the last entry closes the menu.
	it('walks the running group menu with Tab and the arrow keys', () => {
		renderItem(
			makeGroupSession({
				active: true,
				moderators: [OWNER_USER_ID, 'colleague-2']
			})
		);
		openMenu();
		const leave = entry('session-list-menu-leave-group')!;
		const info = entry('session-list-menu-group-info')!;
		const stop = entry('session-list-menu-stop-group')!;
		const press = (key: string, shiftKey = false) =>
			fireEvent.keyDown(document.activeElement as Element, {
				key,
				shiftKey
			});

		leave.focus();
		press('Tab');
		expect(document.activeElement).toBe(info);
		press('Tab');
		expect(document.activeElement).toBe(stop);
		press('ArrowUp');
		expect(document.activeElement).toBe(info);
		press('Tab', true);
		expect(document.activeElement).toBe(leave);
		press('ArrowUp');
		expect(document.activeElement).toBe(stop);
		press('ArrowDown');
		expect(document.activeElement).toBe(leave);

		stop.focus();
		press('Tab');
		expect(entry('session-list-menu-stop-group')).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);
	});

	// Review (Codex P1, PR #2644): the confirmation opens with focus back on
	// the ⋮ trigger, so cancelling it does not drop keyboard focus.
	it.each([
		[
			'session-list-menu-stop-group',
			'groupChat.stopChat.securityOverlay.button2Label'
		],
		[
			'session-list-menu-leave-group',
			'groupChat.leaveChat.securityOverlay.button2Label'
		]
	])(
		'%s returns focus to the menu trigger before and after the confirmation',
		async (cy, cancelLabel) => {
			renderItem(
				makeGroupSession({
					active: true,
					moderators: [OWNER_USER_ID, 'colleague-2']
				})
			);
			const trigger = screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			});
			openMenu();
			const option = entry(cy)!;
			option.focus();
			fireEvent.click(option);

			expect(document.activeElement).toBe(trigger);
			fireEvent.click(
				await screen.findByText(cancelLabel, { exact: false })
			);
			await waitFor(() => expect(document.activeElement).toBe(trigger));
		}
	);

	it('offers leaving only while another moderator stays', () => {
		const { unmount } = renderItem(
			makeGroupSession({ active: true, moderators: [OWNER_USER_ID] })
		);
		openMenu();
		expect(entry('session-list-menu-leave-group')).toBeNull();
		unmount();

		renderItem(
			makeGroupSession({
				active: true,
				moderators: [OWNER_USER_ID, 'colleague-2']
			})
		);
		openMenu();
		expect(entry('session-list-menu-leave-group')).not.toBeNull();
	});
});

describe('SessionListItemComponent — supervision list marker (ADR-008)', () => {
	const ME = 'consultant-supervisor-7';
	const nextTick = () => new Promise((r) => setTimeout(r, 0));

	it('without the marker a non-owner still sees the silent-member eye and the handover action', async () => {
		renderItem(makeSession(), makeUserData(ME));
		await nextTick();
		expect(screen.getByTestId('silent-member-eye')).toBeTruthy();
		expect(await screen.findByTestId('case-handover-action')).toBeTruthy();
		expect(screen.queryByTestId('supervision-badge')).toBeNull();
	});

	/* Frank (2 Dec 2026): the eye says "you do not see this", quietly in
	   grey from the theme, not in a fixed red. */
	it('draws the silent-member eye in the theme grey, not a fixed red', async () => {
		renderItem(makeSession(), makeUserData(ME));
		await nextTick();
		const mark = screen
			.getByTestId('silent-member-eye')
			.closest('[role="img"]') as HTMLElement;
		expect(mark.className).toContain('sessionsListItem__silentMemberEye');
		// No inline colour at all: jsdom serialises `#fde8e8` as
		// `rgb(253, 232, 232)`, so a hex match could never catch the old red.
		// The colour comes from the class (theme tokens) only.
		expect(mark.hasAttribute('style')).toBe(false);
	});

	/* Frank (2 Dec 2026): a locked case found for handover is an ordinary card
	   with the person's avatar. Shazia on #2708: only that card — a case the
	   counsellor can already read keeps its eye in the same selection list. */
	it('in selection mode a locked found case shows its avatar, not the eye', async () => {
		renderItem(makeSession(), makeUserData(ME), {
			cardProps: { caseHandoverBatchMode: true }
		});
		await nextTick();
		expect(screen.queryByTestId('silent-member-eye')).toBeNull();
	});

	/* FE#2716: the appointment in the Mail row starts at the card edge and
	   sits half the gap above the select row — only on a found case in
	   selection mode, never on an ordinary card or the single-case action. */
	describe('appointment in the Mail row (FE#2716)', () => {
		const appointmentAction = () => (
			<button type="button">Di 8. Dez 10:00</button>
		);
		const rowClass = 'sessionsListItem--appointmentInMailRow';
		const hasRowClass = (container: HTMLElement) =>
			container.querySelector(`.${rowClass}`) !== null;

		it('is set on a found case in selection mode with an appointment', async () => {
			const { container } = renderItem(makeSession(), makeUserData(ME), {
				cardProps: { caseHandoverBatchMode: true, appointmentAction }
			});
			await waitFor(() => expect(hasRowClass(container)).toBe(true));
			expect(
				container.querySelector(
					`.${rowClass} [data-cy="session-card-preview-appointment"]`
				)
			).not.toBeNull();
		});

		it('is not set on an ordinary card with an appointment', async () => {
			const { container } = renderItem(makeSession(), makeUserData(), {
				cardProps: { appointmentAction }
			});
			await nextTick();
			expect(hasRowClass(container)).toBe(false);
		});

		it('is not set when the case shows its handover action outside selection mode', async () => {
			const { container } = renderItem(makeSession(), makeUserData(ME), {
				cardProps: { appointmentAction }
			});
			expect(
				await screen.findByTestId('case-handover-action')
			).toBeTruthy();
			expect(hasRowClass(container)).toBe(false);
		});
	});

	it('in selection mode a case the counsellor can already read keeps the eye', async () => {
		caseHandoverStatusMock.mockResolvedValueOnce({
			status: 'NONE',
			canViewContent: true
		});
		renderItem(makeSession(), makeUserData(ME), {
			cardProps: { caseHandoverBatchMode: true }
		});
		expect(await screen.findByTestId('silent-member-eye')).toBeTruthy();
	});

	it.each([
		{ mainUnread: 0, sideUnread: 2, supervisedByMe: true, unread: true },
		{ mainUnread: 3, sideUnread: 0, supervisedByMe: true, unread: true },
		{ mainUnread: 0, sideUnread: 0, supervisedByMe: true, unread: false },
		{ mainUnread: 0, sideUnread: 2, supervisedByMe: false, unread: false }
	])(
		'expanded row unread state agrees with authorized rooms: %j',
		({ mainUnread, sideUnread, supervisedByMe, unread }) => {
			const sideRoomId = '!supervision:matrix.example.org';
			roomUnreadCountMock.mockImplementation((roomId: string) =>
				roomId === sideRoomId ? sideUnread : mainUnread
			);
			const { container } = renderItem(
				makeSession({ supervision: { supervisedByMe, sideRoomId } }),
				makeUserData(ME)
			);
			const row = container.querySelector('.sessionsListItem');
			expect(row).not.toBeNull();
			expect(row.classList.contains('sessionsListItem--read')).toBe(
				!unread
			);
		}
	);

	it('owner sees a supervisor indicator when someone else supervises', async () => {
		renderItem(
			makeSession({
				consultantId: OWNER_USER_ID,
				supervision: {
					supervisedByMe: false,
					supervisorConsultantIds: ['sup-1'],
					supervisorDisplayNames: ['Sabine Supervisor']
				}
			}),
			makeUserData(OWNER_USER_ID)
		);
		await nextTick();
		const indicator = screen.getByTestId('supervision-indicator');
		// #2494 *5: a 32px round icon button; the name is its hover/label.
		expect(indicator.tagName).toBe('BUTTON');
		expect(indicator.getAttribute('aria-label')).toBe(
			'sessionList.supervision.supervisedBy:Sabine Supervisor'
		);
		expect(indicator.getAttribute('title')).toBe(
			'sessionList.supervision.supervisedBy:Sabine Supervisor'
		);
		expect(screen.queryByTestId('supervision-badge')).toBeNull();
		expect(screen.queryByTestId('silent-member-eye')).toBeNull();
		expect(screen.queryByTestId('case-handover-action')).toBeNull();
	});

	/*
	 * Frank, 7 Dec 2026 (variant F): a supervisor's row shows the two people
	 * the case is about — the counsellor who is helped first, the advice
	 * seeker second, each with a role — instead of the small supervision
	 * circle. The kind (Mail …) stays with its word, and the supervision
	 * icon is always there: a click opens the supervision side room.
	 * Replaces #1306 ("the modality slot reads Supervision, not Mail").
	 */
	it('supervisedByMe → both people in the avatar slot, counsellor first', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME],
					supervisorDisplayNames: ['Sabine Supervisor']
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		expect(screen.queryByTestId('supervision-badge')).toBeNull();
		expect(screen.queryByTestId('silent-member-eye')).toBeNull();
		expect(screen.queryByTestId('case-handover-action')).toBeNull();
		const people = document.querySelector(
			'[data-cy="supervision-people"]'
		) as HTMLElement;
		expect(people).not.toBeNull();
		const faces = Array.from(
			people.querySelectorAll('[data-cy="participant-avatar"]')
		).map((face) => face.getAttribute('aria-label'));
		expect(faces).toEqual([
			'Owner, sessionList.toolbar.search.role.consultant',
			'Asker, sessionList.toolbar.search.role.asker'
		]);
	});

	it('supervisedByMe → the counsellor names the card, the advice seeker follows, each with a role', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME]
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		const name = document.querySelector('.sessionsListItem__username');
		expect(name?.textContent).toBe(
			'OwnersessionList.toolbar.search.role.consultant'
		);
		const asker = screen.getByTestId('supervision-asker');
		expect(asker.textContent).toBe(
			'AskersessionList.toolbar.search.role.asker'
		);
	});

	it('supervisedByMe → the kind keeps its word and the supervision icon opens the side room', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME],
					supervisorDisplayNames: ['Sabine Supervisor']
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		expect(screen.queryByTestId('supervision-modality')).toBeNull();
		expect(
			document.querySelector(
				'.sessionsListItem__consultingTypeIcon--nearbyLabel'
			)?.textContent
		).toBe('sessionList.toolbar.chips.nearby');
		const indicator = screen.getByTestId('supervision-indicator');
		expect(indicator.tagName).toBe('BUTTON');
		mockNavigate.mockClear();
		fireEvent.click(indicator);
		expect(mockNavigate).toHaveBeenCalledWith(
			expect.stringContaining('supervision')
		);
	});

	it('supervisedByMe → the supervision icon is there without supervisor names and never names the viewer', async () => {
		renderItem(
			makeSession({ supervision: { supervisedByMe: true } }),
			makeUserData(ME)
		);
		await nextTick();
		expect(
			screen
				.getByTestId('supervision-indicator')
				.getAttribute('aria-label')
		).toBe('sessionList.supervision.badge');
	});

	it('supervisedByMe → the icon names the other supervisors, not the viewer', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME, 'sup-2'],
					supervisorDisplayNames: ['Me Myself', 'Sabine Supervisor']
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		expect(
			screen
				.getByTestId('supervision-indicator')
				.getAttribute('aria-label')
		).toBe('sessionList.supervision.supervisedBy:Sabine Supervisor');
	});

	it('supervisedByMe → the faces repeat the visible names, so they are no extra tab stops', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME]
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		const holder = document
			.querySelector('[data-cy="supervision-people"]')
			?.closest('[inert]');
		expect(holder).not.toBeNull();
	});

	it('supervisedByMe → on a read row both names read as read', async () => {
		renderItem(
			makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME]
				}
			}),
			makeUserData(ME)
		);
		await nextTick();
		expect(
			screen
				.getByTestId('supervision-asker')
				.classList.contains('sessionsListItem__supervisionAsker--read')
		).toBe(true);
	});

	it('supervisedByMe → a deleted guest reads as deleted, as in the header', async () => {
		const session = makeSession({
			supervision: { supervisedByMe: true, supervisorConsultantIds: [ME] }
		}) as any;
		session.user = { ...session.user, temporaryAccount: { deleted: true } };
		renderItem(session, makeUserData(ME));
		await nextTick();
		expect(screen.getByTestId('supervision-asker').textContent).toContain(
			'temporaryAccount.deletedGuest'
		);
	});

	it('shows one team discussion badge on a normal counsellor enquiry', async () => {
		renderItem(
			{ ...makeSession(), isEnquiry: true, isSession: false },
			makeUserData()
		);
		await nextTick();
		expect(screen.getAllByTestId('team-discussion-badge')).toHaveLength(1);
		const badge = screen.getByTestId('team-discussion-badge');
		expect(badge.hasAttribute('disabled')).toBe(false);
		mockNavigate.mockClear();
		fireEvent.click(badge);
		expect(mockNavigate).toHaveBeenCalledWith(
			expect.stringContaining('teamDiscussion=1')
		);
	});

	it('keeps the existing team discussion badge on a supervised enquiry', async () => {
		const session = {
			...makeSession({
				supervision: {
					supervisedByMe: true,
					supervisorConsultantIds: [ME]
				}
			}),
			isEnquiry: true,
			isSession: false
		};
		renderItem(session, makeUserData(ME));
		await nextTick();
		expect(screen.getAllByTestId('team-discussion-badge')).toHaveLength(1);
		expect(
			screen.getByTestId('team-discussion-badge').hasAttribute('disabled')
		).toBe(true);
	});

	it('the OWNER of a supervised case keeps the consulting type', async () => {
		renderItem(
			makeSession({
				consultantId: OWNER_USER_ID,
				supervision: {
					supervisedByMe: false,
					supervisorConsultantIds: ['sup-1'],
					supervisorDisplayNames: ['Sabine Supervisor']
				}
			}),
			makeUserData(OWNER_USER_ID)
		);
		await nextTick();
		// Only the supervisor's own row is relabelled. The owning consultant
		// still needs to know this is mail counselling.
		expect(screen.queryByTestId('supervision-modality')).toBeNull();
		expect(
			document.querySelector(
				'.sessionsListItem__consultingTypeIcon--nearbyLabel'
			)
		).toBeTruthy();
	});

	it('a row with no supervision marker at all keeps the consulting type', async () => {
		renderItem(makeSession(), makeUserData(ME));
		await nextTick();
		expect(screen.queryByTestId('supervision-modality')).toBeNull();
		expect(
			document.querySelector(
				'.sessionsListItem__consultingTypeIcon--nearbyLabel'
			)
		).toBeTruthy();
	});
});

/**
 * Rail wiring (Frank, 09.09.2026 *2). The collapsed 80 px list must render a
 * DIFFERENT row — the portrait `SessionRailPill` — not the same card with its
 * fields hidden by CSS. These tests fail the moment the early return is
 * dropped, which is exactly the regression that would bring the egg back.
 */
describe('SessionListItemComponent — collapsed rail row', () => {
	afterEach(() => {
		mockNavigate.mockReset();
	});

	it('renders the card (and no pill) while the list is expanded', () => {
		renderItem(makeSession());
		expect(
			document.querySelector('[data-cy="session-rail-pill"]')
		).toBeNull();
		expect(
			document.querySelector('.sessionsListItem__content')
		).not.toBeNull();
	});

	it('renders the pill instead of the card in the rail', () => {
		renderItem(makeSession(), makeUserData(), { rail: true });
		const pill = document.querySelector('[data-cy="session-rail-pill"]');
		expect(pill).not.toBeNull();
		// Not a hidden card: the card body is gone, not display:none.
		expect(document.querySelector('.sessionsListItem__content')).toBeNull();
		// A named button, not a bare avatar.
		expect(pill.tagName).toBe('BUTTON');
		// The same display name the expanded card shows (`sessionTopic`).
		expect(pill.textContent).toContain('Asker');
	});

	it('marks the mail modality from getModality, using the existing chip key', () => {
		renderItem(makeSession(), makeUserData(), { rail: true });
		const marks = Array.from(
			document.querySelectorAll('.sessionRailPill__mark')
		).map((mark) => (mark as HTMLElement).dataset.mark);
		expect(marks).toEqual(['mail']);
		expect(
			screen.getByRole('img', {
				name: 'sessionList.toolbar.chips.nearby'
			})
		).toBeTruthy();
	});

	// FE#1952 gave the rail the medium's glyph in the mail's slot; FE#2546
	// keeps the glyph and names it with the one channel pattern.
	it.each([
		['VIDEO', 'videoCall'],
		['AUDIO', 'audioCall'],
		['CHAT', 'directLink']
	] as const)(
		'marks a %s direct-invitation conversation by its medium on the rail',
		(directLinkMedium, mark) => {
			renderItem(makeSession({ directLinkMedium }), makeUserData(), {
				rail: true
			});
			const marks = Array.from(
				document.querySelectorAll('.sessionRailPill__mark')
			).map((element) => (element as HTMLElement).dataset.mark);
			expect(marks).toEqual([mark]);
			expect(
				screen.getByRole('img', {
					name: 'sessionList.item.sessionType.directInvitationVia'
				})
			).toBeTruthy();
		}
	);

	// FE#2546 (Frank, 2026-11-25): a direct-invitation case is Mail-Beratung.
	// Frank (1 Dec 2026): nothing sits right of "Mail"; the channel is a round
	// icon left of it, next to the supervision mark, and its hover names the
	// channel and since when the conversation runs.
	it.each([['VIDEO'], ['AUDIO'], ['CHAT']] as const)(
		'puts the %s channel as an icon left of "Mail"',
		(directLinkMedium) => {
			renderItem(makeSession({ directLinkMedium }));
			const trailing = document.querySelector('.sessionCard__trailing')!;
			const channel = trailing.querySelector<HTMLElement>(
				'[data-testid="direct-link-channel"]'
			);
			const mail = trailing.querySelector(
				'.sessionsListItem__consultingTypeIcon--nearby'
			)!;

			expect(channel?.dataset.medium).toBe(directLinkMedium);
			expect(channel?.textContent).toBe('');
			expect(channel?.getAttribute('title')).toBe(
				'sessionList.item.sessionType.directInvitationSince'
			);
			expect(
				channel!.compareDocumentPosition(mail) &
					Node.DOCUMENT_POSITION_FOLLOWING
			).toBeTruthy();
			expect(mail.querySelector('[data-medium]')).toBeNull();
			expect(trailing.lastElementChild).toBe(mail);
		}
	);

	it('shows no channel tag on a conversation without a direct link', () => {
		renderItem(makeSession());
		expect(
			document.querySelector(
				'.sessionsListItem__consultingTypeIcon--nearby'
			)?.textContent
		).toBe('sessionList.toolbar.chips.nearby');
		expect(
			document.querySelector('[data-testid="direct-link-channel"]')
		).toBeNull();
	});

	it('adds the supervision mark only when the DTO carries the ADR-008 marker', () => {
		renderItem(
			makeSession({ supervision: { supervisedByMe: true } }),
			makeUserData(),
			{ rail: true }
		);
		const marks = Array.from(
			document.querySelectorAll('.sessionRailPill__mark')
		).map((mark) => (mark as HTMLElement).dataset.mark);
		expect(marks).toEqual(['supervision', 'mail']);
		expect(
			screen.getByRole('img', {
				name: 'sessionList.toolbar.chips.supervision'
			})
		).toBeTruthy();
	});

	it('uses the confidential sideRoomId for supervision preview and unread count', () => {
		const sideRoomId = '!supervision:matrix.example.org';
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === sideRoomId
				? [
						{
							getType: () => 'm.room.message',
							getClearContent: () => ({
								msgtype: 'm.text',
								body: 'Interne Rückfrage'
							}),
							getTs: () => 1700000000000
						}
					]
				: []
		);
		roomUnreadCountMock.mockImplementation((roomId: string) =>
			roomId === sideRoomId ? 2 : 1
		);
		renderItem(
			makeSession({
				supervision: { supervisedByMe: true, sideRoomId }
			}),
			makeUserData(),
			{ rail: true }
		);

		const supervisionMark = document.querySelector(
			'.sessionRailPill__mark--supervision'
		) as HTMLElement;
		fireEvent.mouseEnter(supervisionMark);
		expect(
			document.querySelector('[data-cy="session-rail-pill-tooltip"]')
				?.textContent
		).toContain('Interne Rückfrage');
		expect(
			document.querySelector('.sessionRailPill__mark--unread')
				?.textContent
		).toBe('3');
	});

	it('opens the conversation when the pill is clicked', () => {
		renderItem(makeSession(), makeUserData(), { rail: true });
		fireEvent.click(
			document.querySelector(
				'[data-cy="session-rail-pill"]'
			) as HTMLElement
		);
		expect(mockNavigate).toHaveBeenCalled();
	});

	it('renders a pill for group rows too', () => {
		renderItem(makeGroupSession(), makeUserData(), { rail: true });
		const pill = document.querySelector('[data-cy="session-rail-pill"]');
		expect(pill).not.toBeNull();
		expect(pill.textContent).toContain('Test group chat');
	});
});

describe('SessionListItemComponent — product-tour anchor (FE#1622)', () => {
	const card = () => document.querySelector('[data-cy="session-list-item"]');
	const enquiry = () => ({
		...makeSession(),
		isEnquiry: true,
		isNonEmptyEnquiry: true,
		isSession: true
	});

	it('marks the first enquiry card as enquiry-list-item', () => {
		renderItem(enquiry());

		expect(card()?.getAttribute('data-tour-target')).toBe(
			'enquiry-list-item'
		);
	});

	it('does not mark an enquiry further down the list', () => {
		renderItem(enquiry(), makeUserData(), { index: 1 });

		expect(card()?.hasAttribute('data-tour-target')).toBe(false);
	});

	it('does not mark a first card that is not an enquiry', () => {
		renderItem(makeSession());

		expect(card()?.hasAttribute('data-tour-target')).toBe(false);
	});
});

describe('SessionListItemComponent — real group participants (#1806)', () => {
	it('renders actual eligible members and derives overflow instead of the dummy +1', () => {
		groupMembersMock.mockReturnValue({
			status: 'ready',
			members: [
				...Array.from({ length: 5 }, (_, i) => ({
					userId: `@person-${i}:example.org`,
					name: `Person ${i}`,
					membership: 'join'
				})),
				{
					userId: '@group-chat-system-40:example.org',
					name: 'Technical owner',
					membership: 'join'
				}
			]
		});
		const { container } = renderItem(makeGroupSession());
		// Five people: three faces and "+2", not the technical owner as a sixth.
		expect(
			container.querySelectorAll('[data-cy="participant-avatar"]')
		).toHaveLength(3);
		expect(
			container.querySelector('[data-cy="participant-overflow"]')
				?.textContent
		).toBe('+2');
		expect(
			container.querySelector('[data-user-id^="placeholder-"]')
		).toBeNull();
		expect(
			container.querySelector('[data-user-id^="@group-chat-system-"]')
		).toBeNull();
	});

	it('renders the pending state until membership has loaded, with no invented overflow', () => {
		groupMembersMock.mockReturnValue({ status: 'loading', members: [] });
		const { container } = renderItem(makeGroupSession());
		expect(
			container.querySelector('[data-cy="group-card-members-loading"]')
		).not.toBeNull();
		expect(
			container.querySelector('[data-cy="participant-overflow"]')
		).toBeNull();
	});
});

describe('SessionListItemComponent — group card topic chip (#1913)', () => {
	const chip = (container: HTMLElement) =>
		container.querySelector('.sessionsListItem__topic');

	it('shows the topic of a Gesprächskreis instead of "no topic"', () => {
		const { container } = renderItem(
			makeGroupSession({ topic: 'Schulden', repetitive: true })
		);
		expect(chip(container)?.textContent).toBe('Schulden');
	});

	it('falls back to "no topic" for a Gesprächskreis without a topic', () => {
		const { container } = renderItem(
			makeGroupSession({ topic: '', repetitive: true })
		);
		expect(chip(container)?.textContent).toBe('groupChat.noTopicSpecified');
	});

	it('shows no topic chip on an Interna card', () => {
		const { container } = renderItem(
			makeGroupSession({ topic: 'Teamrunde', repetitive: false })
		);
		expect(chip(container)).toBeNull();
	});
});

describe('SessionListItemComponent: a circle that is over', () => {
	const HOUR = 3_600_000;
	const circle = (
		startOffsetMs: number,
		item: Record<string, unknown> = {},
		session: Record<string, unknown> = {}
	) => {
		const base = makeGroupSession({ topic: 'Schulden', ...session });
		return {
			...base,
			item: {
				...base.item,
				conversationType: 'SELF_HELP',
				startDateWithTime: new Date(
					Date.now() + startOffsetMs
				).toISOString(),
				duration: 60,
				...item
			}
		};
	};
	const mark = () => screen.queryByTestId('group-circle-ended');

	it('marks a one-off circle whose time is up, and keeps the row', () => {
		renderItem(circle(-2 * HOUR));
		expect(mark()?.textContent).toBe('groupChat.listItem.endedLabel');
		expect(
			document.querySelector('[data-cy="session-list-item"]')
		).not.toBeNull();
	});

	it('leaves a circle alone that is still inside its time', () => {
		renderItem(circle(-HOUR / 2));
		expect(mark()).toBeNull();
	});

	it('leaves a circle alone that the moderator keeps open past the end', () => {
		renderItem(circle(-2 * HOUR, {}, { active: true }));
		expect(mark()).toBeNull();
	});

	it('waits for the last date of a series', () => {
		const series = {
			repetitive: true,
			chatInterval: 'WEEKLY',
			repeatCount: 3
		};
		// Began 8 days ago: the third date is still ahead.
		renderItem(circle(-8 * 24 * HOUR, series));
		expect(mark()).toBeNull();
		cleanup();
		// Began 15 days ago: the third date ended yesterday.
		renderItem(circle(-15 * 24 * HOUR, series));
		expect(mark()).not.toBeNull();
	});

	it('stays quiet while the timeline still shows a date for the room', () => {
		renderItem(circle(-2 * HOUR), makeUserData(), {
			cardProps: { upcomingAppointment: 'Fr 11. Dez 18:00' }
		});
		expect(mark()).toBeNull();
	});

	it('says when a deleted circle goes (#2730)', () => {
		renderItem(
			circle(-2 * HOUR, { deletionDueAt: '2099-12-25T09:00:00Z' })
		);
		expect(
			document.querySelector('[data-cy="pending-deletion-list-note"]')
		).not.toBeNull();
	});

	it('never marks an Interna group', () => {
		renderItem(circle(-2 * HOUR, { conversationType: 'INTERNAL_GROUP' }));
		expect(mark()).toBeNull();
	});
});

describe('SessionListItemComponent — deleted advice seeker (FE#2974)', () => {
	const openMenu = () =>
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);
	const archiveRow = () =>
		document.querySelector('[data-cy="session-list-menu-archive"]');
	const withUser = (user: object) => {
		const session = makeSession() as any;
		return { ...session, user: { ...session.user, ...user } };
	};

	it('marks the chat of a deleted account', () => {
		renderItem(withUser({ deleted: true }));
		expect(
			document.querySelector('[data-cy="pending-deletion-list-note"]')
		).toBeTruthy();
	});

	it('leaves the chat of an expired direct-link guest as it is, with "Archivieren" (ADR-029 §5)', () => {
		renderItem(
			withUser({ deleted: true, temporaryAccount: { deleted: true } })
		);
		expect(
			document.querySelector('[data-cy="pending-deletion-list-note"]')
		).toBeNull();
		openMenu();
		expect(archiveRow()).toBeTruthy();
	});
});

describe('SessionListItemComponent — refused restore (FE#2974)', () => {
	it.each([
		['the button', () => screen.getByTestId('restore-refused-ok')],
		['the ✕', () => screen.getByTestId('m3-dialog-close')]
	])(
		'closing the explanation with %s does not open the chat',
		async (_how, control) => {
			apiPutDearchiveMock.mockRejectedValue(
				new Response(null, {
					status: 409,
					headers: { 'X-Reason': 'SESSION_DELETION_PENDING' }
				})
			);
			renderItem(makeSession(), undefined, {
				route: '/sessions/consultant/sessionView?sessionListTab=archive'
			});
			fireEvent.click(
				screen.getByRole('button', {
					name: 'groupChat.info.settings.headline'
				})
			);
			fireEvent.click(
				document.querySelector(
					'[data-cy="session-list-menu-dearchive"]'
				) as HTMLElement
			);
			await screen.findByTestId('restore-refused-dialog');
			mockNavigate.mockClear();

			// The keyboard way sends a keydown first; the card listens to both.
			fireEvent.keyDown(control(), { key: 'Enter' });
			fireEvent.click(control());

			await waitFor(() =>
				expect(
					screen.queryByTestId('restore-refused-dialog')
				).toBeNull()
			);
			expect(mockNavigate).not.toHaveBeenCalled();
		}
	);
});

describe('SessionListItemComponent — list-card archive', () => {
	const archivedIds = {
		type: 'REMOVE_SESSIONS',
		ids: ['!session:matrix.example.org']
	};

	const clickArchive = () => {
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);
		fireEvent.click(
			document.querySelector(
				'[data-cy="session-list-menu-archive"]'
			) as HTMLElement
		);
	};

	it('shows the confirmation first and removes the card only after the user leaves it', async () => {
		apiPutArchiveMock.mockResolvedValue({});
		renderItem(makeSession());

		clickArchive();

		const overlay = await screen.findByTestId('overlay');
		expect(overlay.textContent).toContain(
			'archive.overlay.session.success.copy'
		);
		expect(sessionsDispatch).not.toHaveBeenCalled();

		fireEvent.click(
			screen.getByText('archive.overlay.session.success.button')
		);

		expect(sessionsDispatch).toHaveBeenCalledWith(archivedIds);
		expect(screen.queryByTestId('overlay')).toBeNull();
	});

	it('still removes the archived chat when the confirmation is closed', async () => {
		apiPutArchiveMock.mockResolvedValue({});
		renderItem(makeSession());

		clickArchive();
		await screen.findByTestId('overlay');
		fireEvent.click(screen.getByText('close-overlay'));

		expect(sessionsDispatch).toHaveBeenCalledWith(archivedIds);
	});

	it('shows the error and keeps the chat when the server refuses', async () => {
		apiPutArchiveMock.mockRejectedValue(new Error('500'));
		renderItem(makeSession());

		clickArchive();

		const overlay = await screen.findByTestId('overlay');
		await waitFor(() =>
			expect(overlay.textContent).toContain(
				'groupChat.createError.overlay.headline'
			)
		);
		fireEvent.click(screen.getByText('close-overlay'));
		expect(sessionsDispatch).not.toHaveBeenCalled();
	});

	describe('of a running live chat (#3099)', () => {
		const makeLiveChat = () => {
			const session = makeSession();
			return {
				...session,
				item: { ...session.item, registrationType: 'ANONYMOUS' }
			};
		};

		it('asks first; cancel changes nothing', async () => {
			renderItem(makeLiveChat());

			clickArchive();

			const overlay = await screen.findByTestId('overlay');
			expect(overlay.textContent).toContain(
				'chatFlyout.archiveLiveChatDescription'
			);
			fireEvent.click(screen.getByText('app.cancel'));

			expect(screen.queryByTestId('overlay')).toBeNull();
			expect(apiPutArchiveMock).not.toHaveBeenCalled();
			expect(sessionsDispatch).not.toHaveBeenCalled();
		});

		it('archives after the confirmation', async () => {
			apiPutArchiveMock.mockResolvedValue({});
			renderItem(makeLiveChat());

			clickArchive();
			fireEvent.click(await screen.findByText('chatFlyout.archive'));

			await screen.findByText('archive.overlay.session.success.copy');
			expect(apiPutArchiveMock).toHaveBeenCalledTimes(1);
			expect(apiPutArchiveMock).toHaveBeenCalledWith(202);
		});
	});
});

describe("SessionListItemComponent: the card menu opens the centre's legal texts (#3068)", () => {
	beforeEach(() => {
		legalMenu.entries = true;
		legalMenu.modalProps = null;
	});
	afterEach(() => {
		legalMenu.entries = false;
	});

	const asker = {
		...makeUserData('asker-1'),
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
	};

	const openFirstLegalEntry = () => {
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.info.settings.headline'
			})
		);
		fireEvent.click(screen.getAllByText('chatFlyout.privacyPolicy')[0]);
	};

	it('asks for the text of the centre and topic of a one-to-one conversation', () => {
		renderItem(makeSession(), asker);

		openFirstLegalEntry();

		expect(legalMenu.modalProps).toMatchObject({
			scope: 'agency',
			agencyId: 1,
			topicId: 1
		});
	});

	it('asks for the hosting centre and topic on a group card', () => {
		const group = makeGroupSession({
			active: true,
			assignedAgencies: [{ id: 5, name: 'Beratungsstelle Mitte' }] as any
		});
		(group.item as { mainTopicId?: number }).mainTopicId = 7;
		renderItem(group, asker);

		openFirstLegalEntry();

		expect(legalMenu.modalProps).toMatchObject({
			scope: 'agency',
			agencyId: 5,
			topicId: 7
		});
	});

	it('keeps the tenant text when the conversation names no topic', () => {
		const session = makeSession();
		delete (session.item as { topic?: unknown }).topic;
		renderItem(session, asker);

		openFirstLegalEntry();

		expect(legalMenu.modalProps).not.toBeNull();
		expect(legalMenu.modalProps).not.toHaveProperty('scope');
	});
});

describe('SessionListItemComponent — a running call on the list (call design S10)', () => {
	const ROOM = '!session:matrix.example.org';
	const lifecycleEvent = (state: 'running' | 'ended') => ({
		getType: () => 'm.room.message',
		getContent: () =>
			buildCallLifecycleContent({
				callId: 'call-1',
				roomRef: ROOM,
				callRoomId: '!call:matrix.example.org',
				state,
				callType: 'video',
				participants: [{ userId: '@b:x', displayName: 'Beratung' }],
				present: [
					{ userId: '@b:x', displayName: 'Beratung' },
					{ userId: '@a:x', displayName: 'Fuchs' }
				]
			}),
		getSender: () => '@b:x',
		getTs: () => 1700000000000,
		getId: () => '$card',
		isRedacted: () => false
	});

	it('shows the running call instead of the last message', () => {
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === ROOM ? [lifecycleEvent('running')] : []
		);
		renderItem(makeSession());
		const line = screen.getByTestId('session-list-running-call');
		expect(line.textContent).toContain('calls.list.runningWithCount');
	});

	it('shows nothing of a call that ended', () => {
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === ROOM ? [lifecycleEvent('ended')] : []
		);
		renderItem(makeSession());
		expect(screen.queryByTestId('session-list-running-call')).toBeNull();
	});
});

/*
 * ORISO-Frontend#2934 (Dev, 11 Dec): the advice seeker's case list previewed
 * an old consent card as "… zugestimmt. herb.powell_at_trail.ist kann diese
 * Sitzung …". Frank: the login is replaced on display; stored data stays.
 */
describe('SessionListItemComponent — counsellor logins in old notices (#2934)', () => {
	const ROOM = '!session:matrix.example.org';
	const event = (body: string) => ({
		getType: () => 'm.room.message',
		getClearContent: () => ({ msgtype: 'm.text', body }),
		getContent: () => ({ msgtype: 'm.text', body }),
		getSender: () => '@system:matrix.example.org',
		getTs: () => 1700000000000,
		getId: () => '$notice',
		isRedacted: () => false
	});
	const notice = `[SYSTEM_NOTIFICATION]${JSON.stringify({
		type: 'CASE_HANDOVER_GRANTED',
		description:
			'Du hast einem zeitlich begrenzten Einblick zugestimmt. herb.powell_at_trail.ist kann diese Sitzung für 3 Stunden lesen.'
	})}`;
	const seeker = {
		userId: 'asker-1',
		userName: 'asker',
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
		agencies: []
	};

	it('the advice seeker reads the neutral label in a Matrix room preview', () => {
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === ROOM ? [event(notice)] : []
		);
		const { container } = renderItem(makeSession(), seeker as any);
		// The last-message line masks (SessionListItemLastMessage tests).
		expect(
			container.querySelector('[data-masks-logins="yes"]')?.textContent
		).toContain('herb.powell_at_trail.ist kann');
	});

	it("keeps an address in the seeker's own message", () => {
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === ROOM
				? [event('Meine Adresse: sideshow.bob_at_trail.ist')]
				: []
		);
		const { container } = renderItem(makeSession(), seeker as any);
		expect(container.textContent).toContain('sideshow.bob_at_trail.ist');
		expect(container.querySelector('[data-masks-logins]')).toBeNull();
	});

	it('a counsellor still sees the stored text', () => {
		matrixPreviewMock.mockImplementation((roomId: string) =>
			roomId === ROOM ? [event(notice)] : []
		);
		const { container } = renderItem(makeSession());
		expect(container.textContent).toContain(
			'herb.powell_at_trail.ist kann'
		);
	});
});

describe('SessionListItemComponent: counsellor picture (ORISO-UserService#1049)', () => {
	it('names the picture owner when the session only has consultantId', () => {
		const counsellor = '11111111-2222-3333-4444-555555555555';
		renderItem(
			{
				...makeSession(),
				consultant: {
					consultantId: counsellor,
					username: 'owner',
					displayName: 'Owner'
				}
			},
			{
				...makeUserData(),
				userId: 'asker-account',
				grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
			} as any
		);

		expect(
			screen.getByTestId('user-avatar').getAttribute('data-picture-owner')
		).toBe(counsellor);
	});
});
