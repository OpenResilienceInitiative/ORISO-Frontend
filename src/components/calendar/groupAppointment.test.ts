import { describe, expect, it, vi } from 'vite-plus/test';
import type { CalendarEntryDTO } from '../../api/apiCalendar';
import { entryActions } from './calendarActions';
import { entryFromApi, groupAppointmentToApi } from './calendarApiMapping';
import type { CalendarEntry } from './calendarModel';
import {
	chosenSessionIds,
	groupParticipantsOf,
	groupStatusLines,
	joinRefusal,
	participantsOfEntry,
	sendToEach
} from './groupAppointment';

/* UserService#1845 as the backend branch answers it (CalendarGroupReader). */
const organizerDto: CalendarEntryDTO = {
	id: 'g1',
	type: 'APPOINTMENT',
	start: '2026-12-10T09:00:00Z',
	end: '2026-12-10T10:00:00Z',
	ownerId: 'me',
	kind: 'VIDEO',
	title: 'Parents group',
	movable: false,
	groupAppointment: true,
	sessionIds: [4401, 4402],
	colleagueStatus: 'PENDING',
	invited: false,
	invitees: [
		{ id: '4401', displayName: 'ruhiges_yak', status: 'CONFIRMED' },
		{ id: '4402', displayName: 'mutige_eule', status: 'PENDING' }
	]
};
const seekerDto: CalendarEntryDTO = {
	id: 'g1',
	type: 'APPOINTMENT',
	start: '2026-12-10T09:00:00Z',
	end: '2026-12-10T10:00:00Z',
	ownerId: 'seeker',
	kind: 'VIDEO',
	movable: false,
	groupAppointment: true,
	colleagueStatus: 'PENDING',
	invited: true
};

describe('group appointment mapping (UserService#1845)', () => {
	it('gives the organizer the people and their answers, not a colleague meeting', () => {
		const entry = entryFromApi(organizerDto);
		expect(entry.meeting).toBeUndefined();
		expect(entry.group).toEqual({
			invited: false,
			confirmed: false,
			sessionIds: [4401, 4402],
			invitees: organizerDto.invitees
		});
		expect(entry.title).toBe('Parents group');
	});

	it('gives an invited advice seeker only their own answer', () => {
		// Even when the server sends the others along.
		const entry = entryFromApi({ ...organizerDto, ...seekerDto });
		expect(entry.meeting).toBeUndefined();
		expect(entry.group).toEqual({ invited: true, confirmed: false });
		expect(
			entryFromApi({ ...seekerDto, colleagueStatus: 'CONFIRMED' }).group
				?.confirmed
		).toBe(true);
	});

	it('leaves a colleague meeting as it was', () => {
		const entry = entryFromApi({
			...organizerDto,
			groupAppointment: undefined,
			sessionIds: undefined,
			colleagueId: 'kaya',
			colleagueName: 'A. Kaya'
		});
		expect(entry.group).toBeUndefined();
		expect(entry.meeting?.colleagueId).toBe('kaya');
	});

	it('sends the picked sessions, the slot, the kind and a trimmed title', () => {
		expect(
			groupAppointmentToApi({
				sessionIds: [4401, 4402],
				start: new Date('2026-12-10T09:00:00Z'),
				end: new Date('2026-12-10T10:00:00Z'),
				kind: 'onsite',
				title: '  Parents group '
			})
		).toEqual({
			sessionIds: [4401, 4402],
			start: '2026-12-10T09:00:00.000Z',
			end: '2026-12-10T10:00:00.000Z',
			kind: 'ONSITE',
			title: 'Parents group'
		});
		expect(
			groupAppointmentToApi({
				sessionIds: [1, 2],
				start: new Date('2026-12-10T09:00:00Z'),
				end: new Date('2026-12-10T10:00:00Z'),
				kind: 'video',
				title: '  '
			})
		).not.toHaveProperty('title');
	});
});

describe('group appointment actions', () => {
	const before = new Date('2026-12-09T09:00:00Z');
	const can = {
		accept: true,
		decline: true,
		cancel: true,
		editGroup: true,
		joinGroup: true
	};
	const organizer = entryFromApi(organizerDto);
	const seeker = entryFromApi(seekerDto);

	it('lets the organizer join, move and cancel an upcoming one', () => {
		expect(
			entryActions(organizer, {
				ownerId: 'me',
				role: 'consultant',
				can,
				now: before
			})
		).toEqual(['join', 'editMeeting', 'cancel']);
	});

	it('neither moves nor cancels one that has started', () => {
		expect(
			entryActions(organizer, {
				ownerId: 'me',
				role: 'consultant',
				can,
				now: new Date('2026-12-10T09:30:00Z')
			})
		).toEqual(['join']);
	});

	it('has no room on site', () => {
		expect(
			entryActions(
				{ ...organizer, kind: 'onsite' },
				{ ownerId: 'me', role: 'consultant', can, now: before }
			)
		).toEqual(['editMeeting', 'cancel']);
	});

	it('lets an advice seeker answer first, then join, never move or cancel', () => {
		const context = {
			ownerId: 'seeker',
			role: 'asker' as const,
			can,
			now: before
		};
		expect(entryActions(seeker, context)).toEqual(['accept', 'decline']);
		const accepted: CalendarEntry = {
			...seeker,
			group: { invited: true, confirmed: true }
		};
		expect(entryActions(accepted, context)).toEqual(['join']);
		expect(entryActions({ ...accepted, kind: 'onsite' }, context)).toEqual(
			[]
		);
	});

	it('offers no join without its handler', () => {
		expect(
			entryActions(organizer, {
				ownerId: 'me',
				role: 'consultant',
				can: { ...can, joinGroup: false },
				now: before
			})
		).toEqual(['editMeeting', 'cancel']);
	});
});

describe('groupParticipantsOf', () => {
	const conversations = [
		{ sessionId: 1, username: 'a', bookable: false },
		{ sessionId: 2, username: 'a', detail: 'Debt · 10965' },
		{ sessionId: 3, username: 'b' }
	];
	const asker = (name: string, sessionIds: number[]) => ({
		id: `asker:${name}`,
		name,
		role: 'asker' as const,
		sessionIds
	});

	it('takes one conversation per advice seeker that takes appointments', () => {
		expect(
			groupParticipantsOf(
				[asker('a', [1, 2]), asker('b', [3])],
				conversations
			)
		).toEqual([
			{ name: 'a', cases: [{ sessionId: 2, detail: 'Debt · 10965' }] },
			{ name: 'b', cases: [{ sessionId: 3 }] }
		]);
	});

	it('books nobody by result order: two cases wait for the counsellor’s choice', () => {
		const twoCases = [
			{ sessionId: 5, username: 'a', detail: 'Debt · 10965' },
			{ sessionId: 6, username: 'a', detail: 'Family · 10117' },
			{ sessionId: 3, username: 'b' }
		];
		const people = [asker('a', [5, 6]), asker('b', [3])];
		for (const order of [twoCases, [...twoCases].reverse()]) {
			const participants = groupParticipantsOf(people, order)!;
			expect(participants[0].cases.map((c) => c.sessionId)).toEqual([
				5, 6
			]);
			expect(chosenSessionIds(participants, {})).toBeUndefined();
			expect(chosenSessionIds(participants, { a: 6 })).toEqual([6, 3]);
			// A choice that is not one of theirs is no choice.
			expect(chosenSessionIds(participants, { a: 3 })).toBeUndefined();
		}
	});

	it('gives nothing when one of them has no such conversation', () => {
		expect(
			groupParticipantsOf(
				[asker('a', [1]), asker('b', [3])],
				conversations
			)
		).toBeUndefined();
	});

	it('names the people of a stored one for the move dialog', () => {
		expect(participantsOfEntry(entryFromApi(organizerDto), [])).toEqual([
			{ name: 'ruhiges_yak', cases: [{ sessionId: 4401 }] },
			{ name: 'mutige_eule', cases: [{ sessionId: 4402 }] }
		]);
	});
});

describe('sendToEach (notice fan-out)', () => {
	it('sends to every session and counts the failures', async () => {
		const send = vi.fn((id: number) =>
			id === 2 ? Promise.reject(new Error('down')) : Promise.resolve()
		);
		await expect(sendToEach([1, 2, 3], send)).resolves.toBe(1);
		expect(send.mock.calls.map(([id]) => id)).toEqual([1, 2, 3]);
	});

	it('counts nothing when all arrive', async () => {
		await expect(sendToEach([1, 2], () => Promise.resolve())).resolves.toBe(
			0
		);
	});
});

describe('joinRefusal', () => {
	const conflict = true;
	const seeker = entryFromApi({
		...seekerDto,
		colleagueStatus: 'CONFIRMED'
	});
	const during = new Date('2026-12-10T09:10:00Z');

	it('lets an advice seeker wait for the counsellor during the appointment', () => {
		expect(joinRefusal(conflict, seeker, during)).toBe('waiting');
	});

	it('tells the time when it is too early or too late', () => {
		expect(
			joinRefusal(conflict, seeker, new Date('2026-12-10T08:00:00Z'))
		).toBe('notStarted');
		expect(
			joinRefusal(conflict, seeker, new Date('2026-12-10T10:00:00Z'))
		).toBe('ended');
	});

	it('never lets the organizer wait, nor another error', () => {
		expect(joinRefusal(conflict, entryFromApi(organizerDto), during)).toBe(
			'failed'
		);
		expect(joinRefusal(false, seeker, during)).toBe('failed');
	});
});

describe('groupStatusLines', () => {
	const t = (key: string) => key;

	it('shows the organizer every answer', () => {
		expect(groupStatusLines(entryFromApi(organizerDto), t)).toEqual([
			'ruhiges_yak · calendar.dialog.CONFIRMED',
			'mutige_eule · calendar.dialog.PENDING'
		]);
	});

	it('shows an advice seeker only their own invitation', () => {
		expect(groupStatusLines(entryFromApi(seekerDto), t)).toEqual([
			'calendar.groupAppointment.invitedNote'
		]);
	});
});
