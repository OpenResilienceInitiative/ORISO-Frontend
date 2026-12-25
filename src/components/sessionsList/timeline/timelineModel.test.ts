import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vite-plus/test';
import {
	entryCountdown,
	formatEntryRange,
	hasEnded,
	buildFutureEntries,
	entriesForList,
	entryMenu,
	filterEntries,
	formatEntryDate,
	nextEntryBySession,
	type TimelineSession,
	isGone
} from './timelineModel';

/** A locale's common.json as a key lookup; a missing key comes back as itself. */
const catalogue = (locale: string) => {
	const json = JSON.parse(
		readFileSync(
			resolve(process.cwd(), `src/resources/i18n/${locale}/common.json`),
			'utf8'
		)
	);
	return (key: string): string => {
		const value = key
			.split('.')
			.reduce<unknown>(
				(node, part) => (node as Record<string, unknown>)?.[part],
				json
			);
		return typeof value === 'string' ? value : key;
	};
};
const de = catalogue('de');

const NOW = new Date('2026-10-28T10:00:00');
const sessions: TimelineSession[] = [
	{
		sessionId: 1,
		title: 'Elternrunde',
		kind: 'group',
		topic: 'Familie',
		lastActivity: 1,
		lastMessage: '',
		canConfigure: true
	},
	{
		sessionId: 2,
		title: 'ruhiges Yak Kim',
		kind: 'one-to-one',
		topic: 'Sucht',
		lastActivity: 2,
		lastMessage: ''
	}
];
const build = () =>
	buildFutureEntries({
		now: NOW,
		sessions,
		seriesToSession: { 90: 1 },
		occurrences: [
			{
				seriesId: 90,
				occurrenceIndex: 2,
				start: '2026-11-11T18:00:00',
				duration: 60,
				modality: 'VIDEO'
			},
			{
				seriesId: 90,
				occurrenceIndex: 1,
				start: '2026-11-04T18:00:00',
				duration: 60,
				modality: 'VIDEO'
			},
			{
				seriesId: 90,
				occurrenceIndex: 0,
				start: '2026-10-21T18:00:00',
				duration: 60,
				modality: 'VIDEO'
			}
		],
		bookings: [
			{
				id: 7,
				startTime: '2026-10-29T17:00:00',
				location: 'PHONE_CALL',
				sessionId: 2
			},
			{ id: 8, startTime: '2026-10-30T09:00:00', location: 'IN_PERSON' }
		]
	});

describe('future entries', () => {
	it('keeps one entry per upcoming date, nearest first, past ones dropped', () => {
		expect(build().map((e) => e.key)).toEqual([
			'booking-7',
			'booking-8',
			'occ-90-1',
			'occ-90-2'
		]);
	});

	/* Dev, 4 Dec 2026: a create whose answer got lost was sent again, so the
	   server held two rows for one appointment and it stood twice above
	   "Jetzt". */
	describe('one pill per appointment', () => {
		const buildBookings = (
			bookings: Parameters<typeof buildFutureEntries>[0]['bookings']
		) =>
			buildFutureEntries({
				now: NOW,
				sessions,
				seriesToSession: {},
				occurrences: [],
				bookings
			}).map((entry) => entry.key);
		const booking = {
			startTime: '2026-10-29T17:00:00Z',
			endTime: '2026-10-29T18:00:00Z',
			location: 'VIDEO_CALL' as const,
			sessionId: 2
		};

		it('shows a booking the server holds twice only once, the first one', () => {
			expect(
				buildBookings([
					{ ...booking, id: 7 },
					// The same moment, written with an offset.
					{
						...booking,
						id: 9,
						startTime: '2026-10-29T18:00:00+01:00',
						endTime: '2026-10-29T19:00:00+01:00'
					}
				])
			).toEqual(['booking-7']);
		});

		it('shows a booking that arrives twice with the same id once', () => {
			expect(
				buildBookings([
					{ ...booking, id: 7 },
					{ ...booking, id: 7 }
				])
			).toEqual(['booking-7']);
		});

		it('keeps bookings that differ in conversation, time, medium or state', () => {
			expect(
				buildBookings([
					{ ...booking, id: 1 },
					{ ...booking, id: 2, sessionId: 3 },
					{ ...booking, id: 3, endTime: '2026-10-29T18:30:00Z' },
					{ ...booking, id: 4, location: 'PHONE_CALL' },
					{ ...booking, id: 5, requested: true },
					{ ...booking, id: 6, startTime: '2026-10-30T17:00:00Z' }
				])
			).toHaveLength(6);
		});

		it('keeps two bookings at the same time that name no conversation', () => {
			const { sessionId: _none, ...unassigned } = booking;
			expect(
				buildBookings([
					{ ...unassigned, id: 1, askerId: 'a' },
					{ ...unassigned, id: 2, askerId: 'b' },
					{ ...unassigned, id: 3 },
					{ ...unassigned, id: 4 }
				])
			).toHaveLength(4);
		});
	});

	it('maps modality and the room', () => {
		const [phone, onSite, group] = build();
		expect(phone.modality).toBe('audio');
		expect(phone.sessionId).toBe(2);
		expect(onSite.modality).toBe('location');
		expect(group.title).toBe('Elternrunde');
		expect(group.modality).toBe('video');
		expect(group.canConfigure).toBe(true);
	});

	it('shows an entry without a room only when no filter is on', () => {
		const entries = build();
		expect(filterEntries(entries, 'all')).toHaveLength(4);
		expect(filterEntries(entries, 'one-to-one').map((e) => e.key)).toEqual([
			'booking-7'
		]);
		expect(filterEntries(entries, 'group')).toHaveLength(2);
	});
});

describe('what the actions need', () => {
	it('keeps the original start of a date and the cal.com handles of a booking', () => {
		const [phone, , group] = build();
		expect(group.occurrence).toEqual({
			seriesId: 90,
			originalStart: '2026-11-04T18:00:00',
			duration: 60,
			modality: 'VIDEO'
		});
		expect(phone.booking?.id).toBe(7);
	});

	it('a group the counsellor does not moderate offers no changes', () => {
		const items = entryMenu(
			{ kind: 'group', canDuplicate: false, canModerate: false },
			'counsellor'
		);
		expect(items.map((i) => i.key)).toEqual(['reminder']);
	});
});

describe('next appointment per room', () => {
	it('keeps the nearest date of every room, skips entries without a room', () => {
		const next = nextEntryBySession(build());
		expect([...next.keys()].sort()).toEqual([1, 2]);
		expect(next.get(1)?.key).toBe('occ-90-1');
		expect(next.get(2)?.key).toBe('booking-7');
	});
});

describe('entry date', () => {
	it('writes "Mi 4. Nov 18:00"', () => {
		expect(formatEntryDate(new Date('2026-11-04T18:00:00'))).toBe(
			'Mi 4. Nov 18:00'
		);
	});
});

describe('entry menu', () => {
	const keys = (kind: 'group' | 'one-to-one', role: 'counsellor' | 'asker') =>
		entryMenu(
			{
				kind,
				canDuplicate: kind === 'group',
				canConfigure: kind === 'group'
			},
			role
		).map((i) => `${i.key}${i.disabled ? '*' : ''}`);

	it('counsellor, group', () => {
		expect(keys('group', 'counsellor')).toEqual([
			'edit*',
			'cancel',
			'duplicate',
			'configure',
			'reminder*'
		]);
	});

	it('allows date cancellation but withholds group configuration for a co-moderator', () => {
		const items = entryMenu(
			{
				kind: 'group',
				canModerate: true,
				canDuplicate: true,
				canConfigure: false
			},
			'counsellor'
		);
		expect(items.find(({ key }) => key === 'cancel')?.disabled).toBe(false);
		expect(items.some(({ key }) => key === 'configure')).toBe(false);
	});

	it('counsellor, 1:1 reschedules instead of editing', () => {
		expect(keys('one-to-one', 'counsellor')).toEqual([
			'reschedule',
			'cancel',
			'reminder*'
		]);
	});

	it('asker may cancel a 1:1 but not a group date yet', () => {
		expect(keys('one-to-one', 'asker')).toEqual(['reminder*', 'cancel']);
		expect(keys('group', 'asker')).toEqual(['reminder*', 'cancel*']);
	});
});

describe('entries in the real list', () => {
	const entry = (key: string, sessionId?: number, kind = 'group') =>
		({ key, sessionId, kind }) as any;
	const all = [
		entry('own-group', 1),
		entry('hidden-group', 2),
		entry('booking', undefined, 'one-to-one')
	];

	it('a group date shows only while its room is a visible row', () => {
		expect(
			entriesForList(all, new Set(['group:1']), false).map((e) => e.key)
		).toEqual(['own-group', 'booking']);
	});

	it('a date without a room shows only without filter or search', () => {
		expect(
			entriesForList(all, new Set(['group:1', 'group:2']), true).map(
				(e) => e.key
			)
		).toEqual(['own-group', 'hidden-group']);
	});

	it('a 1:1 twin follows its conversation through a filter', () => {
		const twin = [entry('twin', 7, 'one-to-one')];
		const shown = (rooms: string[], hasFilter: boolean) =>
			entriesForList(twin, new Set(rooms), hasFilter).length;
		expect(shown(['one-to-one:7'], true)).toBe(1);
		expect(shown([], true)).toBe(0);
		// Its conversation is not loaded yet: not lost while nothing filters.
		expect(shown([], false)).toBe(1);
		// A group with the same id is another room.
		expect(shown(['group:7'], true)).toBe(0);
	});

	it('maps a 1:1 appointment to its conversation, not a group with that id', () => {
		const [twin] = buildFutureEntries({
			now: NOW,
			occurrences: [],
			seriesToSession: {},
			sessions: [
				{ ...sessions[0], sessionId: 7, title: 'Gruppe' },
				{ ...sessions[1], sessionId: 7, matrixRoomId: '!a:b' }
			],
			bookings: [
				{
					id: 'u-1',
					appointmentId: 'u-1',
					sessionId: 7,
					startTime: '2026-10-29T10:00:00Z',
					location: 'CHAT'
				}
			]
		});
		expect(twin.title).toBe('ruhiges Yak Kim');
		expect(twin.matrixRoomId).toBe('!a:b');
		expect(twin.booking?.appointmentId).toBe('u-1');
	});

	it('nobody but the counsellor of a room gets its change actions', () => {
		const items = entryMenu(
			{ kind: 'one-to-one', canDuplicate: false, canModerate: false },
			'counsellor'
		);
		expect(items.map((i) => i.key)).toEqual(['reminder']);
	});

	describe('a request waiting for the counsellor (FE#2287)', () => {
		const request = {
			kind: 'one-to-one' as const,
			canDuplicate: false,
			canModerate: true,
			requested: true as const
		};

		it('lets the counsellor confirm or decline it, nothing else', () => {
			const items = entryMenu(request, 'counsellor', de);
			expect(items.map((i) => [i.key, i.title, i.disabled])).toEqual([
				['confirm', 'Termin bestätigen', false],
				['decline', 'Termin ablehnen', false]
			]);
		});

		it('lets the advice seeker withdraw it through the cancel entry', () => {
			const items = entryMenu(request, 'asker', de);
			expect(items.map((i) => [i.key, i.title, i.disabled])).toEqual([
				['cancel', 'Anfrage zurückziehen', false]
			]);
		});

		it('carries the request from the booking to its entry', () => {
			const [twin] = buildFutureEntries({
				now: new Date('2026-10-28T10:00:00Z'),
				occurrences: [],
				seriesToSession: {},
				sessions: [],
				bookings: [
					{
						id: 'r-1',
						appointmentId: 'r-1',
						startTime: '2026-10-29T10:00:00Z',
						location: 'VIDEO_CALL',
						requested: true
					}
				]
			});
			expect(twin.requested).toBe(true);
		});

		it('counts a request as gone from its start, an appointment from its end', () => {
			const start = new Date('2026-10-29T10:00:00Z');
			const end = new Date('2026-10-29T11:00:00Z');
			const during = new Date('2026-10-29T10:30:00Z');
			const before = new Date('2026-10-29T09:59:00Z');
			expect(isGone({ start, end, requested: true }, during)).toBe(true);
			expect(isGone({ start, end, requested: true }, before)).toBe(false);
			expect(isGone({ start, end }, during)).toBe(false);
			expect(isGone({ start, end }, end)).toBe(true);
		});

		it('drops a request once its start has passed: it has expired', () => {
			const entries = buildFutureEntries({
				now: new Date('2026-10-29T10:00:00Z'),
				occurrences: [],
				seriesToSession: {},
				sessions: [],
				bookings: [
					{
						id: 'started',
						appointmentId: 'started',
						startTime: '2026-10-29T10:00:00Z',
						endTime: '2026-10-29T11:00:00Z',
						location: 'VIDEO_CALL',
						requested: true
					},
					{
						id: 'booked',
						appointmentId: 'booked',
						startTime: '2026-10-29T09:30:00Z',
						endTime: '2026-10-29T10:30:00Z',
						location: 'VIDEO_CALL'
					}
				]
			});
			expect(entries.map((entry) => entry.key)).toEqual([
				'booking-booked'
			]);
		});
	});
});

describe('pill time and countdown', () => {
	const now = new Date('2026-10-28T10:00:00');
	const inMinutes = (minutes: number) =>
		new Date(now.getTime() + minutes * 60_000);

	it('leaves out the day today and names it on any other day', () => {
		expect(
			formatEntryRange({ start: inMinutes(30), end: inMinutes(90) }, now)
		).toBe('10:30–11:30');
		expect(
			formatEntryRange(
				{
					start: new Date('2026-10-30T18:00:00'),
					end: new Date('2026-10-30T19:00:00')
				},
				now
			)
		).toBe('Fr 30. Okt 18:00–19:00');
	});

	it('turns red from five minutes before and runs on as "läuft"', () => {
		expect(entryCountdown({ start: inMinutes(6) }, now).soon).toBe(false);
		expect(entryCountdown({ start: inMinutes(5) }, now).soon).toBe(true);
		expect(entryCountdown({ start: inMinutes(-1) }, now)).toEqual({
			running: true,
			soon: true
		});
	});

	it('counts calendar days: late tonight is hours, past midnight "morgen"', () => {
		expect(
			entryCountdown({ start: new Date('2026-10-28T22:00:00') }, now)
				.label
		).toBe('in 12 Std.');
		expect(
			entryCountdown({ start: new Date('2026-10-29T01:00:00') }, now)
				.label
		).toBe('morgen');
		expect(
			entryCountdown({ start: new Date('2026-11-02T09:00:00') }, now)
				.label
		).toBe('in 5 Tagen');
	});

	it('keeps a running appointment until its end', () => {
		const running = { start: inMinutes(-10), end: inMinutes(50) };
		expect(hasEnded(running, now)).toBe(false);
		expect(
			hasEnded({ start: inMinutes(-10), end: inMinutes(-1) }, now)
		).toBe(true);
		expect(hasEnded({ start: inMinutes(-1) }, now)).toBe(true);
	});
});

describe('entry menu language (FE#2866)', () => {
	const every = (t: (key: string) => string) =>
		(['counsellor', 'asker'] as const).flatMap((role) =>
			(['group', 'one-to-one'] as const).flatMap((kind) => [
				...entryMenu(
					{ kind, canDuplicate: true, canConfigure: true },
					role,
					t
				),
				...entryMenu(
					{
						kind: 'one-to-one',
						canDuplicate: false,
						requested: true
					},
					role,
					t
				)
			])
		);

	it.each(['de', 'en', 'fr', 'ru', 'ti', 'tr'])(
		'%s has every entry and the labels',
		(locale) => {
			const t = catalogue(locale);
			for (const item of every(t)) {
				expect(item.title).not.toContain('menuItems');
				expect(item.description).not.toContain('menuItems');
			}
			for (const key of ['menu', 'menuItems.label']) {
				expect(
					t(`sessionList.timeline.appointment.${key}`)
				).not.toContain('.');
			}
		}
	);

	it('shows English in the English UI and marks unbuilt entries', () => {
		const items = entryMenu(
			{ kind: 'one-to-one', canDuplicate: false },
			'counsellor',
			catalogue('en')
		);
		expect(items.map((i) => [i.title, i.description])).toEqual([
			['Move appointment', 'Choose a new time.'],
			['Cancel appointment', 'Cancel only this appointment.'],
			['Set reminder', 'How early and how insistent (coming soon)']
		]);
	});
});
