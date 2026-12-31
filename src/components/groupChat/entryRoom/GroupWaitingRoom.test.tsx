// @vitest-environment oriso-jsdom

import * as React from 'react';
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import type { GroupChatSeries } from '../groupChatSeries';
import { getGroupWaitingRoomSchedule } from './groupWaitingRoomData';

vi.mock('lottie-web', () => ({ default: {} }));
const apiPatchUserData = vi.fn(() => Promise.resolve());
vi.mock('../../../api/apiPatchUserData', () => ({
	apiPatchUserData: (...args: unknown[]) =>
		(apiPatchUserData as (...a: unknown[]) => Promise<void>)(...args)
}));
const freshUserData = {
	dataPrivacyConfirmation: '2026-10-16T12:00:00Z',
	termsAndConditionsConfirmation: '2026-10-16T12:00:00Z'
};
const apiGetUserData = vi.fn(() => Promise.resolve(freshUserData));
vi.mock('../../../api/apiGetUserData', () => ({
	apiGetUserData: () => apiGetUserData()
}));
vi.mock('lottie-react', () => ({ default: () => null }));
/* The closing animation has its own tests. Here it only runs the swap and notes
   what the swap handed back: `false` says the person stays. */
const swapResult = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('../../transition/closing/useClosingAnimation', () => ({
	useClosingAnimation: () => ({
		play: async ({ onCovered }: { onCovered: () => unknown }) => {
			swapResult.value = await onCovered();
			return { played: true };
		}
	})
}));
/* The group's department: only a room with an agency has one. */
vi.mock('../consent/useGroupDepartment', () => ({
	useGroupDepartment: (agencyId?: number | null) =>
		agencyId
			? { status: 'ready', department: { agencyId, topicId: 3 } }
			: { status: 'ready', department: null }
}));
const DEPARTMENT_SENTENCE =
	'Ich stimme der Datenschutzerklärung der Caritas Berlin zu.';
const apiGetConsentText = vi.fn((agencyId: number, topicId: number) =>
	Promise.resolve({
		status: 'ok',
		consentText: { sentence: DEPARTMENT_SENTENCE, versionId: 4 },
		agencyId,
		topicId
	})
);
vi.mock('../../../api/apiGetConsentText', () => ({
	apiGetConsentText: (agencyId: number, topicId: number) =>
		apiGetConsentText(agencyId, topicId)
}));

vi.mock('../../../api/apiGetPublicTopicName', () => ({
	apiGetPublicTopicName: () => Promise.resolve('Trauer')
}));
vi.mock('../../../api/apiGetAgencyId', () => ({
	apiGetAgencyById: () => Promise.resolve({ id: 7, name: 'Caritas Berlin' })
}));
vi.mock('../../stage/stage', () => ({ Stage: () => null }));
vi.mock('../../stageLayout/StageLayout', () => ({
	StageLayout: ({
		children,
		headerStart
	}: {
		children: React.ReactNode;
		headerStart?: React.ReactNode;
	}) => (
		<main>
			<header data-testid="header-start">{headerStart}</header>
			{children}
		</main>
	)
}));
vi.mock('react-i18next', () => ({
	useTranslation: () => ({
		t: (
			_key: string,
			fallback?: string | { defaultValue?: string; agency?: string }
		) =>
			typeof fallback === 'object'
				? (fallback.defaultValue ?? _key).replace(
						'{{agency}}',
						fallback.agency ?? ''
					)
				: (fallback ?? _key),
		i18n: { language: 'de', resolvedLanguage: 'de' }
	})
}));

const { UserDataContext } = await import(
	'../../../globalState/context/UserDataContext'
);
const { GroupWaitingRoom, entryRoomClockHeight } = await import(
	'./GroupWaitingRoom'
);

const NOW = Date.UTC(2026, 8, 4, 14, 0, 0);
const renderRoom = (active: boolean, onJoin = vi.fn()) => {
	const view = render(
		<GroupWaitingRoom
			topicName="Trauerbegleitung"
			agencyName="Caritas Berlin"
			plannedStart={new Date(NOW + 3 * 24 * 3600e3)}
			durationMinutes={90}
			eventId={15}
			welcomeText="Schön, dass Sie da sind."
			rules={['Was hier gesagt wird, bleibt hier.']}
			active={active}
			onJoin={onJoin}
			nowMs={NOW}
		/>
	);
	return Object.assign(view, { onJoin });
};

describe('GroupWaitingRoom', () => {
	afterEach(() => {
		cleanup();
		apiPatchUserData.mockClear();
		apiGetUserData.mockClear();
		swapResult.value = undefined;
	});
	it('names topic and agency in the stage header', () => {
		renderRoom(false);
		const header = screen.getByTestId('header-start');
		expect(header.textContent).toContain('Trauerbegleitung');
		expect(header.textContent).toContain('Caritas Berlin');
	});

	it('keeps topic and agency on their own lines, never dash-joined', () => {
		renderRoom(false);
		// Both strings come from the API. A dash coded between them reads as
		// part of the agency's name as soon as one of the two is missing.
		const header = screen.getByTestId('header-start');
		expect(header.textContent).not.toMatch(/[\u2013\u2014]/);
		expect(header.textContent).toBe('TrauerbegleitungCaritas Berlin');
	});

	it('shows "Beitreten" shut until the moderator opens the group', () => {
		const { onJoin } = renderRoom(false);
		const join = screen.getByTestId('group-entry-join');
		expect((join as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(join);
		expect(onJoin).not.toHaveBeenCalled();
	});

	/* Frank, 2026-10-17: the sheet says whom the person joins. */
	it('names the counselling centre in the consent sheet', () => {
		renderRoom(true);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		const sheet = document.querySelector('[data-cy="consent-completion"]');
		expect(sheet?.textContent).toContain(
			'Diese Gruppe wird von Caritas Berlin geleitet.'
		);
	});

	/* Frank, 2026-10-16: like the live chat, "Beitreten" first slides the
	   consent into the bar; only a ticked box lets the person in, and the
	   agreement is recorded on the account on the way (ADR-022 gate 2). */
	it('asks for consent on "Beitreten" and lets the person in once agreed', async () => {
		const { onJoin } = renderRoom(true);
		const join = () => screen.getByTestId('group-entry-join');
		expect((join() as HTMLButtonElement).disabled).toBe(false);
		fireEvent.click(join());
		expect(onJoin).not.toHaveBeenCalled();
		expect(
			document.querySelector('[data-cy="consent-completion"]')
		).not.toBeNull();

		// Only the real checkbox can grant consent.
		expect(screen.getAllByRole('checkbox')).toHaveLength(1);
		expect(join().getAttribute('data-cy-state')).toBe('incomplete');
		expect(join().querySelector('[data-cy="consent-lock"]')).not.toBeNull();
		fireEvent.click(join());
		expect(onJoin).not.toHaveBeenCalled();
		expect(apiPatchUserData).not.toHaveBeenCalled();
		expect(screen.getByRole('alert')).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByRole('checkbox'));
		fireEvent.click(screen.getByRole('checkbox'));
		expect(join().getAttribute('data-cy-state')).toBe('ready');
		expect(join().querySelector('[data-cy="consent-lock"]')).toBeNull();
		fireEvent.click(join());
		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		expect(apiPatchUserData).toHaveBeenCalledWith({
			dataPrivacyConfirmation: true,
			termsAndConditionsConfirmation: true
		});
	});

	/* The chat's own consent dialog asks when the account shows no agreement.
	   The account in memory must learn about the one just given, or the
	   person is asked a second time right after entering. */
	it('marks the agreement on the account before letting the person in', async () => {
		const setUserData = vi.fn();
		const onJoin = vi.fn();
		render(
			<UserDataContext.Provider
				value={
					{
						userData: { userName: 'eule' },
						setUserData
					} as never
				}
			>
				<GroupWaitingRoom
					topicName="Trauerbegleitung"
					agencyName="Caritas Berlin"
					plannedStart={new Date(NOW + 3 * 24 * 3600e3)}
					durationMinutes={90}
					eventId={15}
					rules={[]}
					active
					onJoin={onJoin}
					nowMs={NOW}
				/>
			</UserDataContext.Provider>
		);
		const join = () => screen.getByTestId('group-entry-join');
		fireEvent.click(join());
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(join());
		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		expect(setUserData.mock.calls[0][0]).toMatchObject({
			userName: 'eule',
			dataPrivacyConfirmation: expect.any(String)
		});
		expect(setUserData.mock.invocationCallOrder[0]).toBeLessThan(
			onJoin.mock.invocationCallOrder[0]
		);
		// Then the real account, behind.
		await waitFor(() =>
			expect(setUserData).toHaveBeenLastCalledWith(freshUserData)
		);
		// Both agreements survive the refresh — neither is lost after joining.
		expect(setUserData.mock.lastCall?.[0]).toMatchObject({
			dataPrivacyConfirmation: expect.any(String),
			termsAndConditionsConfirmation: expect.any(String)
		});
	});

	it('records and joins once when "Beitreten" is pressed twice in a row', async () => {
		const { onJoin } = renderRoom(true);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		fireEvent.click(screen.getByRole('checkbox'));
		const join = screen.getByTestId('group-entry-join');
		// Both clicks before React renders the busy state.
		act(() => {
			join.click();
			join.click();
		});
		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		expect(apiPatchUserData).toHaveBeenCalledTimes(1);
	});

	/* ORISO-Frontend#1737. The closing animation belongs to the press that lets
	   the person in, not to the one that only asks for consent. */
	it("declares the group chat's message field only on the press that lets the person in", () => {
		renderRoom(true);
		const join = () => screen.getByTestId('group-entry-join');
		expect(join().getAttribute('data-cy-closing')).toBeNull();
		fireEvent.click(join());
		expect(join().getAttribute('data-cy-closing')).toBe('messageField');
	});

	it('keeps the screen covered until the join request has settled', async () => {
		let settle: () => void = () => undefined;
		const pending = new Promise<void>((resolve) => {
			settle = resolve;
		});
		const { onJoin } = renderRoom(
			true,
			vi.fn(() => pending)
		);
		const join = () => screen.getByTestId('group-entry-join');
		fireEvent.click(join());
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(join());

		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		expect(join().getAttribute('data-cy-state')).toBe('entering');
		await act(async () => settle());
		await waitFor(() =>
			expect(join().getAttribute('data-cy-state')).not.toBe('entering')
		);
		expect(swapResult.value, 'the person is on the way').not.toBe(false);
	});

	it('takes the tick back on "Ablehnen", so reopening asks again', async () => {
		const { onJoin } = renderRoom(true);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(screen.getByRole('button', { name: 'Ablehnen' }));
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="consent-completion"]')
			).toBeNull()
		);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(
			false
		);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		expect(onJoin).not.toHaveBeenCalled();
		expect(apiPatchUserData).not.toHaveBeenCalled();
	});

	it("asks with the group department's own sentence, then records and joins", async () => {
		const onJoin = vi.fn();
		render(
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				agencyName="Caritas Berlin"
				agencyId={7}
				plannedStart={new Date(NOW + 3 * 24 * 3600e3)}
				durationMinutes={90}
				eventId={15}
				rules={[]}
				active
				onJoin={onJoin}
				nowMs={NOW}
			/>
		);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		const sheet = () =>
			document.querySelector('[data-cy="consent-completion"]');
		await waitFor(() =>
			expect(sheet()?.textContent).toContain(DEPARTMENT_SENTENCE)
		);
		expect(apiGetConsentText).toHaveBeenCalledWith(7, 3);
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(screen.getByTestId('group-entry-join'));
		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		expect(apiPatchUserData).toHaveBeenCalledTimes(1);
	});

	it('stays outside when the agreement cannot be saved', async () => {
		apiPatchUserData.mockImplementationOnce(() =>
			Promise.reject(new Error('down'))
		);
		const { onJoin } = renderRoom(true);
		fireEvent.click(screen.getByTestId('group-entry-join'));
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(screen.getByTestId('group-entry-join'));
		await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
		expect(onJoin).not.toHaveBeenCalled();
		expect(
			swapResult.value,
			'the closing animation is told the person stays'
		).toBe(false);
	});

	it('tells the closing animation the person stays when the join request fails', async () => {
		const { onJoin } = renderRoom(
			true,
			vi.fn(() => Promise.reject(new Error('join failed')))
		);
		const join = () => screen.getByTestId('group-entry-join');
		fireEvent.click(join());
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(join());

		await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
		await waitFor(() => expect(swapResult.value).toBe(false));
	});

	it('puts the explainer in the middle and the clock back on return', async () => {
		const { container } = renderRoom(false);
		const gallery = () =>
			container.querySelector('[data-cy="group-info-gallery"]');
		expect(gallery()).toBeNull();

		fireEvent.click(screen.getByTestId('group-entry-more'));
		/* Only the middle changes: the explainer stands where the clock
		   stood, and the bar with "Beitreten" stays. */
		expect(gallery()).toBeTruthy();
		expect(screen.queryByTestId('group-entry-more')).toBeNull();
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();

		fireEvent.click(screen.getByTestId('group-info-back'));
		await waitFor(() => expect(gallery()).toBeNull());
		expect(screen.getByTestId('group-entry-more')).toBeTruthy();
	});

	it('parks "Mehr erfahren" as the small control of the row', () => {
		renderRoom(false);
		const more = screen.getByTestId('group-entry-more');
		expect(more.className).toContain('MuiButton-sizeSmall');
		expect(more.className).toContain('MuiButton-outlined');
	});
});

/* #1689 / #1785 (Frank, 2026-10-19): the calendar lives in the bar — this
   date on the left, the other dates on the right — and leaves "this date"
   behind once the group has begun. The dates have their own view. */
describe('GroupWaitingRoom – dates and calendar', () => {
	const DAY = 24 * 3600e3;
	const START = new Date(NOW + 3 * DAY);
	const WEEKLY = [0, 7, 14].map((d) => new Date(START.getTime() + d * DAY));
	const renderDates = ({
		active = false,
		nowMs = NOW,
		upcomingDates = WEEKLY,
		series
	}: {
		active?: boolean;
		nowMs?: number;
		upcomingDates?: Date[];
		series?: GroupChatSeries;
	} = {}) =>
		render(
			<GroupWaitingRoom
				plannedStart={START}
				durationMinutes={90}
				eventId={15}
				rules={[]}
				active={active}
				onJoin={vi.fn()}
				nowMs={nowMs}
				upcomingDates={upcomingDates}
				series={series}
			/>
		);
	const bar = () =>
		document.querySelector(
			'[data-cy="registration-footer"]'
		) as HTMLElement;

	afterEach(cleanup);

	it('shows and exports each projected duration when the dates cannot form a series', () => {
		const starts = WEEKLY.slice(0, 2);
		const durations = [60, 90];
		const schedule = getGroupWaitingRoomSchedule(
			{
				startDateWithTime: START.toISOString(),
				chatInterval: 'WEEKLY',
				repeatCount: 2,
				duration: 60
			},
			starts.map((start, occurrenceIndex) => ({
				seriesId: 15,
				occurrenceIndex,
				start: start.toISOString(),
				originalStart: start.toISOString(),
				duration: durations[occurrenceIndex],
				modality: 'TEXT' as const
			})),
			NOW
		);
		render(
			<GroupWaitingRoom
				{...schedule}
				eventId={15}
				rules={[]}
				active={false}
				onJoin={vi.fn()}
				nowMs={NOW}
			/>
		);
		fireEvent.click(screen.getByTestId('group-entry-dates'));
		expect(screen.queryByTestId('group-upcoming-series')).toBeNull();
		const buttons = screen.getAllByTestId('group-upcoming-date-add');
		const ends = starts.map(
			(start, index) =>
				new Date(start.getTime() + durations[index] * 60_000)
		);
		const format = new Intl.DateTimeFormat('de', {
			hour: '2-digit',
			minute: '2-digit'
		});
		buttons.forEach((button, index) =>
			expect(button.textContent).toContain(
				`${format.format(starts[index])} – ${format.format(ends[index])}`
			)
		);
		fireEvent.click(buttons[1]);
		const outlook = document.querySelector<HTMLAnchorElement>(
			'a[href*="outlook.live.com"]'
		);
		expect(outlook).toBeTruthy();
		expect(new URL(outlook.href).searchParams.get('enddt')).toBe(
			ends[1].toISOString()
		);
	});

	it('offers this date and the other dates above "Beitreten" before the start', () => {
		renderDates();
		expect(bar().contains(screen.getByTestId('group-entry-calendar'))).toBe(
			true
		);
		expect(bar().contains(screen.getByTestId('group-entry-dates'))).toBe(
			true
		);
		const add = screen.getByTestId('group-entry-calendar');
		expect(add.textContent).toBe('Termin eintragen');
		// The short label stands for the whole sentence.
		expect(add.getAttribute('aria-label')).toBe(
			'Diesen Termin zum Kalender hinzufügen'
		);
		expect(screen.getByTestId('group-entry-dates').textContent).toBe(
			'Alle Termine'
		);
	});

	it('says on the shut "Beitreten" when it opens', () => {
		renderDates();
		expect(screen.getByTestId('group-entry-join').textContent).toMatch(
			/ab .*\d{2}:\d{2}/
		);
	});

	/* CodeRabbit on #1782: a weekday alone is ambiguous a week ahead, and
	   the status is all a screen reader hears on the button. */
	it('adds the date to the opening time a week or more ahead', () => {
		renderDates({ nowMs: START.getTime() - 10 * 24 * 3600e3 });
		expect(screen.getByTestId('group-entry-join').textContent).toMatch(
			/ab .*\d{2}\.\d{2}\..*\d{2}:\d{2}/
		);
		cleanup();
		renderDates();
		expect(screen.getByTestId('group-entry-join').textContent).not.toMatch(
			/\d{2}\.\d{2}\./
		);
	});

	it('drops the opening time once the moderator has opened the group', () => {
		renderDates({ active: true });
		expect(screen.getByTestId('group-entry-join').textContent).not.toMatch(
			/ab /
		);
	});

	it('calls the way to the dates "Nächste Termine" once the group runs', () => {
		renderDates({ active: true, nowMs: START.getTime() + 60e3 });
		expect(screen.getByTestId('group-entry-dates').textContent).toBe(
			'Nächste Termine'
		);
	});

	it('drops "this date" once the start has passed, keeps the later ones', () => {
		renderDates({ nowMs: START.getTime() + 60e3 });
		expect(screen.queryByTestId('group-entry-calendar')).toBeNull();
		expect(screen.getByTestId('group-entry-dates')).toBeTruthy();
	});

	it('drops "this date" once the moderator has opened the group', () => {
		renderDates({ active: true });
		expect(screen.queryByTestId('group-entry-calendar')).toBeNull();
	});

	it('never offers the date that runs early as a further date', () => {
		// Opened before its start: that date runs, the later ones are ahead.
		renderDates({ active: true });
		fireEvent.click(screen.getByTestId('group-entry-dates'));
		expect(
			document.querySelectorAll('[data-cy="group-upcoming-date"]')
		).toHaveLength(2);
	});

	it('shows no "Weitere Termine" for a one-off group opened early', () => {
		renderDates({ active: true, upcomingDates: [START] });
		expect(screen.queryByTestId('group-entry-dates')).toBeNull();
		expect(screen.queryByTestId('group-entry-calendar')).toBeNull();
	});

	it('shows no calendar row for a single date that has begun', () => {
		renderDates({
			nowMs: START.getTime() + 60e3,
			upcomingDates: [START]
		});
		expect(screen.queryByTestId('group-entry-calendar')).toBeNull();
		expect(screen.queryByTestId('group-entry-dates')).toBeNull();
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();
	});

	it('offers only this date when the group has no other', () => {
		renderDates({ upcomingDates: [START] });
		expect(screen.getByTestId('group-entry-calendar')).toBeTruthy();
		expect(screen.queryByTestId('group-entry-dates')).toBeNull();
	});

	/* #1782 review: the gallery's history marker was popped after the dates
	   view had pushed its own, and the queued back closed the dates. */
	it('keeps one history marker from "Mehr erfahren" to the dates', () => {
		renderDates();
		const push = vi.spyOn(window.history, 'pushState');
		const back = vi.spyOn(window.history, 'back');
		fireEvent.click(screen.getByTestId('group-entry-more'));
		fireEvent.click(screen.getByTestId('group-entry-dates'));
		expect(
			document.querySelector('[data-cy="group-upcoming-dates"]')
		).toBeTruthy();
		// One marker for the whole excursion; no queued back to race.
		expect(push).toHaveBeenCalledTimes(1);
		expect(back).not.toHaveBeenCalled();
		push.mockRestore();
		back.mockRestore();
	});

	/* CodeRabbit on #1782: the marker keeps the router's state, or a later
	   POP onto it loses React Router's position. */
	it("keeps the router's state on the history marker", () => {
		window.history.replaceState({ idx: 3, key: 'k1', usr: null }, '');
		renderDates();
		fireEvent.click(screen.getByTestId('group-entry-dates'));
		expect(window.history.state).toMatchObject({
			idx: 3,
			key: 'k1',
			groupInfoGallery: true
		});
	});

	it('moves focus into the dates and back to "Alle Termine"', async () => {
		renderDates();
		fireEvent.click(screen.getByTestId('group-entry-dates'));
		expect(document.activeElement).toBe(
			screen.getByTestId('group-dates-back')
		);
		fireEvent.click(screen.getByTestId('group-dates-back'));
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByTestId('group-entry-dates')
			)
		);
	});

	it('lists the dates ahead in the middle, "Beitreten" stays below', async () => {
		renderDates({ nowMs: START.getTime() + 60e3 });
		fireEvent.click(screen.getByTestId('group-entry-dates'));

		const view = document.querySelector('[data-cy="group-upcoming-dates"]');
		expect(view).toBeTruthy();
		// The date that has begun is not offered any more.
		expect(
			document.querySelectorAll('[data-cy="group-upcoming-date"]')
		).toHaveLength(2);
		expect(screen.getAllByTestId('group-upcoming-date-add')).toHaveLength(
			2
		);
		expect(bar().contains(screen.getByTestId('group-entry-join'))).toBe(
			true
		);
		// The row would repeat the list's own buttons.
		expect(screen.queryByTestId('group-entry-dates')).toBeNull();

		fireEvent.click(screen.getByTestId('group-dates-back'));
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="group-upcoming-dates"]')
			).toBeNull()
		);
		expect(screen.getByTestId('group-entry-dates')).toBeTruthy();
	});
});

/* Frank, 2026-10-19: the rhythm under the headline, a calm clock counting
   up once the group runs (not the red overdue one), and the rules once on
   "Beitreten". */
describe('GroupWaitingRoom – dates as a series', () => {
	const START = new Date(NOW + 3 * 24 * 3600e3);
	const WEEKLY_SERIES: GroupChatSeries = {
		repeat: 'WEEKLY',
		count: 6,
		timeZone: 'Europe/Berlin'
	};
	const WEEKLY = [0, 7, 14].map(
		(d) => new Date(START.getTime() + d * 24 * 3600e3)
	);
	const open = (series?: GroupChatSeries, nowMs = NOW, active = false) => {
		render(
			<GroupWaitingRoom
				plannedStart={START}
				durationMinutes={90}
				eventId={15}
				rules={[]}
				active={active}
				onJoin={vi.fn()}
				nowMs={nowMs}
				upcomingDates={WEEKLY}
				series={series}
			/>
		);
		fireEvent.click(screen.getByTestId('group-entry-dates'));
	};

	afterEach(cleanup);

	it('marks the next meeting and offers the whole series', () => {
		open(WEEKLY_SERIES);
		const dates = document.querySelectorAll(
			'[data-cy="group-upcoming-date"]'
		);
		expect(dates[0].getAttribute('data-next')).toBe('true');
		expect(dates[1].hasAttribute('data-next')).toBe(false);
		fireEvent.click(screen.getByTestId('group-upcoming-series'));
		const google = Array.from(document.querySelectorAll('a')).find((a) =>
			a.href.includes('calendar.google.com')
		) as HTMLAnchorElement;
		// Bounded by the six dates the series has left.
		expect(new URL(google.href).searchParams.get('recur')).toBe(
			'RRULE:FREQ=WEEKLY;COUNT=6'
		);
	});

	it('leaves the running date out of the series it offers', () => {
		open(WEEKLY_SERIES, START.getTime() + 60e3, true);
		fireEvent.click(screen.getByTestId('group-upcoming-series'));
		const google = Array.from(document.querySelectorAll('a')).find((a) =>
			a.href.includes('calendar.google.com')
		) as HTMLAnchorElement;
		expect(new URL(google.href).searchParams.get('recur')).toBe(
			'RRULE:FREQ=WEEKLY;COUNT=5'
		);
	});

	it('offers no series for a group that does not repeat', () => {
		open();
		expect(screen.queryByTestId('group-upcoming-series')).toBeNull();
	});
});

describe('GroupWaitingRoom – running group and rules', () => {
	const START = new Date(NOW);
	const RULES = [
		'Was hier gesagt wird, bleibt hier.',
		'Niemand muss etwas sagen.'
	];
	const renderRunning = ({
		active = true,
		nowMs = NOW + (12 * 60 + 47) * 1000,
		series,
		plannedStart = START
	}: {
		active?: boolean;
		nowMs?: number;
		series?: GroupChatSeries;
		plannedStart?: Date | null;
	} = {}) =>
		render(
			<GroupWaitingRoom
				agencyName="Caritas Berlin"
				agencyId={7}
				plannedStart={plannedStart}
				durationMinutes={90}
				eventId={15}
				rules={RULES}
				active={active}
				onJoin={vi.fn()}
				nowMs={nowMs}
				series={series}
			/>
		);

	afterEach(cleanup);

	it('names date, time and rhythm under the headline before the start', () => {
		renderRunning({
			active: false,
			nowMs: NOW - 3 * 24 * 3600e3,
			series: { repeat: 'WEEKLY', count: 6 }
		});
		const rhythm = document.querySelector(
			'[data-cy="group-entry-rhythm"]'
		) as HTMLElement;
		expect(rhythm.textContent).toMatch(
			/\d{2}\.\d{2}\. · \d{2}:\d{2} – \d{2}:\d{2} · jede Woche/
		);
	});

	it('counts up how long the group has run, in grey, without the overdue clock', () => {
		renderRunning();
		const running = document.querySelector(
			'[data-cy="group-running"]'
		) as HTMLElement;
		expect(running).toBeTruthy();
		// Animation on: the clock of clocks counts up; its label speaks.
		expect(screen.getByRole('timer').getAttribute('aria-label')).toBe(
			'Läuft seit: 0 Stunden, 12 Minuten'
		);
		expect(
			running.querySelector('[data-cy="group-running-clock"]')
		).toBeTruthy();
		expect(running.textContent).toContain(
			'Läuft gerade · Moderation ist da'
		);
		expect(
			document.querySelector('.waitingClock__overdueCaption')
		).toBeNull();
		expect(
			document.querySelector('[data-cy="group-entry-rhythm"]')
		).toBeNull();
	});

	it('leaves motion preferences to the system', () => {
		renderRunning();
		expect(screen.queryByRole('switch')).toBeNull();
	});
	/* An audio or video circle's moderator starts the call from here; the
	   chat-start button is gone, so her line must not offer the chat. */
	it.each([
		['video', 'Sie können den Video-Call starten, sobald Sie bereit sind.'],
		['audio', 'Sie können den Audio-Call starten, sobald Sie bereit sind.'],
		[undefined, 'Sie können den Chat starten, sobald Sie bereit sind.']
	] as const)(
		// The mock catalogue knows no key, so this is also the line a cached
		// catalogue without the new keys shows instead of the raw key.
		'gives the moderator of a %s circle the matching line',
		(callKind, line) => {
			render(
				<GroupWaitingRoom
					plannedStart={null}
					durationMinutes={90}
					eventId={15}
					rules={[]}
					active={false}
					audience="moderator"
					callKind={callKind}
					askConsent={false}
					onJoin={vi.fn()}
					nowMs={NOW}
				/>
			);
			expect(
				screen.getByRole('heading', {
					name: line
				})
			).toBeTruthy();
		}
	);

	/* CodeRabbit on #1782: staff in a running group are the moderation,
	   not participants waiting for it. */
	it('gives staff in a running group the moderator status', () => {
		render(
			<GroupWaitingRoom
				plannedStart={START}
				durationMinutes={90}
				eventId={15}
				rules={RULES}
				active
				askConsent={false}
				onJoin={vi.fn()}
				nowMs={NOW + 60e3}
			/>
		);
		const running = document.querySelector(
			'[data-cy="group-running"]'
		) as HTMLElement;
		expect(running.textContent).toContain('Läuft gerade');
		expect(running.textContent).not.toContain('Moderation ist da');
	});

	it('shows no clock for a group opened before its time', () => {
		renderRunning({ nowMs: NOW - 5 * 60e3 });
		expect(screen.queryByRole('timer')).toBeNull();
		expect(
			document.querySelector('[data-cy="group-running"]')?.textContent
		).toContain('Die Gruppe hat begonnen.');
	});

	it('shows the rules once on "Beitreten", the consent in the bar', async () => {
		renderRunning();
		fireEvent.click(screen.getByTestId('group-entry-join'));
		const intro = document.querySelector(
			'[data-cy="group-rules-intro"]'
		) as HTMLElement;
		expect(intro).toBeTruthy();
		expect(
			Array.from(intro.querySelectorAll('li')).map((li) =>
				li.textContent?.replace(/^\d/, '')
			)
		).toEqual(RULES);
		expect(intro.textContent).toContain('Läuft seit 12:47');
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="consent-completion"]')
			).toBeTruthy()
		);
		// Nothing red, nothing moving: the clock and the switch are gone.
		expect(document.querySelector('[data-cy="group-running"]')).toBeNull();
		expect(screen.queryByTestId('group-entry-more')).toBeNull();
	});
});

describe('entryRoomClockHeight', () => {
	/*
	 * The budget the clock is handed. Every number is a band measured on the
	 * two review viewports; if one of them moves, this is where it is written
	 * down — and where a scrollbar starts if it is written down wrong.
	 */
	it('leaves the clock 600 px on the 1440 x 950 desktop story', () => {
		expect(entryRoomClockHeight(1440, 950)).toBe(600);
	});

	it('leaves the clock 435 px on the 375 x 812 phone story', () => {
		expect(entryRoomClockHeight(375, 812)).toBe(435);
	});

	it('reserves more below the stage split, where the group block and the taller headline stand in the column', () => {
		expect(entryRoomClockHeight(1199, 950)).toBeLessThan(
			entryRoomClockHeight(1200, 950)
		);
	});

	it('never asks for a negative clock on a tiny window', () => {
		expect(entryRoomClockHeight(320, 400)).toBe(160);
	});

	it('gives the rhythm line under the headline its height', () => {
		expect(entryRoomClockHeight(1440, 950, 46)).toBe(554);
	});
});

/* Frank, 2026-11-12: after a minute of waiting in a running group the person
   no longer sees a greyed-out button, but that the session is open and they
   will be let in shortly (#2237). */
describe('GroupWaitingRoom — let in shortly (#2237)', () => {
	afterEach(cleanup);

	it('replaces the button with the note once the person waited a minute', () => {
		render(
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				plannedStart={new Date(NOW)}
				durationMinutes={90}
				eventId={15}
				active
				onJoin={vi.fn()}
				nowMs={NOW}
				admissionWaiting="waiting"
				rules={[]}
				admissionSoon="Die Sitzung läuft. Sie werden gleich hereingelassen."
			/>
		);
		expect(screen.queryByTestId('group-entry-join')).toBeNull();
		expect(
			screen.getByTestId('group-entry-admission-soon').textContent
		).toBe('Die Sitzung läuft. Sie werden gleich hereingelassen.');
	});

	it('keeps the button in the first minute', () => {
		render(
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				plannedStart={new Date(NOW)}
				durationMinutes={90}
				eventId={15}
				active
				onJoin={vi.fn()}
				nowMs={NOW}
				admissionWaiting="waiting"
				rules={[]}
			/>
		);
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();
		expect(screen.queryByTestId('group-entry-admission-soon')).toBeNull();
	});
});

describe('GroupWaitingRoom: a circle that is over', () => {
	const START = new Date(NOW - 2 * 3600e3);
	const END = new Date(NOW - 3600e3);
	const ENDED = 'Dieser Gesprächskreis ist beendet.';
	const renderOver = (
		props: Partial<React.ComponentProps<typeof GroupWaitingRoom>> = {}
	) =>
		render(
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				plannedStart={START}
				endsAt={END}
				durationMinutes={60}
				eventId={15}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active={false}
				onJoin={vi.fn()}
				nowMs={NOW}
				{...props}
			/>
		);

	afterEach(() => {
		vi.useRealTimers();
		cleanup();
	});

	it('tells the moderator of a one-off circle it is over and offers no start', () => {
		const { container } = renderOver({
			audience: 'moderator',
			callKind: 'audio',
			primaryLabel: 'Audio-Call starten',
			askConsent: false
		});
		expect(screen.getByTestId('group-entry-ended').textContent).toBe(ENDED);
		expect(screen.queryByTestId('group-entry-join')).toBeNull();
		expect(screen.queryByText('Audio-Call starten')).toBeNull();
		// Neither the waiting line nor the overdue count-up clock.
		expect(container.textContent).not.toContain('Die Gruppe wartet');
		expect(container.textContent).not.toContain('sobald Sie bereit sind');
		expect(container.querySelector('[class*="waitingClock"]')).toBeNull();
		expect(container.textContent).not.toContain('Schön, dass Sie da');
	});

	it('still offers the start before the end has passed', () => {
		renderOver({
			audience: 'moderator',
			primaryLabel: 'Chat starten',
			askConsent: false,
			endsAt: new Date(NOW + 60_000)
		});
		expect(screen.queryByTestId('group-entry-ended')).toBeNull();
		expect(
			(screen.getByTestId('group-entry-join') as HTMLButtonElement)
				.disabled
		).toBe(false);
	});

	it('gives a participant the same line and no "Beitreten"', () => {
		renderOver({ openBeforeStart: true });
		expect(screen.getByTestId('group-entry-ended').textContent).toBe(ENDED);
		expect(screen.queryByTestId('group-entry-join')).toBeNull();
		expect(screen.queryByTestId('group-entry-calendar')).toBeNull();
	});

	it('says so for a series with no date left', () => {
		// What the schedule hands over once every date is behind.
		renderOver({ plannedStart: null, upcomingDates: [] });
		expect(screen.getByTestId('group-entry-ended').textContent).toBe(ENDED);
		expect(screen.queryByTestId('group-entry-join')).toBeNull();
	});

	it('keeps a circle the moderator runs past its end as running', () => {
		renderOver({ active: true });
		expect(screen.queryByTestId('group-entry-ended')).toBeNull();
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();
	});

	it('never says "over" without a known end', () => {
		renderOver({ endsAt: null, audience: 'moderator', askConsent: false });
		expect(screen.queryByTestId('group-entry-ended')).toBeNull();
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();
	});

	it('changes at the end without a reload', () => {
		vi.useFakeTimers();
		const real = Date.now();
		renderOver({
			nowMs: undefined,
			plannedStart: new Date(real - 60_000),
			endsAt: new Date(real + 5_000),
			audience: 'moderator',
			primaryLabel: 'Chat starten',
			askConsent: false
		});
		expect(screen.queryByTestId('group-entry-ended')).toBeNull();
		expect(screen.getByTestId('group-entry-join')).toBeTruthy();
		act(() => {
			vi.advanceTimersByTime(5_100);
		});
		expect(screen.getByTestId('group-entry-ended').textContent).toBe(ENDED);
		expect(screen.queryByTestId('group-entry-join')).toBeNull();
	});
});

// #3181: a deleted circle must not look like one that is still coming.
describe('GroupWaitingRoom: deleted circle', () => {
	afterEach(cleanup);

	it.each([
		['before the start', false],
		['while still marked running', true]
	])(
		'says so and offers no countdown, calendar or join %s',
		(_name, active) => {
			render(
				<GroupWaitingRoom
					topicName="Trauerbegleitung"
					plannedStart={new Date(NOW + 3 * 24 * 3600e3)}
					upcomingDates={[
						new Date(NOW + 3 * 24 * 3600e3),
						new Date(NOW + 10 * 24 * 3600e3)
					]}
					eventId={15}
					welcomeText="Schön, dass Sie da sind."
					rules={['Was hier gesagt wird, bleibt hier.']}
					active={active}
					openBeforeStart
					onJoin={vi.fn()}
					onDeviceCheck={vi.fn()}
					deletionDueAt="2026-09-20T09:00:00Z"
					nowMs={NOW}
				/>
			);

			const notice = screen.getByTestId('pending-deletion-notice');
			expect(notice.textContent).toContain(
				'sessionDeletion.circle.title'
			);
			for (const testId of [
				'group-entry-join',
				'group-entry-more',
				'group-entry-devices',
				'group-entry-dates'
			]) {
				expect(screen.queryByTestId(testId)).toBeNull();
			}
			expect(screen.queryByRole('timer')).toBeNull();
			expect(screen.queryByText('Schön, dass Sie da sind.')).toBeNull();
			expect(document.body.textContent).not.toMatch(/Kalender|Beitreten/);
		}
	);
});

// #3181: the deletion replaces an open sub-page, so its Back entry has to go.
describe('GroupWaitingRoom: deletion while a sub-page is open', () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	it('releases the history entry of the sub-page', () => {
		const back = vi.spyOn(window.history, 'back');
		const room = (deletionDueAt?: string) => (
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				plannedStart={null}
				welcomeText="Schön, dass Sie da sind."
				rules={['Was hier gesagt wird, bleibt hier.']}
				active={false}
				onJoin={vi.fn()}
				deletionDueAt={deletionDueAt}
				nowMs={NOW}
			/>
		);
		const { rerender } = render(room());
		act(() => {
			screen.getByTestId('group-entry-more').click();
		});
		expect(back).not.toHaveBeenCalled();

		rerender(room('2026-09-20T09:00:00Z'));

		expect(back).toHaveBeenCalledTimes(1);
	});
});

describe('GroupWaitingRoom: deletion while the consent is being saved', () => {
	afterEach(cleanup);

	it('sends no join request', async () => {
		let save: () => void = () => undefined;
		apiPatchUserData.mockImplementationOnce(
			() =>
				new Promise<void>((resolve) => {
					save = resolve;
				})
		);
		const onJoin = vi.fn();
		const room = (deletionDueAt?: string) => (
			<GroupWaitingRoom
				topicName="Trauerbegleitung"
				plannedStart={null}
				rules={[]}
				active
				onJoin={onJoin}
				deletionDueAt={deletionDueAt}
				nowMs={NOW}
			/>
		);
		const { rerender } = render(room());
		fireEvent.click(screen.getByTestId('group-entry-join'));
		fireEvent.click(screen.getByRole('checkbox'));
		fireEvent.click(screen.getByTestId('group-entry-join'));
		await waitFor(() => expect(apiPatchUserData).toHaveBeenCalled());

		rerender(room('2026-09-20T09:00:00Z'));
		await act(async () => save());

		expect(onJoin).not.toHaveBeenCalled();
	});
});
