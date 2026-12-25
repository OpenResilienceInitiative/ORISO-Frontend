import { useEffect, useState } from 'react';
import { endpoints } from '../resources/scripts/endpoints';
import { FETCH_ERRORS, FETCH_METHODS, fetchData } from '../api/fetchData';
import { AddonLink } from './addonLink';
import { useAddonRegistry } from './addonRegistry';

export type AddonCalendarKind = 'appointment' | 'deadline' | 'reminder';

/** One entry of `GET /service/addons/calendar` (contract `oriso-addon/v1`, section 3). */
export interface AddonCalendarEntry {
	id: string;
	addon: string;
	appId: string;
	kind: AddonCalendarKind;
	title: Record<string, string>;
	start: Date;
	end?: Date;
	allDay: boolean;
	link: AddonLink;
}

const KINDS: readonly AddonCalendarKind[] = [
	'appointment',
	'deadline',
	'reminder'
];
const DAY_MS = 24 * 60 * 60 * 1000;
/** The AddonService rejects longer ranges. */
export const MAX_RANGE_DAYS = 92;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	!!value && typeof value === 'object' && !Array.isArray(value);

const toDate = (value: unknown): Date | undefined => {
	if (typeof value !== 'string') return undefined;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? undefined : date;
};

const startOfDay = (date: Date, offsetDays = 0) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate() + offsetDays);

const toTexts = (value: unknown): Record<string, string> =>
	isRecord(value)
		? (Object.fromEntries(
				Object.entries(value).filter(
					([, text]) => typeof text === 'string' && text.trim()
				)
			) as Record<string, string>)
		: {};

const toEntry = (raw: unknown): AddonCalendarEntry | null => {
	if (!isRecord(raw)) return null;
	const { id, addon, appId } = raw;
	const start = toDate(raw.start);
	const title = toTexts(raw.title);
	if (
		(typeof id !== 'string' && typeof id !== 'number') ||
		typeof addon !== 'string' ||
		typeof appId !== 'string' ||
		!start ||
		Object.keys(title).length === 0
	) {
		return null;
	}
	const allDay = raw.allDay === true;
	const end = toDate(raw.end) ?? (allDay ? startOfDay(start, 1) : undefined);
	const link = isRecord(raw.link) ? raw.link : {};
	const sessionId = link.sessionId;
	return {
		id: String(id),
		addon,
		appId,
		kind: KINDS.includes(raw.kind as AddonCalendarKind)
			? (raw.kind as AddonCalendarKind)
			: 'appointment',
		title,
		start,
		end: end && end > start ? end : undefined,
		allDay,
		link: {
			addon,
			appId,
			slot: typeof link.slot === 'string' ? link.slot : null,
			sessionId:
				typeof sessionId === 'string' || typeof sessionId === 'number'
					? sessionId
					: null
		}
	};
};

export const parseAddonCalendar = (response: unknown): AddonCalendarEntry[] =>
	isRecord(response) && Array.isArray(response.entries)
		? response.entries
				.map(toEntry)
				.filter((entry): entry is AddonCalendarEntry => entry !== null)
				.sort((a, b) => a.start.getTime() - b.start.getTime())
		: [];

/** Calendar entries of all add-ons for a range; an unreachable AddonService yields none. */
export const apiGetAddonCalendar = async (
	from: Date,
	to: Date
): Promise<AddonCalendarEntry[]> => {
	try {
		const query = new URLSearchParams({
			from: from.toISOString(),
			to: to.toISOString()
		});
		const response = await fetchData({
			url: `${endpoints.addonCalendar}?${query}`,
			method: FETCH_METHODS.GET,
			responseHandling: [FETCH_ERRORS.CATCH_ALL_EXCEPT_UNAUTHORIZED]
		});
		return parseAddonCalendar(response);
	} catch {
		return [];
	}
};

/** The range in consecutive parts the AddonService accepts. */
export const splitAddonRange = (
	from: Date,
	to: Date
): { from: Date; to: Date }[] => {
	const parts: { from: Date; to: Date }[] = [];
	for (let start = from; start < to; ) {
		const end = new Date(
			Math.min(start.getTime() + MAX_RANGE_DAYS * DAY_MS, to.getTime())
		);
		parts.push({ from: start, to: end });
		start = end;
	}
	return parts;
};

const NO_ENTRIES: AddonCalendarEntry[] = [];

const entryKey = (entry: AddonCalendarEntry) => `${entry.addon}:${entry.id}`;

/** {@link apiGetAddonCalendar} for a range of any length; an entry across two parts comes once. */
export const apiGetAddonCalendarRange = async (
	from: Date,
	to: Date
): Promise<AddonCalendarEntry[]> => {
	const parts = await Promise.all(
		splitAddonRange(from, to).map((part) =>
			apiGetAddonCalendar(part.from, part.to)
		)
	);
	const seen = new Set<string>();
	return parts
		.flat()
		.filter((entry) => {
			const key = entryKey(entry);
			if (seen.has(key)) return false;
			seen.add(key);
			return true;
		})
		.sort((a, b) => a.start.getTime() - b.start.getTime());
};

/**
 * Add-on calendar entries for a range. The AddonService computes them on
 * every request, so they load again whenever the page is back in view: an
 * edit or deletion in the add-on shows without a reload.
 */
export const useAddonCalendarRange = (
	range: { from: Date; to: Date } | undefined
): AddonCalendarEntry[] => {
	const { available } = useAddonRegistry();
	const [entries, setEntries] = useState<AddonCalendarEntry[]>([]);
	const [round, setRound] = useState(0);
	const from = range?.from.getTime();
	const to = range?.to.getTime();

	useEffect(() => {
		if (!available) return undefined;
		const again = () => {
			if (document.visibilityState === 'visible') setRound((n) => n + 1);
		};
		window.addEventListener('focus', again);
		document.addEventListener('visibilitychange', again);
		return () => {
			window.removeEventListener('focus', again);
			document.removeEventListener('visibilitychange', again);
		};
	}, [available]);

	const active = available && from !== undefined && to !== undefined;

	useEffect(() => {
		if (!active || from === undefined || to === undefined) return undefined;
		let current = true;
		apiGetAddonCalendarRange(new Date(from), new Date(to)).then(
			(loaded) => current && setEntries(loaded)
		);
		return () => {
			current = false;
		};
	}, [active, from, to, round]);

	return active ? entries : NO_ENTRIES;
};

/**
 * Add-on calendar entries from the start of today until `monthsAhead`; loads once an AddonService
 * answered, also when no app is visible outside a case.
 */
export const useAddonCalendarEntries = ({
	enabled,
	monthsAhead
}: {
	enabled: boolean;
	monthsAhead: number;
}): AddonCalendarEntry[] => {
	const { addons, available } = useAddonRegistry();
	const [entries, setEntries] = useState<AddonCalendarEntry[]>([]);
	const active = enabled && available;

	useEffect(() => {
		if (!active) {
			setEntries([]);
			return undefined;
		}
		let current = true;
		const from = startOfDay(new Date());
		const to = new Date(from);
		to.setMonth(to.getMonth() + monthsAhead);
		const latest = new Date(from.getTime() + MAX_RANGE_DAYS * DAY_MS);
		apiGetAddonCalendar(from, to < latest ? to : latest).then(
			(loaded) => current && setEntries(loaded)
		);
		return () => {
			current = false;
		};
	}, [active, addons, monthsAhead]);

	return entries;
};
