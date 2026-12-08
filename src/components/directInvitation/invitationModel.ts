/**
 * Direkteinladung (#2252): the values the shared invitation/appointment
 * dialog hands back, and the time rules of the entry page.
 */
import { calendarLocale } from '../calendar/calendarLocale';
import type { AppointmentKind } from '../calendar/calendarModel';
import type { DirectLinkMedium } from '../conversationCreate/directLink/directLink';
import { DEFAULT_VALIDITY_MINUTES } from './invitationValidity';
import type { GuestAccountMode } from '../guestAccountMode/guestAccountMode';

/** Who may come in through the link (decision 8). */
export type InvitationAccess = 'guests' | 'accounts' | 'both';

export const INVITATION_ACCESS: readonly InvitationAccess[] = [
	'guests',
	'accounts',
	'both'
];

/**
 * The same choice in UserService#1662 words: guests only = deleted after the
 * session, both = the guest chooses, accounts only = permanent.
 */
export const GUEST_ACCOUNT_MODE_FOR_ACCESS: Record<
	InvitationAccess,
	GuestAccountMode
> = {
	guests: 'TEMPORARY',
	both: 'GUEST_CHOOSES',
	accounts: 'PERMANENT'
};

export const ACCESS_FOR_GUEST_ACCOUNT_MODE: Record<
	GuestAccountMode,
	InvitationAccess
> = {
	TEMPORARY: 'guests',
	GUEST_CHOOSES: 'both',
	PERMANENT: 'accounts'
};

export interface InvitationSlot {
	start: Date;
	end: Date;
}

export interface InvitationLinkSettings {
	/**
	 * Minutes the link stays valid after the appointment ends. `null` without
	 * an appointment: the link then works until the counsellor deletes it.
	 */
	validityMinutes: number | null;
	access: InvitationAccess;
	/** Knock before entering (decision 11, on by default). */
	knock: boolean;
}

export interface InvitationDialogValue {
	/** `null`: a Direkteinladung without appointment. */
	appointment: InvitationSlot | null;
	/**
	 * Link settings. Always set for a Direkteinladung; for "Termin anlegen"
	 * in a 1:1 only when more people are invited by link.
	 */
	link: InvitationLinkSettings | null;
	/** The Art, when the door asks it (`withKind`). */
	kind?: AppointmentKind;
	/** The conversation, when the door asks it (the calendar). */
	sessionId?: number;
	/** #2494 *1: topic id and optional name, when the door asks them (`linkDetails`). */
	linkDetails?: { topic: string; name?: string };
	/** #2783: the chosen Beratungsstelle (`agencyChoice`). */
	agencyId?: number;
	/** FE#2597 *1: the medium from the dialog's Medium row (`media`). */
	medium?: DirectLinkMedium;
	/** Fields actually changed by an edit; omitted when creating. */
	changed?: {
		appointment: boolean;
		validityMinutes: boolean;
		access: boolean;
		knock: boolean;
	};
}

/**
 * What another door already knows when it hands over to the Direkteinladung
 * of "Chat erstellen": the calendar's "Neue Person per Direkteinladung …"
 * passes its slot and Art, so the invitation opens with that appointment.
 */
export interface InvitationPreset extends InvitationSlot {
	kind?: AppointmentKind;
}

/**
 * The link medium for an Art. "Vor Ort" meets in person; its link opens the
 * chat. "Telefon" is an ORISO audio call.
 */
export const MEDIUM_FOR_KIND: Readonly<
	Record<AppointmentKind, DirectLinkMedium>
> = {
	video: 'VIDEO',
	phone: 'AUDIO',
	chat: 'CHAT',
	onsite: 'CHAT'
};

/** The location state "Chat erstellen" reads its preset from. */
export interface InvitationPresetState {
	invitationPreset?: { start: string; end: string; kind?: AppointmentKind };
}

/** A preset as router state (plain values; dates as ISO strings). */
export const toInvitationPresetState = (
	preset: InvitationPreset
): InvitationPresetState => ({
	invitationPreset: {
		start: preset.start.toISOString(),
		end: preset.end.toISOString(),
		...(preset.kind ? { kind: preset.kind } : {})
	}
});

/** FE#2510 *2: "Neuer Eintrag" without a date, for the open invitation link. */
export interface OpenLinkPreset {
	kind?: AppointmentKind;
}

export interface OpenLinkPresetState {
	openLinkPreset?: { kind?: AppointmentKind };
}

export const toOpenLinkPresetState = (
	preset: OpenLinkPreset
): OpenLinkPresetState => ({
	openLinkPreset: preset.kind ? { kind: preset.kind } : {}
});

/**
 * FE#2744 *6: several advice seekers picked in the calendar's phone search.
 * "Gesprächskreis anlegen" opens with their names as a hint; the invitation
 * links still go out by hand (no endpoint takes several advice seekers yet).
 */
export interface CirclePreset {
	names: string[];
}

export interface CirclePresetState {
	circlePreset?: { names: string[] };
}

export const toCirclePresetState = (
	preset: CirclePreset
): CirclePresetState => ({ circlePreset: { names: [...preset.names] } });

/** Router state as the presets "Chat erstellen" can receive. */
export type PresetRouterState = Partial<
	InvitationPresetState & OpenLinkPresetState & CirclePresetState
>;

/**
 * The one boundary for router state: `location.state` is untyped, and the
 * readers below check every field they use before trusting it.
 */
export const readPresetRouterState = (
	state: unknown
): PresetRouterState | undefined =>
	// SAFETY: only read through the field checks in the readers below.
	(state as PresetRouterState | null | undefined) ?? undefined;

/** The open-link preset back from router state; anything unreadable is none. */
export const fromOpenLinkPresetState = (
	state: PresetRouterState | undefined
): OpenLinkPreset | undefined => {
	const raw = state?.openLinkPreset;
	if (!raw) return undefined;
	return raw.kind && raw.kind in MEDIUM_FOR_KIND ? { kind: raw.kind } : {};
};

/** The circle preset back from router state; no readable name is none. */
export const fromCirclePresetState = (
	state: PresetRouterState | undefined
): CirclePreset | undefined => {
	const raw: unknown = state?.circlePreset?.names;
	if (!Array.isArray(raw)) return undefined;
	const names = raw
		// A name is a string that survives String() unchanged.
		.filter((n): n is string => n === String(n) && String(n).trim() !== '')
		.slice(0, 20);
	return names.length ? { names } : undefined;
};

/** The preset back from router state; anything unreadable is no preset. */
export const fromInvitationPresetState = (
	state: PresetRouterState | undefined
): InvitationPreset | undefined => {
	const raw = state?.invitationPreset;
	if (!raw) return undefined;
	const start = new Date(raw.start);
	const end = new Date(raw.end);
	if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
		return undefined;
	if (end.getTime() <= start.getTime()) return undefined;
	return {
		start,
		end,
		...(raw.kind && raw.kind in MEDIUM_FOR_KIND ? { kind: raw.kind } : {})
	};
};

/** "Mo., 16. Nov., 14:00–15:00" in the UI language (de@informal too). */
export const formatPresetRange = (slot: InvitationSlot, language: string) => {
	const locale = calendarLocale(language);
	const day = new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		day: 'numeric',
		month: 'short'
	}).format(slot.start);
	const time = new Intl.DateTimeFormat(locale, {
		hour: '2-digit',
		minute: '2-digit'
	});
	return `${day}, ${time.format(slot.start)}–${time.format(slot.end)}`;
};

export const DEFAULT_LINK_SETTINGS: Readonly<{
	validityMinutes: number;
	access: InvitationAccess;
	knock: boolean;
}> = {
	validityMinutes: DEFAULT_VALIDITY_MINUTES,
	access: 'both',
	knock: true
};

/** A time as the server sends it, or already read. */
type ServerTime = string | Date | null | undefined;

const read = (value: ServerTime): number | null => {
	if (value == null) return null;
	const ms = value instanceof Date ? value.getTime() : Date.parse(value);
	return Number.isFinite(ms) ? ms : null;
};

/**
 * What the entry page shows (decisions 7 and 10), from the server's own
 * times (`callOpensAt` = start − 15 min, `expiresAt` = end + validity):
 * - `beforeStart`: date and "In Kalender eintragen", no call yet;
 * - `open`: waiting room / call;
 * - `expired`: "Link abgelaufen" with "Neuen Link anfragen".
 */
export type InvitationEntryPhase = 'beforeStart' | 'open' | 'expired';

export const invitationEntryPhase = (
	now: Date,
	times: { callOpensAt?: ServerTime; expiresAt?: ServerTime }
): InvitationEntryPhase => {
	const expires = read(times.expiresAt);
	if (expires !== null && now.getTime() >= expires) return 'expired';
	const opens = read(times.callOpensAt);
	if (opens !== null && now.getTime() < opens) return 'beforeStart';
	return 'open';
};

/** The longest delay `setTimeout` honours; a longer one fires at once. */
export const MAX_TIMER_MS = 2 ** 31 - 1;

/**
 * How long a timer for `at` may wait now. Capped, so the caller re-arms it
 * after the cap for a time more than about 24.8 days away.
 */
export const timerDelay = (at: Date, now: Date = new Date()): number =>
	Math.min(MAX_TIMER_MS, Math.max(0, at.getTime() - now.getTime()));

/**
 * #2252: how long to wait before reading the links again when a read that
 * a timer (an expiry) asked for has failed; nothing else would ask again.
 */
export const READ_RETRY_MS = 30_000;

/**
 * #2285: how long until the links are read again so an invitation that
 * expires while shown gets the server's `expired` flag. Just after the
 * earliest end still ahead (capped at the longest timer, so a far end is
 * reached through early reads); an end already passed that the server still
 * calls active is asked again after `READ_RETRY_MS`. Undefined when nothing
 * waits to expire. The overview and the conversation share it.
 */
export const nextExpiryRead = (
	links: readonly { expired?: boolean; expiresAt?: string }[],
	now: number = Date.now()
): number | undefined => {
	const at = links
		.filter((link) => !link.expired && link.expiresAt)
		.map((link) => new Date(link.expiresAt!).getTime())
		.filter((end) => Number.isFinite(end))
		.map((end) => (end > now ? end + 1000 : now + READ_RETRY_MS))
		.sort((a, b) => a - b)[0];
	return at === undefined
		? undefined
		: timerDelay(new Date(at), new Date(now));
};

export interface DayGroup<T> {
	/** Local midnight of the day. */
	day: Date;
	/** `today` / `tomorrow` for the heading, `null` shows the date. */
	relative: 'today' | 'tomorrow' | null;
	items: T[];
}

const startOfDay = (date: Date) =>
	new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * Not yet ended (or, for an invitation, its link still works after the
 * end: share, QR and edit stay reachable until `expiresAt`), nearest
 * first, one group per local day.
 */
export const groupUpcomingByDay = <
	T extends InvitationSlot & { expiresAt?: Date }
>(
	items: readonly T[],
	now: Date
): DayGroup<T>[] => {
	const today = startOfDay(now).getTime();
	const tomorrow = startOfDay(
		new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
	).getTime();
	const groups = new Map<number, DayGroup<T>>();
	[...items]
		.filter(
			(item) =>
				Math.max(item.end.getTime(), item.expiresAt?.getTime() ?? 0) >
				now.getTime()
		)
		.sort((a, b) => a.start.getTime() - b.start.getTime())
		.forEach((item) => {
			const day = startOfDay(item.start);
			const key = day.getTime();
			const group = groups.get(key) ?? {
				day,
				relative:
					key === today
						? 'today'
						: key === tomorrow
							? 'tomorrow'
							: null,
				items: []
			};
			group.items.push(item);
			groups.set(key, group);
		});
	return [...groups.values()];
};
