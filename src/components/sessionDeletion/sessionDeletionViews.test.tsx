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
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import { apiPutDearchive } from '../../api/apiPutDearchive';
import { DeleteChatDialog } from './DeleteChatDialog';
import { PendingDeletionNotice } from './PendingDeletionNotice';
import {
	DeletionLockedComposerNotice,
	UNDO_DELETION_FAILED_ID
} from './DeletionLockedComposerNotice';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import { PendingDeletionListNote } from './PendingDeletionListNote';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key}:${Object.values(options).join('|')}` : key,
		i18n: { language: 'de' }
	})
}));
vi.mock('../../api/apiPutDearchive', () => ({ apiPutDearchive: vi.fn() }));

afterEach(() => {
	cleanup();
	vi.mocked(apiPutDearchive).mockReset();
});

// The views use the reader's zone; the expected day must not depend on the
// zone of the runner.
const runnerZone = process.env.TZ;
beforeAll(() => {
	process.env.TZ = 'Europe/Berlin';
});
afterAll(() => {
	if (runnerZone === undefined) delete process.env.TZ;
	else process.env.TZ = runnerZone;
});

const due = '2099-12-25T09:00:00Z';

describe('PendingDeletionNotice (counsellor)', () => {
	it('names who deleted the account and until when the chat stays readable', () => {
		render(
			<PendingDeletionNotice
				pending={{ kind: 'account', dueAt: due }}
				name="Mia K."
			/>
		);
		expect(
			screen.getByText('sessionDeletion.counsellor.accountTitle:Mia K.')
		).toBeTruthy();
		expect(
			screen.getByText(
				/^sessionDeletion\.counsellor\.readableUntil:sessionDeletion\.dueAt:25\.12\.2099\|\d\d:\d\d$/
			)
		).toBeTruthy();
	});

	it('says "this chat" for a chat deletion and falls back without a name or date', () => {
		render(
			<PendingDeletionNotice
				pending={{ kind: 'chat', dueAt: null }}
				name="  "
			/>
		);
		expect(
			screen.getByText(
				'sessionDeletion.counsellor.chatTitle:sessionDeletion.counsellor.someone'
			)
		).toBeTruthy();
		expect(
			screen.getByText('sessionDeletion.counsellor.readableForNow')
		).toBeTruthy();
	});
});

describe('DeletionLockedComposerNotice', () => {
	it('tells the counsellor the chat is read-only, with no undo', () => {
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="counsellor"
				sessionId={7}
				onUndone={vi.fn()}
			/>
		);
		expect(
			screen.getByText('sessionDeletion.counsellor.readOnly')
		).toBeTruthy();
		expect(screen.queryByRole('button')).toBeNull();
	});

	it('lets the advice seeker undo their chat deletion', async () => {
		const onUndone = vi.fn();
		vi.mocked(apiPutDearchive).mockResolvedValue(undefined);
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="seeker"
				sessionId={7}
				onUndone={onUndone}
			/>
		);
		expect(
			screen.getByText('sessionDeletion.seeker.lockedNotice:25.12.')
		).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', { name: 'sessionDeletion.seeker.undo' })
		);
		expect(apiPutDearchive).toHaveBeenCalledWith(7, [
			'CONFLICT_WITH_RESPONSE',
			'CATCH_ALL_EXCEPT_UNAUTHORIZED'
		]);
		await waitFor(() => expect(onUndone).toHaveBeenCalledOnce());
	});

	it('keeps the undo busy until the chat is reloaded, and restores only once', async () => {
		vi.mocked(apiPutDearchive).mockResolvedValue(undefined);
		let fail: (reason: Error) => void = () => undefined;
		const onUndone = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					fail = reject;
				})
		);
		appSnackbarStack.clear();
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="seeker"
				sessionId={7}
				onUndone={onUndone}
			/>
		);
		const button = screen.getByRole('button') as HTMLButtonElement;
		fireEvent.click(button);
		await waitFor(() => expect(onUndone).toHaveBeenCalledOnce());
		expect(button.disabled).toBe(true);
		// A failed reload is not a failed undo.
		await act(async () => fail(new Error('reload')));
		expect(button.disabled).toBe(true);
		expect(appSnackbarStack.getSnapshot()).toEqual([]);
		fireEvent.click(button);
		expect(apiPutDearchive).toHaveBeenCalledOnce();
	});

	it.each(['closed', 'another chat'])(
		'reloads nothing when the undo is answered after the chat was left (%s)',
		async (left) => {
			let answer: () => void = () => undefined;
			vi.mocked(apiPutDearchive).mockReturnValue(
				new Promise<void>((resolve) => {
					answer = resolve;
				})
			);
			const onUndone = vi.fn();
			const notice = (sessionId: number) => (
				<DeletionLockedComposerNotice
					pending={{ kind: 'chat', dueAt: due }}
					viewer="seeker"
					sessionId={sessionId}
					onUndone={onUndone}
				/>
			);
			const { rerender, unmount } = render(notice(7));
			fireEvent.click(screen.getByRole('button'));
			if (left === 'closed') unmount();
			else rerender(notice(8));
			await act(async () => answer());
			expect(apiPutDearchive).toHaveBeenCalledOnce();
			expect(onUndone).not.toHaveBeenCalled();
		}
	);

	it('keeps the undo of this chat busy when the undo of another chat fails', async () => {
		appSnackbarStack.clear();
		let failFirst: (reason: Error) => void = () => undefined;
		vi.mocked(apiPutDearchive)
			.mockReturnValueOnce(
				new Promise<void>((_resolve, reject) => {
					failFirst = reject;
				})
			)
			.mockReturnValue(new Promise<void>(() => undefined));
		const notice = (sessionId: number) => (
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="seeker"
				sessionId={sessionId}
				onUndone={vi.fn()}
			/>
		);
		const button = () => screen.getByRole('button') as HTMLButtonElement;
		const { rerender } = render(notice(7));
		fireEvent.click(button());
		rerender(notice(8));
		fireEvent.click(button());
		// Back on the first chat while both restores are still on their way.
		rerender(notice(7));
		expect(button().disabled).toBe(true);
		rerender(notice(8));
		await act(async () => failFirst(new Error('CATCH_ALL')));
		expect(button().disabled).toBe(true);
		fireEvent.click(button());
		expect(apiPutDearchive).toHaveBeenCalledTimes(2);
		appSnackbarStack.clear();
	});

	it('reports a failed undo with the error pop-up and keeps the button (#2322)', async () => {
		appSnackbarStack.clear();
		vi.mocked(apiPutDearchive).mockRejectedValue(new Error('CATCH_ALL'));
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="seeker"
				sessionId={7}
				onUndone={vi.fn()}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'sessionDeletion.seeker.undo' })
		);
		await waitFor(() =>
			expect(
				appSnackbarStack
					.getSnapshot()
					.map((entry) => [entry.id, entry.announcement])
			).toEqual([
				[
					UNDO_DELETION_FAILED_ID,
					'sessionDeletion.seeker.undoFailedTitle. sessionDeletion.seeker.undoFailedText'
				]
			])
		);
		expect(screen.queryByRole('alert')).toBeNull();
		expect(
			(
				screen.getByRole('button', {
					name: 'sessionDeletion.seeker.undo'
				}) as HTMLButtonElement
			).disabled
		).toBe(false);
		appSnackbarStack.clear();
	});

	it('says the undo is no longer possible when the server refuses it, and takes the button away (#3120)', async () => {
		appSnackbarStack.clear();
		vi.mocked(apiPutDearchive).mockRejectedValue(
			new Response(null, { status: 409 })
		);
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'chat', dueAt: due }}
				viewer="seeker"
				sessionId={7}
				onUndone={vi.fn()}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'sessionDeletion.seeker.undo' })
		);
		await waitFor(() =>
			expect(
				appSnackbarStack
					.getSnapshot()
					.map((entry) => [entry.id, entry.announcement])
			).toEqual([
				[
					UNDO_DELETION_FAILED_ID,
					'sessionDeletion.seeker.undoTooLateTitle. sessionDeletion.seeker.undoTooLateText'
				]
			])
		);
		expect(screen.queryByRole('button')).toBeNull();
		appSnackbarStack.clear();
	});

	it('names the time too when the chat is deleted soon (#3120)', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-25T08:45:00Z'));
			render(
				<>
					<DeletionLockedComposerNotice
						pending={{
							kind: 'chat',
							dueAt: '2026-12-25T09:00:00Z'
						}}
						viewer="seeker"
						sessionId={7}
						onUndone={vi.fn()}
					/>
					<PendingDeletionListNote
						pending={{
							kind: 'chat',
							dueAt: '2026-12-25T09:00:00Z'
						}}
						viewer="seeker"
					/>
					<PendingDeletionListNote
						pending={{
							kind: 'chat',
							dueAt: '2026-12-25T09:00:00Z'
						}}
						viewer="counsellor"
					/>
				</>
			);
			expect(
				screen.getByText(
					'sessionDeletion.seeker.lockedNotice:sessionDeletion.dueAt:25.12.|10:00'
				)
			).toBeTruthy();
			expect(
				screen.getByText(
					'sessionDeletion.seeker.listNote:sessionDeletion.dueAt:25.12.|10:00'
				)
			).toBeTruthy();
			expect(
				screen.getByText('sessionDeletion.counsellor.listNote:25.12.')
			).toBeTruthy();
		} finally {
			vi.useRealTimers();
		}
	});

	it('takes the undo away when the window ends while the chat is open', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-25T08:59:00Z'));
			render(
				<DeletionLockedComposerNotice
					pending={{ kind: 'chat', dueAt: '2026-12-25T09:00:00Z' }}
					viewer="seeker"
					sessionId={7}
					onUndone={vi.fn()}
				/>
			);
			act(() => void vi.advanceTimersByTime(59_000));
			expect(screen.queryByRole('button')).not.toBeNull();
			act(() => void vi.advanceTimersByTime(1_000));
			expect(screen.queryByRole('button')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('sends no undo after the window ended, even before the button is gone', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-25T08:59:00Z'));
			render(
				<DeletionLockedComposerNotice
					pending={{ kind: 'chat', dueAt: '2026-12-25T09:00:00Z' }}
					viewer="seeker"
					sessionId={7}
					onUndone={vi.fn()}
				/>
			);
			// A sleeping device: the clock moved on, the timer has not run yet.
			vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
			fireEvent.click(screen.getByRole('button'));
			expect(apiPutDearchive).not.toHaveBeenCalled();
			expect(screen.queryByRole('button')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('keeps the undo for a window longer than one browser timer can wait', () => {
		vi.useFakeTimers();
		try {
			vi.setSystemTime(new Date('2026-12-01T09:00:00Z'));
			render(
				<DeletionLockedComposerNotice
					pending={{ kind: 'chat', dueAt: '2026-12-31T09:00:00Z' }}
					viewer="seeker"
					sessionId={7}
					onUndone={vi.fn()}
				/>
			);
			act(() => void vi.advanceTimersByTime(29 * 24 * 3600_000));
			expect(screen.queryByRole('button')).not.toBeNull();
			act(() => void vi.advanceTimersByTime(24 * 3600_000));
			expect(screen.queryByRole('button')).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('offers no undo for an account deletion', () => {
		render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'account', dueAt: null }}
				viewer="seeker"
				sessionId={7}
				onUndone={vi.fn()}
			/>
		);
		expect(screen.queryByRole('button')).toBeNull();
	});
});

describe('PendingDeletionListNote', () => {
	it('reads differently for counsellor and advice seeker', () => {
		render(
			<>
				<PendingDeletionListNote
					pending={{ kind: 'chat', dueAt: due }}
					viewer="counsellor"
				/>
				<PendingDeletionListNote
					pending={{ kind: 'chat', dueAt: due }}
					viewer="seeker"
				/>
				<PendingDeletionListNote
					pending={{ kind: 'account', dueAt: null }}
					viewer="counsellor"
				/>
			</>
		);
		expect(
			screen.getByText('sessionDeletion.counsellor.listNote:25.12.')
		).toBeTruthy();
		expect(
			screen.getByText('sessionDeletion.seeker.listNote:25.12.')
		).toBeTruthy();
		expect(
			screen.getByText('sessionDeletion.counsellor.listNoteUnknown')
		).toBeTruthy();
	});
});

describe('a deleted Gesprächskreis (#2730)', () => {
	it('says that it was deleted and until when it can be read', () => {
		render(
			<PendingDeletionNotice pending={{ kind: 'circle', dueAt: due }} />
		);
		expect(screen.getByText('sessionDeletion.circle.title')).toBeTruthy();
		expect(
			screen.getByText(
				/^sessionDeletion\.circle\.readableUntil:.*25\.12\.2099/
			)
		).toBeTruthy();
	});

	it('is read-only for a member too, without an undo', () => {
		const { container } = render(
			<DeletionLockedComposerNotice
				pending={{ kind: 'circle', dueAt: due }}
				viewer="seeker"
				sessionId={42}
				onUndone={vi.fn()}
			/>
		);
		expect(
			screen.getByText('sessionDeletion.counsellor.readOnly')
		).toBeTruthy();
		expect(container.querySelector('[data-cy="deletion-undo"]')).toBeNull();
		expect(screen.queryByRole('button')).toBeNull();
	});
});

describe('DeleteChatDialog with a very short window (UserService#1991)', () => {
	const dialog = (
		kind: 'chat' | 'circle',
		windowMs: number | null | undefined,
		onConfirm = vi.fn()
	) =>
		render(
			<DeleteChatDialog
				open
				kind={kind}
				windowMs={windowMs}
				onConfirm={onConfirm}
				onCancel={vi.fn()}
			/>
		);

	it.each([
		['chat', 'sessionDeletion.deleteChat.textNow'],
		['circle', 'sessionDeletion.deleteCircle.textNow']
	] as const)('promises no time to read for a %s at zero', (kind, text) => {
		dialog(kind, 0);
		expect(screen.getByText(text)).toBeTruthy();
	});

	it.each([
		['chat', 'sessionDeletion.deleteChat.textUnknown'],
		['circle', 'sessionDeletion.deleteCircle.textUnknown']
	] as const)(
		'cannot delete a %s before the window is known, and promises nothing when it stays unknown',
		(kind, text) => {
			const onConfirm = vi.fn();
			const view = dialog(kind, undefined, onConfirm);
			const confirm = () =>
				screen.getByTestId('delete-chat-confirm') as HTMLButtonElement;
			expect(screen.getByText(text)).toBeTruthy();
			expect(confirm().disabled).toBe(true);
			fireEvent.click(confirm());
			expect(onConfirm).not.toHaveBeenCalled();
			view.unmount();

			dialog(kind, null, onConfirm);
			expect(screen.getByText(text)).toBeTruthy();
			fireEvent.click(confirm());
			expect(onConfirm).toHaveBeenCalledOnce();
		}
	);
});
