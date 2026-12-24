import * as React from 'react';
import { useEffect } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';

import { LiveChatLeaveDialog } from './LiveChatLeaveDialog';
import {
	enterRunningLiveChat,
	leaveRunningLiveChat,
	resetLiveChatLeaveForTests
} from './liveChatLeave';
import { phone375Globals } from '../message/messageStoryShell';

/**
 * A counsellor who goes straight from a running live chat to the calendar, the
 * profile or another page outside the conversations is asked what should happen to it. Switching to
 * another conversation asks nothing: several live chats may run at once
 * (#3039, `RunningLiveChatsBar`).
 *
 * - **Chat beenden und nächste Person annehmen**: ends it and opens the live
 *   chat queue.
 * - **Chat beenden**: ends it and stays where they went.
 * - **Chat weiterlaufen lassen**: keeps it; the guest can go on writing.
 *
 * The app uses a `BrowserRouter`, which cannot hold a navigation back, so the
 * question comes right after leaving; the chat keeps running until then.
 */
const LeftChat = () => {
	useEffect(() => {
		resetLiveChatLeaveForTests();
		enterRunningLiveChat({ sessionId: 7, name: 'Neugieriger Fuchs' });
		leaveRunningLiveChat(7);
		return resetLiveChatLeaveForTests;
	}, []);
	return <LiveChatLeaveDialog />;
};

const meta = {
	title: 'Components/Dialog/LiveChatLeaveDialog',
	component: LeftChat,
	tags: ['autodocs'],
	parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof LeftChat>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LeftARunningLiveChat: Story = {
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		const actions = within(dialog).getAllByRole('button');
		const labels = actions.map((button) => button.textContent?.trim());
		await expect(labels).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/weiterlaufen|keep/i),
				expect.stringMatching(/^(Chat beenden|End chat)$/i),
				expect.stringMatching(/nächste Person|next person/i)
			])
		);
	}
};

export const OnAPhone: Story = {
	globals: phone375Globals
};
