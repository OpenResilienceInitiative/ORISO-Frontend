// @vitest-environment oriso-jsdom
/**
 * One entry in the grid (prototype v17): the person's avatar, the kind
 * icon, the title, "10:00–11:00" below it in the wide time grids, plain
 * rows in the list, and a flash when just created.
 */
import * as React from 'react';
import { useCalendarController } from '@fullcalendar/react';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { CalendarEntry, Colleague } from './calendarModel';
import { CalendarView, type CalendarViewProps } from './CalendarView';

vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (key: string, options?: Record<string, unknown>) =>
			options ? `${key} ${JSON.stringify(options)}` : key,
		i18n: { language: 'de' }
	})
}));

// jsdom lacks what FullCalendar measures with.
if (typeof window.ResizeObserver === 'undefined')
	window.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
if (!HTMLElement.prototype.scrollTo)
	HTMLElement.prototype.scrollTo = () => undefined;
if (!window.matchMedia)
	window.matchMedia = ((query: string) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: () => undefined,
		removeListener: () => undefined,
		addEventListener: () => undefined,
		removeEventListener: () => undefined,
		dispatchEvent: () => false
	})) as typeof window.matchMedia;

afterEach(cleanup);

const at = (hour: number, minute = 0) =>
	new Date(2026, 10, 16, hour, minute).toISOString();
const KAYA: Colleague = {
	id: 'kaya',
	displayName: 'A. Kaya',
	agencyName: 'Nord',
	relation: 'sameAgency'
};
const OWN: CalendarEntry = {
	id: 'own',
	type: 'appointment',
	kind: 'video',
	title: 'mutige_eule',
	start: at(10),
	end: at(11),
	ownerId: 'me'
};
const EULE_AVATAR = {
	userId: '@eule:oriso',
	username: 'mutige_eule',
	choice: { kind: 'animal' as const, file: 'magpie.svg' }
};
const SHORT: CalendarEntry = {
	...OWN,
	id: 'short',
	start: at(12),
	end: at(12, 30)
};
const COLLEAGUE: CalendarEntry = {
	...OWN,
	id: 'kaya-1',
	title: 'graue_gans',
	start: at(14),
	end: at(15),
	ownerId: 'kaya'
};

const Grid = (
	props: Partial<CalendarViewProps> & Pick<CalendarViewProps, 'view'>
) => {
	const controller = useCalendarController();
	return (
		<CalendarView
			controller={controller}
			role="consultant"
			ownerId="me"
			entries={[OWN, SHORT, COLLEAGUE]}
			colleagues={{ kaya: KAYA }}
			now={new Date(2026, 10, 16, 8)}
			initialDate={new Date(2026, 10, 16)}
			{...props}
		/>
	);
};
const shown = (id: string) =>
	document.querySelector<HTMLElement>(`[data-entry-id="${id}"]`);

describe('CalendarView — one entry (prototype v17)', () => {
	it('shows the advice seeker as an avatar and the time below from 45 minutes', async () => {
		render(<Grid view="workWeek" />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		const own = shown('own')!;
		expect(own.className).toContain('calEntry--appointment');
		expect(own.querySelector('.calEntry__avatar')!.textContent).toBe('ME');
		expect(own.querySelector('.calEntry__avatar')!.className).toMatch(
			/calAvatar--tone-\d/
		);
		expect(own.querySelector('.calEntry__range')!.textContent).toBe(
			'10:00–11:00'
		);
		// Half an hour has no room for a second line (a real 30-minute
		// entry, review 4589304618).
		expect(
			new Date(SHORT.end).getTime() - new Date(SHORT.start).getTime()
		).toBe(30 * 60_000);
		expect(shown('short')!.querySelector('.calEntry__range')).toBeNull();
	});

	it('shows a colleague’s entry with the colleague’s avatar, without a name prefix', async () => {
		render(<Grid view="month" />);
		await waitFor(() => expect(shown('kaya-1')).not.toBeNull());
		const entry = shown('kaya-1')!;
		expect(entry.className).toContain('calEntry--colleague');
		expect(entry.querySelector('.calEntry__avatar')!.textContent).toBe(
			'AK'
		);
		expect(
			entry.querySelector('.calEntry__title')!.textContent
		).not.toContain('A. Kaya ·');
		// The month names the start, the time grid does not.
		expect(entry.querySelector('.calEntry__time')).not.toBeNull();
	});

	it('shows the motif a colleague picked on their entries (US#1849)', async () => {
		render(
			<Grid
				view="workWeek"
				colleagues={{
					kaya: {
						...KAYA,
						avatar: { avatarKind: 'ICON', avatarId: 'owl' }
					}
				}}
			/>
		);
		await waitFor(() => expect(shown('kaya-1')).not.toBeNull());
		expect(
			shown('kaya-1')!.querySelector(
				'[data-testid="calendar-person-avatar"] [data-testid="counsellor-avatar"]'
			)
		).not.toBeNull();
	});

	it('shows a colleague without a pick in initials on the counsellor circle (US#1849)', async () => {
		render(<Grid view="month" />);
		await waitFor(() => expect(shown('kaya-1')).not.toBeNull());
		const avatar = shown('kaya-1')!.querySelector('.calEntry__avatar')!;
		expect(avatar.className).toContain('calAvatar--counsellor');
		expect(avatar.className).not.toMatch(/calAvatar--tone-\d/);
	});

	it('draws an advice seeker’s request dashed like a move proposal, with its status (FE#2287)', async () => {
		const request: CalendarEntry = {
			...OWN,
			id: 'req',
			start: at(16),
			end: at(17),
			requested: true,
			movable: false
		};
		render(<Grid view="workWeek" entries={[OWN, request]} />);
		await waitFor(() => expect(shown('req')).not.toBeNull());
		const entry = shown('req')!;
		expect(entry.className).toContain('calEntry--proposal');
		expect(entry.className).toContain('calEntry--requested');
		expect(entry.querySelector('.calEntry__status')!.textContent).toBe(
			'calendar.appointmentRequest.status'
		);
		expect(entry.getAttribute('aria-label')).toContain(
			'calendar.appointmentRequest.status'
		);
		expect(shown('own')!.className).not.toContain('calEntry--proposal');
	});

	it('draws the list as plain rows', async () => {
		render(<Grid view="list" />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		expect(shown('own')!.className).toContain('calEntry--listRow');
		expect(shown('own')!.querySelector('.calEntry__time')).toBeNull();
	});

	it('offers "+" after an own list row: an hour, or the gap (#2744)', async () => {
		const onSelectRange = vi.fn();
		const onEntryOpen = vi.fn();
		render(
			<Grid
				view="list"
				onSelectRange={onSelectRange}
				onEntryOpen={onEntryOpen}
			/>
		);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		// The colleague's row has none; the own rows do.
		expect(
			shown('kaya-1')!.querySelector('[data-cy="calendar-insert-after"]')
		).toBeNull();
		const plus = shown('own')!.querySelector<HTMLButtonElement>(
			'[data-cy="calendar-insert-after"]'
		)!;
		expect(plus.getAttribute('aria-label')).toBe(
			'calendar.list.insertAfter {"time":"11:00"}'
		);
		fireEvent.click(plus);
		const [range] = onSelectRange.mock.calls[0];
		expect(range.start).toEqual(new Date(at(11)));
		expect(range.end).toEqual(new Date(at(12)));
		await new Promise((resolve) => setTimeout(resolve, 400));
		expect(onEntryOpen).not.toHaveBeenCalled();
	});

	it('opens the insert range on a touch hold and still opens the entry on a tap', async () => {
		const onSelectRange = vi.fn();
		const onEntryOpen = vi.fn();
		render(
			<Grid
				view="list"
				onSelectRange={onSelectRange}
				onEntryOpen={onEntryOpen}
			/>
		);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		const open = shown('own')!.querySelector('.calEntry__listOpen')!;
		const touch = (
			type: 'pointerdown' | 'pointerup' | 'pointercancel',
			time: number
		) =>
			fireEvent(
				open,
				Object.defineProperties(new Event(type, { bubbles: true }), {
					pointerType: { value: 'touch' },
					isPrimary: { value: true },
					timeStamp: { value: time }
				})
			);

		touch('pointerdown', 1);
		touch('pointerup', 550);
		fireEvent.click(open);
		await waitFor(() => expect(onSelectRange).toHaveBeenCalledOnce());
		expect(onSelectRange).toHaveBeenCalledWith(
			{ start: new Date(at(11)), end: new Date(at(12)) },
			expect.objectContaining({
				x: expect.any(Number),
				y: expect.any(Number)
			})
		);
		expect(onEntryOpen).not.toHaveBeenCalled();

		touch('pointerdown', 1000);
		touch('pointercancel', 1100);
		touch('pointerup', 1700);
		expect(onSelectRange).toHaveBeenCalledOnce();

		touch('pointerdown', 2000);
		touch('pointerup', 2080);
		fireEvent.click(open);
		expect(onEntryOpen).toHaveBeenCalledOnce();
		expect(onSelectRange).toHaveBeenCalledOnce();
	});

	it('offers no "+" in the list without a way to create (#2744)', async () => {
		render(<Grid view="list" />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		expect(
			document.querySelector('[data-cy="calendar-insert-after"]')
		).toBeNull();
	});

	it('counts people omitted from the calendar preview without inventing names', async () => {
		const group: CalendarEntry = {
			id: 'group',
			type: 'group',
			title: 'Circle',
			start: at(17),
			end: at(18),
			ownerId: 'me',
			participantCount: 5,
			participants: ['A', 'B', 'C'].map((id) => ({ id, displayName: id }))
		};
		render(<Grid view="list" entries={[group]} />);
		await waitFor(() =>
			expect(shown('group')?.textContent).toContain('+2')
		);
	});
	it('keeps an explicitly shared avatar anonymous when the calendar withholds its name', async () => {
		const entry: CalendarEntry = {
			...OWN,
			id: 'preview',
			type: 'group',
			participantCount: 4,
			participants: [{ id: 'private-account', avatarId: 'magpie' }]
		};
		render(<Grid view="list" entries={[entry]} />);
		await waitFor(() =>
			expect(shown('preview')?.textContent).toContain('+3')
		);
		const row = shown('preview')!;
		expect(
			row
				.querySelector('[data-cy="participant-avatar"]')
				?.getAttribute('aria-label')
		).toBe('groupChat.roles.PARTICIPANT');
		expect(row.textContent).not.toContain('private-account');
		expect(row.querySelector('.calEntry__listOpen [tabindex]')).toBeNull();
	});

	it('shows only the count when the calendar withholds all previews', async () => {
		render(
			<Grid
				view="list"
				entries={[{ ...OWN, type: 'group', participantCount: 5 }]}
			/>
		);
		await waitFor(() => expect(shown('own')?.textContent).toContain('+5'));
		expect(
			shown('own')?.querySelector('[data-cy="participant-avatar"]')
		).toBeNull();
	});

	it('puts the kind on a primary plate in the list, leading where no person is (#2744)', async () => {
		const group: CalendarEntry = {
			id: 'group',
			type: 'group',
			title: 'Selbsthilfegruppe',
			start: at(17),
			end: at(18),
			ownerId: 'me'
		};
		render(<Grid view="list" entries={[OWN, group]} />);
		await waitFor(() => expect(shown('group')).not.toBeNull());
		const icon = (id: string) =>
			shown(id)!.querySelector('[data-testid="calendar-entry-icon"]')!;
		expect(icon('own').className).toContain('calEntry__icon--plate');
		expect(icon('own').className).not.toContain('calEntry__icon--lead');
		expect(icon('group').className).toContain('calEntry__icon--lead');
	});

	it('uses the team chat glyph only for a colleague appointment in chat', async () => {
		const team: CalendarEntry = {
			...OWN,
			id: 'team',
			kind: 'chat',
			title: 'Teamtermin',
			meeting: {
				colleagueId: 'kaya',
				colleagueName: 'A. Kaya',
				status: 'confirmed',
				invited: false
			}
		};
		const teamVideo: CalendarEntry = {
			...team,
			id: 'team-video',
			kind: 'video'
		};
		render(<Grid view="list" entries={[OWN, team, teamVideo]} />);
		await waitFor(() => expect(shown('team')).not.toBeNull());
		const glyph = (id: string) =>
			shown(id)!.querySelector('[data-testid="calendar-entry-icon"] svg');
		expect(glyph('team')?.classList.contains('calendarGlyph--team')).toBe(
			true
		);
		expect(glyph('team-video')?.outerHTML).toBe(glyph('own')?.outerHTML);
	});

	it('keeps the plain kind glyph in the time grid (#2744)', async () => {
		render(<Grid view="week" />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		expect(
			shown('own')!.querySelector('[data-testid="calendar-entry-icon"]')!
				.className
		).toBe('calEntry__icon');
	});

	it('shows the advice seeker’s real avatar at 32 px in the list (FE#2325)', async () => {
		const withAvatar = { ...OWN, avatar: EULE_AVATAR };
		render(<Grid view="list" entries={[withAvatar, COLLEAGUE]} />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		const avatar = shown('own')!.querySelector<HTMLElement>(
			'[data-testid="user-avatar"]'
		)!;
		expect(avatar.style.width).toBe('32px');
		expect(shown('own')!.textContent).not.toContain('ME');
	});

	it('shows the real avatar at 32 px in an hour of the time grid, the dot in half an hour (FE#2325)', async () => {
		render(
			<Grid
				view="workWeek"
				entries={[
					{ ...OWN, avatar: EULE_AVATAR },
					{ ...SHORT, avatar: EULE_AVATAR }
				]}
			/>
		);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		const big = shown('own')!.querySelector<HTMLElement>(
			'[data-testid="user-avatar"]'
		)!;
		expect(big.style.width).toBe('32px');
		// The avatar leads the box; title and time stand beside it.
		expect(
			shown('own')!.querySelector('.calEntry__inner--lead')
		).not.toBeNull();
		expect(
			shown('own')!.querySelector('.calEntry__range')!.textContent
		).toBe('10:00–11:00');
		const dot = shown('short')!.querySelector<HTMLElement>(
			'[data-testid="user-avatar"]'
		)!;
		expect(dot.style.width).toBe('18px');
	});

	it('keeps the initials where the avatar is not known (FE#2325)', async () => {
		render(<Grid view="list" />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		expect(
			shown('own')!.querySelector('[data-testid="user-avatar"]')
		).toBeNull();
		const fallback =
			shown('own')!.querySelector<HTMLElement>('.calEntry__avatar')!;
		expect(fallback.textContent).toBe('ME');
		expect(fallback.style.width).toBe('32px');
	});

	it('flashes an entry just created', async () => {
		render(<Grid view="workWeek" flashIds={['own', 'kaya-1']} />);
		await waitFor(() => expect(shown('own')).not.toBeNull());
		expect(shown('own')!.className).toContain('calEntry--flash');
		expect(shown('short')!.className).not.toContain('calEntry--flash');
	});
});
