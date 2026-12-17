import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent } from 'storybook/test';
import { ModeratorReturnNotice } from '../call/ModeratorReturnNotice';

function Demo({ inCall = false }: { inCall?: boolean }) {
	const [deadline] = React.useState(() => Date.now() + 60000);
	const [returned, setReturned] = React.useState(false);
	if (returned) return null;
	return (
		<ModeratorReturnNotice
			deadline={deadline}
			inCall={inCall}
			onReturn={inCall ? undefined : () => setReturned(true)}
		/>
	);
}
export default {
	title: 'Molecules/M3Snackbar/Moderator return',
	component: Demo,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof Demo>;
type Story = StoryObj<typeof Demo>;
export const Chat: Story = { args: { inCall: false } };
export const InCall: Story = {
	args: { inCall: true },
	play: async ({ canvasElement }) => {
		const view = within(canvasElement);
		await expect(await view.findByRole('status')).toBeVisible();
		await expect(view.getAllByRole('button')).toHaveLength(1);
	}
};
export const Rejoin: Story = {
	args: { inCall: false },
	play: async ({ canvasElement }) => {
		const view = within(canvasElement.ownerDocument.body);
		const button = await view.findByRole('button', {
			name: /Wieder beitreten|Rejoin/i
		});
		await userEvent.click(button);
		await expect(button).not.toBeInTheDocument();
	}
};
