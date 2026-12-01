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
import { STATUS_ENQUIRY } from '../../globalState/interfaces';
import {
	SESSION_LIST_TYPES,
	SESSION_TYPE_SESSION
} from '../session/sessionHelpers';
import { SessionListViewStateProvider } from './SessionListViewStateContext';
import { SessionsList } from './SessionsList';
import { apiGetConsultantSessionList, SESSION_COUNT } from '../../api';
import { apiGetDeletedAskerSessions } from '../../api/apiGetDeletedAskerSessions';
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
	SESSION_COUNT: 30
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
vi.mock('../../services/messageEventEmitter', () => ({
	messageEventEmitter: { on: vi.fn(), off: vi.fn() }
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
	return <span data-testid="session-row">{activeSession?.item?.id}</span>;
};
vi.mock('../sessionsListItem/SessionListItemComponent', () => ({
	SessionListItemComponent: (props: any) => {
		const { activeSession } = React.useContext(ActiveSessionContext);
		return (
			<div data-testid={`case-${activeSession?.item?.id}`}>
				<div data-testid={`selected-${props.index}`}>
					{String(props.caseHandoverSelected)}
				</div>
				<button onClick={props.onCaseHandoverBatchStart}>
					start-batch
				</button>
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
		{children}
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
						<SessionListViewStateProvider>
							<SessionsList
								defaultLanguage="en"
								sessionTypes={[SESSION_TYPE_SESSION] as any}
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
		await screen.findAllByText('start-batch');
		fireEvent.click(screen.getAllByText('start-batch')[0]);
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
		await screen.findAllByText('start-batch');
		fireEvent.click(screen.getAllByText('start-batch')[0]);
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
		await screen.findAllByText('start-batch');
		expect(screen.queryByText('supervision-filter')).toBeNull();
	});
	it('lists Supervision in "Ansicht einstellen" before any case is supervised, so "Fest" can be chosen (#2494 *5)', async () => {
		render(<ListTree consultant />);
		await screen.findAllByText('start-batch');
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
		await screen.findAllByText('start-batch');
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
		await screen.findAllByText('start-batch');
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
	afterEach(() => {
		cleanup();
		vi.mocked(apiGetConsultantSessionList).mockReset();
		vi.mocked(apiGetConsultantSessionList).mockResolvedValue({
			sessions: [],
			total: 0,
			count: 30,
			offset: 0
		});
	});

	it('advances the requested window and stops after ten pages when no Live Chat matches', async () => {
		vi.mocked(apiGetConsultantSessionList).mockReset();
		vi.mocked(apiGetConsultantSessionList).mockImplementation(
			async ({ offset = 0, count = 30 }) => ({
				sessions: Array.from({ length: 30 }, (_, i) => ({
					session: {
						id: offset + i + 1,
						status: STATUS_ENQUIRY,
						conversationType: 'AGENCY_COUNSELLING'
					},
					user: { id: `u${offset + i}` }
				})) as any,
				total: 900,
				count,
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
					.mock.calls.some(([arg]) => arg.offset === 270)
			).toBe(true)
		);
		const offsets = vi
			.mocked(apiGetConsultantSessionList)
			.mock.calls.map(([arg]) => arg.offset);
		expect([...new Set(offsets)]).toEqual([
			0, 30, 60, 90, 120, 150, 180, 210, 240, 270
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
