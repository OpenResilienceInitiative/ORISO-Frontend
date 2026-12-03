/**
 * One appointment with several advice seekers (UserService#1845): the rules
 * the calendar page and its dialogs share. Pure, so they are tested without
 * a browser.
 */
import type { PhoneSearchPerson } from './calendarSearchModel';
import type { CalendarConversation, CalendarEntry } from './calendarModel';

/**
 * An invited person as the organizer's dialog lists them, with the
 * conversations the invitation may go to (`detail` tells them apart).
 */
export interface GroupParticipant {
	name: string;
	cases: Pick<CalendarConversation, 'sessionId' | 'detail'>[];
}

/**
 * The advice seekers picked in the search, each with every conversation
 * that takes a new appointment (by session id, whatever order the results
 * came in). `undefined` when one of them has none.
 */
export const groupParticipantsOf = (
	askers: PhoneSearchPerson[],
	conversations: CalendarConversation[]
): GroupParticipant[] | undefined => {
	const participants = askers.map((person) => ({
		name: person.name,
		cases: conversations
			.filter(
				(c) =>
					c.bookable !== false &&
					person.sessionIds.includes(c.sessionId)
			)
			.sort((a, b) => a.sessionId - b.sessionId)
			.map(({ sessionId, detail }) => ({ sessionId, detail }))
	}));
	return participants.every((p) => p.cases.length > 0)
		? participants
		: undefined;
};

/**
 * The one conversation per person UserService wants: their only one, or
 * the one the counsellor chose (`chosen` by name). `undefined` while
 * someone with several has none chosen: never picked by result order.
 */
export const chosenSessionIds = (
	participants: GroupParticipant[],
	chosen: Record<string, number>
): number[] | undefined => {
	const ids = participants.map(({ name, cases }) =>
		cases.length === 1
			? cases[0].sessionId
			: cases.find((c) => c.sessionId === chosen[name])?.sessionId
	);
	return ids.every((id): id is number => id !== undefined) ? ids : undefined;
};

/** The organizer's dialog when moving: who is invited, by name. */
export const participantsOfEntry = (
	entry: CalendarEntry,
	conversations: CalendarConversation[]
): GroupParticipant[] =>
	(entry.group?.sessionIds ?? []).map((sessionId) => ({
		name:
			entry.group?.invitees?.find((p) => p.id === String(sessionId))
				?.displayName ||
			conversations.find((c) => c.sessionId === sessionId)?.username ||
			String(sessionId),
		cases: [{ sessionId }]
	}));

/**
 * The notice goes to each invited conversation on its own, so nobody sees
 * the others (as for a 1:1). Resolves with how many could not be sent.
 */
export const sendToEach = async <Sent>(
	sessionIds: number[],
	send: (sessionId: number) => Promise<Sent>
) =>
	(await Promise.allSettled(sessionIds.map((id) => send(id)))).filter(
		(result) => result.status === 'rejected'
	).length;

/**
 * Why a join did not open the room. UserService answers 409 (`conflict`)
 * outside the appointment's time and, for an advice seeker, while the
 * counsellor has not opened the room yet; it names no cause, so the time
 * tells.
 */
export type JoinRefusal = 'waiting' | 'notStarted' | 'ended' | 'failed';

export const joinRefusal = (
	conflict: boolean,
	entry: Pick<CalendarEntry, 'start' | 'end' | 'group'>,
	now: Date
): JoinRefusal => {
	if (!conflict) return 'failed';
	if (now.getTime() < Date.parse(entry.start)) return 'notStarted';
	if (now.getTime() >= Date.parse(entry.end)) return 'ended';
	return entry.group?.invited ? 'waiting' : 'failed';
};

/**
 * What the entry menu and the Termin-Info say about the people: the
 * organizer sees each answer, an invited advice seeker only where their own
 * invitation stands (never the others).
 */
export const groupStatusLines = (
	entry: CalendarEntry,
	t: (key: string) => string
): string[] => {
	const { group } = entry;
	if (!group) return [];
	if (group.invited)
		return [
			t(
				group.confirmed
					? 'calendar.groupAppointment.acceptedNote'
					: 'calendar.groupAppointment.invitedNote'
			)
		];
	return (group.invitees ?? []).map(
		(person) =>
			`${person.displayName || t('calendar.groupAppointment.unknownPerson')} · ${t(`calendar.dialog.${person.status}`)}`
	);
};
