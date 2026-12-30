// @vitest-environment oriso-jsdom
/**
 * FE#2926: "Heute ▾" and the view switch are the canonical SplitButton at
 * its 40 px size, and keep what they did: "Heute" jumps to today, ▾ opens
 * "Zum Datum springen" as a dialog, both segments of the view switch open
 * the view menu.
 */
import * as React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarPage, type CalendarPageProps } from './CalendarPage';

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

const page = (props: Partial<CalendarPageProps> = {}) =>
	render(
		<CalendarPage
			role="consultant"
			ownerId="me"
			now={NOW}
			entries={[]}
			initialView="week"
			onCreate={() => true}
			onSaveWorkingHours={() => true}
			{...props}
		/>
	);

const cy = (id: string) =>
	document.querySelector<HTMLElement>(`[data-cy="${id}"]`);

describe.each([
	['desktop', false],
	['phone', true]
])('CalendarPage toolbar on the %s (FE#2926)', (_name, compact) => {
	it('puts "Heute" and ▾ into one compact SplitButton', () => {
		page({ compact });
		const today = cy('calendar-today')!;
		const jump = cy('calendar-jump')!;
		const split = today.closest('.splitButton');
		expect(split).not.toBeNull();
		expect(split!.classList).toContain('splitButton--compact');
		expect(jump.closest('.splitButton')).toBe(split);
		// "Heute" is no popup; ▾ is the dialog's trigger.
		expect(today.getAttribute('aria-haspopup')).toBeNull();
		expect(jump.getAttribute('aria-haspopup')).toBe('dialog');
		expect(jump.getAttribute('aria-label')).toBe('calendar.jump.label');
		fireEvent.click(jump);
		expect(cy('calendar-menu-jump')).not.toBeNull();
		expect(jump.getAttribute('aria-expanded')).toBe('true');
	});

	it('opens the view menu from both segments of the view SplitButton', () => {
		page({ compact });
		const main = cy('calendar-view-menu')!;
		const split = main.closest('.splitButton');
		expect(split).not.toBeNull();
		expect(split!.classList).toContain('splitButton--compact');
		expect(split!.getAttribute('data-tour-target')).toBe(
			'calendar-view-switch'
		);
		expect(main.getAttribute('aria-haspopup')).toBe('menu');
		expect(main.textContent).toContain('calendar.views.week');
		fireEvent.click(main);
		expect(cy('calendar-menu-view')).not.toBeNull();
		expect(main.getAttribute('aria-expanded')).toBe('true');
		fireEvent.keyDown(cy('calendar-menu-view')!, { key: 'Escape' });
		const chevron = cy('calendar-view-chevron')!;
		expect(chevron.closest('.splitButton')).toBe(split);
		expect(chevron.getAttribute('aria-haspopup')).toBe('menu');
		fireEvent.click(chevron);
		expect(cy('calendar-menu-view')).not.toBeNull();
	});
});
