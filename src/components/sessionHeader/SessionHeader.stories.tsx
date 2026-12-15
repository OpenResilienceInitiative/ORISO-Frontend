import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
	effectiveBackground,
	wcagContrast
} from '../../utils/theme/wcagContrast';
import {
	ActiveSessionContext,
	AUTHORITIES,
	buildExtendedSession,
	ConsultantListContext,
	ConsultingTypesContext,
	E2EEContext,
	SessionsDataContext,
	SessionTypeContext,
	TopicsContext,
	UserDataContext,
	type ExtendedSessionInterface
} from '../../globalState';
import { ServerSettingsContext } from '../../globalState/provider/ServerSettingsProvider';
import { MatrixClientContext } from '../../globalState/context/MatrixClientContext';
import type {
	ConsultingTypeInterface,
	GroupChatItemInterface,
	ListItemInterface,
	SessionItemInterface,
	TopicsDataInterface
} from '../../globalState/interfaces';
import {
	REGISTRATION_TYPE_REGISTERED,
	STATUS_ACTIVE,
	STATUS_EMPTY,
	STATUS_ENQUIRY
} from '../../globalState/interfaces';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { SessionHeaderComponent } from './SessionHeaderComponent';
import { GroupChatHeader } from './GroupChatHeader';
import { LegalLinksProvider } from '../../globalState/provider/LegalLinksProvider';
import { config } from '../../resources/scripts/config';
import { buildStageMatrixClientService } from '../chatStage/__storybook__/ChatStageProviders';
import {
	desktop1440Globals,
	phone375Globals,
	phone390Globals,
	tablet820Globals,
	tablet834Globals
} from '../message/messageStoryShell';
import { RoomNextAppointment } from '../sessionsList/timeline/AppointmentSplitButton';
import type { FutureEntry } from '../sessionsList/timeline/timelineModel';
import { saveMenuEffects } from '../../features/menu-effects/useMenuEffects';
import { ADDON_CONTRACT, AvailableAddon } from '../../addons/addonTypes';
import { useAddonRegistryLoader } from '../../addons/addonRegistry';
import './sessionHeader.styles.scss';

const APP_ORISO_CHAT_HEADER_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=1131-44172&t=7scG0mpt60RDLUqB-4';
const ROOM_HEADER_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=1320-38281';

/* ------------------------------------------------------------------ *
 * Shared fixtures
 * ------------------------------------------------------------------ */

const storyTopic: TopicsDataInterface = {
	id: 1,
	name: 'Familienberatung',
	slug: 'familienberatung',
	description: 'Storybook fixture topic.',
	internalIdentifier: 'familienberatung',
	status: 'active',
	createDate: '2026-03-01T00:00:00.000Z',
	updateDate: '2026-03-01T00:00:00.000Z',
	fallbackUrl: '',
	titles: {
		short: 'Familie',
		long: 'Familienberatung',
		registrationDropdown: 'Familienberatung',
		welcome: 'Familienberatung'
	}
};

const storyConsultingType: ConsultingTypeInterface = {
	id: 1,
	showAskerProfile: true,
	titles: {
		default: '1-1 Beratung',
		short: '1-1',
		long: '1-1 Beratung',
		welcome: 'Willkommen',
		registrationDropdown: '1-1 Beratung'
	},
	isVideoCallAllowed: true,
	isSubsequentRegistrationAllowed: true,
	urls: {
		registrationPostcodeFallbackUrl: '',
		requiredAidMissingRedirectUrl: ''
	},
	registration: {
		autoSelectAgency: false,
		autoSelectPostcode: false,
		notes: {}
	},
	groupChat: {
		isGroupChat: false,
		groupChatRules: ['']
	},
	description: 'Storybook fixture for the chatroom header.',
	slug: 'one-on-one',
	languageFormal: true,
	welcomeScreen: {
		anonymous: {
			title: 'Willkommen',
			text: ''
		}
	}
};

// Consultant viewer. `userId` matches the session consultant id below so the
// header does not treat the current user as a read-only supervisor (which would
// otherwise suppress the interactive "+").
const CONSULTANT_ID = 'consultant-storybook';
const storyUserData = {
	userId: CONSULTANT_ID,
	userName: 'beraterin@example.invalid',
	displayName: 'Beraterin ORISO',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT],
	userRoles: ['CONSULTANT'],
	twoFactorAuth: {
		isEnabled: false,
		isActive: false,
		isShown: false,
		isToBeActivated: false,
		secret: '',
		qrCode: ''
	}
} as any;

// FE#1115: the request stage is seen by the advice seeker; with no `consultant`
// yet, the header shows the search indicator instead of an avatar.
const storyAskerUserData = {
	...storyUserData,
	userId: 'asker-4401',
	userName: 'ruhiges-yak-kim@example.invalid',
	displayName: 'Ruhiges Yak Kim',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	userRoles: ['USER']
} as any;

/* ------------------------------------------------------------------ *
 * Matrix client mock (GroupChatHeader reads members from the client)
 * ------------------------------------------------------------------ */

type MockMember = { userId: string; name: string };

const makeMembers = (count: number): MockMember[] =>
	Array.from({ length: count }, (_, index) => ({
		userId: `@mitglied${index + 1}:matrix.storybook.test`,
		name: `Mitglied ${index + 1}`
	}));

// The chat-stage stand-in implements the client surface the header and
// SessionMenu touch (`on`/`removeListener`/`getAccountData`/`setAccountData`,
// room members, live timeline) — the earlier minimal mock threw in the
// browser and kept three stories on `!test`.
const makeMatrixClientService = (
	members: MockMember[],
	lastActivity: Record<string, number> = {}
) => buildStageMatrixClientService({}, members, lastActivity);

/* ------------------------------------------------------------------ *
 * Session presets (one factory per Figma condition)
 * ------------------------------------------------------------------ */

const buildSingleSession = (
	status: typeof STATUS_ACTIVE | typeof STATUS_EMPTY | typeof STATUS_ENQUIRY,
	user: { username: string; displayName?: string } = {
		username: 'ruhiges-yak-kim@example.invalid',
		displayName: 'Ruhiges Yak Kim'
	}
): ExtendedSessionInterface =>
	buildExtendedSession(
		{
			user: { ...user, sessionData: {} },
			consultant: {
				consultantId: CONSULTANT_ID,
				id: CONSULTANT_ID,
				username: 'beraterin@example.invalid',
				displayName: 'Beraterin ORISO',
				absent: false,
				absenceMessage: ''
			},
			language: 'de',
			session: {
				id: 4401,
				agencyId: 101,
				askerMatrixUserId: 'asker-4401',
				attachment: null,
				consultingType: 1,
				matrixRoomId: 'sb-single-room-4401',
				e2eLastMessage: null,
				lastMessage: 'Anfrage gesendet',
				messageDate: 1773822900,
				createDate: '2026-03-18T06:15:00.000Z',
				messagesRead: true,
				postcode: 12345,
				registrationType: REGISTRATION_TYPE_REGISTERED,
				status,
				videoCallMessageDTO: null,
				topic: {
					id: 1,
					name: 'Familienberatung',
					description: ''
				}
			} as unknown as SessionItemInterface
		} as ListItemInterface,
		''
	);

const buildGroupSession = ({
	active = true,
	assignedAgencies = [],
	repetitive = false,
	subscribed = true
}: {
	active?: boolean;
	assignedAgencies?: { id: number; name: string }[];
	repetitive?: boolean;
	subscribed?: boolean;
} = {}): ExtendedSessionInterface =>
	buildExtendedSession(
		{
			consultant: {
				consultantId: CONSULTANT_ID,
				id: CONSULTANT_ID,
				username: 'beraterin@example.invalid',
				displayName: 'Beraterin ORISO',
				absent: false,
				absenceMessage: ''
			},
			language: 'de',
			chat: {
				active,
				assignedAgencies,
				attachment: null,
				consultingType: 1,
				duration: 60,
				matrixRoomId: 'sb-group-room-9001',
				hintMessage: '',
				id: 9001,
				lastMessage: 'Willkommen im Team-Austausch.',
				e2eLastMessage: null,
				messageDate: 1773822900,
				messagesRead: true,
				moderators: [],
				repetitive,
				startDate: '2026-03-18',
				startTime: '10:00',
				subscribed,
				topic: 'Team Austausch',
				createdAt: '2026-03-18T06:15:00.000Z'
			} as unknown as GroupChatItemInterface
		} as ListItemInterface,
		''
	);

// 1. Group, ≤3 members (design shows individual member avatars).
export const mockGroupSessionSmall = () => ({
	session: buildGroupSession(),
	members: makeMembers(3)
});

// 2. Group, >3 members (three faces + a "+N" badge, Frank 1 Dec 2026).
export const mockGroupSessionLarge = () => ({
	session: buildGroupSession(),
	members: makeMembers(27)
});

// 3. Active 1-on-1 (nearby / vicinity, AGENCY_COUNSELLING) → house + add.
export const mockActiveConversation = () => ({
	session: buildSingleSession(STATUS_ACTIVE)
});

// 4. Waiting room (empty enquiry) — design pairs the clock glyph with an add button.
export const mockWaitingRoomWithAdd = () => ({
	session: buildSingleSession(STATUS_EMPTY)
});

// 5. Inquiry (non-empty enquiry) — design pairs the "C" glyph with an add button.
export const mockInquiryWithAdd = () => ({
	session: buildSingleSession(STATUS_ENQUIRY)
});

// 6. Waiting room, no add.
export const mockWaitingRoom = () => ({
	session: buildSingleSession(STATUS_EMPTY)
});

// 7. Inquiry, no add.
export const mockInquiry = () => ({
	session: buildSingleSession(STATUS_ENQUIRY)
});

/* ------------------------------------------------------------------ *
 * Providers shared by every story
 * ------------------------------------------------------------------ */

const headerShell: React.CSSProperties = {
	maxWidth: 720,
	margin: '0 auto',
	background: '#fff'
};

/**
 * ADR-002 silent membership: the header shows only the asker, the assigned
 * consultant and the active supervisors — every other room member is a
 * silent agency colleague and stays hidden. The supervisors endpoint is
 * therefore what makes Bettina, Kim, Ali and Jo visible in the 1:1 stories;
 * their Matrix ids are `@<username>:…` like the real homeserver.
 */
const storySessionSupervisors = ['bettina.b', 'kim', 'ali', 'jo'].map(
	(username, index) => ({
		id: index + 1,
		sessionId: 4401,
		supervisorConsultantId: `consultant-${username}`,
		supervisorUsername: `${username}@example.invalid`,
		addedByConsultantId: CONSULTANT_ID,
		addedDate: '2026-03-18T07:00:00.000Z'
	})
);

/* FE#2494: the own calendar; a story with a supervisor appointment fills it. */
let storyCalendarEntries: unknown[] = [];

/* Add-on apps the registry stub offers; set by the add-on header stories. */
let storyAddons: AvailableAddon[] = [];

const jsonResponse = (body: unknown) =>
	new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'Content-Type': 'application/json' }
	});

// Installed during render (useState initializer): the header fires its
// supervisor fetch from a child effect, which runs before this parent's
// effects — an effect-installed mock would always be one render too late.
const installHeaderFetchMocks = () => {
	const previousFetch = window.fetch;
	window.fetch = async (input, init) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.href
					: input.url;
		if (/\/sessions\/4401\/supervisors$/.test(url.split('?')[0])) {
			return jsonResponse(storySessionSupervisors);
		}
		if (url.split('?')[0].endsWith('/service/users/consultants')) {
			return jsonResponse([]);
		}
		// FE#2494: the header looks for an appointment with the supervisor
		// in the own calendar.
		if (url.split('?')[0].endsWith('/service/users/calendar/entries')) {
			return jsonResponse(storyCalendarEntries);
		}
		if (url.split('?')[0].endsWith('/service/addons/registry')) {
			return jsonResponse({
				contract: ADDON_CONTRACT,
				addons: storyAddons
			});
		}
		return previousFetch(input, init);
	};
	return () => {
		window.fetch = previousFetch;
	};
};

const StoryProviders = ({
	session,
	members = [],
	lastActivity,
	userData = storyUserData,
	avatarMembers,
	children
}: {
	session: ExtendedSessionInterface;
	members?: MockMember[];
	lastActivity?: Record<string, number>;
	userData?: typeof storyUserData;
	avatarMembers?: UserService.Schemas.ChatMemberResponseDTO[];
	children: React.ReactNode;
}) => {
	React.useLayoutEffect(() => installHeaderFetchMocks(), []);
	const matrixClientService = React.useMemo(
		() => makeMatrixClientService(members, lastActivity),
		[members, lastActivity]
	);

	return (
		<div style={headerShell}>
			<UserDataContext.Provider
				value={{
					userData,
					setUserData: () => {},
					reloadUserData: async () => userData
				}}
			>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path: '/sessions/consultant/sessionView'
					}}
				>
					<ConsultingTypesContext.Provider
						value={{
							consultingTypes: [storyConsultingType],
							setConsultingTypes: () => {}
						}}
					>
						<TopicsContext.Provider
							value={{
								topics: [storyTopic],
								refreshTopics: () => {}
							}}
						>
							<SessionsDataContext.Provider
								value={{
									ready: true,
									sessions: [],
									dispatch: () => {}
								}}
							>
								<E2EEContext.Provider
									value={{
										key: '',
										reloadPrivateKey: () => {},
										isE2eeEnabled: false,
										e2EEReady: true
									}}
								>
									<ConsultantListContext.Provider
										value={{
											consultantList: [],
											setConsultantList: () => {}
										}}
									>
										<ServerSettingsContext.Provider
											value={{
												settings: [],
												settingsReady: true,
												getSetting: () => null
											}}
										>
											<MatrixClientContext.Provider
												value={{
													matrixClientService,
													setMatrixClientService:
														() => {}
												}}
											>
												<ActiveSessionContext.Provider
													value={{
														activeSession: session,
														avatarMembers,
														reloadActiveSession:
															() => {},
														readActiveSession:
															() => {}
													}}
												>
													{children}
												</ActiveSessionContext.Provider>
											</MatrixClientContext.Provider>
										</ServerSettingsContext.Provider>
									</ConsultantListContext.Provider>
								</E2EEContext.Provider>
							</SessionsDataContext.Provider>
						</TopicsContext.Provider>
					</ConsultingTypesContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</div>
	);
};

const noopRef = { current: false };

const renderGroupHeader = (
	preset: {
		session: ExtendedSessionInterface;
		members?: MockMember[];
	},
	hideTopic = false,
	userData = storyUserData,
	bannedUsers: string[] = []
) => (
	<StoryProviders
		session={preset.session}
		members={preset.members}
		userData={userData}
	>
		{/* The app's own legal links; Storybook's global provider has none. */}
		<LegalLinksProvider legalLinks={config.legalLinks}>
			<GroupChatHeader
				hasUserInitiatedStopOrLeaveRequest={noopRef}
				isJoinGroupChatView={false}
				bannedUsers={bannedUsers}
				hideTopic={hideTopic}
			/>
		</LegalLinksProvider>
	</StoryProviders>
);

const renderSessionHeader = (
	preset: {
		session: ExtendedSessionInterface;
		members?: MockMember[];
		lastActivity?: Record<string, number>;
		userData?: typeof storyUserData;
	},
	showAddButton?: boolean
) => (
	<StoryProviders
		session={preset.session}
		members={preset.members}
		lastActivity={preset.lastActivity}
		userData={preset.userData}
	>
		<SessionHeaderComponent
			bannedUsers={[]}
			showAddButton={showAddButton}
		/>
	</StoryProviders>
);

// T4: the 1-on-1 room's participants (client · counsellor · supervisor).
const ASKER_MATRIX_ID = 'asker-4401';
const roomParticipants: MockMember[] = [
	{ userId: ASKER_MATRIX_ID, name: 'ruhiges_yak_kim' },
	{ userId: '@beraterin:matrix.storybook.test', name: 'Beraterin ORISO' },
	{ userId: '@bettina.b:matrix.storybook.test', name: 'Bettina B.' },
	// ADR-002: silent agency colleagues are room members but never shown.
	{ userId: '@silent.simpson:matrix.storybook.test', name: 'Silent Simpson' },
	{ userId: '@stumm.meier:matrix.storybook.test', name: 'Stumm Meier' }
];

// 8. Active 1-on-1 with the room's participants in the header avatar row.
export const mockActiveConversationWithParticipants = () => ({
	session: buildSingleSession(STATUS_ACTIVE),
	members: roomParticipants,
	// The supervisor wrote last → first in the stack (FE#1193 Job 1).
	lastActivity: {
		[ASKER_MATRIX_ID]: 100,
		'@beraterin:matrix.storybook.test': 200,
		'@bettina.b:matrix.storybook.test': 300
	}
});

// 9. Six visible participants (asker, consultant, four supervisors) → three
// faces + a "+3" badge (Frank, 1 Dec 2026); the silent members never count.
export const mockActiveConversationManyParticipants = () => ({
	session: buildSingleSession(STATUS_ACTIVE),
	members: [
		...roomParticipants,
		{ userId: '@kim:matrix.storybook.test', name: 'Kim G.' },
		{ userId: '@ali:matrix.storybook.test', name: 'Ali R.' },
		{ userId: '@jo:matrix.storybook.test', name: 'Jo L.' }
	]
});

/** `consultant` is deliberately absent: the capsule's magnet searches and the stack stays away. */
const buildSearchingSession = (
	status: typeof STATUS_ENQUIRY | typeof STATUS_EMPTY = STATUS_ENQUIRY
): ExtendedSessionInterface =>
	buildExtendedSession(
		{
			user: {
				username: 'ruhiges-yak-kim@example.invalid',
				displayName: 'Ruhiges Yak Kim',
				sessionData: {}
			},
			language: 'de',
			session: {
				id: 4401,
				agencyId: 101,
				askerMatrixUserId: ASKER_MATRIX_ID,
				attachment: null,
				consultingType: 1,
				matrixRoomId: 'sb-single-room-4401',
				e2eLastMessage: null,
				lastMessage: 'Anfrage gesendet',
				messageDate: 1773822900,
				createDate: '2026-03-18T06:15:00.000Z',
				messagesRead: true,
				postcode: 12345,
				registrationType: REGISTRATION_TYPE_REGISTERED,
				status,
				videoCallMessageDTO: null,
				topic: {
					id: 1,
					name: 'Familienberatung',
					description: ''
				}
			} as unknown as SessionItemInterface
		} as ListItemInterface,
		''
	);

// 10. Request stage seen by the advice seeker — the search indicator.
export const mockRequestStageSearching = () => ({
	session: buildSearchingSession(),
	members: [{ userId: ASKER_MATRIX_ID, name: 'ruhiges_yak_kim' }],
	userData: storyAskerUserData
});

// 10b. The asker's own empty enquiry: no counsellor, but nothing is searched for (#1418).
export const mockAskerEmptyEnquiry = () => ({
	session: buildSearchingSession(STATUS_EMPTY),
	members: [{ userId: ASKER_MATRIX_ID, name: 'ruhiges_yak_kim' }],
	userData: storyAskerUserData
});

// 11. A counsellor accepted: the real avatar takes the indicator's place.
export const mockRequestStageAccepted = () => ({
	session: buildSingleSession(STATUS_ACTIVE),
	members: roomParticipants,
	userData: storyAskerUserData
});

// Asserts the "+" add pill is present and rendered to the LEFT of the type
// glyph (Figma #430 layout order).
const expectAddButtonLeftOfType = async (canvasElement: HTMLElement) => {
	await waitFor(() => {
		const add = canvasElement.querySelector(
			'.chatroomMainInteractionIcon__add'
		);
		const type = canvasElement.querySelector(
			'.chatroomMainInteractionIcon__type'
		);
		expect(add).toBeTruthy();
		expect(type).toBeTruthy();
		// eslint-disable-next-line no-bitwise
		const addIsBeforeType =
			add!.compareDocumentPosition(type!) &
			Node.DOCUMENT_POSITION_FOLLOWING;
		expect(addIsBeforeType).toBeTruthy();
	});
};

/**
 * The title ends in an ellipsis before the action group — it is never
 * painted over by the call buttons (stage v3 review, 05.09.).
 */
const expectTitleClearOfActions = async (canvasElement: HTMLElement) => {
	const title = canvasElement.querySelector<HTMLElement>(
		'.sessionInfo__username h3'
	)!;
	const actions = canvasElement.querySelector<HTMLElement>(
		'.sessionInfo__headerWrapper > .sessionMenu__wrapper'
	)!;
	await expect(title).not.toBeNull();
	await expect(actions).not.toBeNull();
	const titleRect = title.getBoundingClientRect();
	const actionsRect = actions.getBoundingClientRect();
	await expect(titleRect.right).toBeLessThanOrEqual(actionsRect.left + 0.5);
	await expect(getComputedStyle(title).textOverflow).toBe('ellipsis');
	return { titleRect, actionsRect };
};

const expectHeaderBottomAlignment = async (canvasElement: HTMLElement) => {
	await document.fonts.ready;
	const row = canvasElement.querySelector('.sessionInfo__headerWrapper')!;
	const avatar = canvasElement.querySelector(
		'[data-cy="participant-avatar"]'
	)!;
	const menu = canvasElement.querySelector('#iconH')!;
	const lineY = row.getBoundingClientRect().bottom - 1;
	const avatarGap = lineY - avatar.getBoundingClientRect().bottom;
	const menuGap = lineY - menu.getBoundingClientRect().bottom;
	await expect(
		Math.abs(avatarGap - menuGap),
		`avatar gap ${avatarGap}px; outlined menu gap ${menuGap}px`
	).toBeLessThan(0.5);
	await expect(Math.round(avatar.getBoundingClientRect().height)).toBe(48);
	await expect(Math.round(menu.getBoundingClientRect().height)).toBe(44);
};

/* ------------------------------------------------------------------ *
 * Meta + stories
 * ------------------------------------------------------------------ */

const meta = {
	title: 'Components/Session/SessionHeader',
	tags: ['autodocs'],
	// The `mock*` factories are exported presets, not stories — keep them out
	// of the Storybook sidebar.
	excludeStories: /^mock.*/,
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: '/sessions/consultant/sessionView/session/4401'
		},
		design: [
			{
				type: 'figma',
				name: 'Chatroom header conditions',
				url: APP_ORISO_CHAT_HEADER_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Room Header All (1320:38281)',
				url: ROOM_HEADER_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'Chatroom left header across the seven Figma conditions. Group stories render `GroupChatHeader`; the 1-on-1 stories render `SessionHeaderComponent`. TODO notes flag where the current implementation diverges from the Figma design.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Group chat with ≤3 members.
 * Expected: every member avatar is shown, no "+N" badge.
 * Uses the canonical 48px stack shared with the 1:1 and side-panel headers.
 */
export const GroupChatSmall: Story = {
	render: () => renderGroupHeader(mockGroupSessionSmall()),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
			).toHaveLength(3)
		);
		for (const avatar of canvasElement.querySelectorAll(
			'[data-cy="participant-avatar"]'
		)) {
			await expect(Math.round(avatar.getBoundingClientRect().width)).toBe(
				48
			);
			await expect(
				Math.round(avatar.getBoundingClientRect().height)
			).toBe(48);
		}
		await expect(
			canvasElement.querySelector('.sessionInfo__participant')
		).toBeNull();
		await expectHeaderBottomAlignment(canvasElement);
	}
};

/** Names appear only on hover/focus; the hovered coin paints above its peers. */
export const GroupChatHover: Story = {
	name: 'Group header — hovered avatar comes to the front',
	render: () => renderGroupHeader(mockGroupSessionSmall()),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
			).toHaveLength(3)
		);
		const avatars = canvasElement.querySelectorAll<HTMLElement>(
			'[data-cy="participant-avatar"]'
		);
		const avatar = avatars[1];
		const box = avatar.getBoundingClientRect();
		await userEvent.hover(avatar);
		const tip = avatar.parentElement!.querySelector('[role="tooltip"]')!;
		await waitFor(() => expect(tip).toBeVisible());
		await expect(tip).toHaveTextContent(avatar.getAttribute('aria-label')!);
		await expect(
			avatar.contains(
				document.elementFromPoint(box.left + 4, box.top + 24)
			)
		).toBe(true);
		await expect(
			canvasElement.querySelector('.sessionInfo__participant')
		).toBeNull();
	}
};

/**
 * #1849 §3: the header draws each member the way the session list does.
 * The advice seeker's Matrix id says nothing about the animal; the username
 * from the member list does (swallow_charlie_6032 → swallow). The counsellor
 * without a pick shows initials, never an animal.
 */
export const GroupChatFacesFromMemberList: Story = {
	render: () => (
		<StoryProviders
			session={buildGroupSession()}
			members={[
				{ userId: '@u-7f3a:matrix.storybook.test', name: 'Charlie' },
				{ userId: '@c-1:matrix.storybook.test', name: 'Frau Müller' }
			]}
			userData={storyUserData}
			avatarMembers={[
				{
					_id: '@u-7f3a:matrix.storybook.test',
					username: 'swallow_charlie_6032',
					displayName: 'Charlie',
					role: 'ADVICE_SEEKER'
				},
				{
					_id: '@c-1:matrix.storybook.test',
					username: 'beraterin.mueller',
					displayName: 'Frau Müller',
					role: 'CONSULTANT'
				}
			]}
		>
			<LegalLinksProvider legalLinks={config.legalLinks}>
				<GroupChatHeader
					hasUserInitiatedStopOrLeaveRequest={noopRef}
					isJoinGroupChatView={false}
					bannedUsers={[]}
				/>
			</LegalLinksProvider>
		</StoryProviders>
	),
	play: async ({ canvasElement }) => {
		const faceOf = (userId: string) =>
			canvasElement.querySelector(
				`[data-cy="participant-avatar"][data-user-id="${userId}"]`
			);
		await waitFor(() =>
			expect(faceOf('@u-7f3a:matrix.storybook.test')).not.toBeNull()
		);
		await expect(
			faceOf('@u-7f3a:matrix.storybook.test')?.querySelector(
				'[data-avatar-id]'
			)
		).toHaveAttribute('data-avatar-id', 'swallow');
		await expect(
			faceOf('@c-1:matrix.storybook.test')?.querySelector(
				'[data-avatar-id]'
			)
		).toBeNull();
	}
};

/**
 * Group chat with >3 members (27 here).
 * Expected (Frank, 1 Dec 2026 — the session-list card's stack): three
 * overlapping avatars, then a "+24" badge on the last one that opens the
 * folded participants.
 */
export const GroupChatLarge: Story = {
	render: () => renderGroupHeader(mockGroupSessionLarge()),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const badge = canvasElement.querySelector(
				'[data-cy="participant-overflow"]'
			);
			expect(badge).toBeTruthy();
			expect(
				canvasElement.querySelector('[data-cy="participant-overflow"]')
					?.textContent
			).toContain('+24');
			// Current 48px header avatars, the remaining 24 fold into the badge.
			expect(
				canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
					.length
			).toBe(3);
			for (const avatar of canvasElement.querySelectorAll(
				'[data-cy="participant-avatar"]'
			))
				expect(Math.round(avatar.getBoundingClientRect().width)).toBe(
					48
				);
		});
	}
};

/**
 * Group chat while the privacy gate is open (#1499, Frank's decision): the
 * group's topic is left out of the header, not dimmed, until the client has
 * agreed. The avatars stay.
 */
/**
 * D7 on the phone, group chat: the composer's action bar leads with the back
 * arrow, so the room header shows none — the same rule as the 1:1 header.
 * Rendered through `SessionHeaderComponent`, exactly as `SessionItemComponent`
 * mounts it on the phone (`hideBackButton`).
 */
const renderGroupHeaderThroughSessionHeader = (hideBackButton: boolean) => {
	const preset = mockGroupSessionSmall();
	return (
		<StoryProviders
			session={preset.session}
			members={preset.members}
			userData={storyUserData}
		>
			<LegalLinksProvider legalLinks={config.legalLinks}>
				<SessionHeaderComponent
					bannedUsers={[]}
					hideBackButton={hideBackButton}
					callsInMenu={hideBackButton}
				/>
			</LegalLinksProvider>
		</StoryProviders>
	);
};

export const GroupChatPhoneComposerCarriesBack: Story = {
	name: 'Group header on the phone — no back arrow, the composer has it (D7)',
	globals: phone390Globals,
	render: () => renderGroupHeaderThroughSessionHeader(true),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="group-header-participants"]'
				)
			).not.toBeNull()
		);
		await expect(
			canvasElement.querySelector('.sessionInfo__backButton')
		).toBeNull();
	}
};

/** Control: without a composer (privacy gate) the header keeps its arrow. */
export const GroupChatPhoneWithoutComposerKeepsBack: Story = {
	name: 'Group header on the phone without a composer — back arrow stays',
	globals: phone390Globals,
	render: () => renderGroupHeaderThroughSessionHeader(false),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.sessionInfo__backButton')
			).not.toBeNull()
		);
	}
};

/**
 * D7 on the phone, 1-on-1: the header as `SessionItemComponent` mounts it.
 * With a composer the composer's action bar leads with the back arrow, so the
 * header drops its own and the avatar and name get the width. Without a
 * composer (an enquiry, a supervisor's or co-access read-only view, a
 * rejected or finished conversation) the header keeps the arrow — otherwise
 * the phone has no way back to the list.
 */
const renderOneOnOnePhoneHeader = (
	preset: ReturnType<typeof mockActiveConversation>,
	hasComposer: boolean
) => (
	<StoryProviders session={preset.session} userData={storyUserData}>
		<SessionHeaderComponent
			bannedUsers={[]}
			hideBackButton={hasComposer}
			callsInMenu
		/>
	</StoryProviders>
);

export const OneOnOnePhoneComposerCarriesBack: Story = {
	name: '1:1 header on the phone — no back arrow, the composer has it (D7)',
	globals: phone390Globals,
	render: () => renderOneOnOnePhoneHeader(mockActiveConversation(), true),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="participant-avatar"]')
			).not.toBeNull()
		);
		await expect(
			canvasElement.querySelector('.sessionInfo__backButton')
		).toBeNull();
		// The freed width goes to the name: it starts where the arrow was.
		const row = canvasElement
			.querySelector('.sessionInfo__headerWrapper')!
			.getBoundingClientRect();
		const first = canvasElement
			.querySelector('.sessionInfo__username')!
			.getBoundingClientRect();
		await expect(first.left - row.left).toBeLessThan(1);
		await expectTitleClearOfActions(canvasElement);
	}
};

/** Control: an enquiry has no composer, so the header keeps its arrow. */
export const OneOnOnePhoneWithoutComposerKeepsBack: Story = {
	name: '1:1 header on the phone without a composer — back arrow stays',
	globals: phone390Globals,
	render: () => renderOneOnOnePhoneHeader(mockInquiry(), false),
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.sessionInfo__backButton')
			).not.toBeNull()
		);
		await expectTitleClearOfActions(canvasElement);
	}
};

export const GroupChatBeforeConsentHidesTopic: Story = {
	render: () => renderGroupHeader(mockGroupSessionSmall(), true),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelector('.sessionInfo__memberStack')
			).toBeTruthy();
		});
		expect(canvasElement.querySelector('h3')).toBeNull();
		expect(within(canvasElement).queryByText('Team Austausch')).toBeNull();
	}
};

/** After consent the header shows the group's topic as it always did. */
export const GroupChatAfterConsentShowsTopic: Story = {
	render: () => renderGroupHeader(mockGroupSessionSmall(), false),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				within(canvasElement).getByText('Team Austausch')
			).toBeVisible();
		});
	}
};

/**
 * Active 1-on-1 conversation (nearby / vicinity, AGENCY_COUNSELLING).
 * Expected (Figma): house icon + add button + the contact's avatar (animal,
 * FE#1193 Job 4) — no Matrix members yet, so the stack falls back to the contact.
 */
export const ActiveConversation: Story = {
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
			).toHaveLength(1);
			// T8: no "•••" next to the topic tag.
			expect(
				canvasElement.querySelector('.sessionInfo__topicDots')
			).toBeNull();
			expect(canvasElement.textContent).not.toContain('•••');
		});
	}
};

/**
 * Frank, 2 Dec 2026: name over role, as in the supervision panel header.
 * The counsellor reads the advice seeker's name and "Ratsuchende:r" under
 * it; the row stays one 40 px row. The header also stacks above the
 * timeline so a pennant's bubble ("Übergabe angeboten") is never cut off.
 */
export const NameOverRole: Story = {
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const subtitle = canvasElement.querySelector(
				'[data-cy="session-header-subtitle"]'
			);
			expect(subtitle).not.toBeNull();
			expect(subtitle?.textContent?.trim()).not.toBe('');
			const title = canvasElement.querySelector(
				'.fittedHeaderTitle--withSubtitle h3'
			);
			expect(title?.textContent?.trim()).not.toBe('');
			// Both lines sit inside the header row.
			const row = canvasElement
				.querySelector('.sessionInfo__headerWrapper')!
				.getBoundingClientRect();
			const sub = subtitle!.getBoundingClientRect();
			expect(sub.bottom).toBeLessThanOrEqual(row.bottom + 0.5);
			const header = canvasElement.querySelector('.sessionInfo')!;
			expect(getComputedStyle(header).position).toBe('relative');
			expect(Number(getComputedStyle(header).zIndex)).toBeGreaterThan(0);
		});
	}
};

/**
 * Frank, 4 Dec 2026: no "Anon" placeholder anywhere. The counsellor reads
 * the advice seeker's username — the User-ID handle — and nothing else, even
 * for a historical guest login (anon_N) that has no display name. Before,
 * that login fell back to "Anfragephase".
 */
const usernameTitleStory = (
	username: string,
	expected: string = username
): Story => ({
	render: () =>
		renderSessionHeader({
			session: buildSingleSession(STATUS_ACTIVE, { username })
		}),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const title = canvasElement.querySelector(
				'.sessionInfo__username h3'
			);
			expect(title?.textContent?.trim()).toBe(expected);
		});
	}
});

export const UsernameIsTheName: Story = usernameTitleStory('robbe_aven_9676');

export const LegacyGuestLoginShowsItself: Story = usernameTitleStory('anon_7');

/** A mail-address login is an account handle: the header names the role. */
export const MailHandleShowsTheRole: Story = usernameTitleStory(
	'kim@example.invalid',
	'Ratsuchende:r'
);

/**
 * Dev check 10 Dec 2026 (#2346): the enquiry card showed a swallow for
 * `swallow_charlie_6032`, the header another animal. The header now draws
 * the animal the session username names, as the list card does.
 */
export const AskerAnimalMatchesListCard: Story = {
	render: () =>
		renderSessionHeader({
			session: buildSingleSession(STATUS_ENQUIRY, {
				username: 'swallow_charlie_6032'
			}),
			members: [{ userId: ASKER_MATRIX_ID, name: 'swallow_charlie_6032' }]
		}),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const asker = canvasElement.querySelector(
				`[data-cy="participant-avatar"][data-user-id="${ASKER_MATRIX_ID}"] [data-avatar-id]`
			);
			expect(asker?.getAttribute('data-avatar-id')).toBe('swallow');
		});
	}
};

/**
 * #2346, the advice seeker's own view: their session can come without a
 * `user` block. The header then names their animal from their own
 * username, as their profile does, not from a hash of the Matrix id.
 */
export const AskerOwnAnimalWithoutSessionUser: Story = {
	render: () =>
		renderSessionHeader({
			session: {
				...buildSingleSession(STATUS_ACTIVE),
				user: undefined
			},
			members: [
				{ userId: ASKER_MATRIX_ID, name: 'swallow_charlie_6032' }
			],
			userData: {
				...storyAskerUserData,
				userName: 'swallow_charlie_6032'
			}
		}),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			const asker = canvasElement.querySelector(
				`[data-cy="participant-avatar"][data-user-id="${ASKER_MATRIX_ID}"] [data-avatar-id]`
			);
			expect(asker?.getAttribute('data-avatar-id')).toBe('swallow');
		});
	}
};

/**
 * Frank, 2 Dec 2026: the counsellor's name + role block opens the
 * Ratsuchendenprofil, like the menu row: a real link, reachable by keyboard,
 * with a hover tint and a focus ring inside its box — the header never moves.
 */
export const NameOpensAskerProfile: Story = {
	name: 'Counsellor — name and role open the Ratsuchendenprofil',
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement, userEvent }) => {
		const link = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLAnchorElement>(
				'[data-cy="session-header-asker-profile"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await expect(link.getAttribute('href')).toMatch(/\/userProfile/);
		// Label in name: the visible name leads, then what a click does.
		const title = link.querySelector('h3')!.textContent!.trim();
		await expect(link.getAttribute('aria-label')!.startsWith(title)).toBe(
			true
		);
		await expect(link.getAttribute('aria-label')).toMatch(
			/Ratsuchendenprofil öffnen|Open advice seeker profile/
		);
		const before = link.getBoundingClientRect();
		await userEvent.hover(link);
		link.focus();
		await expect(link).toHaveFocus();
		const after = link.getBoundingClientRect();
		await expect(after.width).toBe(before.width);
		await expect(after.height).toBe(before.height);
	}
};

/**
 * Frank 17.11.2026: on desktop the assigned counsellor's "+" opens a menu —
 * "Supervisor verwalten" (a colleague watches along, the case stays) and
 * "Beratung übergeben" (the case moves to a colleague). On the phone the "+"
 * opens the supervisor dialog directly (see PhonePlusOpensSupervisorDialog).
 */
export const PlusMenuSupervisionOrHandover: Story = {
	globals: { viewport: { value: 'desktop1366', isRotated: false } },
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		const plus = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.chatroomMainInteractionIcon__add--interactive'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		await expect(plus).toHaveAttribute('aria-haspopup', 'menu');
		await userEvent.click(plus);
		const menu = await within(document.body).findByRole('menu');
		await expect(within(menu).getAllByRole('menuitem')).toHaveLength(2);
		await expect(plus).toHaveAttribute('aria-expanded', 'true');
	}
};

/**
 * Frank, 2 Dec 2026: the phone's ⋮ menu has no "Supervisor verwalten" row
 * any more — the header's "+" is the one way in. On the phone it opens the
 * supervisor dialog directly (no handover menu there).
 */
export const PhonePlusOpensSupervisorDialog: Story = {
	name: 'Phone — "+" opens the supervisor dialog',
	globals: phone390Globals,
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		const plus = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.chatroomMainInteractionIcon__add--interactive'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		await expect(plus).toBeEnabled();
		await userEvent.click(plus);
		const dialog = await within(document.body).findByRole('dialog');
		await expect(dialog).toHaveTextContent(
			/Supervision verwalten|Manage supervision/i
		);
	}
};

/** Review: with the menu open, presses outside it reach the page. A second
 *  press on "+" hits the "+" itself (browser hit-testing), closes the menu and
 *  leaves focus on the "+"; a press beside the menu hits the backdrop. */
export const PlusMenuSecondPressOnPlus: Story = {
	globals: { viewport: { value: 'desktop1366', isRotated: false } },
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		const plus = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLButtonElement>(
				'.chatroomMainInteractionIcon__add--interactive'
			);
			expect(button).not.toBeNull();
			return button!;
		});
		const hitAt = (el: Element) => {
			const box = el.getBoundingClientRect();
			return document.elementFromPoint(
				box.left + box.width / 2,
				box.top + box.height / 2
			);
		};
		await userEvent.click(plus);
		const menu = await within(document.body).findByRole('menu');
		await waitFor(() =>
			expect(menu.contains(document.activeElement)).toBe(true)
		);
		await expect(plus.contains(hitAt(plus))).toBe(true);
		await userEvent.click(hitAt(plus) as HTMLElement);
		await waitFor(() =>
			expect(within(document.body).queryByRole('menu')).toBeNull()
		);
		await expect(plus).toHaveAttribute('aria-expanded', 'false');
		await expect(document.activeElement).toBe(plus);

		await userEvent.click(plus);
		const reopened = await within(document.body).findByRole('menu');
		const box = reopened.getBoundingClientRect();
		const beside = document.elementFromPoint(
			Math.min(box.right + 40, window.innerWidth - 4),
			box.bottom - 4
		);
		await expect(beside).not.toBeNull();
		await expect(beside!.closest('.MuiPopover-root')).toBeNull();
	}
};

/** Review: with menu effects off there is no backdrop. A press on a plain,
 *  non-focusable spot outside the menu still closes it. */
export const PlusMenuOutsidePressWithoutEffects: Story = {
	globals: { viewport: { value: 'desktop1366', isRotated: false } },
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => {
		saveMenuEffects(false, CONSULTANT_ID);
		try {
			const plus = await waitFor(() => {
				const button = canvasElement.querySelector<HTMLButtonElement>(
					'.chatroomMainInteractionIcon__add--interactive'
				);
				expect(button).not.toBeNull();
				return button!;
			});
			await userEvent.click(plus);
			await within(document.body).findByRole('menu');
			await expect(
				document.querySelector('.orisoMenuBackdrop')
			).toBeNull();
			const spot = document.elementFromPoint(
				window.innerWidth - 4,
				window.innerHeight - 4
			) as HTMLElement;
			await expect(spot.closest('[role="menu"]')).toBeNull();
			await expect(
				spot.closest('button, a, input, [tabindex]')
			).toBeNull();
			await userEvent.click(spot);
			await waitFor(() =>
				expect(within(document.body).queryByRole('menu')).toBeNull()
			);
			await expect(plus).toHaveAttribute('aria-expanded', 'false');
		} finally {
			saveMenuEffects(true, CONSULTANT_ID);
		}
	}
};

/* The topic tag under the title is small text on a tinted fill: it must reach
   4.5:1 for every Träger, also a light one (#1499, Träger 2 = #b4ddee). */
const expectLegibleTopicTag = async (canvasElement: HTMLElement) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelectorAll('.sessionInfo__metaInfo__content')
				.length
		).toBeGreaterThan(0)
	);
	// The topic is the shared <TopicTag> (global --oriso-topic-tag-* tokens).
	await expect(
		canvasElement.querySelectorAll(
			'.sessionInfo__metaInfo__content.topicTag'
		).length
	).toBeGreaterThan(0);
	for (const tag of Array.from(
		canvasElement.querySelectorAll(
			'.sessionInfo__metaInfo__content.topicTag'
		)
	)) {
		await expect(
			wcagContrast(getComputedStyle(tag).color, effectiveBackground(tag))
		).toBeGreaterThanOrEqual(4.5);
	}
};

export const TopicTagLegible: Story = {
	name: 'Active conversation — topic tag reaches 4.5:1',
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => expectLegibleTopicTag(canvasElement)
};

export const TopicTagLegibleLightBrandColour: Story = {
	name: 'Active conversation — topic tag reaches 4.5:1 with a light Träger colour',
	parameters: { orisoSeed: '#b4ddee' },
	render: () => renderSessionHeader(mockActiveConversation()),
	play: async ({ canvasElement }) => expectLegibleTopicTag(canvasElement)
};

/**
 * T4 / Figma 1320:38281: the room's participants as the avatar row —
 * animal for the advice seeker, monograms for the counsellors, 28 px step,
 * latest activity first, hover / focus shows the display name (#1209: the
 * asker's anonymous id, identical to the title).
 */
export const ActiveConversationParticipants: Story = {
	name: 'Active conversation — participant avatar row (T4)',
	render: () => renderSessionHeader(mockActiveConversationWithParticipants()),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		let avatars: NodeListOf<HTMLElement>;
		await waitFor(() => {
			avatars = canvasElement.querySelectorAll<HTMLElement>(
				'[data-cy="participant-avatar"]'
			);
			expect(avatars).toHaveLength(3);
		});
		// Latest activity first: the supervisor wrote last.
		await expect(avatars![0].getAttribute('data-user-id')).toBe(
			'@bettina.b:matrix.storybook.test'
		);
		// Current Avatar Group master 7608:40689: 48 px avatars,
		// 24 px step; the group still starts 8 px inside the type pill
		// and the title text follows 6 px after the group.
		const first = avatars![0].getBoundingClientRect();
		const second = avatars![1].getBoundingClientRect();
		await expect(Math.round(first.width)).toBe(48);
		await expect(Math.round(first.height)).toBe(48);
		await expect(Math.round(second.left - first.left)).toBe(24);
		const pill = canvasElement
			.querySelector('.chatroomMainInteractionIcon')!
			.getBoundingClientRect();
		const stackElement = canvasElement.querySelector(
			'[data-cy="session-header-participants"]'
		)!;
		// The outer white ring and keyboard-focus ring must clear the type pill.
		await expect(getComputedStyle(stackElement).overflow).toBe('visible');
		const stack = stackElement.getBoundingClientRect();
		await expect(Math.round(pill.right - stack.left)).toBe(8);
		const title = canvasElement
			.querySelector('.sessionInfo__username h3')!
			.getBoundingClientRect();
		await expect(Math.round(title.left - stack.right)).toBe(6);
		// Hover shows the name; the asker's tooltip is exactly what the
		// header title shows (#1209: one identity, list = header = tooltip).
		const headerTitle =
			canvasElement.querySelector('h3')?.textContent ?? '';
		await expect(headerTitle.length).toBeGreaterThan(0);
		const askerAvatar = canvasElement.querySelector<HTMLElement>(
			`[data-user-id="${ASKER_MATRIX_ID}"]`
		)!;
		await userEvent.hover(askerAvatar);
		await waitFor(() =>
			expect(
				canvas.getByText(headerTitle, {
					selector: '[data-cy="participant-tooltip"]'
				})
			).toBeVisible()
		);
		// … and it is not clipped by the header row (T4 self-check).
		const tip = canvas.getByText(headerTitle, {
			selector: '[data-cy="participant-tooltip"]'
		});
		const tipRect = tip.getBoundingClientRect();
		const rowRect = canvasElement
			.querySelector('.sessionInfo__username')!
			.getBoundingClientRect();
		await expect(tipRect.top).toBeGreaterThan(rowRect.bottom - 1);
		// No clipping ancestor cuts off the hoverable tooltip.
		let ancestor = tip.parentElement;
		while (ancestor && ancestor !== canvasElement) {
			if (getComputedStyle(ancestor).overflow !== 'visible') {
				const box = ancestor.getBoundingClientRect();
				await expect(tipRect.top).toBeGreaterThanOrEqual(box.top);
				await expect(tipRect.bottom).toBeLessThanOrEqual(box.bottom);
			}
			ancestor = ancestor.parentElement;
		}
		// T3/T43: the hairline sits at 12 + 2 + 40 + 10 = 64 px from the
		// header top (Frank, 2 Dec 2026: the row 4 px up, 10 px air under the
		// avatars); the row's box (incl. the 1 px hairline) ends at 65.
		const header = canvasElement.querySelector('.sessionInfo')!;
		const row = canvasElement.querySelector('.sessionInfo__headerWrapper')!;
		await expect(
			Math.round(
				row.getBoundingClientRect().bottom -
					header.getBoundingClientRect().top
			)
		).toBe(65);
		await expectTitleClearOfActions(canvasElement);
		await expectHeaderBottomAlignment(canvasElement);
	}
};

/** Beyond three participants the tail folds into a "+N" badge (Frank, 1 Dec 2026). */
export const ActiveConversationManyParticipants: Story = {
	name: 'Active conversation — six participants, "+3"',
	render: () => renderSessionHeader(mockActiveConversationManyParticipants()),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
			).toHaveLength(3);
			expect(
				canvasElement.querySelector('[data-cy="participant-overflow"]')
					?.textContent
			).toBe('+3');
		});
		// The "+3" badge overhangs the last face but never reaches the title.
		const chip = canvasElement
			.querySelector('[data-cy="participant-overflow"]')!
			.getBoundingClientRect();
		const title = canvasElement
			.querySelector('.sessionInfo__username h3')!
			.getBoundingClientRect();
		await expect(chip.right).toBeLessThanOrEqual(title.left + 0.5);
		await expectTitleClearOfActions(canvasElement);
	}
};

/**
 * Phone (390 px): back button, type pill and the inline call buttons take
 * 236 of the 358 px row before any avatar, so the stack is capped at one
 * avatar + a compact "+N" and the title keeps ≥ 40 % of the width it shares
 * with the stack — and still ends before the actions. Whether the call
 * buttons move into the kebab on the phone is Frank's call (stage v3 review).
 */
export const ActiveConversationManyParticipantsPhone: Story = {
	name: 'Active conversation — six participants on the phone (faces that fit + "+N")',
	globals: phone390Globals,
	render: () => renderSessionHeader(mockActiveConversationManyParticipants()),
	play: async ({ canvasElement }) => {
		// Frank, 1 Dec 2026: at least one face, the "+N" badge right next to
		// it, and more faces wherever the name can spare the room.
		await waitFor(() => {
			const faces = canvasElement.querySelectorAll(
				'[data-cy="participant-avatar"]'
			).length;
			expect(faces).toBeGreaterThanOrEqual(1);
			expect(faces).toBeLessThanOrEqual(3);
			expect(
				canvasElement.querySelector('[data-cy="participant-overflow"]')
					?.textContent
			).toBe(`+${6 - faces}`);
		});
		const lastFace = [
			...canvasElement.querySelectorAll('[data-cy="participant-avatar"]')
		]
			.at(-1)!
			.getBoundingClientRect();
		const badge = canvasElement
			.querySelector('[data-cy="participant-overflow"]')!
			.getBoundingClientRect();
		// The badge sits on the last face, not somewhere else in the row.
		await expect(badge.left).toBeLessThan(lastFace.right);
		await expect(badge.right).toBeGreaterThan(lastFace.right);
		const { titleRect } = await expectTitleClearOfActions(canvasElement);
		const stackElement = canvasElement.querySelector(
			'[data-cy="session-header-participants"]'
		)!;
		// The outer white ring and keyboard-focus ring must clear the type pill.
		await expect(getComputedStyle(stackElement).overflow).toBe('visible');
		const stack = stackElement.getBoundingClientRect();
		await expect(
			titleRect.width / (titleRect.width + stack.width)
		).toBeGreaterThanOrEqual(0.4);
	}
};

/**
 * Waiting room (empty enquiry) with the add button.
 * Expected (Figma #430): add button on the LEFT + clock glyph on the RIGHT.
 * `showAddButton` opts this enquiry state into showing the "+".
 */
export const WaitingRoomWithAdd: Story = {
	render: () => renderSessionHeader(mockWaitingRoomWithAdd(), true),
	play: async ({ canvasElement }) => {
		await expectAddButtonLeftOfType(canvasElement);
		expect(
			canvasElement.querySelector('.chatroomMainInteractionIcon--waiting')
		).toBeTruthy();
	}
};

/**
 * Inquiry (non-empty enquiry) with the add button.
 * Expected (Figma #430): add button on the LEFT + red "C" glyph on the RIGHT.
 * `showAddButton` opts this enquiry state into showing the "+".
 */
export const InquiryWithAdd: Story = {
	render: () => renderSessionHeader(mockInquiryWithAdd(), true),
	play: async ({ canvasElement }) => {
		await expectAddButtonLeftOfType(canvasElement);
		expect(
			canvasElement.querySelector('.chatroomMainInteractionIcon--inquiry')
		).toBeTruthy();
	}
};

/**
 * Waiting room (empty enquiry), no add button.
 * Expected (Figma): clock glyph, no add button. Matches.
 */
export const WaitingRoom: Story = {
	render: () => renderSessionHeader(mockWaitingRoom())
};

/**
 * Inquiry (non-empty enquiry), no add button.
 * Expected (Figma): red "C" glyph, no add button. Matches.
 */
export const Inquiry: Story = {
	render: () => renderSessionHeader(mockInquiry())
};

/* ------------------------------------------------------------------ *
 * FE#1115 — request stage: "searching for a counsellor"
 * ------------------------------------------------------------------ */

/** FE#1115: exactly one magnet, inside the capsule, whose beam fades only outside it. */
const expectMagnetSearchesFromInsideTheCapsule = async (
	canvasElement: HTMLElement
) => {
	const magnet = await waitFor(() => {
		const element = canvasElement.querySelector<HTMLElement>(
			'.consultantSearchLoader'
		);
		expect(element).toBeTruthy();
		return element!;
	});
	const capsule = canvasElement.querySelector<HTMLElement>(
		'.chatroomMainInteractionIcon'
	)!;

	// 1. One magnet, and it is inside the capsule.
	await expect(
		canvasElement.querySelectorAll('.consultantSearchLoader')
	).toHaveLength(1);
	await expect(capsule.contains(magnet)).toBe(true);
	await expect(
		canvasElement.querySelector(
			'.chatroomMainInteractionIcon__typeGenerated'
		)
	).toBeNull();
	await expect(
		capsule.classList.contains('chatroomMainInteractionIcon--searching')
	).toBe(true);

	// 2. Nothing clips the beam, from the magnet up to the header itself.
	let ancestor: HTMLElement | null = magnet;
	while (ancestor && !ancestor.classList.contains('sessionInfo')) {
		await expect(getComputedStyle(ancestor).overflow).toBe('visible');
		ancestor = ancestor.parentElement;
	}

	// 3. Opaque when crossing the capsule's edge, spent well outside it. The pulse is
	//    one-shot, so start it here and step frozen animations through it.
	const sweep = magnet.querySelector<HTMLElement>(
		'.consultantSearchLoader__sweep'
	)!;
	const beam = magnet.querySelector<HTMLElement>(
		'.consultantSearchLoader__beam'
	)!;
	magnet.classList.add('consultantSearchLoader--pulsing');
	sweep.getAnimations().forEach((animation) => animation.pause());
	const capsuleBox = capsule.getBoundingClientRect();
	const flight = Number(
		beam.getAnimations()[0]!.effect!.getTiming().duration
	);
	const at = (fraction: number) => {
		beam.getAnimations().forEach((animation) => {
			animation.pause();
			animation.currentTime = flight * fraction;
		});
		return {
			box: beam.getBoundingClientRect(),
			opacity: Number.parseFloat(getComputedStyle(beam).opacity)
		};
	};
	const crossing = at(0.6);
	await expect(crossing.box.right).toBeGreaterThan(capsuleBox.right);
	await expect(crossing.opacity).toBeGreaterThan(0.8);
	const spent = at(1);
	await expect(spent.box.right).toBeGreaterThan(crossing.box.right);
	await expect(spent.opacity).toBeLessThan(0.1);

	// 4. Between pulses the magnet is still: no permanent spin in the header.
	magnet.classList.remove('consultantSearchLoader--pulsing');
	await expect(getComputedStyle(beam).animationName).toBe('none');
	await expect(getComputedStyle(sweep).animationName).toBe('none');

	return { magnet, capsule, capsuleBox };
};

/** The advice seeker's request stage at 1440 px: one magnet, beam fading outside the capsule. */
export const RequestStageSearching: Story = {
	name: 'Request stage — searching for a counsellor (FE#1115)',
	globals: desktop1440Globals,
	render: () => renderSessionHeader(mockRequestStageSearching()),
	play: async ({ canvasElement }) => {
		await expectMagnetSearchesFromInsideTheCapsule(canvasElement);
		// The glyph is decoration; screen readers get the state as text.
		await expect(
			within(canvasElement).getByRole('status')
		).toHaveTextContent('Wir suchen eine Beratung für Sie.');
	}
};

/** The same stage on a tablet (834 px). */
export const RequestStageSearchingTablet: Story = {
	name: 'Request stage — searching, tablet 834 px (FE#1115)',
	globals: tablet834Globals,
	render: () => renderSessionHeader(mockRequestStageSearching()),
	play: async ({ canvasElement }) => {
		await expectMagnetSearchesFromInsideTheCapsule(canvasElement);
	}
};

/** The same stage on the phone (390 px), where no row clip may cut the beam. */
export const RequestStageSearchingPhone: Story = {
	name: 'Request stage — searching, phone 390 px (FE#1115)',
	globals: phone390Globals,
	render: () => renderSessionHeader(mockRequestStageSearching()),
	play: async ({ canvasElement }) => {
		await expectMagnetSearchesFromInsideTheCapsule(canvasElement);
	}
};

/** Only an enquiry is searched for (#1418): an empty one keeps its waiting clock and avatar stack. */
export const RequestStageEmptyEnquiry: Story = {
	name: 'Request stage — own empty enquiry: no magnet, stack stays (FE#1115)',
	globals: desktop1440Globals,
	render: () => renderSessionHeader(mockAskerEmptyEnquiry()),
	play: async ({ canvasElement }) => {
		const capsule = await waitFor(() => {
			const element = canvasElement.querySelector<HTMLElement>(
				'.chatroomMainInteractionIcon'
			);
			expect(element).toBeTruthy();
			return element!;
		});
		await expect(
			capsule.classList.contains('chatroomMainInteractionIcon--waiting')
		).toBe(true);
		await expect(
			capsule.classList.contains('chatroomMainInteractionIcon--searching')
		).toBe(false);
		await expect(
			canvasElement.querySelector('.consultantSearchLoader')
		).toBeNull();
		await expect(
			within(canvasElement).queryByText(/Wir suchen eine Beratung/)
		).toBeNull();
		await expect(
			canvasElement.querySelector(
				'[data-cy="session-header-participants"]'
			)
		).toBeTruthy();
	}
};

/** Once a counsellor accepts, the search stops and the participant stack returns. */
export const RequestStageAccepted: Story = {
	name: 'Request stage — counsellor accepted (FE#1115)',
	globals: desktop1440Globals,
	render: () => renderSessionHeader(mockRequestStageAccepted()),
	play: async ({ canvasElement }) => {
		await waitFor(() => {
			expect(
				canvasElement.querySelector('[data-cy="participant-avatar"]')
			).toBeTruthy();
		});
		// The still enquiry glyph may stay; only the searching state must go.
		await expect(
			canvasElement.querySelector(
				'.chatroomMainInteractionIcon--searching'
			)
		).toBeNull();
		await expect(
			canvasElement.querySelector('.consultantSearchLoader--animated')
		).toBeNull();
	}
};

/* ------------------------------------------------------------------ *
 * Group header ⋮ menu (#1760): one menu for every role, no text button
 * ------------------------------------------------------------------ */

const groupMenuAgency = [{ id: 101, name: 'Beratungsstelle Mitte' }];
const storyAskerData = {
	...storyUserData,
	userId: 'asker-group-1',
	userName: 'ruhiges-yak-kim',
	displayName: 'ruhiges Yak Kim',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT],
	userRoles: ['USER']
};
const groupMenuPreset = (active = true, subscribed = true) => ({
	session: buildGroupSession({
		active,
		assignedAgencies: groupMenuAgency,
		repetitive: true,
		subscribed
	}),
	members: makeMembers(4)
});
const desktop1366Globals = { viewport: { value: 'desktop1366' } };
const desktop1920Globals = { viewport: { value: 'desktop1920' } };

/** Opens the visible ⋮ trigger and returns the menu panel. */
const openGroupMenu = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	await expect(
		canvas.queryByRole('link', { name: 'Informationen & Einstellungen' })
	).toBeNull();
	const trigger = canvas
		.getAllByRole('button', { name: 'Weitere Funktionen' })
		.find((button) => button.getClientRects().length > 0);
	await expect(trigger).toBeDefined();
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	trigger!.focus();
	await userEvent.keyboard('{Enter}');
	await waitFor(() =>
		expect(trigger).toHaveAttribute('aria-expanded', 'true')
	);
	const menu = document.getElementById('flyout')!;
	await waitFor(() => expect(menu).toBeVisible());
	return { menu: within(menu), trigger: trigger! };
};

/* Variant A (Frank, 2 Dec 2026): Datenschutz and Impressum are the menu's
   footer line of text links, no group to open first. */
const expectSharedEntries = async (menu: ReturnType<typeof within>) => {
	await expect(
		menu.getByText('Beratungsstelle: Beratungsstelle Mitte')
	).toBeVisible();
	await expect(
		menu.getByRole('link', { name: /Informationen & Einstellungen/ })
	).toBeVisible();
	await expect(
		menu.getByRole('button', { name: /Datenschutz/ })
	).toBeVisible();
	await expect(menu.getByRole('button', { name: /Impressum/ })).toBeVisible();
};

export const GroupMenuClosed1366: Story = {
	name: 'Group menu · closed, no text button (1366)',
	globals: desktop1366Globals,
	render: () => renderGroupHeader(groupMenuPreset()),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole('link', {
				name: 'Informationen & Einstellungen'
			})
		).toBeNull();
		const trigger = canvas
			.getAllByRole('button', { name: 'Weitere Funktionen' })
			.find((button) => button.getClientRects().length > 0);
		await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	}
};

export const GroupMenuCounsellor1366: Story = {
	name: 'Group menu · counsellor, running (1366)',
	globals: desktop1366Globals,
	render: () => renderGroupHeader(groupMenuPreset()),
	play: async ({ canvasElement }) => {
		const { menu, trigger } = await openGroupMenu(canvasElement);
		await expectSharedEntries(menu);
		await expect(menu.getByText('Chat beenden')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(trigger).toHaveAttribute('aria-expanded', 'false')
		);
	}
};

/** Before the start the owner also edits the settings; "end chat" is not offered. */
export const GroupMenuCounsellorWaitingRoom1920: Story = {
	name: 'Group menu · counsellor, waiting room (1920)',
	globals: desktop1920Globals,
	render: () => renderGroupHeader(groupMenuPreset(false)),
	play: async ({ canvasElement }) => {
		const { menu } = await openGroupMenu(canvasElement);
		await expectSharedEntries(menu);
		await expect(
			menu.getByRole('link', { name: /Chat-Einstellungen/ })
		).toBeVisible();
		await expect(menu.queryByText('Chat beenden')).toBeNull();
	}
};

/** An advice seeker gets agency, Chat-Info and legal texts, no moderator actions. */
export const GroupMenuAsker1366: Story = {
	name: 'Group menu · advice seeker (1366)',
	globals: desktop1366Globals,
	render: () => renderGroupHeader(groupMenuPreset(), false, storyAskerData),
	play: async ({ canvasElement }) => {
		const { menu } = await openGroupMenu(canvasElement);
		await expectSharedEntries(menu);
		await expect(menu.queryByText('Chat beenden')).toBeNull();
		await expect(menu.queryByText('Chat-Einstellungen')).toBeNull();
	}
};

export const GroupMenuAsker390: Story = {
	name: 'Group menu · advice seeker (390)',
	globals: phone390Globals,
	render: () => renderGroupHeader(groupMenuPreset(), false, storyAskerData),
	play: async ({ canvasElement }) => {
		const { menu } = await openGroupMenu(canvasElement);
		await expectSharedEntries(menu);
		await expect(menu.queryByText('Chat beenden')).toBeNull();
	}
};

export const GroupMenuCounsellor375: Story = {
	name: 'Group menu · counsellor, waiting room (375)',
	globals: phone375Globals,
	render: () => renderGroupHeader(groupMenuPreset(false)),
	play: async ({ canvasElement }) => {
		const { menu } = await openGroupMenu(canvasElement);
		await expectSharedEntries(menu);
		await expect(
			menu.getByRole('link', { name: /Chat-Einstellungen/ })
		).toBeVisible();
	}
};

/** Not joined yet: the schedule entry is offered; the dialog leaves out the members. */
const expectScheduleEntryForGuest: Story['play'] = async ({
	canvasElement
}) => {
	const { menu } = await openGroupMenu(canvasElement);
	await expectSharedEntries(menu);
	await expect(menu.queryByText('Chat beenden')).toBeNull();
	await expect(menu.queryByText('Chat verlassen')).toBeNull();
	await expect(menu.queryByText('Chat-Einstellungen')).toBeNull();
};

export const GroupMenuAskerNotJoined1366: Story = {
	name: 'Group menu · advice seeker, not joined yet (1366)',
	globals: desktop1366Globals,
	render: () =>
		renderGroupHeader(groupMenuPreset(false, false), false, storyAskerData),
	play: expectScheduleEntryForGuest
};

export const GroupMenuAskerNotJoined390: Story = {
	name: 'Group menu · advice seeker, not joined yet (390)',
	globals: phone390Globals,
	render: () =>
		renderGroupHeader(groupMenuPreset(false, false), false, storyAskerData),
	play: expectScheduleEntryForGuest
};

/** A banned advice seeker keeps agency and legal texts but gets no Chat-Info. */
const expectNoChatInfoWhenBanned: Story['play'] = async ({ canvasElement }) => {
	const { menu } = await openGroupMenu(canvasElement);
	await expect(
		menu.getByText('Beratungsstelle: Beratungsstelle Mitte')
	).toBeVisible();
	await expect(
		menu.getByRole('button', { name: /Datenschutz/ })
	).toBeVisible();
	await expect(
		menu.queryByRole('link', { name: /Informationen & Einstellungen/ })
	).toBeNull();
};

export const GroupMenuAskerBanned1366: Story = {
	name: 'Group menu · banned advice seeker, no Chat-Info (1366)',
	globals: desktop1366Globals,
	render: () =>
		renderGroupHeader(groupMenuPreset(), false, storyAskerData, [
			storyAskerData.userName
		]),
	play: expectNoChatInfoWhenBanned
};

export const GroupMenuAskerBanned390: Story = {
	name: 'Group menu · banned advice seeker, no Chat-Info (390)',
	globals: phone390Globals,
	render: () =>
		renderGroupHeader(groupMenuPreset(), false, storyAskerData, [
			storyAskerData.userName
		]),
	play: expectNoChatInfoWhenBanned
};

/* ------------------------------------------------------------------ *
 * ADR-021 timeline prototype: the room's next appointment, directly below
 * the header divider. Not mounted in the real headers until the prototype
 * is accepted (PR 4 of #1884).
 * ------------------------------------------------------------------ */

const nextOneToOne: FutureEntry = {
	key: 'booking-7001',
	kind: 'one-to-one',
	sessionId: 4401,
	title: 'ruhiges Yak Kim',
	topic: 'Familienberatung',
	start: new Date('2026-10-29T16:00:00'),
	modality: 'video',
	canDuplicate: false
};

const nextGroupDate: FutureEntry = {
	key: 'occ-9001-0',
	kind: 'group',
	title: 'Elternrunde',
	topic: 'Familienberatung',
	start: new Date('2026-11-04T18:00:00'),
	modality: 'chat',
	canDuplicate: true,
	canConfigure: true
};

const withNextAppointment = (header: React.ReactNode, entry: FutureEntry) => (
	<>
		{header}
		<div style={headerShell} data-cy="story-next-appointment">
			<RoomNextAppointment entry={entry} role="counsellor" />
		</div>
	</>
);

const expectAppointmentMenu =
	(label: string, items: string[], hiddenItems: string[] = []) =>
	async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		const bar = await waitFor(() => {
			// The header's own slot may render a bar too: this is the prototype's.
			const found = canvasElement.querySelector<HTMLElement>(
				'[data-cy="story-next-appointment"] [data-cy="room-next-appointment"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		// FE#2494: a pennant (30px) whose accessible name carries the date.
		const main = within(bar).getByRole('button', {
			name: new RegExp(label)
		});
		await expect(Math.round(main.getBoundingClientRect().height)).toBe(30);
		// Inside the room the whole pennant opens the appointment menu.
		await userEvent.click(main);
		const menu = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				'[data-cy="timeline-entry-menu"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		for (const item of items)
			await expect(within(menu).getByText(item)).toBeVisible();
		for (const item of hiddenItems)
			await expect(within(menu).queryByText(item)).toBeNull();
		await userEvent.keyboard('{Escape}');
	};

export const NextAppointmentOneToOne: Story = {
	name: 'Next appointment below the header — 1:1 (timeline prototype)',
	render: () =>
		withNextAppointment(
			renderSessionHeader(mockActiveConversation()),
			nextOneToOne
		),
	play: expectAppointmentMenu('Do 29. Okt 16:00', [
		'Termin verschieben',
		'Termin absagen'
	])
};

export const NextAppointmentGroup: Story = {
	name: 'Next appointment below the header — group (timeline prototype)',
	render: () =>
		withNextAppointment(
			renderGroupHeader(mockGroupSessionSmall()),
			nextGroupDate
		),
	play: expectAppointmentMenu('Mi 4. Nov 18:00', [
		'Termin absagen',
		'Als Einzeltermin duplizieren',
		'Gruppe konfigurieren'
	])
};

export const NextAppointmentGroupCoModerator: Story = {
	name: 'Next appointment below the header — co-moderator',
	render: () =>
		withNextAppointment(renderGroupHeader(mockGroupSessionSmall()), {
			...nextGroupDate,
			canModerate: true,
			canConfigure: false
		}),
	play: expectAppointmentMenu(
		'Mi 4. Nov 18:00',
		['Termin absagen', 'Als Einzeltermin duplizieren'],
		['Gruppe konfigurieren']
	)
};

/* ------------------------------------------------------------------ *
 * FE#1960: the real 1:1 header with its real appointment slot. The row
 * under the header shows only an existing appointment (ADR-021 §5);
 * "Termin anlegen" is a row of the ⋮ menu.
 * ------------------------------------------------------------------ */

/* Built at render time, relative to now: a fixed date stops being
   "upcoming" once it passes and turns this story red for every PR. */
const HOUR_MS = 60 * 60 * 1000;
const makeStoryAppointment = () => {
	const start = Date.now() + 2 * HOUR_MS;
	return {
		id: '6f1c1a70-0000-4000-8000-000000000001',
		sessionId: 4401,
		startTime: new Date(start).toISOString(),
		endTime: new Date(start + HOUR_MS).toISOString(),
		status: 'SCHEDULED',
		counterpart: { username: 'ruhiges_yak_kim' }
	};
};

const installAppointmentFetch = (items: unknown[], summary?: unknown) => {
	const previous = window.fetch;
	window.fetch = async (input, init) => {
		const url =
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.href
					: input.url;
		const path = url.split('?')[0];
		if (summary && path.endsWith('/sessions/4401/appointments/summary'))
			return jsonResponse(summary);
		if (path.endsWith('/sessions/4401/appointments'))
			return jsonResponse(items);
		return previous(input, init);
	};
	return () => {
		window.fetch = previous;
	};
};

const HeaderWithAppointments = ({
	items,
	calendar = [],
	userData
}: {
	items: unknown[];
	/** FE#2494: the own calendar, e.g. an appointment with the supervisor. */
	calendar?: unknown[];
	/** The viewer; the counsellor by default. */
	userData?: typeof storyUserData;
}) => {
	// Installed during render: the slot fetches from a child effect.
	const [restore] = React.useState(() => {
		storyCalendarEntries = calendar;
		return installAppointmentFetch(items);
	});
	React.useEffect(() => restore, [restore]);
	return renderSessionHeader({ ...mockActiveConversation(), userData });
};

/* FE#2494 review: an anonymous guest of a conversation appointment. */
const storyAnonymousUserData = {
	...storyAskerUserData,
	userName: 'gast-4401',
	displayName: 'Gast 4401',
	grantedAuthorities: [AUTHORITIES.ANONYMOUS_DEFAULT],
	userRoles: ['ANONYMOUS']
} as any;

const openMenuAndFindCreate = async (canvasElement: HTMLElement) => {
	const trigger = await waitFor(() => {
		const found = Array.from(
			canvasElement.querySelectorAll<HTMLButtonElement>(
				'button.sessionMenu__icon'
			)
		).find((button) => button.getClientRects().length > 0);
		expect(found).toBeDefined();
		return found!;
	});
	await userEvent.click(trigger);
	const row = await waitFor(() => {
		const found = document.querySelector<HTMLElement>(
			'[data-cy="session-menu-create-appointment"]'
		);
		expect(found).not.toBeNull();
		return found!;
	});
	return row;
};

/** No appointment: the header looks as before #2011; ⋮ offers "Termin anlegen". */
export const OneToOneAppointmentCreateInMenu: Story = {
	name: '1:1 appointment — none yet, create in ⋮ menu (FE#1960)',
	render: () => <HeaderWithAppointments items={[]} />,
	play: async ({ canvasElement }) => {
		const row = await openMenuAndFindCreate(canvasElement);
		// The menu fades in: wait for it rather than read it mid-transition.
		await waitFor(() => expect(row).toBeVisible());
		await expect(
			canvasElement.querySelector('[data-cy="room-next-appointment"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector(
				'[data-cy="create-conversation-appointment"]'
			)
		).toBeNull();
	}
};

/**
 * FE#2494: ⋮ → "Termin anlegen" opens the appointment module as a popup over
 * the chat room (the shared invitation dialog, variant `appointment`).
 */
export const OneToOneAppointmentCreatePopup: Story = {
	name: '1:1 appointment — ⋮ "Termin anlegen" opens the popup (FE#2494)',
	render: () => <HeaderWithAppointments items={[]} />,
	play: async ({ canvasElement }) => {
		const row = await openMenuAndFindCreate(canvasElement);
		await waitFor(() => expect(row).toBeVisible());
		await userEvent.click(row);
		const dialog = await within(document.body).findByRole('dialog');
		// The dialog fades in: wait until it is shown, not only mounted.
		await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
	}
};

/** One appointment: the row shows only that appointment, no create button. */
export const OneToOneAppointmentUpcoming: Story = {
	name: '1:1 appointment — upcoming, no create button beside it (FE#1960)',
	render: () => <HeaderWithAppointments items={[makeStoryAppointment()]} />,
	play: async ({ canvasElement }) => {
		const bar = await waitFor(() => {
			const found = canvasElement.querySelector(
				'[data-cy="room-next-appointment"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		// FE#2494: one pennant, hanging in the topic's row of the header.
		await expect(bar.querySelectorAll('.appointmentPennant')).toHaveLength(
			1
		);
		await expect(bar.closest('.sessionInfo__metaInfo')).not.toBeNull();
	}
};

/**
 * FE#2494 review: the anonymous advice seeker keeps the appointment pennant
 * now that it hangs in the topic's row, which registered users only get
 * with the agency line and topic.
 */
export const OneToOneAppointmentAnonymousGuest: Story = {
	name: '1:1 appointment — anonymous advice seeker sees the pennant (FE#2494)',
	render: () => (
		<HeaderWithAppointments
			items={[makeStoryAppointment()]}
			userData={storyAnonymousUserData}
		/>
	),
	play: async ({ canvasElement }) => {
		const bar = await waitFor(
			() => {
				const found = canvasElement.querySelector(
					'[data-cy="room-next-appointment"]'
				);
				expect(found).not.toBeNull();
				return found!;
			},
			{ timeout: 5000 }
		);
		await expect(bar.querySelectorAll('.appointmentPennant')).toHaveLength(
			1
		);
	}
};

/* FE#2494: the appointment with the supervisor, from the own calendar. */
const makeSupervisorAppointment = () => {
	const start = Date.now() + 2 * 24 * HOUR_MS;
	return {
		id: 'colleague-88',
		type: 'APPOINTMENT',
		start: new Date(start).toISOString(),
		end: new Date(start + 0.75 * HOUR_MS).toISOString(),
		ownerId: CONSULTANT_ID,
		kind: 'PHONE',
		colleagueId: storySessionSupervisors[0].supervisorConsultantId,
		colleagueName: 'Bettina B.',
		colleagueStatus: 'CONFIRMED',
		chatId: 9901,
		matrixRoomId: '!internal-9901:oriso.invalid'
	};
};

/**
 * Two appointments: with the advice seeker and with the supervisor. Two
 * pennants hang beside the topic; an icon says who each is with.
 */
export const OneToOneAppointmentWithSupervisor: Story = {
	name: '1:1 appointment — advice seeker and supervisor: two pennants (FE#2494)',
	globals: desktop1440Globals,
	render: () => (
		<HeaderWithAppointments
			items={[makeStoryAppointment()]}
			calendar={[makeSupervisorAppointment()]}
		/>
	),
	play: async ({ canvasElement }) => {
		const pennants = await waitFor(() => {
			const found = canvasElement.querySelectorAll(
				'.sessionInfo__metaInfo .appointmentPennant'
			);
			expect(found).toHaveLength(2);
			return found;
		});
		await expect(pennants[1]).toHaveAccessibleName(/Supervision/);
		await userEvent.click(pennants[1]);
		const menu = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(
				'[data-cy="timeline-entry-menu"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await expect(within(menu).getByText('Termin absagen')).toBeVisible();
		await expect(
			within(menu).getByText('Im Kalender öffnen')
		).toBeVisible();
		await userEvent.keyboard('{Escape}');
	}
};

// 200 % comes from `globals.textSize` (root font-size, like the app).
const inNarrowPaneAt200 = (header: React.ReactNode) => (
	<div style={{ maxInlineSize: 320 }}>{header}</div>
);

const expectWholeHeaderText = async (canvasElement: HTMLElement) => {
	const header = await within(canvasElement).findByRole('heading', {
		level: 3
	});
	const panel = header.closest('.sessionInfo')!;
	const bounds = panel.getBoundingClientRect();
	for (const label of [
		header,
		...panel.querySelectorAll('.sessionInfo__metaInfo__content')
	]) {
		const range = document.createRange();
		range.selectNodeContents(label);
		const text = range.getBoundingClientRect();
		await expect(text.left).toBeGreaterThanOrEqual(bounds.left - 0.5);
		await expect(text.right).toBeLessThanOrEqual(bounds.right + 0.5);
		await expect(getComputedStyle(label).textOverflow).toBe('clip');
	}
};

export const SingleRoomHeaderAt200InNarrowPane: Story = {
	name: 'Conversation details at 200% in a narrow pane',
	globals: {
		viewport: { value: 'phone320' },
		scheme: 'dark',
		contrast: 'high',
		textSize: '200'
	},
	render: () =>
		inNarrowPaneAt200(
			renderSessionHeader(mockActiveConversationWithParticipants())
		),
	play: async ({ canvasElement }) => {
		const heading = await within(canvasElement).findByRole('heading', {
			level: 3
		});
		const panel = heading.closest('.sessionInfo')!;
		const bounds = panel.getBoundingClientRect();
		for (const label of [
			heading,
			...panel.querySelectorAll('.sessionInfo__metaInfo__content')
		]) {
			const rect = label.getBoundingClientRect();
			const style = getComputedStyle(label);
			await expect(label.getAttribute('title')).toBeTruthy();
			await expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 0.5);
			await expect(rect.right).toBeLessThanOrEqual(bounds.right + 0.5);
			await expect(style.whiteSpace).toBe('nowrap');
			await expect(style.textOverflow).toBe('ellipsis');
			const singleLine = [
				style.lineHeight,
				style.paddingBlockStart,
				style.paddingBlockEnd,
				style.borderBlockStartWidth,
				style.borderBlockEndWidth
			].reduce((sum, value) => sum + (parseFloat(value) || 0), 0);
			await expect(rect.height).toBeLessThanOrEqual(singleLine + 2);
		}
		await expectTitleClearOfActions(canvasElement);
	}
};

export const GroupRoomHeaderAt200InNarrowPane: Story = {
	name: 'Group heading at 200% in a narrow pane',
	globals: {
		viewport: { value: 'tablet820' },
		scheme: 'dark',
		contrast: 'high',
		textSize: '200'
	},
	render: () => inNarrowPaneAt200(renderGroupHeader(mockGroupSessionSmall())),
	play: async ({ canvasElement }) => expectWholeHeaderText(canvasElement)
};

/** A longer room name in the real group header; the wrapper models a resizable chat pane. */
export const LongRoomTitleInResizablePane: Story = {
	name: 'Long room title in a resizable pane',
	globals: desktop1440Globals,
	render: () => {
		const preset = mockGroupSessionSmall();
		preset.session.item.topic = 'Fallbesprechung Schulden · Team Moabit';
		return (
			<div
				data-testid="title-fit-pane"
				style={{ width: 1100, maxWidth: '100%' }}
			>
				{renderGroupHeader(preset)}
			</div>
		);
	},
	play: async ({ canvasElement }) => {
		const pane = canvasElement.querySelector<HTMLElement>(
			'[data-testid="title-fit-pane"]'
		)!;
		const title = canvasElement.querySelector<HTMLElement>(
			'[data-cy="group-header-topic"]'
		)!;
		const text = title.querySelector<HTMLElement>(
			'.fittedHeaderTitle__text'
		)!;
		const fontSize = () =>
			Number.parseFloat(getComputedStyle(text).fontSize);
		const expectSpaceBeforeCalls = () => {
			const calls = canvasElement.querySelector<HTMLElement>(
				'[data-cy="session-header-video-call-buttons"]'
			)!;
			expect(
				calls.getBoundingClientRect().left -
					title.getBoundingClientRect().right
			).toBeGreaterThanOrEqual(7.5);
		};
		if (window.innerWidth < 900) {
			pane.style.width = '660px';
			await waitFor(() => expect(text.style.fontSize).not.toBe(''));
			expect(fontSize()).toBeGreaterThanOrEqual(16);
			expect(fontSize()).toBeLessThanOrEqual(18);
			expect(title.title).toBe(title.textContent);
			expectSpaceBeforeCalls();
			return;
		}
		pane.style.maxWidth = 'none';
		(pane.firstElementChild as HTMLElement).style.maxWidth = 'none';
		pane.style.width = '1400px';
		await waitFor(() => expect(fontSize()).toBe(22));
		pane.style.width = '780px';
		await waitFor(() => {
			expect(fontSize()).toBeLessThan(22);
			expect(fontSize()).toBeGreaterThan(16);
			expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth + 1);
			expectSpaceBeforeCalls();
		});
		pane.style.width = '550px';
		await waitFor(() => {
			expect(fontSize()).toBe(16);
			expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
			expect(getComputedStyle(text).textOverflow).toBe('ellipsis');
		});
		await expect(title.textContent).toBe(
			'Fallbesprechung Schulden · Team Moabit'
		);
		await expect(title.getAttribute('title')).toBe(title.textContent);
		pane.style.width = '1400px';
		await waitFor(() => expect(fontSize()).toBe(22));
		pane.style.width = '660px';
		pane.style.maxWidth = '100%';
		(pane.firstElementChild as HTMLElement).style.maxWidth = '';
	}
};

/** The 1:1 title uses the same fitting behavior and retains the complete accessible name. */
export const LongPersonTitle: Story = {
	render: () => {
		const preset = mockActiveConversationWithParticipants();
		if (preset.session.user) {
			preset.session.user.displayName =
				'Eine sehr lange Gesprächsbezeichnung zur Familienberatung';
		}
		return renderSessionHeader(preset);
	},
	play: async ({ canvasElement }) => {
		const heading = canvasElement.querySelector<HTMLElement>(
			'.sessionInfo__username h3'
		)!;
		const visible = heading.querySelector<HTMLElement>(
			'.fittedHeaderTitle__text'
		)!;
		await waitFor(() => expect(visible.style.fontSize).not.toBe(''));
		expect(
			Number.parseFloat(getComputedStyle(visible).fontSize)
		).toBeGreaterThanOrEqual(16);
		expect(heading.title).toBe(heading.textContent);
	}
};

const headerAddons: AvailableAddon[] = [
	{
		name: 'digisucht-tools',
		version: '1.0.0',
		entry: '/service/addons/digisucht-tools/ui/index.js',
		apiBase: '/service/addons/digisucht-tools/api',
		apps: [
			{
				id: 'tools',
				title: { de: 'Tools', en: 'Tools' },
				slots: ['consultant.session'],
				badge: 1
			},
			{
				id: 'documentation',
				title: { de: 'Dokumentation', en: 'Documentation' },
				slots: ['consultant.session'],
				badge: 2
			}
		]
	}
];

const WithHeaderAddons = ({ children }: { children: React.ReactNode }) => {
	React.useState(() => {
		storyAddons = headerAddons;
		return null;
	});
	React.useEffect(
		() => () => {
			storyAddons = [];
		},
		[]
	);
	useAddonRegistryLoader(storyUserData.userId);
	return <>{children}</>;
};

const renderHeaderWithAddons = () => (
	<WithHeaderAddons>
		{renderSessionHeader(mockActiveConversationWithParticipants())}
	</WithHeaderAddons>
);

const visibleHeaderParts = (canvasElement: HTMLElement) =>
	[
		'[data-cy="session-header-participants"]',
		'.sessionInfo__username h3',
		'.sessionInfo__headerWrapper > .sessionMenu__wrapper'
	]
		.map((selector) => canvasElement.querySelector<HTMLElement>(selector))
		.filter((part): part is HTMLElement => part !== null)
		.map((part) => part.getBoundingClientRect())
		.filter((rect) => rect.width > 0);

const overlaps = (a: DOMRect, b: DOMRect) =>
	a.left < b.right - 0.5 &&
	b.left < a.right - 0.5 &&
	a.top < b.bottom - 0.5 &&
	b.top < a.bottom - 0.5;

/** Desktop: the counsellor's add-on apps are buttons in the header row. */
export const AddonActionsInHeader: Story = {
	globals: desktop1440Globals,
	render: renderHeaderWithAddons,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByRole('button', { name: /Dokumentation/ })
		).toBeVisible();
		await expect(
			canvasElement.querySelector('[data-cy="session-menu-badge"]')
		).toBeNull();
	}
};

/**
 * Phone: the add-on apps leave the header row for ⋮, which sums their badges;
 * each row names its title and count and opens the app like the button.
 */
export const AddonActionsInMenuPhone: Story = {
	globals: phone390Globals,
	render: renderHeaderWithAddons,
	play: async ({ canvasElement }) => {
		const menuButton = canvasElement.querySelector<HTMLElement>('#iconV')!;
		await waitFor(() =>
			expect(menuButton.getAttribute('aria-label')).toMatch(
				/Dokumentation/
			)
		);
		await expect(canvasElement.querySelector('.addonActions')).toBeNull();
		await expect(
			menuButton.querySelector('[data-cy="session-menu-badge"]')
		).toHaveTextContent('3');
		const parts = visibleHeaderParts(canvasElement);
		parts.forEach((part, index) =>
			parts
				.slice(index + 1)
				.forEach((other) => expect(overlaps(part, other)).toBe(false))
		);
		await userEvent.click(menuButton);
		const body = within(document.body);
		const entry = await body.findByRole('button', {
			name: /^Dokumentation/
		});
		await expect(entry).toHaveAttribute(
			'data-addon-action',
			'digisucht-tools/documentation'
		);
		await waitFor(() =>
			expect(within(entry).getByRole('img', { name: /2/ })).toBeVisible()
		);
	}
};

/* ADR-042 §5 (UserService#1880): the conversation's appointment history. */
const inTwoDays = (hour: number) => {
	const date = new Date();
	date.setDate(date.getDate() + 2);
	date.setHours(hour, 0, 0, 0);
	return date.toISOString();
};

/** Answers this conversation's appointment reads; everything else passes. */
const AppointmentHistoryFetch = ({
	children
}: {
	children: React.ReactNode;
}) => {
	const [restore] = React.useState(() =>
		installAppointmentFetch(
			[
				{
					id: '6f1c1a70-0000-4000-8000-0000000000aa',
					sessionId: 4401,
					startTime: inTwoDays(16),
					endTime: inTwoDays(17),
					status: 'SCHEDULED',
					kind: 'VIDEO'
				}
			],
			{ lastAppointmentDate: '2026-11-30', appointmentCount: 3 }
		)
	);
	React.useEffect(() => restore, [restore]);
	return <>{children}</>;
};

/**
 * "Letzter Termin am <Datum> · <n> Termine" beside the topic and the next
 * appointment. The meta row never pushes past the header: the line wraps
 * instead of being cut.
 */
const expectHistoryInsideHeader = async (canvasElement: HTMLElement) => {
	const line = await waitFor(() => {
		const found = canvasElement.querySelector<HTMLElement>(
			'[data-cy="conversation-appointment-history"]'
		);
		expect(found).not.toBeNull();
		return found!;
	});
	await expect(line.textContent).toBe(
		'Letzter Termin am 30.11.2026 · 3 Termine'
	);
	// Shown (on the phone too, beside the pennant), whole and inside the
	// header: it wraps rather than overflows or cuts the count.
	const box = line.getBoundingClientRect();
	await expect(box.width).toBeGreaterThan(0);
	await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth);
	const header = canvasElement
		.querySelector('.sessionInfo')!
		.getBoundingClientRect();
	await expect(box.right).toBeLessThanOrEqual(header.right + 0.5);
	await expect(box.bottom).toBeLessThanOrEqual(header.bottom + 0.5);
};

const renderWithAppointmentHistory = () => (
	<AppointmentHistoryFetch>
		{renderSessionHeader(mockActiveConversation())}
	</AppointmentHistoryFetch>
);

export const AppointmentHistoryPhone: Story = {
	name: '1:1 header with appointment history — phone',
	globals: phone375Globals,
	render: renderWithAppointmentHistory,
	play: async ({ canvasElement }) => expectHistoryInsideHeader(canvasElement)
};

export const AppointmentHistoryTablet: Story = {
	name: '1:1 header with appointment history — tablet',
	globals: tablet820Globals,
	render: renderWithAppointmentHistory,
	play: async ({ canvasElement }) => expectHistoryInsideHeader(canvasElement)
};
