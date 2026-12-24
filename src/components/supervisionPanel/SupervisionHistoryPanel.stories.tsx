/** FE#2974: the ended supervisions of a case, read-only in the side panel. */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import {
	CLIENT_MATRIX_ID,
	CLIENT_NAME,
	isCounsellorMessage,
	supervisionMessages
} from '../chatStage/__storybook__/chatStageFixtures';
import { ChatStageProviders } from '../chatStage/__storybook__/ChatStageProviders';
import { mockE2eeParams } from '../message/MessageItemComponent.mocks';
import { phone390Globals } from '../message/messageStoryShell';
import { SupervisionHistoryPanel } from './SupervisionHistoryPanel';
import '../message/message.styles.scss';
import '../session/session.styles.scss';

const noop = () => {};

const meta = {
	title: 'Organisms/SupervisionHistoryPanel',
	component: SupervisionHistoryPanel,
	args: {
		failed: false,
		incomplete: false,
		onRetry: fn(),
		people: new Map(),
		headerNav: {
			channels: [],
			activeChannelId: 'supervision-history',
			onSelectChannel: noop,
			onClose: noop
		},
		timeline: {
			messages: supervisionMessages(),
			clientName: CLIENT_NAME,
			askerMatrixUserIdFor: () => CLIENT_MATRIX_ID,
			isMyMessage: isCounsellorMessage,
			handleDecryptionErrors: noop,
			handleDecryptionSuccess: noop,
			e2eeParams: mockE2eeParams()
		}
	},
	decorators: [
		(Story) => (
			<ChatStageProviders>
				<div style={{ width: '100%', maxWidth: 480, height: 680 }}>
					<Story />
				</div>
			</ChatStageProviders>
		)
	]
} satisfies Meta<typeof SupervisionHistoryPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadOnly: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvasElement.querySelector(
				'[data-cy="supervision-history-banner"]'
			)
		).toBeVisible();
		await expect(canvas.queryByRole('textbox')).toBeNull();
	}
};

/** Older messages could not be fetched: an error says so and offers a retry. */
export const Incomplete: Story = {
	args: { incomplete: true },
	play: async ({ args, canvasElement }) => {
		const alert = await within(canvasElement).findByRole('alert');
		await userEvent.click(within(alert).getByRole('button'));
		await expect(args.onRetry).toHaveBeenCalledOnce();
	}
};

/** The server did not answer: nothing to read yet, but a way to try again. */
export const Failed: Story = {
	args: { failed: true, timeline: { ...meta.args.timeline, messages: [] } }
};

export const Phone: Story = {
	args: { variant: 'fullscreen' },
	globals: phone390Globals
};
