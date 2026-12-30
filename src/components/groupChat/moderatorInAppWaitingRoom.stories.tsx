import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { JoinGroupChatView } from './JoinGroupChatView';
import {
	buildGroupStageListItem,
	GROUP_STAGE_CHAT_ID,
	GROUP_STAGE_ROOM_ID,
	GroupChatStage
} from './groupChatStageStoryShell';
import {
	desktop1440Globals,
	phone390Globals
} from '../message/messageStoryShell';
import type { GroupChatItemInterface } from '../../globalState/interfaces';
import { useGroupChatInfoFixture } from './groupChatInfoStoryFixture';

/** The action identifies the modality once, below the shared dial. */
const IN_TWO_DAYS = 2 * 86400 + 3 * 3600;

type Modality = 'VIDEO' | 'AUDIO' | 'TEXT';

const Stage = ({
	layout,
	modality
}: {
	layout: 'desktop' | 'mobile';
	modality: Modality;
}) => {
	const listItem = React.useMemo(
		() => buildGroupStageListItem(IN_TWO_DAYS, modality),
		[modality]
	);
	useGroupChatInfoFixture(listItem.chat as GroupChatItemInterface);
	return (
		<GroupChatStage listItem={listItem} layout={layout}>
			<JoinGroupChatView />
		</GroupChatStage>
	);
};

const expectStart = async (canvasElement: HTMLElement, label: string) => {
	const canvas = within(canvasElement);
	await waitFor(
		() => expect(canvas.getByRole('button', { name: label })).toBeEnabled(),
		{ timeout: 5000 }
	);
	await expect(canvas.getByRole('timer')).toBeVisible();
	await expect(canvas.queryByText(/sobald Sie bereit sind/)).toBeNull();
};

const meta = {
	title: 'Group chat/In-app waiting room (moderator)',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		router: {
			initialPath: `/sessions/consultant/sessionView/${GROUP_STAGE_ROOM_ID}/${GROUP_STAGE_CHAT_ID}`
		},
		docs: {
			description: {
				component:
					'The moderator starts the call or chat from the action bar below the dial.'
			}
		}
	}
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const VideoCircle1440: Story = {
	name: 'Video circle · 1440',
	globals: desktop1440Globals,
	render: () => <Stage layout="desktop" modality="VIDEO" />,
	play: ({ canvasElement }) =>
		expectStart(canvasElement, 'Video-Call starten')
};

export const VideoCircle390: Story = {
	...VideoCircle1440,
	name: 'Video circle · 390',
	globals: phone390Globals,
	render: () => <Stage layout="mobile" modality="VIDEO" />
};

export const AudioCircle1440: Story = {
	name: 'Audio circle · 1440',
	globals: desktop1440Globals,
	render: () => <Stage layout="desktop" modality="AUDIO" />,
	play: ({ canvasElement }) =>
		expectStart(canvasElement, 'Audio-Call starten')
};

export const TextCircle1440: Story = {
	name: 'Text circle · 1440',
	globals: desktop1440Globals,
	render: () => <Stage layout="desktop" modality="TEXT" />
};
