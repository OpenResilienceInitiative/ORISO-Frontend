import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import messageMeta, {
	GroupIncoming,
	GroupOutgoing
} from '../message/MessageItemComponent.stories';
import {
	MOCK_CONSULTANT_MATRIX_ID,
	MOCK_GROUP_MODERATOR_MATRIX_ID,
	mockActiveSessionGroup,
	mockE2eeParams,
	mockMessageItem
} from '../message/MessageItemComponent.mocks';
import { MessageTimeline } from '../session/MessageTimeline';
import { ForwardSelectionBar } from './ForwardSelectionBar';
import { ForwardTargetDialog } from './ForwardTargetDialog';
import { useForwardSelection } from './useForwardSelection';

/**
 * Forwarding messages (P1 v2.0.21, FE#2926). Decided by Frank on 11 Dec
 * 2026: only counsellors, only from one internal group chat to another,
 * several messages at once like WhatsApp, the copy says "Weitergeleitet"
 * with the original sender and time, attachments keep their key. A message
 * from a conversation with an advice seeker never leaves its case: those
 * chats offer no forwarding at all.
 */
/** An internal group chat (ADR-006 `INTERNAL_GROUP`, no advice seeker). */
const internalGroupSession = () => {
	const session = mockActiveSessionGroup();
	return {
		...session,
		item: {
			...session.item,
			askerMatrixUserId: undefined,
			conversationType: 'INTERNAL_GROUP' as const
		}
	};
};

const meta = {
	...messageMeta,
	title: 'Messages/Forwarding',
	parameters: {
		...messageMeta.parameters,
		activeSession: internalGroupSession()
	}
} satisfies Meta<typeof messageMeta.component>;
export default meta;
type Story = StoryObj<typeof meta>;

const forwardedFrom = { senderName: 'Marge Simpson', ts: 1796929500000 };

export const ForwardedIncoming: Story = {
	name: 'Forwarded copy, incoming',
	args: { ...GroupIncoming.args, forwarded: forwardedFrom },
	play: async ({ canvasElement }) => {
		const label =
			await within(canvasElement).findByTestId('message-forwarded');
		await expect(label.textContent).toMatch(/Marge Simpson/);
	}
};

export const ForwardedOutgoing: Story = {
	name: 'Forwarded copy, outgoing',
	args: { ...GroupOutgoing.args, forwarded: forwardedFrom }
};

export const MenuOffersForward: Story = {
	name: 'Menu in an internal group chat',
	args: { ...GroupIncoming.args, onForward: () => undefined },
	play: async ({ canvasElement }) => {
		const trigger = canvasElement.querySelector<HTMLButtonElement>(
			'.messageItem__kebabButton'
		)!;
		await userEvent.click(trigger);
		const body = within(canvasElement.ownerDocument.body);
		await body.findByRole('menuitem', {
			name: /Nachricht weiterleiten|Forward message/
		});
		await expect(
			body.queryByRole('menuitem', { name: /Text markieren|Mark text/ })
		).toBeNull();
	}
};

export const MenuWithoutForward: Story = {
	name: 'Menu where forwarding is not allowed (no handler)',
	args: { ...GroupIncoming.args, onReplyDirect: () => undefined },
	play: async ({ canvasElement }) => {
		const trigger = canvasElement.querySelector<HTMLButtonElement>(
			'.messageItem__kebabButton'
		)!;
		await userEvent.click(trigger);
		const body = within(canvasElement.ownerDocument.body);
		await body.findByRole('menuitem', {
			name: /Direkt antworten|Reply directly/
		});
		await expect(
			body.queryByRole('menuitem', {
				name: /Nachricht weiterleiten|Forward message/
			})
		).toBeNull();
	}
};

const timelineMessages = [
	mockMessageItem({
		_id: '$f1',
		userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
		displayName: 'Angela K',
		username: 'angela.k@oriso.invalid',
		message: 'Teamsitzung morgen um 9 Uhr, Raum 2.',
		messageTime: '1765393500000'
	}),
	mockMessageItem({
		_id: '$f2',
		userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
		displayName: 'Angela K',
		username: 'angela.k@oriso.invalid',
		message: 'Bitte die neue Vertretungsliste mitbringen.',
		messageTime: '1765393560000'
	}),
	mockMessageItem({
		_id: '$f3',
		userId: MOCK_CONSULTANT_MATRIX_ID,
		displayName: 'Karina P',
		username: 'karina.p@oriso.invalid',
		message: 'Mache ich, danke!',
		messageTime: '1765393620000'
	}),
	// A thread reply: not shown in the main timeline, so never pickable.
	mockMessageItem({
		_id: '$f4',
		userId: MOCK_GROUP_MODERATOR_MATRIX_ID,
		displayName: 'Angela K',
		username: 'angela.k@oriso.invalid',
		message: 'Antwort im Thread',
		messageTime: '1765393680000',
		threadRootEventId: '$f1'
	})
];

const SelectionTimeline = () => {
	const selection = useForwardSelection();
	const [dialog, setDialog] = useState(false);
	React.useEffect(() => {
		selection.start('$f1');
		selection.toggle('$f2');
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
	return (
		<div
			style={{
				display: 'flex',
				flexDirection: 'column',
				gap: 16,
				padding: 16
			}}
		>
			<MessageTimeline
				messages={timelineMessages}
				clientName="Team Nord"
				isMyMessage={(userId) => userId === MOCK_CONSULTANT_MATRIX_ID}
				handleDecryptionErrors={() => undefined}
				handleDecryptionSuccess={() => undefined}
				e2eeParams={mockE2eeParams()}
				onForward={(message) => selection.start(message._id)}
				forwardSelection={selection}
			/>
			<ForwardSelectionBar
				count={selection.selectedIds.length}
				onForward={() => setDialog(true)}
				onCancel={selection.clear}
			/>
			<ForwardTargetDialog
				open={dialog}
				targets={[
					{ roomId: '!interna:x', name: 'Interna Beratungsstelle' },
					{
						roomId: '!kollegen:x',
						name: 'Kolleg:innen Schuldnerberatung'
					},
					{ roomId: '!team:x', name: 'Team Nord' }
				]}
				onClose={() => setDialog(false)}
				onSubmit={() => setDialog(false)}
			/>
		</div>
	);
};

export const SelectingMessages: Story = {
	name: 'Selecting messages in an internal group chat',
	render: () => <SelectionTimeline />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(canvas.getAllByTestId('forward-row')).toHaveLength(3)
		);
		await expect(
			canvas.getByText(/2 ausgewählt|2 selected/)
		).toBeInTheDocument();
		// While picking, the rows have no menu.
		await expect(
			canvasElement.querySelector('.messageItem__kebabButton')
		).toBeNull();
	}
};

export const ChoosingTargets: Story = {
	name: 'Choosing internal chats to forward to',
	render: () => <SelectionTimeline />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: /Weiterleiten|Forward/ })
		);
		const body = within(canvasElement.ownerDocument.body);
		const dialog = await body.findByTestId('forward-target-dialog');
		await expect(
			dialog.querySelector('.m3Dialog__heroIcon')
		).not.toBeNull();
		await userEvent.click(
			body.getByRole('checkbox', { name: 'Team Nord' })
		);
		await waitFor(() =>
			expect(
				(body.getByTestId('forward-target-submit') as HTMLButtonElement)
					.disabled
			).toBe(false)
		);
	}
};
