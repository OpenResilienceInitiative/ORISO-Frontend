import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import '../sessionHeader/sessionHeader.styles';
import { SessionTopic } from '../sessionHeader/SessionTopic';
import { TeamChatPennant } from '../teamDiscussion/TeamChatPennant';
import { CaseHandoverOfferPennant } from './CaseHandoverOfferPennant';

/**
 * The owner's open handover offer hangs beside the topic tag in the chat
 * header (Frank, 2026-12-01). Counsellors only: the advice seeker never
 * gets the data.
 */
const meta: Meta<typeof CaseHandoverOfferPennant> = {
	title: 'Organisms/CaseHandover/OfferPennant',
	component: CaseHandoverOfferPennant,
	args: {
		onOpen: fn(),
		indicator: {
			kind: 'pending',
			requestId: 47,
			status: 'PENDING_RECIPIENT_ACCEPTANCE',
			recipientName: 'Hugo Simpson'
		}
	},
	decorators: [
		(Story) => (
			<div className="sessionInfo" style={{ maxWidth: 560 }}>
				<div
					className="sessionInfo__metaInfo"
					style={{ borderTop: '1px solid #ffb4aa', paddingTop: 0 }}
				>
					<SessionTopic name="Schulden" />
					<Story />
				</div>
			</div>
		)
	]
};
export default meta;

type Story = StoryObj<typeof meta>;

export const Pending: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const pennant = canvas.getByRole('button', {
			name: /Hugo Simpson/
		});
		await expect(pennant).toHaveAttribute('data-handover-kind', 'pending');
		await userEvent.click(pennant);
		await expect(args.onOpen).toHaveBeenCalled();
	}
};

export const AwaitingClientConsent: Story = {
	args: {
		indicator: {
			kind: 'pending',
			requestId: 47,
			status: 'PENDING_CLIENT_CONSENT',
			recipientName: 'Hugo Simpson'
		}
	}
};

export const Declined: Story = {
	args: {
		indicator: {
			kind: 'declined',
			requestId: 47,
			status: 'RECIPIENT_DECLINED',
			recipientName: 'Hugo Simpson'
		}
	}
};

export const WithoutName: Story = {
	args: {
		indicator: {
			kind: 'pending',
			requestId: 47,
			status: 'PENDING_RECIPIENT_ACCEPTANCE'
		}
	}
};

/** Beside other pennants only the bubble stays; hover tells what it is. */
export const BesideTeamChat: Story = {
	render: (args) => (
		<>
			<CaseHandoverOfferPennant {...args} />
			<TeamChatPennant onOpen={fn()} />
		</>
	)
};
