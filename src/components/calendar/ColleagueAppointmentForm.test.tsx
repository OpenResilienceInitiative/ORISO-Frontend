// @vitest-environment oriso-jsdom
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { EditMeetingDialog } from './ColleagueAppointmentForm';
import { NewEntryDialog } from './NewEntryDialog';
import { choosePerson } from '../form/personSelectTestUtils';

dayjs.extend(customParseFormat);

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

/* The pickers have their own tests: here they only hand over a value. */
type PickerProps = {
	label: string;
	value: Dayjs | null;
	onChange?: (value: Dayjs | null) => void;
	helperText?: React.ReactNode;
};
vi.mock('../form/OrisoTimePicker', () => ({
	OrisoTimePicker: ({ label, value, onChange, helperText }: PickerProps) => (
		<>
			<input
				aria-label={label}
				value={value ? value.format('HH:mm') : ''}
				onChange={(e) =>
					onChange?.(
						e.target.value ? dayjs(e.target.value, 'HH:mm') : null
					)
				}
			/>
			{helperText && (
				<span data-testid={`helper-${label}`}>{helperText}</span>
			)}
		</>
	)
}));
vi.mock('../form/OrisoDatePicker', () => ({
	OrisoDatePicker: ({ label, value, onChange }: PickerProps) => (
		<input
			aria-label={label}
			value={value ? value.format('YYYY-MM-DD') : ''}
			onChange={(e) =>
				onChange?.(e.target.value ? dayjs(e.target.value) : null)
			}
		/>
	)
}));
/* The motif loads asynchronously; resolve it at once so a test can tell a
   picked motif from initials (US#1849, review r4855335421). */
vi.mock('../../utils/pseudonymGenerator', async (importOriginal) => ({
	...(await importOriginal<
		typeof import('../../utils/pseudonymGenerator')
	>()),
	renderAvatarSvg: async () => '<svg data-motif="test"></svg>'
}));
vi.mock('../form/OrisoCalendar', () => ({
	OrisoCalendar: () => null
}));
vi.mock('../form/OrisoSelect', () => ({
	OrisoSelect: ({
		label,
		value,
		onChange
	}: {
		label: string;
		value: string;
		onChange: (event: { target: { value: string } }) => void;
	}) => (
		<input
			aria-label={label}
			value={value}
			onChange={(e) => onChange({ target: { value: e.target.value } })}
		/>
	)
}));

afterEach(cleanup);

const NOW = new Date(2026, 10, 14, 12, 0);
const COLLEAGUES = [
	{
		id: 'kai',
		displayName: 'Kai Colleague',
		agencyName: 'Beratungsstelle Nord',
		relation: 'sameAgency' as const
	},
	{
		id: 'far',
		displayName: 'Far Colleague',
		agencyName: 'Süd',
		relation: 'sameTenant' as const,
		internalChat: false
	}
];

const open = (
	props: Partial<React.ComponentProps<typeof NewEntryDialog>> = {}
) => {
	const onSaveAppointment = vi.fn();
	render(
		<NewEntryDialog
			open
			initialTab="appointment"
			conversations={[{ sessionId: 7, username: 'mutige_eule' }]}
			colleagues={COLLEAGUES}
			entries={[]}
			ownerId="me"
			now={NOW}
			onSaveAppointment={onSaveAppointment}
			onSaveBlocker={() => undefined}
			onClose={() => undefined}
			{...props}
		/>
	);
	return onSaveAppointment;
};

const withColleague = () =>
	screen.getByRole('radio', { name: 'calendar.dialog.withColleague' });

describe('"Neuer Eintrag" with a colleague (FE#2305)', () => {
	it('puts "Ratsuchende Person | Kolleg:in" on the line of the tabs', () => {
		open();
		const group = screen.getByRole('radiogroup', {
			name: 'calendar.dialog.withWhom'
		});
		const tabs = screen.getByRole('tablist');
		expect(group.parentElement).toBe(tabs.parentElement);
		expect(
			within(group)
				.getAllByRole('radio')
				.map((r) => r.getAttribute('aria-checked'))
		).toEqual(['true', 'false']);
	});

	it('makes the appointment with a colleague instead of a conversation', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		expect(
			screen.queryByLabelText('calendar.dialog.conversation')
		).toBeNull();
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		fireEvent.click(
			screen.getByRole('button', { name: 'calendar.kinds.onsite' })
		);
		fireEvent.click(screen.getByTestId('calendar-appointment-save'));
		expect(onSave).toHaveBeenCalledTimes(1);
		const draft = onSave.mock.calls[0][0];
		expect(draft.colleagueId).toBe('kai');
		expect(draft.sessionId).toBeUndefined();
		expect(draft.kind).toBe('onsite');
	});

	it('asks for the colleague before saving', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		fireEvent.click(screen.getByTestId('calendar-appointment-save'));
		expect(onSave).not.toHaveBeenCalled();
		expect(screen.getByRole('alert').textContent).toBe(
			'calendar.dialog.error.colleague'
		);
	});

	it('offers only "Vor Ort" where no internal chat is allowed', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Far Colleague');
		expect(
			screen.queryByRole('button', { name: 'calendar.kinds.video' })
		).toBeNull();
		expect(screen.getByText('calendar.dialog.onsiteOnly')).toBeTruthy();
		fireEvent.click(screen.getByTestId('calendar-appointment-save'));
		expect(onSave.mock.calls[0][0]).toEqual(
			expect.objectContaining({ colleagueId: 'far', kind: 'onsite' })
		);
	});

	it('keeps all four kinds and video as default outside Supervision', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		for (const kind of ['video', 'phone', 'onsite', 'chat'])
			expect(
				screen.getByRole('button', { name: `calendar.kinds.${kind}` })
			).toBeTruthy();
		fireEvent.click(screen.getByTestId('calendar-appointment-save'));
		expect(onSave.mock.calls[0][0].kind).toBe('video');
	});

	it('moves through the switch with the arrow keys', () => {
		open();
		const [conversation, colleague] = within(
			screen.getByRole('radiogroup')
		).getAllByRole('radio');
		expect(conversation.tabIndex).toBe(0);
		expect(colleague.tabIndex).toBe(-1);
		fireEvent.keyDown(conversation, { key: 'ArrowRight' });
		expect(colleague.getAttribute('aria-checked')).toBe('true');
	});

	it('offers no switch without colleagues, nor on Sperrzeit', () => {
		open({ colleagues: [] });
		expect(screen.queryByRole('radiogroup')).toBeNull();
		cleanup();
		open({ initialTab: 'blocker' });
		expect(screen.queryByRole('radiogroup')).toBeNull();
	});
});
it('books one on-site meeting when one of two colleagues cannot chat', () => {
	const save = open();
	fireEvent.click(withColleague());
	choosePerson('calendar.dialog.colleague', 'Kai Colleague');
	choosePerson('calendar.dialog.addColleague', 'Far Colleague');
	fireEvent.click(screen.getByTestId('calendar-appointment-save'));
	expect(save).toHaveBeenCalledOnce();
	expect(save.mock.calls[0][0]).toMatchObject({
		colleagueIds: ['kai', 'far'],
		kind: 'onsite'
	});
});

it('keeps both midnights of an existing multi-day range when only invitees change', () => {
	const onSave = vi.fn();
	const start = new Date(2026, 10, 18),
		end = new Date(2026, 10, 20);
	render(
		<EditMeetingDialog
			colleagues={COLLEAGUES}
			initialIds={['kai']}
			slot={{ start, end, kind: 'onsite' }}
			entries={[]}
			now={NOW}
			ownerId="me"
			onClose={() => {}}
			onSave={onSave}
		/>
	);
	choosePerson('calendar.dialog.addColleague', 'Far Colleague');
	fireEvent.click(screen.getByTestId('calendar-appointment-save'));
	expect(onSave).toHaveBeenCalledWith(
		expect.objectContaining({ colleagueIds: ['kai', 'far'], start, end })
	);
});

it('preserves sub-minute precision when editing a future meeting', () => {
	const save = vi.fn();
	const start = new Date(2026, 10, 14, 12, 45, 37),
		end = new Date(2026, 10, 14, 13, 45, 37);
	render(
		<EditMeetingDialog
			initialIds={['kai']}
			slot={{ start, end, kind: 'onsite' }}
			colleagues={COLLEAGUES}
			now={NOW}
			ownerId="me"
			entries={[]}
			onClose={vi.fn()}
			onSave={save}
		/>
	);
	choosePerson('calendar.dialog.addColleague', 'Far Colleague');
	fireEvent.change(screen.getByLabelText('calendar.dialog.start'), {
		target: { value: '11:15' }
	});
	fireEvent.click(screen.getByTestId('calendar-appointment-save'));
	expect(save).not.toHaveBeenCalled();
	fireEvent.change(screen.getByLabelText('calendar.dialog.start'), {
		target: { value: '12:45' }
	});
	fireEvent.click(screen.getByTestId('calendar-appointment-save'));
	expect(save).toHaveBeenCalledWith(
		expect.objectContaining({ start, end, colleagueIds: ['kai', 'far'] })
	);
});

it('preserves the selector when its colleague changes', () => {
	render(
		<EditMeetingDialog
			initialIds={['kai']}
			slot={{
				start: new Date(2026, 10, 16, 10),
				end: new Date(2026, 10, 16, 11)
			}}
			colleagues={COLLEAGUES}
			now={NOW}
			ownerId="me"
			entries={[]}
			onClose={vi.fn()}
			onSave={vi.fn()}
		/>
	);
	const selector = screen.getByRole('combobox', {
		name: 'calendar.dialog.colleague'
	});
	choosePerson('calendar.dialog.colleague', 'Far Colleague');
	expect(
		screen.getByRole('combobox', { name: 'calendar.dialog.colleague' })
	).toBe(selector);
});

describe('an appointment over midnight (Frank, 2026-12-04)', () => {
	const setTimes = (start: string, end: string) => {
		fireEvent.change(screen.getByLabelText('calendar.dialog.start'), {
			target: { value: start }
		});
		fireEvent.change(screen.getByLabelText('calendar.dialog.end'), {
			target: { value: end }
		});
	};
	const saveButton = () => screen.getByTestId('calendar-appointment-save');

	it('puts 23:00–00:30 on the next day, says so and asks once', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		setTimes('23:00', '00:30');
		expect(
			screen.getByTestId('helper-calendar.dialog.end').textContent
		).toBe('appointmentRange.nextDay');

		fireEvent.click(saveButton());
		expect(onSave).not.toHaveBeenCalled();
		expect(
			screen.getByTestId('appointment-next-day-question').textContent
		).toBe('appointmentRange.confirm');
		expect(saveButton().textContent).toBe('appointmentRange.confirmYes');

		fireEvent.click(saveButton());
		expect(onSave).toHaveBeenCalledTimes(1);
		expect(onSave.mock.calls[0][0]).toMatchObject({
			start: new Date(2026, 10, 15, 23, 0),
			end: new Date(2026, 10, 16, 0, 30)
		});
	});

	it('asks again when the range changes after the question', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		setTimes('23:00', '00:30');
		fireEvent.click(saveButton());
		setTimes('23:00', '01:00');
		expect(
			screen.queryByTestId('appointment-next-day-question')
		).toBeNull();
		fireEvent.click(saveButton());
		expect(onSave).not.toHaveBeenCalled();
	});

	it('needs no question on one day', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		setTimes('22:00', '23:00');
		expect(screen.queryByTestId('helper-calendar.dialog.end')).toBeNull();
		fireEvent.click(saveButton());
		expect(onSave).toHaveBeenCalledTimes(1);
	});

	it('refuses 23:30–23:30 as longer than 12 hours', () => {
		const onSave = open();
		fireEvent.click(withColleague());
		choosePerson('calendar.dialog.colleague', 'Kai Colleague');
		setTimes('23:30', '23:30');
		fireEvent.click(saveButton());
		fireEvent.click(saveButton());
		expect(onSave).not.toHaveBeenCalled();
		expect(screen.getByRole('alert').textContent).toBe(
			'calendar.dialog.error.tooLong'
		);
	});
});

describe('the colleague picker shows each colleague’s own avatar (US#1849)', () => {
	it('shows the picked motif, else initials on the counsellor circle, never a derived animal', async () => {
		open({
			colleagues: [
				{
					...COLLEAGUES[0],
					avatar: { avatarKind: 'ICON', avatarId: 'owl' }
				},
				COLLEAGUES[1]
			]
		});
		fireEvent.click(withColleague());
		fireEvent.mouseDown(
			screen.getByRole('combobox', { name: 'calendar.dialog.colleague' })
		);
		const avatarOf = (name: string) =>
			screen
				.getByRole('option', { name: new RegExp(`^${name}`) })
				.querySelector('[data-testid="counsellor-avatar"]');
		await waitFor(() =>
			expect(
				avatarOf('Kai Colleague')!.getAttribute('data-avatar-id')
			).toBe('owl')
		);
		expect(avatarOf('Far Colleague')).not.toBeNull();
		expect(
			avatarOf('Far Colleague')!.getAttribute('data-avatar-kind')
		).toBe('INITIALS');
	});
});
