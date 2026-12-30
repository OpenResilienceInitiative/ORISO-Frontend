import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';

import { LiveChatEndedDialog } from './LiveChatEndedDialog';
import { phone375Globals } from '../message/messageStoryShell';
import { UserDataContext } from '../../globalState';
import { withAnsweredRequests } from '../../../.storybook/withAnsweredRequests';

/** The server's conversion status for the signed-in guest (FE#2798). */
const conversionStatus = (state: string) =>
	withAnsweredRequests('GET', () =>
		Promise.resolve(
			new Response(
				JSON.stringify({
					userId: 'story-guest',
					username: 'anon_7',
					state
				}),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				}
			)
		)
	);

/**
 * The guest's live chat is over (product owner, 3 Dec 2026, after the
 * Staging demo). Whoever ended it, the guest's account went with it: the
 * dialog says it is deleted, removed for good after 48 hours, and archived
 * with the counsellor. It cannot be closed. Where the tenant allows it, the
 * guest may keep the account instead of only signing out (FE#2798).
 */
const meta = {
	title: 'Components/Dialog/LiveChatEndedDialog',
	component: LiveChatEndedDialog,
	tags: ['autodocs'],
	parameters: { layout: 'fullscreen' },
	args: { endedBy: 'CONSULTANT' },
	decorators: [
		(Story) => (
			<UserDataContext.Provider
				value={
					{
						userData: { userId: 'story-guest' },
						setUserData: () => undefined
					} as any
				}
			>
				<Story />
			</UserDataContext.Provider>
		)
	]
} satisfies Meta<typeof LiveChatEndedDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const EndedByTheCounsellor: Story = {
	decorators: [conversionStatus('NOT_ELIGIBLE')],
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		// No way out but signing out.
		await expect(within(dialog).getAllByRole('button')).toHaveLength(1);
		await expect(
			within(dialog).getByRole('button', { name: /Abmelden|Sign out/i })
		).toBeTruthy();
		await expect(dialog.textContent).toMatch(/48/);
	}
};

export const DeletedByTheGuest: Story = {
	args: { endedBy: 'ADVICE_SEEKER' },
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		await expect(dialog.textContent).toMatch(
			/Konto ist gelöscht|account is deleted/i
		);
	}
};

export const EndedWithoutKnowingWho: Story = {
	args: { endedBy: null },
	decorators: [conversionStatus('NOT_ELIGIBLE')]
};

/** The tenant lets guests keep their account: a second way on. */
export const MayKeepTheAccount: Story = {
	decorators: [conversionStatus('ANONYMOUS_FINISHED')],
	play: async ({ canvasElement }) => {
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByRole('dialog');
		await expect(within(dialog).getAllByRole('button')).toHaveLength(2);
		// The dialog fades in.
		await waitFor(() =>
			expect(
				within(dialog).getByRole('button', {
					name: /Benutzernamen weitermachen|Continue with my user name/i
				})
			).toBeVisible()
		);
	}
};

export const OnAPhone: Story = {
	globals: phone375Globals,
	decorators: [conversionStatus('ANONYMOUS_FINISHED')]
};
