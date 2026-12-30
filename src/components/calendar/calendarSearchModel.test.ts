import { describe, expect, it } from 'vitest';
import {
	byComingFirst,
	matchesWords,
	peopleOf,
	searchCalendar
} from './calendarSearchModel';
import type {
	CalendarConversation,
	CalendarEntry,
	Colleague
} from './calendarModel';

const NOW = new Date(2026, 10, 16, 12, 0);
const at = (day: number, hour: number) =>
	new Date(2026, 10, day, hour).toISOString();

const entry = (
	id: string,
	day: number,
	hour: number,
	extra: Partial<CalendarEntry> = {}
): CalendarEntry => ({
	id,
	type: 'appointment',
	kind: 'video',
	ownerId: 'me',
	start: at(day, hour),
	end: at(day, hour + 1),
	...extra
});

const conversations: CalendarConversation[] = [
	{ sessionId: 1, username: 'mutige_eule', detail: 'Schulden · 1' },
	{ sessionId: 2, username: 'mutige_eule', detail: 'Wohnen · 2' },
	{ sessionId: 3, username: 'ruhiges_yak' }
];
const colleagues: Colleague[] = [
	{
		id: 'kaya',
		displayName: 'A. Kaya',
		agencyName: 'Beratungsstelle Nord',
		agencyShort: 'BS-N',
		relation: 'sameAgency'
	}
];
const entries = [
	entry('past', 10, 9, { sessionId: 1, title: 'mutige_eule' }),
	entry('later', 18, 9, { sessionId: 2, title: 'mutige_eule' }),
	entry('soon', 16, 14, { sessionId: 3, title: 'ruhiges_yak' }),
	entry('kaya', 17, 10, { ownerId: 'kaya', title: 'Supervision' })
];
const input = {
	ownerId: 'me',
	now: NOW,
	entries,
	conversations,
	colleagues,
	label: (e: CalendarEntry) => e.title ?? ''
};

describe('calendarSearchModel (FE#2744 *6)', () => {
	it('matches every typed word, without accents or case', () => {
		expect(matchesWords('eule mut', ['Mutige_Eule'])).toBe(true);
		expect(matchesWords('muller', ['Müller'])).toBe(true);
		expect(matchesWords('eule yak', ['mutige_eule'])).toBe(false);
		expect(matchesWords('  ', ['anything'])).toBe(true);
	});

	it('puts coming entries first, soonest on top, then the latest past', () => {
		const sorted = [...entries].sort(byComingFirst(NOW)).map((e) => e.id);
		expect(sorted).toEqual(['soon', 'kaya', 'later', 'past']);
	});

	it('lists an advice seeker once with all conversations, whoever is next first', () => {
		const people = peopleOf(input);
		expect(people.map((p) => p.name)).toEqual([
			'ruhiges_yak',
			'A. Kaya',
			'mutige_eule'
		]);
		const eule = people.find((p) => p.name === 'mutige_eule')!;
		expect(eule.sessionIds).toEqual([1, 2]);
		expect(eule.next?.id).toBe('later');
	});

	it('finds appointments, people and conversations for one query', () => {
		const found = searchCalendar({ ...input, query: 'mutige' });
		expect(found.appointments.map((e) => e.id)).toEqual(['later', 'past']);
		expect(found.people.map((p) => p.name)).toEqual(['mutige_eule']);
		expect(found.conversations.map((c) => c.sessionId)).toEqual([1, 2]);
	});

	it('finds a conversation by its topic', () => {
		const found = searchCalendar({ ...input, query: 'wohnen' });
		expect(found.conversations.map((c) => c.sessionId)).toEqual([2]);
	});

	it('carries each colleague for their own avatar (US#1849)', () => {
		const found = searchCalendar({
			...input,
			colleagues: [
				{
					...colleagues[0]!,
					avatar: { avatarKind: 'ICON', avatarId: 'owl' }
				},
				{ ...colleagues[0]!, id: 'demir', displayName: 'E. Demir' }
			],
			query: ''
		});
		const person = (id: string) =>
			found.people.find((p) => p.colleagueId === id);
		// The colleague's own record, so the row draws them as a counsellor.
		expect(person('kaya')?.colleague?.avatar).toEqual({
			avatarKind: 'ICON',
			avatarId: 'owl'
		});
		expect(person('demir')?.colleague?.id).toBe('demir');
		expect(person('demir')?.avatar).toBeUndefined();
	});

	it('finds a colleague and their appointments by name', () => {
		const found = searchCalendar({ ...input, query: 'kaya' });
		expect(found.people.map((p) => p.role)).toEqual(['colleague']);
		expect(found.appointments.map((e) => e.id)).toEqual(['kaya']);
	});

	it('narrows to a picked person', () => {
		const person = peopleOf(input).find((p) => p.name === 'mutige_eule')!;
		const found = searchCalendar({
			...input,
			query: '',
			persons: [person]
		});
		expect(found.people.map((p) => p.name)).not.toContain('mutige_eule');
		expect(found.appointments.map((e) => e.id)).toEqual(['later', 'past']);
		expect(found.conversations).toHaveLength(2);
	});

	it('adds a second person: the appointments of both (Frank, 2 Dec 2026)', () => {
		const people = peopleOf(input);
		const persons = people.filter((p) =>
			['mutige_eule', 'ruhiges_yak'].includes(p.name)
		);
		const found = searchCalendar({ ...input, query: '', persons });
		expect(found.appointments.map((e) => e.id)).toEqual([
			'soon',
			'later',
			'past'
		]);
		expect(found.people.map((p) => p.name)).toEqual(['A. Kaya']);
	});

	it('shows only advice seekers or only colleagues', () => {
		const askers = searchCalendar({ ...input, query: '', role: 'asker' });
		expect(askers.people.every((p) => p.role === 'asker')).toBe(true);
		const mates = searchCalendar({
			...input,
			query: '',
			role: 'colleague'
		});
		expect(mates.people.map((p) => p.name)).toEqual(['A. Kaya']);
	});
});
