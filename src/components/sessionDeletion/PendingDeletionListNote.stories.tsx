import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { PendingDeletionListNote } from './PendingDeletionListNote';
import '../sessionsListItem/sessionsListItem.styles.scss';

/** ORISO-Frontend#2974: the line on a chat card while its deletion waits. */
const meta = {
	component: PendingDeletionListNote,
	args: {
		pending: { kind: 'chat', dueAt: '2026-12-25T09:00:00Z' },
		viewer: 'counsellor'
	}
} satisfies Meta<typeof PendingDeletionListNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Counsellor: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByText(/25\.12\./)).toBeVisible();
	}
};

export const Seeker: Story = {
	args: { viewer: 'seeker' },
	play: async ({ canvas }) => {
		await expect(canvas.getByText(/25\.12\./)).toBeVisible();
	}
};

export const WithoutDate: Story = {
	args: { pending: { kind: 'account', dueAt: null } }
};
