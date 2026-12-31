import i18n from 'i18next';

export const MILLISECONDS_PER_SECOND = 1000;
export const MILLISECONDS_PER_MINUTE = 60 * MILLISECONDS_PER_SECOND;
export const MILLISECONDS_PER_HOUR = 60 * MILLISECONDS_PER_MINUTE;

export const formatToDDMMYYYY = (
	unixDate: number,
	twoDigits: boolean = false
) => {
	const date = new Date(unixDate);

	return date.toLocaleDateString('de-DE', {
		day: twoDigits ? '2-digit' : 'numeric',
		month: twoDigits ? '2-digit' : 'numeric',
		year: 'numeric'
	});
};

export interface PrettyDate {
	str: string;
	date: string | null;
}

/** Active UI locale as a BCP-47 tag ('de@informal' → 'de'), for Intl date APIs. */
const resolveDateLocale = (): string => (i18n.language || 'de').split('@')[0];

/**
 * Explicit chat date-pill label only (#564), localized to the active UI
 * language: "7. Juli 2026" (de), "July 7, 2026" (en). Relative labels
 * (Heute / Today / …) stay on i18n keys — do not use this for those.
 */
export const formatChatMessageDateDivider = (
	msSinceEpoch: number,
	locale: string = resolveDateLocale()
): string =>
	new Date(msSinceEpoch).toLocaleDateString(locale, {
		day: 'numeric',
		month: 'long',
		year: 'numeric'
	});

/**
 * A short numeric date in the active UI language: "11.12.2026" (de and
 * de@informal), "12/11/2026" (en). For dates inside sentences, such as the
 * "Weitergeleitet · Name, Datum" label (FE#2926).
 */
export const formatShortLocalDate = (
	msSinceEpoch: number,
	locale: string = resolveDateLocale()
): string =>
	new Date(msSinceEpoch).toLocaleDateString(locale.split('@')[0] || 'de');

const printPrettyDate = (
	messageDate: number,
	showDayOfTheWeek: boolean = false,
	twoDigits: boolean = false
): PrettyDate => {
	const date = formatToDDMMYYYY(messageDate, twoDigits);

	const currentDate = new Date();
	const currentDateStr = currentDate.toLocaleDateString('de-DE', {
		day: twoDigits ? '2-digit' : 'numeric',
		month: twoDigits ? '2-digit' : 'numeric',
		year: 'numeric'
	});

	const yesterday = new Date(currentDate.setDate(currentDate.getDate() - 1));
	const yesterdayStr = yesterday.toLocaleDateString('de-DE', {
		day: twoDigits ? '2-digit' : 'numeric',
		month: twoDigits ? '2-digit' : 'numeric',
		year: 'numeric'
	});

	const dayBeforeYesterday = new Date(
		currentDate.setDate(currentDate.getDate() - 1)
	);
	const dayBeforeYesterdayStr = dayBeforeYesterday.toLocaleDateString(
		'de-DE',
		{
			day: twoDigits ? '2-digit' : 'numeric',
			month: twoDigits ? '2-digit' : 'numeric',
			year: 'numeric'
		}
	);

	const tomorrow = new Date(currentDate.setDate(currentDate.getDate() + 3));
	const tomorrowStr = tomorrow.toLocaleDateString('de-DE', {
		day: twoDigits ? '2-digit' : 'numeric',
		month: twoDigits ? '2-digit' : 'numeric',
		year: 'numeric'
	});

	if (date === currentDateStr) {
		return { str: 'message.today', date: null };
	} else if (date === yesterdayStr) {
		return { str: 'message.yesterday', date: null };
	} else if (date === dayBeforeYesterdayStr) {
		return { str: 'message.dayBeforeYesterday', date: null };
	} else if (date === tomorrowStr) {
		return { str: 'message.tomorrow', date: null };
	} else if (showDayOfTheWeek) {
		const dayDate = new Date(messageDate);
		return {
			str: `date.day.${dayDate.getDay()}`,
			date
		};
	} else {
		return { str: null, date };
	}
};

export const getPrettyDateFromMessageDate = (
	messageDate: number,
	showDayOfTheWeek: boolean = false,
	twoDigits: boolean = false
) => {
	return printPrettyDate(messageDate * 1000, showDayOfTheWeek, twoDigits);
};

/**
 * Chat timeline date pill: keeps relative i18n keys (message.today, …);
 * only replaces the explicit calendar `date` with the long, locale-aware form
 * (#564). Session list / bookings still use {@link getPrettyDateFromMessageDate}.
 */
export const getChatMessageDateDivider = (
	unixSeconds: number,
	locale?: string
): PrettyDate => {
	const pretty = getPrettyDateFromMessageDate(unixSeconds);
	if (!pretty.date) {
		return pretty;
	}
	return {
		...pretty,
		date: formatChatMessageDateDivider(
			unixSeconds * MILLISECONDS_PER_SECOND,
			locale
		)
	};
};

export const formatToHHMM = (timestamp: string) => {
	const unixDate = parseInt(timestamp);
	const date = new Date(unixDate);
	const hours = date.getHours().toString().padStart(2, '0');
	let minutes: string = date.getMinutes().toString();
	if (parseInt(minutes, 10) < 10) {
		minutes = '0' + minutes;
	}
	return hours + ':' + minutes;
};

// Expects milliseconds since epoch
export const prettyPrintTimeDifference = (
	t1: number,
	t2: number,
	includeIn = false
): string => {
	const deltaT = t2 - t1;
	const hours = Math.trunc(deltaT / MILLISECONDS_PER_HOUR);
	const minutes = Math.trunc(
		(deltaT % MILLISECONDS_PER_HOUR) / MILLISECONDS_PER_MINUTE
	);

	const prefix = includeIn
		? hours < 0 || minutes < 0
			? 'vor'
			: 'in'
		: 'vor';

	// TODO: Revise hard-coded locale once internationalization is implemented
	return hours === 0 && minutes === 0
		? 'jetzt'
		: `${prefix} ${hours ? `${hours} h ` : ''}${minutes} min`;
};

export const convertISO8601ToMSSinceEpoch = (iso8601Date) => {
	return new Date(iso8601Date).getTime();
};

export const dateToLocalISO = (date: Date) => {
	return `${date.getFullYear()}-${(date.getMonth() + 101)
		.toString()
		.substring(1)}-${(date.getDate() + 100).toString().substring(1)} ${(
		date.getHours() + 100
	)
		.toString()
		.substring(1)}:${(date.getMinutes() + 100).toString().substring(1)}`;
};

export const addMissingZero = (value: number) => {
	if (value < 10) {
		return '0' + value;
	} else {
		return value;
	}
};

export const convertUTCDateToLocalDate = (date: Date) => {
	var newDate = new Date(
		date.getTime() + date.getTimezoneOffset() * 60 * 1000
	);
	var offset = date.getTimezoneOffset() / 60;
	var hours = date.getHours();
	newDate.setHours(hours - offset);
	return newDate;
};

export const getDurationTimeBySeconds = (seconds: number) => {
	const date = new Date(null);
	date.setSeconds(seconds);
	let str = '';
	if (date.getUTCHours() > 0) {
		str += date.getUTCHours() + 'h ';
	}
	if (date.getMinutes() > 0) {
		str += date.getMinutes() + 'm ';
	}
	if (date.getSeconds() > 0) {
		str += date.getSeconds() + 's';
	}
	return str;
};
