import * as React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { FETCH_ERRORS } from '../../api/fetchData';
import { CalendarPhoneSearch } from './CalendarPhoneSearch';
import { CalendarEntryInfo } from './CalendarEntryInfo';
import { GroupAppointmentDialog } from './GroupAppointmentDialog';
import { GroupAppointmentJoinDialog } from './GroupAppointmentJoinDialog';
import { NewEntryDialog } from './NewEntryDialog';
import { entryActions } from './calendarActions';
import { entryFromApi } from './calendarApiMapping';
import type { CalendarEntry } from './calendarModel';
import {
	COLLEAGUES,
	CONVERSATIONS,
	ME,
	OWN_ENTRIES,
	STORY_NOW
} from './calendarStoryData';
import './calendar.styles.scss';

/**
 * UserService#1845: a counsellor books ONE appointment with several advice
 * seekers. The entries below are what the backend branch answers
 * (`CalendarGroupReader`): the organizer gets every person and answer, an
 * invited advice seeker only their own invitation.
 */
const meta = {
	title: 'Templates/Calendar/Group appointment (UserService#1845)',
	globals: { locale: 'en' },
	parameters: { layout: 'fullscreen' },
	// The dialogs portal to the body; the page behind them stays in the root.
	decorators: [
		(Story) => (
			<div style={{ minHeight: '100vh' }}>
				<Story />
			</div>
		)
	]
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const tomorrow = (hour: number) => {
	const day = new Date(STORY_NOW);
	day.setDate(day.getDate() + 1);
	day.setHours(hour, 0, 0, 0);
	return day.toISOString();
};

const organizer: CalendarEntry = entryFromApi({
	id: 'g1',
	type: 'APPOINTMENT',
	start: tomorrow(16),
	end: tomorrow(17),
	ownerId: ME,
	kind: 'VIDEO',
	title: 'Parents group',
	movable: false,
	groupAppointment: true,
	sessionIds: [4401, 4402, 4403],
	colleagueStatus: 'PENDING',
	invited: false,
	invitees: [
		{ id: '4401', displayName: 'ruhiges_yak', status: 'CONFIRMED' },
		{ id: '4402', displayName: 'mutige_eule', status: 'PENDING' },
		{ id: '4403', displayName: 'stiller_fuchs', status: 'DECLINED' }
	]
});

const invitation: CalendarEntry = entryFromApi({
	id: 'g1',
	type: 'APPOINTMENT',
	start: tomorrow(16),
	end: tomorrow(17),
	ownerId: 'seeker',
	kind: 'VIDEO',
	movable: false,
	groupAppointment: true,
	colleagueStatus: 'PENDING',
	invited: true
});

const PARTICIPANTS = [
	{ name: 'ruhiges_yak', cases: [{ sessionId: 4401 }] },
	{ name: 'mutige_eule', cases: [{ sessionId: 4402 }] },
	{ name: 'stiller_fuchs', cases: [{ sessionId: 4403 }] }
];

const ALL = {
	accept: true,
	decline: true,
	cancel: true,
	chat: true,
	editGroup: true,
	joinGroup: true
};

const InfoFrame = ({ children }: { children: React.ReactNode }) => (
	<div style={{ height: '100vh' }}>{children}</div>
);

/** Counsellor, phone search: two advice seekers picked. */
export const CounsellorPicksSeveral: StoryObj<typeof CalendarPhoneSearch> = {
	render: (args) => <CalendarPhoneSearch {...args} />,
	args: {
		ownerId: ME,
		now: STORY_NOW,
		entries: OWN_ENTRIES,
		conversations: CONVERSATIONS,
		colleagues: COLLEAGUES,
		layout: 'people',
		onShowEntry: fn(),
		onCreateCircle: fn(),
		onCreateGroupAppointment: fn(),
		onClose: fn()
	},
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'mutige_eule' })
		);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'ruhiges_yak' })
		);
		// The conversation circle stays available next to it.
		await expect(
			canvas.getByRole('button', { name: 'Create conversation circle' })
		).toBeTruthy();
		await userEvent.click(
			canvas.getByRole('button', { name: 'Create group appointment' })
		);
		await expect(args.onCreateGroupAppointment).toHaveBeenCalledWith([
			{ name: 'mutige_eule', cases: [{ sessionId: 4402 }] },
			{ name: 'ruhiges_yak', cases: [{ sessionId: 4401 }] }
		]);
	}
};

/**
 * Counsellor, wide screen: "New entry" → "Group appointment", two advice
 * seekers picked; "Next" hands them to the group dialog below.
 */
export const CounsellorDesktopNewEntry: StoryObj<typeof NewEntryDialog> = {
	render: (args) => <NewEntryDialog {...args} />,
	args: {
		open: true,
		initialTab: 'appointment',
		conversations: CONVERSATIONS,
		colleagues: COLLEAGUES,
		entries: OWN_ENTRIES,
		ownerId: ME,
		now: STORY_NOW,
		onSaveAppointment: fn(),
		onSaveBlocker: fn(),
		onGroupAppointment: fn(),
		onClose: fn()
	},
	play: async ({ args }) => {
		const dialog = within(document.body);
		await userEvent.click(
			await dialog.findByRole('radio', { name: 'Group appointment' })
		);
		await userEvent.click(
			await dialog.findByRole('combobox', { name: 'Advice seeker' })
		);
		await userEvent.click(
			await dialog.findByRole('option', { name: /^mutige_eule/ })
		);
		await userEvent.click(
			await dialog.findByRole('combobox', { name: 'Add advice seeker' })
		);
		await userEvent.click(
			await dialog.findByRole('option', { name: /^ruhiges_yak/ })
		);
		await userEvent.click(dialog.getByTestId('calendar-group-pick-next'));
		await expect(args.onGroupAppointment).toHaveBeenCalledWith([
			{ name: 'mutige_eule', cases: [{ sessionId: 4402 }] },
			{ name: 'ruhiges_yak', cases: [{ sessionId: 4401 }] }
		]);
	}
};

/** Counsellor: time, kind and title for the picked advice seekers. */
export const CounsellorCreateDialog: Story = {
	render: () => (
		<GroupAppointmentDialog
			participants={PARTICIPANTS}
			digital
			entries={OWN_ENTRIES}
			ownerId={ME}
			now={STORY_NOW}
			onSave={fn()}
			onClose={fn()}
		/>
	),
	play: async () => {
		const dialog = within(document.body);
		await expect(await dialog.findByText('stiller_fuchs')).toBeTruthy();
		await expect(dialog.getByText('Phone')).toBeTruthy();
	}
};

/** The Träger has not allowed digital group appointments: on site only. */
export const CounsellorCreateOnSiteOnly: Story = {
	render: () => (
		<GroupAppointmentDialog
			participants={PARTICIPANTS.slice(0, 2)}
			digital={false}
			entries={OWN_ENTRIES}
			ownerId={ME}
			now={STORY_NOW}
			onSave={fn()}
			onClose={fn()}
		/>
	),
	play: async () => {
		const dialog = within(document.body);
		await expect(
			await dialog.findByTestId('calendar-group-onsite-only')
		).toBeTruthy();
		await expect(dialog.queryByText('Video')).toBeNull();
	}
};

/**
 * One advice seeker has two conversations: the counsellor chooses which one
 * gets the invitation; saving waits for that choice.
 */
export const CounsellorChoosesCase: Story = {
	render: () => (
		<GroupAppointmentDialog
			participants={[
				{
					name: 'ruhiges_yak',
					cases: [
						{ sessionId: 4401, detail: 'Debt · 10965' },
						{ sessionId: 4405, detail: 'Family · 10117' }
					]
				},
				PARTICIPANTS[1]
			]}
			digital
			entries={OWN_ENTRIES}
			ownerId={ME}
			now={STORY_NOW}
			onSave={fn()}
			onClose={fn()}
		/>
	),
	play: async () => {
		const dialog = within(document.body);
		const save = await dialog.findByTestId(
			'calendar-group-appointment-save'
		);
		await expect(save).toBeDisabled();
		await userEvent.click(
			dialog.getByRole('combobox', {
				name: /Conversation with ruhiges_yak/
			})
		);
		await userEvent.click(
			await dialog.findByRole('option', { name: 'Family · 10117' })
		);
		await waitFor(() => expect(save).toBeEnabled());
	}
};

/** Counsellor: who answered what; join, move and cancel. */
export const CounsellorEntryWithAnswers: Story = {
	render: () => (
		<InfoFrame>
			<CalendarEntryInfo
				entry={organizer}
				actions={entryActions(organizer, {
					ownerId: ME,
					role: 'consultant',
					can: ALL,
					now: STORY_NOW
				})}
				onBack={fn()}
				onAction={fn()}
			/>
		</InfoFrame>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText('stiller_fuchs · Declined')
		).toBeTruthy();
		await expect(canvas.getByText('Join')).toBeTruthy();
		await expect(canvas.getByText('Cancel appointment')).toBeTruthy();
	}
};

/** Moving keeps the people; changing them is cancel and create anew. */
export const CounsellorMovePeopleLocked: StoryObj<
	typeof GroupAppointmentDialog
> = {
	render: (args) => <GroupAppointmentDialog {...args} />,
	args: {
		participants: PARTICIPANTS,
		initial: {
			start: new Date(organizer.start),
			end: new Date(organizer.end),
			kind: organizer.kind,
			title: organizer.title
		},
		digital: true,
		entries: [],
		ownerId: ME,
		now: STORY_NOW,
		onSave: fn(),
		onClose: fn()
	},
	play: async () => {
		const dialog = within(document.body);
		await expect(
			await dialog.findByText(
				/cancel this appointment and create a new one/
			)
		).toBeTruthy();
	}
};

export const EditAfterDigitalPermissionRemoved: StoryObj<
	typeof GroupAppointmentDialog
> = {
	...CounsellorMovePeopleLocked,
	args: { ...CounsellorMovePeopleLocked.args, digital: false },
	play: async () => {
		const dialog = within(document.body);
		await expect(
			await dialog.findByTestId('calendar-group-appointment-save')
		).toBeDisabled();
		// The dialog fades in.
		await waitFor(() =>
			expect(
				dialog.getByTestId('calendar-group-onsite-only')
			).toBeVisible()
		);
	}
};

/** Advice seeker: their own invitation only, accept or decline. */
export const AdviceSeekerInvitation: Story = {
	render: () => (
		<InfoFrame>
			<CalendarEntryInfo
				entry={invitation}
				actions={entryActions(invitation, {
					ownerId: 'seeker',
					role: 'asker',
					can: ALL,
					now: STORY_NOW
				})}
				onBack={fn()}
				onAction={fn()}
			/>
		</InfoFrame>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText(
				'You are invited. Please accept or decline.'
			)
		).toBeTruthy();
		await expect(canvas.getByText('Accept')).toBeTruthy();
		await expect(canvas.getByText('Decline')).toBeTruthy();
		// Nobody else is named.
		await expect(canvas.queryByText(/ruhiges_yak|mutige_eule/)).toBeNull();
	}
};

/** Running now, for the join dialog's own time check. */
const running = (): CalendarEntry => ({
	...invitation,
	start: new Date(Date.now() - 5 * 60_000).toISOString(),
	end: new Date(Date.now() + 55 * 60_000).toISOString(),
	group: { invited: true, confirmed: true }
});

/** Joining asks for consent first, every time. */
export const JoinConsent: Story = {
	render: () => (
		<GroupAppointmentJoinDialog
			entry={running()}
			onJoin={fn(() => new Promise(() => undefined))}
			onOpen={fn()}
			onClose={fn()}
		/>
	),
	play: async () => {
		const dialog = within(document.body);
		await expect(
			await dialog.findByText(/see my username in the room/)
		).toBeTruthy();
		// One way out: the dialog's own X, not a second one in the panel.
		await expect(
			dialog.getAllByRole('button', { name: /close|do not agree/i })
		).toHaveLength(1);
	}
};

/** The advice seeker came before the counsellor opened the room. */
export const JoinWaitingForCounsellor: Story = {
	render: () => (
		<GroupAppointmentJoinDialog
			entry={running()}
			onJoin={() => Promise.reject(new Error(FETCH_ERRORS.CONFLICT))}
			onOpen={fn()}
			onClose={fn()}
			retryMs={60_000}
		/>
	),
	play: async () => {
		const dialog = within(document.body);
		await userEvent.click(await dialog.findByRole('checkbox'));
		await userEvent.click(dialog.getByTestId('calendar-group-join'));
		await waitFor(() =>
			expect(
				dialog.getByTestId('calendar-group-join-waiting')
			).toBeTruthy()
		);
	}
};
