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
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import {
	AUTHORITIES,
	ActiveSessionContext,
	SessionsDataProvider,
	SessionsDataContext,
	SessionTypeContext,
	TenantContext,
	UserDataContext
} from '../../globalState';
import {
	type ListItemInterface,
	STATUS_ENQUIRY
} from '../../globalState/interfaces';
import {
	SESSION_LIST_TYPES,
	SESSION_TYPE_ENQUIRY,
	SESSION_TYPE_SESSION
} from '../session/sessionHelpers';
import { SessionListViewStateProvider } from './SessionListViewStateContext';
import { SessionsList } from './SessionsList';
import { apiGetConsultantSessionList, SESSION_COUNT } from '../../api';
import { apiGetDeletedAskerSessions } from '../../api/apiGetDeletedAskerSessions';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import { messageEventEmitter } from '../../services/messageEventEmitter';
import { AUTH_SESSION_CHANGE_EVENT } from '../sessionCookie/accessSessionCookie';
import { conversationSessionListItem } from '../../test/fixtures/conversationPolicyFixtures';
import { archiveDeletedAsker } from './archiveDeletedAsker';
import { deletedAskerPath } from './deletedAskerPath';

const batchState = vi.hoisted(() => ({
	close: vi.fn(),
	error: undefined as unknown,
	outcome: null as any,
	submit: vi.fn(),
	submitting: false
}));

afterEach(() => {
	batchState.outcome = null;
	batchState.error = undefined;
	batchState.submitting = false;
});

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('./useCaseHandoverBatch', () => ({
	useCaseHandoverBatch: vi.fn(() => batchState)
}));
// The wizard's reasons hook reads the module directly, not through '../../api'.
vi.mock('../../api/apiCaseHandover', async (importOriginal) => ({
	...(await importOriginal<object>()),
	apiGetCaseHandoverReasons: vi.fn().mockResolvedValue([
		{
			code: 'OTHER_EMERGENCY',
			label: 'Emergency',
			clientConsentRequired: false,
			explanationLevel: 'REQUIRED'
		}
	])
}));
vi.mock('../../api', () => ({
	apiGetAskerSessionList: vi
		.fn()
		.mockResolvedValue({ sessions: [], total: 0 }),
	apiGetCaseHandoverCandidates: vi.fn().mockResolvedValue({ sessions: [] }),
	apiGetCaseHandoverReasons: vi.fn().mockResolvedValue([
		{
			code: 'OTHER_EMERGENCY',
			label: 'Emergency',
			clientConsentRequired: false,
			explanationLevel: 'REQUIRED'
		}
	]),
	apiGetConsultantSessionList: vi
		.fn()
		.mockResolvedValue({ sessions: [], total: 0 }),
	FETCH_ERRORS: { ABORT: 'ABORT' },
	SESSION_COUNT: 15
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: vi.fn().mockResolvedValue([])
}));
vi.mock('../../api/apiGetChatRoomById', () => ({
	apiGetChatRoomById: vi.fn().mockResolvedValue({ sessions: [] })
}));
vi.mock('../../api/apiUserDrafts', () => ({
	apiFetchUserDrafts: vi.fn().mockResolvedValue({ items: [] })
}));
vi.mock('../../api/apiGetDeletedAskerSessions', () => ({
	apiGetDeletedAskerSessions: vi.fn().mockResolvedValue([])
}));
vi.mock('./archiveDeletedAsker', () => ({ archiveDeletedAsker: vi.fn() }));
vi.mock('../../hooks/useWatcher', () => ({
	useWatcher: () => [vi.fn(), vi.fn(), false]
}));
vi.mock('../../hooks/useUnreadVersion', () => ({ useUnreadVersion: () => 0 }));
vi.mock('../../utils/liveChatToggle', () => ({
	useLiveChatAvailable: () => [true]
}));
vi.mock('../../services/matrixLiveEventBridge', () => ({
	matrixLiveEventBridge: {
		getClient: () => null,
		subscribe: () => () => undefined
	}
}));
/* #2494 *5: a test can pin the Supervision chip ("Fest"). */
const supervisionPin = vi.hoisted(() => ({ on: false }));
vi.mock('../../hooks/useDisplayFilter', async (importOriginal) => {
	const actual =
		await importOriginal<typeof import('../../hooks/useDisplayFilter')>();
	return {
		...actual,
		useDisplayFilter: (
			...args: Parameters<typeof actual.useDisplayFilter>
		) => {
			const result = actual.useDisplayFilter(...args);
			if (!supervisionPin.on) return result;
			return {
				...result,
				effective: {
					...result.effective,
					kinds: {
						...result.effective.kinds,
						supervision: {
							...result.effective.kinds?.supervision,
							pillMode: 'fixed'
						}
					}
				}
			};
		}
	};
});
vi.mock('./SessionsListToolbar', () => ({
	SessionsListToolbar: ({
		showSupervisionChip,
		onChipToggle,
		activeChip,
		onSearchChange,
		displayFilter
	}: {
		showSupervisionChip: boolean;
		onChipToggle: (chip: 'supervision') => void;
		activeChip: string | null;
		onSearchChange: (query: string) => void;
		displayFilter?: { label: string; onOpen: () => void };
	}) => (
		<>
			<output data-testid="active-chip">{activeChip ?? 'all'}</output>
			<input
				aria-label="case-search"
				onChange={(event) => onSearchChange(event.target.value)}
			/>
			{showSupervisionChip ? (
				<button onClick={() => onChipToggle('supervision')}>
					supervision-filter
				</button>
			) : null}
			{displayFilter ? (
				<button type="button" onClick={displayFilter.onOpen}>
					{displayFilter.label}
				</button>
			) : null}
		</>
	),
	buildArchiveTabPath: () => '/archive',
	buildCreateGroupChatPath: () => '/create'
}));
const futureState = vi.hoisted(() => ({ entries: [] as any[] }));
vi.mock('./timeline/useFutureEntries', () => ({
	FUTURE_MONTHS: 3,
	useFutureEntries: () => ({
		entries: futureState.entries,
		markCancelled: () => undefined
	})
}));
vi.mock('../sessionsListItem/SessionListItemSkeleton', () => ({
	SessionsListSkeleton: () => null
}));
vi.mock('../session/CaseHandoverCurtain', () => ({
	CaseHandoverCurtainView: (props: any) => (
		<div data-testid="batch-review">
			<button onClick={() => props.onReasonSelect('OTHER_EMERGENCY')}>
				reason
			</button>
			<button onClick={props.onNext}>next</button>
			{props.reasons.length > 0 && <span>reasons-loaded</span>}
			<button onClick={() => props.onExplanationChange('Cover')}>
				explanation
			</button>
			<button onClick={props.onSubmit}>submit-batch</button>
			<button onClick={props.onClearSelection}>clear-selection</button>
		</div>
	)
}));
const SessionRowId = () => {
	const { activeSession } = React.useContext(ActiveSessionContext);
	return (
		<span
			data-testid="session-row"
			data-language={activeSession?.language}
			data-queue-seconds={
				activeSession?.queuePresence?.secondsUntilRemoved
			}
		>
			{activeSession?.item?.id}
		</span>
	);
};
vi.mock('../sessionsListItem/SessionListItemComponent', () => ({
	SessionListItemComponent: (props: any) => {
		const { activeSession } = React.useContext(ActiveSessionContext);
		return (
			<div data-testid={`case-${activeSession?.item?.id}`}>
				<div data-testid={`selected-${props.index}`}>
					{String(props.caseHandoverSelected)}
				</div>
				<button
					onClick={() => props.onCaseHandoverSelect(props.index + 1)}
				>
					select-{props.index + 1}
				</button>
				<button onClick={props.onCaseHandoverBatchConfirm}>
					review-batch
				</button>
				<button onClick={props.onCaseHandoverBatchClose}>
					deselect-and-close
				</button>
				<SessionRowId />
			</div>
		);
	}
}));

const sessions = [1, 2].map((id) => ({
	session: {
		id,
		status: 'IN_PROGRESS',
		active: true,
		matrixRoomId: `!room-${id}:test`,
		topic: { id: 1, name: 'Topic' }
	},
	consultant: { id: 'c1' },
	user: { id: `u${id}` }
})) as any;

const TestSessionSource = ({
	children,
	fetched,
	value
}: React.PropsWithChildren<{
	fetched: boolean;
	value: React.ContextType<typeof SessionsDataContext>;
}>) =>
	fetched ? (
		<SessionsDataProvider>{children}</SessionsDataProvider>
	) : (
		<SessionsDataContext.Provider value={value}>
			{children}
		</SessionsDataContext.Provider>
	);

const sessionListPaths = {
	[SESSION_LIST_TYPES.MY_SESSION]: '/sessions/consultant/sessionView',
	[SESSION_LIST_TYPES.ENQUIRY]: '/sessions/consultant/sessionPreview'
};

const ListTree = ({
	rows = sessions,
	type = SESSION_LIST_TYPES.MY_SESSION,
	chip,
	supervisedByMe,
	consultant = false,
	initialPath,
	ready = true,
	fetched = false,
	uiPreferences,
	children
}: {
	rows?: typeof sessions;
	type?: SESSION_LIST_TYPES;
	chip?: 'liveChat';
	supervisedByMe?: boolean;
	consultant?: boolean;
	initialPath?: string;
	ready?: boolean;
	fetched?: boolean;
	uiPreferences?: Record<string, string>;
	children?: React.ReactNode;
} = {}) => (
	<MemoryRouter
		initialEntries={[
			initialPath ??
				sessionListPaths[type] + (chip ? `?chip=${chip}` : '')
		]}
	>
		<TenantContext.Provider value={{ tenant: { settings: {} } } as any}>
			<UserDataContext.Provider
				value={
					{
						userData: {
							userId: 'c1',
							uiPreferences,
							grantedAuthorities: consultant
								? [AUTHORITIES.CONSULTANT_DEFAULT]
								: []
						}
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={{ type, path: sessionListPaths[type] }}
				>
					<TestSessionSource
						fetched={fetched}
						value={{
							sessions: rows.map((raw) => ({
								...raw,
								session: {
									...raw.session,
									...(supervisedByMe === undefined
										? {}
										: { supervision: { supervisedByMe } })
								}
							})),
							ready,

							dispatch: vi.fn()
						}}
					>
						{children}
						<SessionListViewStateProvider>
							<SessionsList
								defaultLanguage="en"
								sessionTypes={[
									type === SESSION_LIST_TYPES.ENQUIRY
										? SESSION_TYPE_ENQUIRY
										: SESSION_TYPE_SESSION
								]}
							/>
						</SessionListViewStateProvider>
					</TestSessionSource>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</TenantContext.Provider>
	</MemoryRouter>
);

const renderList = () => render(<ListTree />);

describe('archiving a deleted chat from the list', () => {
	afterEach(cleanup);

	it.each([false, true])(
		'checks the active route after archiving (navigated away: %s)',
		async (navigatedAway) => {
			const formerSessionId = 77;
			const listPath = sessionListPaths[SESSION_LIST_TYPES.MY_SESSION];
			const otherConversation = `${listPath}/78`;
			const ArchiveRoute = () => (
				<>
					<output aria-label="Current route">
						{useLocation().pathname}
					</output>
					<Link to={otherConversation}>
						Open another conversation
					</Link>
				</>
			);
			vi.mocked(apiGetDeletedAskerSessions)
				.mockResolvedValueOnce([
					{ formerSessionId, deletedAt: '2026-11-16T09:30:00Z' }
				])
				.mockResolvedValueOnce([]);
			let completeArchive!: () => void;
			vi.mocked(archiveDeletedAsker).mockReturnValueOnce(
				new Promise<void>((resolve) => {
					completeArchive = resolve;
				})
			);

			render(
				<ListTree
					consultant
					initialPath={deletedAskerPath(formerSessionId)}
				>
					<ArchiveRoute />
				</ListTree>
			);
			fireEvent.click(
				await screen.findByRole('button', {
					name: 'groupChat.info.settings.headline'
				})
			);
			fireEvent.click(await screen.findByText('chatFlyout.archive'));
			expect(archiveDeletedAsker).toHaveBeenLastCalledWith(
				formerSessionId
			);
			if (navigatedAway)
				fireEvent.click(
					screen.getByRole('link', {
						name: 'Open another conversation'
					})
				);

			await act(async () => completeArchive());
			expect(screen.getByLabelText('Current route').textContent).toBe(
				navigatedAway ? otherConversation : listPath
			);
		}
	);
});

describe('SessionsList display filter before Matrix sync', () => {
	afterEach(cleanup);

	it.each([SESSION_LIST_TYPES.MY_SESSION, SESSION_LIST_TYPES.ENQUIRY])(
		'locks edits in %s without showing an upgrade notice',
		(type) => {
			render(<ListTree type={type} />);
			fireEvent.click(
				screen.getByRole('button', {
					name: 'notifications.displayFilter.button'
				})
			);
			const view = screen.getAllByRole('radio')[0] as HTMLButtonElement;
			expect(view.disabled).toBe(true);
			expect(
				screen.queryByText('notifications.displayFilter.readOnlyHint')
			).toBeNull();
		}
	);
});

describe('SessionsList case handover batch seam', () => {
	afterEach(cleanup);
	beforeEach(() => {
		vi.clearAllMocks();
		batchState.error = undefined;
		batchState.outcome = null;
		batchState.submitting = false;
	});

	it('passes the selected sessions to the bounded batch owner and retains partial failures', async () => {
		const view = renderList();
		await screen.findAllByText('select-1');
		fireEvent.click(screen.getAllByText('select-1')[0]);
		fireEvent.click(screen.getAllByText('select-2')[0]);
		fireEvent.click(screen.getAllByText('review-batch')[0]);
		await screen.findByText('reasons-loaded');
		fireEvent.click(await screen.findByText('reason'));
		fireEvent.click(screen.getByText('explanation'));
		fireEvent.click(screen.getByText('submit-batch'));

		expect(batchState.submit).toHaveBeenCalledWith(
			[1, 2],
			'OTHER_EMERGENCY',
			'Cover'
		);
		batchState.outcome = {
			granted: 1,
			pending: 0,
			denied: 0,
			failed: 1,
			unresolvedSessionIds: [2]
		};
		view.rerender(<ListTree />);
		await waitFor(() =>
			expect(screen.getAllByTestId('selected-1')[0].textContent).toBe(
				'true'
			)
		);
		expect(screen.getAllByTestId('selected-0')[0].textContent).toBe(
			'false'
		);
	});
	it('keeps the selection and pane while a batch request is in flight', async () => {
		const view = renderList();
		await screen.findAllByText('select-1');
		fireEvent.click(screen.getAllByText('select-1')[0]);
		await screen.findByTestId('batch-review');

		batchState.submitting = true;
		view.rerender(<ListTree />);
		fireEvent.click(screen.getByText('clear-selection'));
		fireEvent.click(screen.getAllByText('deselect-and-close')[0]);

		expect(batchState.close).not.toHaveBeenCalled();
		expect(screen.getByTestId('batch-review')).toBeTruthy();
		expect(screen.getAllByTestId('selected-0')[0].textContent).toBe('true');

		batchState.submitting = false;
		view.rerender(<ListTree />);
		fireEvent.click(screen.getByText('clear-selection'));
		expect(batchState.close).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(screen.queryByTestId('batch-review')).toBeNull()
		);
	});
});

describe('Supervision filter availability (#1306)', () => {
	afterEach(cleanup);
	it('does not offer supervision to a consultant with no assigned supervised case', async () => {
		render(<ListTree consultant />);
		await screen.findAllByText('select-1');
		expect(screen.queryByText('supervision-filter')).toBeNull();
	});
	it('lists Supervision in "Ansicht einstellen" before any case is supervised, so "Fest" can be chosen (#2494 *5)', async () => {
		render(<ListTree consultant />);
		await screen.findAllByText('select-1');
		expect(screen.queryByText('supervision-filter')).toBeNull();
		fireEvent.click(
			document.querySelector<HTMLButtonElement>(
				'button[type="button"]:not([aria-label])'
			)!
		);
		await waitFor(() =>
			expect(
				document.querySelector(
					'[data-cy="display-filter-row-supervision"]'
				)
			).not.toBeNull()
		);
	});
	it('offers supervision when the consultant has an explicitly supervised case', async () => {
		render(<ListTree consultant supervisedByMe />);
		expect(await screen.findByText('supervision-filter')).toBeTruthy();
	});
	it('clears a saved Supervision filter when the consultant has no supervised case', async () => {
		render(
			<ListTree
				consultant
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('all')
		);
	});
	it('clears Supervision when the last assignment disappears', async () => {
		const view = render(
			<ListTree
				consultant
				supervisedByMe
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe(
				'supervision'
			)
		);
		view.rerender(
			<ListTree
				consultant
				supervisedByMe={false}
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('all')
		);
	});
	it('preserves a bookmarked filter until the session source is ready', async () => {
		const view = render(
			<ListTree
				consultant
				ready={false}
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		view.rerender(
			<ListTree
				consultant
				supervisedByMe
				ready
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		expect(await screen.findByText('supervision-filter')).toBeTruthy();
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
	});
});

describe('Supervision filter over fetched pages (#1306)', () => {
	const getList = vi.mocked(apiGetConsultantSessionList);
	const ordinary = (id: number) => ({
		...sessions[0],
		session: {
			...sessions[0].session,
			id,
			matrixRoomId: `!paged-${id}:test`
		},
		user: { id: `u${id}` }
	});
	const page = (offset: number) =>
		Array.from({ length: SESSION_COUNT }, (_, i) =>
			ordinary(offset + i + 1)
		);
	beforeEach(() => {
		getList.mockReset();
		getList.mockResolvedValue({ sessions: [], total: 0 });
		batchState.outcome = null;
		batchState.error = undefined;
		batchState.submitting = false;
	});
	afterEach(() => {
		cleanup();
		getList.mockResolvedValue({ sessions: [], total: 0 });
	});
	it('does not automatically scan remaining pages for an unmatched ordinary text search', async () => {
		const total = SESSION_COUNT * 3;
		getList.mockResolvedValue({ sessions: page(0), total });
		render(<ListTree consultant fetched />);
		expect(await screen.findByTestId('case-1')).toBeTruthy();
		await act(async () => {
			fireEvent.change(screen.getByLabelText('case-search'), {
				target: { value: 'no-such-counselling-case' }
			});
		});
		expect(screen.queryByTestId('case-1')).toBeNull();
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0
		]);
	});
	it('lets the counsellor select Supervision before its first case is loaded', async () => {
		const total = SESSION_COUNT + 1;
		const supervised = {
			...ordinary(total),
			session: {
				...ordinary(total).session,
				supervision: { supervisedByMe: true }
			}
		};
		getList.mockResolvedValueOnce({ sessions: page(0), total });
		getList.mockResolvedValueOnce({ sessions: [supervised], total });
		render(<ListTree consultant fetched />);
		expect(await screen.findByTestId('case-1')).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', { name: 'supervision-filter' })
		);
		expect(await screen.findByTestId(`case-${total}`)).toBeTruthy();
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0,
			SESSION_COUNT
		]);
	});
	it('discovers an unmarked legacy case on a later page and retains the saved filter', async () => {
		const total = SESSION_COUNT + 1;
		const legacy = {
			...ordinary(total),
			consultant: { id: 'legacy-owner' }
		};
		getList.mockResolvedValueOnce({ sessions: page(0), total });
		getList.mockResolvedValueOnce({ sessions: [legacy], total });
		render(
			<ListTree
				consultant
				fetched
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		expect(await screen.findByTestId(`case-${total}`)).toBeTruthy();
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		expect(screen.getByText('supervision-filter')).toBeTruthy();
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0,
			SESSION_COUNT
		]);
	});
	it('loads beyond two full ordinary pages without scrolling and retains the bookmarked filter until its assignment arrives', async () => {
		const total = SESSION_COUNT * 2 + 1;
		let finish!: (
			value: Awaited<ReturnType<typeof apiGetConsultantSessionList>>
		) => void;
		getList.mockResolvedValueOnce({ sessions: page(0), total });
		getList.mockResolvedValueOnce({ sessions: page(SESSION_COUNT), total });
		getList.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				})
		);
		render(
			<ListTree
				consultant
				fetched
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		await waitFor(() => expect(getList).toHaveBeenCalledTimes(3));
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		const supervised = ordinary(total);
		supervised.session.supervision = {
			supervisedByMe: true,
			supervisorConsultantIds: ['c1']
		};
		await act(async () => finish({ sessions: [supervised], total }));
		expect(await screen.findByTestId(`case-${total}`)).toBeTruthy();
		expect(screen.queryByTestId('case-1')).toBeNull();
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0,
			SESSION_COUNT,
			SESSION_COUNT * 2
		]);
	});
	it('clears an unavailable bookmark only after all pages are exhausted', async () => {
		const total = SESSION_COUNT + 1;
		getList.mockResolvedValueOnce({ sessions: page(0), total });
		getList.mockResolvedValueOnce({ sessions: [ordinary(total)], total });
		render(
			<ListTree
				consultant
				fetched
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		await waitFor(() => expect(getList).toHaveBeenCalledTimes(2));
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('all')
		);
		expect(screen.getByTestId(`case-${total}`)).toBeTruthy();
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0,
			SESSION_COUNT
		]);
	});
	it('stops the supervision scan when the last row disappears before offset 15', async () => {
		getList.mockResolvedValueOnce({ sessions: page(0), total: 16 });
		getList.mockRejectedValueOnce(new Error('EMPTY'));
		await act(async () => {
			render(
				<ListTree
					consultant
					fetched
					initialPath="/sessions/consultant/sessionView?chip=supervision"
				/>
			);
		});
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0, 15
		]);
		expect(screen.getByTestId('active-chip').textContent).toBe('all');
		expect(screen.getByTestId('case-1')).toBeTruthy();
	});
	it("keeps a counsellor's chosen chip for their own supervised case once all pages loaded (#2494 *5)", async () => {
		const own = ordinary(1) as any;
		own.consultant = { ...(own.consultant ?? {}), id: 'c1' };
		own.session.supervision = {
			supervisedByMe: false,
			supervisorConsultantIds: ['c9']
		};
		getList.mockResolvedValueOnce({ sessions: [own], total: 1 });
		render(
			<ListTree
				consultant
				fetched
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		expect(await screen.findByTestId('case-1')).toBeTruthy();
		await act(async () => {
			await new Promise((resolve) => setTimeout(resolve, 50));
		});
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
	});
	it('keeps paging for supervision rows while the chip is only pinned (#2494 *5)', async () => {
		supervisionPin.on = true;
		try {
			const total = SESSION_COUNT + 1;
			// The first page holds only deleted people: the list drops them,
			// so no row asks for the next page except the supervision scan.
			const deletedOnly = page(0).map((raw) => ({
				...raw,
				user: { ...raw.user, deleted: true }
			}));
			getList.mockResolvedValueOnce({ sessions: deletedOnly, total });
			const supervised = ordinary(total);
			supervised.session.supervision = { supervisedByMe: true };
			getList.mockResolvedValueOnce({ sessions: [supervised], total });
			render(
				<ListTree
					consultant
					fetched
					initialPath="/sessions/consultant/sessionView?chip=supervision"
				/>
			);
			expect(await screen.findByTestId(`case-${total}`)).toBeTruthy();
			expect(
				getList.mock.calls.map(([request]) => request.offset)
			).toEqual([0, SESSION_COUNT]);
		} finally {
			supervisionPin.on = false;
		}
	});

	it('retains the bookmarked filter after a failed page and retries that offset', async () => {
		const total = SESSION_COUNT + 1;
		getList.mockResolvedValueOnce({ sessions: page(0), total });
		getList.mockRejectedValueOnce(new Error('page unavailable'));
		const supervised = ordinary(total);
		supervised.session.supervision = { supervisedByMe: true };
		getList.mockResolvedValueOnce({ sessions: [supervised], total });
		render(
			<ListTree
				consultant
				fetched
				initialPath="/sessions/consultant/sessionView?chip=supervision"
			/>
		);
		const retry = await screen.findByText('sessionList.reloadButton.label');
		expect(screen.getByTestId('active-chip').textContent).toBe(
			'supervision'
		);
		fireEvent.click(retry);
		expect(await screen.findByTestId(`case-${total}`)).toBeTruthy();
		expect(getList.mock.calls.map(([request]) => request.offset)).toEqual([
			0,
			SESSION_COUNT,
			SESSION_COUNT
		]);
	});
});

describe('SessionsList future zone (ADR-021)', () => {
	afterEach(() => {
		cleanup();
		futureState.entries = [];
	});

	it('shows no zone without planned appointments', async () => {
		renderList();
		await screen.findAllByText('select-1');
		expect(
			document.querySelector('[data-cy="sessions-list-timeline"]')
		).toBeNull();
	});

	it('shows a booking without a room as its own pill above "Jetzt"', async () => {
		futureState.entries = [
			{
				key: 'booking-7',
				kind: 'one-to-one',
				title: 'Ratsuchende A',
				start: new Date(Date.now() + 86_400_000),
				modality: 'video',
				canDuplicate: false,
				booking: { id: 7, uid: 'uid-7' }
			}
		];
		renderList();
		await screen.findAllByText('select-1');
		const zone = document.querySelector(
			'[data-cy="sessions-list-timeline"]'
		);
		expect(zone).not.toBeNull();
		expect(
			zone!.querySelector(
				'[data-cy="timeline-entry"][data-unmapped="true"]'
			)?.textContent
		).toContain('Ratsuchende A');
		expect(zone!.querySelector('[data-cy="timeline-now"]')).not.toBeNull();
	});
});

describe('SessionsList first enquiry order', () => {
	afterEach(cleanup);

	const firstRequest = (
		id: number,
		createDate: string,
		conversationType: string
	) => ({
		session: { id, createDate, conversationType, status: STATUS_ENQUIRY },
		user: { id: `u${id}` }
	});
	const rows = [
		firstRequest(20, '2026-11-04T12:04:00Z', 'LIVE_CHAT'),
		firstRequest(41, '2026-11-04T12:01:00Z', 'AGENCY_COUNSELLING'),
		firstRequest(10, '2026-11-04T12:02:00.000', 'LIVE_CHAT'),
		firstRequest(2, '2026-11-04T12:02:00Z', 'LIVE_CHAT'),
		firstRequest(42, '2026-11-04T12:03:00Z', 'AGENCY_COUNSELLING')
	];
	const renderedRowIds = async () =>
		(await screen.findAllByTestId('session-row')).map(
			(row) => row.textContent
		);

	it('puts the oldest Live Chat first with numeric ID ties', async () => {
		render(
			<ListTree
				rows={rows}
				type={SESSION_LIST_TYPES.ENQUIRY}
				chip="liveChat"
			/>
		);

		expect(await renderedRowIds()).toEqual(['2', '10', '20']);
	});

	it('keeps the newest Mail enquiry first', async () => {
		render(<ListTree rows={rows} type={SESSION_LIST_TYPES.ENQUIRY} />);

		expect(await renderedRowIds()).toEqual(['42', '41']);
	});
});

describe('SessionsList enquiry pagination', () => {
	const fixture = conversationSessionListItem('!guest:test');
	const agencyRows = (start: number, size: number): ListItemInterface[] =>
		Array.from({ length: size }, (_, i) => ({
			session: {
				...fixture.session,
				matrixRoomId: `!agency-${start + i + 1}:test`,
				id: start + i + 1,
				status: STATUS_ENQUIRY,
				conversationType: 'AGENCY_COUNSELLING'
			},
			user: { ...fixture.user, username: `u${start + i + 1}` }
		}));
	const registered: ListItemInterface = {
		session: {
			...fixture.session,
			id: 7,
			status: STATUS_ENQUIRY,
			conversationType: 'LIVE_CHAT'
		},
		user: fixture.user,
		language: 'de'
	};
	const anonymous = {
		...registered,
		language: 'en',
		queuePresence: { asleep: false, secondsUntilRemoved: 700 }
	};
	const second = {
		...anonymous,
		session: { ...anonymous.session, id: 8, matrixRoomId: '!second:test' }
	};
	const initialPage = {
		sessions: [anonymous, second],
		total: 2,
		count: 2,
		offset: 0
	};
	const roomPair = {
		sessions: [registered, { ...registered, session: second.session }]
	};

	beforeEach(() => {
		vi.mocked(apiGetSessionRoomsByRoomIds).mockClear();
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
		document.cookie = 'keycloak=; max-age=0';
		vi.mocked(apiGetConsultantSessionList).mockReset();
		vi.mocked(apiGetConsultantSessionList).mockResolvedValue({
			sessions: [],
			total: 0,
			count: 0,
			offset: 0
		});
	});

	const renderQueue = async (nextError?: string, total = 1) => {
		const getList = vi.mocked(apiGetConsultantSessionList).mockReset();
		getList.mockResolvedValueOnce({
			sessions: [anonymous],
			total,
			count: 1,
			offset: 0
		});
		if (nextError) getList.mockRejectedValueOnce(new Error(nextError));
		await act(async () => {
			render(
				<ListTree
					consultant
					fetched
					type={SESSION_LIST_TYPES.ENQUIRY}
					chip="liveChat"
				/>
			);
		});
		expect(screen.getByTestId('session-row').dataset.queueSeconds).toBe(
			'700'
		);
		return getList;
	};

	const deferRoomLookup = () => {
		const rooms = Promise.withResolvers<{
			sessions: ListItemInterface[];
		}>();
		vi.mocked(apiGetSessionRoomsByRoomIds).mockReturnValueOnce(
			rooms.promise
		);
		return async () => {
			await act(async () => rooms.resolve({ sessions: [registered] }));
			expect(screen.queryByTestId('session-row')).toBeNull();
			expect(
				vi.mocked(apiGetSessionRoomsByRoomIds).mock.lastCall[1]?.aborted
			).toBe(true);
		};
	};

	const refreshQueue = async () => {
		await act(async () =>
			messageEventEmitter.emit({ refreshEnquiryList: true })
		);
		expect(screen.queryByTestId('session-row')).toBeNull();
	};

	const renderPair = async () => {
		await act(async () => {
			render(
				<ListTree
					consultant
					fetched
					type={SESSION_LIST_TYPES.ENQUIRY}
					chip="liveChat"
				/>
			);
		});
		expect(screen.getAllByTestId('session-row')).toHaveLength(2);
	};

	it('does not reinsert a removed enquiry from the initial two-room lookup', async () => {
		const rooms = Promise.withResolvers<typeof roomPair>();
		vi.mocked(apiGetSessionRoomsByRoomIds).mockReturnValueOnce(
			rooms.promise
		);
		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce(initialPage);
		await renderPair();
		act(() => messageEventEmitter.emit({ sessionId: 7 }));
		expect(screen.queryByTestId('case-7')).toBeNull();
		await act(async () => rooms.resolve(roomPair));
		expect(screen.queryByTestId('case-7')).toBeNull();
		expect(screen.getByTestId('session-row').dataset.language).toBe('de');
	});

	const reassigned = {
		...anonymous,
		session: { ...anonymous.session, id: 9 }
	};
	const moved = {
		...anonymous,
		session: { ...anonymous.session, matrixRoomId: '!new:test' }
	};
	it.each([
		{ change: 'removed', next: [second] },
		{ change: 'same session with a new room', next: [second, moved] },
		{ change: 'same room with a new session', next: [second, reassigned] },
		{
			change: 'missing room reassigned',
			next: [second, reassigned],
			missing: true
		},
		{
			change: 'missing room still assigned',
			next: [second, anonymous],
			missing: true
		}
	])(
		'applies only matching rows from an older two-room batch after a refresh ($change)',
		async ({ next, missing }) => {
			vi.useFakeTimers();
			const fresh = Promise.withResolvers<typeof initialPage>();
			const rooms = Promise.withResolvers<typeof roomPair>();
			const getList = vi
				.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage)
				.mockReturnValueOnce(fresh.promise);
			vi.mocked(apiGetSessionRoomsByRoomIds)
				.mockResolvedValueOnce({ sessions: [] })
				.mockReturnValueOnce(rooms.promise);
			await renderPair();
			await act(async () => {
				messageEventEmitter.emit({ refreshEnquiryList: true });
				for (const { session } of initialPage.sessions) {
					messageEventEmitter.emit({ roomId: session.matrixRoomId });
				}
				await vi.advanceTimersByTimeAsync(300);
			});
			const roomSignal = vi.mocked(apiGetSessionRoomsByRoomIds).mock
				.lastCall[1];
			expect(getList.mock.calls[0][0].signal.aborted).toBe(true);
			expect(getList.mock.calls[1][0].signal.aborted).toBe(false);
			expect(roomSignal.aborted).toBe(false);
			await act(async () =>
				fresh.resolve({
					sessions: next,
					total: next.length,
					count: next.length,
					offset: 0
				})
			);
			if (missing) {
				// A batch omitting the first room causes a final single-room check.
				vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValueOnce({
					sessions: []
				});
			}
			await act(async () =>
				rooms.resolve(
					missing
						? { sessions: roomPair.sessions.slice(1) }
						: roomPair
				)
			);
			expect(roomSignal.aborted).toBe(false);
			const visible = screen.getAllByTestId('session-row');
			const expected = missing
				? next.filter((row) => row !== anonymous)
				: next;
			expect(visible.map((row) => row.textContent).sort()).toEqual(
				expected.map(({ session }) => String(session.id)).sort()
			);
			for (const row of visible) {
				expect(row.dataset.language).toBe(
					row.textContent === '8' ? 'de' : 'en'
				);
				expect(row.dataset.queueSeconds).toBe('700');
			}
		}
	);

	it.each([SESSION_LIST_TYPES.ENQUIRY, SESSION_LIST_TYPES.MY_SESSION])(
		'applies an earlier room removal while paging through %s',
		async (type) => {
			vi.useFakeTimers();
			const first =
				type === SESSION_LIST_TYPES.ENQUIRY ? anonymous : fixture;
			const next =
				type === SESSION_LIST_TYPES.ENQUIRY
					? second
					: {
							...fixture,
							session: {
								...fixture.session,
								id: 42,
								matrixRoomId: '!next:test'
							}
						};
			const rooms = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			const lookup = vi
				.mocked(apiGetSessionRoomsByRoomIds)
				.mockReset()
				.mockResolvedValue({ sessions: [] });
			const page = (row: ListItemInterface, offset: number) => ({
				sessions: [row],
				total: 16,
				count: 1,
				offset
			});
			const pages = vi
				.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(page(first, 0))
				.mockResolvedValueOnce(page(next, 15));
			await act(async () => {
				render(
					<ListTree
						consultant
						fetched
						type={type}
						chip={
							type === SESSION_LIST_TYPES.ENQUIRY
								? 'liveChat'
								: undefined
						}
					>
						<SessionsDataContext.Consumer>
							{({ sessions }) => (
								<output data-testid="stored-ids">
									{sessions
										.map((row) => row.session.id)
										.join(',')}
								</output>
							)}
						</SessionsDataContext.Consumer>
					</ListTree>
				);
			});
			expect(pages).toHaveBeenCalledTimes(1);
			expect(lookup).toHaveBeenCalledTimes(1);
			lookup.mockReturnValueOnce(rooms.promise);
			await act(async () => {
				messageEventEmitter.emit({
					roomId: first.session.matrixRoomId
				});
				await vi.advanceTimersByTimeAsync(300);
			});
			expect(lookup).toHaveBeenCalledTimes(2);
			const [ids, signal, current] = lookup.mock.lastCall;
			expect(ids).toEqual([first.session.matrixRoomId]);
			expect(current()).toBe(true);
			expect(pages).toHaveBeenCalledTimes(1);
			await act(async () => {
				fireEvent.scroll(
					screen.getByRole('list', {
						name: 'sessionList.view.headline'
					})
				);
			});
			expect(pages.mock.calls.map(([arg]) => arg.offset)).toEqual([
				0, 15
			]);
			const stored = screen.getByTestId('stored-ids');
			expect(stored.textContent).toBe(
				[first.session.id, next.session.id].join(',')
			);
			await act(async () => rooms.resolve({ sessions: [] }));
			expect(stored.textContent).toBe(String(next.session.id));
			expect(signal.aborted).toBe(false);

			pages.mockResolvedValueOnce({
				sessions: [],
				total: 0,
				count: 0,
				offset: 0
			});
			await act(async () => {
				messageEventEmitter.emit({
					refreshEnquiryList: type === SESSION_LIST_TYPES.ENQUIRY,
					refreshSessionList: type === SESSION_LIST_TYPES.MY_SESSION
				});
			});
			expect(signal.aborted).toBe(true);
			expect(current()).toBe(false);
		}
	);

	it('discards an event-driven room lookup overtaken by an empty refresh', async () => {
		vi.useFakeTimers();
		vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValueOnce({
			sessions: []
		});
		const finishRoomLookup = deferRoomLookup();
		await renderQueue('EMPTY');
		await act(async () => {
			messageEventEmitter.emit({
				roomId: registered.session.matrixRoomId
			});
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(apiGetSessionRoomsByRoomIds).toHaveBeenCalledTimes(2);
		await refreshQueue();
		await finishRoomLookup();
	});

	it('clears loaded enquiries when the account changes before a room lookup returns', async () => {
		const signIn = (sub: string) => {
			document.cookie = `keycloak=h.${btoa(JSON.stringify({ sub }))}.s`;
			window.dispatchEvent(new Event(AUTH_SESSION_CHANGE_EVENT));
		};
		signIn('first');
		const finishRoomLookup = deferRoomLookup();
		await renderQueue();
		act(() => signIn('second'));
		expect(screen.queryByTestId('session-row')).toBeNull();
		await finishRoomLookup();
	});

	it.each(['EMPTY', 'FORBIDDEN', 'UNAUTHORIZED'])(
		'discards late room state after a newer %s refresh',
		async (message) => {
			const finishRoomLookup = deferRoomLookup();
			await renderQueue(message);
			await refreshQueue();
			await finishRoomLookup();
		}
	);

	it('clears already loaded enquiries on a denied next page', async () => {
		const getList = await renderQueue('FORBIDDEN', 16);
		await act(async () => {
			fireEvent.scroll(
				screen.getByRole('list', { name: 'sessionList.view.headline' })
			);
		});
		expect(getList.mock.calls.map(([arg]) => arg.offset)).toEqual([0, 15]);
		expect(screen.queryByTestId('session-row')).toBeNull();
	});

	it('keeps the confirmed first page if a later chip-scan page disappears', async () => {
		const getList = vi.mocked(apiGetConsultantSessionList).mockReset();
		getList.mockResolvedValueOnce({
			sessions: agencyRows(0, SESSION_COUNT),
			total: 16,
			count: SESSION_COUNT,
			offset: 0
		});
		getList.mockRejectedValueOnce(new Error('EMPTY'));
		await act(async () => {
			render(
				<ListTree
					consultant
					fetched
					type={SESSION_LIST_TYPES.ENQUIRY}
					chip="liveChat"
				>
					<SessionsDataContext.Consumer>
						{({ sessions }) => (
							<output data-testid="loaded-rows">
								{sessions.length}
							</output>
						)}
					</SessionsDataContext.Consumer>
				</ListTree>
			);
		});
		expect(getList.mock.calls.map(([arg]) => arg.offset)).toEqual([0, 15]);
		expect(screen.getByTestId('loaded-rows').textContent).toBe('15');
	});

	it.each(['registered', 'anonymous'])(
		'keeps queue presence and registered fields when the %s row arrives on the first page',
		async (first) => {
			const getList = vi.mocked(apiGetConsultantSessionList).mockReset();
			getList.mockImplementation(async ({ offset = 0 }) => ({
				sessions: [
					(offset === 0) === (first === 'registered')
						? registered
						: anonymous
				],
				total: 16,
				offset,
				count: 1
			}));
			await act(async () => {
				render(
					<ListTree
						consultant
						fetched
						type={SESSION_LIST_TYPES.ENQUIRY}
						chip="liveChat"
					/>
				);
			});
			await act(async () => {
				fireEvent.scroll(
					screen.getByRole('list', {
						name: 'sessionList.view.headline'
					})
				);
			});
			expect(getList.mock.calls.map(([arg]) => arg.offset)).toContain(15);
			const row = screen.getByTestId('session-row');
			expect(row.dataset.language).toBe('de');
			expect(row.dataset.queueSeconds).toBe('700');
		}
	);

	it('advances by the requested window even when two feeds return twice as many rows', async () => {
		vi.mocked(apiGetConsultantSessionList).mockReset();
		vi.mocked(apiGetConsultantSessionList).mockImplementation(
			async ({ offset = 0, count = SESSION_COUNT }) => ({
				sessions: agencyRows(offset * 2, count * 2),
				total: 900,
				count: count * 2,
				offset
			})
		);
		render(
			<ListTree
				rows={[]}
				type={SESSION_LIST_TYPES.ENQUIRY}
				chip="liveChat"
			/>
		);
		await waitFor(() =>
			expect(
				vi
					.mocked(apiGetConsultantSessionList)
					.mock.calls.some(([arg]) => arg.offset === 135)
			).toBe(true)
		);
		const offsets = vi
			.mocked(apiGetConsultantSessionList)
			.mock.calls.map(([arg]) => arg.offset);
		expect([...new Set(offsets)]).toEqual([
			0, 15, 30, 45, 60, 75, 90, 105, 120, 135
		]);
	});
});

describe('"Meine Gespräche" favourite filter (#2558 E3)', () => {
	afterEach(cleanup);

	it('opens with the saved favourite when the URL names no chip', async () => {
		render(
			<ListTree consultant uiPreferences={{ listFilter: 'unread' }} />
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('unread')
		);
	});

	it('lets an explicit ?chip= win over the favourite', async () => {
		render(
			<ListTree
				consultant
				uiPreferences={{ listFilter: 'unread' }}
				initialPath="/sessions/consultant/sessionView?chip=liveChat"
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe(
				'liveChat'
			)
		);
	});

	it('applies the favourite when switching from Anfragen', async () => {
		const view = render(
			<ListTree
				consultant
				type={SESSION_LIST_TYPES.ENQUIRY}
				uiPreferences={{ listFilter: 'unread' }}
			/>
		);
		view.rerender(
			<ListTree
				consultant
				type={SESSION_LIST_TYPES.MY_SESSION}
				uiPreferences={{ listFilter: 'unread' }}
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('unread')
		);
	});

	it('drops the favourite when switching to Anfragen (review on #2631)', async () => {
		const view = render(
			<ListTree consultant uiPreferences={{ listFilter: 'unread' }} />
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('unread')
		);
		view.rerender(
			<ListTree
				consultant
				type={SESSION_LIST_TYPES.ENQUIRY}
				uiPreferences={{ listFilter: 'unread' }}
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe('nearby')
		);
	});

	it('keeps an explicit ?chip= when switching to Anfragen', async () => {
		const path = '/sessions/consultant/sessionView?chip=liveChat';
		const view = render(
			<ListTree
				consultant
				uiPreferences={{ listFilter: 'unread' }}
				initialPath={path}
			/>
		);
		view.rerender(
			<ListTree
				consultant
				type={SESSION_LIST_TYPES.ENQUIRY}
				uiPreferences={{ listFilter: 'unread' }}
				initialPath={path}
			/>
		);
		await waitFor(() =>
			expect(screen.getByTestId('active-chip').textContent).toBe(
				'liveChat'
			)
		);
	});
});
