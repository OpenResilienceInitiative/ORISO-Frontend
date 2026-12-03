// @vitest-environment oriso-jsdom
import * as React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import {
	apiCreateGroupChat,
	apiUpdateGroupChat,
	groupChatSettings
} from '../../api/apiGroupChatSettings';
import { apiGetSessionRoomsByRoomIds } from '../../api/apiGetSessionRooms';
import { SessionsDataContext } from '../../globalState';
import { useCreateChatSubmit } from './useCreateChatSubmit';

// The globalState barrel transitively pulls lottie-web (crashes in jsdom), so
// mock it down to just what the hook consumes: a dispatch context + constant.
vi.mock('../../globalState', () => {
	// eslint-disable-next-line @typescript-eslint/no-var-requires
	const react = require('react');
	return {
		NotificationsContext: react.createContext(null),
		SessionsDataContext: react.createContext({ dispatch: () => {} }),
		UPDATE_SESSIONS: 'UPDATE_SESSIONS'
	};
});

vi.mock('../../api/apiGroupChatSettings', () => ({
	apiCreateGroupChat: vi.fn(),
	apiUpdateGroupChat: vi.fn()
}));
vi.mock('../../api/apiGetSessionRooms', () => ({
	apiGetSessionRoomsByRoomIds: vi.fn()
}));
const navigate = vi.fn();
vi.mock('react-router-dom', async () => {
	const actual = await vi.importActual<any>('react-router-dom');
	return { ...actual, useNavigate: () => navigate };
});

const payload = { topic: 'Test' } as unknown as groupChatSettings;

const dispatch = vi.fn();
const wrapper = ({ children }: { children: React.ReactNode }) => (
	<MemoryRouter>
		<SessionsDataContext.Provider value={{ sessions: [], dispatch } as any}>
			{children}
		</SessionsDataContext.Provider>
	</MemoryRouter>
);

describe('useCreateChatSubmit', () => {
	afterEach(() => vi.clearAllMocks());

	it('locks out a synchronous duplicate submit (finding 3)', () => {
		// Never-resolving request keeps the call in flight.
		vi.mocked(apiCreateGroupChat).mockReturnValue(new Promise(() => {}));
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		act(() => {
			result.current.submit(payload);
			// Second call in the same tick — before any re-render — must be
			// dropped by the synchronous ref lock, not the async state.
			result.current.submit(payload);
		});

		expect(apiCreateGroupChat).toHaveBeenCalledTimes(1);
	});

	it('ignores a create response after its calendar scope is gone', async () => {
		const request =
			Promise.withResolvers<
				Awaited<ReturnType<typeof apiCreateGroupChat>>
			>();
		vi.mocked(apiCreateGroupChat).mockReturnValueOnce(request.promise);
		const onSuccess = vi.fn();
		const { result, unmount } = renderHook(() => useCreateChatSubmit(), {
			wrapper
		});
		act(() => result.current.submit(payload, { onSuccess }));
		unmount();
		await act(async () => request.resolve({ matrixRoomId: 'old-room' }));
		expect(onSuccess).not.toHaveBeenCalled();
		expect(apiGetSessionRoomsByRoomIds).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it('ignores a room refresh after its calendar scope is gone', async () => {
		vi.mocked(apiCreateGroupChat).mockResolvedValueOnce({
			matrixRoomId: 'old-room'
		});
		const refresh =
			Promise.withResolvers<
				Awaited<ReturnType<typeof apiGetSessionRoomsByRoomIds>>
			>();
		vi.mocked(apiGetSessionRoomsByRoomIds).mockReturnValueOnce(
			refresh.promise
		);
		const holdAfterSuccess = vi.fn();
		const { result, unmount } = renderHook(() => useCreateChatSubmit(), {
			wrapper
		});
		await act(async () =>
			result.current.submit(payload, { holdAfterSuccess })
		);
		expect(apiGetSessionRoomsByRoomIds).toHaveBeenCalledOnce();
		unmount();
		await act(async () => refresh.resolve({ sessions: [] }));
		expect(dispatch).not.toHaveBeenCalled();
		expect(holdAfterSuccess).not.toHaveBeenCalled();
		expect(navigate).not.toHaveBeenCalled();
	});

	it('routes to the update endpoint when a groupChatId is passed', async () => {
		vi.mocked(apiUpdateGroupChat).mockResolvedValue({ matrixRoomId: 'g1' });
		vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValue({
			sessions: []
		} as any);
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		act(() => {
			result.current.submit(payload, { groupChatId: 42 });
		});

		await waitFor(() =>
			expect(apiUpdateGroupChat).toHaveBeenCalledWith(42, payload)
		);
		expect(apiCreateGroupChat).not.toHaveBeenCalled();
	});

	it('frees the lock after a failed submit so a retry can proceed', async () => {
		vi.mocked(apiCreateGroupChat)
			.mockRejectedValueOnce(new Error('boom'))
			.mockReturnValueOnce(new Promise(() => {}));
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		await act(async () => {
			result.current.submit(payload);
		});
		await waitFor(() => expect(result.current.hasError).toBe(true));

		act(() => {
			result.current.submit(payload);
		});
		expect(apiCreateGroupChat).toHaveBeenCalledTimes(2);
	});

	it('hands the saved Series id over and stays put when asked to (#1499)', async () => {
		vi.mocked(apiCreateGroupChat).mockResolvedValue({ matrixRoomId: 'r1' });
		vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValue({
			sessions: [
				{ chat: { id: 9, matrixRoomId: 'other' } },
				{
					chat: {
						id: 4711,
						matrixRoomId: 'r1',
						inviteToken: 'Ab3_x-Yz'
					}
				}
			]
		} as any);
		const hold = vi.fn(() => true);
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		act(() => {
			result.current.submit(payload, { holdAfterSuccess: hold });
		});

		await waitFor(() =>
			expect(hold).toHaveBeenCalledWith({
				seriesId: 4711,
				inviteToken: 'Ab3_x-Yz'
			})
		);
		expect(navigate).not.toHaveBeenCalled();

		act(() => result.current.leave());
		expect(navigate).toHaveBeenCalledWith(
			'/sessions/consultant/sessionView'
		);
	});

	it('still navigates straight away when nothing holds it', async () => {
		vi.mocked(apiCreateGroupChat).mockResolvedValue({ matrixRoomId: 'r1' });
		vi.mocked(apiGetSessionRoomsByRoomIds).mockRejectedValue(
			new Error('x')
		);
		const hold = vi.fn(() => false);
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		act(() => {
			result.current.submit(payload, { holdAfterSuccess: hold });
		});

		await waitFor(() =>
			expect(navigate).toHaveBeenCalledWith(
				'/sessions/consultant/sessionView'
			)
		);
		expect(hold).toHaveBeenCalledWith({
			seriesId: null,
			inviteToken: null
		});
	});

	it('does not invent a Series id from an unrelated session (#1499)', async () => {
		vi.mocked(apiCreateGroupChat).mockResolvedValue({ matrixRoomId: 'r1' });
		vi.mocked(apiGetSessionRoomsByRoomIds).mockResolvedValue({
			sessions: [{ chat: { id: 9, matrixRoomId: 'other' } }]
		} as any);
		const hold = vi.fn(() => true);
		const { result } = renderHook(() => useCreateChatSubmit(), { wrapper });

		act(() => {
			result.current.submit(payload, { holdAfterSuccess: hold });
		});

		await waitFor(() =>
			expect(hold).toHaveBeenCalledWith({
				seriesId: null,
				inviteToken: null
			})
		);
		expect(navigate).not.toHaveBeenCalled();
	});
});
