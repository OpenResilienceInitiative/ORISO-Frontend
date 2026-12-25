/**
 * Quick entry in the left column: "Do 14 Uhr Video", "morgen 9:00",
 * "tomorrow 2pm phone ruhiges". Reads a day, a time or range, the kind and a
 * conversation from one line, in German and English. Pure: the field only
 * shows what this found and what is still missing.
 */
import type {
	AppointmentKind,
	CalendarConversation,
	CalendarEntry
} from './calendarModel';

export type QuickKind = AppointmentKind | 'blocker';

export interface QuickEntry {
	kind?: QuickKind;
	start?: Date;
	end?: Date;
	sessionId?: number;
	/** #2744: an appointment with this colleague instead of a conversation. */
	colleagueId?: string;
	/**
	 * #2744: the words left once day, time and kind are read: what the
	 * counsellor typed of a name. The list narrows to them while typing.
	 */
	nameWords?: string[];
	/**
	 * The line names several conversations ("eule" fits two): no
	 * conversation is meant until the user picks one.
	 */
	ambiguous?: boolean;
	/**
	 * The line named an end ("14-15:30"). Without one, `end` is only the
	 * default length and must not replace a chosen duration.
	 */
	endGiven?: boolean;
}

/** What still has to be given before the entry can be saved. */
export type QuickEntryGap = 'when' | 'kind' | 'who';

const KIND_WORDS: [RegExp, QuickKind][] = [
	[/sperr|blocker|\bblock|pause/, 'blocker'],
	[/video/, 'video'],
	[/telefon|anruf|\btel\b|phone|\bcall\b/, 'phone'],
	[/vor[ -]?ort|präsenz|on[ -]?site|in person/, 'onsite'],
	[/\bchat\b/, 'chat']
];

/**
 * Words that never name a conversation: kinds, days, times and filler
 * words in German and English (the languages the parser reads), and the
 * example prefixes of every placeholder.
 */
const NOT_A_NAME = new Set([
	// kinds
	'sperre',
	'sperrzeit',
	'blocker',
	'block',
	'pause',
	'video',
	'videocall',
	'telefon',
	'telefonat',
	'anruf',
	'tel',
	'phone',
	'call',
	'vor',
	'ort',
	'präsenz',
	'onsite',
	'site',
	'person',
	'chat',
	// days and times
	'heute',
	'morgen',
	'übermorgen',
	'today',
	'tomorrow',
	'day',
	'after',
	'montag',
	'dienstag',
	'mittwoch',
	'donnerstag',
	'freitag',
	'samstag',
	'sonntag',
	'sonnabend',
	'mon',
	'tue',
	'wed',
	'thu',
	'fri',
	'sat',
	'sun',
	'monday',
	'tuesday',
	'wednesday',
	'thursday',
	'friday',
	'saturday',
	'sunday',
	'uhr',
	'bis',
	'until',
	// fillers
	'mit',
	'und',
	'oder',
	'termin',
	'gespräch',
	'beratung',
	'with',
	'and',
	'the',
	'for',
	'appointment',
	'meeting',
	// placeholder prefixes (fr "p. ex.", tr "örn.", ru "напр.", ti)
	'örn',
	'напр',
	'ንኣብነት'
]);

const DE_WEEKDAY =
	/\b(mo|di|mi|do|fr|sa|so)(ntag|nstag|ttwoch|nnerstag|eitag|mstag|nntag|nnabend)?\b\.?/;
const EN_WEEKDAY =
	/\b(mon|tue|wed|thu|fri|sat|sun)(day|sday|nesday|rsday|urday|s)?\b\.?/;
const DE_DAYS: Record<string, number> = {
	so: 0,
	mo: 1,
	di: 2,
	mi: 3,
	do: 4,
	fr: 5,
	sa: 6
};
const EN_DAYS: Record<string, number> = {
	sun: 0,
	mon: 1,
	tue: 2,
	wed: 3,
	thu: 4,
	fri: 5,
	sat: 6
};

const RANGE =
	/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|uhr|h)?\s*(?:-|bis|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|uhr|h)?/;
const SINGLE = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|uhr|h)?(?![\d.])/;
/** "1030", "930": a time typed without its colon (test finding C9). */
const COMPACT = /\b(\d{1,2})(\d{2})\s*(uhr|h)?(?![\d.])/;

const startOfDay = (date: Date) => {
	const day = new Date(date);
	day.setHours(0, 0, 0, 0);
	return day;
};

const addDays = (date: Date, days: number) => {
	const next = new Date(date);
	next.setDate(next.getDate() + days);
	return next;
};

const hour24 = (hour: number, suffix?: string) => {
	if (suffix === 'pm' && hour < 12) return hour + 12;
	if (suffix === 'am' && hour === 12) return 0;
	return hour;
};

const at = (day: Date, hour: number, minute: number) => {
	const date = new Date(day);
	date.setHours(hour, minute, 0, 0);
	return date;
};

export const parseQuickEntry = (
	raw: string,
	{
		now,
		conversations = [],
		kind: pickedKind
	}: {
		now: Date;
		conversations?: CalendarConversation[];
		kind?: QuickKind;
	}
): QuickEntry => {
	let text = ` ${raw.toLowerCase().replace(/[–—]/g, '-')} `;
	const out: QuickEntry = {};
	out.kind = pickedKind ?? KIND_WORDS.find(([re]) => re.test(text))?.[1];

	const today = startOfDay(now);
	let day: Date | undefined;
	const take = (match: RegExpMatchArray | null) => {
		if (match) text = text.replace(match[0], ' ');
		return match;
	};
	if (take(text.match(/übermorgen|day after tomorrow/)))
		day = addDays(today, 2);
	else if (take(text.match(/\bmorgen\b|\btomorrow\b/)))
		day = addDays(today, 1);
	else if (take(text.match(/\bheute\b|\btoday\b/))) day = today;

	const date = take(text.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})?/));
	if (!day && date) {
		const year = date[3] ? Number(date[3]) : now.getFullYear();
		let candidate = new Date(year, Number(date[2]) - 1, Number(date[1]));
		if (!date[3] && candidate < today)
			candidate = new Date(
				year + 1,
				candidate.getMonth(),
				candidate.getDate()
			);
		day = candidate;
	}
	if (!day) {
		const de = text.match(DE_WEEKDAY);
		const en = text.match(EN_WEEKDAY);
		const weekday = en ? EN_DAYS[en[1]] : de ? DE_DAYS[de[1]] : undefined;
		take(en ?? de);
		if (weekday !== undefined) {
			let candidate = today;
			while (candidate.getDay() !== weekday)
				candidate = addDays(candidate, 1);
			day = candidate;
		}
	}

	const base = day ?? today;
	const range = take(text.match(RANGE));
	const single = range
		? null
		: (take(text.match(SINGLE)) ??
			(() => {
				// Same groups as SINGLE; only a real clock time ("2575" stays
				// text).
				const compact = text.match(COMPACT);
				return compact &&
					Number(compact[1]) < 24 &&
					Number(compact[2]) < 60
					? take(compact)
					: null;
			})());
	// "9:90" is no time: Date would quietly turn it into 10:30.
	if (range) {
		const startHour = hour24(Number(range[1]), range[3] ?? range[6]);
		const endHour = hour24(Number(range[4]), range[6]);
		const startMinute = Number(range[2] ?? 0);
		const endMinute = Number(range[5] ?? 0);
		if (
			startHour < 24 &&
			endHour < 24 &&
			startMinute < 60 &&
			endMinute < 60
		) {
			out.start = at(base, startHour, startMinute);
			out.end = at(base, endHour, endMinute);
			out.endGiven = true;
		}
	} else if (single) {
		const hour = hour24(Number(single[1]), single[3]);
		const minute = Number(single[2] ?? 0);
		if (hour < 24 && minute < 60) {
			out.start = at(base, hour, minute);
			out.end = new Date(
				out.start.getTime() + (out.kind === 'chat' ? 30 : 60) * 60_000
			);
		}
	}
	// "14 Uhr" without a day, already past: the next day is meant.
	if (out.start && out.end && !day && out.start < now) {
		out.start = addDays(out.start, 1);
		out.end = addDays(out.end, 1);
	}

	// Only what is left once day and time are read, without the words the
	// parser reads or that only fill the line: "Video mit Eule" must not
	// find "schmitt88" through "mit" (review 4577586483).
	const words = text
		.split(/[\s,]+/)
		.map((w) => w.replace(/[.:]+$/, ''))
		.filter((w) => w.length >= 3 && !NOT_A_NAME.has(w));
	// An exact username wins; a partial name counts only when it fits one
	// conversation ("eule" is not "mutige_eule" when "eule" exists).
	const exact = conversations.filter((c) =>
		words.includes(c.username.toLowerCase())
	);
	const candidates =
		exact.length > 0
			? exact
			: conversations.filter((c) => {
					const name = c.username.toLowerCase();
					return words.some((w) => name.includes(w));
				});
	if (candidates.length === 1) out.sessionId = candidates[0].sessionId;
	else if (candidates.length > 1) out.ambiguous = true;
	if (words.length > 0) out.nameWords = words;
	return out;
};

/**
 * #2744: whether a name typed in "Mit wem?" fits a person: a typed word is
 * part of the name, so "mut" finds "mutige_eule" (as the parser reads it).
 */
export const nameFits = (name: string, words: string[] = []) => {
	const lower = name.toLowerCase();
	return words.length === 0 || words.some((word) => lower.includes(word));
};

/**
 * #2744: the entries the list keeps while "Mit wem?" names someone: the
 * advice seeker's or colleague's name fits every typed word. No words, all.
 */
export const entryFitsNames = (
	entry: Pick<CalendarEntry, 'title' | 'meeting'>,
	words: string[] = []
) =>
	words.length === 0 ||
	[entry.title, entry.meeting?.colleagueName].some(
		(name) => !!name && nameFits(name, words)
	);

/** What is missing, in the order the hint names it. */
export const quickEntryGaps = (entry: QuickEntry): QuickEntryGap[] => {
	const gaps: QuickEntryGap[] = [];
	if (!entry.start || !entry.end || entry.end <= entry.start)
		gaps.push('when');
	if (!entry.kind) gaps.push('kind');
	if (
		entry.kind &&
		entry.kind !== 'blocker' &&
		entry.sessionId === undefined &&
		!entry.colleagueId
	)
		gaps.push('who');
	return gaps;
};

/* ------------------------------------------------------------------ */
/* Explicit fields (Frank, 2026-11-14): typing may prefill them, but     */
/* date, start and duration are what gets saved.                         */
/* ------------------------------------------------------------------ */

export const QUICK_DURATIONS = [30, 45, 60, 90, 120] as const;
export type QuickDuration = (typeof QUICK_DURATIONS)[number];
export const DEFAULT_QUICK_DURATION: QuickDuration = 60;

export interface QuickFields {
	/** YYYY-MM-DD */
	date: string;
	/** HH:mm */
	time: string;
	/**
	 * Minutes: one of {@link QUICK_DURATIONS}, or exactly what a typed
	 * range says ("9-12:30" is 210), never cut to a choice (test C2).
	 */
	duration: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export const dateField = (d: Date) =>
	`${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const timeField = (d: Date) =>
	`${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/**
 * The lengths the "Dauer" field offers: the five choices, plus the length
 * a typed range set when it is none of them, in order.
 */
export const durationChoices = (current?: number): number[] =>
	current === undefined ||
	(QUICK_DURATIONS as readonly number[]).includes(current)
		? [...QUICK_DURATIONS]
		: [...QUICK_DURATIONS, current].sort((a, b) => a - b);

/**
 * What a typed line prefills: only the parts it names. "Do 14 Uhr" sets
 * date and start and keeps the chosen duration; "14-15:30" also the
 * duration, to the minute.
 */
export const fieldsFromEntry = (entry: QuickEntry): Partial<QuickFields> => {
	if (!entry.start) return {};
	const out: Partial<QuickFields> = {
		date: dateField(entry.start),
		time: timeField(entry.start)
	};
	if (entry.endGiven && entry.end && entry.end > entry.start)
		out.duration = Math.round(
			(entry.end.getTime() - entry.start.getTime()) / 60_000
		);
	return out;
};

/** Start and end from the fields; nothing when date or start is missing. */
export const rangeFromFields = ({
	date,
	time,
	duration
}: Partial<QuickFields>): { start: Date; end: Date } | undefined => {
	const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date ?? '');
	const t = /^(\d{2}):(\d{2})$/.exec(time ?? '');
	if (!d || !t) return undefined;
	const start = new Date(
		Number(d[1]),
		Number(d[2]) - 1,
		Number(d[3]),
		Number(t[1]),
		Number(t[2])
	);
	const end = new Date(
		start.getTime() + (duration ?? DEFAULT_QUICK_DURATION) * 60_000
	);
	return { start, end };
};
