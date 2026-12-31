/**
 * ORISO-Frontend#2974, ADR-049 D1: how long a deleted chat or account stays
 * readable, and how ORISO says so. The window is configured on the server
 * (immediately to 30 days); the text names it the way it is set: under a minute
 * "in 30 Sekunden", under an hour or with part of an hour "in 1 Minute" /
 * "in 90 Minuten", otherwise "nach 48 Stunden" or "nach 14 Tagen" (text sheet,
 * rule 2). It never promises more time than the server gives.
 */

type Translate = (
	key: string,
	options?: Record<string, string | number>
) => string;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** From three whole days on, a window is named in days ("nach 14 Tagen"). */
const DAYS_FROM = 3;

const ISO_DURATION =
	/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i;

/**
 * An ISO-8601 duration as the server stores it (`P14D`, `PT48H`, `PT1M`,
 * `P1DT12H`) in milliseconds; `PT0S` is 0, "immediately" (UserService#1991).
 * Null for anything else or an empty value, so a missing setting never turns
 * into a made-up window.
 */
export const parseIsoDuration = (
	value: string | null | undefined
): number | null => {
	const text = value?.trim();
	if (!text || text === 'P' || text.endsWith('T')) return null;
	const match = ISO_DURATION.exec(text);
	if (!match) return null;
	const [, days, hours, minutes, seconds] = match;
	const ms =
		Number(days ?? 0) * DAY_MS +
		Number(hours ?? 0) * HOUR_MS +
		Number(minutes ?? 0) * MINUTE_MS +
		Number(seconds ?? 0) * 1000;
	// Below one second is "immediately": never round up to a second.
	return Math.floor(ms / 1000) * 1000;
};

/** "in 30 Sekunden", "in 5 Minuten", "nach 48 Stunden", "nach 14 Tagen". */
export const deletionWindowPhrase = (
	windowMs: number,
	translate: Translate
): string => {
	if (windowMs > 0 && windowMs < MINUTE_MS) {
		const count = Math.max(1, Math.floor(windowMs / 1000));
		return translate('sessionDeletion.window.seconds', { count });
	}
	if (windowMs % HOUR_MS !== 0) {
		const count = Math.max(1, Math.floor(windowMs / MINUTE_MS));
		return translate('sessionDeletion.window.minutes', { count });
	}
	if (windowMs % DAY_MS === 0 && windowMs / DAY_MS >= DAYS_FROM) {
		return translate('sessionDeletion.window.days', {
			count: windowMs / DAY_MS
		});
	}
	return translate('sessionDeletion.window.hours', {
		count: windowMs / HOUR_MS
	});
};

/** i18next tags like `de@informal` are not BCP-47; Intl throws on them. */
const localeOf = (language: string | undefined) =>
	(language || 'de').split('@')[0];

const format = (
	iso: string | null | undefined,
	language: string | undefined,
	options: Intl.DateTimeFormatOptions,
	time = false
): string | null => {
	if (!iso) return null;
	const at = Date.parse(iso);
	if (!Number.isFinite(at)) return null;
	const date = new Date(at);
	try {
		return time
			? date.toLocaleTimeString(localeOf(language), options)
			: date.toLocaleDateString(localeOf(language), options);
	} catch {
		return time
			? date.toLocaleTimeString('de', options)
			: date.toLocaleDateString('de', options);
	}
};

/**
 * The end of the window as the counsellor's notice says it:
 * "25.12.2026, 10:00 Uhr" (the "Uhr" comes from the translation).
 */
export const formatDeletionDueAt = (
	iso: string | null | undefined,
	language: string | undefined,
	translate: Translate
): string | null => {
	const date = format(iso, language, {
		day: '2-digit',
		month: '2-digit',
		year: 'numeric'
	});
	const time = format(
		iso,
		language,
		{ hour: '2-digit', minute: '2-digit' },
		true
	);
	if (!date || !time) return null;
	return translate('sessionDeletion.dueAt', { date, time });
};

/** The short day of a list card: "25.12." */
export const formatDeletionDay = (
	iso: string | null | undefined,
	language: string | undefined
): string | null => format(iso, language, { day: '2-digit', month: '2-digit' });

/**
 * What the advice seeker reads after deleting a chat. Far away it is the day
 * ("25.12."). Fewer than {@link DAYS_FROM} days ahead it also names the time
 * ("25.12., 10:00 Uhr"), so a window of minutes or hours says when
 * (ORISO-Frontend#3120).
 */
export const formatDeletionMoment = (
	iso: string | null | undefined,
	language: string | undefined,
	translate: Translate,
	now: number = Date.now()
): string | null => {
	const day = formatDeletionDay(iso, language);
	if (!day || !iso) return day;
	if (Date.parse(iso) - now >= DAYS_FROM * DAY_MS) return day;
	const time = format(
		iso,
		language,
		{ hour: '2-digit', minute: '2-digit' },
		true
	);
	return time ? translate('sessionDeletion.dueAt', { date: day, time }) : day;
};

/** The long day of the account result: "25. Dezember 2026". */
export const formatDeletionLongDay = (
	iso: string | null | undefined,
	language: string | undefined
): string | null =>
	format(iso, language, { day: 'numeric', month: 'long', year: 'numeric' });

/** When a deletion started now ends, as an ISO instant. */
export const dueAtFrom = (now: number, windowMs: number): string =>
	new Date(now + windowMs).toISOString();
