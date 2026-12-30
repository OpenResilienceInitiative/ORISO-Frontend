// @vitest-environment oriso-jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi
} from 'vite-plus/test';
import * as React from 'react';
import dayjs, { type Dayjs } from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import {
	InvitationDialog,
	type InvitationDialogProps
} from './InvitationDialog';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { count?: number }) =>
			options?.count !== undefined ? `${key}:${options.count}` : key
	})
}));

/* The dial and calendar have their own tests: here they only hand over a value. */
type PickerProps = {
	label: string;
	value: Dayjs | null;
	onChange?: (value: Dayjs | null) => void;
	helperText?: React.ReactNode;
};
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
/* Like the real picker, the time field commits its text again on blur. */
const commitTime =
	(onChange?: (value: Dayjs | null) => void) =>
	(e: { target: { value: string } }) =>
		onChange?.(e.target.value ? dayjs(e.target.value, 'HH:mm') : null);
vi.mock('../form/OrisoTimePicker', () => ({
	OrisoTimePicker: ({ label, value, onChange, helperText }: PickerProps) => (
		<>
			<input
				aria-label={label}
				value={value ? value.format('HH:mm') : ''}
				onChange={commitTime(onChange)}
				onBlur={commitTime(onChange)}
			/>
			{helperText && (
				<span data-testid={`helper-${label}`}>{helperText}</span>
			)}
		</>
	)
}));

/* FE#2597 *1: the Direkteinladung's Tag/Beginn/Dauer/Medium rows, as plain
   fields; ScheduleRows has its own stories. */
type RowsValue = {
	startDate: string;
	startTime: string;
	duration: number;
	modality: string;
};
vi.mock('../conversationCreate/circle/ScheduleRows', () => ({
	ScheduleRows: ({
		value,
		onChange,
		rows
	}: {
		value: RowsValue;
		onChange: (next: RowsValue) => void;
		rows: string[];
	}) => (
		<div data-testid="rows" data-rows={rows.join(',')}>
			{rows.includes('date') && (
				<input
					aria-label="sessionList.timeline.appointment.dialog.date"
					value={value.startDate}
					onChange={(e) =>
						onChange({ ...value, startDate: e.target.value })
					}
				/>
			)}
			{rows.includes('time') && (
				<input
					aria-label="sessionList.timeline.appointment.dialog.start"
					value={value.startTime}
					onChange={(e) =>
						onChange({ ...value, startTime: e.target.value })
					}
				/>
			)}
			{rows.includes('duration') && (
				<input
					aria-label="duration"
					value={String(value.duration)}
					onChange={(e) =>
						onChange({ ...value, duration: Number(e.target.value) })
					}
				/>
			)}
			{rows.includes('medium') && (
				<input
					aria-label="medium"
					value={value.modality}
					onChange={(e) =>
						onChange({ ...value, modality: e.target.value })
					}
				/>
			)}
		</div>
	)
}));

dayjs.extend(customParseFormat);

const SLOT = 'sessionList.timeline.appointment.dialog';
const KEYS = 'directInvitation.dialog';
const NOW = new Date(2026, 10, 3, 12, 0);
const local = (day: number, hour: number) => new Date(2026, 10, day, hour, 0);

const setField = (name: string, value: string) =>
	fireEvent.change(screen.getByLabelText(`${SLOT}.${name}`), {
		target: { value }
	});
const setTime = (name: 'start' | 'end', hour: number) =>
	setField(name, `${String(hour).padStart(2, '0')}:00`);
const setDuration = (minutes: number) =>
	fireEvent.change(screen.getByLabelText('duration'), {
		target: { value: String(minutes) }
	});
const click = async (name: string) => {
	await act(async () => {
		fireEvent.click(screen.getByRole('button', { name }));
	});
};
const toggle = (name: string) =>
	fireEvent.click(screen.getByRole('switch', { name }));

describe('InvitationDialog (#2252)', () => {
	const onSubmit = vi.fn();
	const onClose = vi.fn();

	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'], now: NOW });
		vi.clearAllMocks();
	});
	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	const open = (props: Partial<InvitationDialogProps> = {}) =>
		render(
			<InvitationDialog
				variant="invitation"
				onSubmit={onSubmit}
				onClose={onClose}
				{...props}
			/>
		);

	describe('Direkteinladung', () => {
		it('needs no date: without appointment it is valid until deleted', async () => {
			open();
			expect(screen.queryByLabelText(`${SLOT}.date`)).toBeNull();
			await click(`${KEYS}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith({
				appointment: null,
				link: { validityMinutes: null, access: 'both', knock: true }
			});
		});

		it('with appointment sends start, end and 24 hours validity', async () => {
			open();
			toggle(`${KEYS}.withAppointment`);
			setField('date', '2026-11-05');
			setTime('start', 14);
			setDuration(60);
			await click(`${KEYS}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith({
				appointment: { start: local(5, 14), end: local(5, 15) },
				link: { validityMinutes: 1440, access: 'both', knock: true }
			});
		});

		it('"Mit Termin" preselects today at the next half hour, one hour long (#2358)', () => {
			/* NOW is 12:00 on the 3rd. */
			open();
			toggle(`${KEYS}.withAppointment`);
			const value = (name: string) =>
				(screen.getByLabelText(`${SLOT}.${name}`) as HTMLInputElement)
					.value;
			expect(value('date')).toBe('2026-11-03');
			expect(value('start')).toBe('12:30');
			expect(
				(screen.getByLabelText('duration') as HTMLInputElement).value
			).toBe('60');
		});

		it('setting Beginn keeps the Dauer (#2358, FE#2597 *1)', async () => {
			open();
			toggle(`${KEYS}.withAppointment`);
			setField('date', '2026-11-05');
			setTime('start', 16);
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					appointment: { start: local(5, 16), end: local(5, 17) }
				})
			);
		});

		it('the end is Beginn + Dauer (FE#2597 *1)', async () => {
			open();
			toggle(`${KEYS}.withAppointment`);
			setField('date', '2026-11-05');
			setTime('start', 16);
			setDuration(120);
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					appointment: { start: local(5, 16), end: local(5, 18) }
				})
			);
		});

		it('late in the evening the default is tomorrow 10:00 and can be created (#2358)', async () => {
			vi.setSystemTime(new Date(2026, 10, 3, 22, 45));
			open();
			toggle(`${KEYS}.withAppointment`);
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					appointment: { start: local(4, 10), end: local(4, 11) }
				})
			);
		});

		it.each([['a time already past today', '2026-11-03', 9, 'past']])(
			'refuses %s',
			async (_name, date, start, error) => {
				open();
				toggle(`${KEYS}.withAppointment`);
				setField('date', date);
				setTime('start', start);
				await click(`${KEYS}.createAction`);

				expect(screen.getByRole('alert').textContent).toBe(
					`${SLOT}.error.${error}`
				);
				expect(onSubmit).not.toHaveBeenCalled();
			}
		);

		it('keeps the appointment of an invitation being edited', async () => {
			open({
				mode: 'edit',
				initial: {
					start: local(5, 14),
					end: local(5, 15),
					withAppointment: true
				}
			});
			/* The backend cannot drop an appointment from an invitation. */
			expect(
				screen.queryByRole('switch', {
					name: `${KEYS}.withAppointment`
				})
			).toBeNull();
			await click(`${KEYS}.saveAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					appointment: { start: local(5, 14), end: local(5, 15) }
				})
			);
		});

		/* FE#2926: found on Dev. The switch was hidden for every edit, so an
		   invitation created without a time could never get one. */
		it('gives an invitation without an appointment its first one', async () => {
			open({ mode: 'edit', initial: { access: 'guests', knock: false } });
			expect(screen.queryByTestId('invitation-schedule-rows')).toBeNull();

			toggle(`${KEYS}.withAppointment`);
			expect(screen.getByTestId('invitation-schedule-rows')).toBeTruthy();
			await click(`${KEYS}.saveAction`);

			const value = onSubmit.mock.calls[0][0];
			expect(value.appointment.start).toBeInstanceOf(Date);
			expect(value.link.validityMinutes).toBe(1440);
			expect(value.changed).toEqual({
				appointment: true,
				validityMinutes: true,
				access: false,
				knock: false
			});
		});

		it('leaves an invitation without an appointment as it is unless asked', async () => {
			open({ mode: 'edit', initial: { access: 'guests', knock: false } });
			await click(`${KEYS}.saveAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					appointment: null,
					changed: expect.objectContaining({
						appointment: false,
						validityMinutes: false
					})
				})
			);
		});

		it('still saves an invitation whose appointment has started', async () => {
			/* NOW is 12:00 on the 3rd: the appointment runs 11–13. */
			open({
				mode: 'edit',
				initial: {
					start: local(3, 11),
					end: local(3, 13),
					withAppointment: true,
					validityMinutes: 1440,
					access: 'both',
					knock: true
				}
			});
			toggle(`${KEYS}.knock`);
			await click(`${KEYS}.saveAction`);

			expect(screen.queryByRole('alert')).toBeNull();
			expect(onSubmit).toHaveBeenCalledWith({
				appointment: { start: local(3, 11), end: local(3, 13) },
				link: { validityMinutes: 1440, access: 'both', knock: false },
				/* Only what the counsellor changed is written back. */
				changed: {
					appointment: false,
					validityMinutes: false,
					access: false,
					knock: true
				}
			});
		});

		describe('an appointment over midnight (23:00 to 00:00)', () => {
			const overnight = {
				start: local(5, 23),
				end: local(6, 0),
				withAppointment: true,
				validityMinutes: 1440,
				access: 'both' as const,
				knock: true
			};

			it('stays editable: changing only the link keeps its end on the next day', async () => {
				open({ mode: 'edit', initial: overnight });
				toggle(`${KEYS}.knock`);
				await click(`${KEYS}.saveAction`);

				expect(screen.queryByRole('alert')).toBeNull();
				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: { start: local(5, 23), end: local(6, 0) },
						changed: expect.objectContaining({
							appointment: false,
							knock: true
						})
					})
				);
			});

			it('comes from the calendar as it is (Chat erstellen with the slot)', async () => {
				open({ initial: overnight });
				await click(`${KEYS}.createAction`);

				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: { start: local(5, 23), end: local(6, 0) }
					})
				);
			});

			it('a Dauer past midnight ends on the next day (FE#2597 *1)', async () => {
				open({ mode: 'edit', initial: overnight });
				setDuration(120);
				await click(`${KEYS}.saveAction`);

				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: { start: local(5, 23), end: local(6, 1) }
					})
				);
			});
		});

		it('refuses moving a started appointment to another past start', async () => {
			open({
				mode: 'edit',
				initial: {
					start: local(3, 11),
					end: local(3, 13),
					withAppointment: true
				}
			});
			setTime('start', 10);
			await click(`${KEYS}.saveAction`);

			expect(screen.getByRole('alert').textContent).toBe(
				`${SLOT}.error.past`
			);
			expect(onSubmit).not.toHaveBeenCalled();
		});

		it('refuses an empty date once a date is wanted', async () => {
			open();
			toggle(`${KEYS}.withAppointment`);
			setField('date', '');
			await click(`${KEYS}.createAction`);

			expect(screen.getByRole('alert').textContent).toBe(
				`${SLOT}.error.incomplete`
			);
			expect(onSubmit).not.toHaveBeenCalled();
		});

		it("offers the card's media as a row and sends the chosen one (FE#2597 *1)", async () => {
			open({
				media: ['CHAT', 'VIDEO'],
				initial: { medium: 'VIDEO' }
			});
			expect(screen.getByTestId('rows').dataset.rows).toBe('medium');
			fireEvent.change(screen.getByLabelText('medium'), {
				target: { value: 'TEXT' }
			});
			toggle(`${KEYS}.withAppointment`);
			expect(screen.getByTestId('rows').dataset.rows).toBe(
				'date,time,duration,medium'
			);
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({ medium: 'CHAT' })
			);
		});

		it('steps the validity in hours and opens a list on the field', async () => {
			open();
			toggle(`${KEYS}.withAppointment`);
			await click(`${KEYS}.validity.more`);
			await click(`${KEYS}.validity.more`);
			expect(
				screen.getByRole('button', { name: /validity\.label/ })
					.textContent
			).toContain(`${KEYS}.validity.hours:26`);
			await click(`${KEYS}.validity.less`);

			fireEvent.click(
				screen.getByRole('button', { name: /validity\.label/ })
			);
			const list = screen.getByRole('listbox');
			fireEvent.click(
				within(list).getByRole('option', {
					name: `${KEYS}.validity.minutes:30`
				})
			);
			await click(`${KEYS}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					link: expect.objectContaining({ validityMinutes: 30 })
				})
			);
		});

		it('disables the steppers at both ends', async () => {
			open({ initial: { validityMinutes: 2880 } });
			toggle(`${KEYS}.withAppointment`);
			expect(
				(
					screen.getByRole('button', {
						name: `${KEYS}.validity.more`
					}) as HTMLButtonElement
				).disabled
			).toBe(true);
		});

		it('sends the chosen access and the knock switch', async () => {
			open();
			fireEvent.click(
				screen.getByRole('button', { name: `${KEYS}.access.accounts` })
			);
			toggle(`${KEYS}.knock`);
			await click(`${KEYS}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith({
				appointment: null,
				link: {
					validityMinutes: null,
					access: 'accounts',
					knock: false
				}
			});
		});
	});

	describe('Termin anlegen in a 1:1 conversation', () => {
		it('needs a date and invites nobody unless asked', async () => {
			open({ variant: 'appointment', allowGuestInvite: true });
			expect(
				screen.queryByRole('switch', { name: `${KEYS}.knock` })
			).toBeNull();
			setField('date', '2026-11-05');
			setTime('start', 9);
			setTime('end', 10);
			await click(`${SLOT}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith({
				appointment: { start: local(5, 9), end: local(5, 10) },
				link: null
			});
		});

		describe('over midnight (Frank, 2026-12-04)', () => {
			const setClock = (name: 'start' | 'end', clock: string) =>
				setField(name, clock);

			it('ends 23:00–00:30 on the next day after one question', async () => {
				open({ variant: 'appointment' });
				setField('date', '2026-11-05');
				setClock('start', '23:00');
				setClock('end', '00:30');
				expect(
					screen.getByTestId(`helper-${SLOT}.end`).textContent
				).toBe('appointmentRange.nextDay');

				await click(`${SLOT}.createAction`);
				expect(onSubmit).not.toHaveBeenCalled();
				expect(
					screen.getByTestId('appointment-next-day-question')
						.textContent
				).toBe('appointmentRange.confirm');

				await click('appointmentRange.confirmYes');
				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: {
							start: new Date(2026, 10, 5, 23, 0),
							end: new Date(2026, 10, 6, 0, 30)
						}
					})
				);
			});

			it('takes an end at midnight without a question', async () => {
				open({ variant: 'appointment' });
				setField('date', '2026-11-05');
				setClock('start', '23:00');
				setClock('end', '00:00');
				expect(screen.queryByTestId(`helper-${SLOT}.end`)).toBeNull();
				await click(`${SLOT}.createAction`);
				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: {
							start: new Date(2026, 10, 5, 23, 0),
							end: new Date(2026, 10, 6, 0, 0)
						}
					})
				);
			});

			it('creates a calendar slot over 12 hours as it is: no fields to change it', async () => {
				open({
					variant: 'appointment',
					known: { slot: true },
					initial: {
						start: new Date(2026, 10, 5, 7, 0),
						end: new Date(2026, 10, 5, 21, 0)
					}
				});
				await click(`${SLOT}.createAction`);
				expect(screen.queryByRole('alert')).toBeNull();
				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: {
							start: new Date(2026, 10, 5, 7, 0),
							end: new Date(2026, 10, 5, 21, 0)
						}
					})
				);
			});

			it.each([
				['over midnight, end later on the clock', 22, 6, 23],
				['over two nights', 10, 7, 11]
			])(
				'keeps a stored range %s when its times are unchanged',
				async (_name, startHour, endDay, endHour) => {
					const start = new Date(2026, 10, 5, startHour, 0);
					const end = new Date(2026, 10, endDay, endHour, 0);
					open({
						variant: 'appointment',
						mode: 'edit',
						initial: { start, end }
					});
					await click(`${SLOT}.moveAction`);
					expect(screen.queryByRole('alert')).toBeNull();
					expect(onSubmit).toHaveBeenCalledWith(
						expect.objectContaining({
							appointment: { start, end }
						})
					);
				}
			);

			it('moves a stored range over two nights to another date with its span', async () => {
				open({
					variant: 'appointment',
					mode: 'edit',
					initial: {
						start: new Date(2026, 10, 5, 10, 0),
						end: new Date(2026, 10, 7, 11, 0)
					}
				});
				setField('date', '2026-11-10');
				await click(`${SLOT}.moveAction`);
				expect(onSubmit).toHaveBeenCalledWith(
					expect.objectContaining({
						appointment: {
							start: new Date(2026, 10, 10, 10, 0),
							end: new Date(2026, 10, 12, 11, 0)
						}
					})
				);
			});

			it('drops the question once answered, so a failed save shows only its error', async () => {
				open({ variant: 'appointment' });
				setField('date', '2026-11-05');
				setClock('start', '23:00');
				setClock('end', '00:30');
				await click(`${SLOT}.createAction`);
				await click('appointmentRange.confirmYes');
				expect(onSubmit).toHaveBeenCalledTimes(1);
				expect(
					screen.queryByTestId('appointment-next-day-question')
				).toBeNull();
			});

			it('refuses 23:30–23:30 as longer than 12 hours', async () => {
				open({ variant: 'appointment' });
				setField('date', '2026-11-05');
				setClock('start', '23:30');
				setClock('end', '23:30');
				await click(`${SLOT}.createAction`);
				expect(onSubmit).not.toHaveBeenCalled();
				expect(screen.getByRole('alert').textContent).toBe(
					`${SLOT}.error.tooLong`
				);
			});
		});

		it('adds the link settings when more people are invited', async () => {
			open({ variant: 'appointment', allowGuestInvite: true });
			toggle(`${KEYS}.inviteOthers`);
			fireEvent.click(
				screen.getByRole('button', { name: `${KEYS}.access.guests` })
			);
			await click(`${SLOT}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					link: {
						validityMinutes: 1440,
						access: 'guests',
						knock: true
					}
				})
			);
		});

		/* ORISO-Admin#1560 (Frank, 2026-11-30): the Träger sets one guest
		   account type per medium; the counsellor no longer chooses. */
		it('shows the one type the Träger allows instead of the choice, and sends it', async () => {
			open({
				linkMedium: 'CHAT',
				guestAccountModesFor: () => ['TEMPORARY']
			});
			expect(
				screen.queryByRole('button', { name: `${KEYS}.access.both` })
			).toBeNull();
			expect(
				screen.getByTestId('guest-account-mode-fixed').textContent
			).toContain('guestAccountMode.option.TEMPORARY');
			await click(`${KEYS}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith({
				appointment: null,
				link: { validityMinutes: null, access: 'guests', knock: true }
			});
		});

		it('keeps the Medium row for a slot from the calendar (review on #2612)', async () => {
			open({
				media: ['CHAT', 'VIDEO'],
				known: { slot: true },
				initial: {
					start: new Date('2099-12-03T10:00'),
					end: new Date('2099-12-03T11:00'),
					withAppointment: true,
					medium: 'VIDEO'
				}
			});
			expect(screen.getByTestId('rows').dataset.rows).toBe('medium');
			fireEvent.change(screen.getByLabelText('medium'), {
				target: { value: 'TEXT' }
			});
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					medium: 'CHAT',
					appointment: {
						start: new Date('2099-12-03T10:00'),
						end: new Date('2099-12-03T11:00')
					}
				})
			);
		});

		it('follows the medium chosen in the Medium row (FE#2597 *1)', async () => {
			const modes = vi.fn((medium: string) =>
				medium === 'VIDEO'
					? ['TEMPORARY' as const]
					: ['PERMANENT' as const]
			);
			open({
				media: ['CHAT', 'VIDEO'],
				initial: { medium: 'VIDEO' },
				linkMedium: 'VIDEO',
				guestAccountModesFor: modes
			});
			expect(
				screen.getByTestId('guest-account-mode-fixed').textContent
			).toContain('guestAccountMode.option.TEMPORARY');

			fireEvent.change(screen.getByLabelText('medium'), {
				target: { value: 'TEXT' }
			});
			expect(modes).toHaveBeenCalledWith('CHAT');
			expect(
				screen.getByTestId('guest-account-mode-fixed').textContent
			).toContain('guestAccountMode.option.PERMANENT');
			await click(`${KEYS}.createAction`);
			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					medium: 'CHAT',
					link: expect.objectContaining({ access: 'accounts' })
				})
			);
		});

		it('follows the Art: each medium has its own allowed type', async () => {
			const modes = vi.fn((medium: string) =>
				medium === 'VIDEO'
					? ['PERMANENT' as const]
					: ['TEMPORARY' as const]
			);
			open({
				variant: 'appointment',
				allowGuestInvite: true,
				withKind: true,
				guestAccountModesFor: modes
			});
			toggle(`${KEYS}.inviteOthers`);
			expect(modes).toHaveBeenCalledWith('VIDEO');
			expect(
				screen.getByTestId('guest-account-mode-fixed').textContent
			).toContain('guestAccountMode.option.PERMANENT');

			modes.mockClear();
			fireEvent.click(
				screen.getByRole('button', { name: 'calendar.kinds.phone' })
			);
			expect(modes).toHaveBeenCalledWith('AUDIO');
			expect(
				screen.getByTestId('guest-account-mode-fixed').textContent
			).toContain('guestAccountMode.option.TEMPORARY');
			await click(`${SLOT}.createAction`);

			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					kind: 'phone',
					link: expect.objectContaining({ access: 'guests' })
				})
			);
		});

		it('saves the shown type when the stored one is no longer allowed', async () => {
			open({
				mode: 'edit',
				linkMedium: 'CHAT',
				initial: { access: 'both' },
				guestAccountModesFor: () => ['TEMPORARY']
			});
			await click(`${KEYS}.saveAction`);

			expect(onSubmit).toHaveBeenCalledWith(
				expect.objectContaining({
					link: expect.objectContaining({ access: 'guests' }),
					changed: expect.objectContaining({ access: true })
				})
			);
		});

		it('offers only the allowed types while several are stored', () => {
			open({
				linkMedium: 'AUDIO',
				guestAccountModesFor: () => ['TEMPORARY', 'PERMANENT']
			});
			expect(
				screen.queryByRole('button', { name: `${KEYS}.access.both` })
			).toBeNull();
			expect(
				screen.getByRole('button', { name: `${KEYS}.access.guests` })
			).toBeTruthy();
			expect(
				screen.getByRole('button', { name: `${KEYS}.access.accounts` })
			).toBeTruthy();
		});

		it('hides the invite section where it is not offered', () => {
			open({ variant: 'appointment' });
			expect(
				screen.queryByRole('switch', { name: `${KEYS}.inviteOthers` })
			).toBeNull();
		});
	});

	it('shows an error from the caller and waits while saving', () => {
		open({ error: 'failed', saving: true });
		expect(screen.getByRole('alert').textContent).toBe('failed');
		expect(
			(
				screen.getByRole('button', {
					name: `${KEYS}.createAction`
				}) as HTMLButtonElement
			).disabled
		).toBe(true);
	});
});
