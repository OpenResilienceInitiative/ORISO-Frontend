import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { AUTHORITIES } from '../../globalState';
import { lendAppointmentCreate } from '../sessionsList/timeline/appointmentCreateBridge';
import { AppointmentNoticeCard } from './AppointmentNoticeMessage';
import type { AppointmentNotice } from './appointmentNotice';
import {
	MOCK_ASKER_MATRIX_ID,
	mockActiveSession1on1,
	mockUserData
} from './MessageItemComponent.mocks';
import { MessageContextShell, phone375Globals } from './messageStoryShell';
import { MessageAvatar } from './MessageAvatar';
import './message.styles.scss';
import {
	describeLowContrast,
	findLowContrastText
} from '../designTokens/textContrastContract';

/**
 * Appointment changes in a 1:1 conversation (FE#1960 notice): booked, moved,
 * cancelled. Until now each was a plain pink bubble with one sentence
 * ("Termin abgesagt: Mi 18. Nov 10:00–11:00"). Each event now has its own
 * card with the calendar's glyph — the same ones its menus use for
 * "Verschieben" and "Absagen" —, a move shows old → new, a cancellation the
 * slot struck through.
 *
 * Shortcuts, only where the viewer may use them:
 * - **Counsellor**, after a cancellation: "Neuen Termin anlegen" opens the
 *   room's own create dialog (the ⋮ menu's "Termin anlegen"), as long as
 *   nothing new is booked yet.
 * - **Counsellor and advice seeker**, on a booked or moved appointment:
 *   "Im Kalender öffnen" goes to that day in "Meine Termine".
 *
 * #2733 (product owner, 2 Dec 2026): the counsellor sets the appointment, so
 * the card is the counsellor's message, not a platform notice. The
 * counsellor sees it on their own side (right, own avatar, no "von"); the
 * advice seeker sees it from the counsellor (left, the counsellor's avatar
 * and "von <Name>"), never with the platform's "!" icon.
 */
const meta: Meta = {
	title: 'Chat/System messages/Appointment events',
	parameters: {
		docs: {
			description: {
				component:
					'Termin-Ereignisse im Chatverlauf: vereinbart, verschoben (alt → neu), abgesagt (durchgestrichen). Der Termin ist eine Nachricht der Beraterin: bei ihr rechts mit ihrem Avatar, bei der ratsuchenden Person links mit „von <Name>“ (#2733). Nach einer Absage bietet die Karte der Beraterin „Neuen Termin anlegen“; vereinbarte und verschobene Termine öffnen sich „Im Kalender“.'
			}
		}
	}
};
export default meta;
type Story = StoryObj<{
	onCreateNew: () => void;
	viewer: 'counsellor' | 'asker';
	compact: boolean;
}>;

const at = (hours: number) => new Date(2026, 10, 18, hours, 0);

/** Frank's dev.oriso.org conversation of 2026-11-17, as data. */
const SEQUENCE: { notice: AppointmentNotice; time: string }[] = [
	{
		notice: { kind: 'created', slot: { start: at(10), end: at(11) } },
		time: '11:17'
	},
	{
		notice: {
			kind: 'moved',
			slot: { start: at(13), end: at(14) },
			previous: { start: at(10), end: at(11) }
		},
		time: '11:18'
	},
	{
		notice: {
			kind: 'moved',
			slot: { start: at(10), end: at(11) },
			previous: { start: at(13), end: at(14) }
		},
		time: '11:18'
	},
	{
		notice: { kind: 'cancelled', slot: { start: at(10), end: at(11) } },
		time: '12:00'
	}
];

/** The same four as they were sent before the payload: plain sentences. */
const LEGACY: { notice: AppointmentNotice; time: string }[] = [
	{
		notice: { kind: 'created', slotText: 'Mi 18. Nov 10:00–11:00' },
		time: '11:17'
	},
	{
		notice: { kind: 'moved', slotText: 'Mi 18. Nov 13:00–14:00' },
		time: '11:18'
	},
	{
		notice: { kind: 'cancelled', slotText: 'Mi 18. Nov 10:00–11:00' },
		time: '12:00'
	}
];

const session = mockActiveSession1on1({
	consultant: { id: 'c-bart', username: 'bart.simpson' } as never
});
const SESSION_ID = session.item.id;

const asker = mockUserData({
	userId: MOCK_ASKER_MATRIX_ID,
	grantedAuthorities: [AUTHORITIES.ASKER_DEFAULT]
});

/**
 * What the room's appointment slot does for its counsellor in a running
 * conversation: it lends its create dialog to the chat's cards.
 */
const LendCreate = ({ open }: { open: () => void }) => {
	React.useEffect(
		() =>
			lendAppointmentCreate(SESSION_ID, {
				open,
				hasUpcoming: false
			}),
		[open]
	);
	return null;
};

/** The counsellor who set the appointments, as both sides see them. */
const bartAvatar = (
	<MessageAvatar
		isGroup={false}
		isSystemNotification={false}
		userId="@bart.simpson:oriso"
		username="bart.simpson"
		displayName="Bart Simpson"
		firstName="Bart"
		lastName="Simpson"
	/>
);

const Conversation = ({
	viewer,
	items,
	compact,
	onCreateNew
}: {
	viewer: 'counsellor' | 'asker';
	items: { notice: AppointmentNotice; time: string }[];
	compact: boolean;
	onCreateNew: () => void;
}) => (
	<MessageContextShell
		compact={compact}
		activeSession={session}
		userData={viewer === 'asker' ? asker : mockUserData()}
	>
		{viewer === 'counsellor' && <LendCreate open={onCreateNew} />}
		<div style={{ display: 'grid', gap: 16 }}>
			{items.map(({ notice, time }, index) => (
				<AppointmentNoticeCard
					key={index}
					notice={notice}
					sessionId={SESSION_ID}
					byName="Bart Simpson"
					isMyMessage={viewer === 'counsellor'}
					authorAvatar={bartAvatar}
					timestamp={time}
				/>
			))}
		</div>
	</MessageContextShell>
);

const render: Story['render'] = ({ viewer, compact, onCreateNew }) => (
	<Conversation
		viewer={viewer}
		items={SEQUENCE}
		compact={compact}
		onCreateNew={onCreateNew}
	/>
);

const createLabel = /Neuen Termin anlegen|Add new appointment/;
const calendarLabel = /Im Kalender öffnen|Open in calendar/;

/** Booked, moved twice, cancelled — with "Neuen Termin anlegen" at the end. */
export const Counsellor: Story = {
	args: { viewer: 'counsellor', compact: false, onCreateNew: fn() },
	render,
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		// The row fades in like every chat message.
		await waitFor(() =>
			expect(
				canvas.getByTestId('appointment-notice-icon-created')
			).toBeVisible()
		);
		// #2733: the counsellor's own message — right side, own avatar, no
		// "von", no platform icon.
		const cards = canvasElement.querySelectorAll(
			'.messageItem[data-cy^="appointment-notice-"]'
		);
		await expect(cards).toHaveLength(4);
		cards.forEach((card) =>
			expect(card.classList.contains('messageItem--right')).toBe(true)
		);
		await expect(
			canvas.getAllByTestId('chat-system-message-author-avatar')
		).toHaveLength(4);
		await expect(
			canvas.queryByTestId('chat-system-message-avatar')
		).toBeNull();
		await expect(canvas.queryByText(/von Bart|by Bart/)).toBeNull();
		await expect(
			canvas.getAllByTestId('appointment-notice-icon-moved')
		).toHaveLength(2);
		const cancelled = canvas.getAllByTestId('appointment-notice-slot')[3];
		await expect(cancelled.tagName).toBe('DEL');
		await expect(
			canvas.getAllByRole('button', { name: calendarLabel })
		).toHaveLength(3);
		await userEvent.click(
			canvas.getByRole('button', { name: createLabel })
		);
		await expect(args.onCreateNew).toHaveBeenCalledTimes(1);
	}
};

/**
 * The same conversation for the advice seeker: from the counsellor (left,
 * the counsellor's avatar, "von Bart Simpson"); no "Neuen Termin anlegen".
 */
export const AdviceSeeker: Story = {
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	render,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const cards = canvasElement.querySelectorAll(
			'.messageItem[data-cy^="appointment-notice-"]'
		);
		cards.forEach((card) =>
			expect(card.classList.contains('messageItem--right')).toBe(false)
		);
		await expect(
			canvas.getAllByTestId('chat-system-message-author-avatar')
		).toHaveLength(4);
		await expect(
			canvas.queryByTestId('chat-system-message-avatar')
		).toBeNull();
		await expect(
			canvas.getAllByText(/von Bart Simpson|by Bart Simpson/)
		).toHaveLength(4);
		await expect(
			canvas.queryByRole('button', { name: createLabel })
		).toBeNull();
		await expect(
			canvas.getAllByRole('button', { name: calendarLabel })
		).toHaveLength(3);
	}
};

/** On a phone (375px) the actions wrap below the slot. */
export const CounsellorPhone: Story = {
	args: { viewer: 'counsellor', compact: true, onCreateNew: fn() },
	globals: phone375Globals,
	render
};

/** The advice seeker on a phone (375px): the counsellor's card on the left. */
export const AdviceSeekerPhone: Story = {
	args: { viewer: 'asker', compact: true, onCreateNew: fn() },
	globals: phone375Globals,
	render
};

/**
 * Notices sent before the payload were plain sentences: they get the same
 * look, worded as sent. Without the times as data a move cannot show its old
 * slot and the calendar link has no day; "Neuen Termin anlegen" works.
 */
export const SentBeforeThisChange: Story = {
	args: { viewer: 'counsellor', compact: false, onCreateNew: fn() },
	render: ({ viewer, compact, onCreateNew }) => (
		<Conversation
			viewer={viewer}
			items={LEGACY}
			compact={compact}
			onCreateNew={onCreateNew}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByRole('button', { name: createLabel })
			).toBeVisible()
		);
		await expect(
			canvas.queryByRole('button', { name: calendarLabel })
		).toBeNull();
	}
};

const darkGlobals = {
	scheme: 'dark',
	backgrounds: { value: 'dark' }
} as const;

/**
 * P0 dark mode (2026-11-25): the "von …" line under the title used the
 * `secondary-container` role as text, which is near-black in dark mode.
 * Since #2733 only the advice seeker sees that line.
 */
export const AdviceSeekerDark: Story = {
	name: 'Advice seeker — dark, sender line readable',
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	globals: darkGlobals,
	render,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas.getByTestId('appointment-notice-icon-created')
			).toBeVisible()
		);
		await waitFor(async () => {
			await expect(
				describeLowContrast(findLowContrastText(canvasElement))
			).toEqual([]);
		});
	}
};

const addLabel = /Zum Kalender hinzufügen|Add to calendar/;

/**
 * #2733: "Zum Kalender hinzufügen" on a booked or moved appointment —
 * Google and Outlook open in the browser, Apple gets an .ics file. The title
 * is neutral ("Online-Termin"), never the topic of the counselling.
 */
export const AddToCalendar: Story = {
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	render: ({ viewer, compact, onCreateNew }) => (
		<Conversation
			viewer={viewer}
			items={SEQUENCE.slice(0, 1)}
			compact={compact}
			onCreateNew={onCreateNew}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const add = await canvas.findByRole('button', { name: addLabel });
		await userEvent.click(add);
		const page = within(canvasElement.ownerDocument.body);
		const google = await page.findByRole('link', {
			name: /Google Kalender|Google Calendar/
		});
		await expect(google.getAttribute('href')).toContain(
			'calendar.google.com'
		);
		await expect(google.getAttribute('href')).toContain('Online-Termin');
		await expect(
			page.getByRole('link', { name: /Outlook/ })
		).toBeInTheDocument();
		await expect(
			page.getByText(/Apple Kalender|Apple Calendar/)
		).toBeInTheDocument();
	}
};

/** The same on a phone (375px). */
export const AddToCalendarPhone: Story = {
	...AddToCalendar,
	args: { viewer: 'asker', compact: true, onCreateNew: fn() },
	globals: phone375Globals
};

/**
 * #2733: "Teilen" — the phone's share sheet where there is one; elsewhere
 * the text ("Online-Termin: Mi 18. Nov 10:00–11:00") is copied and the card
 * says so. Neutral: no topic, no name.
 */
export const Share: Story = {
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	render: AddToCalendar.render,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const written: string[] = [];
		const nav = canvasElement.ownerDocument.defaultView!.navigator;
		Object.defineProperty(nav, 'share', {
			configurable: true,
			value: undefined
		});
		Object.defineProperty(nav, 'clipboard', {
			configurable: true,
			value: {
				writeText: async (text: string) => {
					written.push(text);
				}
			}
		});
		await userEvent.click(
			await canvas.findByRole('button', { name: /Teilen|Share/ })
		);
		await waitFor(() => expect(canvas.getByRole('status')).toBeVisible());
		await expect(written[0]).toMatch(/^Online-Termin: /);
	}
};

/** The same on a phone (375px). */
export const SharePhone: Story = {
	...Share,
	args: { viewer: 'asker', compact: true, onCreateNew: fn() },
	globals: phone375Globals
};

/**
 * #2733: ⋮ → "Erinnerung einstellen" opens the reminder dialog
 * (Storybook "Chat/System messages/Appointment reminder").
 */
export const ReminderFromMenu: Story = {
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	render: ({ viewer, compact, onCreateNew }) => {
		const start = new Date(Date.now() + 86400000);
		const end = new Date(start.getTime() + 3600000);
		return (
			<Conversation
				viewer={viewer}
				compact={compact}
				onCreateNew={onCreateNew}
				items={[
					{
						notice: { kind: 'created', slot: { start, end } },
						time: '11:19'
					}
				]}
			/>
		);
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: /Weitere Optionen|More options|message\.menu\.open/
			})
		);
		const page = within(canvasElement.ownerDocument.body);
		await userEvent.click(
			await page.findByRole('menuitem', {
				name: /Erinnerung einstellen|Set a reminder/
			})
		);
		await expect(
			await page.findByTestId('appointment-reminder-dialog')
		).toBeInTheDocument();
	}
};

export const GroupModalityChanged: Story = {
	globals: { locale: 'en' },
	args: { viewer: 'asker', compact: false, onCreateNew: fn() },
	render: ({ viewer, compact, onCreateNew }) => (
		<Conversation
			viewer={viewer}
			compact={compact}
			onCreateNew={onCreateNew}
			items={[
				{
					notice: {
						kind: 'moved',
						groupAppointment: true,
						newModality: 'chat',
						slot: { start: at(10), end: at(11) }
					},
					time: '11:19'
				}
			]}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		// The row fades in like every chat message.
		await waitFor(() =>
			expect(
				canvas.getByText('Group appointment updated · Chat')
			).toBeVisible()
		);
		await expect(
			canvas.queryByTestId('appointment-notice-previous')
		).toBeNull();
	}
};
