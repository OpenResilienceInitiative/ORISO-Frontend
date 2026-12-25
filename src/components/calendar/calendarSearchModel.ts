/**
 * FE#2744 checkpoint 6: what the full-screen search of "Meine Termine" on
 * the phone finds. Three kinds of result, as the counsellor thinks of them:
 * appointments, people (advice seekers and colleagues) and conversations.
 * Pure, so the screen and its tests share one rule.
 */
import { normalizePersonSearch } from '../form/OrisoPersonSelect';
import type {
	CalendarConversation,
	CalendarEntry,
	CalendarPersonAvatar,
	Colleague
} from './calendarModel';

export type PhoneSearchScope = 'all' | 'appointments' | 'people' | 'chats';

export const PHONE_SEARCH_SCOPES: PhoneSearchScope[] = [
	'all',
	'appointments',
	'people',
	'chats'
];

export interface PhoneSearchPerson {
	/** `asker:<username>` or `colleague:<id>`. */
	id: string;
	name: string;
	/** Tells two people apart: the counselling centre of a colleague. */
	secondary?: string;
	avatar?: CalendarPersonAvatar;
	/** A colleague's own record, for their avatar (US#1849). */
	colleague?: Colleague;
	role: 'asker' | 'colleague';
	/** The person's conversations (an advice seeker can have several). */
	sessionIds: number[];
	/** The colleague's id, to show their calendar. */
	colleagueId?: string;
	/** Their next appointment from now, if any. */
	next?: CalendarEntry;
}

export interface PhoneSearchInput {
	query: string;
	ownerId: string;
	now: Date;
	entries: CalendarEntry[];
	conversations: CalendarConversation[];
	colleagues: Colleague[];
	/** The entry's name as the list shows it ("ruhiges_yak", "Teamsitzung"). */
	label: (entry: CalendarEntry) => string;
	/**
	 * Only these people's appointments and conversations; several for a
	 * group or a team appointment (Frank, 2 Dec 2026).
	 */
	persons?: PhoneSearchPerson[];
	/** Only advice seekers or only colleagues among the people. */
	role?: PhoneSearchPerson['role'] | null;
}

export interface PhoneSearchResults {
	/** Coming ones first (soonest on top), then past ones (latest on top). */
	appointments: CalendarEntry[];
	people: PhoneSearchPerson[];
	conversations: CalendarConversation[];
}

const time = (iso: string) => new Date(iso).getTime();

/** Every word typed must match somewhere, as in the "+ Neu" person search. */
export const matchesWords = (query: string, texts: (string | undefined)[]) => {
	const words = normalizePersonSearch(query).split(/\s+/).filter(Boolean);
	if (words.length === 0) return true;
	const haystack = normalizePersonSearch(texts.filter(Boolean).join(' '));
	return words.every((word) => haystack.includes(word));
};

/** Coming first, soonest on top; then the past, latest on top. */
export const byComingFirst = (now: Date) => {
	const n = now.getTime();
	return (a: CalendarEntry, b: CalendarEntry) => {
		const aComing = time(a.end) > n;
		const bComing = time(b.end) > n;
		if (aComing !== bComing) return aComing ? -1 : 1;
		return aComing
			? time(a.start) - time(b.start)
			: time(b.start) - time(a.start);
	};
};

/** Advice seekers (one per username) and colleagues, each once. */
export const peopleOf = ({
	ownerId,
	now,
	entries,
	conversations,
	colleagues
}: Omit<
	PhoneSearchInput,
	'query' | 'label' | 'person'
>): PhoneSearchPerson[] => {
	const coming = entries
		.filter((e) => time(e.end) > now.getTime())
		.sort((a, b) => time(a.start) - time(b.start));
	const askers = new Map<string, PhoneSearchPerson>();
	for (const c of conversations) {
		const person = askers.get(c.username) ?? {
			id: `asker:${c.username}`,
			name: c.username,
			avatar: c.avatar,
			role: 'asker' as const,
			sessionIds: []
		};
		person.sessionIds.push(c.sessionId);
		person.avatar ??= c.avatar;
		askers.set(c.username, person);
	}
	for (const person of askers.values())
		person.next = coming.find(
			(e) =>
				e.ownerId === ownerId &&
				e.sessionId !== undefined &&
				person.sessionIds.includes(e.sessionId)
		);
	const mates = colleagues.map<PhoneSearchPerson>((c) => ({
		id: `colleague:${c.id}`,
		name: c.displayName,
		secondary: c.agencyShort ?? c.agencyName,
		// US#1849: drawn as every counsellor (`CalendarPersonAvatar`).
		colleague: c,
		role: 'colleague',
		sessionIds: [],
		colleagueId: c.id,
		next: coming.find(
			(e) => e.ownerId === c.id || e.meeting?.colleagueId === c.id
		)
	}));
	// Whoever is next comes first: the person one is most likely after.
	const soon = (p: PhoneSearchPerson) =>
		p.next ? time(p.next.start) : Number.POSITIVE_INFINITY;
	return [...askers.values(), ...mates].sort(
		(a, b) => soon(a) - soon(b) || a.name.localeCompare(b.name)
	);
};

/** Does this entry belong to the person? */
export const entryOfPerson = (
	entry: CalendarEntry,
	person: PhoneSearchPerson
) =>
	person.role === 'asker'
		? entry.sessionId !== undefined &&
			person.sessionIds.includes(entry.sessionId)
		: entry.ownerId === person.colleagueId ||
			entry.meeting?.colleagueId === person.colleagueId;

export const searchCalendar = (input: PhoneSearchInput): PhoneSearchResults => {
	const { query, now, entries, conversations, label } = input;
	const persons = input.persons ?? [];
	const picked = new Set(persons.map((p) => p.id));
	const ofPicked = (e: CalendarEntry) =>
		persons.length === 0 || persons.some((p) => entryOfPerson(e, p));
	const people = peopleOf(input);
	const appointments = entries
		.filter(ofPicked)
		.filter((e) =>
			matchesWords(query, [
				label(e),
				e.title,
				e.address,
				e.meeting?.colleagueName,
				input.colleagues.find((c) => c.id === e.ownerId)?.displayName
			])
		)
		.sort(byComingFirst(now));
	return {
		appointments,
		// The people not picked yet, to add one more.
		people: people
			.filter((p) => !picked.has(p.id))
			.filter((p) => !input.role || p.role === input.role)
			.filter((p) => matchesWords(query, [p.name, p.secondary])),
		conversations: conversations
			.filter(
				(c) =>
					persons.length === 0 ||
					persons.some((p) => p.sessionIds.includes(c.sessionId))
			)
			.filter((c) => matchesWords(query, [c.username, c.detail]))
	};
};
