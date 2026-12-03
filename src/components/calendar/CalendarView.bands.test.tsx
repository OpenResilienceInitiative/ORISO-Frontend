// @vitest-environment oriso-jsdom
/**
 * Colleagues in the time grid fold into "k von n belegt" bands; month and
 * list keep single entries (Frank, prototype v15; review 4575917303 for a
 * colleague whose calendar did not load).
 */
import * as React from 'react';
import { useCalendarController } from '@fullcalendar/react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CalendarEntry, Colleague } from './calendarModel';
import { CalendarView, type CalendarViewProps } from './CalendarView';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key} ${JSON.stringify(options)}` : key,
		i18n: { language: 'de' }
	})
}));

// jsdom lacks what FullCalendar measures with.
if (typeof window.ResizeObserver === 'undefined')
	window.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
if (!HTMLElement.prototype.scrollTo)
	HTMLElement.prototype.scrollTo = () => undefined;
// jsdom has no PointerEvent: a press would carry no position.
if (typeof window.PointerEvent === 'undefined')
	Object.defineProperty(window, 'PointerEvent', {
		configurable: true,
		value: class PointerEvent extends MouseEvent {
			pointerId = 1;
		}
	});
if (!window.matchMedia)
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: () => undefined,
		removeListener: () => undefined,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		dispatchEvent: () => false
	})) as typeof window.matchMedia;

afterEach(cleanup);

const KAYA: Colleague = {
	id: 'kaya',
	displayName: 'A. Kaya',
	agencyName: 'Nord',
	relation: 'sameAgency'
};
const BERG: Colleague = {
	id: 'berg',
	displayName: 'C. Berg',
	agencyName: 'Nord',
	relation: 'sameAgency'
};
const at = (hour: number) => new Date(2026, 10, 16, hour).toISOString();
const appointment = (
	id: string,
	ownerId: string,
	from: number,
	to: number
): CalendarEntry => ({
	id,
	type: 'appointment',
	kind: 'video',
	title: id,
	start: at(from),
	end: at(to),
	ownerId
});
const ENTRIES = [
	appointment('own', 'me', 9, 10),
	appointment('kaya-1', 'kaya', 10, 12),
	appointment('berg-1', 'berg', 11, 13)
];

const Grid = (
	props: Partial<CalendarViewProps> & Pick<CalendarViewProps, 'view'>
) => {
	const controller = useCalendarController();
	return (
		<CalendarView
			controller={controller}
			role="consultant"
			ownerId="me"
			entries={ENTRIES}
			colleagues={{ kaya: KAYA, berg: BERG }}
			bandPeople={[KAYA, BERG]}
			now={new Date(2026, 10, 16, 8)}
			initialDate={new Date(2026, 10, 16)}
			{...props}
		/>
	);
};

const bandLabels = () =>
	Array.from(
		document.querySelectorAll<HTMLElement>('[data-cy="calendar-band"]')
	).map((band) => band.querySelector('.calendarView__bandText')?.textContent);
const shownEntry = (id: string) =>
	document.querySelector(`[data-entry-id="${id}"]`);

describe('CalendarView — colleagues as bands in the time grid', () => {
	it('folds colleague entries into "k von n belegt" and keeps one’s own', async () => {
		render(<Grid view="workWeek" />);
		await waitFor(() => expect(shownEntry('own')).not.toBeNull());
		expect(bandLabels()).toEqual([
			'calendar.bandSome {"busy":1,"total":2}',
			'calendar.bandSome {"busy":2,"total":2}',
			'calendar.bandSome {"busy":1,"total":2}'
		]);
		expect(shownEntry('kaya-1')).toBeNull();
		expect(shownEntry('berg-1')).toBeNull();
		// Darker where everyone shown is busy.
		const all = document.querySelectorAll('.calendarView__band--all');
		expect(all).toHaveLength(1);
	});

	it('shows who is busy in a band, avatar and name like the people chips (Frank *16)', async () => {
		render(<Grid view="workWeek" />);
		await waitFor(() => expect(bandLabels()).toHaveLength(3));
		const people = Array.from(
			document.querySelectorAll<HTMLElement>('[data-cy="calendar-band"]')
		).map((band) =>
			Array.from(
				band.querySelectorAll<HTMLElement>('.calendarView__bandPerson')
			).map((person) => [
				person.querySelector('.calendarView__bandAvatar')?.textContent,
				person.querySelector('.calendarView__bandName')?.textContent
			])
		);
		// Kaya 10–12, Berg 11–13: in the order of the people bar.
		expect(people).toEqual([
			[['AK', 'A. Kaya']],
			[
				['AK', 'A. Kaya'],
				['CB', 'C. Berg']
			],
			[['CB', 'C. Berg']]
		]);
		// The same counsellor circle as the person's chip in the people bar (#2744).
		const avatar = document.querySelector('.calendarView__bandAvatar');
		expect(avatar?.className).toContain('calAvatar--counsellor');
		expect(avatar?.getAttribute('aria-hidden')).toBe('true');
	});

	it('gives the one colleague shown an avatar and no second name', async () => {
		render(
			<Grid
				view="day"
				entries={ENTRIES.filter((e) => e.ownerId !== 'berg')}
				bandPeople={[KAYA]}
			/>
		);
		await waitFor(() => expect(bandLabels()).toHaveLength(1));
		const band = document.querySelector('[data-cy="calendar-band"]')!;
		expect(
			band.querySelector(
				'.calendarView__bandLabel .calendarView__bandAvatar'
			)?.textContent
		).toBe('AK');
		expect(band.querySelectorAll('.calendarView__bandPerson')).toHaveLength(
			0
		);
	});

	it('names the one colleague shown', async () => {
		render(
			<Grid
				view="day"
				entries={ENTRIES.filter((e) => e.ownerId !== 'berg')}
				bandPeople={[KAYA]}
			/>
		);
		await waitFor(() => expect(bandLabels()).toHaveLength(1));
		expect(bandLabels()[0]).toBe('calendar.bandOne {"name":"A. Kaya"}');
	});

	it('hands a click on a band to the page, which opens the card (Frank *16.2)', async () => {
		const onBandOpen = vi.fn();
		render(<Grid view="workWeek" onBandOpen={onBandOpen} />);
		await waitFor(() => expect(bandLabels()).toHaveLength(3));
		const second = document.querySelectorAll<HTMLElement>(
			'[data-cy="calendar-band"]'
		)[1];
		fireEvent.pointerDown(second, { clientX: 5, clientY: 5 });
		fireEvent.click(second, { clientX: 5, clientY: 5 });
		expect(onBandOpen).toHaveBeenCalledTimes(1);
		const [band, el] = onBandOpen.mock.calls[0];
		expect(band.busy).toEqual(['kaya', 'berg']);
		expect(el).toBe(second);
	});

	it('takes no drag over a band for a click on it', async () => {
		const onBandOpen = vi.fn();
		render(<Grid view="workWeek" onBandOpen={onBandOpen} />);
		await waitFor(() => expect(bandLabels()).toHaveLength(3));
		const first = document.querySelector<HTMLElement>(
			'[data-cy="calendar-band"]'
		)!;
		fireEvent.pointerDown(first, { clientX: 5, clientY: 5 });
		fireEvent.click(first, { clientX: 5, clientY: 60 });
		expect(onBandOpen).not.toHaveBeenCalled();
	});

	it('marks the band the card is about', async () => {
		const { rerender } = render(<Grid view="workWeek" />);
		await waitFor(() => expect(bandLabels()).toHaveLength(3));
		const selected = () =>
			Array.from(
				document.querySelectorAll<HTMLElement>(
					'[data-cy="calendar-band"]'
				)
			).map((band) => band.dataset.selected === 'true');
		expect(selected()).toEqual([false, false, false]);
		rerender(
			<Grid
				view="workWeek"
				selectedBand={{
					start: new Date(2026, 10, 16, 11),
					end: new Date(2026, 10, 16, 12),
					busy: ['kaya', 'berg']
				}}
			/>
		);
		await waitFor(() => expect(selected()).toEqual([false, true, false]));
	});

	it('tells who is busy and who is free on hover', async () => {
		render(<Grid view="workWeek" />);
		await waitFor(() => expect(bandLabels()).toHaveLength(3));
		const first = document.querySelector(
			'[data-cy="calendar-band"]'
		) as HTMLElement;
		act(() => {
			fireEvent.mouseOver(first);
		});
		const peek = await screen.findByText(/calendar\.bandBusy/);
		expect(peek.textContent).toContain('A. Kaya');
		expect(screen.getByText(/calendar\.bandFree/).textContent).toContain(
			'C. Berg'
		);
	});

	it('never darkens a band while a shown calendar did not load', async () => {
		render(
			<Grid
				view="workWeek"
				entries={ENTRIES.filter((e) => e.ownerId !== 'berg')}
				bandPeople={[KAYA]}
				unavailable={[BERG]}
			/>
		);
		await waitFor(() => expect(bandLabels()).toHaveLength(1));
		expect(document.querySelector('.calendarView__band--all')).toBeNull();
	});

	it('says on hover whose calendar is still loading, and never darkens meanwhile (review 4576313280)', async () => {
		render(
			<Grid
				view="workWeek"
				entries={ENTRIES.filter((e) => e.ownerId !== 'berg')}
				bandPeople={[KAYA]}
				loading={[BERG]}
			/>
		);
		await waitFor(() => expect(bandLabels()).toHaveLength(1));
		expect(document.querySelector('.calendarView__band--all')).toBeNull();
		act(() => {
			fireEvent.mouseOver(
				document.querySelector(
					'[data-cy="calendar-band"]'
				) as HTMLElement
			);
		});
		const peek = await screen.findByText(/calendar\.bandLoading/);
		expect(peek.textContent).toContain('C. Berg');
		expect(screen.queryByText(/calendar\.bandUnknown/)).toBeNull();
	});

	it('never names a colleague free who has an all-day entry there (reviews 4576346789, 4576368849)', async () => {
		const away: CalendarEntry = {
			id: 'berg-day',
			type: 'blocker',
			start: new Date(2026, 10, 16).toISOString(),
			end: new Date(2026, 10, 17).toISOString(),
			allDay: true,
			ownerId: 'berg'
		};
		render(<Grid view="day" entries={[ENTRIES[0], ENTRIES[1], away]} />);
		// Berg is busy all day; with Kaya's appointment both are.
		await waitFor(() =>
			expect(bandLabels()).toEqual([
				'calendar.bandSome {"busy":1,"total":2}',
				'calendar.bandSome {"busy":2,"total":2}',
				'calendar.bandSome {"busy":1,"total":2}'
			])
		);
		act(() => {
			fireEvent.mouseOver(
				document.querySelectorAll<HTMLElement>(
					'[data-cy="calendar-band"]'
				)[1]
			);
		});
		const busy = await screen.findByText(/calendar\.bandBusy/);
		expect(busy.textContent).toContain('A. Kaya');
		expect(busy.textContent).toContain('C. Berg');
		expect(screen.queryByText(/calendar\.bandFree/)).toBeNull();
	});

	it('counts a colleague busy whose blocker the kind filter hides (review 4576423989)', async () => {
		const blocker: CalendarEntry = {
			id: 'berg-block',
			type: 'blocker',
			start: at(10),
			end: at(12),
			ownerId: 'berg'
		};
		// Blockers hidden: the display gets no blocker, the bands still do.
		render(
			<Grid
				view="day"
				entries={[ENTRIES[0], ENTRIES[1]]}
				busyEntries={[ENTRIES[0], ENTRIES[1], blocker]}
			/>
		);
		await waitFor(() => expect(bandLabels()).toHaveLength(1));
		expect(bandLabels()[0]).toBe('calendar.bandSome {"busy":2,"total":2}');
		expect(
			document.querySelectorAll('.calendarView__band--all')
		).toHaveLength(1);
		expect(shownEntry('berg-block')).toBeNull();
		act(() => {
			fireEvent.mouseOver(
				document.querySelector(
					'[data-cy="calendar-band"]'
				) as HTMLElement
			);
		});
		const peek = await screen.findByText(/calendar\.bandBusy/);
		expect(peek.textContent).toContain('A. Kaya');
		expect(peek.textContent).toContain('C. Berg');
		expect(screen.queryByText(/calendar\.bandFree/)).toBeNull();
	});

	it('keeps single colleague entries in month and list', async () => {
		render(<Grid view="month" />);
		await waitFor(() => expect(shownEntry('kaya-1')).not.toBeNull());
		expect(bandLabels()).toEqual([]);
	});
});

describe('CalendarView — grips only where own hours are kept (review 4577586484)', () => {
	const WEEKDAYS = {
		hours: [1, 2, 3, 4, 5].map((weekday) => ({
			weekday,
			start: '08:00',
			end: '16:00'
		}))
	};
	const gripDates = () =>
		Array.from(document.querySelectorAll<HTMLElement>('[data-grip]')).map(
			(el) => el.dataset.grip?.slice(0, 10)
		);

	it('draws grips on this week', async () => {
		render(
			<Grid
				view="workWeek"
				workingPlan={WEEKDAYS}
				onEdgeChange={vi.fn()}
			/>
		);
		await waitFor(() => expect(gripDates().length).toBeGreaterThan(0));
	});

	it('draws none more than 400 days ahead, and stops at the last kept date', async () => {
		// 400 days after 16 Nov 2026 is Tuesday 21 Dec 2027.
		render(
			<Grid
				view="workWeek"
				workingPlan={WEEKDAYS}
				onEdgeChange={vi.fn()}
				initialDate={new Date(2027, 11, 20)}
			/>
		);
		await waitFor(() => expect(gripDates().length).toBeGreaterThan(0));
		expect(new Set(gripDates())).toEqual(
			new Set(['2027-12-20', '2027-12-21'])
		);
	});
});
