// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen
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

const getList = vi.hoisted(() => vi.fn());
const practice = vi.hoisted(() => ({ active: false }));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { number?: number }) =>
			options?.number ? `${key}:${options.number}` : key
	})
}));
vi.mock('../../api/apiGetConsultantSessionList', () => ({
	apiGetConsultantSessionList: getList
}));
vi.mock('../../practice', () => ({ usePracticeActive: () => practice.active }));

const { UserDataContext } = await import('../../globalState');
const { messageEventEmitter } = await import(
	'../../services/messageEventEmitter'
);
const { SessionListRailProvider } = await import('./SessionListRailContext');
const {
	RUNNING_LIVE_CHATS_EVENT_DELAY_MS,
	RUNNING_LIVE_CHATS_REFRESH_MS,
	RunningLiveChatsBar
} = await import('./RunningLiveChatsBar');

const liveChat = (id: number, displayName: string, status = 2) => ({
	session: {
		id,
		status,
		registrationType: 'ANONYMOUS',
		matrixRoomId: `!r${id}:oriso.test`
	},
	consultant: { id: 'me' },
	user: { username: `guest${id}`, displayName }
});
const answer = (...sessions: unknown[]) =>
	getList.mockResolvedValue({ sessions, total: sessions.length });

const tick = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

const renderBar = async ({
	path = '/sessions/consultant/sessionPreview',
	rail = false,
	onWiden = undefined as (() => void) | undefined
} = {}) => {
	render(
		<MemoryRouter initialEntries={[path]}>
			<UserDataContext.Provider
				value={{
					userData: { userId: 'me' } as any,
					setUserData: () => undefined
				}}
			>
				<SessionListRailProvider rail={rail} onWiden={onWiden}>
					<RunningLiveChatsBar />
				</SessionListRailProvider>
			</UserDataContext.Provider>
		</MemoryRouter>
	);
	await tick();
};

describe('the running live chats above the conversation lists (#3039)', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		getList.mockReset();
		practice.active = false;
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('names and links every running live chat, and marks the open one', async () => {
		answer(liveChat(7, 'Fuchs'), liveChat(8, 'Igel'), liveChat(9, 'x', 3));
		await renderBar({
			path: '/sessions/consultant/sessionView/!r7%3Aoriso.test/7'
		});

		expect(
			screen.getByRole('region', { name: 'liveChat.running.title:2' })
		).toBeTruthy();
		const links = screen.getAllByRole('link');
		expect(links.map((link) => link.textContent)).toEqual([
			'Igel',
			'Fuchs'
		]);
		expect(links[0].getAttribute('href')).toBe(
			'/sessions/consultant/sessionView/!r8%3Aoriso.test/8'
		);
		expect(links.map((l) => l.getAttribute('aria-current'))).toEqual([
			null,
			'page'
		]);
		expect(screen.getByText('liveChat.running.hint')).toBeTruthy();
	});

	it('reads far enough to find a chat forgotten at the end of the list', async () => {
		answer(liveChat(7, 'Fuchs'));
		await renderBar();
		expect(getList.mock.calls[0][0].count).toBeGreaterThanOrEqual(1000);
		expect(screen.queryByText('liveChat.running.hint')).toBeNull();
	});

	it('takes no room when none is running', async () => {
		getList.mockRejectedValue(new Error('EMPTY'));
		await renderBar();
		expect(document.querySelector('.runningLiveChatsBar')).toBeNull();
		getList.mockClear();
		await tick(RUNNING_LIVE_CHATS_REFRESH_MS * 2);
		expect(getList).not.toHaveBeenCalled();
	});

	it('looks again once for a burst of list refreshes', async () => {
		answer(liveChat(7, 'Fuchs'));
		await renderBar();
		answer(liveChat(7, 'Fuchs'), liveChat(8, 'Igel'));
		getList.mockClear();
		act(() => {
			messageEventEmitter.emit({ refreshSessionList: true });
			messageEventEmitter.emit({ refreshSessionList: true });
			messageEventEmitter.emit({ roomId: '!r7:oriso.test' });
		});
		await tick(RUNNING_LIVE_CHATS_EVENT_DELAY_MS);
		expect(getList).toHaveBeenCalledTimes(1);
		expect(screen.getAllByRole('link')).toHaveLength(2);
	});

	it('does not look again for enquiry refreshes and single messages', async () => {
		answer(liveChat(7, 'Fuchs'));
		await renderBar();
		getList.mockClear();
		act(() => {
			messageEventEmitter.emit({ refreshEnquiryList: true });
			messageEventEmitter.emit({ roomId: '!r7:oriso.test' });
		});
		await tick(RUNNING_LIVE_CHATS_EVENT_DELAY_MS);
		expect(getList).not.toHaveBeenCalled();
	});

	it('drops a chat the guest ended, and keeps the chats when a lookup fails', async () => {
		answer(liveChat(7, 'Fuchs'), liveChat(8, 'Igel'));
		await renderBar();
		getList.mockRejectedValue(new Error('CATCH_ALL'));
		await tick(RUNNING_LIVE_CHATS_REFRESH_MS);
		expect(screen.getAllByRole('link')).toHaveLength(2);
		answer(liveChat(8, 'Igel'));
		await tick(RUNNING_LIVE_CHATS_REFRESH_MS);
		expect(screen.getAllByRole('link')).toHaveLength(1);
	});

	it('looks again when the first lookup failed', async () => {
		getList.mockRejectedValue(new Error('CATCH_ALL'));
		await renderBar();
		answer(liveChat(7, 'Fuchs'));
		await tick(RUNNING_LIVE_CHATS_REFRESH_MS);
		expect(screen.getAllByRole('link')).toHaveLength(1);
	});

	it('shows the number in the narrow rail and opens the column', async () => {
		answer(liveChat(7, 'Fuchs'), liveChat(8, 'Igel'));
		const widen = vi.fn();
		await renderBar({ rail: true, onWiden: widen });
		const button = screen.getByRole('button', {
			name: 'liveChat.running.title:2'
		});
		expect(button.textContent).toContain('2');
		fireEvent.click(button);
		expect(widen).toHaveBeenCalled();
	});

	it('stays out of practice mode', async () => {
		practice.active = true;
		answer(liveChat(7, 'Fuchs'));
		await renderBar();
		expect(getList).not.toHaveBeenCalled();
	});
});
