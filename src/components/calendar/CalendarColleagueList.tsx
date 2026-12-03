/**
 * FE#2597 *34 part 3 (Frank, 30 Nov: "Eigene Spalte daneben"): in the list
 * view, every colleague who is shown gets a column of their own next to
 * one's own list — the same days, each entry with its time. A row opens the
 * Termin-Info like a row of one's own list.
 *
 * Colleague entries arrive already redacted by UserService: without the
 * Träger's permission they carry no name, and the row says "Belegt".
 */
import * as React from 'react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalendarEntry, Colleague } from './calendarModel';
import { CalendarEntryGlyph } from './CalendarEntryGlyph';
import { avatarToneClass } from './calendarAvatar';
import { ColleagueAvatar } from './CalendarPersonAvatar';
import { calendarLocale } from './calendarLocale';
import { useEntryLabel } from './useEntryLabel';

/** One's own column never gets narrower than this … */
export const OWN_LIST_COLUMN_MIN_PX = 360;
/** … and a colleague's column never narrower than this. */
export const COLLEAGUE_LIST_COLUMN_MIN_PX = 200;

const startOfDay = (date: Date) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate());
/** The next calendar day, also across a change to or from summer time. */
const nextDay = (day: Date) =>
	new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);

/** The days of [start, end) that have entries, each with its entries. */
export const listDays = (
	entries: CalendarEntry[],
	start: Date,
	end: Date
): { day: Date; entries: CalendarEntry[] }[] => {
	const days: { day: Date; entries: CalendarEntry[] }[] = [];
	for (
		let day = startOfDay(start);
		day.getTime() < end.getTime();
		day = nextDay(day)
	) {
		const next = nextDay(day);
		const onDay = entries
			.filter((entry) => {
				const s = new Date(entry.start).getTime();
				const e = new Date(entry.end).getTime();
				// A timed entry belongs to every day it runs into (an end at
				// midnight stays off the next day), like FullCalendar's list;
				// an all-day entry to every day it covers.
				return entry.allDay
					? s < next.getTime() && e > day.getTime()
					: s < next.getTime() &&
							(s >= day.getTime() || e > day.getTime());
			})
			.sort(
				(a, b) =>
					Number(!a.allDay) - Number(!b.allDay) ||
					new Date(a.start).getTime() - new Date(b.start).getTime()
			);
		if (onDay.length > 0) days.push({ day, entries: onDay });
	}
	return days;
};

/** The avatar and name over a column; "Ich" over one's own. */
export const CalendarColumnHead = ({
	colleague
}: {
	colleague?: Colleague;
}) => {
	const { t } = useTranslation();
	const name = colleague?.displayName ?? '';
	return (
		<div className="calendarColumn__head">
			{colleague ? (
				<ColleagueAvatar
					colleague={colleague}
					size={24}
					className="calendarStage__personAvatar"
				/>
			) : (
				<span
					className={`calendarStage__personAvatar ${avatarToneClass(name, true)}`}
					aria-hidden="true"
				>
					{t('calendar.people.meAvatar')}
				</span>
			)}
			<span className="calendarColumn__name">
				{colleague ? name : t('calendar.people.me')}
			</span>
			{colleague && (
				<span className="calendarStage__agency">
					{colleague.agencyShort ?? colleague.agencyName}
				</span>
			)}
		</div>
	);
};

export interface CalendarColleagueListProps {
	colleague: Colleague;
	/** This colleague's entries; others are left out. */
	entries: CalendarEntry[];
	/** The range the list view shows, as FullCalendar reports it. */
	start: Date;
	end: Date;
	/** The colleague's calendar is still on its way or did not load. */
	state?: 'loading' | 'failed';
	onEntryOpen: (entry: CalendarEntry, el: HTMLElement) => void;
}

export const CalendarColleagueList = ({
	colleague,
	entries,
	start,
	end,
	state,
	onEntryOpen
}: CalendarColleagueListProps) => {
	const { t, i18n } = useTranslation();
	const label = useEntryLabel();
	const locale = calendarLocale(i18n.language);
	const own = useMemo(
		() => entries.filter((entry) => entry.ownerId === colleague.id),
		[entries, colleague.id]
	);
	const days = useMemo(() => listDays(own, start, end), [own, start, end]);
	const dayFormat = new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		day: 'numeric',
		month: 'long'
	});
	const time = new Intl.DateTimeFormat(locale, {
		hour: '2-digit',
		minute: '2-digit'
	});

	return (
		<section
			className="calendarColumn"
			aria-label={t('calendar.list.columnOf', {
				name: colleague.displayName
			})}
			data-cy={`calendar-list-column-${colleague.id}`}
		>
			<CalendarColumnHead colleague={colleague} />
			<div className="calendarColumn__body">
				{state ? (
					<output className="calendarColumn__note">
						{t(
							state === 'loading'
								? 'calendar.colleagueLoadingShort'
								: 'calendar.colleagueFailedShort'
						)}
					</output>
				) : days.length === 0 ? (
					<p className="calendarColumn__note">
						{t('calendar.list.empty')}
					</p>
				) : (
					days.map(({ day, entries: onDay }) => (
						<div
							key={day.getTime()}
							className="calendarColumn__day"
						>
							<h3 className="calendarColumn__dayHead">
								{dayFormat.format(day)}
							</h3>
							<ul className="calendarColumn__rows">
								{onDay.map((entry) => (
									<li key={entry.id}>
										<button
											type="button"
											className="calendarColumn__row"
											onClick={(event) =>
												onEntryOpen(
													entry,
													event.currentTarget
												)
											}
											data-cy={`calendar-list-column-entry-${entry.id}`}
										>
											<span className="calEntry__listTime">
												{entry.allDay
													? t('calendar.list.allDay')
													: `${time.format(new Date(entry.start))}–${time.format(new Date(entry.end))}`}
											</span>
											<span className="calendarColumn__glyph">
												<CalendarEntryGlyph
													entry={entry}
													colleague
												/>
											</span>
											<span className="calendarColumn__label">
												{label(entry, true)}
											</span>
										</button>
									</li>
								))}
							</ul>
						</div>
					))
				)}
			</div>
		</section>
	);
};
