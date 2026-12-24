// @vitest-environment oriso-jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { FETCH_ERRORS } from '../../api/fetchData';
import { useSupervisionHistory } from './useSupervisionHistory';

const OLD = '!old:matrix.example.org';
const NEW = '!new:matrix.example.org';

const matrix = vi.hoisted(() => ({
	membership: {} as Record<string, string>,
	events: {} as Record<string, string[]>,
	older: {} as Record<string, string[][]>,
	fail: false
}));
const apiGetSupervisionHistory = vi.hoisted(() => vi.fn());
const requestHistoryKeys = vi.hoisted(() => vi.fn());

vi.mock('react-i18next', () => {
	const t = (key: string) => key;
	return { useTranslation: () => ({ t }) };
});
vi.mock('../../api/apiGetSupervisionHistory', async (original) => ({
	...(await original<object>()),
	apiGetSupervisionHistory
}));
vi.mock('../../hooks/useMatrixRoomVersion', () => ({
	useMatrixRoomVersion: () => 0
}));
vi.mock('../../services/matrixRoomHistoryKeyTransfer', () => ({
	MATRIX_HISTORY_KEYS_IMPORTED_EVENT: 'keys-imported'
}));
vi.mock('../session/requestHistoryKeys', () => ({ requestHistoryKeys }));
vi.mock('../session/roomTimeline', () => ({
	buildRoomTimeline: (events: string[], rid: string) =>
		events.map((_id) => ({ _id, rid }))
}));
vi.mock('../../services/chatTransportService', () => ({
	chatTransportService: {
		onMatrixTimeline: () => () => {},
		onMatrixRedaction: () => () => {},
		onMatrixRoomLifecycle: () => () => {},
		getMatrixRoom: () => null,
		getMyMatrixRoomMembership: (id: string) =>
			matrix.membership[id] ?? 'leave',
		getMatrixRoomMessages: (id: string) => matrix.events[id] ?? [],
		getMatrixRoomHistoryState: (id: string) => ({
			cachedCount: matrix.events[id]?.length ?? 0,
			hasMoreOnServer: Boolean(matrix.older[id]?.length)
		}),
		loadEarlierMatrixRoomMessages: vi.fn(async (id: string) => {
			if (matrix.fail) throw new Error('offline');
			const page = matrix.older[id].shift() ?? [];
			matrix.events[id] = [...page, ...matrix.events[id]];
			return matrix.older[id].length > 0;
		})
	}
}));

const ids = (history: ReturnType<typeof useSupervisionHistory>) =>
	history.messages.map((message) => message._id);

describe('useSupervisionHistory (FE#2974)', () => {
	beforeEach(() => {
		matrix.membership = { [OLD]: 'join', [NEW]: 'join' };
		matrix.events = { [OLD]: ['o1'], [NEW]: ['n1', 'n2'] };
		matrix.older = {};
		matrix.fail = false;
		requestHistoryKeys.mockClear();
		apiGetSupervisionHistory
			.mockReset()
			.mockResolvedValue([{ matrixRoomId: OLD }, { matrixRoomId: NEW }]);
	});
	afterEach(cleanup);

	it('never asks for a viewer who has no supervision, e.g. the advice seeker', () => {
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: undefined, open: true })
		);
		expect(apiGetSupervisionHistory).not.toHaveBeenCalled();
		expect(result.current.available).toBe(false);
	});

	it('reads the ended supervisions one after the other', async () => {
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: false })
		);
		await waitFor(() => expect(result.current.available).toBe(true));
		expect(ids(result.current)).toEqual(['o1', 'n1', 'n2']);
	});

	it('is not offered to a counsellor who was never in the rooms', async () => {
		matrix.membership = {};
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: true })
		);
		await act(async () => {});
		expect(result.current).toMatchObject({
			available: false,
			messages: []
		});
	});

	it('leaves out a supervision in which nobody wrote', async () => {
		matrix.events = {};
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: false })
		);
		await act(async () => {});
		expect(result.current.available).toBe(false);
	});

	it('loads everything and asks for missing keys only once it is open', async () => {
		matrix.older = { [OLD]: [['o0'], ['o-1']] };
		const { result, rerender } = renderHook(
			({ open }) => useSupervisionHistory({ sessionId: 7, open }),
			{ initialProps: { open: false } }
		);
		await waitFor(() => expect(result.current.available).toBe(true));
		expect(ids(result.current)).toEqual(['o1', 'n1', 'n2']);
		expect(requestHistoryKeys).not.toHaveBeenCalled();

		rerender({ open: true });
		await waitFor(() =>
			expect(ids(result.current)).toEqual(['o-1', 'o0', 'o1', 'n1', 'n2'])
		);
		expect(requestHistoryKeys).toHaveBeenCalledWith(OLD, expect.anything());
		expect(result.current.incomplete).toBe(false);
	});

	it('says so when older messages cannot be fetched', async () => {
		matrix.older = { [OLD]: [['o0']] };
		matrix.fail = true;
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: true })
		);
		await waitFor(() => expect(result.current.incomplete).toBe(true));
		expect(ids(result.current)).toEqual(['o1', 'n1', 'n2']);
	});

	it('drops the rooms at once when another case opens', async () => {
		const { result, rerender } = renderHook(
			({ sessionId }) => useSupervisionHistory({ sessionId, open: true }),
			{ initialProps: { sessionId: 7 } }
		);
		await waitFor(() => expect(result.current.available).toBe(true));
		apiGetSupervisionHistory.mockReturnValue(new Promise(() => {}));
		rerender({ sessionId: 8 });
		expect(result.current).toMatchObject({
			available: false,
			messages: []
		});
	});

	it('offers a retry when the server does not answer, and finds the history then', async () => {
		apiGetSupervisionHistory.mockRejectedValueOnce(new Error('CATCH_ALL'));
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: true })
		);
		await waitFor(() => expect(result.current.failed).toBe(true));
		expect(result.current.available).toBe(true);

		act(() => result.current.retry());

		await waitFor(() => expect(result.current.failed).toBe(false));
		expect(ids(result.current)).toEqual(['o1', 'n1', 'n2']);
	});

	it('says so when a later lookup fails, and keeps what was found', async () => {
		const { result, rerender } = renderHook(
			({ revision }) =>
				useSupervisionHistory({ sessionId: 7, open: true, revision }),
			{ initialProps: { revision: 1 } }
		);
		await waitFor(() => expect(result.current.available).toBe(true));
		apiGetSupervisionHistory.mockRejectedValueOnce(new Error('CATCH_ALL'));

		rerender({ revision: 2 });

		await waitFor(() => expect(result.current.failed).toBe(true));
		expect(ids(result.current)).toEqual(['o1', 'n1', 'n2']);
	});

	it('loads the missing older messages on a retry', async () => {
		matrix.older = { [OLD]: [['o0']] };
		matrix.fail = true;
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: true })
		);
		await waitFor(() => expect(result.current.incomplete).toBe(true));

		matrix.fail = false;
		act(() => result.current.retry());

		await waitFor(() =>
			expect(ids(result.current)).toEqual(['o0', 'o1', 'n1', 'n2'])
		);
		expect(result.current.incomplete).toBe(false);
	});

	it.each([
		['refuses', new Error(FETCH_ERRORS.FORBIDDEN)],
		['does not know the route', new Response(null, { status: 404 })],
		['knows the path only for others', new Response(null, { status: 405 })]
	])('stays silent when the server %s', async (_case, reason) => {
		apiGetSupervisionHistory.mockRejectedValue(reason);
		const { result } = renderHook(() =>
			useSupervisionHistory({ sessionId: 7, open: true })
		);
		await act(async () => {});
		expect(result.current.available).toBe(false);
	});
});
