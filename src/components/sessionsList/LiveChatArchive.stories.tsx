import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';

import { LiveChatArchive } from './LiveChatArchive';
import './sessionsList.styles.scss';

/**
 * Finished live chats (product owner, 3 Dec 2026). They leave the
 * counsellor's conversations, but lie here, readable, until the server
 * deletes them, at the latest 48 hours after the end.
 */
const endedMinutesAgo = (minutes: number) =>
	Math.floor(Date.now() / 1000) - minutes * 60;

const finished = (id: number, username: string, minutesAgo: number) =>
	({
		session: {
			id,
			status: 3,
			messageDate: endedMinutesAgo(minutesAgo),
			matrixRoomId: `!archive${id}:oriso.org`
		},
		user: { username }
	}) as never;

const meta = {
	title: 'Components/SessionsList/LiveChatArchive',
	component: LiveChatArchive,
	tags: ['autodocs'],
	args: {
		listPath: '/sessions/consultant/sessionView',
		sessions: [
			finished(1, 'fuchs_mila_2211', 90),
			finished(2, 'igel_ben_4810', 12)
		]
	}
} satisfies Meta<typeof LiveChatArchive>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Folded: Story = {
	play: async ({ canvasElement }) => {
		const toggle = await within(canvasElement).findByRole('button', {
			expanded: false
		});
		await expect(toggle.textContent).toMatch(/2/);
	}
};

export const Opened: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { expanded: false })
		);
		const links = await canvas.findAllByRole('link');
		// Newest first.
		await expect(links[0].textContent).toContain('igel_ben_4810');
		await expect(links[1].textContent).toContain('fuchs_mila_2211');
	}
};
