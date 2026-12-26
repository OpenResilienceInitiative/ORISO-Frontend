import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { RunningLiveChatsBarView } from './RunningLiveChatsBar';

const chats = [
	{ sessionId: 9, name: 'Neugieriger Fuchs', roomId: '!r9:oriso.test' },
	{ sessionId: 8, name: 'Ruhiger Igel', roomId: '!r8:oriso.test' },
	{ sessionId: 7, name: 'Mutige Eule', roomId: '!r7:oriso.test' }
];

/**
 * A counsellor may run several live chats at once (#3039). This strip sits
 * above both conversation lists and names every running one, so a chat without
 * new messages is not forgotten. Each name opens its chat; the open one is
 * marked. In the narrow icon rail only the number is shown, and it opens the
 * column. With no running live chat the strip is not there.
 */
const meta = {
	title: 'Components/Session/List/RunningLiveChatsBar',
	component: RunningLiveChatsBarView,
	tags: ['autodocs'],
	args: { chats },
	parameters: {
		router: {
			initialPath: '/sessions/consultant/sessionView/!r8%3Aoriso.test/8'
		}
	},
	decorators: [
		(Story, { args }) => (
			<div
				style={{
					display: 'flex',
					flexDirection: 'column',
					width: args.rail ? 80 : 390,
					paddingBottom: 16,
					background: 'var(--m3-surface-container, #eae7e8)'
				}}
			>
				<Story />
			</div>
		)
	]
} satisfies Meta<typeof RunningLiveChatsBarView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralRunning: Story = {
	play: async ({ canvasElement }) => {
		const links = within(canvasElement).getAllByRole('link');
		await expect(links).toHaveLength(3);
		await expect(links[1]).toHaveAttribute('aria-current', 'page');
	}
};

export const OneRunning: Story = { args: { chats: chats.slice(0, 1) } };

export const ManyRunning: Story = {
	args: {
		chats: Array.from({ length: 14 }, (_, i) => ({
			sessionId: 20 + i,
			name: `Neugieriger Fuchs ${i + 1}`
		}))
	}
};

export const NarrowRail: Story = {
	args: { rail: true, onWiden: () => undefined }
};
