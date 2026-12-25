// @vitest-environment oriso-jsdom
/**
 * Phone and tablet (Frank, prototype v15): both use the phone layout. The
 * search sits at the very top, the working hours live in ⋮, there is no
 * "Als Nächstes", and the bottom sheet only appears while requests are
 * open. The tablet keeps the work week, the phone keeps three days.
 */
import * as React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarPage, type CalendarPageProps } from './CalendarPage';
import type { CalendarEntry } from './calendarModel';
import type { MoveProposal } from './calendarActions';
import type { WorkingHours } from './calendarWorkingHours';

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

afterEach(() => {
	cleanup();
	localStorage.clear();
});

const NOW = new Date(2026, 10, 16, 9, 0);
const OWN: CalendarEntry = {
	id: 'a1',
	type: 'appointment',
	kind: 'video',
	title: 'mutige_eule',
	sessionId: 4402,
	start: new Date(2026, 10, 16, 11, 0).toISOString(),
	end: new Date(2026, 10, 16, 12, 0).toISOString(),
	ownerId: 'me'
};
const KAYA: CalendarEntry = {
	id: 'k1',
	type: 'appointment',
	kind: 'phone',
	title: 'graue_gans',
	start: new Date(2026, 10, 17, 10, 0).toISOString(),
	end: new Date(2026, 10, 17, 11, 0).toISOString(),
	ownerId: 'kaya'
};
const REQUEST: MoveProposal = {
	id: 'p1',
	entryId: 'k1',
	start: new Date(2026, 10, 17, 14, 0).toISOString(),
	end: new Date(2026, 10, 17, 15, 0).toISOString()
};
const HOURS: WorkingHours = [
	{ weekday: 1, start: '08:00', end: '17:00' },
	{ weekday: 2, start: '08:00', end: '17:00' }
];

const page = (props: Partial<CalendarPageProps> = {}) => {
	const all: CalendarPageProps = {
		role: 'consultant',
		ownerId: 'me',
		now: NOW,
		entries: [OWN, KAYA],
		colleagues: [{ id: 'kaya', displayName: 'A. Kaya' }],
		initialShownColleagues: ['kaya'],
		workingHours: HOURS,
		workingHoursLoaded: true,
		onCreate: () => true,
		onSaveWorkingHours: () => true,
		onProposeMove: () => undefined,
		compact: true,
		...props
	} as CalendarPageProps;
	return render(<CalendarPage {...all} />);
};

const stage = () => document.querySelector<HTMLElement>('.calendarStage')!;
const viewButton = () =>
	document.querySelector<HTMLElement>('[data-cy="calendar-view-menu"]')!;
const cy = (id: string) =>
	document.querySelector<HTMLElement>(`[data-cy="${id}"]`);

/** FE#2744 *6: "Suche" opens the full-screen search; type into it. */
const searchFor = (value: string) => {
	fireEvent.click(cy('calendar-search-open')!);
	const search = cy('calendar-phone-search')!;
	fireEvent.change(within(search).getByRole('searchbox'), {
		target: { value }
	});
	return search;
};

describe('CalendarPage — phone and tablet', () => {
	it("pages the phone's three days with ‹ › on the day heads and a swipe, not from the date row (Frank, 2 Dec 2026, FE#2744 *6)", () => {
		const onRangeChange = vi.fn();
		page({ phone: true, initialView: 'threeDays', onRangeChange });
		expect(cy('calendar-previous')).toBeNull();
		expect(cy('calendar-next')).toBeNull();
		const startOf = () =>
			(onRangeChange.mock.calls.at(-1) as [Date, Date])[0].getTime();
		const first = startOf();
		fireEvent.click(cy('calendar-grid-next')!);
		const next = startOf();
		expect(next).toBeGreaterThan(first);
		// A quick stroke to the right goes back.
		const grid = document.querySelector<HTMLElement>(
			'.calendarStage__grid'
		)!;
		fireEvent.touchStart(grid, {
			touches: [{ clientX: 60, clientY: 300 }]
		});
		fireEvent.touchEnd(grid, {
			changedTouches: [{ clientX: 220, clientY: 310 }]
		});
		expect(startOf()).toBe(first);
		// Mostly downwards is a scroll, not a page.
		fireEvent.touchStart(grid, {
			touches: [{ clientX: 60, clientY: 100 }]
		});
		fireEvent.touchEnd(grid, {
			changedTouches: [{ clientX: 140, clientY: 400 }]
		});
		expect(startOf()).toBe(first);
	});

	it('keeps ‹ › in the date row on the tablet and in the list (FE#2744 *6)', () => {
		page({ phone: false, initialView: 'threeDays' });
		expect(cy('calendar-previous')).not.toBeNull();
		expect(cy('calendar-grid-next')).toBeNull();
	});

	it('keeps the top to three rows: title with search, "+ Neu" and ⋮; dates; kinds with "Was anzeigen" (FE#2744 *6)', () => {
		page({ phone: false });
		const top = cy('calendar-top')!;
		const bar = top.querySelector<HTMLElement>('.calendarStage__bar')!;
		const cys = [...bar.querySelectorAll('[data-cy]')].map((el) =>
			el.getAttribute('data-cy')
		);
		expect(cys).toEqual([
			'calendar-who',
			'calendar-search-open',
			'calendar-create',
			'calendar-settings'
		]);
		expect(
			top.querySelector(
				'.calendarStage__dateRow [data-cy="calendar-today"]'
			)
		).not.toBeNull();
		expect(
			top.querySelector(
				'.calendarStage__kinds [data-cy="calendar-kinds-button"]'
			)
		).not.toBeNull();
		// One "+ Neu" (Frank, 2 Dec 2026).
		expect(
			stage().querySelectorAll('[data-cy="calendar-create"]')
		).toHaveLength(1);
	});

	it('keeps the people bar while a colleague is shown, outside what folds (Frank, 2 Dec 2026)', () => {
		page({ phone: false });
		const people = cy('calendar-people-bar')!;
		expect(people.parentElement).toBe(cy('calendar-top'));
		expect(people.closest('.calendarStage__fold')).toBeNull();
		cleanup();
		page({ phone: false, initialShownColleagues: [] });
		expect(cy('calendar-people-bar')).toBeNull();
	});

	it('shows the kinds as text pills on the phone (FE#2744 *6)', () => {
		page({ phone: false });
		const kinds = stage().querySelector('.calendarStage__kinds')!;
		expect(kinds.textContent).toContain('calendar.kinds.video');
	});

	it('folds the dates while the list scrolls down by hand, and back up (FE#2744 *6)', () => {
		page({ phone: false });
		const top = cy('calendar-top')!;
		const grid = stage().querySelector<HTMLElement>(
			'.calendarStage__grid'
		)!;
		const scroller = document.createElement('div');
		grid.appendChild(scroller);
		const scrollTo = (y: number) => {
			scroller.scrollTop = y;
			fireEvent.scroll(scroller);
		};
		let clock = 10_000;
		const now = vi.spyOn(Date, 'now').mockImplementation(() => clock);
		const later = () => {
			clock += 1000;
		};
		// The grid's own jump to 08:00 folds nothing.
		scrollTo(120);
		expect(top.classList).not.toContain('calendarStage__top--folded');
		fireEvent.wheel(scroller);
		scrollTo(240);
		expect(top.classList).toContain('calendarStage__top--folded');
		// Folding makes the grid taller and its scroll position jumps back:
		// that is not the user, the dates stay folded (Frank, 2 Dec 2026).
		scrollTo(200);
		expect(top.classList).toContain('calendarStage__top--folded');
		later();
		scrollTo(60);
		expect(top.classList).not.toContain('calendarStage__top--folded');
		later();
		scrollTo(200);
		later();
		scrollTo(0);
		expect(top.classList).not.toContain('calendarStage__top--folded');
		now.mockRestore();
	});

	it('opens the full-screen search and closes it with Escape (FE#2744 *6)', () => {
		page({ phone: false });
		const search = searchFor('');
		expect(search.tagName).toBe('DIALOG');
		expect(search.getAttribute('aria-modal')).toBe('true');
		fireEvent.keyDown(within(search).getByRole('searchbox'), {
			key: 'Escape'
		});
		expect(cy('calendar-phone-search')).toBeNull();
	});

	it('finds an entry from the full-screen search and moves the calendar there (prototype v17, FE#2744 *6)', () => {
		const later: CalendarEntry = {
			...OWN,
			id: 'a2',
			title: 'stille_robbe',
			start: new Date(2026, 11, 3, 15, 0).toISOString(),
			end: new Date(2026, 11, 3, 16, 0).toISOString()
		};
		const onRangeChange = vi.fn();
		page({
			phone: false,
			entries: [OWN, KAYA, later],
			initialView: 'month',
			onRangeChange
		});
		fireEvent.click(
			within(searchFor('robbe')).getByRole('button', {
				name: /stille_robbe/
			})
		);
		// The days with times, standing on that day; no action menu, and
		// the results close.
		expect(viewButton().textContent).toContain('calendar.views.workWeek');
		const [start, end] = onRangeChange.mock.calls.at(-1) as [Date, Date];
		const day = new Date(later.start).getTime();
		expect(start.getTime()).toBeLessThanOrEqual(day);
		expect(end.getTime()).toBeGreaterThan(day);
		expect(cy('calendar-menu-entry')).toBeNull();
		expect(cy('calendar-phone-search')).toBeNull();
	});

	it.each(['month', 'workWeek'] as const)(
		'opens the whole week for a weekend entry found from %s (review 4589150187)',
		(initialView) => {
			// Saturday, 5 December 2026: the work week hides it.
			const saturday: CalendarEntry = {
				...OWN,
				id: 'a3',
				title: 'stille_robbe',
				start: new Date(2026, 11, 5, 15, 0).toISOString(),
				end: new Date(2026, 11, 5, 16, 0).toISOString()
			};
			const onRangeChange = vi.fn();
			page({
				phone: false,
				entries: [OWN, KAYA, saturday],
				initialView,
				onRangeChange
			});
			fireEvent.click(
				within(searchFor('robbe')).getByRole('button', {
					name: /stille_robbe/
				})
			);
			expect(viewButton().textContent).toContain('calendar.views.week');
			expect(viewButton().textContent).not.toContain(
				'calendar.views.workWeek'
			);
			const [start, end] = onRangeChange.mock.calls.at(-1) as [
				Date,
				Date
			];
			const day = new Date(saturday.start).getTime();
			expect(start.getTime()).toBeLessThanOrEqual(day);
			expect(end.getTime()).toBeGreaterThan(day);
		}
	);

	it('shows no "Als Nächstes", no hours line and no sheet without open requests', () => {
		page({ phone: false });
		expect(cy('calendar-upcoming')).toBeNull();
		expect(cy('calendar-working-hours')).toBeNull();
		expect(cy('calendar-sheet')).toBeNull();
		expect(
			screen
				.getByTestId('calendar-page')
				.classList.contains('calendarPage--sheet')
		).toBe(false);
	});

	it('brings the sheet up for open requests, with only them and quick entry', () => {
		page({ phone: false, proposals: [REQUEST] });
		const sheet = cy('calendar-sheet')!;
		expect(sheet).not.toBeNull();
		expect(
			sheet.querySelector('[data-cy="calendar-request-p1"]')
		).not.toBeNull();
		expect(
			sheet.querySelector('[data-cy="calendar-quick-toggle"]')
		).not.toBeNull();
		expect(sheet.querySelector('[data-cy="calendar-upcoming"]')).toBeNull();
		expect(
			sheet.querySelector('[data-cy="calendar-working-hours"]')
		).toBeNull();
		expect(sheet.querySelector('.calendarSide__search')).toBeNull();
		expect(
			screen
				.getByTestId('calendar-page')
				.classList.contains('calendarPage--sheet')
		).toBe(true);
	});

	it('keeps the working hours in ⋮ as "Arbeitszeit festlegen", with the hours', () => {
		page({ phone: false });
		fireEvent.click(cy('calendar-settings')!);
		const item = cy('calendar-settings-working-hours')!;
		expect(item.textContent).toContain('calendar.workingHours.title');
		expect(item.textContent).not.toContain('calendar.workingHours.none');
	});

	it('keeps the work week on the tablet', () => {
		page({ phone: false, initialView: 'workWeek' });
		expect(viewButton().textContent).toContain('calendar.views.workWeek');
		fireEvent.click(viewButton());
		const menu = cy('calendar-menu-view')!;
		expect(within(menu).getByText('calendar.views.workWeek')).toBeTruthy();
		expect(within(menu).getByText('calendar.views.week')).toBeTruthy();
	});

	it('keeps three days on the phone: five or seven days become three, and back', () => {
		const { rerender } = page({ phone: false, initialView: 'workWeek' });
		const props = (phone: boolean) =>
			({
				role: 'consultant',
				ownerId: 'me',
				now: NOW,
				entries: [OWN, KAYA],
				compact: true,
				phone,
				initialView: 'workWeek'
			}) as CalendarPageProps;
		rerender(<CalendarPage {...props(true)} />);
		expect(viewButton().textContent).toContain('calendar.views.threeDays');
		rerender(<CalendarPage {...props(false)} />);
		expect(viewButton().textContent).toContain('calendar.views.workWeek');
	});

	it('opens the phone on the list (*19), without five- or seven-day views', () => {
		page();
		expect(viewButton().textContent).toContain('calendar.views.list');
		fireEvent.click(viewButton());
		const menu = cy('calendar-menu-view')!;
		expect(within(menu).queryByText('calendar.views.workWeek')).toBeNull();
		expect(within(menu).getByText('calendar.views.threeDays')).toBeTruthy();
	});
});
