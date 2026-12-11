import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { M3SnackbarHost } from '../m3Snackbar/M3SnackbarHost';
import { appSnackbarStack } from '../m3Snackbar/snackbarStack';
import {
	DeletionLockedComposerNotice,
	UNDO_DELETION_FAILED_ID
} from './DeletionLockedComposerNotice';
import '../session/session.styles.scss';

/**
 * ORISO-Frontend#2974, ADR-049 D1/D3: takes the composer's place while a
 * deleted chat waits in the archive. The counsellor only reads; the advice
 * seeker who deleted the chat can undo it until the window ends.
 */
const meta = {
	component: DeletionLockedComposerNotice,
	args: {
		pending: { kind: 'chat', dueAt: '2099-12-25T09:00:00Z' },
		viewer: 'counsellor',
		sessionId: 7,
		onUndone: fn()
	}
} satisfies Meta<typeof DeletionLockedComposerNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Answers the undo (`PUT …/sessions/7/dearchive`) with `status`. */
const stubDearchive = (status: number) => () => {
	const previous = globalThis.fetch;
	globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
		String(input instanceof Request ? input.url : input).endsWith(
			'/sessions/7/dearchive'
		)
			? new Response(null, { status })
			: previous(input, init);
	return () => {
		globalThis.fetch = previous;
	};
};

export const CounsellorReadOnly: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('status')).toBeVisible();
		await expect(canvas.queryByRole('button')).toBeNull();
	}
};

export const SeekerUndo: Story = {
	args: { viewer: 'seeker' },
	beforeEach: stubDearchive(200),
	play: async ({ canvas, userEvent, args }) => {
		await expect(canvas.getByRole('status')).toHaveTextContent(/25\.12\./);
		await userEvent.click(canvas.getByRole('button'));
		await waitFor(() => expect(args.onUndone).toHaveBeenCalledOnce());
	}
};

/** A failed undo raises the app's error pop-up (#2322), not a line here. */
export const SeekerUndoFails: Story = {
	args: { viewer: 'seeker' },
	beforeEach: () => {
		appSnackbarStack.clear();
		const restore = stubDearchive(500)();
		return () => {
			restore();
			appSnackbarStack.clear();
		};
	},
	decorators: [
		(Story) => (
			<>
				<Story />
				<M3SnackbarHost />
			</>
		)
	],
	play: async ({ canvas, canvasElement, userEvent, args }) => {
		await userEvent.click(
			canvas.getByRole('button', { name: 'Rückgängig machen' })
		);
		const body = within(canvasElement.ownerDocument.body);
		await waitFor(() =>
			expect(body.getByTestId(UNDO_DELETION_FAILED_ID)).toBeVisible()
		);
		await expect(args.onUndone).not.toHaveBeenCalled();
		await expect(
			canvas.getByRole('button', { name: 'Rückgängig machen' })
		).toBeEnabled();
	}
};

/** The account is gone: nobody can undo, the seeker only reads. */
export const SeekerAccountDeleted: Story = {
	args: { viewer: 'seeker', pending: { kind: 'account', dueAt: null } },
	play: async ({ canvas }) => {
		await expect(canvas.queryByRole('button')).toBeNull();
	}
};

export const Dark: Story = {
	args: { viewer: 'seeker' },
	globals: { scheme: 'dark' }
};
