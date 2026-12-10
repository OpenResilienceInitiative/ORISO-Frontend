// @vitest-environment oriso-jsdom
/**
 * ADR-042 §5: days before the retention period show a notice that older
 * appointments are deleted for data protection, instead of an empty week.
 * "Im Kalender öffnen" on an old appointment card opens the calendar on that
 * day (`initialDate`), so it lands on the same notice.
 */
import * as React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { CalendarPage } from './CalendarPage';
import type { CalendarViewName } from './calendarViews';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string) => key,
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

afterEach(cleanup);

const NOW = new Date(2026, 11, 7, 10, 0);

const page = (initialDate: Date, initialView: CalendarViewName = 'week') =>
	render(
		<CalendarPage
			role="consultant"
			ownerId="me"
			now={NOW}
			entries={[]}
			initialView={initialView}
			initialDate={initialDate}
		/>
	);

const notice = () =>
	document.querySelector('[data-cy="calendar-retention-notice"]');

describe('CalendarPage — retention notice (ADR-042 §5)', () => {
	it('explains an empty week older than the retention period', async () => {
		page(new Date(2026, 5, 10));
		await waitFor(() => expect(notice()).not.toBeNull());
		expect(notice()?.textContent).toBe('calendar.retention.notice');
		// An <output>: read as a status.
		expect(notice()?.tagName).toBe('OUTPUT');
	});

	it('says it in the list too', async () => {
		page(new Date(2026, 5, 10), 'list');
		await waitFor(() => expect(notice()).not.toBeNull());
	});

	it('stays quiet within the retention period', async () => {
		page(new Date(2026, 10, 30));
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="calendar-pager"]')
			).not.toBeNull()
		);
		expect(notice()).toBeNull();
	});
});
