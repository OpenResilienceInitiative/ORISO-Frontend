import { useCallback, useMemo, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { CallTimelineMessage } from './CallTimelineMessage';
import {
	withMessageContexts,
	type MessageStoryParameters
} from './messageStoryShell';
import {
	mockActiveSession1on1,
	mockActiveSessionGroup
} from './MessageItemComponent.mocks';
import { TopicsContext } from '../../globalState/provider/TopicsProvider';
import './message.styles.scss';

/** A running call that started 4:12 ago, so the live timer has something to show. */
const startedMinutesAgo = () =>
	new Date(Date.now() - (4 * 60 + 12) * 1000).toISOString();

const meta = {
	title: 'Components/Chat/CallTimelineMessage',
	component: CallTimelineMessage,
	tags: ['autodocs'],
	decorators: [
		(Story, context) =>
			// With a session, so the title can name the conversation's topic.
			withMessageContexts(Story, {
				parameters: context.parameters as MessageStoryParameters
			})
	],
	args: {
		call: {
			callId: 'call-story',
			roomRef: '!conversation:example',
			callRoomId: '!media:example',
			state: 'ended',
			callType: 'video',
			startedAt: '2026-11-12T21:40:00.000Z',
			durationSeconds: 125,
			participants: [
				{ userId: '@alex:example', displayName: 'Alex Test' },
				{ userId: '@sam:example', displayName: 'Sam Test' }
			]
		}
	}
} satisfies Meta<typeof CallTimelineMessage>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ended: Story = {
	play: async ({ canvas, canvasElement }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Videoanruf: Beendet|Video call: Ended/
				})
			).toBeVisible()
		);
		await expect(canvas.getByText(/02:05/)).toBeVisible();
		const avatar = canvasElement.querySelector<HTMLElement>(
			'.messageItem__avatar--system'
		)!;
		expect(getComputedStyle(avatar).borderTopWidth).toBe('6px');
		expect(getComputedStyle(avatar, '::after').content).toBe('none');
		const icon = avatar.querySelector<SVGElement>('.systemMessage__icon')!;
		expect(getComputedStyle(icon).width).toBe('48px');
	}
};
export const AudioEnded: Story = {
	args: { call: { ...meta.args.call, callType: 'audio' } },
	play: async ({ canvas }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Audioanruf: Beendet|Audio call: Ended/
				})
			).toBeVisible()
		);
	}
};
export const Missed: Story = {
	args: {
		call: {
			...meta.args.call,
			state: 'missed',
			// As a real missed call is written: the caller is its only
			// participant (#780 walkthrough: the card said "Attended · 1").
			actorUserId: '@alex:example',
			participants: [
				{ userId: '@alex:example', displayName: 'Alex Test' }
			],
			durationSeconds: undefined
		}
	},
	play: async ({ canvas }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Videoanruf: Verpasst|Video call: Missed/
				})
			).toBeVisible()
		);
		await expect(canvas.queryByText(/02:05/)).toBeNull();
		await expect(canvas.queryByText(/Teilgenommen|Attended/)).toBeNull();
		await expect(canvas.getByText(/Alex Test/)).toBeVisible();
	}
};
export const AudioMissed: Story = {
	args: { call: { ...Missed.args.call, callType: 'audio' } },
	play: async ({ canvas }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Audioanruf: Verpasst|Audio call: Missed/
				})
			).toBeVisible()
		);
	}
};
export const Running: Story = {
	args: {
		onJoin: fn(async () => 'joined' as const),
		call: {
			...meta.args.call,
			state: 'running',
			startedAt: startedMinutesAgo(),
			durationSeconds: undefined
		}
	},
	play: async ({ canvas, args }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Videoanruf: Läuft|Video call: In progress/
				})
			).toBeVisible()
		);
		await userEvent.click(
			canvas.getByRole('button', { name: /Beitreten|Join call/ })
		);
		await expect(args.onJoin).toHaveBeenCalledTimes(1);
	}
};
export const AudioRunning: Story = {
	args: { call: { ...Running.args.call, callType: 'audio' } },
	play: async ({ canvas }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Audioanruf: Läuft|Audio call: In progress/
				})
			).toBeVisible()
		);
	}
};

/**
 * Frank's Dev screenshot (#2237, checkpoint 4): a running group call. The
 * card carries the SystemMessage info icon, not the Carimat robot; the title
 * names the call type and the conversation's topic; a live timer shows how
 * long the call has been running; the people in the call are 40px faces
 * without the heavy ring, named in a tooltip on hover.
 */
export const RunningGroupCall: Story = {
	parameters: { activeSession: mockActiveSessionGroup() },
	args: {
		onJoin: fn(async () => 'joined' as const),
		call: {
			...meta.args.call,
			state: 'running',
			startedAt: startedMinutesAgo(),
			durationSeconds: undefined,
			present: [
				{ userId: '@alex:example', displayName: 'Alex Test' },
				{ userId: '@sam:example', displayName: 'Sam Test' },
				{ userId: '@kim:example', displayName: 'Kim Test' }
			]
		}
	},
	play: async ({ canvas, canvasElement }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Videoanruf: Läuft|Video call: In progress/
				})
			).toBeVisible()
		);
		// The system-notice icon from SystemMessage, not a look-alike.
		await expect(
			canvasElement.querySelector(
				'.messageItem__avatar--system svg.systemMessage__icon'
			)
		).not.toBeNull();
		// Title: call type and topic, not the state twice.
		await expect(
			canvas.getByText(/(Videoanruf|Video call) · Interner Gruppenchat/)
		).toBeVisible();
		// A running call counts up.
		const timer = canvas.getByRole('timer');
		const first = timer.textContent;
		await waitFor(() => expect(timer.textContent).not.toBe(first), {
			timeout: 2500
		});
		await expect(
			canvasElement.querySelector('.messageItem__botAvatarIcon')
		).toBeNull();
		const face = canvas.getByRole('img', { name: /Kim Test/ });
		// Measured once the card's entry animation has settled.
		await waitFor(() =>
			expect(Math.round(face.getBoundingClientRect().width)).toBe(40)
		);
		// Hovering a face names the person in the dark tooltip.
		await userEvent.hover(face);
		await waitFor(() =>
			expect(
				within(canvasElement.ownerDocument.body).getByRole('tooltip')
			).toHaveTextContent('Kim Test')
		);
		await userEvent.unhover(face);
	}
};

/**
 * #1849 §3: a group call card draws each person as the session list does.
 * The advice seeker's animal comes from the username (swallow_charlie_6032 →
 * swallow), the counsellor without a pick shows initials.
 */
export const RunningGroupCallMemberFaces: Story = {
	parameters: {
		activeSession: mockActiveSessionGroup(),
		avatarMembers: [
			{
				_id: '@u-7f3a:example',
				username: 'swallow_charlie_6032',
				displayName: 'Charlie',
				role: 'ADVICE_SEEKER'
			},
			{
				_id: '@c-1:example',
				username: 'beraterin.mueller',
				displayName: 'Frau Müller',
				role: 'CONSULTANT'
			}
		]
	},
	args: {
		onJoin: fn(async () => 'joined' as const),
		call: {
			...meta.args.call,
			state: 'running',
			startedAt: startedMinutesAgo(),
			durationSeconds: undefined,
			present: [
				{ userId: '@u-7f3a:example', displayName: 'Charlie' },
				{ userId: '@c-1:example', displayName: 'Frau Müller' }
			]
		}
	},
	play: async ({ canvas, canvasElement }) => {
		await waitFor(() =>
			expect(canvas.getByRole('img', { name: /Charlie/ })).toBeVisible()
		);
		const animals = [
			...canvasElement.querySelectorAll('[data-avatar-id]')
		].map((node) => node.getAttribute('data-avatar-id'));
		await expect(animals).toEqual(['swallow']);
		await expect(
			canvas.getByRole('img', { name: /Frau Müller/ })
		).toBeVisible();
	}
};

export const ReloadedEndedCall: Story = {
	args: {
		call: {
			...meta.args.call,
			state: 'running',
			durationSeconds: undefined
		},
		onJoin: fn(async () => 'joined' as const),
		loadState: async (call) => ({
			...call,
			state: 'ended',
			durationSeconds: 125
		})
	},
	play: async ({ canvas }) => {
		await waitFor(() =>
			expect(
				canvas.getByRole('status', {
					name: /Videoanruf: Beendet|Video call: Ended/
				})
			).toBeVisible()
		);
		await expect(canvas.getByText(/02:05/)).toBeVisible();
		await expect(
			canvas.queryByRole('button', { name: /Beitreten|Join call/ })
		).toBeNull();
	}
};

/**
 * V-W2 (Dev flow test, 1 Dec 2026): the session embeds only the raw German
 * topic name ("Schulden"). The card names the topic from the loaded topic
 * list, which the server sends in the reader's language ("Debt").
 */
const debtSession = mockActiveSession1on1();
export const EndedTopicFromTopicList: Story = {
	parameters: {
		activeSession: {
			...debtSession,
			item: {
				...debtSession.item,
				topic: { id: 14, name: 'Schulden', description: '' }
			}
		}
	},
	decorators: [
		(Story) => (
			<TopicsContext.Provider
				value={{
					topics: [
						{
							id: 14,
							name: 'Debt',
							slug: 'debt',
							icon: '/service/topic/public/icons/t-05-schulden.png'
						} as never
					],
					refreshTopics: () => {}
				}}
			>
				<Story />
			</TopicsContext.Provider>
		)
	],
	play: async ({ canvas }) => {
		await waitFor(() => expect(canvas.getByText(/· Debt$/)).toBeVisible());
		expect(canvas.queryByText(/· Schulden$/)).toBeNull();
	}
};

/** The actual running call message renders the moderator controls after reconciliation. */
const circle = mockActiveSessionGroup();
export const ModeratorReturn: Story = {
	parameters: {
		activeSession: {
			...circle,
			item: {
				...circle.item,
				topic: 'Allgemeine Sozialberatung',
				modality: 'SELF_HELP'
			}
		}
	},
	render: function ReturnInChat() {
		const [deadline] = useState(() => Date.now() + 60000);
		const [ended, setEnded] = useState(false);
		const call = useMemo(
			() => ({
				...meta.args.call,
				state: ended ? ('ended' as const) : ('running' as const),
				startedAt: startedMinutesAgo(),
				present: meta.args.call.participants
			}),
			[ended]
		);
		const loadState = useCallback(
			async () => ({
				...call,
				canResumeAsModerator: !ended,
				moderatorReconnectDeadline: deadline
			}),
			[call, deadline, ended]
		);
		return (
			<CallTimelineMessage
				call={call}
				loadState={loadState}
				onJoin={async () => 'joined'}
				endCircle={async () => {
					setEnded(true);
				}}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const page = within(canvasElement.ownerDocument.body);
		const region = await page.findByRole('region', {
			name: /Wieder beitreten|Rejoin/i
		});
		await expect(within(region).getByRole('timer')).toBeVisible();
		await expect(
			page.getByRole('button', { name: /Nur Audio|Audio only/i })
		).toBeVisible();
	}
};
