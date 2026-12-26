// @vitest-environment oriso-jsdom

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
import { DELETE_ACCOUNT_FAILED_ID, DeleteAccount } from './DeleteAccount';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import type { ButtonItem } from '../button/Button';

const calls = vi.hoisted(() => ({
	deleteAccount: vi.fn(),
	capture: vi.fn(),
	cleanup: vi.fn(),
	isCurrentSession: vi.fn(),
	removeCookies: vi.fn()
}));
const config = vi.hoisted(() => ({
	value: { urls: { home: '#home' } } as Record<string, unknown>
}));
const windows = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('../../api', () => ({
	apiDeleteAskerAccount: calls.deleteAccount,
	FETCH_ERRORS: { BAD_REQUEST: 'BAD_REQUEST' }
}));
vi.mock('../../services/matrixAccountStorage', () => ({
	captureMatrixAccountForDeletion: calls.capture,
	clearDeletedMatrixAccountStorage: calls.cleanup,
	isDeletedAccountSessionCurrent: calls.isCurrentSession
}));
vi.mock('../sessionCookie/accessSessionCookie', () => ({
	removeAllCookies: calls.removeCookies
}));
vi.mock('../../hooks/useAppConfig', () => ({
	useAppConfig: () => config.value
}));
vi.mock('../../api/apiGetDeletionWindows', () => ({
	apiGetDeletionWindows: windows.get
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join('|')}` : key,
		i18n: { language: 'de' }
	})
}));
vi.mock('../button/Button', () => ({
	BUTTON_TYPES: { PRIMARY: 'PRIMARY', SECONDARY: 'SECONDARY' },
	Button: ({
		item,
		buttonHandle
	}: {
		item: ButtonItem;
		buttonHandle: () => void;
	}) => <button onClick={buttonHandle}>{item.label}</button>
}));

const capture = {
	subject: 'deleted-subject',
	session: { identity: 'old-session', stable: true },
	userId: '@deleted:matrix.localhost',
	deviceIds: ['ORISO_WEB_DELETED']
};

const openDialog = () => {
	render(<DeleteAccount />);
	fireEvent.click(
		screen.getByRole('button', { name: 'deleteAccount.button.label' })
	);
};

const DIALOG_TEXT = 'sessionDeletion.deleteAccount.text';

const confirmButton = () =>
	screen.getByRole('button', {
		name: 'sessionDeletion.deleteAccount.confirm'
	}) as HTMLButtonElement;

const windowAnswered = () =>
	waitFor(() => expect(confirmButton().getAttribute('aria-busy')).toBeNull());

const confirmDeletion = async (shownText?: string) => {
	openDialog();
	if (shownText) await screen.findByText(shownText);
	await windowAnswered();
	submitPassword();
};

const submitPassword = () => {
	fireEvent.change(
		screen.getByLabelText('sessionDeletion.deleteAccount.password'),
		{ target: { value: 'synthetic-password' } }
	);
	fireEvent.click(
		screen.getByRole('button', {
			name: 'sessionDeletion.deleteAccount.confirm'
		})
	);
};

describe('DeleteAccount', () => {
	afterEach(cleanup);
	beforeEach(() => {
		vi.resetAllMocks();
		config.value = { urls: { home: '#home' } };
		// A backend without the field (before ORISO-UserService#2019).
		windows.get.mockResolvedValue({ sessionReadWindow: 'P14D' });
		calls.capture.mockReturnValue(capture);
		calls.deleteAccount.mockResolvedValue(undefined);
		calls.cleanup.mockResolvedValue(true);
		calls.isCurrentSession.mockReturnValue(true);
	});

	it('asks for the password and names the configured window before deleting (FE#2974)', async () => {
		windows.get.mockResolvedValue({ accountReadWindow: 'PT48H' });
		openDialog();

		expect(
			screen.getByText('sessionDeletion.deleteAccount.title')
		).toBeTruthy();
		expect(
			await screen.findByText(
				`${DIALOG_TEXT}:sessionDeletion.window.hours:48`
			)
		).toBeTruthy();
		const confirm = screen.getByRole('button', {
			name: 'sessionDeletion.deleteAccount.confirm'
		}) as HTMLButtonElement;
		expect(confirm.disabled).toBe(true);
		expect(calls.deleteAccount).not.toHaveBeenCalled();
	});

	it.each([
		['P14D', 'sessionDeletion.window.days:14'],
		['PT90M', 'sessionDeletion.window.minutes:90'],
		['PT30S', 'sessionDeletion.window.seconds:30']
	])('names a window of %s as it is set', async (value, phrase) => {
		windows.get.mockResolvedValue({ accountReadWindow: value });
		openDialog();

		expect(
			await screen.findByText(`${DIALOG_TEXT}:${phrase}`)
		).toBeTruthy();
	});

	it('promises no reading time when the account goes immediately', async () => {
		windows.get.mockResolvedValue({ accountReadWindow: 'PT0S' });
		await confirmDeletion('sessionDeletion.deleteAccount.textNow');

		expect(
			await screen.findByText('sessionDeletion.deleteAccount.doneTextNow')
		).toBeTruthy();
	});

	it.each([
		['the field is missing', () => Promise.resolve({})],
		[
			'the value is unreadable',
			() => Promise.resolve({ accountReadWindow: 'OFF' })
		],
		['the request fails', () => Promise.reject(new Error('CATCH_ALL'))]
	])('promises no reading time when %s', async (_, answer) => {
		windows.get.mockImplementation(answer);
		openDialog();
		// Confirm only after the answer has arrived, or the fallback is untested.
		await act(async () => {
			await Promise.allSettled([windows.get.mock.results[0].value]);
		});
		expect(
			screen.getByText('sessionDeletion.deleteAccount.textUnknown')
		).toBeTruthy();
		submitPassword();

		expect(windows.get).toHaveBeenCalled();
		expect(
			await screen.findByText(
				'sessionDeletion.deleteAccount.doneTextUnknownWindow'
			)
		).toBeTruthy();
	});

	it('cannot be confirmed before the window is known', async () => {
		let answer!: (dto: object) => void;
		windows.get.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		openDialog();
		submitPassword();
		// Enter in the password field takes the same way.
		fireEvent.submit(
			screen
				.getByLabelText('sessionDeletion.deleteAccount.password')
				.closest('form')!
		);

		expect(confirmButton().disabled).toBe(true);
		expect(
			screen.getByText('sessionDeletion.deleteAccount.textUnknown')
		).toBeTruthy();
		expect(calls.deleteAccount).not.toHaveBeenCalled();

		await act(async () => answer({ accountReadWindow: 'PT0S' }));
		expect(
			screen.getByText('sessionDeletion.deleteAccount.textNow')
		).toBeTruthy();
		expect(confirmButton().disabled).toBe(false);
		fireEvent.click(confirmButton());
		expect(calls.deleteAccount).toHaveBeenCalledOnce();
		await screen.findByText('sessionDeletion.deleteAccount.doneTextNow');
	});

	it('asks again each time the dialog opens, so a changed setting shows', async () => {
		windows.get.mockResolvedValueOnce({ accountReadWindow: 'P14D' });
		openDialog();
		await screen.findByText(
			`${DIALOG_TEXT}:sessionDeletion.window.days:14`
		);
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionDeletion.deleteAccount.cancel'
			})
		);

		windows.get.mockResolvedValueOnce({ accountReadWindow: 'PT0S' });
		fireEvent.click(
			screen.getByRole('button', { name: 'deleteAccount.button.label' })
		);
		expect(
			await screen.findByText('sessionDeletion.deleteAccount.textNow')
		).toBeTruthy();
		expect(windows.get).toHaveBeenCalledTimes(2);
	});

	it('says by when the account is gone once the deletion runs', async () => {
		windows.get.mockResolvedValue({ accountReadWindow: 'P14D' });
		await confirmDeletion(`${DIALOG_TEXT}:sessionDeletion.window.days:14`);

		expect(
			await screen.findByText('sessionDeletion.deleteAccount.doneTitle')
		).toBeTruthy();
		expect(
			screen.getByText(/^sessionDeletion\.deleteAccount\.doneText:\d/)
		).toBeTruthy();
		expect(calls.deleteAccount).toHaveBeenCalledWith('synthetic-password');
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionDeletion.deleteAccount.toHome'
			})
		);
		expect(calls.removeCookies).toHaveBeenCalledOnce();
	});

	it('captures before DELETE, retries only local cleanup, and keeps replacement cookies', async () => {
		let serverConfirmed!: () => void;
		calls.deleteAccount.mockReturnValueOnce(
			new Promise<void>((resolve) => {
				serverConfirmed = resolve;
			})
		);
		calls.cleanup.mockReset();
		calls.cleanup.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		await confirmDeletion();
		expect(calls.capture.mock.invocationCallOrder[0]).toBeLessThan(
			calls.deleteAccount.mock.invocationCallOrder[0]
		);
		expect(calls.cleanup).not.toHaveBeenCalled();

		calls.isCurrentSession.mockReturnValue(false);
		serverConfirmed();
		const retry = await screen.findByRole('button', {
			name: 'deleteAccount.successOverlay.retryCleanup'
		});
		expect(
			screen.getByText('deleteAccount.successOverlay.cleanupIncomplete')
		).toBeTruthy();
		fireEvent.click(retry);

		await waitFor(() =>
			expect(
				screen.queryByText(
					'deleteAccount.successOverlay.cleanupIncomplete'
				)
			).toBeNull()
		);
		expect(calls.cleanup.mock.calls).toEqual([[capture], [capture]]);
		expect(calls.deleteAccount).toHaveBeenCalledOnce();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionDeletion.deleteAccount.toHome'
			})
		);
		expect(calls.isCurrentSession).toHaveBeenCalledWith(capture);
		expect(calls.removeCookies).not.toHaveBeenCalled();
	});

	it('shows retry after a local exception instead of wedging the result', async () => {
		calls.cleanup.mockReset();
		calls.cleanup.mockRejectedValueOnce(new Error('storage unavailable'));
		await confirmDeletion();

		expect(
			await screen.findByText(
				'deleteAccount.successOverlay.cleanupIncomplete'
			)
		).toBeTruthy();
		expect(
			(
				screen.getByRole('button', {
					name: 'deleteAccount.successOverlay.retryCleanup'
				}) as HTMLButtonElement
			).disabled
		).toBe(false);
	});

	it('stays on the result while the local cleanup is incomplete, so the retry is not lost', async () => {
		calls.cleanup.mockReset();
		calls.cleanup.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
		await confirmDeletion();
		const retry = await screen.findByRole('button', {
			name: 'deleteAccount.successOverlay.retryCleanup'
		});
		const dialog = screen.getByTestId('delete-account-done-dialog');

		fireEvent.keyDown(dialog, { key: 'Escape' });
		expect(calls.removeCookies).not.toHaveBeenCalled();

		fireEvent.click(retry);
		await waitFor(() =>
			expect(
				screen.queryByText(
					'deleteAccount.successOverlay.cleanupIncomplete'
				)
			).toBeNull()
		);
		fireEvent.keyDown(dialog, { key: 'Escape' });
		expect(calls.removeCookies).toHaveBeenCalledOnce();
	});

	it('retains password validation and waits for the server before cleanup', async () => {
		calls.deleteAccount.mockRejectedValueOnce(new Error('BAD_REQUEST'));
		await confirmDeletion();

		expect(
			await screen.findByText(
				'sessionDeletion.deleteAccount.passwordWrong'
			)
		).toBeTruthy();
		expect(calls.cleanup).not.toHaveBeenCalled();
	});

	it('reports another server failure with the error pop-up, not in the dialog (#2322)', async () => {
		appSnackbarStack.clear();
		calls.deleteAccount.mockRejectedValueOnce(new Error('CATCH_ALL'));
		await confirmDeletion();

		await waitFor(() =>
			expect(
				appSnackbarStack
					.getSnapshot()
					.map((entry) => [entry.id, entry.announcement])
			).toEqual([
				[
					DELETE_ACCOUNT_FAILED_ID,
					'sessionDeletion.deleteAccount.failedTitle. sessionDeletion.deleteAccount.failedText'
				]
			])
		);
		expect(screen.queryByTestId('delete-account-dialog')).toBeNull();
		expect(calls.cleanup).not.toHaveBeenCalled();
		appSnackbarStack.clear();
	});
});
