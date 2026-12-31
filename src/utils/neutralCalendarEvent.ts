/**
 * ADR-032 §4, #1050: what an external calendar may learn about an ORISO
 * appointment. A calendar file or feed leaves ORISO (Google, Outlook,
 * phones), so it carries this neutral title, the time and a link that needs
 * a login: no name, no topic, no note, no place.
 *
 * The counsellor's subscription feed (UserService `CalendarFeedService`)
 * writes the same title and link; keep the two in step.
 */
export const NEUTRAL_CALENDAR_SUMMARY = 'ORISO-Termin';

/** The signed-in calendar ("Meine Termine"), for both roles. */
export const NEUTRAL_CALENDAR_PATH = '/booking/events';

export const neutralCalendarUrl = (appUrl: string) =>
	`${appUrl.replace(/\/+$/, '')}${NEUTRAL_CALENDAR_PATH}`;
