/**
 * The counsellor calendar (ADR-032, FE#1050): what one entry is, who may see
 * it, and which entries collide. Pure functions only, so Storybook, the unit
 * tests and the later UserService wiring share one set of rules.
 *
 * The shape is a draft (spec FE#2249): it is confirmed after Frank's
 * click-through acceptance in Storybook, and only then mirrored by the
 * backend.
 */
import type { EntryModality } from '../sessionsList/timeline/timelineModel';
import type { InvitationLinkSettings } from '../directInvitation/invitationModel';
import type { AvatarChoice, AvatarIdentity } from '../../utils/avatarChoice';
import { clockRangeProblem } from './clockRange';
import {
	NEUTRAL_CALENDAR_SUMMARY,
	neutralCalendarUrl
} from '../../utils/neutralCalendarEvent';

/** ADR-032 §2a: the four kinds of a 1:1 appointment. */
export type AppointmentKind = 'onsite' | 'video' | 'phone' | 'chat';

export const APPOINTMENT_KINDS: AppointmentKind[] = [
	'video',
	'phone',
	'onsite',
	'chat'
];

/**
 * - `appointment`: a 1:1 appointment of a conversation.
 * - `group`: one date of a group chat series.
 * - `blocker`: time the counsellor blocked in ORISO.
 * - `busy`: busy time imported from the counsellor's own calendar (§5).
 */
/** 'absence': the counsellor's planned absence, whole days (ORISO-Frontend#2303). */
export type CalendarEntryType =
	| 'appointment'
	| 'group'
	| 'blocker'
	| 'busy'
	| 'absence';

export interface CalendarEntry {
	participantCount?: number;
	participants?: import('../../api/apiCalendar').CalendarParticipant[];
	id: string;
	type: CalendarEntryType;
	/** ISO date-time. */
	start: string;
	/** ISO date-time. */
	end: string;
	/** Counsellor whose calendar this entry belongs to. */
	ownerId: string;
	/** Appointments only. */
	kind?: AppointmentKind;
	/**
	 * Own entries: the advice seeker's username, the group name or the
	 * blocker note. Colleague entries: the username only when the Träger
	 * allows it, otherwise absent (§3).
	 */
	title?: string;
	sessionId?: number;
	/** On-site appointments: address of the counselling centre. */
	address?: string;
	/**
	 * UserService's verdict on whether this entry may be dragged. Absent in
	 * sample data, where the role and the owner decide.
	 */
	movable?: boolean;
	/** Whole day(s): shown in the all-day row, not across the time grid. */
	allDay?: boolean;
	/**
	 * FE#2287: an advice seeker's request waiting for this counsellor's
	 * confirmation. Drawn dashed like a move proposal and answered the same
	 * way; never moved.
	 */
	requested?: boolean;
	/**
	 * Own view only: an appointment with a colleague instead of an advice
	 * seeker (FE#2305). It has no conversation; it belongs to the private
	 * internal chat of the two.
	 */
	meeting?: ColleagueMeeting;
	/**
	 * Own view only: one appointment with several advice seekers
	 * (UserService#1845). Kept apart from `meeting`: other endpoints, and an
	 * advice seeker never learns who else is invited.
	 */
	group?: GroupAppointment;
	/**
	 * FE#2325: the person's real avatar, taken from the conversation of
	 * `sessionId`. Absent where no conversation is loaded; the calendar then
	 * shows initials in the person's tone.
	 */
	avatar?: CalendarPersonAvatar;
}

/**
 * Who a person's avatar is: the same inputs the conversation list hands the
 * shared `UserAvatar`, so the calendar shows the same animal or motif.
 */
export interface CalendarPersonAvatar {
	/** The key the derived animal comes from: the Matrix id, else the name. */
	userId: string;
	username: string;
	/** The avatar the person picked; null or absent for the derived one. */
	choice?: AvatarChoice | null;
}

/** The other side of an appointment between two counsellors. */
export interface ColleagueMeeting {
	colleagueId: string;
	invitees?: import('../../api/apiCalendar').CalendarInvitee[];
	colleagueName: string;
	/** `pending` until the invited counsellor accepts. */
	status: 'pending' | 'confirmed';
	/** The calendar's owner was invited and may accept or decline. */
	invited: boolean;
	matrixRoomId?: string;
	chatId?: number;
}

/** One appointment with several advice seekers (UserService#1845). */
export interface GroupAppointment {
	/**
	 * The calendar's owner is an invited advice seeker: answers, and joins
	 * once the counsellor opened the room. Else the owner organized it.
	 */
	invited: boolean;
	/**
	 * Organizer: nobody's answer is pending. Invited advice seeker: they
	 * accepted.
	 */
	confirmed: boolean;
	/** Organizer only: the invited conversations. */
	sessionIds?: number[];
	/** Organizer only: each invited person (id = session id) and their answer. */
	invitees?: import('../../api/apiCalendar').CalendarInvitee[];
}

/** "Gruppentermin": what the dialog hands over to create or move one. */
export interface GroupAppointmentDraft {
	sessionIds: number[];
	start: Date;
	end: Date;
	kind: AppointmentKind;
	title?: string;
}

/** Appointments made before the kind existed were video calls. */
export const DEFAULT_APPOINTMENT_KIND: AppointmentKind = 'video';

/**
 * A range from one local midnight to another (or to 23:59 of the last
 * day), which is how UserService stores an all-day blocker.
 */
export const isAllDayRange = (start: Date | string, end: Date | string) => {
	const s = new Date(start);
	const e = new Date(end);
	const midnight = (d: Date) =>
		d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0;
	const lastMinute = (d: Date) =>
		d.getHours() === 23 && d.getMinutes() === 59;
	return (
		midnight(s) &&
		e.getTime() > s.getTime() &&
		(midnight(e) || lastMinute(e))
	);
};

/** The location values UserService already stores (ADR-032 §2a). */
export type AppointmentLocation =
	| 'IN_PERSON'
	| 'VIDEO_CALL'
	| 'LINK'
	| 'PHONE_CALL'
	| 'USER_PHONE'
	| 'CHAT';

const KIND_BY_LOCATION: Record<AppointmentLocation, AppointmentKind> = {
	IN_PERSON: 'onsite',
	VIDEO_CALL: 'video',
	LINK: 'video',
	PHONE_CALL: 'phone',
	USER_PHONE: 'phone',
	CHAT: 'chat'
};

export const kindFromLocation = (
	location?: string | null
): AppointmentKind | undefined =>
	location ? KIND_BY_LOCATION[location as AppointmentLocation] : undefined;

/** The timeline's glyph set, so the calendar shows the same symbols. */
export const MODALITY_BY_KIND: Record<AppointmentKind, EntryModality> = {
	onsite: 'location',
	video: 'video',
	phone: 'audio',
	chat: 'chat'
};

/** ADR-032 §3: how far a Träger lets counsellors see colleagues' calendars. */
export type CalendarVisibilityScope = 'AGENCY' | 'TENANT' | 'PLATFORM';

export interface CalendarVisibility {
	scope: CalendarVisibilityScope;
	/** "Show advice-seeker usernames" — default off. */
	showUsernames: boolean;
}

export const DEFAULT_VISIBILITY: CalendarVisibility = {
	scope: 'AGENCY',
	showUsernames: false
};

/** How a colleague relates to the signed-in counsellor. */
export type ColleagueRelation = 'sameAgency' | 'sameTenant' | 'otherTenant';

export interface Colleague {
	id: string;
	displayName: string;
	/** Name of the colleague's counselling centre. */
	agencyName: string;
	/**
	 * Short code of the counselling centre, e.g. "BS-N". UserService does not
	 * send one yet; without it the full name is shown.
	 */
	agencyShort?: string;
	/**
	 * The username, which tells two of the same name apart (UserService#1663).
	 * Only colleagues of the own Träger carry it.
	 */
	secondaryLabel?: string;
	relation: ColleagueRelation;
	/**
	 * False: the Träger allows no internal chat with this colleague, so an
	 * appointment with them can only be on site (FE#2305). Absent: unknown,
	 * every kind is offered and UserService decides.
	 */
	internalChat?: boolean;
	/** #2744: the avatar the colleague picked (counsellor rules). */
	avatar?: AvatarIdentity;
}

export const repeatedColleagueNames = (colleagues: readonly Colleague[]) => {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	for (const { displayName } of colleagues) {
		if (seen.has(displayName)) repeated.add(displayName);
		seen.add(displayName);
	}
	return repeated;
};

const RELATIONS_IN_SCOPE: Record<CalendarVisibilityScope, ColleagueRelation[]> =
	{
		AGENCY: ['sameAgency'],
		TENANT: ['sameAgency', 'sameTenant'],
		PLATFORM: ['sameAgency', 'sameTenant', 'otherTenant']
	};

/**
 * Colleagues whose calendar the Träger's scope allows. UserService enforces
 * this; the frontend never receives the others. Storybook uses it to stand
 * in for that answer.
 */
export const colleaguesInScope = (
	colleagues: Colleague[],
	scope: CalendarVisibilityScope
) => colleagues.filter((c) => RELATIONS_IN_SCOPE[scope].includes(c.relation));

/**
 * What a colleague may see of someone else's entry (§3): time, busy and the
 * kind — plus the username if the Träger switched that on. Never a topic,
 * note, address or anything else.
 */
export const redactForColleague = (
	entry: CalendarEntry,
	visibility: CalendarVisibility
): CalendarEntry => ({
	id: entry.id,
	type: entry.type === 'busy' ? 'blocker' : entry.type,
	start: entry.start,
	end: entry.end,
	ownerId: entry.ownerId,
	kind: entry.kind,
	title:
		visibility.showUsernames && entry.type === 'appointment'
			? entry.title
			: undefined
});

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
	aStart < bEnd && bStart < aEnd;

/**
 * Own entries that collide with a proposed time. Appointments, group dates,
 * blockers and imported busy time all count; a moved entry never collides
 * with itself.
 */
export const findConflicts = (
	range: { start: Date | string; end: Date | string },
	entries: CalendarEntry[],
	ownerId: string,
	ignoreId?: string
) => {
	const start = new Date(range.start).getTime();
	const end = new Date(range.end).getTime();
	return entries.filter(
		(e) =>
			e.ownerId === ownerId &&
			e.id !== ignoreId &&
			overlaps(
				start,
				end,
				new Date(e.start).getTime(),
				new Date(e.end).getTime()
			)
	);
};

/**
 * Own entries that new drafts would overlap, by the rule the creation
 * dialogs show: `findConflicts`, where a blocker only collides with what is
 * not a blocker (BlockerDialog). Each entry once, in calendar order.
 */
export const draftConflicts = (
	drafts: Pick<AppointmentDraft, 'type' | 'start' | 'end'>[],
	entries: CalendarEntry[],
	ownerId: string
) => {
	const hit = new Set<string>();
	for (const draft of drafts)
		for (const other of findConflicts(draft, entries, ownerId))
			if (draft.type !== 'blocker' || other.type !== 'blocker')
				hit.add(other.id);
	return entries.filter((entry) => hit.has(entry.id));
};

/**
 * What stands against moving an entry to a new time (review 4577641945).
 * An appointment never moves into the past, as it cannot be created
 * there (UserService refuses it too). Own entries the new time overlaps
 * are named, so the page can ask first, as creating does; a blocker, like
 * a new one, only collides with what is not a blocker.
 */
export type MoveProblem =
	| { type: 'past' }
	| { type: 'conflict'; conflicts: CalendarEntry[] };

export const moveProblem = (
	entry: CalendarEntry,
	range: { start: Date; end: Date },
	entries: CalendarEntry[],
	ownerId: string,
	now: Date
): MoveProblem | null => {
	if (entry.type !== 'blocker' && range.start.getTime() < now.getTime())
		return { type: 'past' };
	const conflicts = findConflicts(range, entries, ownerId, entry.id).filter(
		(other) => entry.type !== 'blocker' || other.type !== 'blocker'
	);
	return conflicts.length ? { type: 'conflict', conflicts } : null;
};

/** The next own entries from now on, for "Als Nächstes". */
export const upcomingEntries = (
	entries: CalendarEntry[],
	ownerId: string,
	now: Date,
	limit = 5
) =>
	entries
		.filter(
			(e) =>
				e.ownerId === ownerId &&
				(e.type === 'appointment' || e.type === 'group') &&
				new Date(e.end).getTime() > now.getTime()
		)
		.sort(
			(a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
		)
		.slice(0, limit);

/** Running, or starting within the next 15 minutes. */
export const SOON_MINUTES = 15;
export const isSoon = (entry: CalendarEntry, now: Date) => {
	const start = new Date(entry.start).getTime();
	const end = new Date(entry.end).getTime();
	return (
		start - now.getTime() <= SOON_MINUTES * 60_000 && end > now.getTime()
	);
};

/**
 * The one own entry marked "Beginnt gleich": the first of "Als Nächstes"
 * (an appointment or a group date) when it is soon. The grid and the
 * side list mark the same one (review 4577641949).
 */
export const soonEntry = (
	entries: CalendarEntry[],
	ownerId: string,
	now: Date
): CalendarEntry | undefined => {
	const [next] = upcomingEntries(entries, ownerId, now, 1);
	return next && isSoon(next, now) ? next : undefined;
};

/**
 * ADR-032 §4: what an external calendar learns about an entry through the
 * subscription link. Neutral title, time and a link that needs a login.
 */
export const neutralFeedEvent = (entry: CalendarEntry, appUrl: string) => ({
	summary: NEUTRAL_CALENDAR_SUMMARY,
	start: entry.start,
	end: entry.end,
	url: neutralCalendarUrl(appUrl)
});

/** Entries the signed-in person may drag to a new time. */
export const isMovable = (
	entry: CalendarEntry,
	ownerId: string,
	role: CalendarRole
) =>
	entry.movable !== false &&
	role === 'consultant' &&
	entry.ownerId === ownerId &&
	(entry.type === 'appointment' || entry.type === 'blocker');

export type CalendarRole = 'consultant' | 'asker';

/** A conversation an appointment can belong to. */
export interface CalendarConversation {
	sessionId: number;
	/**
	 * The other person: the advice seeker's username for a counsellor, the
	 * counsellor's public name for an advice seeker.
	 */
	username: string;
	/**
	 * False for a deleted advice seeker or another counsellor's
	 * conversation: its appointments still show, but no new one is offered
	 * (test findings C1, C6). Absent means bookable.
	 */
	bookable?: boolean;
	/** FE#2325: the person's real avatar; see `CalendarEntry.avatar`. */
	avatar?: CalendarPersonAvatar;
	/**
	 * Second line in the person picker, e.g. "Schulden · 10965": tells two
	 * conversations with the same person apart.
	 */
	detail?: string;
}

export interface AppointmentDraft {
	type: 'appointment' | 'blocker';
	start: Date;
	end: Date;
	kind?: AppointmentKind;
	sessionId?: number;
	/** An appointment with this colleague instead of a conversation (FE#2305). */
	colleagueId?: string;
	colleagueIds?: string[];
	note?: string;
	/** Blockers only. */
	repeat?: BlockerRepeat;
	/** Blockers only: the whole day(s). */
	allDay?: boolean;
	/**
	 * Appointments only: "Weitere Personen per Link einladen" — the
	 * invitation that meets at this appointment (one flow with the 1:1).
	 */
	link?: InvitationLinkSettings;
}

/**
 * A blocker that repeats: every chosen weekday from the first day up to and
 * including `until` (Frank, 2026-11-14: "immer montags, fortlaufend").
 * Weekdays use JavaScript numbering, 0 = Sunday, 1 = Monday.
 */
export interface BlockerRepeat {
	weekdays: number[];
	until: Date;
}

/** Upper bound so a typo in "until" cannot create years of blockers. */
export const MAX_BLOCKER_OCCURRENCES = 120;

/** Local calendar days from the date of `start` to the date of `end`. */
export const daySpan = (start: Date, end: Date) => {
	const from = new Date(
		start.getFullYear(),
		start.getMonth(),
		start.getDate()
	);
	const to = new Date(end.getFullYear(), end.getMonth(), end.getDate());
	// A local day has 23, 24 or 25 hours; rounding absorbs the DST hour.
	return Math.round((to.getTime() - from.getTime()) / 86_400_000);
};

const isLocalMidnight = (date: Date) =>
	date.getHours() === 0 &&
	date.getMinutes() === 0 &&
	date.getSeconds() === 0 &&
	date.getMilliseconds() === 0;

/**
 * A selection of whole days, as the month view reports it: both ends at
 * local midnight, the end exclusive.
 */
export const isWholeDays = (range: { start: Date; end: Date }) =>
	range.end.getTime() > range.start.getTime() &&
	isLocalMidnight(range.start) &&
	isLocalMidnight(range.end);

/**
 * The single time ranges of a blocker series: same clock time on every
 * chosen weekday, starting with the first day, never more than `limit`
 * (default {@link MAX_BLOCKER_OCCURRENCES}). Each end is built from its own
 * local date and the first range's end clock time, so a range keeps its
 * clock times on a 23- or 25-hour day. A clock time the spring change skips
 * moves forward an hour, so such an occurrence can come out empty or
 * reversed: check the series with {@link hasEmptyOccurrence} before saving.
 */
export const expandBlocker = (
	first: { start: Date; end: Date },
	repeat?: BlockerRepeat,
	limit = MAX_BLOCKER_OCCURRENCES
): { start: Date; end: Date }[] => {
	if (!repeat || repeat.weekdays.length === 0) return [first];
	const span = daySpan(first.start, first.end);
	// Local date plus the first range's clock time, for day `offset`.
	const at = (clock: Date, offset: number) =>
		new Date(
			first.start.getFullYear(),
			first.start.getMonth(),
			first.start.getDate() + offset,
			clock.getHours(),
			clock.getMinutes(),
			clock.getSeconds(),
			clock.getMilliseconds()
		);
	const last = new Date(repeat.until);
	last.setHours(23, 59, 59, 999);
	const out: { start: Date; end: Date }[] = [];
	let offset = 0;
	let start = at(first.start, offset);
	while (start.getTime() <= last.getTime() && out.length < limit) {
		if (repeat.weekdays.includes(start.getDay()))
			out.push({ start, end: at(first.end, offset + span) });
		offset += 1;
		start = at(first.start, offset);
	}
	return out;
};

/**
 * True when a range of the series ends at or before its own start.
 *
 * Clock-gap policy (RFC 5545, 3.3.5): a local time inside the spring gap
 * moves forward by the gap, as `Date` does, so 02:30 on the change day is
 * 03:30. An occurrence that still has a length after that (02:30–04:00
 * becomes 03:30–04:00) is kept and saved; only one that comes out empty or
 * reversed (02:30–03:00 becomes 03:30–03:00) blocks the series.
 */
export const hasEmptyOccurrence = (ranges: { start: Date; end: Date }[]) =>
	ranges.some((range) => range.end.getTime() <= range.start.getTime());

/**
 * Why a draft cannot be saved yet, or undefined when it can. With
 * `maxMinutes`, a range the person picked is also refused past that length
 * (`tooLong`, see clockRange).
 */
export const draftError = (
	draft: Partial<AppointmentDraft>,
	now: Date,
	maxMinutes?: number
): 'incomplete' | 'past' | 'order' | 'tooLong' | 'conversation' | undefined => {
	if (!draft.start || !draft.end) return 'incomplete';
	if (draft.end.getTime() <= draft.start.getTime()) return 'order';
	if (
		maxMinutes !== undefined &&
		clockRangeProblem(draft.start, draft.end, maxMinutes) === 'tooLong'
	)
		return 'tooLong';
	if (draft.start.getTime() < now.getTime()) return 'past';
	if (
		draft.type === 'appointment' &&
		draft.sessionId === undefined &&
		!draft.colleagueId
	)
		return 'conversation';
	return undefined;
};

/**
 * What an entry move reports: `false`, a rejected promise or a promise of
 * `false` mean it was not stored and the entry goes back.
 */
export type MoveResult = void | boolean | Promise<unknown>;

const isPending = (result: MoveResult): result is Promise<unknown> =>
	!!result && typeof (result as Promise<unknown>).then === 'function';

/** Puts a dragged entry back when its move was refused or failed. */
export const settleMove = (result: MoveResult, revert: () => void) => {
	if (result === false) revert();
	else if (isPending(result))
		result.then(
			(stored) => {
				if (stored === false) revert();
			},
			() => revert()
		);
};

/**
 * One move per entry at a time: a drag of an entry whose earlier move is
 * still being stored goes straight back, so the earlier move's late failure
 * can never undo a later, accepted position.
 */
export const createMoveGuard = () => {
	const pending = new Set<string>();
	return (id: string, move: () => MoveResult, revert: () => void) => {
		if (pending.has(id)) {
			revert();
			return;
		}
		const result = move();
		if (isPending(result)) {
			pending.add(id);
			const release = () => {
				pending.delete(id);
			};
			result.then(release, release);
		}
		settleMove(result, revert);
	};
};

const clockTime = (minutes: number) =>
	`${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;

/**
 * The hours the day and week grid show: 07:00–21:00, widened to the full
 * hour around any entry outside them. An entry over midnight shows the
 * whole day. FullCalendar never shows an entry outside these hours.
 * All-day entries sit in the all-day row and widen nothing.
 */
export const visibleHours = (
	entries: Pick<CalendarEntry, 'start' | 'end' | 'allDay'>[],
	from = 7 * 60,
	to = 21 * 60
) => {
	let min = from;
	let max = to;
	entries.forEach((entry) => {
		if (entry.allDay) return;
		const start = new Date(entry.start);
		const end = new Date(entry.end);
		if (daySpan(start, new Date(end.getTime() - 1)) > 0) {
			min = 0;
			max = 24 * 60;
			return;
		}
		const startMinutes = start.getHours() * 60 + start.getMinutes();
		// Seconds count, so an end at 21:00:30 still widens to 22:00.
		const endMinutes =
			daySpan(start, end) > 0
				? 24 * 60
				: end.getHours() * 60 +
					end.getMinutes() +
					(end.getSeconds() * 1000 + end.getMilliseconds()) / 60_000;
		min = Math.min(min, Math.floor(startMinutes / 60) * 60);
		max = Math.max(max, Math.ceil(endMinutes / 60) * 60);
	});
	return { min: clockTime(min), max: clockTime(max) };
};
