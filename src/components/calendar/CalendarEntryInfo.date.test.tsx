// @vitest-environment oriso-jsdom
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarEntryInfo } from './CalendarEntryInfo';
import type { CalendarEntry } from './calendarModel';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
		i18n: { language: 'de' }
	})
}));

afterEach(cleanup);

const entry = (start: string, end: string): CalendarEntry => ({
	id: 'apt-1',
	type: 'appointment',
	kind: 'video',
	start,
	end,
	ownerId: 'me',
	title: 'lisa.simpson',
	sessionId: 42
});

const show = (e: CalendarEntry) =>
	render(
		<CalendarEntryInfo
			entry={e}
			actions={[]}
			onBack={vi.fn()}
			onAction={vi.fn()}
		/>
	);

/* Review on #2619: an entry across midnight names both days. */
describe('CalendarEntryInfo date', () => {
	it('names one day for an entry within the day', () => {
		show(entry('2026-11-16T10:00:00', '2026-11-16T11:00:00'));
		expect(document.body.textContent).toContain('16.11.26');
		expect(document.body.textContent).not.toContain('17.11.26');
	});

	it('names both days for an entry across midnight', () => {
		show(entry('2026-11-16T23:00:00', '2026-11-17T01:00:00'));
		expect(
			screen.getAllByText(/16\.11\.26 – .*17\.11\.26/).length
		).toBeGreaterThan(0);
	});

	it('an end at midnight still closes the same day', () => {
		show(entry('2026-11-16T23:00:00', '2026-11-17T00:00:00'));
		expect(document.body.textContent).not.toContain('17.11.26');
	});
});

/* Review on #2619: a colleague's entry keeps its privacy-aware label. */
describe('CalendarEntryInfo for a colleague', () => {
	const colleague = {
		id: 'kaya',
		displayName: 'A. Kaya',
		agencyName: 'Beratung Nord'
	} as never;
	const open = (title?: string) =>
		render(
			<CalendarEntryInfo
				entry={{
					...entry('2026-11-16T10:00:00', '2026-11-16T11:00:00'),
					ownerId: 'kaya',
					title
				}}
				colleague={colleague}
				actions={[]}
				onBack={vi.fn()}
				onAction={vi.fn()}
			/>
		);

	it('names the person when the Träger shows names', () => {
		open('ruhiges_yak');
		expect(screen.getByText('A. Kaya')).toBeTruthy();
		expect(screen.getByText('ruhiges_yak')).toBeTruthy();
	});

	it('says only "belegt" without a name', () => {
		open(undefined);
		expect(screen.getByText('calendar.types.colleague')).toBeTruthy();
	});
});
