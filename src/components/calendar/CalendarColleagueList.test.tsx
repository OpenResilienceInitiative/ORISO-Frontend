// @vitest-environment oriso-jsdom
/**
 * FE#2597 *34 part 3: a colleague's column in the list — the days of the
 * range that have entries, each entry with its time, a row opens it.
 */
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarColleagueList, listDays } from './CalendarColleagueList';
import type { CalendarEntry, Colleague } from './calendarModel';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: { name?: string }) =>
			options?.name ? `${key}:${options.name}` : key,
		i18n: { language: 'de' }
	})
}));

afterEach(cleanup);

const KAYA: Colleague = {
	id: 'kaya',
	displayName: 'A. Kaya',
	agencyName: 'Beratungsstelle Nord',
	agencyShort: 'BS-N'
};
const at = (day: number, hour: number) =>
	new Date(2026, 10, 16 + day, hour, 0).toISOString();
const entry = (
	id: string,
	day: number,
	hour: number,
	more: Partial<CalendarEntry> = {}
): CalendarEntry => ({
	id,
	type: 'appointment',
	kind: 'video',
	ownerId: 'kaya',
	start: at(day, hour),
	end: at(day, hour + 1),
	...more
});
const START = new Date(2026, 10, 16);
const END = new Date(2026, 10, 30);

describe('listDays', () => {
	it('keeps only days with entries, sorted, all-day first', () => {
		const days = listDays(
			[
				entry('late', 0, 15),
				entry('early', 0, 9),
				entry('away', 2, 0, {
					type: 'absence',
					allDay: true,
					start: new Date(2026, 10, 18).toISOString(),
					end: new Date(2026, 10, 20).toISOString()
				})
			],
			START,
			END
		);
		expect(days.map(({ day }) => day.getDate())).toEqual([16, 18, 19]);
		expect(days[0].entries.map((e) => e.id)).toEqual(['early', 'late']);
		expect(days[2].entries.map((e) => e.id)).toEqual(['away']);
	});

	it('shows an entry across midnight on both days, one ending at midnight on one (review on #2624)', () => {
		const days = listDays(
			[
				entry('late', 0, 23, { end: at(1, 1) }),
				entry('midnight', 2, 23, { end: at(3, 0) })
			],
			START,
			END
		);
		expect(
			days.map(({ day, entries }) => [
				day.getDate(),
				entries.map((e) => e.id)
			])
		).toEqual([
			[16, ['late']],
			[17, ['late']],
			[18, ['midnight']]
		]);
	});

	it('leaves out entries outside the range', () => {
		expect(listDays([entry('before', -1, 9)], START, END)).toEqual([]);
	});

	it('counts calendar days across the change from summer time', () => {
		const days = listDays(
			[
				{
					...entry('sunday', 0, 9),
					start: new Date(2026, 9, 25, 9).toISOString(),
					end: new Date(2026, 9, 25, 10).toISOString()
				},
				{
					...entry('monday', 0, 9),
					start: new Date(2026, 9, 26, 9).toISOString(),
					end: new Date(2026, 9, 26, 10).toISOString()
				}
			],
			new Date(2026, 9, 24),
			new Date(2026, 9, 27)
		);
		expect(days.map(({ day }) => day.getDate())).toEqual([25, 26]);
	});
});

describe('CalendarColleagueList', () => {
	const column = (
		props: Partial<React.ComponentProps<typeof CalendarColleagueList>>
	) =>
		render(
			<CalendarColleagueList
				colleague={KAYA}
				entries={[]}
				start={START}
				end={END}
				onEntryOpen={() => undefined}
				{...props}
			/>
		);

	it('names the colleague and shows each date with its time', () => {
		const onEntryOpen = vi.fn();
		column({
			entries: [
				entry('k1', 0, 11, { title: 'frohe_amsel' }),
				entry('other', 0, 9, { ownerId: 'demir' })
			],
			onEntryOpen
		});
		const region = screen.getByRole('region', {
			name: 'calendar.list.columnOf:A. Kaya'
		});
		expect(region.textContent).toContain('BS-N');
		const row = screen.getByRole('button', { name: /frohe_amsel/ });
		expect(row.textContent).toContain('11:00–12:00');
		// Another person's entry stays out of this column.
		expect(screen.queryAllByRole('button')).toHaveLength(1);
		fireEvent.click(row);
		expect(onEntryOpen).toHaveBeenCalledWith(
			expect.objectContaining({ id: 'k1' }),
			row
		);
	});

	it('says so when there is nothing in the range', () => {
		column({});
		expect(screen.getByText('calendar.list.empty')).toBeTruthy();
	});

	it('says when the calendar is loading or did not load', () => {
		column({ state: 'loading', entries: [entry('k1', 0, 11)] });
		expect(screen.getByRole('status').textContent).toBe(
			'calendar.colleagueLoadingShort'
		);
		cleanup();
		column({ state: 'failed' });
		expect(screen.getByRole('status').textContent).toBe(
			'calendar.colleagueFailedShort'
		);
	});
});
