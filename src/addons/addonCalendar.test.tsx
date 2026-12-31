// @vitest-environment jsdom
import * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	act,
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { fetchData } from '../api/fetchData';
import { apiGetAddonRegistry } from './addonRegistryApi';
import {
	apiGetAddonCalendar,
	apiGetAddonCalendarRange,
	MAX_RANGE_DAYS,
	parseAddonCalendar,
	splitAddonRange,
	useAddonCalendarEntries,
	useAddonCalendarRange
} from './addonCalendar';
import { AddonCalendarPill } from './AddonCalendarPill';
import {
	resetAddonRegistryForTests,
	useAddonRegistryLoader
} from './addonRegistry';
import { AvailableAddon } from './addonTypes';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options?.title ? `${key}:${options.title}` : key,
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

vi.mock('../api/fetchData', async (importOriginal) => ({
	...(await importOriginal<typeof import('../api/fetchData')>()),
	fetchData: vi.fn()
}));

vi.mock('./addonRegistryApi', () => ({
	apiGetAddonRegistry: vi.fn()
}));

const tools: AvailableAddon = {
	name: 'digisucht-tools',
	version: '1.0.0',
	entry: '/e.js',
	apiBase: '/api',
	apps: [
		{
			id: 'goals',
			title: { de: 'Ziele', en: 'Goals' },
			slots: ['asker.navigation']
		}
	]
};

const rawEntry = {
	id: 'g-1',
	addon: 'digisucht-tools',
	appId: 'goals',
	kind: 'deadline',
	title: { de: 'Ziele überprüfen', en: 'Review goals' },
	start: '2026-11-20T09:00:00Z',
	link: { slot: 'asker.navigation' }
};

describe('parseAddonCalendar', () => {
	it('keeps valid entries sorted by start and drops broken ones', () => {
		const entries = parseAddonCalendar({
			entries: [
				rawEntry,
				{ ...rawEntry, id: 2, start: '2026-11-19T09:00:00Z' },
				{ ...rawEntry, id: 'no-start', start: 'tomorrow' },
				{ ...rawEntry, id: 'no-title', title: {} },
				{ ...rawEntry, id: 'no-addon', addon: undefined },
				'nonsense'
			],
			errors: ['other-addon']
		});
		expect(entries.map((entry) => entry.id)).toEqual(['2', 'g-1']);
		expect(entries[1]).toMatchObject({
			kind: 'deadline',
			allDay: false,
			end: undefined,
			link: {
				addon: 'digisucht-tools',
				appId: 'goals',
				slot: 'asker.navigation',
				sessionId: null
			}
		});
	});

	it('ends all-day entries at the next local midnight and gives unknown kinds the appointment kind', () => {
		const [entry] = parseAddonCalendar({
			entries: [
				{
					...rawEntry,
					kind: 'party',
					allDay: true,
					start: new Date(2026, 10, 20, 15, 0).toISOString()
				}
			]
		});
		expect(entry.kind).toBe('appointment');
		expect(entry.end?.getTime()).toBe(new Date(2026, 10, 21).getTime());
	});

	it('returns nothing for an unexpected response', () => {
		expect(parseAddonCalendar(null)).toEqual([]);
		expect(parseAddonCalendar({ entries: 'x' })).toEqual([]);
	});
});

describe('apiGetAddonCalendar', () => {
	afterEach(() => vi.mocked(fetchData).mockReset());

	it('asks for the range and ignores errors', async () => {
		vi.mocked(fetchData).mockResolvedValueOnce({ entries: [rawEntry] });
		const from = new Date('2026-11-12T00:00:00Z');
		const to = new Date('2027-02-12T00:00:00Z');
		const entries = await apiGetAddonCalendar(from, to);
		expect(entries).toHaveLength(1);
		const { url } = vi.mocked(fetchData).mock.calls[0][0];
		expect(url).toContain('/service/addons/calendar?');
		expect(url).toContain('from=2026-11-12T00%3A00%3A00.000Z');
		expect(url).toContain('to=2027-02-12T00%3A00%3A00.000Z');

		vi.mocked(fetchData).mockRejectedValueOnce(new Error('503'));
		await expect(apiGetAddonCalendar(from, to)).resolves.toEqual([]);
	});
});

describe('useAddonCalendarEntries', () => {
	afterEach(cleanup);
	beforeEach(() => {
		resetAddonRegistryForTests();
		vi.mocked(fetchData).mockReset();
		vi.mocked(fetchData).mockResolvedValue({ entries: [rawEntry] });
	});

	const useCalendar = (enabled: boolean) => {
		useAddonRegistryLoader('u1');
		return useAddonCalendarEntries({ enabled, monthsAhead: 3 });
	};

	it('loads entries once the user has add-ons', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
		const { result } = renderHook(() => useCalendar(true));
		await waitFor(() => expect(result.current).toHaveLength(1));
	});

	const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

	it("asks from the start of today, so today's all-day entries stay", async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
		renderHook(() => useCalendar(true));
		await waitFor(() => expect(vi.mocked(fetchData)).toHaveBeenCalled());
		const query = new URLSearchParams(
			vi.mocked(fetchData).mock.calls[0][0].url.split('?')[1]
		);
		const today = new Date();
		expect(Date.parse(query.get('from') ?? '')).toBe(
			new Date(
				today.getFullYear(),
				today.getMonth(),
				today.getDate()
			).getTime()
		);
	});

	it('asks for at most 92 days', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
		renderHook(() => {
			useAddonRegistryLoader('u1');
			return useAddonCalendarEntries({ enabled: true, monthsAhead: 12 });
		});
		await waitFor(() => expect(vi.mocked(fetchData)).toHaveBeenCalled());
		const query = new URLSearchParams(
			vi.mocked(fetchData).mock.calls[0][0].url.split('?')[1]
		);
		const days =
			(Date.parse(query.get('to') ?? '') -
				Date.parse(query.get('from') ?? '')) /
			(24 * 60 * 60 * 1000);
		expect(days).toBe(92);
	});

	it('loads entries of apps that are only visible in a case', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([]);
		const { result } = renderHook(() => useCalendar(true));
		await waitFor(() => expect(result.current).toHaveLength(1));
	});

	it('does not call the calendar without an AddonService', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue(null);
		renderHook(() => useCalendar(true));
		await waitFor(() =>
			expect(vi.mocked(apiGetAddonRegistry)).toHaveBeenCalled()
		);
		await flush();
		expect(vi.mocked(fetchData)).not.toHaveBeenCalled();
	});

	it('does not call the AddonService when the view is off', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
		renderHook(() => useCalendar(false));
		await flush();
		expect(vi.mocked(fetchData)).not.toHaveBeenCalled();
	});
});

describe('splitAddonRange', () => {
	const DAY = 24 * 60 * 60 * 1000;
	const from = new Date('2026-01-01T00:00:00Z');

	it('keeps a range of up to 92 days in one part', () => {
		const to = new Date(from.getTime() + MAX_RANGE_DAYS * DAY);
		expect(splitAddonRange(from, to)).toEqual([{ from, to }]);
	});

	it('splits a longer range into consecutive parts of at most 92 days', () => {
		const to = new Date(from.getTime() + 200 * DAY);
		const parts = splitAddonRange(from, to);
		expect(parts).toHaveLength(3);
		expect(parts[0].from).toEqual(from);
		expect(parts[2].to).toEqual(to);
		parts.forEach((part, index) => {
			expect(part.to.getTime() - part.from.getTime()).toBeLessThanOrEqual(
				MAX_RANGE_DAYS * DAY
			);
			if (index > 0) expect(part.from).toEqual(parts[index - 1].to);
		});
	});

	it('returns no part for an empty range', () => {
		expect(splitAddonRange(from, from)).toEqual([]);
	});
});

describe('apiGetAddonCalendarRange', () => {
	afterEach(() => vi.mocked(fetchData).mockReset());

	it('asks per part and keeps an entry across two parts once', async () => {
		vi.mocked(fetchData)
			.mockResolvedValueOnce({ entries: [rawEntry] })
			.mockResolvedValueOnce({
				entries: [
					rawEntry,
					{ ...rawEntry, id: 'later', start: '2026-12-20T09:00:00Z' }
				]
			});
		const entries = await apiGetAddonCalendarRange(
			new Date('2026-01-01T00:00:00Z'),
			new Date('2026-12-31T00:00:00Z')
		);
		expect(vi.mocked(fetchData).mock.calls.length).toBe(4);
		expect(entries.map((entry) => entry.id)).toEqual(['g-1', 'later']);
	});

	it('keeps the parts that answered when one fails', async () => {
		vi.mocked(fetchData)
			.mockRejectedValueOnce(new Error('503'))
			.mockResolvedValueOnce({ entries: [rawEntry] });
		const entries = await apiGetAddonCalendarRange(
			new Date('2026-01-01T00:00:00Z'),
			new Date('2026-05-01T00:00:00Z')
		);
		expect(entries.map((entry) => entry.id)).toEqual(['g-1']);
	});
});

describe('useAddonCalendarRange', () => {
	afterEach(cleanup);
	beforeEach(() => {
		resetAddonRegistryForTests();
		vi.mocked(fetchData).mockReset();
		vi.mocked(fetchData).mockResolvedValue({ entries: [rawEntry] });
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
	});

	const range = {
		from: new Date('2026-11-10T00:00:00Z'),
		to: new Date('2026-12-10T00:00:00Z')
	};
	const useRange = (range?: { from: Date; to: Date }) => {
		useAddonRegistryLoader('u1');
		return useAddonCalendarRange(range);
	};

	it('loads the entries of the range', async () => {
		const { result } = renderHook(() => useRange(range));
		await waitFor(() => expect(result.current).toHaveLength(1));
		const query = new URLSearchParams(
			vi.mocked(fetchData).mock.calls[0][0].url.split('?')[1]
		);
		expect(query.get('from')).toBe(range.from.toISOString());
		expect(query.get('to')).toBe(range.to.toISOString());
	});

	it('loads again when the range changes', async () => {
		const { result, rerender } = renderHook(
			(range: { from: Date; to: Date }) => useRange(range),
			{ initialProps: range }
		);
		await waitFor(() => expect(result.current).toHaveLength(1));
		vi.mocked(fetchData).mockResolvedValue({ entries: [] });
		rerender({
			from: new Date('2026-12-10T00:00:00Z'),
			to: new Date('2027-01-10T00:00:00Z')
		});
		await waitFor(() => expect(result.current).toHaveLength(0));
	});

	it('loads again when the page is back in view, so a deleted entry goes', async () => {
		const { result } = renderHook(() => useRange(range));
		await waitFor(() => expect(result.current).toHaveLength(1));
		const calls = vi.mocked(fetchData).mock.calls.length;
		vi.mocked(fetchData).mockResolvedValue({ entries: [] });
		act(() => {
			document.dispatchEvent(new Event('visibilitychange'));
		});
		await waitFor(() => expect(result.current).toHaveLength(0));
		expect(vi.mocked(fetchData).mock.calls.length).toBeGreaterThan(calls);
		vi.mocked(fetchData).mockResolvedValue({ entries: [rawEntry] });
		act(() => {
			window.dispatchEvent(new Event('focus'));
		});
		await waitFor(() => expect(result.current).toHaveLength(1));
	});

	it('loads nothing without a range', async () => {
		renderHook(() => useRange(undefined));
		await waitFor(() =>
			expect(vi.mocked(apiGetAddonRegistry)).toHaveBeenCalled()
		);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(vi.mocked(fetchData)).not.toHaveBeenCalled();
	});
});

describe('AddonCalendarPill', () => {
	const Location = () => (
		<span data-testid="path">{useLocation().pathname}</span>
	);

	it('shows the entry with its add-on app and opens the link target', async () => {
		vi.mocked(apiGetAddonRegistry).mockResolvedValue([tools]);
		const [entry] = parseAddonCalendar({ entries: [rawEntry] });
		const Pill = () => {
			useAddonRegistryLoader('u1');
			return (
				<AddonCalendarPill
					entry={entry}
					now={new Date('2026-11-12T10:00:00Z')}
					sessionsBasePath="/sessions/user/view"
				/>
			);
		};
		render(
			<MemoryRouter initialEntries={['/sessions/user/view']}>
				<Routes>
					<Route path="*" element={<Pill />} />
				</Routes>
				<Location />
			</MemoryRouter>
		);
		await screen.findByText('Ziele');
		expect(screen.getByText('Ziele überprüfen')).toBeTruthy();
		const pill = screen.getByRole('button');
		expect(pill.getAttribute('title')).toBe('addons.calendar.source:Ziele');
		fireEvent.click(pill);
		expect(screen.getByTestId('path').textContent).toBe(
			'/addons/digisucht-tools/goals'
		);
	});
});
