// @vitest-environment oriso-jsdom
import * as React from 'react';
import { useCalendarController } from '@fullcalendar/react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CalendarEntry } from './calendarModel';
import { calendarAddonItem } from './useCalendarAddonItems';
import type { AddonCalendarEntry } from '../../addons/addonCalendar';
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

const OWN: CalendarEntry = {
	id: 'own',
	type: 'appointment',
	kind: 'video',
	title: 'mutige_eule',
	start: new Date(2026, 10, 16, 10).toISOString(),
	end: new Date(2026, 10, 16, 11).toISOString(),
	ownerId: 'me'
};
const GOAL: AddonCalendarEntry = {
	id: 'g-1',
	addon: 'tools',
	appId: 'goals',
	kind: 'deadline',
	title: { de: 'Ziele überprüfen', en: 'Review goals' },
	start: new Date(2026, 10, 16, 14),
	end: new Date(2026, 10, 16, 15),
	allDay: false,
	link: { addon: 'tools', appId: 'goals', slot: 'asker.navigation' }
};
const item = (entry: AddonCalendarEntry) =>
	calendarAddonItem(entry, [], 'de', '/sessions/user/view');

const Grid = (
	props: Partial<CalendarViewProps> & Pick<CalendarViewProps, 'view'>
) => {
	const controller = useCalendarController();
	return (
		<CalendarView
			controller={controller}
			role="consultant"
			ownerId="me"
			entries={[OWN]}
			addonItems={[item(GOAL)]}
			now={new Date(2026, 10, 16, 8)}
			initialDate={new Date(2026, 10, 16)}
			{...props}
		/>
	);
};
const addonShown = (key = 'addon:tools:g-1') =>
	document.querySelector<HTMLElement>(`[data-addon-entry="${key}"]`);

describe('CalendarView, add-on entries', () => {
	it('shows them beside the appointments, read-only and in add-on style', async () => {
		render(<Grid view="workWeek" />);
		await waitFor(() => expect(addonShown()).not.toBeNull());
		const el = addonShown()!;
		expect(el.className).toContain('calEntry--addon');
		expect(el.querySelector('.calEntry__title')!.textContent).toBe(
			'Ziele überprüfen'
		);
		expect(el.querySelector('.calEntry__status')!.textContent).toBe(
			'addons.calendar.kind.deadline, tools'
		);
		expect(el.getAttribute('aria-label')).toContain(
			'addons.calendar.kind.deadline: Ziele überprüfen'
		);
		expect(el.hasAttribute('data-entry-id')).toBe(false);
		expect(document.querySelector('[data-entry-id="own"]')).not.toBeNull();
	});

	it('opens the add-on on click, never the entry menu', async () => {
		const onAddonOpen = vi.fn();
		const onEntryOpen = vi.fn();
		render(
			<Grid
				view="workWeek"
				onAddonOpen={onAddonOpen}
				onEntryOpen={onEntryOpen}
			/>
		);
		await waitFor(() => expect(addonShown()).not.toBeNull());
		fireEvent.click(addonShown()!);
		expect(onAddonOpen).toHaveBeenCalledWith(
			expect.objectContaining({ path: '/addons/tools/goals' })
		);
		expect(onEntryOpen).not.toHaveBeenCalled();
	});

	it('does nothing for an entry that leads nowhere', async () => {
		const onAddonOpen = vi.fn();
		const inert = { ...GOAL, link: { addon: 'tools', appId: 'goals' } };
		render(
			<Grid
				view="workWeek"
				addonItems={[item(inert)]}
				onAddonOpen={onAddonOpen}
			/>
		);
		await waitFor(() => expect(addonShown()).not.toBeNull());
		expect(addonShown()!.getAttribute('aria-disabled')).toBe('true');
		fireEvent.click(addonShown()!);
		expect(onAddonOpen).not.toHaveBeenCalled();
	});

	it('lists them as rows in the list', async () => {
		render(<Grid view="list" />);
		await waitFor(() => expect(addonShown()).not.toBeNull());
		const el = addonShown()!;
		expect(el.className).toContain('calEntry--listRow');
		expect(el.querySelector('.calEntry__listOpen')).not.toBeNull();
	});
});
