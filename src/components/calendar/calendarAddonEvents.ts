import type { EventInput } from '@fullcalendar/react';
import type { AddonCalendarEntry } from '../../addons/addonCalendar';

/** An add-on's calendar entry as "Meine Termine" shows it: read-only. */
export interface CalendarAddonItem {
	key: string;
	entry: AddonCalendarEntry;
	title: string;
	/** The add-on app's title, or the add-on's name when it is not visible. */
	source: string;
	/** Where a click leads; null when the entry leads nowhere. */
	path: string | null;
}

/** A deadline or reminder has no end: it gets a short box in the grid. */
export const ADDON_POINT_MINUTES = 30;

const nextMidnight = (date: Date) => {
	const end = new Date(date);
	if (
		end.getHours() ||
		end.getMinutes() ||
		end.getSeconds() ||
		end.getMilliseconds()
	)
		end.setHours(24, 0, 0, 0);
	return end;
};

export const addonItemSpan = ({ entry }: CalendarAddonItem) => {
	if (entry.allDay) {
		const start = new Date(entry.start);
		start.setHours(0, 0, 0, 0);
		const end = entry.end ? nextMidnight(entry.end) : undefined;
		return {
			start,
			end:
				end && end > start
					? end
					: new Date(
							start.getFullYear(),
							start.getMonth(),
							start.getDate() + 1
						)
		};
	}
	return {
		start: entry.start,
		end:
			entry.end ??
			new Date(entry.start.getTime() + ADDON_POINT_MINUTES * 60_000)
	};
};

export const addonEvents = (items: CalendarAddonItem[]): EventInput[] =>
	items.map((item) => {
		const { start, end } = addonItemSpan(item);
		return {
			id: item.key,
			start,
			end,
			allDay: item.entry.allDay,
			title: item.title,
			editable: false,
			startEditable: false,
			durationEditable: false,
			extendedProps: { addon: item }
		};
	});

/** Timed add-on entries widen the grid's hours like any other entry. */
export const addonGridSpans = (items: CalendarAddonItem[]) =>
	items.flatMap((item) => {
		if (item.entry.allDay) return [];
		const { start, end } = addonItemSpan(item);
		return [{ start: start.toISOString(), end: end.toISOString() }];
	});
