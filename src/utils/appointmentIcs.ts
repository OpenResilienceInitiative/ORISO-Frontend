/**
 * Pure helper that turns appointment data into a valid iCalendar (`.ics`)
 * document (RFC 5545). It is intentionally free of DOM/framework imports so it
 * can be unit tested in isolation — the browser download lives in
 * `downloadICSFile`.
 *
 * The previous implementation parsed already-formatted, locale-dependent
 * display strings and produced an invalid `VEVENT` (missing UID/DTSTAMP,
 * broken DURATION, unescaped text). This helper takes raw timestamps instead.
 *
 * An appointment of a conversation goes out through
 * `buildNeutralAppointmentIcs` only (#2351): the file leaves ORISO, so it
 * carries no title, note or place of the conversation.
 */

import {
	NEUTRAL_CALENDAR_SUMMARY,
	neutralCalendarUrl
} from './neutralCalendarEvent';

export interface AppointmentIcsInput {
	/** Event start as a Date, ISO-8601 string or epoch milliseconds. */
	start: Date | string | number;
	/** Event end. Takes precedence over `durationMinutes` when both are set. */
	end?: Date | string | number;
	/** Alternative to `end`: length of the appointment in minutes. */
	durationMinutes?: number;
	/** Human-readable title, rendered as SUMMARY. */
	title: string;
	/** Optional longer note, rendered as DESCRIPTION. */
	description?: string;
	/** Optional location, rendered as LOCATION. */
	location?: string;
	/** Optional link back into the app, rendered as URL. */
	url?: string;
	/** Stable unique id. Generated deterministically when omitted. */
	uid?: string;
	/** Creation timestamp (DTSTAMP). Defaults to "now". */
	dtstamp?: Date;
	/** Product identifier line. */
	prodId?: string;
}

const DEFAULT_PROD_ID = '-//ORISO//Appointment//EN';
const MS_PER_MINUTE = 60 * 1000;
const MAX_LINE_OCTETS = 75;

const toDate = (value: Date | string | number, label: string): Date => {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new RangeError(`Invalid ${label}: ${String(value)}`);
	}
	return date;
};

const pad = (value: number): string => String(value).padStart(2, '0');

/** Format a Date as an iCalendar UTC date-time: `YYYYMMDDTHHMMSSZ`. */
const formatUtc = (date: Date): string =>
	`${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(
		date.getUTCDate()
	)}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(
		date.getUTCSeconds()
	)}Z`;

/** Escape a TEXT value per RFC 5545 §3.3.11 (backslash first). */
const escapeText = (value: string): string =>
	value
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r\n|\r|\n/g, '\\n');

/** Fold a single content line to <= 75 octets using CRLF + space (§3.1). */
const foldLine = (line: string): string => {
	const encoder = new TextEncoder();
	let out = '';
	let current = '';
	let currentOctets = 0;
	for (const char of line) {
		const charOctets = encoder.encode(char).length;
		// Continuation lines carry a leading space that counts toward the limit.
		const limit = out === '' ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
		if (currentOctets + charOctets > limit) {
			out += (out === '' ? '' : '\r\n ') + current;
			current = char;
			currentOctets = charOctets;
		} else {
			current += char;
			currentOctets += charOctets;
		}
	}
	out += (out === '' ? '' : '\r\n ') + current;
	return out;
};

// RFC 5545 suggests the generating host as the uid domain. `.invalid` only
// outside a browser (tests, SSR); never a fixed platform domain (#368).
const uidDomain = (): string =>
	(typeof window !== 'undefined' && window.location?.hostname) ||
	'calendar.invalid';

/** Deterministic, dependency-free uid so repeated exports stay stable. */
const generateUid = (start: Date, title: string): string => {
	let hash = 0;
	for (let i = 0; i < title.length; i++) {
		hash = (hash * 31 + title.charCodeAt(i)) | 0;
	}
	return `${start.getTime()}-${(hash >>> 0).toString(36)}@${uidDomain()}`;
};

export const buildAppointmentIcs = (input: AppointmentIcsInput): string => {
	const title = input.title?.trim();
	if (!title) {
		throw new Error('buildAppointmentIcs: title is required');
	}

	const start = toDate(input.start, 'start');

	let end: Date;
	if (input.end !== undefined && input.end !== null) {
		end = toDate(input.end, 'end');
	} else if (input.durationMinutes !== undefined) {
		if (!(input.durationMinutes > 0)) {
			throw new Error(
				'buildAppointmentIcs: durationMinutes must be positive'
			);
		}
		end = new Date(start.getTime() + input.durationMinutes * MS_PER_MINUTE);
	} else {
		throw new Error(
			'buildAppointmentIcs: either end or durationMinutes is required'
		);
	}

	if (end.getTime() <= start.getTime()) {
		throw new Error('buildAppointmentIcs: end must be after start');
	}

	const dtstamp = input.dtstamp ?? new Date();
	const uid = input.uid ?? generateUid(start, title);

	const lines: string[] = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		`PRODID:${input.prodId ?? DEFAULT_PROD_ID}`,
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		'BEGIN:VEVENT',
		`UID:${uid}`,
		`DTSTAMP:${formatUtc(dtstamp)}`,
		`DTSTART:${formatUtc(start)}`,
		`DTEND:${formatUtc(end)}`,
		`SUMMARY:${escapeText(title)}`
	];

	if (input.description) {
		lines.push(`DESCRIPTION:${escapeText(input.description)}`);
	}
	if (input.location) {
		lines.push(`LOCATION:${escapeText(input.location)}`);
	}
	if (input.url) {
		// A URI value, not TEXT: no escaping (RFC 5545 §3.8.4.6). A line
		// break would start a property of its own, so it is refused.
		if (/[\r\n]/.test(input.url)) {
			throw new Error('buildAppointmentIcs: url must be a single line');
		}
		lines.push(`URL:${input.url}`);
	}

	lines.push('END:VEVENT', 'END:VCALENDAR');

	return lines.map(foldLine).join('\r\n') + '\r\n';
};

export interface NeutralAppointmentIcsInput {
	start: Date | string | number;
	end?: Date | string | number;
	durationMinutes?: number;
	/** Stable id; derived from the start when omitted. */
	uid?: string;
	dtstamp?: Date;
	/**
	 * The app's origin. The event then links to the signed-in calendar, as
	 * the subscription feed does; nothing else of the app.
	 */
	appUrl?: string;
}

/**
 * #2351, ADR-032 §4: one appointment as the subscription feed shows it. The
 * neutral title, the exact time and a link that needs a login. There is no
 * field for a title, note or location, so no caller can hand one over.
 */
export const buildNeutralAppointmentIcs = ({
	start,
	end,
	durationMinutes,
	uid,
	dtstamp,
	appUrl
}: NeutralAppointmentIcsInput): string => {
	const startDate = toDate(start, 'start');
	// Without a uid the title cannot tell two events apart any more (it is
	// always the neutral one), so the length goes into the fallback uid.
	const length =
		end !== undefined && end !== null
			? toDate(end, 'end').getTime() - startDate.getTime()
			: (durationMinutes ?? 0) * MS_PER_MINUTE;
	return buildAppointmentIcs({
		start,
		end,
		durationMinutes,
		uid:
			uid ??
			generateUid(startDate, `${NEUTRAL_CALENDAR_SUMMARY}-${length}`),
		dtstamp,
		title: NEUTRAL_CALENDAR_SUMMARY,
		// An opaque origin ("null": sandboxed frame, file:) is no address.
		url:
			appUrl && /^https?:\/\//i.test(appUrl)
				? neutralCalendarUrl(appUrl)
				: undefined
	});
};

/** 53-bit, dependency-free string hash (cyrb53). */
const hash53 = (value: string): string => {
	let h1 = 0xdeadbeef;
	let h2 = 0x41c6ce57;
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		h1 = Math.imul(h1 ^ code, 2654435761);
		h2 = Math.imul(h2 ^ code, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
	h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
	h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

/**
 * A stable uid for the appointment of one chat message: re-exporting the same
 * card gives the same uid, and two appointments at the same time stay two.
 * Only a hash of the message id goes in, so the outside calendar learns
 * neither the message nor its server, and nothing from its content.
 */
export const appointmentMessageUid = (messageId: string): string =>
	`appointment-${hash53(messageId)}@${uidDomain()}`;

/**
 * The file's name: the neutral title and the day in the viewer's own
 * calendar (the day the card shows), e.g. `ORISO-Termin-2026-08-12`.
 */
export const neutralAppointmentIcsFilename = (
	start: Date | string | number
): string => {
	const date = toDate(start, 'start');
	return `${NEUTRAL_CALENDAR_SUMMARY}-${date.getFullYear()}-${pad(
		date.getMonth() + 1
	)}-${pad(date.getDate())}`;
};
