import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import { DeclineReplyMessage } from './DeclineReplyMessage';
import { UserAvatar } from './UserAvatar';

/**
 * FE#2584 — a counsellor declined a call with a ready-made reply. It is their
 * own message: their avatar and side, worded in the reader's language.
 */
const meta = {
	title: 'Chat/System messages/Decline reply',
	component: DeclineReplyMessage,
	tags: ['autodocs'],
	args: {
		reply: {
			code: 'IN_MEETING',
			callBackAt: new Date(2030, 0, 15, 15, 30).getTime()
		},
		byName: 'Frau Keller',
		authorAvatar: (
			<UserAvatar
				userId="@keller:matrix.storybook.test"
				username="keller"
				displayName="Frau Keller"
				size={40}
				choice={{ kind: 'initials' }}
			/>
		),
		timestamp: '14:02'
	}
} satisfies Meta<typeof DeclineReplyMessage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Received: Story = {
	play: async ({ canvas }) => {
		// The card fades in.
		await waitFor(() =>
			expect(canvas.getByText('Frau Keller')).toBeVisible()
		);
		await expect(
			canvas.getByText(/^Ich bin gerade in einer Besprechung\./)
		).toBeVisible();
	}
};

export const Own: Story = { args: { isMyMessage: true } };

export const WithoutTime: Story = {
	args: { reply: { code: 'CALL_LATER', callBackAt: null } }
};
