export const toSeriesApiTimestamp = (date: Date): string => date.toISOString();

/**
 * #2787: how far back the list asks for group occurrences. The server keeps
 * only occurrences that START inside the window (`ChatOccurrenceProjector`),
 * so a window opening at "now" dropped a circle the minute it was due, before
 * anyone had opened it, and its owner could no longer find it. One day covers
 * any duration, like the calendar's look-back; `buildFutureEntries` drops the
 * occurrences that have already ended.
 */
export const OCCURRENCE_LOOK_BACK_MS = 24 * 60 * 60 * 1000;

/** Start of the occurrence window for a list read at `now` (#2787). */
export const occurrenceWindowStart = (now: Date): Date =>
	new Date(now.getTime() - OCCURRENCE_LOOK_BACK_MS);

export const normalizeTimelineLocale = (
	resolvedLanguage?: string,
	language?: string
): string => {
	const candidate = (resolvedLanguage || language || 'en')
		.split('@')[0]
		.replace(/_/g, '-');
	try {
		return Intl.DateTimeFormat.supportedLocalesOf(candidate)[0] || 'en';
	} catch {
		return 'en';
	}
};
