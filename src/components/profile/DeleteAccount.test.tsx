// @vitest-environment oriso-jsdom

import {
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
const accountWindow = vi.hoisted(() => ({ value: null as number | null }));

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
// The account window is not published yet (null in the app); the tests set it
// to show what the dialog says once it is.
vi.mock('../sessionDeletion/useDeletionWindows', () => ({
	useDeletionWindows: () => ({
		account: accountWindow.value,
		liveChat: 48 * 60 * 60 * 1000
	})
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

const confirmDeletion = () => {
	openDialog();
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
		accountWindow.value = null;
		calls.capture.mockReturnValue(capture);
		calls.deleteAccount.mockResolvedValue(undefined);
		calls.cleanup.mockResolvedValue(true);
		calls.isCurrentSession.mockReturnValue(true);
	});

	it('asks for the password and names the configured window before deleting (FE#2974)', () => {
		accountWindow.value = 48 * 60 * 60 * 1000;
		openDialog();

		expect(
			screen.getByText('sessionDeletion.deleteAccount.title')
		).toBeTruthy();
		expect(
			screen.getByText(
				'sessionDeletion.deleteAccount.text:sessionDeletion.window.hours:48'
			)
		).toBeTruthy();
		const confirm = screen.getByRole('button', {
			name: 'sessionDeletion.deleteAccount.confirm'
		}) as HTMLButtonElement;
		expect(confirm.disabled).toBe(true);
		expect(calls.deleteAccount).not.toHaveBeenCalled();
	});

	it('names no number when the server publishes no window', () => {
		openDialog();

		expect(
			screen.getByText(
				'sessionDeletion.deleteAccount.text:sessionDeletion.unknownWindow'
			)
		).toBeTruthy();
	});

	it('says by when the account is gone once the deletion runs', async () => {
		accountWindow.value = 14 * 24 * 60 * 60 * 1000;
		confirmDeletion();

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
		confirmDeletion();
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
		confirmDeletion();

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
		confirmDeletion();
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
		confirmDeletion();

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
		confirmDeletion();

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
