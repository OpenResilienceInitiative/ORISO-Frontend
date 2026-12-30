// @vitest-environment oriso-jsdom
/**
 * FE#2974, ADR-049 D1/D3: a chat the advice seeker deleted waits in the
 * archive. The counsellor gets neither "Archivieren" nor "Wiederherstellen";
 * a refused restore says why; a registered advice seeker deletes one chat
 * from the menu without a password.
 */
import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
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
import {
	ActiveSessionContext,
	AUTHORITIES,
	ConsultingTypesContext,
	ModalProvider,
	SessionsDataContext,
	SessionTypeContext,
	UserDataContext
} from '../../globalState';
import { SESSION_LIST_TYPES } from '../session/sessionHelpers';
import { apiPutDearchive } from '../../api';
import { resetTemporaryAccount } from '../temporaryAccount/temporaryAccountStore';
import { apiDeleteSessionAndUser } from '../../api/apiDeleteSessionAndUser';
import { apiDeleteGroupChat } from '../../api/apiDeleteGroupChat';
import { apiGetDeletionWindows } from '../../api/apiGetDeletionWindows';
import { SessionMenu } from './SessionMenu';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';

// Browser-only animation renderers have no canvas in jsdom.
vi.mock('lottie-web', () => ({ default: { loadAnimation: () => ({}) } }));
vi.mock('lottie-react', () => ({ default: () => null }));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options && Object.keys(options).length
				? `${key}:${Object.values(options).join('|')}`
				: key
	})
}));
vi.mock('../../hooks/useSessionTenantSettings', () => ({
	useSessionTenantSettings: () => ({ settings: {}, isLoading: false })
}));
vi.mock('../../hooks/useNotificationSettings', () => ({
	useNotificationSettings: () => ({
		settings: {},
		updateSettings: vi.fn()
	})
}));
vi.mock('../../hooks/useMatrixRoomUsers', () => ({
	useMatrixRoomUsers: () => ({ users: [] })
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => ({ releaseToggles: {} })
}));
vi.mock('../../api', async (importOriginal) => ({
	...(await importOriginal<object>()),
	apiPutArchive: vi.fn(),
	apiPutDearchive: vi.fn(),
	apiPutGroupChat: vi.fn()
}));
vi.mock('../../api/apiDeleteSessionAndUser', () => ({
	apiDeleteSessionAndUser: vi.fn()
}));
vi.mock('../../api/apiDeleteGroupChat', () => ({
	apiDeleteGroupChat: vi.fn()
}));
// A lookup that never answers; a test sets the answer in the store itself.
vi.mock('../../api/apiTemporaryAccount', async (importOriginal) => ({
	...(await importOriginal<object>()),
	apiGetTemporaryAccount: () => new Promise(() => {})
}));
vi.mock('../../api/apiGetDeletionWindows', () => ({
	apiGetDeletionWindows: vi.fn(() =>
		Promise.resolve({
			sessionReadWindow: 'P14D',
			groupChatReadWindow: 'PT2H'
		})
	)
}));

const baseSession = {
	isSession: true,
	isGroup: false,
	isEnquiry: false,
	rid: '!room-7:example.test',
	consultant: { id: 'counsellor' },
	user: { username: 'mia', displayName: 'Mia K.' },
	item: {
		id: 7,
		consultingType: 0,
		matrixRoomId: '!room-7:example.test',
		active: true,
		subscribed: true,
		status: 2,
		registrationType: 'REGISTERED'
	}
};

const counsellor = {
	userId: 'counsellor',
	grantedAuthorities: [AUTHORITIES.CONSULTANT_DEFAULT]
};
const seeker = {
	userId: 'seeker',
	userName: 'mia',
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
};

/** The confirm button, once the dialog knows the window. */
const readyConfirm = async () => {
	const confirm = (await screen.findByTestId(
		'delete-chat-confirm'
	)) as HTMLButtonElement;
	await waitFor(() => expect(confirm.disabled).toBe(false));
	return confirm;
};

const reload = vi.fn();
const dispatchSessions = vi.fn();

const Menu = ({
	userData = counsellor,
	session = baseSession,
	route = '/sessions/consultant/sessionView'
}: {
	userData?: object;
	session?: object;
	route?: string;
}) => (
	<MemoryRouter initialEntries={[route]}>
		<SessionTypeContext.Provider
			value={
				{
					type: SESSION_LIST_TYPES.MY_SESSION,
					path: '/sessions/consultant/sessionView'
				} as any
			}
		>
			<UserDataContext.Provider value={{ userData } as any}>
				<ActiveSessionContext.Provider
					value={
						{
							activeSession: session,
							reloadActiveSession: reload
						} as any
					}
				>
					<ConsultingTypesContext.Provider
						value={{ consultingTypes: [{ id: 0 }] } as any}
					>
						<SessionsDataContext.Provider
							value={{ dispatch: dispatchSessions } as any}
						>
							<ModalProvider>
								<SessionMenu
									hasUserInitiatedStopOrLeaveRequest={{
										current: false
									}}
								/>
							</ModalProvider>
						</SessionsDataContext.Provider>
					</ConsultingTypesContext.Provider>
				</ActiveSessionContext.Provider>
			</UserDataContext.Provider>
		</SessionTypeContext.Provider>
	</MemoryRouter>
);

beforeEach(() => {
	const host = document.createElement('div');
	host.id = 'overlay';
	document.body.appendChild(host);
	vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(
		() => [{ width: 100, height: 40 }] as unknown as DOMRectList
	);
	reload.mockReset();
	dispatchSessions.mockReset();
	vi.mocked(apiDeleteGroupChat).mockReset();
	vi.mocked(apiGetDeletionWindows).mockClear();
	// A registered person: looked up, and there is no temporary account.
	resetTemporaryAccount(null, 'ready');
	vi.mocked(apiPutDearchive).mockReset();
	vi.mocked(apiDeleteSessionAndUser).mockReset();
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		addEventListener() {},
		removeEventListener() {},
		addListener() {},
		removeListener() {}
	})) as any;
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	document.getElementById('overlay')?.remove();
});

const entries = () =>
	Array.from(document.querySelectorAll('.sessionMenu__item')).map(
		(el) => el.textContent ?? ''
	);
const entry = (label: string) =>
	Array.from(document.querySelectorAll('.sessionMenu__item')).find((el) =>
		el.textContent?.includes(label)
	) as Element;
const pending = {
	...baseSession,
	item: {
		...baseSession.item,
		status: 4,
		deletionDueAt: '2026-12-25T09:00:00Z',
		deletionRequestedBy: 'ADVICE_SEEKER'
	}
};
const refusal = (reason: string) =>
	new Response(null, { status: 409, headers: { 'X-Reason': reason } });

describe('SessionMenu while a deletion is pending (FE#2974)', () => {
	it('offers the counsellor neither archive nor restore for a deleted chat', () => {
		render(<Menu session={pending} />);
		expect(entries().some((t) => t.includes('chatFlyout.archive'))).toBe(
			false
		);
		cleanup();
		render(
			<Menu
				session={pending}
				route="/sessions/consultant/sessionView?sessionListTab=archive"
			/>
		);
		expect(entries().some((t) => t.includes('chatFlyout.dearchive'))).toBe(
			false
		);
	});

	it('offers neither once the advice seeker deleted the account', () => {
		render(
			<Menu
				session={{
					...baseSession,
					user: { ...baseSession.user, deleted: true }
				}}
			/>
		);
		expect(entries().some((t) => t.includes('chatFlyout.archive'))).toBe(
			false
		);
	});

	it('keeps archive and restore for an expired direct-link guest, whose chat stays (ADR-029 §5)', () => {
		const expiredGuest = {
			...baseSession,
			user: {
				...baseSession.user,
				deleted: true,
				temporaryAccount: { deleted: true }
			}
		};
		render(<Menu session={expiredGuest} />);
		expect(entry('chatFlyout.archive')).toBeTruthy();
		cleanup();
		render(
			<Menu
				session={expiredGuest}
				route="/sessions/consultant/sessionView?sessionListTab=archive"
			/>
		);
		expect(entry('chatFlyout.dearchive')).toBeTruthy();
	});

	it.each([
		[
			'SESSION_DELETION_PENDING',
			'sessionDeletion.restoreRefused.deletionPending'
		],
		['ACCOUNT_DELETED', 'sessionDeletion.restoreRefused.accountDeleted']
	])('explains a refused restore (%s) in a dialog', async (reason, text) => {
		vi.mocked(apiPutDearchive).mockRejectedValue(refusal(reason));
		render(
			<Menu route="/sessions/consultant/sessionView?sessionListTab=archive" />
		);
		fireEvent.click(entry('chatFlyout.dearchive'));

		const dialog = await screen.findByTestId('restore-refused-dialog');
		expect(dialog.textContent).toContain(
			'sessionDeletion.restoreRefused.title'
		);
		expect(dialog.textContent).toContain(text);
		expect(apiPutDearchive).toHaveBeenCalledWith(7, [
			'CONFLICT_WITH_RESPONSE',
			'CATCH_ALL_EXCEPT_UNAUTHORIZED'
		]);
		fireEvent.click(screen.getByTestId('restore-refused-ok'));
		await waitFor(() =>
			expect(screen.queryByTestId('restore-refused-dialog')).toBeNull()
		);
	});

	it('keeps the generic error for any other failed restore', async () => {
		vi.mocked(apiPutDearchive).mockRejectedValue(new Error('CATCH_ALL'));
		render(
			<Menu route="/sessions/consultant/sessionView?sessionListTab=archive" />
		);
		fireEvent.click(entry('chatFlyout.dearchive'));

		await waitFor(() =>
			expect(document.body.textContent).toContain(
				'groupChat.createError.overlay.headline'
			)
		);
		expect(screen.queryByTestId('restore-refused-dialog')).toBeNull();
	});
});

describe('SessionMenu: a registered advice seeker deletes a chat (FE#2974)', () => {
	it('deletes without a password after one confirmation, then reloads the chat', async () => {
		vi.mocked(apiDeleteSessionAndUser).mockResolvedValue(undefined);
		render(<Menu userData={seeker} />);

		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		const dialog = await screen.findByTestId('delete-chat-dialog');
		expect(dialog.textContent).toContain(
			'sessionDeletion.deleteChat.title'
		);
		// The window the server applies (GET /users/deletion-windows).
		await waitFor(() =>
			expect(dialog.textContent).toContain(
				'sessionDeletion.deleteChat.text:sessionDeletion.window.days:14'
			)
		);
		expect(dialog.querySelector('input[type="password"]')).toBeNull();
		expect(apiDeleteSessionAndUser).not.toHaveBeenCalled();

		fireEvent.click(screen.getByTestId('delete-chat-confirm'));
		expect(apiDeleteSessionAndUser).toHaveBeenCalledWith(7);
		await waitFor(() => expect(reload).toHaveBeenCalled());
		await waitFor(() =>
			expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
		);
	});

	it('waits for the window, so "immediately" is never confirmed as undoable', async () => {
		let answer!: (dto: object) => void;
		vi.mocked(apiGetDeletionWindows).mockReturnValueOnce(
			new Promise<any>((resolve) => {
				answer = resolve;
			})
		);
		vi.mocked(apiDeleteSessionAndUser).mockResolvedValue(undefined as any);
		render(<Menu userData={seeker} />);
		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		const confirm = await screen.findByTestId('delete-chat-confirm');
		fireEvent.click(confirm);
		expect(apiDeleteSessionAndUser).not.toHaveBeenCalled();
		expect(screen.queryByText(/deleteChat\.text:/)).toBeNull();

		answer({ sessionReadWindow: 'PT0S' });
		await screen.findByText('sessionDeletion.deleteChat.textNow');
		fireEvent.click(await readyConfirm());
		expect(apiDeleteSessionAndUser).toHaveBeenCalledWith(7);
		await waitFor(() =>
			expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
		);
	});

	it('closes the dialog and reports a failed deletion with the error pop-up (#2322)', async () => {
		appSnackbarStack.clear();
		vi.mocked(apiDeleteSessionAndUser).mockRejectedValue(
			new Error('FORBIDDEN')
		);
		render(<Menu userData={seeker} />);

		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		fireEvent.click(await readyConfirm());

		await waitFor(() =>
			expect(
				appSnackbarStack
					.getSnapshot()
					.map((item) => [item.id, item.announcement])
			).toEqual([
				[
					'session-delete-chat-failed',
					'sessionDeletion.deleteChat.failedTitle. sessionDeletion.deleteChat.failedText'
				]
			])
		);
		expect(screen.queryByTestId('delete-chat-dialog')).toBeNull();
		expect(reload).not.toHaveBeenCalled();
		appSnackbarStack.clear();
	});

	it('never deletes another chat than the one the dialog was opened for', async () => {
		vi.mocked(apiDeleteSessionAndUser).mockResolvedValue(undefined);
		const view = render(<Menu userData={seeker} />);
		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		await screen.findByTestId('delete-chat-dialog');

		const other = {
			...baseSession,
			item: { ...baseSession.item, id: 8 }
		};
		view.rerender(<Menu userData={seeker} session={other} />);
		await waitFor(() =>
			expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
		);

		// Back in the first chat, the old question does not come up again.
		view.rerender(<Menu userData={seeker} />);
		expect(screen.queryByTestId('delete-chat-dialog')).toBeNull();
		expect(apiDeleteSessionAndUser).not.toHaveBeenCalled();
	});

	it('a finished deletion leaves the dialog of another chat open', async () => {
		let finish!: () => void;
		vi.mocked(apiDeleteSessionAndUser).mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			}) as any
		);
		const view = render(<Menu userData={seeker} />);
		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		fireEvent.click(await readyConfirm());

		const other = {
			...baseSession,
			item: { ...baseSession.item, id: 8 }
		};
		view.rerender(<Menu userData={seeker} session={other} />);
		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		await screen.findByTestId('delete-chat-dialog');
		await act(async () => finish());
		expect(screen.getByTestId('delete-chat-dialog')).toBeTruthy();
		// The reload belongs to the first chat and would show it over this one.
		expect(reload).not.toHaveBeenCalled();
	});

	it.each([
		['the menu stays mounted', false],
		['the view mounts anew for each chat', true]
	])(
		'sends no second request after leaving the chat and coming back: %s',
		async (_case, remount) => {
			let finish!: () => void;
			vi.mocked(apiDeleteSessionAndUser).mockReturnValueOnce(
				new Promise<void>((resolve) => {
					finish = resolve;
				}) as any
			);
			const other = {
				...baseSession,
				item: { ...baseSession.item, id: 8 }
			};
			const key = (visit: string) => (remount ? visit : 'menu');
			const view = render(<Menu key={key('first')} userData={seeker} />);
			fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
			fireEvent.click(await readyConfirm());

			view.rerender(
				<Menu key={key('other')} userData={seeker} session={other} />
			);
			view.rerender(<Menu key={key('back')} userData={seeker} />);
			fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
			const confirm = await screen.findByTestId('delete-chat-confirm');
			// The window is known, so only the running deletion locks it.
			await screen.findByText(
				'sessionDeletion.deleteChat.text:sessionDeletion.window.days:14'
			);
			expect((confirm as HTMLButtonElement).disabled).toBe(true);
			fireEvent.click(confirm);
			expect(apiDeleteSessionAndUser).toHaveBeenCalledOnce();

			await act(async () => finish());
			await waitFor(() =>
				expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
			);
			expect(reload).toHaveBeenCalledOnce();
		}
	);

	it('stays open and sends one request while the deletion runs', async () => {
		let finish!: () => void;
		vi.mocked(apiDeleteSessionAndUser).mockReturnValueOnce(
			new Promise<void>((resolve) => {
				finish = resolve;
			}) as any
		);
		render(<Menu userData={seeker} />);
		fireEvent.click(entry('sessionDeletion.deleteChat.menu'));
		fireEvent.click(await readyConfirm());

		fireEvent.click(screen.getByTestId('delete-chat-cancel'));
		fireEvent.click(screen.getByTestId('m3-dialog-close'));
		fireEvent.keyDown(screen.getByTestId('delete-chat-dialog'), {
			key: 'Escape'
		});
		fireEvent.click(screen.getByTestId('delete-chat-confirm'));
		expect(screen.getByTestId('delete-chat-dialog')).toBeTruthy();
		expect(apiDeleteSessionAndUser).toHaveBeenCalledOnce();

		await act(async () => finish());
		await waitFor(() =>
			expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
		);
	});

	it('offers the chat deletion only once it is known that the account is not temporary', () => {
		const offered = () =>
			entries().some((t) =>
				t.includes('sessionDeletion.deleteChat.menu')
			);
		resetTemporaryAccount();
		render(<Menu userData={seeker} />);
		expect(offered()).toBe(false);
		act(() => resetTemporaryAccount(null, 'failed'));
		expect(offered()).toBe(false);
		act(() => resetTemporaryAccount(null, 'ready'));
		expect(offered()).toBe(true);
	});

	it('offers no chat deletion to the counsellor, for a deleted chat or a group', () => {
		render(<Menu />);
		expect(
			entries().some((t) => t.includes('sessionDeletion.deleteChat.menu'))
		).toBe(false);
		cleanup();
		render(<Menu userData={seeker} session={pending} />);
		expect(
			entries().some((t) => t.includes('sessionDeletion.deleteChat.menu'))
		).toBe(false);
	});
});

describe('SessionMenu: the owner deletes a Gesprächskreis (#2730)', () => {
	const circle = {
		...baseSession,
		isSession: false,
		isGroup: true,
		item: {
			...baseSession.item,
			id: 42,
			active: false,
			conversationType: 'SELF_HELP',
			moderators: ['co-moderator']
		}
	};
	const offered = () =>
		entries().some((t) => t.includes('sessionDeletion.deleteCircle.menu'));

	it('is offered to the owner only', () => {
		render(<Menu session={circle} />);
		expect(offered()).toBe(true);
		cleanup();
		render(
			<Menu
				session={circle}
				userData={{ ...counsellor, userId: 'co-moderator' }}
			/>
		);
		expect(offered()).toBe(false);
		cleanup();
		render(<Menu session={circle} userData={seeker} />);
		expect(offered()).toBe(false);
	});

	it('is gone once the circle is deleted', () => {
		render(
			<Menu
				session={{
					...circle,
					item: {
						...circle.item,
						deletionDueAt: '2099-12-25T09:00:00Z'
					}
				}}
			/>
		);
		expect(offered()).toBe(false);
	});

	it('asks for the window when the dialog opens, not once per page', async () => {
		render(<Menu session={circle} />);
		expect(apiGetDeletionWindows).not.toHaveBeenCalled();
		const openDialog = async () => {
			fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
			return screen.findByTestId('delete-chat-dialog');
		};

		const first = await openDialog();
		await waitFor(() =>
			expect(first.textContent).toContain(
				'sessionDeletion.window.hours:2'
			)
		);
		fireEvent.click(screen.getByTestId('delete-chat-cancel'));

		// An admin set the window to "immediately" in the meantime.
		vi.mocked(apiGetDeletionWindows).mockResolvedValueOnce({
			groupChatReadWindow: 'PT0S'
		});
		const second = await openDialog();
		await waitFor(() =>
			expect(second.textContent).toContain(
				'sessionDeletion.deleteCircle.textNow'
			)
		);
	});

	it('asks first, names the window, then takes the circle off the list', async () => {
		vi.mocked(apiDeleteGroupChat).mockResolvedValue(undefined);
		render(<Menu session={circle} />);

		fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
		const dialog = await screen.findByTestId('delete-chat-dialog');
		await waitFor(() =>
			expect(dialog.textContent).toContain(
				'sessionDeletion.deleteCircle.text:sessionDeletion.window.hours:2'
			)
		);
		expect(apiDeleteGroupChat).not.toHaveBeenCalled();

		fireEvent.click(screen.getByTestId('delete-chat-confirm'));
		expect(apiDeleteGroupChat).toHaveBeenCalledWith(42);
		await waitFor(() =>
			expect(dispatchSessions).toHaveBeenCalledWith({
				type: 'REMOVE_SESSIONS',
				ids: ['!room-7:example.test'],
				isGroup: true
			})
		);
		expect(apiDeleteSessionAndUser).not.toHaveBeenCalled();
	});

	it('takes a circle without a room off the list as a group, not a session with the same id', async () => {
		vi.mocked(apiDeleteGroupChat).mockResolvedValue(undefined);
		render(
			<Menu
				session={{
					...circle,
					item: { ...circle.item, matrixRoomId: undefined }
				}}
			/>
		);
		fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
		fireEvent.click(await readyConfirm());
		await waitFor(() =>
			expect(dispatchSessions).toHaveBeenCalledWith({
				type: 'REMOVE_SESSIONS',
				ids: [42],
				isGroup: true
			})
		);
	});

	it('drops the question when a session with the same id is opened', async () => {
		const view = render(<Menu session={circle} />);
		fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
		await screen.findByTestId('delete-chat-dialog');
		view.rerender(
			<Menu
				session={{
					...baseSession,
					item: { ...baseSession.item, id: circle.item.id }
				}}
			/>
		);
		await waitFor(() =>
			expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
		);
		expect(apiDeleteGroupChat).not.toHaveBeenCalled();
	});

	it.each([
		['the menu stays mounted', false],
		['the view mounts anew for each chat', true]
	])(
		'sends no second request after leaving the circle and coming back: %s',
		async (_case, remount) => {
			let finish!: () => void;
			vi.mocked(apiDeleteGroupChat).mockReturnValueOnce(
				new Promise<void>((resolve) => {
					finish = resolve;
				}) as any
			);
			const key = (visit: string) => (remount ? visit : 'menu');
			const view = render(<Menu key={key('first')} session={circle} />);
			fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
			fireEvent.click(await readyConfirm());

			view.rerender(
				<Menu
					key={key('other')}
					session={{ ...circle, item: { ...circle.item, id: 43 } }}
				/>
			);
			view.rerender(<Menu key={key('back')} session={circle} />);
			fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
			// The window is known, so only the running deletion locks it.
			await screen.findByText(
				'sessionDeletion.deleteCircle.text:sessionDeletion.window.hours:2'
			);
			const confirm = screen.getByTestId(
				'delete-chat-confirm'
			) as HTMLButtonElement;
			expect(confirm.disabled).toBe(true);
			fireEvent.click(confirm);
			expect(apiDeleteGroupChat).toHaveBeenCalledOnce();

			await act(async () => finish());
			await waitFor(() =>
				expect(screen.queryByTestId('delete-chat-dialog')).toBeNull()
			);
			expect(dispatchSessions).toHaveBeenCalledOnce();
		}
	);

	it('keeps the circle and reports a failed deletion', async () => {
		appSnackbarStack.clear();
		vi.mocked(apiDeleteGroupChat).mockRejectedValue(new Error('CATCH_ALL'));
		render(<Menu session={circle} />);
		fireEvent.click(entry('sessionDeletion.deleteCircle.menu'));
		fireEvent.click(await readyConfirm());

		await waitFor(() =>
			expect(appSnackbarStack.getSnapshot()[0]?.announcement).toBe(
				'sessionDeletion.deleteCircle.failedTitle. sessionDeletion.deleteChat.failedText'
			)
		);
		expect(dispatchSessions).not.toHaveBeenCalled();
		appSnackbarStack.clear();
	});
});
