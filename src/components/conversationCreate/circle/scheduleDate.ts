/**
 * The chosen circle date as the reader says it ("1. Dezember 2026",
 * "December 1, 2026"). dayjs formats month names in its global locale, which
 * the app never sets, so German counsellors read "December"; Intl follows the
 * UI language instead. `isoDate` is a calendar day (YYYY-MM-DD) and is read
 * at local noon so no time zone moves it to another day.
 */
export const formatScheduleDate = (isoDate: string, locale: string): string =>
	new Intl.DateTimeFormat(locale, {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	}).format(new Date(`${isoDate}T12:00:00`));
