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
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { NotificationsContext } from '../../globalState';
import { loadMyConversations, MessageForwarding } from './MessageForwarding';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import type { ForwardSelection } from './useForwardSelection';
import { listedInternalChat } from './internalChat.fixtures';

/** Ids of the error pop-ups on the app stack (the one way to report a failure). */
const errorPopups = () =>
	appSnackbarStack.getSnapshot().map((entry) => entry.id);

/* The spy only records the call; the result comes from a plain function, so
   a rejection is the component's to handle (a rejecting vi.fn is reported
   as unhandled by the runner even when the caller catches it). */
const forward = vi.hoisted(() => ({
	spy: vi.fn(),
	result: (): Promise<object> =>
		Promise.resolve({
			messages: 0,
			skipped: [],
			failedRoomIds: [],
			delivered: []
		})
}));
const forwardMessages = forward.spy;

vi.mock('../../globalState/context/MatrixClientContext', () => ({
	useMatrixClient: () => ({
		matrixClientService: {
			forwardMessages: (...args: unknown[]) => {
				forward.spy(...args);
				return forward.result();
			}
		}
	})
}));

const sessionList = vi.hoisted(() => ({ page: vi.fn() }));
vi.mock('../../api/apiGetConsultantSessionList', () => ({
	apiGetConsultantSessionList: (...args: unknown[]) =>
		sessionList.page(...args)
}));

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.count !== undefined ? `${key}:${options.count}` : key
	})
}));

const selection = (ids: string[]): ForwardSelection => ({
	active: true,
	selectedIds: ids,
	selected: new Set(ids),
	start: vi.fn(),
	toggle: vi.fn(),
	clear: vi.fn()
});

const conversations = async () =>
	[
		{
			chat: {
				id: 1,
				topic: 'Team Nord',
				matrixRoomId: '!team:x',
				conversationType: 'INTERNAL_GROUP',
				subscribed: true,
				active: true
			}
		},
		{
			chat: {
				id: 4,
				topic: 'Team Süd',
				matrixRoomId: '!sued:x',
				conversationType: 'INTERNAL_GROUP',
				subscribed: true,
				active: true
			}
		},
		{
			chat: {
				id: 2,
				topic: 'Gesprächskreis',
				matrixRoomId: '!group:x',
				conversationType: 'SELF_HELP'
			}
		},
		{
			session: {
				id: 3,
				matrixRoomId: '!seeker:x',
				conversationType: 'AGENCY_COUNSELLING'
			},
			user: { username: 'robbe_aven_9676' }
		}
	] as any;

const renderFlow = (sel: ForwardSelection) => {
	const addNotification = vi.fn();
	render(
		<NotificationsContext.Provider
			value={{ addNotification, notifications: [] } as any}
		>
			<MessageForwarding
				selection={sel}
				sourceRoomId="!source:x"
				loadConversations={conversations}
			/>
		</NotificationsContext.Provider>
	);
	return { addNotification };
};

describe('MessageForwarding (P1 v2.0.21, FE#2926)', () => {
	beforeEach(() => forwardMessages.mockReset());
	afterEach(() => {
		cleanup();
		appSnackbarStack.clear();
	});

	it('shows nothing while no selection runs', () => {
		const { container } = render(
			<MessageForwarding
				selection={{ ...selection([]), active: false }}
				sourceRoomId="!source:x"
				loadConversations={conversations}
			/>
		);
		expect(container.innerHTML).toBe('');
	});

	it('offers only internal group chats and forwards the ticked messages there', async () => {
		forward.result = () =>
			Promise.resolve({
				messages: 2,
				skipped: [],
				failedRoomIds: [],
				delivered: ['!team:x|$1', '!team:x|$2']
			});
		const sel = selection(['$1', '$2']);
		const { addNotification } = renderFlow(sel);

		expect(screen.getByText('message.forwarded.selected:2')).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		const team = await screen.findByRole('checkbox', { name: 'Team Nord' });
		expect(
			screen.queryByRole('checkbox', { name: 'Gesprächskreis' })
		).toBeNull();
		expect(screen.queryByText(/robbe/)).toBeNull();

		fireEvent.click(team);
		await act(async () => {
			fireEvent.click(screen.getByTestId('forward-target-submit'));
		});

		expect(forwardMessages).toHaveBeenCalledWith(
			'!source:x',
			['$1', '$2'],
			['!team:x'],
			new Set()
		);
		expect(sel.clear).toHaveBeenCalled();
		expect(addNotification).toHaveBeenCalledWith(
			expect.objectContaining({ notificationType: 'success' })
		);
	});

	it('offers internal chats as UserService lists them, with their technical session (FE#3071)', async () => {
		render(
			<MessageForwarding
				selection={selection(['$1'])}
				sourceRoomId="!source:x"
				loadConversations={async () => [
					listedInternalChat(1, '!source:x', 'Team Nord'),
					listedInternalChat(2, '!kollegen:x', 'Kollegium')
				]}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		expect(
			await screen.findByRole('checkbox', { name: 'Kollegium' })
		).toBeTruthy();
		expect(
			screen.queryByRole('checkbox', { name: 'Team Nord' })
		).toBeNull();
	});

	it('says so when the forward fails and keeps the selection', async () => {
		forward.result = () => Promise.reject(new Error('offline'));
		const sel = selection(['$1']);
		renderFlow(sel);
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		fireEvent.click(
			await screen.findByRole('checkbox', { name: 'Team Nord' })
		);
		await act(async () => {
			fireEvent.click(screen.getByTestId('forward-target-submit'));
		});
		await waitFor(() => expect(errorPopups()).toContain('forward-failed'));
		expect(sel.clear).not.toHaveBeenCalled();
	});

	it('names the chat that failed, keeps the dialog and retries only what is missing', async () => {
		forward.result = () =>
			Promise.resolve({
				messages: 0,
				skipped: [],
				failedRoomIds: ['!sued:x'],
				delivered: ['!team:x|$1']
			});
		const sel = selection(['$1']);
		renderFlow(sel);
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		fireEvent.click(
			await screen.findByRole('checkbox', { name: 'Team Nord' })
		);
		fireEvent.click(screen.getByRole('checkbox', { name: 'Team Süd' }));
		await act(async () => {
			fireEvent.click(screen.getByTestId('forward-target-submit'));
		});
		expect(errorPopups()).toContain('forward-failed');
		expect(sel.clear).not.toHaveBeenCalled();
		await act(async () => {
			fireEvent.click(screen.getByTestId('forward-target-submit'));
		});
		expect(forwardMessages).toHaveBeenLastCalledWith(
			'!source:x',
			['$1'],
			['!team:x', '!sued:x'],
			new Set(['!team:x|$1'])
		);
	});

	it('says it is loading, and ignores a late answer from an earlier opening', async () => {
		let failFirst: (reason: Error) => void = () => undefined;
		let calls = 0;
		const load = () => {
			calls += 1;
			return calls === 1
				? new Promise<any[]>((_resolve, reject) => {
						failFirst = reject;
					})
				: conversations();
		};
		const { container } = render(
			<MessageForwarding
				selection={selection(['$1'])}
				sourceRoomId="!source:x"
				loadConversations={load}
			/>
		);
		const openFromBar = () =>
			fireEvent.click(
				container.querySelector(
					'[data-cy="forward-selection-submit"]'
				) as HTMLElement
			);
		openFromBar();
		expect(screen.getByText('message.forwarded.loading')).toBeTruthy();
		fireEvent.click(screen.getByText('message.forwarded.dialogCancel'));
		openFromBar();
		await screen.findByRole('checkbox', { name: 'Team Nord' });
		await act(async () => {
			failFirst(new Error('late'));
		});
		expect(screen.queryByText('message.forwarded.loadFailed')).toBeNull();
		expect(
			screen.getByRole('checkbox', { name: 'Team Nord' })
		).toBeTruthy();
	});

	it('tells the person when the chat list was cut', async () => {
		render(
			<MessageForwarding
				selection={selection(['$1'])}
				sourceRoomId="!source:x"
				loadConversations={async () => ({
					items: await conversations(),
					truncated: true
				})}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		expect(
			await screen.findByText('message.forwarded.listTruncated')
		).toBeTruthy();
		expect(
			screen.getByRole('checkbox', { name: 'Team Nord' })
		).toBeTruthy();
	});

	it('says the chats could not be loaded instead of "no chats"', async () => {
		render(
			<MessageForwarding
				selection={selection(['$1'])}
				sourceRoomId="!source:x"
				loadConversations={() => Promise.reject(new Error('down'))}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: /message.forwarded.action/ })
		);
		expect(
			await screen.findByText('message.forwarded.loadFailed')
		).toBeTruthy();
	});

	it('ends the selection with the ✕', () => {
		const sel = selection(['$1']);
		renderFlow(sel);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'message.forwarded.cancelSelection'
			})
		);
		expect(sel.clear).toHaveBeenCalled();
	});
});

describe('loadMyConversations', () => {
	const items = (from: number, n: number) =>
		Array.from({ length: n }, (_, i) => ({ chat: { id: from + i } }));

	it('pages by what arrived and stops at the total, even when the backend serves short pages', async () => {
		sessionList.page.mockReset();
		sessionList.page
			.mockResolvedValueOnce({ sessions: items(0, 50), total: 80 })
			.mockResolvedValueOnce({ sessions: items(50, 30), total: 80 });
		const result = await loadMyConversations();
		expect(result.items).toHaveLength(80);
		expect(result.truncated).toBe(false);
		expect(
			sessionList.page.mock.calls.map(([query]) => query.offset)
		).toEqual([0, 50]);
	});

	it('says the list was cut when the page cap ends it with more to read', async () => {
		sessionList.page.mockReset();
		sessionList.page.mockImplementation(async ({ offset }) => ({
			sessions: items(offset, 100),
			total: 5000
		}));
		const result = await loadMyConversations();
		expect(result.truncated).toBe(true);
		expect(result.items).toHaveLength(1000);
	});

	it('passes the abort signal to every page request', async () => {
		sessionList.page.mockReset();
		sessionList.page.mockResolvedValueOnce({ sessions: items(0, 3) });
		const controller = new AbortController();
		await loadMyConversations(controller.signal);
		expect(sessionList.page.mock.calls[0][0].signal).toBe(
			controller.signal
		);
	});

	it('stops on a short page when the backend sends no total', async () => {
		sessionList.page.mockReset();
		sessionList.page.mockResolvedValueOnce({ sessions: items(0, 3) });
		expect((await loadMyConversations()).items).toHaveLength(3);
		expect(sessionList.page).toHaveBeenCalledTimes(1);
	});
});
