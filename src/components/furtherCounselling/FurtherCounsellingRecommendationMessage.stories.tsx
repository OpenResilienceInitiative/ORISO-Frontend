import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import {
	ActiveSessionContext,
	AUTHORITIES,
	E2EEContext,
	UserDataContext,
	type ExtendedSessionInterface
} from '../../globalState';
import { ConsultantListContext } from '../../globalState/provider/ConsultantListProvider';
import { ServerSettingsContext } from '../../globalState/provider/ServerSettingsProvider';
import { TopicsContext } from '../../globalState/provider/TopicsProvider';
import type { UserDataInterface } from '../../globalState/interfaces';
import { MessageItemComponent } from '../message/MessageItemComponent';
import { SYSTEM_NOTIFICATION_PREFIX } from '../message/messageConstants';
import {
	MOCK_ASKER_MATRIX_ID,
	MOCK_CONSULTANT_MATRIX_ID,
	mockActiveSession1on1,
	mockConsultantListContext,
	mockE2EEContext,
	mockMessageItemComponentProps,
	mockServerSettingsContext,
	mockUserData
} from '../message/MessageItemComponent.mocks';
import {
	MESSAGE_STORY_BACKGROUND,
	phone390Globals
} from '../message/messageStoryShell';
import { FURTHER_COUNSELLING_RECOMMENDED } from './furtherCounsellingNotices';
import '../message/message.styles.scss';

const topics = [{ id: 7, name: 'Schulden', slug: 'debt' }] as never[];

const NOTE =
	'Nach Ihrem Umzug ist eine Schuldnerberatung in Ihrer Nähe sinnvoll. Dort kann man Sie auch vor Ort unterstützen.';

const recommendationEvent = `${SYSTEM_NOTIFICATION_PREFIX}${JSON.stringify({
	type: FURTHER_COUNSELLING_RECOMMENDED,
	topicId: 7,
	note: NOTE,
	recommendedBy: 'Karina P',
	createdAt: '2026-12-02T09:15:00Z'
})}`;

/** The assigned counsellor is the trusted sender of the recommendation. */
const session = (): ExtendedSessionInterface => {
	const base = mockActiveSession1on1();
	return {
		...base,
		item: { ...base.item, consultantMatrixUserId: MOCK_CONSULTANT_MATRIX_ID }
	} as ExtendedSessionInterface;
};

const askerUserData = (): UserDataInterface =>
	mockUserData({
		userId: 'asker-storybook',
		userName: 'sanftes.alpaka.kala@oriso.invalid',
		displayName: 'Sanftes Alpaka Kala',
		grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
	});

interface Args {
	viewer: 'counsellor' | 'asker';
}

/** The real message row, as the timeline draws it. */
const RecommendationInTimeline = ({ viewer }: Args) => {
	const userData =
		viewer === 'counsellor' ? mockUserData() : askerUserData();
	return (
		<ServerSettingsContext.Provider value={mockServerSettingsContext()}>
			<ConsultantListContext.Provider
				value={mockConsultantListContext() as never}
			>
				<E2EEContext.Provider value={mockE2EEContext()}>
					<UserDataContext.Provider
						value={{
							userData,
							setUserData: () => {},
							reloadUserData: async () => null as never
						}}
					>
						<ActiveSessionContext.Provider
							value={{
								activeSession: session(),
								reloadActiveSession: () => {},
								readActiveSession: () => {}
							}}
						>
							<TopicsContext.Provider
								value={{ topics, refreshTopics: () => {} }}
							>
								<div
									style={{
										maxWidth: 1000,
										padding: '24px 16px',
										background: MESSAGE_STORY_BACKGROUND
									}}
								>
									<MessageItemComponent
										{...mockMessageItemComponentProps({
											_id: `story-recommendation-${viewer}`,
											userId: MOCK_CONSULTANT_MATRIX_ID,
											askerMatrixUserId: MOCK_ASKER_MATRIX_ID,
											displayName: 'Karina P',
											username: 'karina.p@oriso.invalid',
											message: recommendationEvent,
											isMyMessage: viewer === 'counsellor'
										})}
									/>
								</div>
							</TopicsContext.Provider>
						</ActiveSessionContext.Provider>
					</UserDataContext.Provider>
				</E2EEContext.Provider>
			</ConsultantListContext.Provider>
		</ServerSettingsContext.Provider>
	);
};

const meta = {
	title: 'Chat/System messages/Further counselling/As counsellor message',
	component: RecommendationInTimeline,
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		docs: {
			description: {
				component:
					'Product owner, 2 Dec 2026: the recommendation is the counsellor’s own act, so the timeline draws it as their message — on the right for the counsellor who sent it, on the left with their name and avatar for the advice seeker — with the recommendation as a building block inside the bubble. It is not a Carimat platform notice. Only an event from the assigned counsellor is drawn this way; the two same-topic notices stay platform notices.'
			}
		}
	},
	args: { viewer: 'counsellor' }
} satisfies Meta<Args>;

export default meta;
type Story = StoryObj<typeof meta>;

const expectCounsellorMessage = async (
	canvasElement: HTMLElement,
	side: 'right' | 'left'
) => {
	const canvas = within(canvasElement);
	await waitFor(() =>
		expect(
			canvas.getByText(/Empfehlung: weitere Beratung|Recommendation/)
		).toBeVisible()
	);
	const row = canvasElement.querySelector<HTMLElement>('.messageItem')!;
	// Not the Carimat platform-notice frame.
	await expect(row.classList.contains('carimatMessageFrame')).toBe(false);
	await expect(
		canvasElement.querySelector('.carimatMessageFrame__avatar')
	).toBeNull();
	await expect(row.classList.contains('messageItem--right')).toBe(
		side === 'right'
	);
	await expect(canvas.getByText(NOTE)).toBeVisible();
	// The arrow sits in the middle of its round icon, not in a corner.
	const icon = canvasElement.querySelector<HTMLElement>(
		'.furtherCounsellingCard__titleIcon'
	)!;
	const box = icon.getBoundingClientRect();
	const arrow = icon.querySelector('svg')!.getBoundingClientRect();
	await expect(
		Math.abs(arrow.left + arrow.width / 2 - (box.left + box.width / 2))
	).toBeLessThan(1);
	await expect(
		Math.abs(arrow.top + arrow.height / 2 - (box.top + box.height / 2))
	).toBeLessThan(1);
};

export const CounsellorSentIt: Story = {
	name: 'Counsellor — own message on the right',
	play: async ({ canvasElement }) => {
		await expectCounsellorMessage(canvasElement, 'right');
		await expect(
			within(canvasElement).queryByRole('button', {
				name: /Beratungsstelle finden|Find a counselling centre/
			})
		).toBeNull();
	}
};

export const AskerSeesIt: Story = {
	name: 'Advice seeker — counsellor’s message with the button',
	args: { viewer: 'asker' },
	play: async ({ canvasElement }) => {
		await expectCounsellorMessage(canvasElement, 'left');
		await expect(
			within(canvasElement).getByRole('button', {
				name: /Beratungsstelle finden|Find a counselling centre/
			})
		).toBeVisible();
	}
};

export const AskerPhone390: Story = {
	name: 'Advice seeker — phone 390',
	args: { viewer: 'asker' },
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		await expectCounsellorMessage(canvasElement, 'left');
	}
};
