import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { PendingDeletionNotice } from './PendingDeletionNotice';
import '../session/session.styles.scss';

/**
 * ORISO-Frontend#2974, ADR-049 D1: what the counsellor reads at the top of
 * a chat the advice seeker deleted (or whose account they deleted). The chat
 * stays readable until the deletion runs.
 */
const meta = {
	component: PendingDeletionNotice,
	args: {
		pending: { kind: 'account', dueAt: '2026-12-25T09:00:00Z' },
		name: 'Mia K.'
	}
} satisfies Meta<typeof PendingDeletionNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AccountDeleted: Story = {
	play: async ({ canvas }) => {
		const notice = canvas.getByTestId('pending-deletion-notice');
		await expect(notice).toHaveTextContent(/Mia K\./);
		await expect(notice).toHaveTextContent(/25\.12\.2026/);
	}
};

export const ChatDeleted: Story = {
	args: { pending: { kind: 'chat', dueAt: '2026-12-25T09:00:00Z' } },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByTestId('pending-deletion-notice')
		).toHaveTextContent(/Chat/);
	}
};

/** An account deletion whose date the server does not send. */
export const WithoutDate: Story = {
	args: { pending: { kind: 'account', dueAt: null }, name: '' },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByTestId('pending-deletion-notice')
		).not.toHaveTextContent(/\d{2}\.\d{2}\.\d{4}/);
	}
};

export const Dark: Story = {
	globals: { scheme: 'dark' }
};

export const Phone: Story = {
	globals: { viewport: { value: 'phone390' } }
};

/** #2730: what everybody in a deleted Gesprächskreis reads. */
export const CircleDeleted: Story = {
	args: { pending: { kind: 'circle', dueAt: '2026-12-25T09:00:00Z' } },
	play: async ({ canvas }) => {
		await expect(
			canvas.getByTestId('pending-deletion-notice')
		).toHaveTextContent(/25\.12\.2026/);
	}
};
