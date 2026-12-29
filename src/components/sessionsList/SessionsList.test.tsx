// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	renderHook,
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
	SET_SESSIONS,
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
	SESSION_TYPE_GROUP,
	SESSION_TYPE_SESSION
} from '../session/sessionHelpers';
import { SessionListViewStateProvider } from './SessionListViewStateContext';
import { SessionsList } from './SessionsList';
import { useRoomLookups } from './useRoomLookups';
import { apiGetConsultantSessionList, SESSION_COUNT } from '../../api';
import { apiGetDeletedAskerSessions } from '../../api/apiGetDeletedAskerSessions';
import { apiGetChatRoomById } from '../../api/apiGetChatRoomById';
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
vi.mock('../../hooks/useUnreadVersion', () => ({ useUnreadVersion: () => 0 }));
const liveChatState = vi.hoisted(() => ({ available: true }));
vi.mock('../../utils/liveChatToggle', () => ({
	useLiveChatAvailable: () => [liveChatState.available]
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
		onChipToggle: (chip: 'supervision' | 'nearby') => void;
		activeChip: string | null;
		onSearchChange: (query: string) => void;
		displayFilter?: { label: string; onOpen: () => void };
	}) => (
		<>
			<output data-testid="active-chip">{activeChip ?? 'all'}</output>
			<button onClick={() => onChipToggle('nearby')}>mail-filter</button>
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
								sessionTypes={
									type === SESSION_LIST_TYPES.ENQUIRY
										? [SESSION_TYPE_ENQUIRY]
										: [
												SESSION_TYPE_SESSION,
												SESSION_TYPE_GROUP
											]
								}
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
			// The first page holds only people the counsellor does not
			// supervise, so no row asks for the next page except the
			// supervision scan.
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
		render(
			<ListTree
				rows={rows}
				type={SESSION_LIST_TYPES.ENQUIRY}
				initialPath="/sessions/consultant/sessionPreview?chip=nearby"
			/>
		);

		expect(await renderedRowIds()).toEqual(['42', '41']);
	});

	it('starts with the guest who waits longest when every kind shows', async () => {
		render(<ListTree rows={rows} type={SESSION_LIST_TYPES.ENQUIRY} />);

		expect((await renderedRowIds())[0]).toBe('2');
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
		vi.mocked(apiGetSessionRoomsByRoomIds)
			.mockReset()
			.mockResolvedValue({ sessions: [] });
		vi.mocked(apiGetChatRoomById)
			.mockReset()
			.mockResolvedValue({ sessions: [] });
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

	const notifyRooms = async (...rows: ListItemInterface[]) => {
		await act(async () => {
			for (const { session } of rows) {
				messageEventEmitter.emit({ roomId: session.matrixRoomId });
			}
			await vi.advanceTimersByTimeAsync(300);
		});
	};
	const languageOf = (id: number) =>
		screen
			.getAllByTestId('session-row')
			.find((row) => row.textContent === String(id))?.dataset.language;

	it.each(['initial batch', 'event batch', 'event removal'] as const)(
		'keeps a newer room update when an older %s arrives last',
		async (older) => {
			vi.useFakeTimers();
			const late = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			const lookup = vi.mocked(apiGetSessionRoomsByRoomIds).mockReset();
			const initial = older === 'initial batch';
			const removal = older === 'event removal';
			if (!initial) lookup.mockResolvedValueOnce({ sessions: [] });
			lookup.mockReturnValueOnce(late.promise).mockResolvedValueOnce({
				sessions: [{ ...registered, language: 'fr' }]
			});
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage);
			await renderPair();
			if (!initial) {
				if (removal) await notifyRooms(registered);
				else await notifyRooms(registered, second);
			}
			await notifyRooms(registered);
			expect(lookup).toHaveBeenCalledTimes(initial ? 2 : 3);
			expect(languageOf(7)).toBe('fr');
			expect(languageOf(8)).toBe('en');
			await act(async () =>
				late.resolve(removal ? { sessions: [] } : roomPair)
			);
			expect(languageOf(7)).toBe('fr');
			expect(languageOf(8)).toBe(removal ? 'en' : 'de');
		}
	);

	it('uses an earlier answer while a newer room request is pending', async () => {
		vi.useFakeTimers();
		const first = Promise.withResolvers<typeof roomPair>();
		const next = Promise.withResolvers<typeof roomPair>();
		vi.mocked(apiGetSessionRoomsByRoomIds)
			.mockReset()
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(next.promise);
		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce(initialPage);
		await renderPair();
		await notifyRooms(registered);
		await act(async () => first.resolve(roomPair));
		expect(languageOf(7)).toBe('de');
		await act(async () =>
			next.resolve({ sessions: [{ ...registered, language: 'fr' }] })
		);
		expect(languageOf(7)).toBe('fr');
	});

	it.each(['room lookup', 'session event'])(
		'does not restore an active session removed by a newer %s',
		async (source) => {
			vi.useFakeTimers();
			const late = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			vi.mocked(apiGetSessionRoomsByRoomIds)
				.mockReset()
				.mockReturnValueOnce(late.promise)
				.mockResolvedValueOnce({ sessions: [] });
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce({
					sessions: [fixture],
					total: 1,
					count: 1,
					offset: 0
				});
			await act(async () => {
				render(
					<ListTree consultant fetched>
						<SessionsDataContext.Consumer>
							{({ sessions }) => (
								<output data-testid="active-sessions">
									{sessions.length}
								</output>
							)}
						</SessionsDataContext.Consumer>
					</ListTree>
				);
			});
			const stored = screen.getByTestId('active-sessions');
			expect(stored.textContent).toBe('1');
			if (source === 'room lookup') await notifyRooms(fixture);
			else
				act(() =>
					messageEventEmitter.emit({ sessionId: fixture.session.id })
				);
			expect(stored.textContent).toBe('0');
			await act(async () => late.resolve({ sessions: [fixture] }));
			expect(stored.textContent).toBe('0');
		}
	);

	it.each([
		{ reason: 'timeout', error: new Error('TIMEOUT'), visible: true },
		{
			reason: 'temporary outage',
			error: new Response(null, { status: 503 }),
			visible: true
		},
		{ reason: 'closed room', error: new Error('EMPTY'), visible: false },
		{
			reason: 'denied request',
			error: new Response(null, { status: 403 }),
			visible: false
		}
	])(
		'distinguishes a $reason from pending room updates',
		async ({ error, visible }) => {
			vi.useFakeTimers();
			const first = Promise.withResolvers<typeof roomPair>();
			vi.mocked(apiGetSessionRoomsByRoomIds)
				.mockReset()
				.mockReturnValueOnce(first.promise)
				.mockRejectedValueOnce(error);
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage);
			await renderPair();
			await notifyRooms(registered);
			expect(languageOf(7)).toBe(visible ? 'en' : undefined);
			await act(async () => first.resolve(roomPair));
			expect(languageOf(7)).toBe(visible ? 'de' : undefined);
			expect(languageOf(8)).toBe('de');
		}
	);

	it.each([
		{ reason: 'timeout', error: new Error('TIMEOUT'), visible: true },
		{
			reason: 'overload',
			error: new Response(null, { status: 429 }),
			visible: true
		},
		{
			reason: 'outage',
			error: new Response(null, { status: 503 }),
			visible: true
		},
		{
			reason: 'access denial',
			error: new Response(null, { status: 403 }),
			visible: false
		}
	])(
		'does not turn a batch $reason into one retry per room',
		async ({ error, visible }) => {
			vi.useFakeTimers();
			const lookup = vi
				.mocked(apiGetSessionRoomsByRoomIds)
				.mockReset()
				.mockResolvedValueOnce({ sessions: [] })
				.mockRejectedValueOnce(error)
				.mockResolvedValue(roomPair);
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage);
			await renderPair();
			await notifyRooms(registered, second);
			expect(lookup).toHaveBeenCalledTimes(2);
			expect(screen.queryAllByTestId('session-row')).toHaveLength(
				visible ? 2 : 0
			);
			if (visible) expect(languageOf(7)).toBe('en');
		}
	);

	it.each([400, 414])(
		'retains the single-room fallback for a rejected batch (%i)',
		async (status) => {
			vi.useFakeTimers();
			const lookup = vi
				.mocked(apiGetSessionRoomsByRoomIds)
				.mockResolvedValueOnce({ sessions: [] })
				.mockRejectedValueOnce(new Response(null, { status }))
				.mockResolvedValueOnce({ sessions: [roomPair.sessions[0]] })
				.mockRejectedValueOnce(new Error('TIMEOUT'));
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage);
			await renderPair();
			await notifyRooms(registered, second);
			expect(lookup.mock.calls.slice(1).map(([ids]) => ids)).toEqual([
				[registered.session.matrixRoomId, second.session.matrixRoomId],
				[registered.session.matrixRoomId],
				[second.session.matrixRoomId]
			]);
			expect(languageOf(7)).toBe('de');
			expect(languageOf(8)).toBe('en');
		}
	);

	it('drops a buffered request for a row removed before the event flush', async () => {
		vi.useFakeTimers();
		const lookup = vi
			.mocked(apiGetSessionRoomsByRoomIds)
			.mockReset()
			.mockResolvedValueOnce({ sessions: [] })
			.mockResolvedValue(roomPair);
		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce(initialPage);
		await renderPair();
		act(() =>
			messageEventEmitter.emit({
				roomId: registered.session.matrixRoomId
			})
		);
		act(() =>
			messageEventEmitter.emit({ sessionId: registered.session.id })
		);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(1);
		expect(languageOf(7)).toBeUndefined();
	});

	it('keeps the fresh fields of a room repeated on the next page', async () => {
		vi.useFakeTimers();
		const late = Promise.withResolvers<typeof roomPair>();
		const lookup = vi
			.mocked(apiGetSessionRoomsByRoomIds)
			.mockReset()
			.mockResolvedValueOnce({ sessions: [] })
			.mockReturnValueOnce(late.promise)
			.mockResolvedValueOnce({
				sessions: [
					{ ...registered, language: 'fr' },
					roomPair.sessions[1]
				]
			});
		const pages = await renderQueue(undefined, 16);
		pages.mockResolvedValueOnce({ ...initialPage, offset: 15, total: 17 });
		await notifyRooms(registered);
		await act(async () => {
			fireEvent.scroll(
				screen.getByRole('list', { name: 'sessionList.view.headline' })
			);
		});
		expect(lookup).toHaveBeenCalledTimes(3);
		expect(languageOf(7)).toBe('fr');
		await act(async () => late.resolve({ sessions: [registered] }));
		expect(languageOf(7)).toBe('fr');
		expect(languageOf(8)).toBe('de');
	});

	it.each([true, false])(
		'limits recurring group lookups and stops queued work on cancellation (%s)',
		async (cancel) => {
			const { group } = setupGroup(true);
			const groups = Array.from({ length: 25 }, (_, i) => ({
				...group,
				chat: {
					...group.chat,
					id: i + 1,
					matrixRoomId: '!' + i + ':test'
				}
			}));
			const { result } = renderHook(useRoomLookups);
			const apply = vi.fn();
			let active = 0;
			let peak = 0;
			const byId = vi.mocked(apiGetChatRoomById).mockReset();
			byId.mockImplementation(async (id) => {
				peak = Math.max(peak, ++active);
				await Promise.resolve();
				active--;
				if (id === 3) throw new Error('unavailable');
				return { sessions: [groups[id - 1]] };
			});
			try {
				const task = result.current
					.startRoomLookup()
					.reloadGroups(groups, apply);
				if (cancel) result.current.cancelRoomLookups();
				await task;
				expect(peak).toBeLessThanOrEqual(4);
				expect(peak).toBeGreaterThan(1);
				if (cancel) {
					expect(byId.mock.calls.length).toBeLessThanOrEqual(4);
					expect(apply).not.toHaveBeenCalled();
				} else {
					expect(byId).toHaveBeenCalledTimes(25);
					expect(apply).toHaveBeenCalledWith(
						groups.filter((row) => row.chat.id !== 3)
					);
				}
			} finally {
				byId.mockReset().mockResolvedValue({ sessions: [] });
			}
		}
	);

	const setupGroup = (reload: boolean) => {
		const group = {
			chat: {
				id: 101,
				matrixRoomId: '!group:test',
				active: false,
				subscribed: false,
				repetitive: reload,
				moderators: [],
				consultingType: 1,
				topic: 'Test group',
				messageDate: 1,
				createDate: '2023-11-14T12:00:00Z'
			},
			language: 'en'
		} as ListItemInterface;
		const active = { ...group, chat: { ...group.chat, active: true } };

		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce({
				sessions: [group],
				total: 1,
				count: 1,
				offset: 0
			});
		const rooms = vi
			.mocked(apiGetSessionRoomsByRoomIds)
			.mockResolvedValueOnce({ sessions: [] });
		const byId = vi.mocked(apiGetChatRoomById);
		return {
			group,
			active,
			rooms,
			byId,
			renderGroup: async () => {
				await act(async () => {
					render(
						<ListTree consultant fetched>
							<SessionsDataContext.Consumer>
								{({ sessions }) => (
									<output data-testid="group-state">
										{sessions[0]?.language}
									</output>
								)}
							</SessionsDataContext.Consumer>
						</ListTree>
					);
				});
				const groupState = screen.getByTestId('group-state');
				expect(groupState.textContent).toBe('en');
				const notify = async () => {
					await act(async () => {
						messageEventEmitter.emit({
							roomId: group.chat.matrixRoomId
						});
						await vi.advanceTimersByTimeAsync(300);
					});
				};
				const watch = async () => {
					await act(async () => {
						await vi.advanceTimersByTimeAsync(5000);
					});
				};
				return { groupState, notify, watch };
			}
		};
	};

	const activePage = (...sessions: ListItemInterface[]) => ({
		sessions,
		total: sessions.length,
		count: sessions.length,
		offset: 0
	});

	const another = {
		...fixture,
		language: 'nl',
		session: { ...fixture.session, id: 42, matrixRoomId: '!next:test' }
	};
	const startInitialMerge = async () => {
		vi.useFakeTimers();
		const first = Promise.withResolvers<ReturnType<typeof activePage>>();
		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockReturnValueOnce(first.promise);
		const old = Promise.withResolvers<{ sessions: ListItemInterface[] }>();
		const latest = Promise.withResolvers<{
			sessions: ListItemInterface[];
		}>();
		const lookup = vi
			.mocked(apiGetSessionRoomsByRoomIds)
			.mockReturnValueOnce(old.promise)
			.mockReturnValueOnce(latest.promise);
		const ExistingRow = () => {
			const { dispatch, sessions } =
				React.useContext(SessionsDataContext);
			React.useEffect(() => {
				dispatch({
					type: SET_SESSIONS,
					ready: true,
					sessions: [{ ...fixture, language: 'en' }]
				});
			}, [dispatch]);
			return (
				<output data-testid="initial-row">
					{
						sessions.find(
							(row) => row.session?.id === fixture.session.id
						)?.language
					}
				</output>
			);
		};
		await act(async () => {
			render(
				<ListTree consultant fetched>
					<ExistingRow />
				</ListTree>
			);
		});
		await notifyRooms(fixture);
		expect(lookup).toHaveBeenCalledTimes(1);
		const [, signal, current] = lookup.mock.lastCall;
		const stored = screen.getByTestId('initial-row');
		expect(stored.textContent).toBe('en');
		return { first, old, latest, lookup, stored, signal, current };
	};

	it('rechecks access for a retained row missing from the initial page', async () => {
		const { first, old, latest, lookup, stored, signal } =
			await startInitialMerge();
		await act(async () => first.resolve(activePage(another)));
		expect(signal.aborted).toBe(true);
		await act(async () =>
			old.resolve({ sessions: [{ ...fixture, language: 'de' }] })
		);
		expect(stored.textContent).toBe('en');
		lookup.mockRejectedValueOnce(new Response(null, { status: 403 }));
		await act(async () => latest.resolve({ sessions: [another] }));
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(3);
		expect(lookup.mock.lastCall[0]).toEqual([fixture.session.matrixRoomId]);
		expect(stored.textContent).toBe('');
	});

	it.each([
		{ status: 403, expected: '' },
		{ status: 503, expected: 'fr' }
	])(
		'rechecks access once for a row on the initial page ($status)',
		async ({ status, expected }) => {
			const { first, old, latest, lookup, stored, signal } =
				await startInitialMerge();
			await act(async () =>
				first.resolve(
					activePage({ ...fixture, language: 'fr' }, another)
				)
			);
			expect(signal.aborted).toBe(true);
			expect(stored.textContent).toBe('fr');
			lookup.mockRejectedValueOnce(new Response(null, { status }));
			await act(async () => latest.resolve({ sessions: [another] }));
			await act(async () => {
				await vi.advanceTimersByTimeAsync(300);
			});
			expect(lookup).toHaveBeenCalledTimes(3);
			expect(lookup.mock.calls[1][0]).toEqual([
				another.session.matrixRoomId
			]);
			expect(lookup.mock.lastCall[0]).toEqual([
				fixture.session.matrixRoomId
			]);
			await act(async () =>
				old.resolve({ sessions: [{ ...fixture, language: 'de' }] })
			);
			expect(stored.textContent).toBe(expected);
		}
	);

	it('rechecks a pending access lookup only once after retrying the first page', async () => {
		const { first, old, latest, lookup, stored } =
			await startInitialMerge();
		await act(async () => first.reject(new Error('TIMEOUT')));
		vi.mocked(apiGetConsultantSessionList).mockResolvedValueOnce(
			activePage({ ...fixture, language: 'fr' })
		);
		await act(async () => {
			fireEvent.click(screen.getByText('sessionList.reloadButton.label'));
		});
		expect(stored.textContent).toBe('fr');
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(2);
		await act(async () =>
			latest.reject(new Response(null, { status: 403 }))
		);
		await act(async () => old.resolve({ sessions: [fixture] }));
		expect(stored.textContent).toBe('');
	});

	it('retires a message lookup on an existing row when the initial page takes over', async () => {
		const { first, old, latest, lookup, stored, signal, current } =
			await startInitialMerge();
		await act(async () =>
			first.resolve(activePage({ ...fixture, language: 'fr' }))
		);
		expect(lookup).toHaveBeenCalledTimes(1);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(2);
		expect(stored.textContent).toBe('fr');
		await act(async () =>
			old.resolve({ sessions: [{ ...fixture, language: 'de' }] })
		);
		expect(stored.textContent).toBe('fr');
		expect(signal.aborted).toBe(true);
		expect(current()).toBe(false);
		await act(async () =>
			latest.resolve({ sessions: [{ ...fixture, language: 'it' }] })
		);
		expect(stored.textContent).toBe('it');
	});

	it('discards an append superseded between page resolution and dispatch even when refresh fails', async () => {
		vi.useFakeTimers();
		const page = Promise.withResolvers<ReturnType<typeof activePage>>();
		const list = vi
			.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce({ ...activePage(fixture), total: 16 })
			.mockReturnValueOnce(page.promise)
			.mockRejectedValueOnce(new Error('TIMEOUT'))
			.mockResolvedValueOnce({
				...activePage(another),
				total: 16,
				offset: 15
			});
		await act(async () => {
			render(
				<ListTree consultant fetched>
					<SessionsDataContext.Consumer>
						{({ sessions }) => (
							<output data-testid="paged-ids">
								{sessions
									.map((row) => row.session.id)
									.join(',')}
							</output>
						)}
					</SessionsDataContext.Consumer>
				</ListTree>
			);
		});
		const more = () =>
			fireEvent.scroll(
				screen.getByRole('list', { name: 'sessionList.view.headline' })
			);
		const stored = screen.getByTestId('paged-ids');
		const original = String(fixture.session.id);
		await act(async () => {
			more();
		});
		expect(list).toHaveBeenCalledTimes(2);
		await act(async () => {
			page.resolve({ ...activePage(another), total: 16, offset: 15 });
			// The transport and its page mapping have fulfilled. React hasn't applied the rows yet.
			await page.promise;
			await Promise.resolve();
			messageEventEmitter.emit({ refreshSessionList: true });
		});
		expect(list.mock.calls[1][0].signal.aborted).toBe(true);
		expect(list).toHaveBeenCalledTimes(3);
		expect(stored.textContent).toBe(original);
		expect(apiGetSessionRoomsByRoomIds).toHaveBeenCalledTimes(1);
		await act(async () => {
			more();
		});
		expect(list.mock.calls.map(([arg]) => arg.offset)).toEqual([
			0, 15, 0, 15
		]);
		expect(stored.textContent).toBe(original + ',42');
	});

	const startActiveRefresh = async (...extra: ListItemInterface[]) => {
		const refresh = Promise.withResolvers<ReturnType<typeof activePage>>();
		vi.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockResolvedValueOnce(
				activePage({ ...fixture, language: 'en' }, ...extra)
			)
			.mockReturnValueOnce(refresh.promise);
		await act(async () => {
			render(
				<ListTree consultant fetched>
					<SessionsDataContext.Consumer>
						{({ sessions }) => (
							<output
								data-testid="active-rows"
								data-date={sessions[0]?.session?.messageDate}
							>
								{sessions.map((row) => row.language).join(',')}
							</output>
						)}
					</SessionsDataContext.Consumer>
				</ListTree>
			);
		});
		const stored = screen.getByTestId('active-rows');
		expect(stored.textContent).toBe(
			['en', ...extra.map((row) => row.language)].join(',')
		);
		await act(async () =>
			messageEventEmitter.emit({ refreshSessionList: true })
		);
		expect(apiGetConsultantSessionList).toHaveBeenCalledTimes(2);
		return {
			refresh,
			stored,
			lookup: vi.mocked(apiGetSessionRoomsByRoomIds)
		};
	};

	it.each([
		'dropped row',
		'changed fields',
		'late removal',
		'empty response'
	])(
		'ignores room work started during a successful session refresh (%s)',
		async (scenario) => {
			vi.useFakeTimers();
			const { refresh, stored, lookup } = await startActiveRefresh();
			const rooms = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			lookup.mockReturnValueOnce(rooms.promise);
			await notifyRooms(fixture);
			expect(lookup).toHaveBeenCalledTimes(2);
			const [, signal, current] = lookup.mock.lastCall;
			expect(current()).toBe(true);
			const drop =
				scenario === 'dropped row' || scenario === 'empty response';
			const updated = { ...fixture, language: 'fr' };
			await act(async () =>
				scenario === 'empty response'
					? refresh.reject(new Error('EMPTY'))
					: refresh.resolve(drop ? activePage() : activePage(updated))
			);
			expect(stored.textContent).toBe(drop ? '' : 'fr');
			await act(async () =>
				rooms.resolve({
					sessions:
						scenario === 'late removal'
							? []
							: [{ ...fixture, language: 'de' }]
				})
			);
			expect(stored.textContent).toBe(drop ? '' : 'fr');
			expect(signal.aborted).toBe(true);
			expect(current()).toBe(false);
		}
	);

	it.each(['updated', 'removed'])(
		'rechecks a room %s after the list request started but before the snapshot arrived',
		async (outcome) => {
			vi.useFakeTimers();
			const { refresh, stored, lookup } =
				await startActiveRefresh(another);
			const response = {
				sessions:
					outcome === 'removed'
						? []
						: [{ ...fixture, language: 'de' }]
			};
			lookup.mockResolvedValueOnce(response);
			await notifyRooms(fixture);
			const expected = outcome === 'removed' ? 'nl' : 'de,nl';
			expect(stored.textContent).toBe(expected);
			lookup.mockResolvedValueOnce(response);
			await act(async () =>
				refresh.resolve(
					activePage({ ...fixture, language: 'fr' }, another)
				)
			);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(300);
			});
			expect(stored.textContent).toBe(expected);
			expect(lookup).toHaveBeenCalledTimes(3);
			expect(lookup.mock.lastCall[0]).toEqual([
				fixture.session.matrixRoomId
			]);
		}
	);

	it('does not send a buffered room recheck after an unannounced account change', async () => {
		vi.useFakeTimers();
		const { refresh, lookup } = await startActiveRefresh();
		act(() =>
			messageEventEmitter.emit({ roomId: fixture.session.matrixRoomId })
		);
		await act(async () => refresh.resolve(activePage(fixture)));
		document.cookie = `keycloak=h.${btoa(JSON.stringify({ sub: 'other' }))}.s`;
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(1);
	});

	it('abandons a replacement when cancelling its room read starts a newer list request', async () => {
		vi.useFakeTimers();
		const { refresh, stored, lookup } = await startActiveRefresh();
		const next = Promise.withResolvers<ReturnType<typeof activePage>>();
		vi.mocked(apiGetConsultantSessionList).mockReturnValueOnce(
			next.promise
		);
		const old = Promise.withResolvers<{ sessions: ListItemInterface[] }>();
		lookup.mockReturnValueOnce(old.promise);
		await notifyRooms(fixture);
		lookup.mock.lastCall[1].addEventListener(
			'abort',
			() => messageEventEmitter.emit({ refreshSessionList: true }),
			{ once: true }
		);
		await act(async () => refresh.resolve(activePage(another)));
		expect(apiGetConsultantSessionList).toHaveBeenCalledTimes(3);
		expect(stored.textContent).toBe('en');
		await act(async () =>
			next.resolve(activePage({ ...fixture, language: 'fr' }))
		);
		expect(stored.textContent).toBe('fr');
		await act(async () => old.resolve({ sessions: [] }));
	});

	it('cancels the pending retry when a live enquiry refresh recovers the first page', async () => {
		vi.useFakeTimers();
		const list = vi
			.mocked(apiGetConsultantSessionList)
			.mockReset()
			.mockRejectedValueOnce(new Error('TIMEOUT'))
			.mockResolvedValue(initialPage);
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
		expect(screen.getByText('sessionList.reloadButton.label')).toBeTruthy();
		await act(async () =>
			messageEventEmitter.emit({ refreshEnquiryList: true })
		);
		expect(languageOf(7)).toBe('en');
		await act(async () => {
			await vi.advanceTimersByTimeAsync(3100);
		});
		expect(list).toHaveBeenCalledTimes(2);
		expect(screen.queryByText('sessionList.reloadButton.label')).toBeNull();
	});

	it.each([16, 1])(
		'retries a failed next page only if it is still missing after a live refresh with total %i',
		async (total) => {
			vi.useFakeTimers();
			const list = await renderQueue('TIMEOUT', 16);
			await act(async () => {
				fireEvent.scroll(
					screen.getByRole('list', {
						name: 'sessionList.view.headline'
					})
				);
			});
			expect(
				screen.getByText('sessionList.reloadButton.label')
			).toBeTruthy();
			list.mockResolvedValueOnce({
				sessions: [anonymous],
				total,
				count: 1,
				offset: 0
			}).mockResolvedValueOnce({
				sessions: [second],
				total,
				count: 1,
				offset: 15
			});
			await act(async () =>
				messageEventEmitter.emit({ refreshEnquiryList: true })
			);
			expect(
				Boolean(screen.queryByText('sessionList.reloadButton.label'))
			).toBe(total === 16);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(3100);
			});
			expect(list.mock.calls.map(([arg]) => arg.offset)).toEqual(
				total === 16 ? [0, 15, 0, 15] : [0, 15, 0]
			);
			expect(
				screen.queryByText('sessionList.reloadButton.label')
			).toBeNull();
			if (total === 16) expect(languageOf(8)).toBe('en');
		}
	);

	it('only rechecks buffered messages for rooms kept by the replacement list', async () => {
		vi.useFakeTimers();
		const { refresh, stored, lookup } = await startActiveRefresh(another);
		act(() => {
			for (const row of [fixture, another]) {
				messageEventEmitter.emit({ roomId: row.session.matrixRoomId });
			}
		});
		await act(async () => {
			await vi.advanceTimersByTimeAsync(200);
		});
		lookup.mockResolvedValueOnce({
			sessions: [{ ...fixture, language: 'de' }]
		});
		await act(async () =>
			refresh.resolve(activePage({ ...fixture, language: 'fr' }))
		);
		expect(stored.textContent).toBe('fr');
		await act(async () => {
			await vi.advanceTimersByTimeAsync(100);
		});
		expect(lookup).toHaveBeenCalledTimes(1);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(200);
		});
		expect(lookup).toHaveBeenCalledTimes(2);
		expect(lookup.mock.lastCall[0]).toEqual([fixture.session.matrixRoomId]);
		expect(lookup.mock.lastCall[1].aborted).toBe(false);
		expect(stored.textContent).toBe('de');
		lookup.mockResolvedValueOnce({
			sessions: [{ ...fixture, language: 'it' }]
		});
		await notifyRooms(fixture);
		expect(lookup).toHaveBeenCalledTimes(3);
		expect(stored.textContent).toBe('it');
	});

	it('rechecks retained rooms once when a message batch has already started', async () => {
		vi.useFakeTimers();
		const { refresh, stored, lookup } = await startActiveRefresh(another);
		const old = Promise.withResolvers<{ sessions: ListItemInterface[] }>();
		lookup.mockReturnValueOnce(old.promise);
		await notifyRooms(fixture, another);
		const [, signal] = lookup.mock.lastCall;
		await act(async () =>
			refresh.resolve(activePage({ ...fixture, language: 'fr' }))
		);
		expect(signal.aborted).toBe(true);
		expect(stored.textContent).toBe('fr');
		lookup.mockResolvedValueOnce({
			sessions: [{ ...fixture, language: 'it' }]
		});
		await act(async () => {
			await vi.advanceTimersByTimeAsync(300);
		});
		expect(lookup).toHaveBeenCalledTimes(3);
		expect(lookup.mock.lastCall[0]).toEqual([fixture.session.matrixRoomId]);
		expect(lookup.mock.lastCall[1].aborted).toBe(false);
		await act(async () => old.resolve({ sessions: [] }));
		expect(stored.textContent).toBe('it');
	});

	it.each(['before', 'during'])(
		'retires a message read started %s an enquiry refresh even when the session is unchanged',
		async (order) => {
			vi.useFakeTimers();
			const page = Promise.withResolvers<typeof initialPage>();
			vi.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce(initialPage)
				.mockReturnValueOnce(page.promise);
			const old = Promise.withResolvers<typeof roomPair>();
			const lookup = vi
				.mocked(apiGetSessionRoomsByRoomIds)
				.mockResolvedValueOnce({ sessions: [] })
				.mockReturnValueOnce(old.promise);
			await renderPair();
			if (order === 'before') await notifyRooms(anonymous);
			await act(async () =>
				messageEventEmitter.emit({ refreshEnquiryList: true })
			);
			if (order === 'during') await notifyRooms(anonymous);
			const [, signal, current] = lookup.mock.lastCall;
			await act(async () =>
				page.resolve({
					...initialPage,
					sessions: [{ ...anonymous, language: 'fr' }, second]
				})
			);
			await act(async () => old.resolve(roomPair));
			expect(languageOf(7)).toBe('fr');
			expect(signal.aborted).toBe(true);
			expect(current()).toBe(false);
			lookup.mockResolvedValueOnce({
				sessions: [{ ...registered, language: 'it' }]
			});
			await act(async () => {
				await vi.advanceTimersByTimeAsync(300);
			});
			expect(lookup).toHaveBeenCalledTimes(3);
			expect(lookup.mock.lastCall[0]).toEqual([
				anonymous.session.matrixRoomId
			]);
			expect(languageOf(7)).toBe('it');
			expect(languageOf(8)).toBe('en');
		}
	);

	it.each(['removed', 'retained'])(
		'applies a message between list dispatch and rendering to current rows only (%s)',
		async (state) => {
			vi.useFakeTimers();
			const { refresh, stored, lookup } = await startActiveRefresh();
			const late = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			lookup.mockReturnValueOnce(late.promise);
			await notifyRooms(fixture);
			const [, signal] = lookup.mock.lastCall;
			const cancelled = Promise.withResolvers<void>();
			signal.addEventListener('abort', () => cancelled.resolve(), {
				once: true
			});
			const retained = state === 'retained';
			await act(async () => {
				refresh.resolve(
					retained
						? activePage({ ...fixture, language: 'fr' })
						: activePage()
				);
				// The refresh has scheduled its replacement. React hasn't rendered it yet.
				await cancelled.promise;
				messageEventEmitter.emit({
					roomId: fixture.session.matrixRoomId,
					timestamp: 12345678
				});
			});
			expect(stored.textContent).toBe(retained ? 'fr' : '');
			if (retained) expect(stored.dataset.date).toBe('12345');
			await act(async () => late.resolve({ sessions: [fixture] }));
			expect(stored.textContent).toBe(retained ? 'fr' : '');
		}
	);

	it.each(['204', '200'])(
		'forgets previously loaded pages when a refresh returns an empty HTTP %s',
		async (status) => {
			vi.useFakeTimers();
			const pages = vi
				.mocked(apiGetConsultantSessionList)
				.mockReset()
				.mockResolvedValueOnce({ ...activePage(fixture), total: 16 })
				.mockResolvedValueOnce({
					...activePage(another),
					offset: 15,
					total: 16
				});
			if (status === '204')
				pages.mockRejectedValueOnce(new Error('EMPTY'));
			else pages.mockResolvedValueOnce(activePage());
			pages.mockResolvedValueOnce(activePage(fixture));
			await act(async () => {
				render(<ListTree consultant fetched />);
			});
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
			for (let i = 0; i < 2; i++) {
				await act(async () =>
					messageEventEmitter.emit({ refreshSessionList: true })
				);
			}
			expect(
				pages.mock.calls
					.slice(2)
					.map(([arg]) => [arg.offset, arg.count])
			).toEqual([
				[0, 30],
				[0, 15]
			]);
		}
	);

	it('keeps room work started during a failed session refresh', async () => {
		vi.useFakeTimers();
		const { refresh, stored, lookup } = await startActiveRefresh();
		const rooms = Promise.withResolvers<{
			sessions: ListItemInterface[];
		}>();
		lookup.mockReturnValueOnce(rooms.promise);
		await notifyRooms(fixture);
		await act(async () => refresh.reject(new Error('TIMEOUT')));
		await act(async () =>
			rooms.resolve({ sessions: [{ ...fixture, language: 'de' }] })
		);
		expect(stored.textContent).toBe('de');
		expect(lookup.mock.lastCall[1].aborted).toBe(false);
	});

	it.each(['watch', 'message'])(
		'does not restore a recurring group via a %s lookup after list replacement',
		async (source) => {
			vi.useFakeTimers();
			const { active, rooms, byId, renderGroup } = setupGroup(true);
			const refresh =
				Promise.withResolvers<ReturnType<typeof activePage>>();
			const late = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			vi.mocked(apiGetConsultantSessionList).mockReturnValueOnce(
				refresh.promise
			);
			rooms.mockResolvedValueOnce({ sessions: [] });
			byId.mockReturnValueOnce(late.promise);
			const { watch, notify, groupState } = await renderGroup();
			await act(async () =>
				messageEventEmitter.emit({ refreshSessionList: true })
			);
			await (source === 'watch' ? watch() : notify());
			expect(byId).toHaveBeenCalledTimes(1);
			await act(async () => refresh.resolve(activePage()));
			expect(groupState.textContent).toBe('');
			await act(async () => late.resolve({ sessions: [active] }));
			expect(groupState.textContent).toBe('');
			expect(byId.mock.lastCall[1].aborted).toBe(true);
		}
	);

	it.each([
		'watch update',
		'watch removal',
		'watch reload',
		'event reload'
	] as const)(
		'preserves the newer group when an older %s finishes',
		async (older) => {
			vi.useFakeTimers();
			const reload = older.endsWith('reload');
			const { active, rooms, byId, renderGroup } = setupGroup(reload);
			const late = Promise.withResolvers<{
				sessions: ListItemInterface[];
			}>();
			if (reload) {
				rooms.mockResolvedValueOnce({ sessions: [] });
				byId.mockReturnValueOnce(late.promise);
			} else rooms.mockReturnValueOnce(late.promise);
			rooms.mockResolvedValueOnce({
				sessions: [{ ...active, language: 'fr' }]
			});
			const { notify, watch, groupState } = await renderGroup();
			if (older === 'event reload') await notify();
			else await watch();
			expect(rooms).toHaveBeenCalledTimes(2);
			expect(byId).toHaveBeenCalledTimes(reload ? 1 : 0);
			await notify();
			expect(groupState.textContent).toBe('fr');
			await act(async () =>
				late.resolve({
					sessions:
						older === 'watch removal'
							? []
							: [{ ...active, language: 'de' }]
				})
			);
			expect(groupState.textContent).toBe('fr');
		}
	);

	it('does not poll the old groups after an unannounced account change', async () => {
		vi.useFakeTimers();
		const { rooms, renderGroup } = setupGroup(false);
		const { watch } = await renderGroup();
		document.cookie = `keycloak=h.${btoa(JSON.stringify({ sub: 'other' }))}.s`;
		await watch();
		expect(rooms).toHaveBeenCalledTimes(1);
	});

	it('waits one poll interval before re-reading an inactive group from a fresh page', async () => {
		vi.useFakeTimers();
		const { group, rooms, renderGroup } = setupGroup(false);
		rooms.mockResolvedValue({ sessions: [group] });
		await renderGroup();
		await act(async () => {
			await vi.advanceTimersByTimeAsync(4999);
		});
		expect(rooms).toHaveBeenCalledTimes(1);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(1);
		});
		expect(rooms).toHaveBeenCalledTimes(2);
	});

	it('keeps changed room details from a newer poll even with unchanged membership', async () => {
		vi.useFakeTimers();
		const { group, rooms, renderGroup } = setupGroup(false);
		const first = Promise.withResolvers<{
			sessions: ListItemInterface[];
		}>();
		rooms.mockReturnValueOnce(first.promise).mockResolvedValueOnce({
			sessions: [{ ...group, language: 'fr' }]
		});
		const { notify, watch, groupState } = await renderGroup();
		await notify();
		await watch();
		expect(groupState.textContent).toBe('fr');
		await act(async () =>
			first.resolve({ sessions: [{ ...group, language: 'de' }] })
		);
		expect(groupState.textContent).toBe('fr');
	});

	it('compares the watcher result to the group currently on screen', async () => {
		vi.useFakeTimers();
		const { group, active, rooms, renderGroup } = setupGroup(false);
		const first = Promise.withResolvers<{
			sessions: ListItemInterface[];
		}>();
		const next = Promise.withResolvers<{ sessions: ListItemInterface[] }>();
		rooms
			.mockReturnValueOnce(first.promise)
			.mockReturnValueOnce(next.promise);
		const { notify, watch, groupState } = await renderGroup();
		await notify();
		await watch();
		await act(async () =>
			first.resolve({ sessions: [{ ...active, language: 'de' }] })
		);
		expect(groupState.textContent).toBe('de');
		await act(async () => next.resolve({ sessions: [group] }));
		expect(groupState.textContent).toBe('en');
	});

	it('refreshes a recurring group by chat ID when its room changes', async () => {
		vi.useFakeTimers();
		const { active, byId, rooms, renderGroup } = setupGroup(true);
		rooms.mockResolvedValueOnce({ sessions: [] });
		byId.mockResolvedValueOnce({
			sessions: [
				{
					...active,
					chat: { ...active.chat, matrixRoomId: '!successor:test' },
					language: 'fr'
				}
			]
		});
		const { watch, groupState } = await renderGroup();
		await watch();
		expect(byId).toHaveBeenCalledTimes(1);
		const [id, signal, current] = byId.mock.lastCall;
		expect(id).toBe(101);
		expect(current()).toBe(true);
		expect(groupState.textContent).toBe('fr');
		cleanup();
		expect(signal.aborted).toBe(true);
		expect(current()).toBe(false);
	});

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
		'uses a fresh batch for matching enquiry rooms after a refresh ($change)',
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
			await act(async () =>
				rooms.resolve(
					missing
						? { sessions: roomPair.sessions.slice(1) }
						: roomPair
				)
			);
			expect(roomSignal.aborted).toBe(true);
			for (const row of next) {
				expect(languageOf(row.session.id)).toBe(row.language);
			}
			const lookup = vi.mocked(apiGetSessionRoomsByRoomIds);
			expect(lookup).toHaveBeenCalledTimes(2);
			// A current read may remove a missing enquiry. A room assigned
			// to a different session now belongs to that new session.
			lookup.mockResolvedValueOnce({
				sessions: next.includes(reassigned)
					? [roomPair.sessions[1], reassigned]
					: [roomPair.sessions[1]]
			});
			await act(async () => {
				await vi.advanceTimersByTimeAsync(300);
			});
			expect(lookup.mock.calls[2][0]).toEqual(
				next
					.filter((row) => row !== moved)
					.map((row) => row.session.matrixRoomId)
			);
			expect(lookup.mock.calls[2][1].aborted).toBe(false);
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

describe('the filter Anfragen opens with', () => {
	const requests = () => (
		<ListTree consultant type={SESSION_LIST_TYPES.ENQUIRY} />
	);
	const activeChip = () => screen.getByTestId('active-chip').textContent;
	afterEach(() => {
		cleanup();
		liveChatState.available = true;
	});

	it('is Mail while the counsellor takes no live chats', async () => {
		liveChatState.available = false;
		render(requests());
		await screen.findByTestId('active-chip');
		expect(activeChip()).toBe('nearby');
	});

	it('is none while she is available, so a waiting live chat guest shows', async () => {
		render(requests());
		await waitFor(() => expect(activeChip()).toBe('all'));
	});

	it('is none again after she opened a conversation and came back', async () => {
		const view = render(requests());
		view.rerender(<ListTree consultant />);
		view.rerender(requests());
		await waitFor(() => expect(activeChip()).toBe('all'));
	});

	it('follows the availability the server reports after the page opened', async () => {
		liveChatState.available = false;
		const view = render(requests());
		await waitFor(() => expect(activeChip()).toBe('nearby'));
		liveChatState.available = true;
		view.rerender(requests());
		await waitFor(() => expect(activeChip()).toBe('all'));
	});

	it('leaves the choice of the counsellor alone', async () => {
		const view = render(requests());
		await waitFor(() => expect(activeChip()).toBe('all'));
		fireEvent.click(screen.getByRole('button', { name: 'mail-filter' }));
		await waitFor(() => expect(activeChip()).toBe('nearby'));
		liveChatState.available = false;
		view.rerender(requests());
		liveChatState.available = true;
		view.rerender(requests());
		expect(activeChip()).toBe('nearby');
	});

	it('does not switch Mail back on after she cleared it', async () => {
		liveChatState.available = false;
		const view = render(requests());
		await waitFor(() => expect(activeChip()).toBe('nearby'));
		fireEvent.click(screen.getByRole('button', { name: 'mail-filter' }));
		await waitFor(() => expect(activeChip()).toBe('all'));
		view.rerender(requests());
		expect(activeChip()).toBe('all');
	});
});

describe('"Meine Gespräche" favourite filter (#2558 E3)', () => {
	afterEach(() => {
		cleanup();
		liveChatState.available = true;
	});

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
		liveChatState.available = false;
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
