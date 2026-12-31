// @vitest-environment oriso-jsdom
/**
 * UserService#1845 on a wide screen: "Neu" → "Gruppentermin" picks two or
 * more advice seekers, then the group dialog creates one appointment for
 * all of them.
 */
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarPage } from './CalendarPage';
import { GroupAppointmentDialog } from './GroupAppointmentDialog';
import { choosePerson } from '../form/personSelectTestUtils';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));
if (typeof window.ResizeObserver === 'undefined')
	window.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
if (!HTMLElement.prototype.scrollTo)
	HTMLElement.prototype.scrollTo = () => undefined;
afterEach(cleanup);

const NOW = new Date(2026, 10, 16, 9, 50);
const CONVERSATIONS = [
	{ sessionId: 7, username: 'mutige_eule' },
	{ sessionId: 8, username: 'ruhiges_yak' },
	{ sessionId: 9, username: 'stiller_fuchs' }
];

const page = (props: Partial<React.ComponentProps<typeof CalendarPage>>) =>
	render(
		<CalendarPage
			role="consultant"
			ownerId="me"
			now={NOW}
			entries={[]}
			conversations={CONVERSATIONS}
			initialView="week"
			onCreate={() => Promise.resolve()}
			{...props}
		/>
	);

const openNew = () =>
	fireEvent.click(
		document.querySelector('[data-cy="calendar-create"]') as HTMLElement
	);
const groupChoice = () =>
	screen.queryByRole('radio', { name: 'calendar.groupAppointment.label' });

describe('CalendarPage — group appointment from "Neuer Eintrag" (UserService#1845)', () => {
	it('picks two advice seekers and creates one appointment with both conversations', async () => {
		const onCreateGroupAppointment = vi.fn(() => Promise.resolve());
		page({ onCreateGroupAppointment });
		openNew();
		fireEvent.click(groupChoice()!);
		// One is not a group.
		choosePerson('calendar.dialog.withConversation', 'mutige_eule');
		fireEvent.click(screen.getByTestId('calendar-group-pick-next'));
		expect(
			screen.getByText('calendar.groupAppointment.pickError')
		).toBeTruthy();
		choosePerson('calendar.groupAppointment.addPerson', 'ruhiges_yak');
		fireEvent.click(screen.getByTestId('calendar-group-pick-next'));

		expect(screen.queryByTestId('calendar-group-pick-dialog')).toBeNull();
		expect(
			screen.getByTestId('calendar-group-appointment-dialog')
		).toBeTruthy();
		fireEvent.click(screen.getByTestId('calendar-group-appointment-save'));
		await waitFor(() =>
			expect(onCreateGroupAppointment).toHaveBeenCalledWith(
				expect.objectContaining({
					sessionIds: [7, 8],
					// Opened from "Neu" without a slot: tomorrow at 10.
					start: new Date(2026, 10, 17, 10),
					end: new Date(2026, 10, 17, 11)
				})
			)
		);
	});

	it('asks which case gets the invitation when someone has two, and books that one', async () => {
		const onCreateGroupAppointment = vi.fn(() => Promise.resolve());
		page({
			onCreateGroupAppointment,
			conversations: [
				{ sessionId: 10, username: 'ruhiges_yak', detail: 'Family' },
				{ sessionId: 7, username: 'mutige_eule' },
				{ sessionId: 8, username: 'ruhiges_yak', detail: 'Debt' }
			]
		});
		openNew();
		fireEvent.click(groupChoice()!);
		choosePerson('calendar.dialog.withConversation', 'ruhiges_yak');
		choosePerson('calendar.groupAppointment.addPerson', 'mutige_eule');
		fireEvent.click(screen.getByTestId('calendar-group-pick-next'));

		const save = screen.getByTestId('calendar-group-appointment-save');
		// No case is taken by the order the conversations came in.
		expect(save).toHaveProperty('disabled', true);
		fireEvent.click(save);
		expect(onCreateGroupAppointment).not.toHaveBeenCalled();
		// One question, for the person with two cases only.
		const choice = screen.getAllByRole('combobox', {
			name: /calendar\.groupAppointment\.caseLabel/
		});
		expect(choice).toHaveLength(1);
		fireEvent.mouseDown(choice[0]);
		fireEvent.click(screen.getByRole('option', { name: 'Family' }));
		expect(save).toHaveProperty('disabled', false);
		fireEvent.click(save);
		await waitFor(() =>
			expect(onCreateGroupAppointment).toHaveBeenCalledWith(
				expect.objectContaining({ sessionIds: [10, 7] })
			)
		);
	});

	it('offers the choice only where one can be created', () => {
		page({});
		openNew();
		expect(groupChoice()).toBeNull();
	});

	it.each(['video', 'phone', 'chat'] as const)(
		'requires an explicit choice to convert an existing %s appointment to onsite',
		(kind) => {
			const onSave = vi.fn();
			const props: React.ComponentProps<typeof GroupAppointmentDialog> = {
				participants: [
					{ name: 'mutige_eule', cases: [{ sessionId: 7 }] },
					{ name: 'ruhiges_yak', cases: [{ sessionId: 8 }] }
				],
				initial: {
					start: new Date(2026, 10, 18, 14),
					end: new Date(2026, 10, 18, 15),
					kind
				},
				entries: [],
				now: NOW,
				ownerId: 'me',
				digital: true,
				onSave,
				onClose: vi.fn()
			};
			const { rerender } = render(<GroupAppointmentDialog {...props} />);
			const save = screen.getByTestId(
				'calendar-group-appointment-save'
			) as HTMLButtonElement;
			expect(save.disabled).toBe(false);
			rerender(<GroupAppointmentDialog {...props} digital={false} />);
			expect(save.disabled).toBe(true);
			fireEvent.click(save);
			expect(onSave).not.toHaveBeenCalled();
			rerender(<GroupAppointmentDialog {...props} />);
			expect(
				screen
					.getByRole('button', { name: 'calendar.kinds.' + kind })
					.getAttribute('aria-pressed')
			).toBe('true');
			rerender(<GroupAppointmentDialog {...props} digital={false} />);
			fireEvent.click(
				screen.getByRole('button', { name: 'calendar.kinds.onsite' })
			);
			fireEvent.click(save);
			expect(onSave).toHaveBeenCalledWith(
				expect.objectContaining({ kind: 'onsite' })
			);
		}
	);

	it('keeps the original instants on a kind-only edit across midnight', () => {
		const onSave = vi.fn();
		const start = new Date(2026, 10, 18, 23, 45, 37, 456);
		const end = new Date(2026, 10, 19, 0, 15, 21, 789);
		render(
			<GroupAppointmentDialog
				participants={[
					{ name: 'a', cases: [{ sessionId: 1 }] },
					{ name: 'b', cases: [{ sessionId: 2 }] }
				]}
				initial={{ start, end, kind: 'video' }}
				entries={[]}
				ownerId="me"
				now={NOW}
				digital
				onSave={onSave}
				onClose={vi.fn()}
			/>
		);
		fireEvent.click(
			screen.getByRole('button', { name: 'calendar.kinds.chat' })
		);
		fireEvent.click(screen.getByTestId('calendar-group-appointment-save'));
		expect(onSave).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'chat', start, end })
		);
	});

	it('takes over the time chosen in "Neuer Eintrag"', () => {
		const onSave = vi.fn();
		render(
			<GroupAppointmentDialog
				participants={[
					{ name: 'mutige_eule', cases: [{ sessionId: 7 }] },
					{ name: 'ruhiges_yak', cases: [{ sessionId: 8 }] }
				]}
				slot={{
					start: new Date(2026, 10, 18, 14),
					end: new Date(2026, 10, 18, 15, 30),
					kind: 'video'
				}}
				digital={false}
				entries={[]}
				ownerId="me"
				now={NOW}
				onSave={onSave}
				onClose={vi.fn()}
			/>
		);
		fireEvent.click(screen.getByTestId('calendar-group-appointment-save'));
		// Digital ones are not allowed: the slot's video becomes on site.
		expect(onSave).toHaveBeenCalledWith({
			sessionIds: [7, 8],
			start: new Date(2026, 10, 18, 14),
			end: new Date(2026, 10, 18, 15, 30),
			kind: 'onsite'
		});
	});
});
