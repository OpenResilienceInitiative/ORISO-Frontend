// @vitest-environment oriso-jsdom
/**
 * Case-handover search, seam 1 of FE#1725: the counsellor session list
 * rendered as a whole, HTTP stubbed (sessions, case-handover candidates,
 * agency consultants).
 */
import React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Context as ResponsiveContext } from 'react-responsive';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	E2EEContext,
	NotificationsContext,
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { ListItemInterface, STATUS_ACTIVE } from '../../globalState/interfaces';
import { LegalLinksContext } from '../../globalState/provider/LegalLinksProvider';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { SessionsList } from './SessionsList';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import {
	CaseHandoverPaneSlot,
	CaseHandoverPaneSlotProvider
} from '../caseHandover/CaseHandoverPaneSlot';

const http = vi.hoisted(() => ({
	getList: vi.fn(),
	getAskerList: vi.fn(),
	getCandidates: vi.fn(),
	getAgencyConsultants: vi.fn(),
	getHandoverStatus: vi.fn(),
	getHandoverReasons: vi.fn(),
	requestBatch: vi.fn(),
	withdraw: vi.fn()
}));
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api')>()),
	apiGetConsultantSessionList: http.getList,
	apiGetAskerSessionList: http.getAskerList,
	apiGetCaseHandoverCandidates: http.getCandidates,
	apiGetAgencyConsultantList: http.getAgencyConsultants,
	apiGetCaseHandoverStatus: http.getHandoverStatus,
	apiGetCaseHandoverReasons: http.getHandoverReasons
}));
vi.mock('../../api/apiCaseHandover', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiCaseHandover')>()),
	apiGetCaseHandoverStatus: http.getHandoverStatus,
	apiGetCaseHandoverReasons: http.getHandoverReasons,
	apiRequestCaseHandoverBatchAccess: http.requestBatch,
	apiWithdrawCaseHandoverOffer: http.withdraw
}));
vi.mock('../../api/apiGetAgencyConsultantList', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiGetAgencyConsultantList')
	>()),
	apiGetAgencyConsultantList: http.getAgencyConsultants
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: async () => ({ sessions: [] })
}));
vi.mock('../../api/apiUserDrafts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiUserDrafts')>()),
	apiGetUserDrafts: async () => ({ items: [], page: 0, perPage: 200 })
}));
vi.mock('../../api/apiSetLiveChatAvailability', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiSetLiveChatAvailability')
	>()),
	apiGetLiveChatAvailability: async () => false
}));
vi.mock('../../globalState', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../globalState')>()),
	useTenant: () => ({}),
	useConsultingType: () => ({ registration: { autoSelectPostcode: false } }),
	useTopic: () => null
}));
vi.mock('../../hooks/useE2EE', () => ({
	useE2EE: () => ({ key: null, keyID: null, encrypted: false, ready: true })
}));
vi.mock('lottie-react', () => ({ default: () => null }));
// Counts are appended so a test can read "N selected".
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { count?: number }) =>
			typeof options?.count === 'number' ? `${key}:${options.count}` : key
	})
}));

const SPRINGFIELD = { id: 9, name: 'Springfield centre' };
const SHELBYVILLE = { id: 10, name: 'Shelbyville centre' };

const me = {
	id: 'herb-id',
	consultantId: 'herb-id',
	username: 'herb',
	displayName: 'Herb',
	absent: false,
	absenceMessage: ''
};
const patty = {
	id: 'patty-id',
	consultantId: 'patty-id',
	username: 'patty',
	displayName: 'Patty B.',
	firstName: 'Patricia',
	lastName: 'Bouvier',
	internalName: 'Patricia Bouvier',
	absent: false,
	absenceMessage: ''
};
const marge = {
	id: 'marge-id',
	consultantId: 'marge-id',
	username: 'marge',
	displayName: 'Marge S.',
	absent: false,
	absenceMessage: ''
};

let nextDate = 100;
const makeCase = (
	id: number,
	client: string,
	consultant: typeof me | typeof patty | typeof marge,
	agency: { id: number; name: string } | null,
	postcode: number,
	topic = { id: 3, name: 'Debts' }
): ListItemInterface =>
	({
		consultant,
		user: { username: client, displayName: client, sessionData: {} },
		...(agency ? { agency } : {}),
		session: {
			id,
			conversationType: 'AGENCY_COUNSELLING',
			agencyId: agency?.id ?? SPRINGFIELD.id,
			askerMatrixUserId: `@${client}:example.test`,
			consultingType: 1,
			matrixRoomId: `!case${id}:example.test`,
			status: STATUS_ACTIVE,
			messageDate: nextDate--,
			createDate: '2026-10-08T10:00:00Z',
			messagesRead: true,
			registrationType: 'REGISTERED',
			postcode,
			lastMessage: 'Test message',
			e2eLastMessage: null,
			attachment: null,
			videoCallMessageDTO: null,
			topic
		}
	}) as any;

const ownCases = [
	makeCase(1, 'Own client', me, SPRINGFIELD, 30000, { id: 5, name: 'Family' })
];
const pattyCases = [
	makeCase(11, 'Client eleven', patty, SPRINGFIELD, 10001),
	makeCase(12, 'Client twelve', patty, SPRINGFIELD, 20002),
	makeCase(13, 'Client thirteen', patty, SPRINGFIELD, 10003),
	makeCase(14, 'Client fourteen', patty, SHELBYVILLE, 10004, {
		id: 7,
		name: 'Addiction'
	})
];
const margeCases = [
	makeCase(21, 'Client twentyone', marge, SPRINGFIELD, 40001)
];
const lisa = {
	id: 'lisa-id',
	consultantId: 'lisa-id',
	username: 'lisa',
	displayName: 'Lisa S.',
	absent: false,
	absenceMessage: ''
};
const lisaCases = [
	makeCase(31, 'Client thirtyone', lisa as any, SPRINGFIELD, 50001)
];

/** Server-side text match, roughly as UserService does it. */
const serverCandidates = (query: string) =>
	[...pattyCases, ...margeCases, ...lisaCases].filter((item) =>
		[
			item.user?.username,
			item.consultant?.displayName,
			item.consultant?.username,
			(item.consultant as any)?.internalName,
			String(item.session?.postcode)
		]
			.join(' ')
			.toLowerCase()
			.includes(query.toLowerCase())
	);

const addNotification = vi.fn();

/** Per-case access state as UserService reports it; default: never requested. */
let handoverStatusById: Record<number, string> = {};
const handoverStatusOf = (sessionId: number) => {
	const status = handoverStatusById[sessionId] || 'NOT_REQUESTED';
	return {
		sessionId,
		status,
		canViewContent: status === 'GRANTED',
		requestId: status === 'NOT_REQUESTED' ? undefined : 500 + sessionId,
		clientConsentRequired: false,
		ownershipRevision: 1
	};
};

const herbUserData = {
	userId: 'herb-id',
	userName: 'herb',
	displayName: 'Herb',
	userRoles: ['consultant'],
	grantedAuthorities: ['AUTHORIZATION_CONSULTANT_DEFAULT'],
	agencies: [SPRINGFIELD]
};

const viewportWrapper = (width?: number) =>
	width
		? ({ children }: { children: React.ReactNode }) => (
				<ResponsiveContext.Provider value={{ width }}>
					{children}
				</ResponsiveContext.Provider>
			)
		: undefined;

const renderList = (
	sessions: ListItemInterface[] = ownCases,
	{
		userData = herbUserData,
		path = '/sessions/consultant/sessionView',
		viewportWidth,
		withPane = false
	}: {
		userData?: Record<string, unknown>;
		path?: string;
		/** jsdom has no layout: media queries are answered from this width. */
		viewportWidth?: number;
		/** Mount the detail pane's slot beside the list, as `SessionsZone` does. */
		withPane?: boolean;
	} = {}
) => {
	http.getList.mockResolvedValue({
		sessions,
		total: sessions.length
	});
	http.getAskerList.mockResolvedValue({ sessions });
	const view = render(
		<MemoryRouter initialEntries={[path]}>
			<UserDataContext.Provider value={{ userData } as any}>
				<SessionTypeContext.Provider
					value={{
						type: SESSION_LIST_TYPES.MY_SESSION,
						path
					}}
				>
					<SessionsDataContext.Provider
						value={{
							sessions,
							dispatch: vi.fn(),
							ready: true
						}}
					>
						<E2EEContext.Provider
							value={{
								key: null,
								reloadPrivateKey: () => {},
								isE2eeEnabled: false,
								e2EEReady: true
							}}
						>
							<LegalLinksContext.Provider value={[]}>
								<NotificationsContext.Provider
									value={{ addNotification } as any}
								>
									<CaseHandoverPaneSlotProvider>
										<SessionsList
											defaultLanguage="de"
											sessionTypes={[] as any}
										/>
										{withPane && (
											<div data-testid="detail-pane">
												<CaseHandoverPaneSlot />
											</div>
										)}
									</CaseHandoverPaneSlotProvider>
								</NotificationsContext.Provider>
							</LegalLinksContext.Provider>
						</E2EEContext.Provider>
					</SessionsDataContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>,
		{ wrapper: viewportWrapper(viewportWidth) }
	);
	return view;
};

const ready = async (view: ReturnType<typeof render>) => {
	await waitFor(() =>
		expect(view.container.querySelector('.skeleton')).toBeNull()
	);
	return view;
};

const searchbox = () => screen.getByRole('searchbox');

const type = (value: string) => {
	fireEvent.focus(searchbox());
	fireEvent.change(searchbox(), { target: { value } });
};

const personRows = () =>
	screen
		.queryAllByRole('checkbox')
		.filter((node) =>
			node.getAttribute('data-cy')?.startsWith('session-search-person-')
		);

const personRowsNamed = (name: string) =>
	personRows().filter((row) => row.textContent?.includes(name));

const listItems = (view: ReturnType<typeof render>) =>
	Array.from(
		view.container.querySelectorAll<HTMLElement>(
			'.sessionsList__scrollContainer .sessionsListItem'
		)
	);

const listText = (view: ReturnType<typeof render>) =>
	listItems(view)
		.map((node) => node.textContent)
		.join('\n');

beforeEach(() => {
	nextDate = 100;
	handoverStatusById = {};
	http.getCandidates.mockImplementation(async ({ query }) => ({
		sessions: serverCandidates(query),
		total: 0
	}));
	http.getAgencyConsultants.mockResolvedValue([]);
	http.getHandoverStatus.mockImplementation(async (sessionId: number) =>
		handoverStatusOf(sessionId)
	);
	http.withdraw.mockImplementation(async (sessionId: number) => {
		handoverStatusById = {
			...handoverStatusById,
			[sessionId]: 'WITHDRAWN'
		};
		return handoverStatusOf(sessionId);
	});
	http.getHandoverReasons.mockResolvedValue([
		{
			code: 'ABSENCE',
			label: 'Planned absence',
			clientConsentRequired: false,
			explanationLevel: 'REQUIRED'
		}
	]);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe('case-handover search — people (FE#1725)', () => {
	it('shows a colleague once per counselling centre, not once per case', async () => {
		await ready(renderList());

		type('patty');

		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		const [first, second] = personRowsNamed('Patty B.');
		expect(first.textContent).toContain(SPRINGFIELD.name);
		expect(second.textContent).toContain(SHELBYVILLE.name);
	});

	it('keeps the typed text when a person is picked and lists all of her cases there', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);

		expect((searchbox() as HTMLInputElement).value).toBe('patty');
		await waitFor(() => {
			const text = listText(view);
			expect(text).toContain('Client eleven');
			expect(text).toContain('Client twelve');
			expect(text).toContain('Client thirteen');
		});
		expect(listText(view)).not.toContain('Client fourteen');
		expect(listText(view)).not.toContain('Own client');
	});

	it('combines a postcode with the picked person', async () => {
		const view = await ready(renderList());

		type('1000');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);

		expect((searchbox() as HTMLInputElement).value).toBe('1000');
		await waitFor(() => expect(listText(view)).toContain('Client eleven'));
		expect(listText(view)).toContain('Client thirteen');
		expect(listText(view)).not.toContain('Client twelve');
		expect(listText(view)).not.toContain('Client fourteen');
	});

	it('narrows the picked person by a postcode appended to her name', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => expect(listText(view)).toContain('Client twelve'));

		type('patty 1000');
		await waitFor(() =>
			expect(listText(view)).not.toContain('Client twelve')
		);
		expect(listText(view)).toContain('Client eleven');
		expect(listText(view)).toContain('Client thirteen');
		expect(listText(view)).not.toContain('Client fourteen');
	});

	it('keeps narrowing by text that does not name a picked person', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => expect(listText(view)).toContain('Client eleven'));

		type('pat');
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(listText(view)).toContain('Client eleven');
		expect(listText(view)).toContain('Client thirteen');

		type('thirteen');
		await waitFor(() =>
			expect(listText(view)).not.toContain('Client eleven')
		);
		expect(listText(view)).toContain('Client thirteen');
	});

	it('picks several people one after another and lists the cases of all of them', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		type('marge');
		await waitFor(() =>
			expect(personRowsNamed('Marge S.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Marge S.')[0]);

		expect(
			view.container.querySelectorAll(
				'.sessionsListToolbar__searchInlinePill'
			)
		).toHaveLength(2);
		await waitFor(() => {
			const text = listText(view);
			expect(text).toContain('Client eleven');
			expect(text).toContain('Client thirteen');
			expect(text).toContain('Client twentyone');
		});
	});

	it('keeps the cases of picked people after confirming and after clearing the text', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[1]);
		// Picking a person returns the focus to the field on the next frame.
		await new Promise((resolve) => requestAnimationFrame(resolve));
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.confirm'
			})
		);
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
		await waitFor(() =>
			expect(listText(view)).toContain('Client fourteen')
		);

		fireEvent.change(searchbox(), { target: { value: '' } });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(listText(view)).toContain('Client fourteen');
		expect(listText(view)).not.toContain('Own client');
	});

	it('finds a colleague by her internal name and says which name it is', async () => {
		await ready(renderList());

		type('patricia');

		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		expect(personRowsNamed('Patty B.')[0].textContent).toContain(
			'Patricia Bouvier'
		);
		expect(personRowsNamed('Patty B.')[0].textContent).toContain(
			'sessionList.toolbar.search.internalName'
		);
		expect(personRowsNamed('Patty B.')[0].textContent).toContain(
			'sessionList.toolbar.search.publicName'
		);
	});

	it('loads all cases of an own client, also those beyond the loaded page', async () => {
		const ownSecond = makeCase(2, 'Own client', me, SPRINGFIELD, 30099, {
			id: 5,
			name: 'Family'
		});
		const view = await ready(renderList());
		// The own list pages one case at a time; the second is not loaded.
		http.getList.mockImplementation(async ({ offset = 0 }) => ({
			sessions: [ownCases[0], ownSecond].slice(offset, offset + 1),
			total: 2,
			count: 1,
			offset
		}));
		expect(listText(view)).not.toContain('30099');

		type('own');
		await waitFor(() =>
			expect(personRowsNamed('Own client')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Own client')[0]);

		await waitFor(() => expect(listText(view)).toContain('30099'));
		expect(listText(view)).toContain('30000');
	});

	it("finds an own client's case beyond row 1,000 of the own list", async () => {
		const deepCase = makeCase(2, 'Own client', me, SPRINGFIELD, 30777, {
			id: 5,
			name: 'Family'
		});
		const filler = Array.from({ length: 1040 }, (_, index) =>
			makeCase(
				5000 + index,
				`Other client ${index}`,
				me,
				SPRINGFIELD,
				40000
			)
		);
		const ownList = [ownCases[0], ...filler, deepCase];
		const view = await ready(renderList());
		http.getList.mockImplementation(async ({ offset = 0, count = 15 }) => ({
			sessions: ownList.slice(offset, offset + count),
			total: ownList.length,
			count,
			offset
		}));

		type('own client');
		await waitFor(() =>
			expect(personRowsNamed('Own client')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Own client')[0]);

		await waitFor(() => expect(listText(view)).toContain('30777'));
	});

	it("finds a picked colleague's 1,001st matching case", async () => {
		const deepCase = makeCase(19, 'Client deep', patty, SPRINGFIELD, 19999);
		// 999 clients of Marge also match "patty"; Patty's last case is the
		// 1,001st match.
		const fans = Array.from({ length: 999 }, (_, index) =>
			makeCase(
				6000 + index,
				`patty fan ${index}`,
				marge,
				SPRINGFIELD,
				41000
			)
		);
		const matches = [pattyCases[0], ...fans, deepCase];
		http.getCandidates.mockImplementation(
			async ({ query, offset = 0, count = 50 }) =>
				query === ''
					? { sessions: [pattyCases[0]], total: 1 }
					: query === 'patty'
						? {
								sessions: matches.slice(offset, offset + count),
								total: matches.length
							}
						: { sessions: [], total: 0 }
		);
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);

		await waitFor(() => expect(listText(view)).toContain('Client deep'));
		expect(listText(view)).toContain('Client eleven');
	});

	it('loads all cases of a colleague found through one of them', async () => {
		const view = await ready(renderList());

		type('10001');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.change(searchbox(), { target: { value: '' } });

		await waitFor(() => {
			const text = listText(view);
			expect(text).toContain('Client eleven');
			expect(text).toContain('Client twelve');
			expect(text).toContain('Client thirteen');
		});
		expect(listText(view)).not.toContain('Client fourteen');
	});

	it("loads a colleague's cases beyond the first page of 50", async () => {
		const bulkCases = Array.from({ length: 55 }, (_, index) =>
			makeCase(
				100 + index,
				`Bulk client ${100 + index}`,
				patty,
				SPRINGFIELD,
				60000
			)
		);
		const all = [...pattyCases, ...bulkCases];
		http.getCandidates.mockImplementation(
			async ({ query, offset = 0, count = 15 }) => {
				const found = all.filter((item) =>
					[item.consultant?.username, item.consultant?.displayName]
						.join(' ')
						.toLowerCase()
						.includes(query.toLowerCase())
				);
				return {
					sessions: found.slice(offset, offset + count),
					total: found.length
				};
			}
		);
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);

		await waitFor(() =>
			expect(listText(view)).toContain('Bulk client 154')
		);
		expect(listText(view)).toContain('Client eleven');
	});

	it('uses candidate statuses across pages and only reads legacy rows and positive grants individually', async () => {
		const cases = Array.from({ length: 55 }, (_, offset) => {
			const id = 100 + offset;
			const row = makeCase(
				id,
				`Paged client ${id}`,
				patty,
				SPRINGFIELD,
				60000
			);
			if (id === 101) return row;
			return {
				...row,
				caseHandoverStatus: {
					status:
						id === 100
							? 'PENDING_CLIENT_CONSENT'
							: id === 102
								? 'GRANTED'
								: 'NOT_REQUESTED',
					canViewContent: id === 102,
					hasRequest: id === 100 || id === 102
				}
			};
		});
		handoverStatusById = { 102: 'DENIED' };
		http.getCandidates.mockImplementation(
			async ({ offset = 0, count = 50 }) => ({
				sessions: cases.slice(offset, offset + count),
				total: cases.length
			})
		);
		const view = await ready(renderList());

		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await new Promise((resolve) => requestAnimationFrame(resolve));
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.confirm'
			})
		);

		await waitFor(() => {
			const text = listText(view);
			expect(text).toContain('Paged client 154');
			expect(text).toContain('caseHandover.list.awaitingApproval');
			expect(text).toContain('caseHandover.batch.selectCase');
		});
		// The roster and named selection each need current checks for these two rows.
		expect(
			http.getHandoverStatus.mock.calls.map(([id]) => id).sort()
		).toEqual([101, 101, 102, 102]);
		expect(listText(view)).not.toContain('caseHandover.list.accessGranted');

		await act(async () =>
			messageEventEmitter.emit({ refreshSessionList: true })
		);
		expect(
			http.getHandoverStatus.mock.calls.map(([id]) => id).sort()
		).toEqual([101, 101, 102, 102]);
	});

	it('refreshes the blank roster status with the named result even when the normal list row wins', async () => {
		const row = makeCase(
			12,
			'Normal client twelve',
			patty,
			SPRINGFIELD,
			50000
		);
		let receiveNamed!: (page: {
			sessions: ListItemInterface[];
			total: number;
		}) => void;
		http.getCandidates.mockImplementation(({ query }) => {
			if (query) {
				return new Promise((resolve) => {
					receiveNamed = resolve;
				});
			}
			return Promise.resolve({
				sessions: [
					{
						...row,
						caseHandoverStatus: {
							status: 'NOT_REQUESTED',
							canViewContent: false,
							hasRequest: false
						}
					}
				],
				total: 1
			});
		});
		const view = await ready(renderList([...ownCases, row]));
		await waitFor(() =>
			expect(http.getHandoverStatus).toHaveBeenCalledWith(12)
		);
		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => expect(receiveNamed).toBeTypeOf('function'));
		await act(async () =>
			receiveNamed({
				sessions: [
					{
						...row,
						user: { ...row.user, username: 'Search copy' },
						caseHandoverStatus: {
							status: 'PENDING_CLIENT_CONSENT',
							canViewContent: false,
							hasRequest: true
						}
					}
				],
				total: 1
			})
		);
		expect(listText(view)).toContain('Normal client twelve');
		expect(listText(view)).not.toContain('Search copy');
		expect(listText(view)).toContain('caseHandover.list.awaitingApproval');
		expect(http.getHandoverStatus.mock.calls).toEqual([[12]]);
	});

	it('rechecks a cached ordinary-row grant before showing a deduped search candidate', async () => {
		const row = makeCase(
			12,
			'Previously granted client',
			patty,
			SPRINGFIELD,
			50000
		);
		handoverStatusById = { 12: 'GRANTED' };
		http.getCandidates.mockResolvedValue({
			sessions: [
				{
					...row,
					caseHandoverStatus: {
						status: 'GRANTED',
						canViewContent: true,
						hasRequest: true
					}
				}
			],
			total: 1
		});
		const view = await ready(renderList([...ownCases, row]));
		await waitFor(() =>
			expect(listText(view)).toContain('caseHandover.list.accessGranted')
		);

		let finishStatusRead!: (
			status: ReturnType<typeof handoverStatusOf>
		) => void;
		http.getHandoverStatus.mockReturnValueOnce(
			new Promise((resolve) => {
				finishStatusRead = resolve;
			})
		);
		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() =>
			expect(http.getHandoverStatus.mock.calls).toEqual([[12], [12]])
		);
		expect(listText(view)).not.toContain('caseHandover.list.accessGranted');

		handoverStatusById[12] = 'DENIED';
		await act(async () => finishStatusRead(handoverStatusOf(12)));
		expect(listText(view)).toContain('caseHandover.batch.selectCase');
	});

	it('refreshes a targeted ordinary row outside the search results', async () => {
		const row = makeCase(
			12,
			'Ordinary client twelve',
			patty,
			SPRINGFIELD,
			50000
		);
		handoverStatusById = { 12: 'GRANTED' };
		http.getCandidates.mockResolvedValue({ sessions: [], total: 0 });
		const view = await ready(renderList([...ownCases, row]));
		await waitFor(() =>
			expect(listText(view)).toContain('caseHandover.list.accessGranted')
		);

		handoverStatusById[12] = 'DENIED';
		act(() => messageEventEmitter.emit({ changedSessionId: 12 }));
		await waitFor(() =>
			expect(listText(view)).toContain('caseHandover.list.accessDenied')
		);
		expect(http.getHandoverStatus.mock.calls).toEqual([[12], [12]]);
	});

	it('rechecks a legacy candidate grant when a newer candidate page retains the same row', async () => {
		const row = makeCase(
			12,
			'Legacy client twelve',
			patty,
			SPRINGFIELD,
			50000
		);
		let receiveNamed!: (page: {
			sessions: ListItemInterface[];
			total: number;
		}) => void;
		handoverStatusById = { 12: 'GRANTED' };
		http.getCandidates.mockImplementation(({ query }) =>
			query
				? new Promise((resolve) => {
						receiveNamed = resolve;
					})
				: Promise.resolve({ sessions: [row], total: 1 })
		);
		const view = await ready(renderList());
		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => {
			expect(receiveNamed).toBeTypeOf('function');
			expect(listText(view)).toContain('caseHandover.list.accessGranted');
		});

		let finishStatusRead!: (
			status: ReturnType<typeof handoverStatusOf>
		) => void;
		http.getHandoverStatus.mockReturnValueOnce(
			new Promise((resolve) => {
				finishStatusRead = resolve;
			})
		);
		await act(async () => receiveNamed({ sessions: [row], total: 1 }));
		await waitFor(() =>
			expect(http.getHandoverStatus.mock.calls).toEqual([[12], [12]])
		);
		expect(listText(view)).not.toContain('caseHandover.list.accessGranted');
		handoverStatusById[12] = 'DENIED';
		await act(async () => finishStatusRead(handoverStatusOf(12)));
		expect(listText(view)).toContain('caseHandover.batch.selectCase');
	});

	it('keeps the refreshed pending state when a pre-mutation named page arrives late', async () => {
		const row = makeCase(17, 'Pinned client', patty, SPRINGFIELD, 50000);
		const beforeMutation = {
			...row,
			caseHandoverStatus: {
				status: 'NOT_REQUESTED',
				canViewContent: false,
				hasRequest: false
			}
		};
		let receiveNamed!: (page: {
			sessions: ListItemInterface[];
			total: number;
		}) => void;
		http.getCandidates.mockImplementation(({ query }) =>
			query
				? new Promise((resolve) => {
						receiveNamed = resolve;
					})
				: Promise.resolve({ sessions: [beforeMutation], total: 1 })
		);
		const view = await ready(renderList());
		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => {
			expect(receiveNamed).toBeTypeOf('function');
			expect(listText(view)).toContain('caseHandover.batch.selectCase');
		});
		expect(http.getHandoverStatus).not.toHaveBeenCalled();

		handoverStatusById[17] = 'PENDING_CLIENT_CONSENT';
		act(() =>
			messageEventEmitter.emit({
				changedSessionId: 17,
				refreshSessionList: true
			})
		);
		await waitFor(() =>
			expect(listText(view)).toContain(
				'caseHandover.list.awaitingApproval'
			)
		);
		await act(async () =>
			receiveNamed({ sessions: [beforeMutation], total: 1 })
		);
		expect(listText(view)).toContain('caseHandover.list.awaitingApproval');
		expect(listText(view)).not.toContain('caseHandover.batch.selectCase');
		expect(http.getHandoverStatus.mock.calls).toEqual([[17]]);
	});

	it('shows counsellors with the counsellor avatar and the counsellor role, clients with an animal', async () => {
		await ready(renderList());

		type('Client eleven');
		await waitFor(() =>
			expect(personRowsNamed('Client eleven')).toHaveLength(1)
		);
		const client = personRowsNamed('Client eleven')[0];
		expect(client.textContent).toContain(
			'sessionList.toolbar.search.role.asker'
		);
		expect(within(client).queryByTestId('counsellor-avatar')).toBeNull();

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		const counsellor = personRowsNamed('Patty B.')[0];
		expect(counsellor.textContent).toContain(
			'sessionList.toolbar.search.role.consultant'
		);
		expect(
			within(counsellor).getByTestId('counsellor-avatar')
		).toBeTruthy();
	});

	it.each(['Beraterin', 'beratende Person', 'counselor'])(
		'lists the eligible colleagues for the role word "%s" and not the own clients',
		async (word) => {
			await ready(renderList());

			type(word);

			await waitFor(() =>
				expect(personRowsNamed('Lisa S.')).toHaveLength(1)
			);
			expect(personRowsNamed('Own client')).toHaveLength(0);
		}
	);

	it('loads the cases of a colleague found by role word once she is picked', async () => {
		const view = await ready(renderList());

		type('Berater:in');
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		fireEvent.click(personRowsNamed('Lisa S.')[0]);

		await waitFor(() =>
			expect(listText(view)).toContain('Client thirtyone')
		);
		expect(listText(view)).not.toContain('Own client');
	});
});

describe('case-handover search — eligible colleagues only (FE#1152)', () => {
	const openSearch = () => fireEvent.focus(searchbox());

	it('lists the eligible colleagues as soon as the search opens, without typing', async () => {
		const view = await ready(renderList());

		openSearch();

		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		expect(personRowsNamed('Marge S.')).toHaveLength(1);
		expect(personRowsNamed('Lisa S.')).toHaveLength(1);
		expect(http.getCandidates).toHaveBeenCalledWith(
			expect.objectContaining({ query: '' })
		);
		// Only the people: their cases do not flood the list.
		expect(listText(view)).toContain('Own client');
		expect(listText(view)).not.toContain('Client eleven');
		// Never a colleague's clients.
		expect(personRowsNamed('Client eleven')).toHaveLength(0);
	});

	it('shows nobody but the eligible colleagues on open: no own clients, not the signed-in counsellor', async () => {
		await ready(renderList());

		openSearch();

		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		expect(personRows()).toHaveLength(4);
		expect(personRowsNamed('Own client')).toHaveLength(0);
		expect(personRowsNamed('Herb')).toHaveLength(0);
	});

	it('offers own clients once text is typed, never the signed-in counsellor', async () => {
		const view = await ready(renderList());

		type('own');
		await waitFor(() =>
			expect(personRowsNamed('Own client')).toHaveLength(1)
		);
		expect(personRowsNamed('Lisa S.')).toHaveLength(0);

		fireEvent.change(searchbox(), { target: { value: 'herb' } });
		await waitFor(() =>
			expect(http.getCandidates).toHaveBeenCalledWith(
				expect.objectContaining({ query: 'herb' })
			)
		);
		await waitFor(() => expect(listItems(view).length).toBeGreaterThan(0));
		expect(personRowsNamed('Herb')).toHaveLength(0);
	});

	describe('a counsellor who is only in the own list (e.g. supervised)', () => {
		const ned = {
			id: 'ned-id',
			consultantId: 'ned-id',
			username: 'ned',
			displayName: 'Ned F.',
			absent: false,
			absenceMessage: ''
		};
		const withSupervisedCase = () => [
			...ownCases,
			makeCase(41, 'Supervised client', ned as any, SPRINGFIELD, 60001)
		];

		it.each(['Berater:in', 'counsellor'])(
			'is not offered for the role word "%s", nor is the signed-in counsellor',
			async (word) => {
				await ready(renderList(withSupervisedCase()));

				type(word);

				await waitFor(() =>
					expect(personRowsNamed('Lisa S.')).toHaveLength(1)
				);
				expect(personRowsNamed('Ned F.')).toHaveLength(0);
				expect(personRowsNamed('Herb')).toHaveLength(0);
			}
		);

		it('is not offered by name, while her client still is', async () => {
			await ready(renderList(withSupervisedCase()));

			type('Supervised');
			await waitFor(() =>
				expect(personRowsNamed('Supervised client')).toHaveLength(1)
			);

			fireEvent.change(searchbox(), { target: { value: 'Ned' } });
			await waitFor(() =>
				expect(http.getCandidates).toHaveBeenCalledWith(
					expect.objectContaining({ query: 'Ned' })
				)
			);
			await new Promise((resolve) => setTimeout(resolve, 300));
			expect(personRowsNamed('Ned F.')).toHaveLength(0);
		});

		it('is not offered on open', async () => {
			await ready(renderList(withSupervisedCase()));

			openSearch();

			await waitFor(() =>
				expect(personRowsNamed('Lisa S.')).toHaveLength(1)
			);
			expect(personRowsNamed('Ned F.')).toHaveLength(0);
		});
	});

	it('says that the colleagues are loading while nobody is listed yet', async () => {
		let finish: (value: { sessions: any[]; total: number }) => void = () =>
			undefined;
		http.getCandidates.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				})
		);
		await ready(renderList());

		openSearch();

		await waitFor(() =>
			expect(
				screen.getByText('sessionList.toolbar.search.peopleLoading')
			).toBeTruthy()
		);
		expect(personRows()).toHaveLength(0);

		finish({ sessions: lisaCases, total: 0 });
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		expect(
			screen.queryByText('sessionList.toolbar.search.peopleLoading')
		).toBeNull();
	});

	it('loads the eligible colleagues once per opening, not on every keystroke', async () => {
		await ready(renderList());

		openSearch();
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		const blankLoads = () =>
			http.getCandidates.mock.calls.filter(
				([params]) => params.query === ''
			).length;
		const before = blankLoads();
		type('lis');
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		fireEvent.change(searchbox(), { target: { value: '' } });
		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(before).toBe(1);
		expect(blankLoads()).toBe(1);
	});

	it('loads the eligible colleagues again on the next opening, once', async () => {
		const view = await ready(renderList());
		const blankLoads = () =>
			http.getCandidates.mock.calls.filter(
				([params]) => params.query === ''
			).length;

		openSearch();
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		expect(blankLoads()).toBe(1);

		fireEvent.mouseDown(
			view.container.querySelector('.sessionsList__scrollContainer')!
		);
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
		expect(blankLoads()).toBe(1);

		openSearch();
		await waitFor(() => expect(blankLoads()).toBe(2));
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		type('lis');
		fireEvent.change(searchbox(), { target: { value: '' } });
		await new Promise((resolve) => setTimeout(resolve, 300));
		expect(blankLoads()).toBe(2);
	});

	it.each(['Berater:in', 'counsellor'])(
		'offers only eligible colleagues for the role word "%s", never the whole centre',
		async (word) => {
			http.getAgencyConsultants.mockResolvedValue([
				{
					consultantId: 'lisa-id',
					username: 'lisa',
					displayName: 'Lisa S.'
				},
				{
					consultantId: 'ned-id',
					username: 'ned',
					displayName: 'Ned F.'
				}
			]);
			await ready(renderList());

			type(word);

			await waitFor(() =>
				expect(personRowsNamed('Lisa S.')).toHaveLength(1)
			);
			expect(personRowsNamed('Patty B.')).toHaveLength(2);
			expect(personRowsNamed('Ned F.')).toHaveLength(0);
			expect(http.getAgencyConsultants).not.toHaveBeenCalled();
		}
	);

	it('offers a colleague missing from the blank roster (e.g. beyond the cap) once her name finds her cases', async () => {
		http.getCandidates.mockImplementation(async ({ query }) => ({
			sessions: query
				? serverCandidates(query)
				: [...pattyCases, ...margeCases],
			total: 0
		}));
		const view = await ready(renderList());

		fireEvent.focus(searchbox());
		await waitFor(() =>
			expect(personRowsNamed('Marge S.')).toHaveLength(1)
		);
		expect(personRowsNamed('Lisa S.')).toHaveLength(0);

		type('lisa');
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		fireEvent.click(personRowsNamed('Lisa S.')[0]);
		await waitFor(() =>
			expect(listText(view)).toContain('Client thirtyone')
		);
	});

	it('says why nobody is listed when no colleague is eligible', async () => {
		http.getCandidates.mockResolvedValue({ sessions: [], total: 0 });
		await ready(renderList());

		openSearch();

		await waitFor(() =>
			expect(
				screen.getByText(
					'sessionList.toolbar.search.handoverPeopleHint'
				)
			).toBeTruthy()
		);
		expect(personRows()).toHaveLength(0);
		expect(
			screen.getByText('sessionList.toolbar.search.emptyPeople')
		).toBeTruthy();
		expect(
			screen.queryByText('sessionList.toolbar.search.peopleLoadError')
		).toBeNull();
	});

	it('keeps the reason visible next to the eligible colleagues', async () => {
		await ready(renderList());

		openSearch();

		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		expect(
			screen.getByText('sessionList.toolbar.search.handoverPeopleHint')
		).toBeTruthy();
	});

	it('says so when the eligible colleagues could not be loaded', async () => {
		http.getCandidates.mockRejectedValue(new Error('500'));
		await ready(renderList());

		openSearch();

		await waitFor(() =>
			expect(
				screen.getByText('sessionList.toolbar.search.peopleLoadError')
			).toBeTruthy()
		);
	});

	it('picks an eligible colleague without typing and lists her cases', async () => {
		const view = await ready(renderList());

		openSearch();
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		fireEvent.click(personRowsNamed('Lisa S.')[0]);

		await waitFor(() =>
			expect(listText(view)).toContain('Client thirtyone')
		);
		expect(listText(view)).not.toContain('Client eleven');
		expect(listText(view)).not.toContain('Own client');
	});

	it('notes that more cases exist when the load stops at its limit', async () => {
		const bulk = Array.from({ length: 1000 }, (_, index) =>
			makeCase(
				1000 + index,
				`Bulk client ${index}`,
				lisa as any,
				SPRINGFIELD,
				50001
			)
		);
		http.getCandidates.mockImplementation(
			async ({ offset = 0, count = 15 }) => ({
				sessions: bulk.slice(offset, offset + count),
				total: 0
			})
		);
		await ready(renderList());

		openSearch();

		await waitFor(() =>
			expect(
				screen.getByTestId('session-search-people-capped')
			).toBeTruthy()
		);
		expect(http.getCandidates).toHaveBeenCalledTimes(20);
		expect(
			screen.getByText('sessionList.toolbar.search.handoverPeopleCapped')
		).toBeTruthy();
		expect(personRowsNamed('Lisa S.')).toHaveLength(1);
	});

	it('does not note a limit when all cases were loaded', async () => {
		await ready(renderList());

		openSearch();

		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		expect(screen.queryByTestId('session-search-people-capped')).toBeNull();
	});
});

describe('case-handover search — archive scope and closing (FE#1725)', () => {
	it('reloads the picked colleague\'s cases for "Archive only" instead of keeping the active ones', async () => {
		const archivedCase = {
			...makeCase(15, 'Archived fifteen', patty, SPRINGFIELD, 10005),
			session: {
				...makeCase(15, 'Archived fifteen', patty, SPRINGFIELD, 10005)
					.session,
				status: 4
			}
		} as ListItemInterface;
		http.getCandidates.mockImplementation(async ({ query, archived }) => ({
			sessions: archived
				? [archivedCase].filter((item) =>
						[
							item.consultant?.displayName,
							item.consultant?.username
						]
							.join(' ')
							.toLowerCase()
							.includes(query.toLowerCase())
					)
				: serverCandidates(query),
			total: 0
		}));
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		await waitFor(() => expect(listText(view)).toContain('Client eleven'));
		fireEvent.change(searchbox(), { target: { value: '' } });
		fireEvent.click(
			screen.getByRole('button', { name: /tabs\.archiveOnly/ })
		);

		await waitFor(() =>
			expect(listText(view)).toContain('Archived fifteen')
		);
		expect(listText(view)).not.toContain('Client eleven');
	});

	it('drops a picked colleague\'s late active-scope cases after switching to "Archive only"', async () => {
		const archivedCase = {
			...makeCase(16, 'Archived sixteen', patty, SPRINGFIELD, 10006),
			session: {
				...makeCase(16, 'Archived sixteen', patty, SPRINGFIELD, 10006)
					.session,
				status: 4
			}
		} as ListItemInterface;
		let finishLateLoad: (value: {
			sessions: any[];
			total: number;
		}) => void = () => undefined;
		http.getCandidates.mockImplementation(({ query, archived, offset }) => {
			if (archived) {
				return Promise.resolve({
					sessions: query.toLowerCase().includes('patty')
						? [archivedCase]
						: [],
					total: 0
				});
			}
			// The person lookup (paged, offset 0) for Patty stays open.
			if (offset === 0 && query === 'patty') {
				return new Promise((resolve) => {
					finishLateLoad = resolve;
				});
			}
			return Promise.resolve({
				sessions: serverCandidates(query),
				total: 0
			});
		});
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.change(searchbox(), { target: { value: '' } });
		fireEvent.click(
			screen.getByRole('button', { name: /tabs\.archiveOnly/ })
		);
		await waitFor(() =>
			expect(listText(view)).toContain('Archived sixteen')
		);

		finishLateLoad({ sessions: pattyCases, total: 0 });
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(listText(view)).not.toContain('Client eleven');
		expect(listText(view)).toContain('Archived sixteen');
	});

	it('keeps a picked colleague with no archived cases visible as a removable pill', async () => {
		http.getCandidates.mockImplementation(async ({ query, archived }) => ({
			sessions: archived ? [] : serverCandidates(query),
			total: 0
		}));
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.change(searchbox(), { target: { value: '' } });
		fireEvent.click(
			screen.getByRole('button', { name: /tabs\.archiveOnly/ })
		);
		// Her lookup for the archive scope has run (and found nothing).
		await waitFor(() =>
			expect(http.getCandidates).toHaveBeenCalledWith(
				expect.objectContaining({ archived: true, query: 'patty' })
			)
		);

		const pill = await waitFor(() =>
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.removeSelectedPerson'
			})
		);
		expect(pill.textContent).toContain('Patty B.');
		fireEvent.click(pill);

		await waitFor(() => expect(listText(view)).toContain('Own client'));
		expect(
			screen.queryByRole('button', {
				name: 'sessionList.toolbar.search.removeSelectedPerson'
			})
		).toBeNull();
	});

	it('stops loading the eligible colleagues when the search closes', async () => {
		const signals: AbortSignal[] = [];
		http.getCandidates.mockImplementation(
			({ query, signal }) =>
				new Promise(() => {
					if (query === '' && signal) signals.push(signal);
				})
		);
		await ready(renderList());

		fireEvent.focus(searchbox());
		await waitFor(() => expect(signals).toHaveLength(1));
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.close'
			})
		);

		await waitFor(() => expect(signals[0].aborted).toBe(true));
	});
});

describe('case-handover search — role label of the shown language (FE#1725)', () => {
	// The i18n mock renders keys, so the shown counsellor label is the key.
	const shownCounsellorLabel = 'sessionList.toolbar.search.role.consultant';

	it('keeps the cases when the shown role label is typed', async () => {
		const view = await ready(renderList());

		type(shownCounsellorLabel);
		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(listText(view)).toContain('Own client');
	});

	it('lists the cases of a person picked after typing the shown role label', async () => {
		const view = await ready(renderList());

		type(shownCounsellorLabel);
		await waitFor(() => expect(personRowsNamed('Lisa S.')).toHaveLength(1));
		fireEvent.click(personRowsNamed('Lisa S.')[0]);

		await waitFor(() =>
			expect(listText(view)).toContain('Client thirtyone')
		);
	});
});

describe('people search for an advice seeker (no handover)', () => {
	const renderAsAsker = () =>
		renderList(
			[
				makeCase(51, 'bart', patty, SPRINGFIELD, 10001),
				makeCase(52, 'bart', marge, SPRINGFIELD, 10002)
			],
			{
				userData: {
					userId: 'bart-id',
					userName: 'bart',
					userRoles: ['user'],
					grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
				},
				path: '/sessions/user/view'
			}
		);

	it('cannot find a counsellor or her cases by a hidden username', async () => {
		const handle = {
			...patty,
			id: 'handle-id',
			consultantId: 'handle-id',
			username: 'ms.hiddenhandle',
			displayName: 'Patty B.'
		};
		const view = await ready(
			renderList(
				[makeCase(53, 'bart', handle as any, SPRINGFIELD, 10003)],
				{
					userData: {
						userId: 'bart-id',
						userName: 'bart',
						userRoles: ['user'],
						grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
					},
					path: '/sessions/user/view'
				}
			)
		);
		await waitFor(() => expect(listItems(view)).toHaveLength(1));

		type('hiddenhandle');

		await waitFor(() => expect(listItems(view)).toHaveLength(0));
		expect(personRowsNamed('Patty B.')).toHaveLength(0);
	});

	it("never shows a counsellor's internal or legal name", async () => {
		await ready(renderAsAsker());

		type('Patty');
		const [row] = await waitFor(() => {
			const rows = personRowsNamed('Patty B.');
			expect(rows).toHaveLength(1);
			return rows;
		});

		expect(row.textContent).not.toContain('Patricia');
		expect(row.textContent).not.toContain('Bouvier');
	});

	it('cannot find a counsellor or her cases by her internal or legal name', async () => {
		const view = await ready(renderAsAsker());

		type('Bouvier');
		await new Promise((resolve) => setTimeout(resolve, 50));

		expect(personRowsNamed('Patty B.')).toHaveLength(0);
		expect(listText(view)).not.toContain('10001');
		expect(listItems(view)).toHaveLength(0);
	});

	it('still finds the own counsellors by name and by role word', async () => {
		const askerCases = [
			makeCase(51, 'bart', patty, SPRINGFIELD, 10001),
			makeCase(52, 'bart', marge, SPRINGFIELD, 10002)
		];
		await ready(
			renderList(askerCases, {
				userData: {
					userId: 'bart-id',
					userName: 'bart',
					userRoles: ['user'],
					grantedAuthorities: ['AUTHORIZATION_USER_DEFAULT']
				},
				path: '/sessions/user/view'
			})
		);

		type('Patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(1)
		);

		fireEvent.change(searchbox(), { target: { value: 'Berater:in' } });
		await waitFor(() =>
			expect(personRowsNamed('Marge S.')).toHaveLength(1)
		);
		expect(http.getCandidates).not.toHaveBeenCalled();
	});
});

describe('case-handover search — counselling centre and topics (FE#1725)', () => {
	it('offers the centres of the people found as a single choice and narrows topics to it', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		// Her colleagues are listed before the text search has answered.
		await waitFor(() => expect(listText(view)).toContain('Client eleven'));
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));

		const centres = screen.getByRole('radiogroup', {
			name: 'sessionList.toolbar.search.agencyGroup'
		});
		const options = within(centres).getAllByRole('radio');
		expect(options.map((option) => option.textContent)).toEqual([
			SPRINGFIELD.name,
			SHELBYVILLE.name
		]);
		fireEvent.click(
			within(centres).getByRole('radio', { name: SHELBYVILLE.name })
		);
		expect(
			within(centres)
				.getAllByRole('radio')
				.filter(
					(option) => option.getAttribute('aria-checked') === 'true'
				)
				.map((option) => option.textContent)
		).toEqual([SHELBYVILLE.name]);

		const topics = screen.getByRole('radiogroup', {
			name: 'sessionList.toolbar.search.topicGroup'
		});
		expect(
			within(topics)
				.getAllByRole('radio')
				.map((option) => option.textContent)
		).toEqual(['Addiction']);
		await waitFor(() =>
			expect(listText(view)).toContain('Client fourteen')
		);
		expect(listText(view)).not.toContain('Client eleven');

		fireEvent.click(
			within(centres).getByRole('radio', { name: SPRINGFIELD.name })
		);
		expect(
			within(centres)
				.getAllByRole('radio')
				.filter(
					(option) => option.getAttribute('aria-checked') === 'true'
				)
		).toHaveLength(1);
	});
});

describe('case-handover search — centre and topic options follow the search (FE#1725)', () => {
	it('keeps the chosen centre among the options when the text changes', async () => {
		await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		fireEvent.click(
			within(
				screen.getByRole('radiogroup', {
					name: 'sessionList.toolbar.search.agencyGroup'
				})
			).getByRole('radio', { name: SHELBYVILLE.name })
		);

		type('marge');
		await new Promise((resolve) => setTimeout(resolve, 300));

		const centres = screen.getByRole('radiogroup', {
			name: 'sessionList.toolbar.search.agencyGroup'
		});
		expect(
			within(centres)
				.getByRole('radio', { name: SHELBYVILLE.name })
				.getAttribute('aria-checked')
		).toBe('true');
	});

	it('narrows the topic list by the typed text', async () => {
		await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.click(personRowsNamed('Patty B.')[1]);
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		const topicLabels = () =>
			within(
				screen.getByRole('radiogroup', {
					name: 'sessionList.toolbar.search.topicGroup'
				})
			)
				.getAllByRole('radio')
				.map((option) => option.textContent);
		await waitFor(() => expect(topicLabels()).toContain('Addiction'));
		expect(topicLabels()).toContain('Debts');

		type('addic');

		await waitFor(() => expect(topicLabels()).toEqual(['Addiction']));
	});
});

describe('case-handover search — older UserService without agency/internal name (C1 absent)', () => {
	it('still groups by centre id and names unknown centres with a fallback', async () => {
		http.getCandidates.mockImplementation(async ({ query }) => ({
			sessions: serverCandidates(query).map(
				({ agency, consultant, ...rest }: any) => ({
					...rest,
					consultant: { ...consultant, internalName: undefined }
				})
			),
			total: 0
		}));
		await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		expect(personRowsNamed('Patty B.')[0].textContent).toContain(
			'Patricia Bouvier'
		);
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		const centres = screen.getByRole('radiogroup', {
			name: 'sessionList.toolbar.search.agencyGroup'
		});
		expect(
			within(centres)
				.getAllByRole('radio')
				.map((option) => option.textContent)
		).toEqual([
			SPRINGFIELD.name,
			'sessionList.toolbar.search.agencyFallback'
		]);
	});
});

describe('case-handover search — closing and resetting (FE#1725)', () => {
	it('stays open on list and card clicks and closes on an empty area', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		await waitFor(() => expect(listItems(view).length).toBeGreaterThan(0));
		fireEvent.mouseDown(listItems(view)[0]);
		expect(
			screen.getByTestId('session-search-results-scroll')
		).toBeTruthy();
		fireEvent.mouseDown(
			view.container.querySelector('.sessionsList__scrollContainer')!
		);
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
	});

	it('closes on a button outside the list, such as navigation', async () => {
		await ready(renderList());
		const navigation = document.createElement('button');
		navigation.textContent = 'Profile';
		document.body.appendChild(navigation);

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.mouseDown(navigation);

		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
		navigation.remove();
	});

	it('resets text, people, centre and archive-only with the X', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		fireEvent.click(
			within(
				screen.getByRole('radiogroup', {
					name: 'sessionList.toolbar.search.agencyGroup'
				})
			).getByRole('radio', { name: SPRINGFIELD.name })
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: /tabs\.archiveOnly/
			})
		);
		await waitFor(() =>
			expect(
				screen
					.getByRole('button', { name: /tabs\.archiveOnly/ })
					.getAttribute('aria-pressed')
			).toBe('true')
		);

		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.close'
			})
		);

		expect((searchbox() as HTMLInputElement).value).toBe('');
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
		expect(
			view.container.querySelectorAll(
				'.sessionsListToolbar__searchInlinePill'
			)
		).toHaveLength(0);
		fireEvent.focus(searchbox());
		expect(
			screen
				.getByRole('button', { name: /tabs\.archiveOnly/ })
				.getAttribute('aria-pressed')
		).toBe('false');
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		expect(
			within(
				screen.getByRole('radiogroup', {
					name: 'sessionList.toolbar.search.agencyGroup'
				})
			)
				.getAllByRole('radio')
				.filter(
					(option) => option.getAttribute('aria-checked') === 'true'
				)
		).toHaveLength(0);
		await waitFor(() => expect(listText(view)).toContain('Own client'));
	});

	it('says so in a snackbar when the filters hide every case, and removes them on request', async () => {
		const view = await ready(renderList());

		type('nothing matches this');

		const notice = await screen.findByTestId(
			'session-search-filtered-out-notice'
		);
		expect(notice.textContent).toContain(
			'sessionList.toolbar.search.filteredOutAll'
		);
		expect(
			screen.getByTestId('session-search-filtered-out-reset').textContent
		).toBe('sessionList.toolbar.search.clear');
		fireEvent.click(
			screen.getByTestId('session-search-filtered-out-reset')
		);

		expect((searchbox() as HTMLInputElement).value).toBe('');
		await waitFor(() => expect(listText(view)).toContain('Own client'));
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-filtered-out-notice')
			).toBeNull()
		);
	});
});

describe('case-handover search — snackbar keeps the search (FE#1725)', () => {
	it('removes only the centre, type, topic and archive filters and keeps text and people', async () => {
		const view = await ready(renderList());

		type('patty');
		await waitFor(() =>
			expect(personRowsNamed('Patty B.')).toHaveLength(2)
		);
		fireEvent.click(personRowsNamed('Patty B.')[0]);
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));
		fireEvent.click(
			within(
				screen.getByRole('radiogroup', {
					name: 'sessionList.toolbar.search.agencyGroup'
				})
			).getByRole('radio', { name: SHELBYVILLE.name })
		);

		const action = await screen.findByTestId(
			'session-search-filtered-out-reset'
		);
		expect(action.textContent).toBe(
			'sessionList.toolbar.search.removeFiltersKeepSearch'
		);
		fireEvent.click(action);

		expect((searchbox() as HTMLInputElement).value).toBe('patty');
		expect(
			view.container.querySelectorAll(
				'.sessionsListToolbar__searchInlinePill'
			)
		).toHaveLength(1);
		await waitFor(() => expect(listText(view)).toContain('Client eleven'));
		expect(listText(view)).not.toContain('Own client');
	});
});

// The roster can appear before the text search. Entering selection mode
// cancels the earlier search. Wait for the active one before using controls
// that its access check replaces. Roster and person reads include an offset.
const waitForTextSearch = (query: string) =>
	waitFor(() => {
		const terms = http.getCandidates.mock.calls
			.filter(
				([request]) =>
					request.offset === undefined && !request.signal.aborted
			)
			.map(([request]) => request.query);
		expect(terms).toContain(query);
	});

/** Picks Patty (Springfield) so her three Springfield cases are listed. */
const listPattysSpringfieldCases = async (view: ReturnType<typeof render>) => {
	type('patty');
	await waitFor(() => expect(personRowsNamed('Patty B.')).toHaveLength(2));
	fireEvent.click(personRowsNamed('Patty B.')[0]);
	await waitFor(() => expect(caseCard(view, 'Client thirteen')).toBeTruthy());
	await waitForTextSearch('patty');
};

const caseCard = (view: ReturnType<typeof render>, client: string) =>
	listItems(view).find((node) => node.textContent?.includes(client));

const caseCheckbox = (view: ReturnType<typeof render>, client: string) =>
	within(caseCard(view, client)!).getByRole('checkbox', {
		name: 'caseHandover.batch.selectCase'
	});

/**
 * The card's chevron. The card can re-render once more after its checkbox
 * appears (status read settles), so look it up on the settled card.
 */
const caseMenuToggle = (view: ReturnType<typeof render>, client: string) =>
	waitFor(() =>
		within(caseCard(view, client)!).getByRole('button', {
			name: 'caseHandover.menu.label'
		})
	);

/** The reason step in the right pane (FE#2040), named by the batch title. */
const handoverPane = () =>
	screen.getByRole('region', { name: 'caseHandover.batch.title' });
const queryHandoverPane = () =>
	screen.queryByRole('region', { name: 'caseHandover.batch.title' });

const selectCases = async (
	view: ReturnType<typeof render>,
	clients: string[]
) => {
	for (const client of clients) {
		await waitFor(() => expect(caseCheckbox(view, client)).toBeTruthy());
		fireEvent.click(caseCheckbox(view, client));
	}
};

describe('case-handover selection — reason in the right pane (FE#2040)', () => {
	it('loads the reason step for all selected cases as soon as one is selected, without a pop-up or bottom bar', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		expect(queryHandoverPane()).toBeNull();

		await selectCases(view, ['Client eleven']);
		expect(handoverPane().textContent).toContain(
			'caseHandover.batch.selectedCount:1'
		);
		expect(
			within(handoverPane()).getAllByRole('radio').length
		).toBeGreaterThan(0);

		await selectCases(view, ['Client twelve', 'Client thirteen']);
		expect(handoverPane().textContent).toContain(
			'caseHandover.batch.selectedCount:3'
		);
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(
			screen.queryByRole('region', { name: 'caseHandover.bulkBar.label' })
		).toBeNull();
	});

	it('shows found cases unselected at once and marks granted or pending cases instead of offering them', async () => {
		handoverStatusById = { 12: 'PENDING', 13: 'GRANTED' };
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);

		await waitFor(() =>
			expect(
				(caseCheckbox(view, 'Client eleven') as HTMLInputElement)
					.checked
			).toBe(false)
		);
		await waitFor(() =>
			expect(caseCard(view, 'Client twelve')!.textContent).toContain(
				'caseHandover.list.awaitingApproval'
			)
		);
		expect(caseCard(view, 'Client thirteen')!.textContent).toContain(
			'caseHandover.list.accessGranted'
		);
		for (const client of ['Client twelve', 'Client thirteen']) {
			expect(
				within(caseCard(view, client)!).queryByRole('checkbox')
			).toBeNull();
		}
		expect(queryHandoverPane()).toBeNull();
	});

	it('keeps the selection when the search changes, so cases from several searches add up', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven', 'Client twelve']);

		type('marge');
		await waitFor(() =>
			expect(personRowsNamed('Marge S.')).toHaveLength(1)
		);
		fireEvent.click(personRowsNamed('Marge S.')[0]);
		await waitForTextSearch('marge');
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client twentyone')).toBeTruthy()
		);
		expect(
			(caseCheckbox(view, 'Client twentyone') as HTMLInputElement).checked
		).toBe(false);
		fireEvent.click(caseCheckbox(view, 'Client twentyone'));

		expect(handoverPane().textContent).toContain(
			'caseHandover.batch.selectedCount:3'
		);
	});

	it('clears the selection from the pane and leaves the cases selectable', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven']);

		fireEvent.click(
			within(handoverPane()).getByRole('button', {
				name: 'caseHandover.batch.clearSelection'
			})
		);

		expect(queryHandoverPane()).toBeNull();
		await waitFor(() =>
			expect(
				(caseCheckbox(view, 'Client eleven') as HTMLInputElement)
					.checked
			).toBe(false)
		);
	});

	it('explains in the pane when no reasons are available instead of a dead submit button', async () => {
		http.getHandoverReasons.mockResolvedValue([]);
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven']);

		await waitFor(() =>
			expect(handoverPane().textContent).toContain(
				'caseHandover.curtain.reason.empty'
			)
		);
		expect(
			within(handoverPane()).queryByRole('button', {
				name: 'caseHandover.submit'
			})
		).toBeNull();
	});

	it('says when the reasons could not be loaded and offers to try again', async () => {
		http.getHandoverReasons.mockRejectedValueOnce(new Error('500'));
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven']);

		await waitFor(() =>
			expect(handoverPane().textContent).toContain(
				'caseHandover.curtain.reason.loadFailed'
			)
		);
		expect(handoverPane().textContent).not.toContain(
			'caseHandover.curtain.reason.empty'
		);
		fireEvent.click(
			within(handoverPane()).getByRole('button', {
				name: 'caseHandover.curtain.reason.retry'
			})
		);
		await waitFor(() =>
			expect(handoverPane().textContent).toContain('Planned absence')
		);
		expect(handoverPane().textContent).not.toContain(
			'caseHandover.curtain.reason.loadFailed'
		);
	});

	it('drops the active-scope text results kept for the selection when "Archive only" is switched on', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client eleven')).toBeTruthy()
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.removeSelectedPerson'
			})
		);
		await waitFor(() =>
			expect(listText(view)).toContain('Client fourteen')
		);
		// The archive answers never arrive in this test.
		http.getCandidates.mockImplementation(({ archived, query }) =>
			archived
				? new Promise(() => undefined)
				: Promise.resolve({
						sessions: serverCandidates(query),
						total: 0
					})
		);

		fireEvent.click(
			screen.getByRole('button', { name: /tabs\.archiveOnly/ })
		);

		await waitFor(() =>
			expect(listText(view)).not.toContain('Client fourteen')
		);
	});

	it('X in selection mode keeps only the selected case next to the normal list', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven']);

		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.close'
			})
		);

		await waitFor(() =>
			expect(listText(view)).not.toContain('Client twelve')
		);
		const text = listText(view);
		expect(text).toContain('Own client');
		expect(text).toContain('Client eleven');
		expect(text).not.toContain('Client thirteen');
		expect(text).not.toContain('Client fourteen');
		expect(listItems(view)).toHaveLength(2);
		expect(handoverPane().textContent).toContain(
			'caseHandover.batch.selectedCount:1'
		);
	});

	it('sends one request for all selected cases with the shared reason and closes the pane when all succeed', async () => {
		http.requestBatch.mockImplementation(async (operations: any[]) =>
			operations.map((operation) => ({
				sessionId: operation.sessionId,
				operationId: operation.operationId,
				success: true,
				status: {
					sessionId: operation.sessionId,
					status: 'GRANTED',
					canViewContent: true
				}
			}))
		);
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await selectCases(view, ['Client eleven', 'Client twelve']);

		fireEvent.click(await within(handoverPane()).findByRole('radio'));
		fireEvent.change(within(handoverPane()).getByRole('textbox'), {
			target: { value: 'Covering a planned absence' }
		});
		fireEvent.click(
			within(handoverPane()).getByRole('button', {
				name: 'caseHandover.submit'
			})
		);

		await waitFor(() => expect(http.requestBatch).toHaveBeenCalledTimes(1));
		const [operations, , explanation] = http.requestBatch.mock.calls[0];
		expect(operations as any[]).toHaveLength(2);
		expect(explanation).toBe('Covering a planned absence');
		await waitFor(() => expect(queryHandoverPane()).toBeNull());
	});

	it('names each case on its select button and offers its options in the chevron menu', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client eleven')).toBeTruthy()
		);
		expect(
			caseCheckbox(view, 'Client eleven').getAttribute('aria-describedby')
		).toBeTruthy();
		fireEvent.click(await caseMenuToggle(view, 'Client eleven'));
		const menu = await screen.findByRole('menu');
		expect(
			within(menu)
				.getAllByRole('menuitem')
				.map((item) => item.textContent)
		).toEqual([
			'caseHandover.batch.menu.selectAllOfcaseHandover.batch.menu.counsellorRole',
			'caseHandover.batch.menu.selectAllOfcaseHandover.batch.menu.askerRole',
			'caseHandover.batch.clearSelection'
		]);
	});

	it('says who is who on a found case, and the searched counsellor stands out — never its last message (ADR-024, Frank 2 Dec 2026)', async () => {
		const view = await ready(renderList());
		// The search picks Patty, a counsellor, as a person.
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client eleven')).toBeTruthy()
		);
		const card = caseCard(view, 'Client eleven')!;
		const block = card.querySelector<HTMLElement>(
			'[data-cy="case-handover-who-is-who"]'
		)!;
		const lineOf = (role: string) =>
			block.querySelector<HTMLElement>(`[data-role="${role}"]`)!;
		expect(lineOf('asker').textContent).toBe(
			'caseHandover.batch.menu.askerRole'
		);
		expect(lineOf('counsellor').textContent).toBe(
			'caseHandover.batch.menu.counsellorRole: Patty B.'
		);
		expect(lineOf('counsellor').dataset.matched).toBe('true');
		expect(lineOf('asker').dataset.matched).toBeUndefined();
		// The hint stays below, so the card does not look bare.
		expect(block.textContent).toContain('caseHandover.list.hiddenPreview');
		expect(card.textContent).not.toContain('Test message');
	});

	it('withdraws an own pending request from the menu and makes the case selectable again (ADR-024)', async () => {
		handoverStatusById = { 12: 'PENDING' };
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCard(view, 'Client twelve')!.textContent).toContain(
				'caseHandover.list.awaitingApproval'
			)
		);
		fireEvent.click(await caseMenuToggle(view, 'Client twelve'));
		fireEvent.click(
			await screen.findByRole('menuitem', {
				name: /caseHandover.list.withdrawRequest/
			})
		);
		await waitFor(() =>
			expect(http.withdraw).toHaveBeenCalledWith(12, 512)
		);
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client twelve')).toBeTruthy()
		);
	});

	it('says so and shows the decided state when a withdrawal comes too late (ADR-024)', async () => {
		handoverStatusById = { 12: 'PENDING' };
		http.withdraw.mockImplementationOnce(async () => {
			// Approved meanwhile: the server refuses with 409.
			handoverStatusById = { ...handoverStatusById, 12: 'GRANTED' };
			throw new Error('CONFLICT');
		});
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCard(view, 'Client twelve')!.textContent).toContain(
				'caseHandover.list.awaitingApproval'
			)
		);
		fireEvent.click(await caseMenuToggle(view, 'Client twelve'));
		fireEvent.click(
			await screen.findByRole('menuitem', {
				name: /caseHandover.list.withdrawRequest/
			})
		);
		await waitFor(() =>
			expect(addNotification).toHaveBeenCalledWith(
				expect.objectContaining({ notificationType: 'error' })
			)
		);
		await waitFor(() =>
			expect(caseCard(view, 'Client twelve')!.textContent).toContain(
				'caseHandover.list.accessGranted'
			)
		);
	});

	it('moves keyboard focus into the select menu and back to the chevron (ADR-024)', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		fireEvent.click(await caseMenuToggle(view, 'Client eleven'));
		const items = await screen.findAllByRole('menuitem');
		await waitFor(() => expect(document.activeElement).toBe(items[0]));
		fireEvent.keyDown(items[0], { key: 'ArrowDown' });
		expect(document.activeElement).toBe(items[1]);
		fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
		await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
		expect(document.activeElement).toBe(
			await caseMenuToggle(view, 'Client eleven')
		);
	});

	it("selects every loaded case of the card's counsellor from the menu (ADR-024)", async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await waitFor(() =>
			expect(caseCheckbox(view, 'Client eleven')).toBeTruthy()
		);
		fireEvent.click(await caseMenuToggle(view, 'Client eleven'));
		fireEvent.click(
			await screen.findByRole('menuitem', { name: /counsellorRole/ })
		);
		await waitFor(() =>
			expect(handoverPane().textContent).toContain(
				'caseHandover.batch.selectedCount:3'
			)
		);
		for (const client of [
			'Client eleven',
			'Client twelve',
			'Client thirteen'
		]) {
			expect(
				(caseCheckbox(view, client) as HTMLInputElement).checked
			).toBe(true);
		}
	});
});

const handoverCircle = (count: number) =>
	screen.getByRole('button', {
		name: `caseHandover.batch.openReason:${count}`
	});

describe('case-handover selection — Circle Select opens the reason step (ADR-024 #7)', () => {
	it('after selecting cases the search circle shows the count and opens the reason step', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		expect(
			screen.queryByRole('button', {
				name: /^caseHandover\.batch\.openReason/
			})
		).toBeNull();

		await selectCases(view, ['Client eleven', 'Client twelve']);

		const circle = await waitFor(() => handoverCircle(2));
		expect(circle.textContent).toContain('2');
		fireEvent.click(circle);

		expect(document.activeElement).toBe(handoverPane());
	});

	describe('on a phone, where there is no right pane', () => {
		const renderPhoneList = () =>
			renderList(ownCases, { viewportWidth: 390 });
		const reasonDialog = () =>
			screen.queryByRole('dialog', { name: 'caseHandover.batch.title' });
		const openReasonDialog = async () => {
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'caseHandover.batch.openReason:1'
				})
			);
			return screen.findByRole('dialog', {
				name: 'caseHandover.batch.title'
			});
		};

		it('opens the reason step full screen from the circle and keeps the selection when closed', async () => {
			const view = await ready(renderPhoneList());
			await listPattysSpringfieldCases(view);
			await selectCases(view, ['Client eleven']);

			// Nothing squeezed under the list: the circle is the way in.
			expect(queryHandoverPane()).toBeNull();
			const dialog = await openReasonDialog();
			expect(dialog.textContent).toContain(
				'caseHandover.batch.selectedCount:1'
			);
			expect(
				(await within(dialog).findAllByRole('radio')).length
			).toBeGreaterThan(0);

			fireEvent.click(within(dialog).getByTestId('m3-dialog-close'));

			await waitFor(() => expect(reasonDialog()).toBeNull());
			expect(
				(caseCheckbox(view, 'Client eleven') as HTMLInputElement)
					.checked
			).toBe(true);
			expect(handoverCircle(1)).toBeTruthy();
		});

		it('closes the full-screen reason step when the selection is cleared there', async () => {
			const view = await ready(renderPhoneList());
			await listPattysSpringfieldCases(view);
			await selectCases(view, ['Client eleven']);
			const dialog = await openReasonDialog();

			fireEvent.click(
				within(dialog).getByRole('button', {
					name: 'caseHandover.batch.clearSelection'
				})
			);

			await waitFor(() => expect(reasonDialog()).toBeNull());
			expect(
				screen.queryByRole('button', {
					name: /^caseHandover\.batch\.openReason/
				})
			).toBeNull();
		});
	});
});

describe('case-handover search — help in the right pane before the first case (#2716, ADR-024 #6)', () => {
	// Each test is a first visit: the main view.
	beforeEach(() => window.localStorage.clear());
	const renderDesktop = () =>
		renderList(ownCases, { viewportWidth: 1440, withPane: true });
	const detailPane = () => screen.getByTestId('detail-pane');
	/** The help in whichever view this visit shows. */
	const help = () =>
		detailPane().querySelector<HTMLElement>(
			'[data-cy="case-handover-search-help"]'
		);

	it('explains the step after a person is picked, like the empty pane, compact and with nothing to click', async () => {
		const view = await ready(renderDesktop());
		expect(help()).toBeNull();

		await listPattysSpringfieldCases(view);

		await waitFor(() => expect(help()).toBeTruthy());
		// A first visit: the main view, named by its title.
		expect(
			within(detailPane()).getByRole('region', {
				name: 'caseHandover.searchHelp.main.title'
			})
		).toBe(help());
		// The pane with no conversation selected: its class and empty state.
		expect(help()!.classList).toContain('session--empty');
		expect(
			help()!.querySelector('[data-empty-state="case-handover"]')
		).toBeTruthy();
		// Title and two short lines, the same for every search, no names.
		expect(
			help()!.querySelector('.emptyState__headline')!.textContent
		).toBe('caseHandover.searchHelp.main.title');
		expect(
			help()!.querySelector('.caseHandoverSearchHelp__text')!.textContent
		).toBe(
			'caseHandover.searchHelp.main.line1caseHandover.searchHelp.main.line2'
		);
		expect(help()!.textContent).not.toContain('Patty');
		// Compact (Frank, 2 Dec 2026): one circle, no list, no tip row.
		expect(help()!.querySelector('ol, ul')).toBeNull();
		const animations = help()!.querySelectorAll(
			'[data-cy="empty-state-animation"]'
		);
		expect(animations).toHaveLength(1);
		expect(animations[0].getAttribute('aria-hidden')).toBe('true');
		expect(
			help()!.querySelectorAll(
				'button, input, a[href], select, textarea, [tabindex], [role="button"], [role="checkbox"], [role="menuitem"]'
			)
		).toHaveLength(0);
	});

	it('shows the same help for a text search without a picked person', async () => {
		const view = await ready(renderDesktop());
		type('1000');
		await waitFor(() =>
			expect(caseCard(view, 'Client eleven')).toBeTruthy()
		);

		await waitFor(() => expect(help()).toBeTruthy());
		expect(help()!.textContent).toContain(
			'caseHandover.searchHelp.main.line1'
		);
	});

	it('gives way to the reason step once a case is selected and comes back when the selection is cleared', async () => {
		const view = await ready(renderDesktop());
		await listPattysSpringfieldCases(view);
		await waitFor(() => expect(help()).toBeTruthy());

		await selectCases(view, ['Client eleven']);

		expect(help()).toBeNull();
		fireEvent.click(
			within(
				within(detailPane()).getByRole('region', {
					name: 'caseHandover.batch.title'
				})
			).getByRole('button', { name: 'caseHandover.batch.clearSelection' })
		);

		expect(
			within(detailPane()).queryByRole('region', {
				name: 'caseHandover.batch.title'
			})
		).toBeNull();
		// The cases are still there to choose from: the help is back (as
		// the next visit, so with the first tip).
		await waitFor(() => expect(help()).toBeTruthy(), { timeout: 3000 });
	});

	it('is not shown on a phone, where there is no right pane', async () => {
		const view = await ready(
			renderList(ownCases, { viewportWidth: 390, withPane: true })
		);
		await listPattysSpringfieldCases(view);

		expect(
			screen.queryByRole('region', {
				name: 'caseHandover.searchHelp.main.title'
			})
		).toBeNull();
	});

	it('does not cover a conversation that is open in the right pane', async () => {
		const view = await ready(
			renderList(ownCases, {
				viewportWidth: 1440,
				withPane: true,
				path: '/sessions/consultant/sessionView/session/1'
			})
		);
		await listPattysSpringfieldCases(view);

		expect(help()).toBeNull();
	});
});

describe('case-handover search — mark a name to refine or start a search (FE#2718)', () => {
	beforeEach(() => {
		vi.stubGlobal(
			'matchMedia',
			vi.fn((query: string) => ({
				matches: query === '(pointer: fine)',
				media: query,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				addListener: () => undefined,
				removeListener: () => undefined
			}))
		);
		Range.prototype.getBoundingClientRect = () =>
			({
				top: 40,
				bottom: 60,
				left: 100,
				right: 200,
				width: 100,
				height: 20
			}) as DOMRect;
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		window.getSelection()?.removeAllRanges();
	});

	/** Marks the counsellor's name on the card of `client`. */
	const markCounsellor = async (
		view: ReturnType<typeof render>,
		client: string,
		name: string
	) => {
		// The initial results can render before the selected person's case list.
		// Wait for selection mode before taking a range into that list.
		await waitFor(() => {
			expect(personRowsNamed(name)[0].getAttribute('aria-checked')).toBe(
				'true'
			);
			expect(caseCheckbox(view, client)).toBeTruthy();
		});
		const line = caseCard(view, client)!.querySelector<HTMLElement>(
			'.sessionsListItem__whoIsWhoLine[data-role="counsellor"]'
		)!;
		const node = line.firstChild as Text;
		const start = node.textContent!.indexOf(name);
		const range = document.createRange();
		range.setStart(node, start);
		range.setEnd(node, start + name.length);
		window.getSelection()!.removeAllRanges();
		window.getSelection()!.addRange(range);
		fireEvent.mouseUp(line);
		await screen.findByRole('toolbar', {
			name: 'sessionList.toolbar.search.selection.toolbar'
		});
	};

	/** Presses a bar button the way a mouse does: down, then click. */
	const press = (name: string) => {
		const button = screen.getByRole('button', { name });
		fireEvent.mouseDown(button);
		fireEvent.click(button);
	};

	it('"Suche verfeinern" joins the name with " + " and keeps the search open', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await markCounsellor(view, 'Client eleven', 'Patty B.');

		press('sessionList.toolbar.search.selection.refine');

		await waitFor(() =>
			expect((searchbox() as HTMLInputElement).value).toBe(
				'patty + Patty B.'
			)
		);
		// Pressing the bar is no press outside: the search stays open.
		expect(
			screen.queryByRole('button', {
				name: 'sessionList.toolbar.search.close'
			})
		).not.toBeNull();
	});

	it('"Neue Suche mit diesem Begriff" replaces the text and drops the picked people', async () => {
		const view = await ready(renderList());
		await listPattysSpringfieldCases(view);
		await markCounsellor(view, 'Client eleven', 'Patty B.');

		press('sessionList.toolbar.search.selection.newSearch');

		await waitFor(() =>
			expect((searchbox() as HTMLInputElement).value).toBe('Patty B.')
		);
		await waitFor(() =>
			expect(personRowsNamed('Patty B.').length).toBeGreaterThan(0)
		);
		expect(
			personRowsNamed('Patty B.').some(
				(row) => row.getAttribute('aria-checked') === 'true'
			)
		).toBe(false);
	});

	it('refining asks the server nothing new: the first term is unchanged (review of #2773)', async () => {
		const view = await ready(renderList());
		type('patty');
		await waitFor(() =>
			expect(caseCard(view, 'Client eleven')).toBeTruthy()
		);
		// Let the list settle: the found cards switch on selection mode,
		// which keeps found cases and reads the term once more.
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 600));
		});
		const calls = http.getCandidates.mock.calls.length;

		type('patty + Patty B.');
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 600));
		});

		expect(http.getCandidates.mock.calls.slice(calls)).toEqual([]);
	});
});
