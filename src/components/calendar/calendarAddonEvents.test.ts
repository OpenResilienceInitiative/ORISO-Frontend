// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { AddonCalendarEntry } from '../../addons/addonCalendar';
import type { AvailableAddon } from '../../addons/addonTypes';
import {
	ADDON_POINT_MINUTES,
	addonEvents,
	addonGridSpans
} from './calendarAddonEvents';
import {
	ASKER_SESSIONS_BASE_PATH,
	CONSULTANT_SESSIONS_BASE_PATH,
	calendarAddonItem
} from './useCalendarAddonItems';

const tools: AvailableAddon = {
	name: 'tools',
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

const entry = (
	overrides: Partial<AddonCalendarEntry> = {}
): AddonCalendarEntry => ({
	id: 'g-1',
	addon: 'tools',
	appId: 'goals',
	kind: 'deadline',
	title: { de: 'Ziele überprüfen', en: 'Review goals' },
	start: new Date(2026, 11, 7, 9, 0),
	end: new Date(2026, 11, 7, 10, 30),
	allDay: false,
	link: { addon: 'tools', appId: 'goals', slot: 'asker.navigation' },
	...overrides
});

describe('calendarAddonItem', () => {
	it('names the entry and its app in the UI language', () => {
		const item = calendarAddonItem(
			entry(),
			[tools],
			'en',
			ASKER_SESSIONS_BASE_PATH
		);
		expect(item).toMatchObject({
			key: 'addon:tools:g-1',
			title: 'Review goals',
			source: 'Goals',
			path: '/addons/tools/goals'
		});
	});

	it('falls back to German, then to any language, like the pill', () => {
		expect(
			calendarAddonItem(entry(), [tools], 'fr', ASKER_SESSIONS_BASE_PATH)
				.title
		).toBe('Ziele überprüfen');
		expect(
			calendarAddonItem(
				entry({ title: { tr: 'Hedefler' } }),
				[tools],
				'en',
				ASKER_SESSIONS_BASE_PATH
			).title
		).toBe('Hedefler');
	});

	it('names the add-on when its app is not visible', () => {
		expect(
			calendarAddonItem(entry(), [], 'de', ASKER_SESSIONS_BASE_PATH)
				.source
		).toBe('tools');
	});

	it('opens a case entry in the role’s conversation view', () => {
		const link = {
			addon: 'tools',
			appId: 'goals',
			slot: 'consultant.session',
			sessionId: 42
		};
		expect(
			calendarAddonItem(
				entry({ link }),
				[tools],
				'de',
				CONSULTANT_SESSIONS_BASE_PATH
			).path
		).toBe(
			'/sessions/consultant/sessionView/session/42?addon=tools%2Fgoals%2Fconsultant.session'
		);
		expect(
			calendarAddonItem(
				entry({ link: { ...link, slot: 'asker.session-menu' } }),
				[tools],
				'de',
				ASKER_SESSIONS_BASE_PATH
			).path
		).toBe(
			'/sessions/user/view/session/42?addon=tools%2Fgoals%2Fasker.session-menu'
		);
	});

	it('leads nowhere without a target', () => {
		expect(
			calendarAddonItem(
				entry({ link: { addon: 'tools', appId: 'goals', slot: null } }),
				[tools],
				'de',
				ASKER_SESSIONS_BASE_PATH
			).path
		).toBeNull();
	});
});

describe('addonEvents', () => {
	const item = (overrides?: Partial<AddonCalendarEntry>) =>
		calendarAddonItem(
			entry(overrides),
			[tools],
			'de',
			ASKER_SESSIONS_BASE_PATH
		);

	it('makes read-only events that carry the item', () => {
		const one = item();
		const [event] = addonEvents([one]);
		expect(event).toMatchObject({
			id: 'addon:tools:g-1',
			title: 'Ziele überprüfen',
			start: one.entry.start,
			end: one.entry.end,
			allDay: false,
			editable: false,
			startEditable: false,
			durationEditable: false,
			extendedProps: { addon: one }
		});
		expect(event.extendedProps).not.toHaveProperty('entry');
	});

	it('gives an entry without end a short box', () => {
		const [event] = addonEvents([item({ end: undefined })]);
		expect(
			(event.end as Date).getTime() - (event.start as Date).getTime()
		).toBe(ADDON_POINT_MINUTES * 60_000);
	});

	it('ends all-day entries at the next midnight', () => {
		const [event] = addonEvents([
			item({
				allDay: true,
				start: new Date(2026, 11, 7, 0, 0),
				end: new Date(2026, 11, 8, 23, 59)
			})
		]);
		expect(event.allDay).toBe(true);
		expect(event.start).toEqual(new Date(2026, 11, 7));
		expect(event.end).toEqual(new Date(2026, 11, 9));
	});

	it('widens the grid hours for timed entries only', () => {
		const late = item({
			start: new Date(2026, 11, 7, 22, 0),
			end: new Date(2026, 11, 7, 23, 0)
		});
		const allDay = item({ allDay: true });
		expect(addonGridSpans([late, allDay])).toEqual([
			{
				start: late.entry.start.toISOString(),
				end: late.entry.end!.toISOString()
			}
		]);
	});
});
