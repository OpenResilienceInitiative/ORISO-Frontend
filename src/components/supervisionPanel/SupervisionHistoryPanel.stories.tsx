/** FE#2974: the ended supervisions of a case, read-only in the side panel. */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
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
		incomplete: false,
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
			canvas.getByTestId('supervision-history-banner')
		).toBeVisible();
		await expect(canvas.queryByRole('textbox')).toBeNull();
	}
};

/** Older messages could not be fetched: the notice says so. */
export const Incomplete: Story = { args: { incomplete: true } };

export const Phone: Story = {
	args: { variant: 'fullscreen' },
	globals: phone390Globals
};
