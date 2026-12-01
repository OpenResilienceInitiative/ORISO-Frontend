// @vitest-environment oriso-jsdom
import React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	waitFor
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { SessionsList } from './SessionsList';
import {
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { messageEventEmitter } from '../../services/messageEventEmitter';

const getList = vi.hoisted(() => vi.fn());
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api')>()),
	apiGetConsultantSessionList: getList
}));
// Unmocked, these hit the network and settle after jsdom teardown
// (CI: unhandled "window is not defined" from requestCollector).
vi.mock('../../api/apiUserDrafts', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../api/apiUserDrafts')>()),
	apiGetUserDrafts: () =>
		Promise.resolve({ items: [], page: 0, perPage: 200 })
}));
vi.mock('../../api/apiSetLiveChatAvailability', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../api/apiSetLiveChatAvailability')
	>()),
	apiGetLiveChatAvailability: () => Promise.resolve(false)
}));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('../../globalState', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../globalState')>()),
	useTenant: () => ({})
}));
vi.mock('./SessionsListToolbar', async (importOriginal) => ({
	...(await importOriginal<typeof import('./SessionsListToolbar')>()),
	SessionsListToolbar: ({ onChipToggle }) => (
		<button onClick={() => onChipToggle('liveChat')}>Live chat</button>
	)
}));
vi.mock('../displayFilter', async (importOriginal) => ({
	...(await importOriginal<typeof import('../displayFilter')>()),
	DisplayFilterDialog: () => null
}));
afterEach(() => cleanup());

function renderList(
	dispatch = vi.fn(),
	type = SESSION_LIST_TYPES.ENQUIRY
) {
	return render(
		<MemoryRouter initialEntries={['/sessions/consultant/sessionPreview']}>
			<UserDataContext.Provider
				value={
					{
						userData: { userRoles: ['consultant'] },
						setUserData: vi.fn()
					} as any
				}
			>
				<SessionTypeContext.Provider
					value={
						{
							type,
							path: '/sessions/consultant/sessionPreview'
						} as any
					}
				>
					<SessionsDataContext.Provider
						value={{ sessions: [], dispatch } as any}
					>
						<SessionsList
							defaultLanguage="de"
							sessionTypes={[] as any}
						/>
					</SessionsDataContext.Provider>
				</SessionTypeContext.Provider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
}

const timeout = () => new Error('TIMEOUT');
const row = (id: number) => ({
	session: { id, matrixRoomId: `!r${id}:x`, status: 2 },
	user: { username: `u${id}` },
	consultant: {}
});
const reloadNotice = (view: ReturnType<typeof render>) =>
	view.queryByTestId('sessions-list-reload-notice');
const reloadButton = (view: ReturnType<typeof render>) =>
	view.container.querySelector(
		'.sessionsList__reloadWrapper button'
	) as HTMLElement;

it('repeats the first page, not page two, after the first page failed', async () => {
	getList.mockReset();
	getList.mockRejectedValueOnce(timeout());
	getList.mockResolvedValue({ sessions: [row(1)], total: 1 });
	const view = renderList(vi.fn(), SESSION_LIST_TYPES.MY_SESSION);
	await waitFor(() => expect(reloadNotice(view)).not.toBeNull());
	fireEvent.click(reloadButton(view));
	await waitFor(() => expect(getList).toHaveBeenCalledTimes(2));
	expect(getList.mock.calls[1][0].offset).toBe(0);
	await waitFor(() => expect(reloadNotice(view)).toBeNull());
});

it('retries a failed first page on its own', async () => {
	getList.mockReset();
	getList.mockRejectedValueOnce(timeout());
	getList.mockResolvedValue({ sessions: [row(1)], total: 1 });
	const view = renderList(vi.fn(), SESSION_LIST_TYPES.MY_SESSION);
	await waitFor(() => expect(reloadNotice(view)).not.toBeNull());
	await waitFor(() => expect(getList).toHaveBeenCalledTimes(2), {
		timeout: 5_000
	});
	expect(getList.mock.calls[1][0].offset).toBe(0);
	await waitFor(() => expect(reloadNotice(view)).toBeNull());
}, 10_000);

it('says the source is slow instead of "no conversations" when a live refresh replaced the first page and timed out', async () => {
	getList.mockReset();
	getList.mockReturnValueOnce(new Promise(() => {}));
	getList.mockRejectedValueOnce(timeout());
	getList.mockResolvedValue({ sessions: [row(1)], total: 1 });
	const view = renderList(vi.fn(), SESSION_LIST_TYPES.MY_SESSION);
	await waitFor(() => expect(getList).toHaveBeenCalledTimes(1));
	act(() => messageEventEmitter.emit({ refreshSessionList: true }));
	await waitFor(() => expect(reloadNotice(view)).not.toBeNull());
	expect(view.container.querySelector('[data-list-empty]')).toBeNull();
});

it('keeps a genuinely empty list (204) as empty without retrying', async () => {
	getList.mockReset();
	getList.mockRejectedValue(new Error('EMPTY'));
	const view = renderList(vi.fn(), SESSION_LIST_TYPES.MY_SESSION);
	await waitFor(() =>
		expect(view.container.querySelector('[data-list-empty]')).not.toBeNull()
	);
	expect(reloadNotice(view)).toBeNull();
	expect(getList).toHaveBeenCalledTimes(1);
});
