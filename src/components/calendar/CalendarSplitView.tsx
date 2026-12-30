/**
 * "Nebeneinander": one column per person — the signed-in counsellor first,
 * then every colleague whose calendar is shown (Frank's prototype,
 * 2026-11-14). Columns are at least 210px wide; when they do not fit, they
 * scroll sideways with the shared hover arrows at the edges. Time in which
 * everybody is free (within one's working hours, day exceptions and public
 * holidays included) is marked "alle frei"; it counts every entry, also the
 * kinds the display filter hides. One's own column carries the grips of the
 * working day.
 *
 * - 1 day: one's own column, with the time axis, stays on the left while
 *   the colleagues scroll under it.
 * - 3 days (Frank, 2026-11-14): the columns are grouped by day — a day
 *   header over that day's people, a stronger line between days, "free for
 *   everyone" per day and each day with its own time axis; nothing sticks.
 *
 * FullCalendar has no resource columns in its MIT core, so this grid is our
 * own; it reads the same entries, classes and callbacks as `CalendarView`.
 */
import * as React from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tooltip } from '@mui/material';
import {
	HoverScrollArrows,
	stepTargetIndex,
	type ScrollDirection
} from '../hoverScrollArrows/HoverScrollArrows';
import type { CalendarEntry, CalendarRole, Colleague } from './calendarModel';
import { CalendarEntryGlyph, facetOf } from './CalendarEntryGlyph';
import type { MoveProposal } from './calendarActions';
import { freeForEveryone } from './calendarFreeTime';
import {
	dayEdgesOf,
	dayExceptionAllowed,
	gripEdges,
	effectiveDay,
	minutesOf,
	offRangesOf,
	type WorkingPlan
} from './calendarWorkingHours';
import {
	CalendarWorkGrip,
	type EdgeChange,
	type GripGeometry
} from './CalendarWorkGrip';
import type { PublicHoliday } from './calendarHolidays';
import { CalendarEntryPeek } from './CalendarEntryPeek';
import {
	ENTRY_DOT_AVATAR_PX,
	avatarToneClass,
	entryAvatarSize
} from './calendarAvatar';
import { CalendarPersonAvatar, ColleagueAvatar } from './CalendarPersonAvatar';
import {
	gridMinutes,
	type CalendarHighlight,
	type MenuAnchor
} from './CalendarView';
import {
	useEntryLabel,
	useProposalStatus,
	useRangeFormat
} from './useEntryLabel';
import { calendarLocale } from './calendarLocale';
import { SPLIT_SLOT_PX } from './calendarZoom';
/** The avatar in a column head (`.calendarSplit__avatar`, 28 px). */
const SPLIT_HEAD_AVATAR_PX = 28;

/** Height of an hour, unless the page zooms. */
export const SPLIT_HOUR_PX = SPLIT_SLOT_PX * 2;
const AXIS_PX = 52;
/** Frank: a column never gets narrower than this. */
export const SPLIT_COLUMN_MIN_PX = 210;
const SNAP_MINUTES = 15;
const DOUBLE_CLICK_MS = 230;

/** "1 Tag | 3 Tage" */
export const SPLIT_DAY_CHOICES = [1, 3] as const;
export type SplitDays = (typeof SPLIT_DAY_CHOICES)[number];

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
const dateKey = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
/**
 * Where `date` falls on the clock of `day`, in minutes: below 0 before
 * that day, 24 · 60 or more after it. Wall-clock time, not elapsed time,
 * so 08:30 sits at 08:30 on a 23- or 25-hour day too.
 */
const clockMinutes = (day: Date, date: Date) => {
	const days = Math.round(
		(startOfDay(date).getTime() - day.getTime()) / 86_400_000
	);
	return (
		days * 24 * 60 +
		date.getHours() * 60 +
		date.getMinutes() +
		Math.round(date.getSeconds() / 60)
	);
};
/** The local time `minutes` past the start of `day`. */
const atClock = (day: Date, minutes: number) => {
	const date = new Date(day);
	date.setHours(0, minutes, 0, 0);
	return date;
};

/**
 * Where a step of the side arrows can land. One day: each colleague
 * column's left edge, measured from the right edge of one's own sticky
 * column. Several days: every column's left edge (nothing sticks).
 */
export const splitColumnTargets = (track: HTMLElement) => {
	const max = Math.max(0, track.scrollWidth - track.clientWidth);
	const clamp = (x: number) => Math.min(max, Math.max(0, Math.round(x)));
	const grouped = track.querySelector(':scope > .calendarSplit__group');
	let targets: number[];
	if (grouped) {
		const origin =
			track.getBoundingClientRect().left +
			track.clientLeft -
			track.scrollLeft;
		targets = Array.from(
			track.querySelectorAll<HTMLElement>('.calendarSplit__column')
		).map((c) => clamp(c.getBoundingClientRect().left - origin));
	} else {
		const columns = Array.from(track.children) as HTMLElement[];
		const own = columns[0]?.offsetWidth ?? 0;
		targets = columns.slice(1).map((c) => clamp(c.offsetLeft - own));
	}
	return Array.from(new Set([0, ...targets, max])).sort((a, b) => a - b);
};

/** Side-by-side lanes for entries that overlap within one column. */
const layoutLanes = (entries: CalendarEntry[]) => {
	const sorted = [...entries].sort(
		(a, b) => new Date(a.start).getTime() - new Date(b.start).getTime()
	);
	const laneEnds: number[] = [];
	const lane = new Map<string, number>();
	for (const e of sorted) {
		const start = new Date(e.start).getTime();
		let index = laneEnds.findIndex((end) => end <= start);
		if (index === -1) index = laneEnds.push(0) - 1;
		laneEnds[index] = new Date(e.end).getTime();
		lane.set(e.id, index);
	}
	return { lane, lanes: Math.max(1, laneEnds.length) };
};

export interface SplitPerson {
	id: string;
	/** Colleagues only; one's own column has none. */
	colleague?: Colleague;
}

export interface CalendarSplitViewProps {
	/** The first day shown. */
	day: Date;
	/**
	 * Scroll so this time is near the top: an entry chosen in search or
	 * "Als Nächstes" (review 4594744890). Without it the day starts at 08:00.
	 */
	focusTime?: Date;
	/** How many days side by side; 1 keeps one's own column sticky. */
	days?: SplitDays;
	role: CalendarRole;
	ownerId: string;
	/** Colleagues whose calendars are shown, in that order. */
	colleagues: Colleague[];
	/** Every visible entry (own and colleagues'), already filtered. */
	entries: CalendarEntry[];
	/**
	 * Every entry of the people shown, unfiltered: "alle frei" must not
	 * count a hidden kind as free. Defaults to `entries`.
	 */
	busyEntries?: CalendarEntry[];
	/**
	 * Colleagues whose calendar did not load: their column says so, and no
	 * time is "alle frei" while one is missing (review 4575917303).
	 */
	unavailable?: string[];
	/**
	 * Of those, the ones whose calendar is still loading: their column
	 * says "wird geladen" instead (review 4576313280).
	 */
	loading?: string[];
	now: Date;
	/** Weekly hours, day exceptions and the holiday region. */
	workingPlan?: WorkingPlan;
	/**
	 * The saved hours did not load (or not yet): nothing is "alle frei",
	 * since free time would come from 08:00–18:00 instead of the saved
	 * hours, pauses, exceptions and holidays (review 4581640874).
	 */
	workingPlanUnknown?: boolean;
	/** A grip in one's own column was moved; without it none is drawn. */
	onEdgeChange?: (
		change: EdgeChange,
		anchor: { x: number; y: number }
	) => void;
	proposals?: { proposal: MoveProposal; entry: CalendarEntry }[];
	highlight?: CalendarHighlight | null;
	muted?: string[];
	/** Entries just created: they flash twice (prototype v17). */
	flashIds?: string[];
	/** Nobody shown yet: "Kolleg:innen wählen" opens the people menu. */
	onChoosePeople?: (event: React.MouseEvent<HTMLElement>) => void;
	onSelectRange?: (
		range: { start: Date; end: Date },
		anchor: { x: number; y: number }
	) => void;
	onEntryOpen?: (
		entry: CalendarEntry,
		anchor: MenuAnchor,
		mode: 'list' | 'move'
	) => void;
	onProposalOpen?: (proposal: MoveProposal, anchor: MenuAnchor) => void;
	/**
	 * Where the day starts scrolled to, in minutes since midnight; 08:00
	 * without it. A band's "Kalender ansehen" starts an hour before it.
	 */
	startMinutes?: number;
	/** The colleague a band's "Kalender ansehen" asked for: marked. */
	markedOwner?: string;
	/** Height of an hour in px (the page's zoom). */
	hourPx?: number;
}

/** One day of the grid, with what it shows. */
interface SplitDay {
	day: Date;
	end: Date;
	key: string;
	entries: CalendarEntry[];
	free: { start: Date; end: Date }[];
	offHours: { from: number; to: number; kind: 'off' | 'break' }[];
	holiday?: PublicHoliday;
}

/** One's own body column, for dragging a grip. */
const measureBody =
	(firstMinute: number, lastMinute: number) =>
	(grip: HTMLElement): GripGeometry | null => {
		const body = grip.closest<HTMLElement>('.calendarSplit__body');
		if (!body) return null;
		const rect = body.getBoundingClientRect();
		return {
			top: rect.top,
			left: rect.left,
			width: rect.width,
			height: rect.height,
			firstMinute,
			lastMinute
		};
	};

export const CalendarSplitView = ({
	day: dayInput,
	focusTime,
	days = 1,
	role,
	ownerId,
	colleagues,
	entries,
	busyEntries,
	unavailable = [],
	loading = [],
	now,
	workingPlan,
	workingPlanUnknown = false,
	onEdgeChange,
	proposals = [],
	highlight,
	muted = [],
	flashIds = [],
	onChoosePeople,
	onSelectRange,
	onEntryOpen,
	onProposalOpen,
	startMinutes,
	markedOwner,
	hourPx = SPLIT_HOUR_PX
}: CalendarSplitViewProps) => {
	const { t, i18n } = useTranslation();
	// The same hours as the time grid: no entry and no proposal falls
	// outside them.
	const { firstMinute, lastMinute } = useMemo(
		() => gridMinutes(entries, workingPlan, proposals),
		[entries, workingPlan, proposals]
	);
	const toPx = (minutes: number) => ((minutes - firstMinute) / 60) * hourPx;
	const clampMinutes = (m: number) =>
		Math.min(lastMinute, Math.max(firstMinute, m));
	const measure = useMemo(
		() => measureBody(firstMinute, lastMinute),
		[firstMinute, lastMinute]
	);
	const label = useEntryLabel();
	const rangeFormat = useRangeFormat();
	const proposalStatus = useProposalStatus(ownerId);
	const locale = calendarLocale(i18n.language);
	const first = useMemo(() => startOfDay(dayInput), [dayInput]);
	const grouped = days > 1;
	const scrollRef = useRef<HTMLDivElement>(null);
	const [ownWidth, setOwnWidth] = useState(AXIS_PX + SPLIT_COLUMN_MIN_PX);
	const [selection, setSelection] = useState<{
		day: number;
		from: number;
		to: number;
	} | null>(null);
	const clickTimer = useRef<number | undefined>(undefined);
	useEffect(() => () => window.clearTimeout(clickTimer.current), []);

	// All-day entries make a column's head taller. Every head takes the
	// height of the tallest, so the timed bodies start at the same offset
	// and 10:00 is level across columns (review 4574775727).
	const evenHeads = useRef(() => {
		const track = scrollRef.current;
		if (!track) return;
		const heads = Array.from(
			track.querySelectorAll<HTMLElement>('.calendarSplit__head')
		);
		heads.forEach((head) => {
			head.style.minHeight = '';
		});
		const tallest = Math.max(0, ...heads.map((head) => head.offsetHeight));
		if (tallest > 0)
			heads.forEach((head) => {
				head.style.minHeight = `${tallest}px`;
			});
	});
	useLayoutEffect(() => evenHeads.current());
	useEffect(() => {
		const track = scrollRef.current;
		if (!track || typeof ResizeObserver === 'undefined') return undefined;
		// Narrower columns wrap their heads onto more lines.
		const observer = new ResizeObserver(() => evenHeads.current());
		observer.observe(track);
		return () => observer.disconnect();
	}, []);

	const people: SplitPerson[] = [
		{ id: ownerId },
		...colleagues.map((c) => ({ id: c.id, colleague: c }))
	];
	// A shown calendar is missing or still loading, one's own included:
	// nobody is known to be free (reviews 4575917303, 4576368852).
	const unknownIds = new Set(unavailable);
	const missing =
		workingPlanUnknown || people.some((p) => unknownIds.has(p.id));
	const shownDays: SplitDay[] = useMemo(
		() =>
			Array.from({ length: days }, (_, i) => {
				const day = addDays(first, i);
				const end = addDays(day, 1);
				const plan = workingPlan ?? { hours: [] };
				const offHours = offRangesOf(day, plan)
					.map((r) => ({
						from: Math.min(
							lastMinute,
							Math.max(firstMinute, r.from)
						),
						to: Math.min(lastMinute, Math.max(firstMinute, r.to)),
						kind: r.kind
					}))
					.filter((r) => r.to > r.from);
				return {
					day,
					end,
					key: dateKey(day),
					entries: entries.filter(
						(e) => new Date(e.start) < end && new Date(e.end) > day
					),
					// Unknown is not free: nothing is "alle frei" while a
					// shown calendar is missing.
					free: missing
						? []
						: freeForEveryone({
								entries: busyEntries ?? entries,
								people: [
									ownerId,
									...colleagues.map((c) => c.id)
								],
								day,
								hours: plan,
								now
							}),
					offHours,
					holiday: effectiveDay(day, plan).holiday
				};
			}),
		[
			first,
			days,
			entries,
			busyEntries,
			missing,
			ownerId,
			colleagues,
			workingPlan,
			now,
			firstMinute,
			lastMinute
		]
	);
	const overlaps = (d: SplitDay, e: { start: string; end: string }) =>
		new Date(e.start) < d.end && new Date(e.end) > d.day;

	useEffect(() => {
		const own = scrollRef.current?.firstElementChild as HTMLElement | null;
		if (!own || typeof ResizeObserver === 'undefined') return undefined;
		let frame = 0;
		const observer = new ResizeObserver(() => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => setOwnWidth(own.offsetWidth));
		});
		observer.observe(own);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
		};
	}, [grouped]);

	// Start the day at 08:00, like the time grid, or at the chosen time (an
	// entry from search or "Als Nächstes", or a band); a marked colleague's
	// column comes into view next to one's own.
	const focusMinutes = focusTime
		? focusTime.getHours() * 60 + focusTime.getMinutes()
		: (startMinutes ?? 8 * 60);
	useEffect(() => {
		const track = scrollRef.current;
		track?.scrollTo({ top: Math.max(0, toPx(focusMinutes)) });
		const marked = track?.querySelector<HTMLElement>(
			'.calendarSplit__column--marked'
		);
		if (!track || !marked) return;
		const sticky = grouped
			? 0
			: ((track.firstElementChild as HTMLElement | null)?.offsetWidth ??
				0);
		const left = marked.offsetLeft - sticky;
		const shown =
			left >= track.scrollLeft &&
			left + marked.offsetWidth <=
				track.scrollLeft + track.clientWidth - sticky;
		if (!shown) track.scrollTo({ left: Math.max(0, left) });
		// Only on mount and for a new focus; zooming keeps its own place.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [focusTime?.getTime()]);

	const step = (direction: ScrollDirection) => {
		const track = scrollRef.current;
		if (!track) return;
		const targets = splitColumnTargets(track);
		const index = stepTargetIndex(targets, track.scrollLeft, direction);
		if (index !== null)
			track.scrollTo({ left: targets[index], behavior: 'smooth' });
	};

	const open = (
		event: React.MouseEvent<HTMLElement>,
		entry: CalendarEntry,
		proposal?: MoveProposal
	) => {
		event.stopPropagation();
		const el = event.currentTarget;
		window.clearTimeout(clickTimer.current);
		if (proposal) {
			onProposalOpen?.(proposal, el);
			return;
		}
		if (event.detail >= 2) onEntryOpen?.(entry, el, 'move');
		else if (event.detail === 0) onEntryOpen?.(entry, el, 'list');
		else
			clickTimer.current = window.setTimeout(
				() => onEntryOpen?.(entry, el, 'list'),
				DOUBLE_CLICK_MS
			);
	};

	const minuteAt = (event: React.PointerEvent<HTMLElement>) => {
		const bounds = event.currentTarget.getBoundingClientRect();
		const minutes =
			firstMinute + ((event.clientY - bounds.top) / hourPx) * 60;
		return clampMinutes(Math.floor(minutes / SNAP_MINUTES) * SNAP_MINUTES);
	};

	const selectable = role === 'consultant' && !!onSelectRange;
	/** Dragging over free time in one's own column of that day. */
	const ownBodyEvents = (day: Date) =>
		selectable
			? {
					onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
						if (event.button !== 0) return;
						if ((event.target as HTMLElement).closest('.calEntry'))
							return;
						event.currentTarget.setPointerCapture?.(
							event.pointerId
						);
						const at = minuteAt(event);
						setSelection({ day: day.getTime(), from: at, to: at });
					},
					onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
						if (!selection) return;
						const at = minuteAt(event);
						setSelection((s) => (s ? { ...s, to: at } : s));
					},
					onPointerUp: (event: React.PointerEvent<HTMLElement>) => {
						if (!selection) return;
						const a = Math.min(selection.from, selection.to);
						let b = Math.max(selection.from, selection.to);
						if (b - a < SNAP_MINUTES) b = a + 60;
						else b += SNAP_MINUTES;
						const selected = new Date(selection.day);
						const start = atClock(selected, a);
						const end = atClock(selected, b);
						setSelection(null);
						// A selection with an end inside the hour the spring
						// clock change skips offers nothing: both times must
						// keep the clock time chosen. A selection that only
						// spans the gap (01:30–04:00) keeps both ends and is
						// offered (review 4576421331). On purpose stricter
						// than a repeating blocker, whose occurrence may move
						// forward by the gap (review 4575941074).
						const keeps = (date: Date, minutes: number) =>
							date.getHours() * 60 + date.getMinutes() ===
							minutes % (24 * 60);
						if (
							!keeps(start, a) ||
							!keeps(end, b) ||
							end.getTime() <= start.getTime()
						)
							return;
						onSelectRange?.(
							{ start, end },
							{ x: event.clientX, y: event.clientY }
						);
					},
					onPointerCancel: () => setSelection(null)
				}
			: {};

	const renderEntry = (
		day: Date,
		entry: CalendarEntry,
		lane: number,
		lanes: number,
		proposal?: MoveProposal
	) => {
		const from = clampMinutes(
			Math.max(
				0,
				clockMinutes(day, new Date(proposal?.start ?? entry.start))
			)
		);
		const to = clampMinutes(
			Math.min(
				24 * 60,
				clockMinutes(day, new Date(proposal?.end ?? entry.end))
			)
		);
		if (to <= from) return null;
		const colleague = entry.ownerId !== ownerId;
		const facet = facetOf(entry);
		const dimmed =
			(highlight?.owner && highlight.owner !== entry.ownerId) ||
			(highlight?.facet && highlight.facet !== facet);
		const className = [
			'calEntry',
			'calendarSplit__entry',
			`calEntry--${entry.type}`,
			`calEntry--k-${facet}`,
			colleague && 'calEntry--colleague',
			(proposal || entry.requested) && 'calEntry--proposal',
			!proposal && entry.requested && 'calEntry--requested',
			!proposal &&
				!colleague &&
				flashIds.includes(entry.id) &&
				'calEntry--flash',
			dimmed && 'calEntry--dimmed',
			muted.includes(entry.ownerId) && 'calEntry--muted'
		]
			.filter(Boolean)
			.join(' ');
		const clock = new Intl.DateTimeFormat(locale, {
			hour: '2-digit',
			minute: '2-digit'
		});
		// As in the day grid (prototype v17): the advice seeker's avatar on
		// one's own appointment, "10:00–11:00" below from 45 minutes; the
		// column already says whose an entry is.
		const avatarName =
			!colleague && !proposal && entry.type === 'appointment'
				? entry.title
				: undefined;
		const rangeShown =
			!proposal &&
			!entry.allDay &&
			new Date(entry.end).getTime() - new Date(entry.start).getTime() >=
				45 * 60_000;
		// The name says the time even when the box is too short to show it,
		// as in the day grid (review 4589304613).
		const name = [
			proposal
				? `${t('calendar.proposal.label')} · ${proposalStatus(proposal)}`
				: entry.requested
					? `${label(entry, colleague)} · ${t('calendar.appointmentRequest.status')}`
					: label(entry, colleague),
			colleague
				? colleagues.find((c) => c.id === entry.ownerId)?.displayName
				: '',
			entry.allDay
				? t('calendar.allDay')
				: rangeFormat(
						proposal?.start ?? entry.start,
						proposal?.end ?? entry.end
					)
		]
			.filter(Boolean)
			.join(', ');
		const avatarSize = entryAvatarSize(
			'timeGrid',
			(new Date(entry.end).getTime() - new Date(entry.start).getTime()) /
				60_000,
			hourPx / 2
		);
		const avatar = avatarName && (
			<CalendarPersonAvatar
				className="calEntry__avatar"
				name={avatarName}
				avatar={entry.avatar}
				size={avatarSize}
			/>
		);
		// FE#2325: as in the day grid, a 32 px avatar leads a box high
		// enough for it.
		const lead = !!avatar && avatarSize > ENTRY_DOT_AVATAR_PX;
		const body = (
			<>
				<span className="calEntry__line">
					{!lead && avatar}
					<span className="calEntry__icon">
						<CalendarEntryGlyph
							entry={entry}
							colleague={colleague}
						/>
					</span>
					<span className="calEntry__title">
						{proposal
							? t('calendar.proposal.label')
							: label(entry, colleague)}
					</span>
				</span>
				{proposal && (
					<span className="calEntry__status">
						{proposalStatus(proposal)}
					</span>
				)}
				{!proposal && entry.requested && (
					<span className="calEntry__status">
						{t('calendar.appointmentRequest.status')}
					</span>
				)}
				{rangeShown && (
					<span className="calEntry__range">
						{clock.format(new Date(entry.start))}–
						{clock.format(new Date(entry.end))}
					</span>
				)}
			</>
		);
		const button = (
			<button
				key={proposal ? `p-${proposal.id}` : entry.id}
				type="button"
				className={className}
				aria-label={name}
				style={{
					top: toPx(from),
					height: Math.max(18, toPx(to) - toPx(from) - 2),
					left: `calc(${(lane / lanes) * 100}% + 2px)`,
					width: `calc(${100 / lanes}% - 4px)`
				}}
				onClick={(event) => open(event, entry, proposal)}
				data-entry-id={entry.id}
				data-cy={`calendar-split-entry-${entry.id}`}
			>
				{lead ? (
					<span className="calEntry__inner calEntry__inner--lead">
						{avatar}
						<span className="calEntry__body">{body}</span>
					</span>
				) : (
					<span className="calEntry__inner">{body}</span>
				)}
			</button>
		);
		if (!colleague && !proposal) return button;
		return (
			<Tooltip
				key={proposal ? `p-${proposal.id}` : entry.id}
				enterDelay={0}
				enterNextDelay={0}
				placement="top-start"
				slotProps={{ tooltip: { className: 'calendarPeekTooltip' } }}
				title={
					<CalendarEntryPeek
						variant="tip"
						entry={entry}
						proposal={proposal}
						proposalStatus={
							proposal ? proposalStatus(proposal) : undefined
						}
						colleague={colleagues.find(
							(c) => c.id === entry.ownerId
						)}
					/>
				}
			>
				{button}
			</Tooltip>
		);
	};

	const firstHour = firstMinute / 60;
	const hours = Array.from(
		{ length: (lastMinute - firstMinute) / 60 },
		(_, i) => firstHour + i
	);
	const hourFormat = new Intl.DateTimeFormat(locale, {
		hour: '2-digit',
		minute: '2-digit'
	});
	const today = startOfDay(now).getTime();
	const dayHeadFormat = new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		day: '2-digit',
		month: '2-digit'
	});

	/** The grips of one's own working day, where they fall in the grid. */
	const edgeGrips = (d: SplitDay) => {
		// Only dates whose own hours UserService keeps and shows (review
		// 4577586484).
		if (!dayExceptionAllowed(d.day, now)) return null;
		const edges = workingPlan ? dayEdgesOf(d.day, workingPlan) : null;
		if (!edges || !onEdgeChange) return null;
		return gripEdges(edges).map(({ edge, time }) => {
			const minutes = minutesOf(time);
			if (minutes < firstMinute || minutes > lastMinute) return null;
			return (
				<CalendarWorkGrip
					key={edge}
					edge={edge}
					day={d.day}
					time={time}
					windows={edges.windows}
					exception={edges.exception}
					measure={measure}
					onChange={onEdgeChange}
					style={{ top: toPx(minutes) }}
				/>
			);
		});
	};

	const column = (person: SplitPerson, index: number, d: SplitDay) => {
		const { day } = d;
		const own = index === 0;
		const sticky = own && !grouped;
		const isToday = today === day.getTime();
		const nowMinutes = clockMinutes(day, now);
		const mine = d.entries.filter((e) => e.ownerId === person.id);
		const timed = mine.filter((e) => !e.allDay);
		const allDay = mine.filter((e) => e.allDay);
		const ownProposals = proposals.filter(
			(p) => p.entry.ownerId === person.id && overlaps(d, p.proposal)
		);
		const { lane, lanes } = layoutLanes([
			...timed,
			...ownProposals.map((p) => ({
				...p.entry,
				id: `p-${p.proposal.id}`,
				start: p.proposal.start,
				end: p.proposal.end
			}))
		]);
		const name = person.colleague?.displayName ?? t('calendar.people.me');
		const marked = !own && person.id === markedOwner;
		return (
			<div
				key={person.id}
				className={[
					'calendarSplit__column',
					own && 'calendarSplit__column--own',
					sticky && 'calendarSplit__column--sticky',
					marked && 'calendarSplit__column--marked'
				]
					.filter(Boolean)
					.join(' ')}
				style={{
					minWidth: (own ? AXIS_PX : 0) + SPLIT_COLUMN_MIN_PX
				}}
				data-day={d.key}
				data-cy={
					grouped
						? `calendar-split-column-${person.id}-${d.key}`
						: `calendar-split-column-${person.id}`
				}
			>
				<div className="calendarSplit__head">
					{own && <span className="calendarSplit__axisHead" />}
					<div
						className="calendarSplit__person"
						aria-current={marked || undefined}
					>
						{person.colleague ? (
							<ColleagueAvatar
								className="calendarSplit__avatar"
								colleague={person.colleague}
								size={SPLIT_HEAD_AVATAR_PX}
							/>
						) : (
							<span
								className={`calendarSplit__avatar ${avatarToneClass(name, true)}`}
								aria-hidden="true"
							>
								{t('calendar.people.meAvatar')}
							</span>
						)}
						<span className="calendarSplit__name">{name}</span>
						{unknownIds.has(person.id) &&
							(loading.includes(person.id) ? (
								<span className="calendarSplit__unloaded calendarSplit__unloaded--loading">
									{t('calendar.colleagueLoadingShort')}
								</span>
							) : (
								<span className="calendarSplit__unloaded">
									{t('calendar.colleagueFailedShort')}
								</span>
							))}
						{person.colleague?.agencyShort && (
							<span
								className="calendarSplit__agency"
								title={person.colleague.agencyName}
							>
								{person.colleague.agencyShort}
							</span>
						)}
					</div>
					{own && d.holiday && (
						<div className="calendarSplit__holiday">
							{t('calendar.holidays.label', {
								name: t(
									`calendar.holidays.names.${d.holiday.key}`,
									{
										defaultValue: d.holiday.name
									}
								)
							})}
						</div>
					)}
					{allDay.length > 0 && (
						<div className="calendarSplit__allDay">
							{allDay.map((e) => (
								<button
									key={e.id}
									type="button"
									className={`calEntry calEntry--${e.type} calEntry--k-${facetOf(e)}${own ? '' : ' calEntry--colleague'}`}
									onClick={(event) => open(event, e)}
								>
									<span className="calEntry__inner">
										<span className="calEntry__title">
											{label(e, !own)} ·{' '}
											{t('calendar.allDay')}
										</span>
									</span>
								</button>
							))}
						</div>
					)}
				</div>
				<div className="calendarSplit__bodyRow">
					{own && (
						<div className="calendarSplit__axis" aria-hidden="true">
							{hours.map((h) => (
								<span
									key={h}
									className="calendarSplit__hour"
									style={{ top: (h - firstHour) * hourPx }}
								>
									{hourFormat.format(atClock(day, h * 60))}
								</span>
							))}
						</div>
					)}
					<div
						className="calendarSplit__body"
						style={{ height: toPx(lastMinute) }}
						{...(own ? ownBodyEvents(day) : {})}
					>
						{hours.map((h) => (
							<span
								key={h}
								className="calendarSplit__line"
								style={{ top: (h - firstHour) * hourPx }}
							/>
						))}
						{/* One's own working hours and pause; a colleague's
							column is not shaded with them (Frank, 2026-11-17). */}
						{own &&
							d.offHours.map((o) => (
								<span
									key={`off-${o.from}`}
									className={`calendarSplit__offHours${o.kind === 'break' ? ' calendarSplit__offHours--break' : ''}`}
									style={{
										top: toPx(o.from),
										height: toPx(o.to) - toPx(o.from)
									}}
								/>
							))}
						{own && onEdgeChange && edgeGrips(d)}
						{d.free.map((f) => {
							const from = clampMinutes(
								clockMinutes(day, f.start)
							);
							const to = clampMinutes(clockMinutes(day, f.end));
							if (to <= from) return null;
							return (
								<span
									key={`free-${f.start.getTime()}`}
									className="calendarSplit__free"
									style={{
										top: toPx(from),
										height: toPx(to) - toPx(from)
									}}
								>
									{own && to - from >= 30 && (
										<span className="calendarSplit__freeLabel">
											{t('calendar.split.free')}
										</span>
									)}
								</span>
							);
						})}
						{selection &&
							own &&
							selection.day === day.getTime() && (
								<span
									className="calendarSplit__selection"
									style={{
										top: toPx(
											Math.min(
												selection.from,
												selection.to
											)
										),
										height:
											(Math.abs(
												selection.to - selection.from
											) /
												60) *
												hourPx +
											(hourPx * SNAP_MINUTES) / 60
									}}
								/>
							)}
						{isToday &&
							nowMinutes >= firstMinute &&
							nowMinutes <= lastMinute && (
								<span
									className="calendarSplit__now"
									style={{ top: toPx(nowMinutes) }}
								/>
							)}
						{timed.map((e) =>
							renderEntry(day, e, lane.get(e.id) ?? 0, lanes)
						)}
						{ownProposals.map((p) =>
							renderEntry(
								day,
								p.entry,
								lane.get(`p-${p.proposal.id}`) ?? 0,
								lanes,
								p.proposal
							)
						)}
					</div>
				</div>
			</div>
		);
	};

	return (
		<div className="calendarSplit" data-testid="calendar-split-view">
			<HoverScrollArrows
				targetRef={scrollRef}
				targets={splitColumnTargets}
				onStep={step}
				startInset={grouped ? 0 : ownWidth}
				edgeZone={96}
				data-cy="calendar-split-arrows"
				sx={{ flex: 1, minHeight: 0 }}
			>
				<div
					ref={scrollRef}
					className={`calendarSplit__scroll${grouped ? ' calendarSplit__scroll--days' : ''}`}
					role="group"
					aria-label={t('calendar.split.label')}
				>
					{grouped
						? shownDays.map((d) => {
								const head = dayHeadFormat.format(d.day);
								return (
									<section
										key={d.key}
										className={`calendarSplit__group${today === d.day.getTime() ? ' calendarSplit__group--today' : ''}`}
										aria-label={head}
										data-cy={`calendar-split-day-${d.key}`}
									>
										<div className="calendarSplit__groupHead">
											{head}
										</div>
										<div className="calendarSplit__groupColumns">
											{people.map((p, i) =>
												column(p, i, d)
											)}
										</div>
									</section>
								);
							})
						: people.map((p, i) => column(p, i, shownDays[0]))}
				</div>
			</HoverScrollArrows>
			{colleagues.length === 0 && (
				<div className="calendarSplit__empty">
					<p>{t('calendar.split.empty')}</p>
					{onChoosePeople && (
						<button
							type="button"
							className="calendarSplit__choose"
							aria-haspopup="menu"
							onClick={onChoosePeople}
							data-cy="calendar-split-choose"
						>
							{t('calendar.split.choose')}
						</button>
					)}
				</div>
			)}
		</div>
	);
};
