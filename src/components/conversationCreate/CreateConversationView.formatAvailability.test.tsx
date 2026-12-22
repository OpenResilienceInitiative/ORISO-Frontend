// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { useSession } from '../../hooks/useSession';
import { apiGetAgenciesByIds } from '../../api/apiGetAgenciesByIds';
import { loadInternalChatColleagues } from './internal/loadInternalChatColleagues';
import { UserDataContext, SessionsDataContext } from '../../globalState';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import { apiCreateGroupChat } from '../../api/apiGroupChatSettings';
import { apiGetTenantAgenciesTopics } from '../../api/apiGetTenantAgenciesTopics';
import {
	CalendarCircle,
	CreateConversationView
} from './CreateConversationView';
import { conversationAgency } from '../../test/fixtures/conversationPolicyFixtures';
import {
	resetCounsellorAgencyFormatsForTests,
	useCounsellorAgencyFormats
} from '../../hooks/useCounsellorAgencyFormats';

// react-i18next: identity translator so we can assert on keys.
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

// The globalState barrel pulls lottie-web (crashes in jsdom): stub the parts
// the flow reads. Contexts are created inside the factory (hoisted) and read
// back through the mocked module below.
// The tenant is what this suite varies: the settings of the Träger the
// counsellor actually belongs to.
const tenantState = vi.hoisted(() => ({
	settings: { featureGroupChatV2Enabled: true, activeLanguages: ['de'] } as
		| Record<string, unknown>
		| undefined
}));

vi.mock('../../globalState', async () => {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const react = require('react');
	// The real user-data context: the agency-settings hook reads it through
	// its direct module path, so the flow and the hook must share it.
	const { UserDataContext } = await vi.importActual<any>(
		'../../globalState/context/UserDataContext'
	);
	const tenant = {
		get settings() {
			return tenantState.settings;
		},
		// These tests pick colleagues from the Träger's directory; the scope
		// itself is covered in CreateConversationView.internalSubset.test.tsx.
		internalGroupChat: { recipientScope: { value: 'TENANT' } }
	};
	return {
		UserDataContext,
		NotificationsContext: react.createContext(null),
		SessionsDataContext: react.createContext({ dispatch: () => {} }),
		UPDATE_SESSIONS: 'UPDATE_SESSIONS',
		useTenant: () => tenant,
		useTenantState: () => ({ tenant, isLoading: false })
	};
});

vi.mock('../app/navigationHandler', () => ({
	desktopView: vi.fn(),
	mobileDetailView: vi.fn(),
	mobileListView: vi.fn()
}));
vi.mock('../../hooks/useResponsive', () => ({
	useResponsive: () => ({ fromL: true })
}));
vi.mock('../../hooks/useSession', () => ({ useSession: vi.fn() }));
vi.mock('./internal/loadInternalChatColleagues', () => ({
	loadInternalChatColleagues: vi.fn().mockResolvedValue([])
}));
vi.mock('../../resources/img/icons/group-chat-avatar.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/illustrations/Team.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
// The counsellor's Beratungsstellen and their effective settings (#1440).
vi.mock('../../api/apiGetAgenciesByIds', () => ({
	apiGetAgenciesByIds: vi.fn()
}));
vi.mock('../../api/apiGetTenantAgenciesTopics', () => ({
	apiGetTenantAgenciesTopics: vi.fn().mockResolvedValue([])
}));
vi.mock('../../api/apiGroupChatSettings', () => ({
	apiCreateGroupChat: vi.fn(),
	apiUpdateGroupChat: vi.fn()
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: vi.fn()
}));

// Vitest has no SVGR transform, so `ReactComponent` named imports resolve to
// undefined and break rendering. Stub the SVGs used in the edit render path.
vi.mock('../../resources/img/icons/arrow-left.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/persons.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/illustrations/active-createGroup.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/keyboard_arrow_down.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/plus-mui.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/stack-vertical.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/category-search.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/diversity-2.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/self-help-group.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/internal-conversation.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/calendar.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/clock.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/reload.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/language_outline.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/keyboard_arrow_up.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/check.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));
vi.mock('../../resources/img/icons/close.svg', () => ({
	ReactComponent: () => null,
	default: () => null
}));

// Route params are controllable per test: edit route carries
// /:groupId/:sessionId, the create route carries none.
const routerState = vi.hoisted(() => ({
	params: { groupId: 'group-1', sessionId: '77' } as Record<string, string>,
	locationState: null as unknown
}));
vi.mock('react-router-dom', async () => {
	const actual = await vi.importActual<any>('react-router-dom');
	return {
		...actual,
		useNavigate: () => vi.fn(),
		useLocation: () => ({ state: routerState.locationState }),
		useParams: () => routerState.params
	};
});

const CIRCLE_CARD = 'groupChat.circle.title';
const INTERNAL_CARD = 'groupChat.internal.title';

const CounsellorAgencyFormatsProbe = () => {
	useCounsellorAgencyFormats();
	return null;
};

const renderCreateFlow = (
	agencies: { id: number; name: string; topicIds?: number[] }[] = [
		{ id: 5, name: 'Agency Five' }
	],
	view = <CreateConversationView />
) =>
	render(
		<MemoryRouter>
			<UserDataContext.Provider
				value={{
					userData: {
						userId: 'me',
						agencies
					}
				}}
			>
				<SessionsDataContext.Provider value={{ dispatch: vi.fn() }}>
					{view}
				</SessionsDataContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);

describe('CreateConversationView – formats the Träger has switched off', () => {
	afterEach(() => {
		cleanup();
		resetCounsellorAgencyFormatsForTests();
		vi.clearAllMocks();
	});

	beforeEach(() => {
		// Create route: no params. Edit mode is a different flow.
		routerState.params = {};
		vi.mocked(useSession).mockReturnValue({
			session: null,
			reload: vi.fn(),
			read: vi.fn(),
			ready: true
		} as any);
		// A confirmed legacy agency without settings inherits tenant hard caps.
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			{ ...conversationAgency(5), settings: null }
		]);
	});

	it.each(['success', 'failure'] as const)(
		'keeps the calendar dialog open during creation and handles %s',
		async (outcome) => {
			tenantState.settings = {
				featureGroupChatV2Enabled: true,
				activeLanguages: ['de']
			};
			vi.mocked(apiGetTenantAgenciesTopics).mockResolvedValueOnce([
				{ id: 5, name: 'Peer support' }
			]);
			const request =
				Promise.withResolvers<
					Awaited<ReturnType<typeof apiCreateGroupChat>>
				>();
			vi.mocked(apiCreateGroupChat).mockReturnValueOnce(request.promise);
			const close = vi.fn();
			renderCreateFlow(
				undefined,
				<CalendarCircle
					agencies={[{ id: 5, settings: null }]}
					draft={{
						names: [],
						slot: {
							start: new Date(2099, 0, 5, 14),
							end: new Date(2099, 0, 5, 15)
						}
					}}
					close={close}
				/>
			);
			// The only topic is set, and both cards show at once: no "Weiter".
			expect(
				await screen.findByRole('button', { name: 'Peer support' })
			).toBeTruthy();
			expect(
				screen.queryByRole('button', { name: 'app.next' })
			).toBeNull();
			fireEvent.click(
				screen.getByRole('button', {
					name: 'groupChat.circle.createLabel'
				})
			);
			expect(apiCreateGroupChat).toHaveBeenCalledOnce();
			fireEvent.click(screen.getByRole('button', { name: 'app.close' }));
			expect(close).not.toHaveBeenCalled();
			if (outcome === 'success') {
				const matrixRoomId = '!circle:example.test';
				vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValueOnce({
					sessions: [
						{
							chat: {
								id: 17,
								inviteToken: 'test-token',
								matrixRoomId
							}
						}
					]
				});
				request.resolve({ matrixRoomId });
				const share = await screen.findByRole('dialog', {
					name: /groupChat.shareDialog.title/
				});
				fireEvent.click(
					within(share).getByRole('button', {
						name: 'groupChat.shareDialog.done'
					})
				);
			} else {
				request.reject(new Error('create unavailable'));
				await screen.findByRole('alert');
				fireEvent.click(
					screen.getByRole('button', { name: 'app.close' })
				);
			}
			expect(close).toHaveBeenCalledOnce();
		}
	);

	it('offers both cards when the Träger has group chats enabled', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			activeLanguages: ['de']
		};

		renderCreateFlow();

		expect(await screen.findByText(CIRCLE_CARD)).toBeTruthy();
		expect(screen.getByText(INTERNAL_CARD)).toBeTruthy();
	});

	// Tenant 14 on dev: featureGroupChatV2Enabled is false. The card must not
	// be reachable at all — offering it and letting the backend answer 403 on
	// submit is what this whole change is about.
	it('shows no card at all when the Träger has group chats disabled', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: false,
			activeLanguages: ['de']
		};

		renderCreateFlow();

		await waitFor(() => expect(screen.queryByText(CIRCLE_CARD)).toBeNull());
		expect(screen.queryByText(INTERNAL_CARD)).toBeNull();
	});

	it('hides only the Gesprächskreis when self-help groups are switched off', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			featureSelfHelpGroupsEnabled: false,
			activeLanguages: ['de']
		};

		renderCreateFlow();

		expect(await screen.findByText(INTERNAL_CARD)).toBeTruthy();
		expect(screen.queryByText(CIRCLE_CARD)).toBeNull();
	});

	it('hides only the internal conversation when it is switched off', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			featureInternalGroupChatEnabled: false,
			activeLanguages: ['de']
		};

		renderCreateFlow();

		expect(await screen.findByText(CIRCLE_CARD)).toBeTruthy();
		expect(screen.queryByText(INTERNAL_CARD)).toBeNull();
	});

	// FE#2545: with the circle as the only format the picker, and with it
	// the topic choice of screen 1, is skipped. The settings must offer the
	// topic then, or "Erstellen" can never become ready.
	it('offers the topic in the settings when the circle is the only format', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			featureInternalGroupChatEnabled: false,
			featureDirectInviteChatEnabled: false,
			featureDirectInviteAudioEnabled: false,
			featureDirectInviteVideoEnabled: false,
			activeLanguages: ['de']
		};

		renderCreateFlow();

		expect(
			await screen.findByText('groupChat.circle.createLabel')
		).toBeTruthy();
		expect(
			screen.getByRole('button', { name: 'groupChat.circle.topicLabel' })
		).toBeTruthy();
	});
	// FE#2744 *6: several advice seekers picked in the calendar's phone
	// search open the Gesprächskreis with their names as a hint.
	it('opens the Gesprächskreis with the names from the calendar search', async () => {
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			activeLanguages: ['de']
		};
		routerState.locationState = {
			circlePreset: { names: ['mutige_eule', 'ruhiges_yak'] }
		};

		try {
			renderCreateFlow();

			expect(
				await screen.findByText('groupChat.circle.createLabel')
			).toBeTruthy();
			expect(
				screen.getByTestId('circle-preset-note').textContent
			).toContain('groupChat.format.fromCalendarCircle');
		} finally {
			routerState.locationState = null;
		}
	});
});

describe('CreateConversationView – formats the Beratungsstelle has switched off', () => {
	afterEach(() => {
		cleanup();
		resetCounsellorAgencyFormatsForTests();
		vi.clearAllMocks();
	});

	beforeEach(() => {
		routerState.params = {};
		tenantState.settings = {
			featureGroupChatV2Enabled: true,
			activeLanguages: ['de']
		};
		vi.mocked(useSession).mockReturnValue({
			session: null,
			reload: vi.fn(),
			read: vi.fn(),
			ready: true
		} as any);
	});

	const agencyResponse = (
		id: number,
		settings: Record<string, boolean | null>
	) => ({ id, name: `Agency ${id}`, settings }) as any;

	it('offers only the internal conversation when the agency switched circles off', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(5, {
				featureGroupChatV2Enabled: true,
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: false
			})
		]);

		renderCreateFlow();

		expect(await screen.findByText(INTERNAL_CARD)).toBeTruthy();
		expect(screen.queryByText(CIRCLE_CARD)).toBeNull();
		expect(apiGetAgenciesByIds).toHaveBeenCalledWith([5]);
	});

	it('offers no format when the agency switched both off', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(5, {
				featureGroupChatV2Enabled: true,
				featureInternalGroupChatEnabled: false,
				featureSelfHelpGroupsEnabled: false
			})
		]);

		renderCreateFlow();

		await waitFor(() => expect(apiGetAgenciesByIds).toHaveBeenCalled());
		await waitFor(() =>
			expect(screen.queryByText(INTERNAL_CARD)).toBeNull()
		);
		expect(screen.queryByText(CIRCLE_CARD)).toBeNull();
	});

	it('keeps every format while the agency values are still null', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(5, {
				featureGroupChatV2Enabled: null,
				featureInternalGroupChatEnabled: null,
				featureSelfHelpGroupsEnabled: null
			})
		]);

		renderCreateFlow();

		expect(await screen.findByText(CIRCLE_CARD)).toBeTruthy();
		expect(screen.getByText(INTERNAL_CARD)).toBeTruthy();
	});

	it('offers no format when agency authority is unavailable', async () => {
		vi.mocked(apiGetAgenciesByIds).mockRejectedValue(new Error('boom'));

		renderCreateFlow();

		await waitFor(() => expect(apiGetAgenciesByIds).toHaveBeenCalled());
		expect(screen.queryByText(CIRCLE_CARD)).toBeNull();
		expect(screen.queryByText(INTERNAL_CARD)).toBeNull();
	});

	it('filters circle topics by its own agency independently of internal chat', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(1, { featureSelfHelpGroupsEnabled: false }),
			agencyResponse(2, { featureInternalGroupChatEnabled: false }),
			agencyResponse(3, { featureInternalGroupChatEnabled: false })
		]);
		vi.mocked(apiGetTenantAgenciesTopics).mockResolvedValueOnce([
			{ id: 1, name: 'Family' },
			{ id: 2, name: 'School' }
		]);
		renderCreateFlow([
			{ id: 1, name: 'Internal' },
			{ id: 2, name: 'East', topicIds: [1] },
			{ id: 3, name: 'West', topicIds: [2] }
		]);
		const topic = await screen.findByRole('button', {
			name: 'groupChat.circle.topicLabel'
		});
		expect((topic as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.create.agencySelect.label'
			})
		);
		expect(screen.queryByRole('option', { name: 'Internal' })).toBeNull();
		fireEvent.click(await screen.findByRole('option', { name: 'East' }));
		fireEvent.click(topic);
		expect(screen.queryByRole('option', { name: 'School' })).toBeNull();
		fireEvent.click(await screen.findByRole('option', { name: 'Family' }));
		fireEvent.click(screen.getByRole('button', { name: 'East' }));
		fireEvent.click(await screen.findByRole('option', { name: 'West' }));
		fireEvent.click(
			screen.getByRole('button', { name: 'groupChat.circle.topicLabel' })
		);
		fireEvent.click(await screen.findByRole('option', { name: 'School' }));
		fireEvent.click(screen.getByRole('button', { name: 'School' }));
		expect(
			await screen.findByText('groupChat.circle.createLabel')
		).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'West' })).toBeNull();
	});

	it('offers a format only for the agencies that allow it', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(1, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: false
			}),
			agencyResponse(2, {
				featureInternalGroupChatEnabled: false,
				featureSelfHelpGroupsEnabled: true
			}),
			agencyResponse(3, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: true
			})
		]);

		renderCreateFlow([
			{ id: 1, name: 'Agency One' },
			{ id: 2, name: 'Agency Two' },
			{ id: 3, name: 'Agency Three' }
		]);

		expect(await screen.findByText(CIRCLE_CARD)).toBeTruthy();
		fireEvent.mouseDown(await screen.findByRole('combobox'));
		const options = within(await screen.findByRole('listbox'))
			.getAllByRole('option')
			.map((option) => option.textContent);
		expect(options).toEqual(['Agency One', 'Agency Three']);
	});

	it('preselects the single agency that offers the internal conversation', async () => {
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(1, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: false
			}),
			agencyResponse(2, {
				featureInternalGroupChatEnabled: false,
				featureSelfHelpGroupsEnabled: true
			})
		]);

		renderCreateFlow([
			{ id: 1, name: 'Agency One' },
			{ id: 2, name: 'Agency Two' }
		]);

		expect(await screen.findByText(CIRCLE_CARD)).toBeTruthy();
		expect(screen.getByText(INTERNAL_CARD)).toBeTruthy();
		// No agency choice: Agency One is the only one, and it is already
		// picked — the colleague list loads for it.
		expect(screen.queryByRole('combobox')).toBeNull();
		await waitFor(() =>
			expect(loadInternalChatColleagues).toHaveBeenCalled()
		);
	});

	it('clears selected colleagues when a settings refresh changes the agency', async () => {
		vi.mocked(loadInternalChatColleagues).mockResolvedValue([
			{ consultantId: 'p1', displayName: 'Pat One', agencies: [] }
		]);
		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(1, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: true
			}),
			agencyResponse(2, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: true
			})
		]);

		const { rerender } = render(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{
						userData: {
							userId: 'me',
							agencies: [
								{ id: 1, name: 'Agency One' },
								{ id: 2, name: 'Agency Two' }
							]
						}
					}}
				>
					<SessionsDataContext.Provider value={{ dispatch: vi.fn() }}>
						<CreateConversationView />
					</SessionsDataContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		fireEvent.mouseDown((await screen.findAllByRole('combobox'))[0]);
		fireEvent.click(
			await screen.findByRole('option', { name: 'Agency One' })
		);
		await waitFor(() =>
			expect(loadInternalChatColleagues).toHaveBeenCalled()
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'groupChat.internal.togglePersonList'
			})
		);
		fireEvent.click((await screen.findAllByRole('option'))[0]);
		await screen.findByText('groupChat.internal.personCount');

		vi.mocked(apiGetAgenciesByIds).mockResolvedValue([
			agencyResponse(1, {
				featureInternalGroupChatEnabled: false,
				featureSelfHelpGroupsEnabled: true
			}),
			agencyResponse(2, {
				featureInternalGroupChatEnabled: true,
				featureSelfHelpGroupsEnabled: true
			})
		]);
		rerender(
			<MemoryRouter>
				<UserDataContext.Provider
					value={{
						userData: {
							userId: 'me',
							agencies: [
								{ id: 1, name: 'Agency One' },
								{ id: 2, name: 'Agency Two' }
							]
						}
					}}
				>
					<SessionsDataContext.Provider value={{ dispatch: vi.fn() }}>
						<CreateConversationView />
						<CounsellorAgencyFormatsProbe />
					</SessionsDataContext.Provider>
				</UserDataContext.Provider>
			</MemoryRouter>
		);

		await waitFor(() =>
			expect(
				screen.queryByText('groupChat.internal.personCount')
			).toBeNull()
		);
		expect(screen.getByText('groupChat.internal.addPerson')).toBeTruthy();
	});
});
