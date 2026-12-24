// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { WorkingHoursDialog } from './WorkingHoursDialog';
import type { WorkingHours } from './calendarWorkingHours';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

afterEach(cleanup);

const open = (
	hours: WorkingHours,
	onSave: React.ComponentProps<typeof WorkingHoursDialog>['onSave'] = vi.fn()
) =>
	render(
		<WorkingHoursDialog
			open
			hours={hours}
			now={new Date(2026, 10, 16, 9)}
			onSave={onSave}
			onClose={() => undefined}
		/>
	);

const save = () => screen.getByTestId('calendar-working-hours-save');

// The 24-hour field takes a typed time when it loses focus.
const type = (field: Element, value: string) => {
	fireEvent.change(field, { target: { value } });
	fireEvent.blur(field);
};

describe('WorkingHoursDialog — the window limit (review 4575297370)', () => {
	// 14 windows already: three on Monday and Tuesday, two on Wednesday to
	// Saturday, Sunday off.
	const FULL: WorkingHours = [
		...[1, 2].flatMap((weekday) => [
			{ weekday, start: '08:00', end: '10:00' },
			{ weekday, start: '11:00', end: '13:00' },
			{ weekday, start: '14:00', end: '16:00' }
		]),
		...[3, 4, 5, 6].flatMap((weekday) => [
			{ weekday, start: '08:00', end: '12:00' },
			{ weekday, start: '13:00', end: '16:00' }
		])
	];

	it('refuses another day before the dialog closes, and says why', () => {
		const onSave = vi.fn();
		open(FULL, onSave);
		expect(save().hasAttribute('disabled')).toBe(false);
		fireEvent.click(screen.getByRole('switch', { name: 'Sonntag' }));
		expect(save().hasAttribute('disabled')).toBe(true);
		expect(
			screen
				.getAllByRole('alert')
				.some(
					(el) => el.textContent === 'calendar.workingHours.tooMany'
				)
		).toBe(true);
		fireEvent.click(save());
		expect(onSave).not.toHaveBeenCalled();
	});
});

describe('WorkingHoursDialog — a pause per weekday (Frank, prototype v15)', () => {
	const WEEK: WorkingHours = [1, 2, 3, 4, 5].flatMap((weekday) => [
		{ weekday, start: '08:00', end: '12:00' },
		{ weekday, start: '13:00', end: '18:00' }
	]);
	const pauseOf = (weekday: number) =>
		document.querySelector<HTMLElement>(
			`[data-cy="calendar-hours-pause-${weekday}"]`
		)!;
	const times = (weekday: number) =>
		pauseOf(weekday).querySelectorAll<HTMLInputElement>(
			'input[type="text"]'
		);

	it("gives each day its own pause and saves it as that day's gap", () => {
		const onSave = vi.fn();
		open(WEEK, onSave);
		// Tuesday later, Wednesday without one.
		type(times(2)[0], '12:30');
		type(times(2)[1], '13:30');
		fireEvent.click(
			pauseOf(3).querySelector('input[type="checkbox"]') as HTMLElement
		);
		fireEvent.click(save());
		const [[hours]] = onSave.mock.calls;
		const on = (weekday: number) =>
			hours
				.filter((w: { weekday: number }) => w.weekday === weekday)
				.map(
					(w: { start: string; end: string }) => `${w.start}–${w.end}`
				);
		expect(on(1)).toEqual(['08:00–12:00', '13:00–18:00']);
		expect(on(2)).toEqual(['08:00–12:30', '13:30–18:00']);
		expect(on(3)).toEqual(['08:00–18:00']);
	});

	it('refuses a pause outside the working time', () => {
		open(WEEK);
		type(times(4)[0], '07:00');
		expect(save().hasAttribute('disabled')).toBe(true);
		expect(
			screen
				.getAllByRole('alert')
				.some(
					(el) =>
						el.textContent === 'calendar.workingHours.breakInvalid'
				)
		).toBe(true);
	});

	it('has no pause to set on a day off', () => {
		open(WEEK);
		expect(
			(
				pauseOf(6).querySelector(
					'input[type="checkbox"]'
				) as HTMLInputElement
			).disabled
		).toBe(true);
	});
});

describe('WorkingHoursDialog — "Vom Montag übernehmen" (prototype v17)', () => {
	const copy = () =>
		document.querySelector<HTMLButtonElement>(
			'[data-cy="calendar-hours-copy-monday"]'
		)!;
	const timesOf = (weekday: number) =>
		Array.from(
			document.querySelectorAll<HTMLInputElement>(
				`[data-cy="calendar-hours-${weekday}"] input[type="text"], [data-cy="calendar-hours-pause-${weekday}"] input[type="text"]`
			)
		).map((input) => input.value);

	it("puts Monday's times and pause on every working day, not on days off", () => {
		const onSave = vi.fn();
		open(
			[
				{ weekday: 1, start: '09:00', end: '12:30' },
				{ weekday: 1, start: '13:30', end: '17:00' },
				{ weekday: 2, start: '08:00', end: '18:00' },
				{ weekday: 4, start: '10:00', end: '14:00' }
			],
			onSave
		);
		expect(copy().textContent).toBe('calendar.workingHours.copyMonday');
		fireEvent.click(copy());
		expect(timesOf(2)).toEqual(timesOf(1));
		expect(timesOf(4)).toEqual(timesOf(1));
		fireEvent.click(save());
		const [[hours]] = onSave.mock.calls;
		expect(
			hours.filter((w: { weekday: number }) => w.weekday === 4)
		).toEqual([
			{ weekday: 4, start: '09:00', end: '12:30' },
			{ weekday: 4, start: '13:30', end: '17:00' }
		]);
		// Wednesday stays off.
		expect(hours.some((w: { weekday: number }) => w.weekday === 3)).toBe(
			false
		);
	});

	it('rests while Monday is off', () => {
		open([{ weekday: 2, start: '08:00', end: '18:00' }]);
		expect(copy().disabled).toBe(true);
	});
});
