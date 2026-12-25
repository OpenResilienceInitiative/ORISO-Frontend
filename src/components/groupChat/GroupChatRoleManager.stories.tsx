import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { GroupChatRoleManager } from './GroupChatRoleManager';

/**
 * "Aus der Gruppe entfernen?" (Frank, 1 Dec 2026): the confirmation shows the
 * person large — the avatar they have everywhere, their name and their role in
 * this group — above the question, the consequence line and Abbrechen /
 * Entfernen. One story per role the dialog can name. Advice seekers are not
 * in this list (it holds counsellors only), so "Ratsuchende:r" never shows.
 */
const meta = {
	title: 'Components/GroupChat/GroupChatRoleManager',
	component: GroupChatRoleManager,
	parameters: { layout: 'padded' }
} satisfies Meta<typeof GroupChatRoleManager>;

export default meta;
type Story = StoryObj<typeof meta>;

const OWNER: UserService.Schemas.GroupChatParticipantDTO = {
	consultantId: 'owner',
	displayName: 'Homer Simpson',
	role: 'OWNER',
	avatarKind: 'INITIALS'
};

const marge = (
	role: UserService.Schemas.GroupChatParticipantDTO['role']
): UserService.Schemas.GroupChatParticipantDTO => ({
	consultantId: 'marge',
	displayName: 'Marge Simpson',
	role,
	avatarKind: 'INITIALS'
});

const openRemoveFor = async (canvasElement: HTMLElement, role: string) => {
	await userEvent.click(
		within(canvasElement).getByRole('button', {
			name: /entfernen Marge Simpson$/
		})
	);
	const dialog = await within(document.body).findByTestId(
		'group-remove-confirm-dialog'
	);
	const hero = dialog.querySelector<HTMLElement>('.m3Dialog__hero');
	await expect(hero).not.toBeNull();
	await waitFor(() =>
		expect(within(hero!).getByTestId('user-avatar')).toBeTruthy()
	);
	await expect(within(hero!).getByText('Marge Simpson')).toBeTruthy();
	await expect(within(hero!).getByText(role)).toBeTruthy();
	await expect(
		within(dialog).getByText(
			'Die Person sieht diese Gruppe danach nicht mehr in ihrer Liste.'
		)
	).toBeTruthy();
	await expect(
		within(dialog).getByRole('button', { name: 'Entfernen' })
	).toBeTruthy();
};

const manager = (
	role: UserService.Schemas.GroupChatParticipantDTO['role'],
	isInternalGroup: boolean
) => (
	<div style={{ maxWidth: 560 }}>
		<GroupChatRoleManager
			seriesId={42}
			currentUserId="owner"
			isInternalGroup={isInternalGroup}
			participants={[OWNER, marge(role)]}
		/>
	</div>
);

export const RemoveColleague: Story = {
	name: 'Entfernen bestätigen — Kolleg:in (Interna)',
	args: { seriesId: 42, currentUserId: 'owner', participants: [] },
	render: () => manager('PARTICIPANT', true),
	play: ({ canvasElement }) => openRemoveFor(canvasElement, 'Kolleg:in')
};

export const RemoveCounsellor: Story = {
	name: 'Entfernen bestätigen — Berater:in (Beratungsgruppe)',
	args: { seriesId: 42, currentUserId: 'owner', participants: [] },
	render: () => manager('PARTICIPANT', false),
	play: ({ canvasElement }) => openRemoveFor(canvasElement, 'Berater:in')
};

export const RemoveCoModerator: Story = {
	name: 'Entfernen bestätigen — Co-Moderator:in',
	args: { seriesId: 42, currentUserId: 'owner', participants: [] },
	render: () => manager('CO_MODERATOR', true),
	play: ({ canvasElement }) => openRemoveFor(canvasElement, 'Co-Moderator:in')
};
