import * as React from 'react';
import type {
	ConsultationHours,
	OneOffConsultation
} from './calendarConsultationHours';
import { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { a11yExcept } from '../../../.storybook/a11yExceptions';
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within
} from 'storybook/test';
import { NavigationStoryShell } from '../app/NavigationStoryShell';
import {
	phone390Globals,
	tablet820Globals
} from '../message/messageStoryShell';
import {
	CalendarPage,
	type CalendarLoadState,
	type CalendarPageProps
} from './CalendarPage';
import { BlockerDialog } from './BlockerDialog';
import { WorkingHoursDialog } from './WorkingHoursDialog';
import {
	colleaguesInScope,
	redactForColleague,
	type AppointmentDraft,
	type CalendarEntry,
	type CalendarRole,
	type CalendarVisibilityScope
} from './calendarModel';
import {
	addProposal,
	withdrawProposal,
	type MoveProposal
} from './calendarActions';
import type { CalendarViewName, ViewSwitcherStyle } from './calendarViews';
import { COMPACT_MAX_WIDTH } from './calendarViews';
import { useMediaQuery } from 'react-responsive';
import type { DayExceptions, WorkingHours } from './calendarWorkingHours';
import type { HolidayRegion } from './calendarHolidays';
import type { SplitDays } from './CalendarSplitView';
import type { SheetStop } from './CalendarSheet';
import { MyDirectLinksView } from '../directLinks/MyDirectLinksView';
import { DirectLinkShareDialog } from '../conversationCreate/directLink/DirectLinkShareDialog';
import type { DirectLink } from '../conversationCreate/directLink/directLink';
import { SAMPLE_DIRECT_LINKS } from '../directLinks/directLinkSamples';
import {
	CalendarLinksBox,
	useCalendarLinksLabels
} from './CalendarLinksSection';
import {
	ASKER_ENTRIES,
	COLLEAGUE_ENTRIES,
	COLLEAGUES,
	CONVERSATIONS,
	FEED_URL,
	ME,
	OWN_ENTRIES,
	STORY_NOW,
	STORY_APPOINTMENT_REQUESTS,
	STORY_PROPOSALS,
	STORY_REQUESTS,
	STORY_WORKING_HOURS
} from './calendarStoryData';
import { publishReceivedProposalCount } from './calendarProposalCount';
import { withPersonAvatars } from './calendarAvatar';
import { STAGE_LAYOUT } from '../chatStage/stageLayout';
import {
	collapseWithGrip,
	expectNoResizeRing,
	expectPillCentred,
	expectRailSpacing,
	expectResizeRing,
	expectRestingPillNeutral,
	holdGrip,
	leftOf,
	rightmost
} from '../../../.storybook/resizeGripAssertions';
import { AskerFreeTimesPanel } from './AskerFreeTimesPanel';
import { wcagContrast } from '../../utils/theme/wcagContrast';
import { storyBookSlot, storyFreeSlots } from './calendarStoryFreeSlots';
import {
	describeLowContrast,
	findLowContrastText
} from '../designTokens/textContrastContract';
import {
	expectInsideOutline,
	resolveColour
} from '../../../.storybook/outlineAssertions';
import { expectContentUnderFloatingNav } from '../../../.storybook/floatingNavContract';

interface HarnessProps {
	role?: CalendarRole;
	/** #2744: another fixed "now" (default `STORY_NOW`, 9:50). */
	now?: Date;
	/** ADR-042 §5: the day the calendar opens on ("Im Kalender öffnen"). */
	initialDate?: Date;
	/** FE#2597 *34: the Direkteinladung an appointment came from. */
	invitationOf?: CalendarPageProps['invitationOf'];
	scope?: CalendarVisibilityScope;
	showUsernames?: boolean;
	state?: CalendarLoadState;
	empty?: boolean;
	calendarEntries?: CalendarEntry[];
	/** Unset: follows the canvas width, as the app does. */
	compact?: boolean;
	/** With `compact`: a phone (three days at most); false = tablet. */
	phone?: boolean;
	/** 'unset' = what a counsellor sees with nothing set (the list, *19). */
	initialView?: CalendarViewName | 'unset';
	/** Show "Links ohne Termin" with sample links in the list (*19). */
	links?: boolean;
	shownColleagues?: string[];
	fullscreen?: boolean;
	switcherStyle?: ViewSwitcherStyle;
	proposals?: MoveProposal[];
	/** Proposals colleagues sent for one's own appointments. */
	requests?: MoveProposal[];
	/** FE#2287: advice seekers' requests waiting for confirmation. */
	appointmentRequests?: CalendarEntry[];
	withProposals?: boolean;
	workingHours?: WorkingHours;
	holidayRegion?: HolidayRegion | null;
	dayExceptions?: DayExceptions;
	initialSheet?: SheetStop;
	splitDays?: SplitDays;
	shell?: boolean;
	/**
	 * FE#2494 *2c: the advice seeker's "Freie Sprechzeiten" beside the
	 * calendar, with sample free times of the counsellor.
	 */
	freeTimes?: boolean | 'none';
	/** #2733: one's own appointment opens as the edit dialog. */
	editInDialog?: boolean;
}

/**
 * Answers `GET /users/calendar/proposals` with the story's own proposals
 * while the story is shown, so the navigation count agrees with the
 * calendar. Installed during the first render: the navigation asks in its
 * own effect, before this component's effects run.
 */
const useProposalFeed = (sent: MoveProposal[], received: MoveProposal[]) => {
	const current = useRef({ sent, received });
	current.current = { sent, received };
	const restore = useRef<(() => void) | null>(null);
	const install = () => {
		const originalFetch = globalThis.fetch;
		globalThis.fetch = async (input, init) => {
			const url =
				typeof input === 'string'
					? input
					: input instanceof URL
						? input.toString()
						: input.url;
			const method = (
				init?.method ??
				(input instanceof Request ? input.method : 'GET')
			).toUpperCase();
			if (
				method === 'GET' &&
				new URL(url, window.location.href).pathname ===
					'/service/users/calendar/proposals'
			)
				return new Response(JSON.stringify(current.current), {
					status: 200,
					headers: { 'content-type': 'application/json' }
				});
			return originalFetch(input, init);
		};
		restore.current = () => {
			globalThis.fetch = originalFetch;
			restore.current = null;
		};
	};
	if (!restore.current) install();
	useEffect(() => {
		if (!restore.current) install();
		return () => restore.current?.();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);
};

/**
 * Stand-in for the UserService container: keeps entries, working hours and
 * proposals in local state, so every click works, and applies the Träger's
 * visibility the way UserService does (only colleagues in scope, redacted
 * entries). Proposals sent and received are answered here as UserService
 * would; "Beitreten" has no backend yet, only Storybook passes it.
 */
const Scenario = ({
	role = 'consultant',
	scope = 'AGENCY',
	showUsernames = false,
	state = 'ready',
	empty = false,
	calendarEntries = OWN_ENTRIES,
	compact: compactArg,
	phone,
	initialView,
	links = false,
	shownColleagues = [],
	fullscreen = false,
	switcherStyle = 'menu',
	proposals: initialProposals = [],
	requests: initialRequests = [],
	appointmentRequests = [],
	withProposals = true,
	workingHours: initialHours = STORY_WORKING_HOURS,
	holidayRegion: initialRegion = null,
	dayExceptions: initialExceptions = {},
	initialSheet,
	splitDays,
	shell = true,
	freeTimes = false,
	invitationOf,
	now: fixedNow,
	initialDate,
	editInDialog = false
}: HarnessProps) => {
	// Unset: as the app does, compact below 960 px of canvas (Frank, 24 Nov:
	// the desktop layout squeezed into a narrow Storybook canvas broke).
	const narrow = useMediaQuery({ maxWidth: COMPACT_MAX_WIDTH });
	const compact = compactArg ?? narrow;
	const visibility = { scope, showUsernames };
	const colleagues =
		role === 'consultant' ? colleaguesInScope(COLLEAGUES, scope) : [];
	const [own, setOwn] = useState<CalendarEntry[]>(
		empty
			? []
			: role === 'asker'
				? ASKER_ENTRIES
				: [...calendarEntries, ...appointmentRequests]
	);
	const [hours, setHours] = useState<WorkingHours>(initialHours);
	/* Sprechstunden (FE#2287): Tuesday and Thursday mornings, requests
	   inside two days. */
	const [consultationHours, setConsultationHours] =
		React.useState<ConsultationHours>({
			windows: [
				{ weekday: 2, start: '09:00', end: '12:00' },
				{ weekday: 2, start: '16:00', end: '18:00' },
				{ weekday: 4, start: '14:00', end: '17:00' }
			],
			autoAccept: true,
			noticeDays: 2,
			slotMinutes: 60
		});
	/* FE#2494 *2b: one short-notice Sprechzeit on Wednesday afternoon. */
	const [oneOffs, setOneOffs] = useState<OneOffConsultation[]>([
		{
			start: new Date(2026, 10, 18, 15, 0),
			end: new Date(2026, 10, 18, 16, 30),
			noticeMinutes: 30
		}
	]);
	const [region, setRegion] = useState<HolidayRegion | null>(initialRegion);
	const [exceptions, setExceptions] =
		useState<DayExceptions>(initialExceptions);
	const [proposals, setProposals] =
		useState<MoveProposal[]>(initialProposals);
	const [requests, setRequests] = useState<MoveProposal[]>(initialRequests);
	// "Meine Termine" in the navigation counts them, as in the app: it asks
	// UserService (answered here) and hears the calendar's own number.
	useProposalFeed(proposals, requests);
	useEffect(() => {
		if (role === 'consultant')
			publishReceivedProposalCount(requests.length);
	}, [role, requests.length]);
	const [feedToken, setFeedToken] = useState(0);
	const [busyImport, setBusyImport] = useState<{
		host?: string;
		lastSyncedAt?: string;
	}>({});
	const ownerId = role === 'asker' ? 'asker' : ME;
	const colleagueEntries = COLLEAGUE_ENTRIES.filter((e) =>
		colleagues.some((c) => c.id === e.ownerId)
	).map((e) => redactForColleague(e, visibility));

	const create = (drafts: AppointmentDraft[]) => {
		const created: CalendarEntry[] = drafts.map((d, i) => ({
			id: `new-${Date.now()}-${i}`,
			type: d.type,
			kind: d.kind,
			ownerId,
			sessionId: d.sessionId,
			allDay: d.allDay,
			title:
				d.type === 'appointment'
					? CONVERSATIONS.find((c) => c.sessionId === d.sessionId)
							?.username
					: d.note,
			start: d.start.toISOString(),
			end: d.end.toISOString()
		}));
		setOwn((all) => [...all, ...created]);
		// Like UserService: the answer carries the stored entries, so the
		// notice can undo a blocker entered at once.
		return Promise.resolve(created);
	};

	// As CalendarPageWired: each appointment gets its conversation's avatar.
	const conversations = CONVERSATIONS;
	const page = (
		<CalendarPage
			role={role}
			ownerId={ownerId}
			state={state}
			entries={withPersonAvatars(
				[...own, ...colleagueEntries],
				conversations
			)}
			colleagues={colleagues}
			visibility={visibility}
			conversations={conversations}
			workingHours={hours}
			holidayRegion={region}
			dayExceptions={exceptions}
			feed={{
				url: feedToken
					? FEED_URL.replace('9f3c', `r${feedToken}e`)
					: FEED_URL,
				lastFetchedAt: feedToken
					? undefined
					: new Date(2026, 10, 16, 7, 12).toISOString()
			}}
			busyImport={busyImport}
			compact={compact}
			phone={phone}
			initialSheet={initialSheet}
			initialView={
				initialView === 'unset'
					? undefined
					: // Stories keep the grid they were written for; the
						// list as the default has its own story (*19).
						(initialView ??
						((phone ?? compact) ? 'threeDays' : 'workWeek'))
			}
			linksPanel={
				links ? (
					<CalendarLinksBox>
						<StoryLinksPanel />
					</CalendarLinksBox>
				) : undefined
			}
			besidePanel={
				freeTimes ? (
					<AskerFreeTimesPanel
						sessionId={7}
						counsellorName="Laura Berger"
						loadSlots={
							freeTimes === 'none'
								? () => Promise.resolve([])
								: storyFreeSlots
						}
						bookSlot={storyBookSlot}
						onBooked={() => undefined}
						onLimitReached={() => undefined}
					/>
				) : undefined
			}
			initialShownColleagues={shownColleagues}
			initialFullscreen={fullscreen}
			initialSwitcherStyle={switcherStyle}
			initialSplitDays={splitDays}
			now={fixedNow ?? STORY_NOW}
			initialDate={initialDate}
			onCreate={role === 'consultant' ? create : undefined}
			onMove={(entry, start, end) =>
				setOwn((all) =>
					all.map((e) =>
						e.id === entry.id
							? {
									...e,
									start: start.toISOString(),
									end: end.toISOString()
								}
							: e
					)
				)
			}
			onEditAppointment={
				editInDialog
					? (entry, start, end, kind) =>
							setOwn((all) =>
								all.map((e) =>
									e.id === entry.id
										? {
												...e,
												start: start.toISOString(),
												end: end.toISOString(),
												...(kind ? { kind } : {})
											}
										: e
								)
							)
					: undefined
			}
			onCancelAppointment={(entry) =>
				setOwn((all) => all.filter((e) => e.id !== entry.id))
			}
			onRemoveBlocker={(entry) =>
				setOwn((all) => all.filter((e) => e.id !== entry.id))
			}
			onSaveWorkingHours={(next, nextRegion) => {
				setHours(next);
				setRegion(nextRegion);
			}}
			consultationHours={
				role === 'consultant' ? consultationHours : undefined
			}
			onSaveConsultationHours={setConsultationHours}
			onSaveOneOffConsultation={(oneOff) =>
				setOneOffs((all) => [...all, oneOff])
			}
			oneOffConsultations={role === 'consultant' ? oneOffs : undefined}
			onSaveDayException={(date, windows) =>
				setExceptions((all) => ({ ...all, [date]: windows }))
			}
			onDeleteDayException={(date) =>
				setExceptions((all) => {
					const rest = { ...all };
					delete rest[date];
					return rest;
				})
			}
			proposals={proposals}
			onProposeMove={
				withProposals
					? (entry, start, end) =>
							setProposals((all) =>
								addProposal(all, {
									id: `p-${Date.now()}`,
									entryId: entry.id,
									start: start.toISOString(),
									end: end.toISOString()
								})
							)
					: undefined
			}
			onWithdrawProposal={
				withProposals
					? (proposal) =>
							setProposals((all) =>
								withdrawProposal(all, proposal.id)
							)
					: undefined
			}
			receivedProposals={requests}
			onAcceptProposal={
				withProposals
					? (proposal) => {
							// Like UserService: the appointment moves, the
							// request is answered.
							setOwn((all) =>
								all.map((e) =>
									e.id === proposal.entryId
										? {
												...e,
												start: proposal.start,
												end: proposal.end
											}
										: e
								)
							);
							setRequests((all) =>
								all.filter((p) => p.id !== proposal.id)
							);
						}
					: undefined
			}
			onDeclineProposal={
				withProposals
					? (proposal) =>
							setRequests((all) =>
								all.filter((p) => p.id !== proposal.id)
							)
					: undefined
			}
			onConfirmRequest={
				role === 'consultant'
					? (entry) =>
							// Like UserService: the request becomes an
							// ordinary appointment.
							setOwn((all) =>
								all.map((e) =>
									e.id === entry.id
										? {
												...e,
												requested: undefined,
												movable: true
											}
										: e
								)
							)
					: undefined
			}
			onDeclineRequest={
				role === 'consultant'
					? (entry) =>
							setOwn((all) =>
								all.filter((e) => e.id !== entry.id)
							)
					: undefined
			}
			onJoin={withProposals ? fn() : undefined}
			onStart={fn()}
			onOpenChat={fn()}
			invitationOf={invitationOf}
			onResetFeed={() => setFeedToken((n) => n + 1)}
			onSaveImport={(url) =>
				setBusyImport({
					host: new URL(url.replace(/^webcal:/i, 'https:')).host,
					lastSyncedAt: STORY_NOW.toISOString()
				})
			}
			onRemoveImport={() => setBusyImport({})}
		/>
	);

	if (!shell) return page;
	// As in the app (Routing.tsx), the page shares the bar's wrapper, so
	// below 900 px the bar floats over it (FE#2927).
	return (
		<NavigationStoryShell
			role={role}
			appointmentFeatureEnabled
			onLogout={() => undefined}
			className={`calendarStory${compact ? ' calendarStory--compact' : ''}`}
		>
			<style>{`
				.calendarStory.app__wrapper { height: 100vh; max-height: 100vh; background: var(--m3-surface-container, #f0edee); }
				.calendarStory__main { order: 2; }
			`}</style>
			<main className="calendarStory__main contentWrapper__calendar">
				{page}
			</main>
		</NavigationStoryShell>
	);
};

/**
 * A changed `role` or `empty` control starts a new scenario: the local
 * entries are seeded once per scenario, edits stay inside it.
 */
const Harness = (props: HarnessProps) => (
	<Scenario
		key={`${props.role ?? 'consultant'}|${props.empty ? 'empty' : 'filled'}`}
		{...props}
	/>
);

const meta: Meta<typeof Harness> = {
	title: 'Templates/Calendar/Meine Termine',
	component: Harness,
	globals: { locale: 'de' },
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/booking/events' },
		docs: {
			description: {
				component:
					'FE#1050 / ADR-032, round 2 after Frank\'s prototype (2026-11-14): built like "Gespräche" — left column with search (display filter at its left, as in "Gespräche"), kind chips, open requests, "Als Nächstes" and quick entry with date, start and duration; one row of people above the calendar (shown colleagues pressed, recently shown ones to switch back on, "Weitere …"); stage with header (+, view switch, full screen, ⋮), toolbar (‹ Heute ▾ ›) and the calendar. One colour per kind; working hours shaded; colleague entries with tooltip; pending move proposals dashed. Click an entry for its actions, double-click to move it. Drag over free time → "Eintragen als". Month view: click or drag days → "Tag eintragen". "Nebeneinander": one column per person. Move proposals both ways: one\'s own, dashed and withdrawable; colleagues\' proposals for one\'s own appointments at the top of "Offene Verschiebungen" with "Annehmen" / "Ablehnen", counted on "Meine Termine". "Beitreten" has no backend yet and appears only here. Sample data.'
			}
		}
	},
	args: { role: 'consultant', scope: 'AGENCY', showUsernames: false }
};
export default meta;
type Story = StoryObj<typeof meta>;

const canvasOf = (el: HTMLElement) => within(el);
const body = () => within(document.body);

const entryEl = async (canvasElement: HTMLElement, id: string) => {
	let el: HTMLElement | null = null;
	await waitFor(() => {
		el = canvasElement.querySelector<HTMLElement>(
			`[data-entry-id="${id}"]`
		);
		expect(el).toBeTruthy();
	});
	return el as unknown as HTMLElement;
};

/** Menus and their forms carry `data-cy` (Cypress), not `data-testid`. */
const findCy = (cy: string) =>
	waitFor(() => {
		const el = document.body.querySelector<HTMLElement>(
			`[data-cy="${cy}"]`
		);
		expect(el).toBeTruthy();
		return el!;
	});

/** The element `findCy` waited for, as a plain lookup. */
const cyEl = (cy: string) =>
	document.body.querySelector<HTMLElement>(`[data-cy="${cy}"]`)!;

/**
 * The pink grip of the left column sits as in "Gespräche": centred in the
 * same 24 px gap between the column and the calendar card, so the pill has
 * the same room on both sides (Frank, 2026-11-17; `STAGE_LAYOUT`, T34).
 * `leftEdge` is the right edge of what the column shows.
 */
const expectGripAsInGespraeche = async (
	canvasElement: HTMLElement,
	leftEdge: () => number
) => {
	const pill = canvasElement
		.querySelector(
			'[data-cy="calendar-side-resize"] .sessionsList__resizeHandlePill'
		)!
		.getBoundingClientRect();
	const stage = canvasElement
		.querySelector('.calendarStage')!
		.getBoundingClientRect();
	const room = Math.round((STAGE_LAYOUT.LIST_CARD_GAP - pill.width) / 2);
	await expect({
		left: Math.round(pill.left - leftEdge()),
		right: Math.round(stage.left - pill.right),
		gap: Math.round(stage.left - leftEdge())
	}).toEqual({ left: room, right: room, gap: STAGE_LAYOUT.LIST_CARD_GAP });
};

/** Right edge of the left column's content (its widest section). */
const sideContentRight = (canvasElement: HTMLElement) => () =>
	Math.max(
		...Array.from(
			canvasElement.querySelector('.calendarSide')!.children
		).map((el) => el.getBoundingClientRect().right)
	);

/** "Links ohne Termin" with sample links: copy, QR code, on/off. */
const StoryLinksPanel = () => {
	const [links, setLinks] = useState<DirectLink[]>(SAMPLE_DIRECT_LINKS);
	const [qr, setQr] = useState<DirectLink | null>(null);
	const labels = useCalendarLinksLabels();
	return (
		<>
			<MyDirectLinksView
				{...labels}
				state="ready"
				links={links}
				onToggle={(id, active) =>
					setLinks((all) =>
						all.map((link) =>
							link.id === id ? { ...link, active } : link
						)
					)
				}
				onShowQr={setQr}
				onEdit={() => undefined}
				onRetry={() => undefined}
				onCopy={() => undefined}
				variant="rows"
			/>
			{qr && (
				<DirectLinkShareDialog
					open
					link={qr}
					onClose={() => setQr(null)}
				/>
			)}
		</>
	);
};

export const WorkWeek: Story = {
	name: 'Counsellor — work week',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await expect(await canvas.findByTestId('calendar-view')).toBeTruthy();
		await expect(
			(await canvas.findAllByText('ruhiges_yak')).length
		).toBeGreaterThan(0);
		// The appointment starting in ten minutes is the only red one.
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calEntry--soon').length
			).toBe(1)
		);
		// Outside 08:00–18:00 is shaded; the all-day row says "ganztägig".
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calendarView__offHours').length
			).toBeGreaterThan(0)
		);
		await expect(canvas.getByText('ganztägig')).toBeTruthy();
		// "Als Nächstes": short times, nearest at the bottom.
		const upcoming = within(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-upcoming"]'
			)!
		);
		// One button per row: "Zum Chat" is in the entry menu (Frank *4).
		const rows = upcoming.getAllByRole('button');
		await expect(
			canvasElement.querySelector('.calendarSide__chat')
		).toBeNull();
		await expect(rows[rows.length - 1].textContent).toContain('in 10 Min.');
		await expectGripAsInGespraeche(
			canvasElement,
			sideContentRight(canvasElement)
		);
	}
};

/**
 * FE#1134 (Frank, 2026-11-30): one logic for every grip, at 1440 px. The
 * resting pill is grey; held, the calendar card wears the 2 px active ring
 * and the column none; the pill in the middle of the visible gap, full and
 * as a rail; rail rows at most 12 px apart.
 */
export const GripRingsTheCalendar: Story = {
	name: 'Counsellor — grip rings the calendar card',
	globals: { viewport: { value: 'desktop1440' } },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await expect(await canvas.findByTestId('calendar-view')).toBeTruthy();
		const handle = canvasElement.querySelector<HTMLElement>(
			'[data-cy="calendar-side-resize"]'
		)!;
		const stage =
			canvasElement.querySelector<HTMLElement>('.calendarStage')!;
		const column = canvasElement.querySelector<HTMLElement>(
			'[data-cy="calendar-side-frame"]'
		)!;
		const stageLeft = leftOf(canvasElement, '.calendarStage');
		await expectRestingPillNeutral(handle);
		await expectPillCentred(
			handle,
			sideContentRight(canvasElement),
			stageLeft
		);

		const before = stage.getBoundingClientRect().toJSON();
		const release = await holdGrip(handle);
		await expectResizeRing(stage);
		await expectNoResizeRing(column);
		await expect(stage.getBoundingClientRect().toJSON()).toEqual(before);
		await release();

		await collapseWithGrip(handle);
		await waitFor(() =>
			expect(column).toHaveClass('calendarSide__frame--rail')
		);
		await expectPillCentred(
			handle,
			rightmost(canvasElement, '.calendarSide__row, .calendarSide__now'),
			stageLeft
		);
		await expectRailSpacing(
			Array.from(canvasElement.querySelectorAll('.calendarSide__row'))
		);
	}
};

export const Week: Story = {
	name: 'Counsellor — week',
	args: { initialView: 'week' }
};

/**
 * ADR-042 §5: a week before the retention period (90 days) shows why it is
 * empty. "Im Kalender öffnen" on an old appointment card opens such a day.
 */
export const OlderThanRetention: Story = {
	name: 'Counsellor — list older than the retention period',
	// The list, the default view: an empty week grid has a scroll area
	// without focusable content, which axe reports on its own.
	args: {
		initialView: 'list',
		empty: true,
		initialDate: new Date(2026, 5, 10)
	},
	play: async ({ canvasElement }) => {
		const notice = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-retention-notice"]'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		await expect(notice).toHaveTextContent(
			'Ältere Termine werden aus Datenschutzgründen gelöscht.'
		);
		await expect(notice.tagName).toBe('OUTPUT');
	}
};

/** Within the retention period: no notice. */
export const WithinRetention: Story = {
	name: 'Counsellor — week within the retention period',
	args: { initialView: 'week' },
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-pager"]')
			).toBeTruthy()
		);
		await expect(
			canvasElement.querySelector('[data-cy="calendar-retention-notice"]')
		).toBeNull();
	}
};

export const ThreeDays: Story = {
	name: 'Counsellor — three days',
	args: { initialView: 'threeDays' }
};

export const Month: Story = {
	name: 'Counsellor — month',
	args: { initialView: 'month' }
};

export const Day: Story = {
	name: 'Counsellor — day',
	args: { initialView: 'day' }
};

export const List: Story = {
	name: 'Counsellor — list (default), with "Links ohne Termin"',
	args: { initialView: 'unset', links: true },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		// Nothing set: the list is the first view (*19).
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-links"]')
			).not.toBeNull()
		);
		const links = within(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-links"]'
			)!
		);
		await expect(
			links.getByRole('heading', { name: 'Links ohne Termin' })
		).toBeTruthy();
		await expect(links.getByText('Flyer Schule')).toBeTruthy();
		await expect(canvas.getByTestId('calendar-view')).toBeTruthy();
		// "Beginnt gleich" stays readable in the list: the row is filled
		// light (#2744), the badge is a red button on it (review 4589661574).
		const soonRow = await waitFor(() => {
			const row = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow.calEntry--soon'
			);
			expect(row).not.toBeNull();
			return row!;
		});
		const badge = soonRow.querySelector<HTMLElement>(
			'.calendarSoonButton'
		)!;
		await expect(getComputedStyle(soonRow).backgroundColor).not.toBe(
			getComputedStyle(badge).backgroundColor
		);
	}
};

const kindPlateStory = (kind: 'group' | 'team', phone: boolean): Story => {
	const group = kind === 'group';
	const starts = new Date(STORY_NOW);
	starts.setHours(14, 0, 0, 0);
	const entry: CalendarEntry = {
		id: kind,
		participantCount: 5,
		participants: ['mutige_eule', 'froher_fuchs', 'leiser_rabe'].map(
			(displayName) => ({ id: displayName, displayName })
		),
		type: group ? 'group' : 'appointment',
		title: group ? 'Selbsthilfegruppe' : 'Teamtermin Nord',
		start: starts.toISOString(),
		end: new Date(starts.getTime() + 60 * 60_000).toISOString(),
		ownerId: ME,
		...(group
			? {}
			: {
					kind: 'chat',
					meeting: {
						colleagueId: 'kaya',
						colleagueName: 'A. Kaya',
						status: 'confirmed',
						invited: false
					}
				})
	};
	return {
		args: {
			initialView: 'list',
			compact: true,
			phone,
			calendarEntries: [entry]
		},
		globals: phone ? phone390Globals : tablet820Globals,
		play: async ({ canvasElement }) => {
			await waitFor(async () => {
				const plate = canvasElement.querySelector<HTMLElement>(
					'.calEntry__icon--plate'
				);
				await expect(
					plate?.querySelector(`.calendarGlyph--${kind}`)
				).toBeTruthy();
				const bounds = plate?.getBoundingClientRect();
				await expect(
					within(canvasElement).getByText('+2')
				).toBeVisible();
				await expect(bounds?.width).toBe(bounds?.height);
				await expect(bounds?.width).toBeGreaterThanOrEqual(24);
			});
		}
	};
};

export const SelfHelpKindPhone: Story = kindPlateStory('group', true);
export const SelfHelpKindTablet: Story = kindPlateStory('group', false);
export const TeamChatKindPhone: Story = kindPlateStory('team', true);
export const TeamChatKindTablet: Story = kindPlateStory('team', false);

/**
 * FE#2755 QA (9 Dec 2026): the kind glyph on its red plate took the grey of
 * the compact list (`on-surface-variant`) and, in the next appointment's
 * row, the dark ink of the light fill (`on-primary-fixed`). The plate owns
 * its ink in every list mode and scheme: `on-primary` on `primary`.
 */
const PLATE_GLYPH_MIN_CONTRAST = 4.5;

const glyphOnPlate = (plate: HTMLElement) => {
	// The drawn glyph, not the plate's own `color` (FE#2755 QA).
	const path = plate.querySelector('svg path');
	expect(path).not.toBeNull();
	const ink = getComputedStyle(path!).fill;
	const fill = getComputedStyle(plate).backgroundColor;
	return { ink, fill, ratio: wcagContrast(ink, fill) };
};

const plateGlyphStory = (
	layout: 'list' | 'phone' | 'tablet',
	scheme: 'light' | 'dark'
): Story => ({
	args: {
		initialView: 'list',
		...(layout === 'list'
			? { compact: false }
			: { compact: true, phone: layout === 'phone' })
	},
	globals: {
		...(layout === 'phone'
			? phone390Globals
			: layout === 'tablet'
				? tablet820Globals
				: {}),
		...(scheme === 'dark'
			? { scheme: 'dark', backgrounds: { value: 'dark' } }
			: {})
	},
	play: async ({ canvasElement }) => {
		const plates = await waitFor(() => {
			const soon = canvasElement.querySelector(
				'.calEntry--listRow.calEntry--soon .calEntry__icon--plate'
			);
			expect(soon).not.toBeNull();
			return Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					'.calEntry--listRow .calEntry__icon--plate'
				)
			);
		});
		const belowMinimum = plates
			.map((plate) => ({
				entry:
					plate.closest('.calEntry')?.textContent?.slice(0, 40) ?? '',
				...glyphOnPlate(plate)
			}))
			.filter((reading) => reading.ratio < PLATE_GLYPH_MIN_CONTRAST);
		await expect(belowMinimum).toEqual([]);
		// Frank, 9 Dec 2026 (FE#2755 QA): a kind without a person is as
		// large as the avatars, and "Zum Chat" keeps one column, also in
		// the next appointment's row, where "Beginnt gleich" wraps below.
		const widths = (selector: string) =>
			Array.from(
				canvasElement.querySelectorAll<HTMLElement>(selector),
				(el) => Math.round(el.getBoundingClientRect().width)
			);
		const avatarWidth = widths('.calEntry--listRow .calEntry__avatar')[0];
		for (const width of widths(
			'.calEntry--listRow .calEntry__icon--lead'
		)) {
			await expect(width).toBe(avatarWidth);
		}
		const chatRights = Array.from(
			canvasElement.querySelectorAll<HTMLElement>(
				'.calEntry--listRow .calEntry__chatButton'
			),
			(el) => Math.round(el.getBoundingClientRect().right)
		);
		await expect(chatRights.length).toBeGreaterThan(1);
		await expect(new Set(chatRights).size).toBe(1);
	}
});

export const PlateGlyphList: Story = plateGlyphStory('list', 'light');
export const PlateGlyphListDark: Story = plateGlyphStory('list', 'dark');
export const PlateGlyphPhone: Story = plateGlyphStory('phone', 'light');
export const PlateGlyphPhoneDark: Story = plateGlyphStory('phone', 'dark');
export const PlateGlyphTablet: Story = plateGlyphStory('tablet', 'light');
export const PlateGlyphTabletDark: Story = plateGlyphStory('tablet', 'dark');

/** FE#2325: the 32 px avatar a person has everywhere else, in a list row. */
const expectRealAvatars = async (canvasElement: HTMLElement) => {
	const row = await waitFor(() => {
		const found = canvasElement.querySelector<HTMLElement>(
			'.calEntry [data-testid="user-avatar"]'
		);
		expect(found).not.toBeNull();
		return found!;
	});
	await expect(row.style.width).toBe('32px');
	// Without avatar data (helle_wolke) the initials stay.
	await expect(
		[...canvasElement.querySelectorAll('.calEntry__avatar')].some(
			(el) => el.textContent === 'HW'
		)
	).toBe(true);
};

export const RealAvatarsList: Story = {
	name: 'Real avatars — list, 32 px, initials only without avatar (FE#2325)',
	args: { initialView: 'list' },
	play: async ({ canvasElement }) => expectRealAvatars(canvasElement)
};

/**
 * P0 dark mode (2026-11-25): one's own appointments are the light pink
 * `primary-fixed` in every scheme; their names and icons used to take the
 * scheme's light ink (1:1 in dark). The free-time pills had the same fault.
 */
export const ListDarkReadable: Story = {
	name: 'List — dark, own appointments and free times readable',
	args: { initialView: 'list' },
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } },
	play: async ({ canvasElement }) => {
		const rows = await waitFor(() => {
			const found = canvasElement.querySelectorAll(
				'.calEntry--appointment, .calendarQuick__freePill'
			);
			expect(found.length).toBeGreaterThan(0);
			return Array.from(found);
		});
		const weak = rows.flatMap((row) =>
			describeLowContrast(findLowContrastText(row))
		);
		await expect(weak).toEqual([]);
	}
};

export const RealAvatarsListDark: Story = {
	name: 'Real avatars — list, dark (FE#2325)',
	args: { initialView: 'list' },
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } },
	play: async ({ canvasElement }) => expectRealAvatars(canvasElement)
};

/** #2744: typing a name in "Mit wem?" narrows the list at once. */
export const QuickEntryNarrowsList: Story = {
	name: 'Quick entry — "Mit wem?" narrows the list (#2744)',
	args: { initialView: 'list' },
	play: async ({ canvasElement }) => {
		const input = await findCy('calendar-quick-input');
		await expect(
			canvasElement.querySelector('.calendarQuick__heading')?.textContent
		).toBe('Schnell anlegen');
		// The people open with the line: advice seekers first.
		await userEvent.click(input);
		await expect(await findCy('calendar-quick-who-askers')).toBeTruthy();
		await userEvent.type(input, 'mut');
		await waitFor(() => {
			const rows = Array.from(
				canvasElement.querySelectorAll<HTMLElement>(
					'.calEntry--listRow'
				)
			);
			expect(rows.length).toBeGreaterThan(0);
			for (const row of rows) expect(row.textContent).toContain('mutige');
		});
		// "Kolleg:innen" switches the people to colleagues.
		await userEvent.clear(input);
		await userEvent.click(await findCy('calendar-quick-who-colleagues'));
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="calendar-quick-person-kaya"]'
				)
			).not.toBeNull()
		);
	}
};

/**
 * US#1849: in "Mit wem?" → Kolleg:innen each colleague shows their own
 * avatar: A. Kaya the owl she picked, E. Demir (no pick) his initials on
 * the brand circle, never an advice seeker's tone.
 */
export const QuickEntryColleagueAvatars: Story = {
	name: 'Quick entry — colleagues with their own avatars (US#1849)',
	args: { initialView: 'list' },
	play: async ({ canvasElement }) => {
		await userEvent.click(await findCy('calendar-quick-input'));
		await userEvent.click(await findCy('calendar-quick-who-colleagues'));
		const person = (id: string) =>
			canvasElement.querySelector<HTMLElement>(
				`[data-cy="calendar-quick-person-${id}"]`
			);
		await waitFor(() =>
			expect(
				person('kaya')?.querySelector(
					'[data-testid="counsellor-avatar"][data-avatar-kind="ICON"]'
				)
			).not.toBeNull()
		);
		const initials = person('demir')!.querySelector(
			'.calendarQuick__personAvatar'
		)!;
		await expect(initials.className).toContain('calAvatar--counsellor');
		await expect(initials.textContent).toBe('ED');
	}
};

export const RealAvatarsListPhone: Story = {
	name: 'Real avatars — list, phone 390 px, 40 px (FE#2325, FE#2755)',
	args: { initialView: 'list', compact: true },
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		const avatar = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry [data-testid="user-avatar"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		// 40 px on phone and tablet, the row's avatar column (FE#2755 QA).
		await expect(avatar.style.width).toBe('40px');
	}
};

export const RealAvatarsWeek: Story = {
	name: 'Real avatars — work week: 32 px where the box has room (FE#2325)',
	args: { initialView: 'workWeek' },
	play: async ({ canvasElement }) => {
		const lead = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry__inner--lead [data-testid="user-avatar"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await expect(lead.style.width).toBe('32px');
	}
};

export const RealAvatarsWeekPhoneDark: Story = {
	name: 'Real avatars — three days, phone 390 px, dark (FE#2325)',
	args: { initialView: 'threeDays', compact: true },
	globals: {
		...phone390Globals,
		scheme: 'dark',
		backgrounds: { value: 'dark' }
	}
};

export const ColleaguesShown: Story = {
	name: 'Colleagues shown (people bar, bands in the time grid)',
	args: { shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		const bar = within(
			await canvas.findByRole('group', { name: 'Personen im Kalender' })
		);
		await expect(bar.getByText('A. Kaya')).toBeTruthy();
		// Their timed entries fold into "k von n belegt" bands.
		const band = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-band"]'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		await expect(band.textContent).toMatch(/von 2 belegt/);
		await expect(
			canvasElement.querySelector('[data-entry-id="k1"]')
		).toBeNull();
		// Hovering a band says who is busy and who is free.
		await userEvent.hover(band);
		const tip = await waitFor(() => {
			const peek = body()
				.getAllByRole('tooltip')
				.find((el) => el.textContent?.includes('Belegt:'));
			expect(peek).toBeTruthy();
			return peek!;
		});
		await expect(tip.textContent).toContain('Frei:');
	}
};

export const ColleaguesMonth: Story = {
	name: 'Colleagues shown — month keeps single entries',
	args: { initialView: 'month', shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		const bar = within(
			await canvas.findByRole('group', { name: 'Personen im Kalender' })
		);
		const entry = await entryEl(canvasElement, 'k1');
		await expect(entry.className).toContain('calEntry--colleague');
		// Hovering a colleague's entry shows who, where and what at once.
		await userEvent.hover(entry);
		const tip = await waitFor(() => {
			const peek = body()
				.getAllByRole('tooltip')
				.find((el) => el.textContent?.includes('A. Kaya'));
			expect(peek).toBeTruthy();
			return peek!;
		});
		await expect(tip.textContent).toContain('BS-N');
		await expect(tip.textContent).toContain('Beratungsstelle Nord');
		// Pointing at a person in the bar dims everybody else.
		await userEvent.hover(bar.getByText('E. Demir'));
		await waitFor(() =>
			expect(entry.className).toContain('calEntry--dimmed')
		);
	}
};

/** Names shown in a band, if the stylesheet leaves them visible. */
const visibleNamesIn = (band: HTMLElement) =>
	[...band.querySelectorAll<HTMLElement>('.calendarView__bandName')]
		.filter((name) => name.getBoundingClientRect().width > 0)
		.map((name) => name.textContent);

export const ColleaguesWhoIsBusy: Story = {
	name: 'Colleagues shown — who is in each band, where there is room (Frank *16)',
	args: {
		scope: 'TENANT',
		shownColleagues: ['kaya', 'demir', 'hoffmann', 'nowak']
	},
	play: async ({ canvasElement }) => {
		const bandOf = (label: string, name: string) =>
			[
				...canvasElement.querySelectorAll<HTMLElement>(
					'[data-cy="calendar-band"]'
				)
			].find(
				(band) =>
					band.textContent?.includes(label) &&
					band.textContent.includes(name)
			);
		// Monday 11–12: Kaya and Nowak, an hour tall: one line, the faces
		// first. At 1280 px a work-week column has no room for two names,
		// so the faces stand alone rather than as "A. K…, P. No…".
		const hour = await waitFor(() => {
			const band = bandOf('2 von 4 belegt', 'P. Nowak');
			expect(band).toBeTruthy();
			return band!;
		});
		const faces = [
			...hour.querySelectorAll<HTMLElement>('.calendarView__bandAvatar')
		].map((face) => face.getBoundingClientRect());
		await expect(faces.map((face) => face.width)).toEqual([16, 16]);
		await expect(Math.abs(faces[0].top - faces[1].top)).toBeLessThan(2);
		await expect(hour.getBoundingClientRect().width).toBeLessThan(150);
		await expect(visibleNamesIn(hour)).toEqual([]);
		// One person in an hour: face and name.
		const single = bandOf('1 von 4 belegt', 'E. Demir');
		await expect(visibleNamesIn(single!)).toEqual(['E. Demir']);
		// Thursday 09–11, two hours: one chip per person, as in the bar.
		const tall = [
			...canvasElement.querySelectorAll<HTMLElement>(
				'[data-cy="calendar-band"]'
			)
		].find(
			(band) =>
				band.textContent?.includes('2 von 4 belegt') &&
				band.getBoundingClientRect().height >= 84
		);
		const chips = [
			...(tall?.querySelectorAll<HTMLElement>(
				'.calendarView__bandPerson'
			) ?? [])
		].map((chip) => chip.getBoundingClientRect());
		await expect(chips).toHaveLength(2);
		await expect(chips[0].height).toBeGreaterThan(16);
		await expect(chips[1].top).toBeGreaterThan(chips[0].bottom - 1);
		await expect(visibleNamesIn(tall!)).toEqual(['A. Kaya', 'P. Nowak']);
		// Half an hour is too short: the count alone.
		const short = bandOf('2 von 4 belegt', 'E. Demir');
		await expect(short).toBeTruthy();
		await expect(visibleNamesIn(short!)).toEqual([]);
		await expect(short!.textContent).toContain('2 von 4 belegt');
	}
};

/** A point on a band that no grip or entry covers. */
const pointOnBand = (band: HTMLElement) => {
	const box = band.getBoundingClientRect();
	const x = box.left + box.width * 0.7;
	for (let y = box.top + 6; y < box.bottom - 4; y += 4) {
		const top = document.elementFromPoint(x, y);
		if (
			top &&
			!top.closest('.calendarGrip, .calEntry') &&
			document.elementsFromPoint(x, y).includes(band)
		)
			return { x, y };
	}
	return null;
};
/** A click without movement, on whatever a real pointer would hit there. */
const clickAt = async ({ x, y }: { x: number; y: number }) => {
	const target = document.elementFromPoint(x, y) as HTMLElement;
	const at = { clientX: x, clientY: y, button: 0 };
	const pointer = { ...at, isPrimary: true, pointerId: 1 };
	fireEvent.pointerDown(target, { ...pointer, buttons: 1 });
	fireEvent.mouseDown(target, { ...at, buttons: 1 });
	await new Promise((resolve) => setTimeout(resolve, 50));
	fireEvent.pointerUp(target, pointer);
	fireEvent.mouseUp(target, at);
	fireEvent.click(target, { ...at, detail: 1 });
};
/** A point in a day's time-grid column with no entry and no band on it. */
const freePointIn = (root: HTMLElement, date: string) => {
	const view = root.querySelector('[data-testid="calendar-view"]')!;
	const columns = view.querySelectorAll<HTMLElement>(
		`[role="cell"][data-date="${date}"]`
	);
	// The first cell is the day's all-day cell, the last its time column.
	const allDay = columns[0].getBoundingClientRect();
	const column = columns[columns.length - 1].getBoundingClientRect();
	const x = column.left + column.width / 2;
	for (const row of view.querySelectorAll<HTMLElement>('[data-time]')) {
		const box = row.getBoundingClientRect();
		const y = box.top + box.height / 2;
		const top = document.elementFromPoint(x, y);
		const taken = document
			.elementsFromPoint(x, y)
			.some((el) => el.closest('.calEntry, [data-band], .calendarGrip'));
		if (top && view.contains(top) && !taken && y > allDay.bottom + 2)
			return { x, y };
	}
	throw new Error(`no free time on ${date}`);
};
const bandTipText = () =>
	document.querySelector('[data-cy="calendar-band-peek"]')?.textContent ?? '';
const slotMenu = () => document.querySelector('[data-cy="calendar-menu-slot"]');
/** The band card where it takes the list's place. */
const sideBandCard = () =>
	document.querySelector<HTMLElement>(
		'[data-cy="calendar-side-frame"] [data-cy="calendar-band-card"]'
	);

export const ColleaguesBandClick: Story = {
	name: 'Colleagues shown — a click on a band opens who is busy, no "Eintragen als" (Frank *16.2)',
	args: { shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		// Measured when used: the grid scrolls to 08:00 once it is laid out.
		const bandPoints = () =>
			waitFor(() => {
				const list = [
					...canvasElement.querySelectorAll<HTMLElement>(
						'[data-cy="calendar-band"]'
					)
				]
					.map(pointOnBand)
					.filter((point) => point !== null);
				expect(list.length).toBeGreaterThan(1);
				return list;
			});
		await bandPoints();
		// A click on free time still offers "Eintragen als" …
		await clickAt(freePointIn(canvasElement, '2026-11-18'));
		await findCy('calendar-menu-slot');
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(slotMenu(), 'Escape closes it').toBeNull());
		// … a click on a band says who is busy, in the left column, and
		// opens no menu, which would block the pointer for every other band.
		const [pressed, next] = await bandPoints();
		await clickAt(pressed);
		await waitFor(() =>
			expect(sideBandCard(), 'explained on click').toBeTruthy()
		);
		await new Promise((resolve) => setTimeout(resolve, 300));
		await expect(slotMenu(), 'no menu from a band').toBeNull();
		// The browser says "mouseover" on the grid's frame once the
		// selection's shadow is gone; the card stays.
		fireEvent.mouseOver(document.elementFromPoint(pressed.x, pressed.y)!, {
			clientX: pressed.x,
			clientY: pressed.y
		});
		await new Promise((resolve) => setTimeout(resolve, 100));
		await expect(sideBandCard(), 'still explained').toBeTruthy();
		// Moving on to the next band explains that one.
		fireEvent.mouseMove(document.elementFromPoint(next.x, next.y)!, {
			clientX: next.x,
			clientY: next.y
		});
		await waitFor(() =>
			expect(bandTipText(), 'explained on hover').toContain('Belegt:')
		);
		// Dragging over a band still offers "Eintragen als": colleagues
		// being busy never blocks one's own calendar.
		const [from] = await bandPoints();
		const target = document.elementFromPoint(from.x, from.y)!;
		const press = { button: 0, isPrimary: true, pointerId: 1 };
		fireEvent.pointerDown(target, {
			...press,
			buttons: 1,
			clientX: from.x,
			clientY: from.y
		});
		fireEvent.mouseDown(target, {
			button: 0,
			buttons: 1,
			clientX: from.x,
			clientY: from.y
		});
		for (const step of [10, 30, 50, 70]) {
			const at = { clientX: from.x, clientY: from.y + step, buttons: 1 };
			fireEvent.pointerMove(document, { ...press, ...at });
			fireEvent.mouseMove(document, at);
			await new Promise((resolve) => setTimeout(resolve, 20));
		}
		const end = { clientX: from.x, clientY: from.y + 70 };
		fireEvent.pointerUp(document, { ...press, ...end });
		fireEvent.mouseUp(document, { button: 0, ...end });
		await findCy('calendar-menu-slot');
	}
};

/** Monday 11–12: A. Kaya (video) and P. Nowak (phone), "2 von 4 belegt". */
const MONDAY_BAND = `${new Date(2026, 10, 16, 11).getTime()}-${new Date(2026, 10, 16, 12).getTime()}`;
const TEAM = ['kaya', 'demir', 'hoffmann', 'nowak'];
/** A band by its stretch, and a point on it no entry or grip covers. */
const bandByKey = (root: HTMLElement, key: string) => {
	let previousTop: number | undefined;
	let stableSamples = 0;
	return waitFor(
		() => {
			const band = root.querySelector<HTMLElement>(
				`[data-band="${key}"]`
			);
			expect(band).toBeTruthy();
			const point = pointOnBand(band!);
			expect(point).toBeTruthy();
			const top = band!.getBoundingClientRect().top;
			stableSamples =
				previousTop !== undefined && Math.abs(previousTop - top) < 0.5
					? stableSamples + 1
					: 0;
			previousTop = top;
			// FullCalendar applies its initial 08:00 scroll after rendering. Do
			// not retain coordinates from before that scroll and click a later band.
			expect(stableSamples).toBeGreaterThanOrEqual(2);
			return { band: band!, point: point! };
		},
		{ interval: 50 }
	);
};

export const ColleaguesBandCard: Story = {
	name: 'Colleagues shown — a click on a band: who is busy, in the left column (Frank *16.2)',
	args: { scope: 'TENANT', shownColleagues: TEAM },
	play: async ({ canvasElement }) => {
		const { band, point } = await bandByKey(canvasElement, MONDAY_BAND);
		await clickAt(point);
		const card = await waitFor(() => {
			expect(sideBandCard()).toBeTruthy();
			return sideBandCard()!;
		});
		const inCard = within(card);
		// Who is busy with what, and who is free.
		// The people fill in once the colleagues' calendars are in; wait
		// for them instead of reading the first render.
		await expect(
			(await inCard.findByTestId('calendar-band-person-kaya')).textContent
		).toContain('Video · 11:00–12:00');
		await expect(
			(await inCard.findByTestId('calendar-band-person-nowak'))
				.textContent
		).toContain('Telefon · 11:00–12:00');
		const free = (await inCard.findByTestId('calendar-band-free'))
			.textContent;
		await expect(free).toContain('E. Demir');
		await expect(free).toContain('K. Hoffmann');
		// The band is outlined; the list waits under the card, out of reach;
		// no menu holds the pointer.
		await waitFor(() => expect(band.dataset.selected).toBe('true'));
		const list = canvasElement.querySelector<HTMLElement>(
			'[data-cy="calendar-side"]'
		)!;
		await expect(getComputedStyle(list).visibility).toBe('hidden');
		await expect(
			document.querySelector('[data-cy^="calendar-menu-"]')
		).toBeNull();
		// The card keeps the list's room beside the grip.
		await expectGripAsInGespraeche(
			canvasElement,
			() =>
				card
					.closest('.calendarBandCard__frame')!
					.getBoundingClientRect().right
		);
		// Escape gives the list back; a click brings the card again.
		await waitFor(() =>
			expect(card.contains(document.activeElement)).toBe(true)
		);
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(sideBandCard()).toBeNull());
		await expect(getComputedStyle(list).visibility).toBe('visible');
		await clickAt((await bandByKey(canvasElement, MONDAY_BAND)).point);
		await waitFor(() => expect(sideBandCard()).toBeTruthy());
		// "Kalender ansehen": side by side on that day, A. Kaya marked.
		await userEvent.click(
			within(sideBandCard()!).getByRole('button', {
				name: 'Kalender von A. Kaya ansehen'
			})
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector(
					'[data-cy="calendar-split-column-kaya"]'
				)?.classList
			).toContain('calendarSplit__column--marked')
		);
		await expect(sideBandCard()).toBeNull();
	}
};

export const ColleaguesBandCardOtherWeek: Story = {
	name: 'Colleagues shown — the band card closes on another week (review 4601827596)',
	args: { scope: 'TENANT', shownColleagues: TEAM },
	play: async ({ canvasElement }) => {
		await clickAt((await bandByKey(canvasElement, MONDAY_BAND)).point);
		await waitFor(() => expect(sideBandCard()).toBeTruthy());
		await userEvent.click(await findCy('calendar-next'));
		// No card for a band that is no longer on screen; the list is back.
		await waitFor(() => expect(sideBandCard()).toBeNull());
		await expect(
			getComputedStyle(
				canvasElement.querySelector<HTMLElement>(
					'[data-cy="calendar-side"]'
				)!
			).visibility
		).toBe('visible');
		await expect(
			canvasElement.querySelector('[data-band][data-selected="true"]')
		).toBeNull();
	}
};

export const ColleaguesBandCardActions: Story = {
	name: 'Colleagues shown — from the band card: propose a new time, or enter one’s own (Frank *16.2)',
	args: { scope: 'TENANT', shownColleagues: TEAM },
	play: async ({ canvasElement }) => {
		await clickAt((await bandByKey(canvasElement, MONDAY_BAND)).point);
		const card = await waitFor(() => {
			expect(sideBandCard()).toBeTruthy();
			return sideBandCard()!;
		});
		// A colleague's appointment: a proposal they accept, through the
		// form the calendar already has.
		await userEvent.click(
			within(
				await within(card).findByTestId('calendar-band-person-kaya')
			).getByRole('button', { name: /Verschiebung vorschlagen/ })
		);
		await findCy('calendar-menu-entry');
		await expect(sideBandCard(), 'the card stays').toBeTruthy();
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="calendar-menu-entry"]')
			).toBeNull()
		);
		// One's own entry at that time: "Eintragen als".
		await userEvent.click(
			within(sideBandCard()!).getByRole('button', {
				name: /Zu dieser Zeit eintragen/
			})
		);
		await findCy('calendar-menu-slot');
	}
};

export const ColleaguesBandCardFullscreen: Story = {
	name: 'Colleagues shown — full screen: the band card opens at the band (Frank *16.2)',
	args: { scope: 'TENANT', shownColleagues: TEAM, fullscreen: true },
	play: async ({ canvasElement }) => {
		await clickAt((await bandByKey(canvasElement, MONDAY_BAND)).point);
		const menu = within(await findCy('calendar-menu-band'));
		await expect(
			await menu.findByTestId('calendar-band-person-kaya')
		).toBeTruthy();
		await expect(
			menu.queryByRole('button', { name: 'Zurück zur Liste' })
		).toBeNull();
		await expect(sideBandCard()).toBeNull();
	}
};

export const ColleaguesBandCardPhone: Story = {
	name: 'Colleagues shown — phone 390 px: a tap on a band opens the card over the calendar (Frank *16.2)',
	globals: phone390Globals,
	args: { scope: 'TENANT', shownColleagues: TEAM, compact: true },
	play: async ({ canvasElement }) => {
		await clickAt((await bandByKey(canvasElement, MONDAY_BAND)).point);
		const menu = within(await findCy('calendar-menu-band'));
		await expect(
			await menu.findByTestId('calendar-band-person-nowak')
		).toBeTruthy();
		await expect(
			(await menu.findByTestId('calendar-band-free')).textContent
		).toContain('E. Demir');
	}
};

/** Half-hour rows of the time grid (lanes and labels share the height). */
const slotRows = (root: HTMLElement) => [
	...root.querySelectorAll<HTMLElement>(
		'[data-testid="calendar-view"] [data-time]'
	)
];
/** Which half hour (from the first) sits at `clientY`. */
const halfHourAt = (root: HTMLElement, clientY: number) => {
	const first = slotRows(root)[0].getBoundingClientRect();
	return (clientY - first.top) / first.height;
};
/**
 * A one-hour appointment spans two half-hour rows at every zoom step: the
 * entries follow the rows, not only the background.
 */
const expectHourTall = async (entry: () => HTMLElement | null, row: number) =>
	waitFor(() => {
		const box = entry()?.getBoundingClientRect();
		expect(box).toBeTruthy();
		expect(Math.abs(box!.height - 2 * row)).toBeLessThanOrEqual(3);
	});
/** A trackpad pinch as Chrome reports it: a wheel with Ctrl. */
const pinch = (target: Element, deltaY: number, clientY: number) =>
	target.dispatchEvent(
		new WheelEvent('wheel', {
			deltaY,
			ctrlKey: true,
			clientY,
			bubbles: true,
			cancelable: true
		})
	);

export const Zoom: Story = {
	name: 'Zoom — − and + in the date bar, pinch around the pointer',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		const height = () =>
			slotRows(canvasElement)[0].getBoundingClientRect().height;
		// Starts at today's height.
		await waitFor(() => expect(height()).toBe(22));
		const zoomIn = canvas.getByRole('button', { name: 'Hineinzoomen' });
		const zoomOut = canvas.getByRole('button', { name: 'Herauszoomen' });
		// 10:00–11:00 today, own appointment.
		const hourEntry = () =>
			canvasElement.querySelector<HTMLElement>(
				'[data-testid="calendar-view"] [data-entry-id="a1"]'
			);
		await userEvent.click(zoomIn);
		await waitFor(() => expect(height()).toBe(30));
		await expectHourTall(hourEntry, height());
		await userEvent.click(zoomIn);
		await waitFor(() => expect(height()).toBe(40));
		// Pinching keeps the time under the fingers where it is.
		const view = canvas.getByTestId('calendar-view');
		const box = view.getBoundingClientRect();
		const y = box.top + box.height * 0.75;
		const before = halfHourAt(canvasElement, y);
		pinch(view, -20, y);
		await waitFor(() => expect(height()).toBeGreaterThan(40));
		await new Promise((done) => requestAnimationFrame(() => done(null)));
		await new Promise((done) => requestAnimationFrame(() => done(null)));
		await expect(
			Math.abs(halfHourAt(canvasElement, y) - before)
		).toBeLessThan(0.05);
		// Far out the labels no longer hold the rows up; − stops at 18.
		for (let i = 0; i < 8 && !(zoomOut as HTMLButtonElement).disabled; i++)
			await userEvent.click(zoomOut);
		await waitFor(() => expect(height()).toBe(18));
		await expect(zoomOut).toBeDisabled();
		await expect(zoomIn).toBeEnabled();
		await expectHourTall(hourEntry, height());
	}
};

export const ZoomSplit: Story = {
	name: 'Zoom — side by side shares the height',
	args: { initialView: 'split', shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		const hour = () => {
			const lines = canvasElement.querySelectorAll<HTMLElement>(
				'.calendarSplit__line'
			);
			return (
				lines[1].getBoundingClientRect().top -
				lines[0].getBoundingClientRect().top
			);
		};
		await expect(hour()).toBe(44);
		const hourEntry = () =>
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-split-entry-a1"]'
			);
		await userEvent.click(
			canvas.getByRole('button', { name: 'Hineinzoomen' })
		);
		await waitFor(() => expect(hour()).toBe(60));
		await expectHourTall(hourEntry, hour() / 2);
		// A pinch on the columns keeps the time under the pointer.
		const body = canvasElement.querySelector<HTMLElement>(
			'.calendarSplit__body'
		)!;
		const y = body.getBoundingClientRect().top + 300;
		const at = () => (y - body.getBoundingClientRect().top) / (hour() / 2);
		const before = at();
		pinch(body, 30, y);
		await waitFor(() => expect(hour()).toBeLessThan(60));
		await new Promise((done) => requestAnimationFrame(() => done(null)));
		await expect(Math.abs(at() - before)).toBeLessThan(0.05);
		// And at the smallest step.
		const zoomOut = canvas.getByRole('button', { name: 'Herauszoomen' });
		for (let i = 0; i < 8 && !(zoomOut as HTMLButtonElement).disabled; i++)
			await userEvent.click(zoomOut);
		await expect(zoomOut).toBeDisabled();
		await waitFor(() => expect(hour()).toBe(36));
		await expectHourTall(hourEntry, hour() / 2);
	}
};

export const SplitView: Story = {
	name: 'Side by side — two colleagues',
	args: { initialView: 'split', shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		await expect(
			canvasElement.querySelectorAll('.calendarSplit__column').length
		).toBe(3);
		await expect(canvas.getAllByText('alle frei').length).toBeGreaterThan(
			0
		);
	}
};

/**
 * US#1849: each colleague column is headed by the colleague's own avatar:
 * A. Kaya's owl, E. Demir's initials on the counsellor circle.
 */
export const SplitViewColleagueAvatars: Story = {
	name: 'Side by side — colleagues with their own avatars (US#1849)',
	args: { initialView: 'split', shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const head = (id: string) =>
			canvasElement.querySelector<HTMLElement>(
				`[data-cy="calendar-split-column-${id}"] .calendarSplit__head`
			);
		await waitFor(() =>
			expect(
				head('kaya')?.querySelector(
					'[data-testid="counsellor-avatar"][data-avatar-kind="ICON"]'
				)
			).not.toBeNull()
		);
		await expect(
			head('demir')?.querySelector('.calendarSplit__avatar')?.className
		).toContain('calAvatar--counsellor');
	}
};

export const SplitThreeDays: Story = {
	name: 'Side by side — three days, grouped by day',
	args: {
		initialView: 'split',
		splitDays: 3,
		shownColleagues: ['kaya', 'demir']
	},
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		const groups = canvasElement.querySelectorAll<HTMLElement>(
			'.calendarSplit__group'
		);
		// Mon–Wed, each with Ich, A. Kaya and E. Demir and its own time axis.
		await expect(groups.length).toBe(3);
		await expect(groups[0].getAttribute('aria-label')).toMatch(/16\.11\./);
		for (const group of groups) {
			await expect(
				group.querySelectorAll('.calendarSplit__column').length
			).toBe(3);
			await expect(
				group.querySelectorAll('.calendarSplit__axis').length
			).toBe(1);
		}
		// Nothing sticks with several days.
		await expect(
			canvasElement.querySelector('.calendarSplit__column--sticky')
		).toBeNull();
		await expect(canvas.getAllByText('alle frei').length).toBeGreaterThan(
			1
		);
		await expect(
			canvas.getByRole('heading', { name: '16.–18. November 2026' })
		).toBeTruthy();
	}
};

export const SplitDaysToggle: Story = {
	name: 'Side by side — three days page by one day, back to one day',
	args: SplitThreeDays.args,
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		await expect(
			canvas
				.getByRole('button', { name: '3 Tage' })
				.getAttribute('aria-pressed')
		).toBe('true');
		// Paging moves by one day, not by three.
		await userEvent.click(await findCy('calendar-next'));
		await waitFor(() =>
			expect(
				canvasElement
					.querySelector('.calendarSplit__group')
					?.getAttribute('aria-label')
			).toMatch(/17\.11\./)
		);
		// Back to one day: "Ich" sticks on the left again.
		await userEvent.click(canvas.getByRole('button', { name: '1 Tag' }));
		await waitFor(() =>
			expect(
				canvasElement.querySelector('.calendarSplit__column--sticky')
			).toBeTruthy()
		);
		await expect(
			canvasElement.querySelectorAll('.calendarSplit__group').length
		).toBe(0);
	}
};

export const SplitOverflow: Story = {
	name: 'Side by side — six colleagues, scrolling',
	args: {
		scope: 'TENANT',
		initialView: 'split',
		shownColleagues: [
			'kaya',
			'demir',
			'hoffmann',
			'schulz',
			'brandt',
			'meier'
		]
	},
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		await expect(
			canvasElement.querySelectorAll('.calendarSplit__column').length
		).toBe(7);
		const own = canvasElement.querySelector<HTMLElement>(
			'.calendarSplit__column--own'
		)!;
		await expect(getComputedStyle(own).position).toBe('sticky');
		// More people than fit: the side arrow scrolls them.
		const next = await waitFor(() => {
			const button = canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-split-arrows-next"]'
			);
			expect(button).toBeTruthy();
			return button!;
		});
		await expect(next.getAttribute('aria-label')).toBeTruthy();
	}
};

export const Fullscreen: Story = {
	name: 'Full screen (Esc leaves)',
	args: { fullscreen: true },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		await expect(
			canvasElement.querySelector('[data-cy="calendar-side"]')
		).toBeNull();
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-side"]')
			).toBeTruthy()
		);
	}
};

export const PendingProposal: Story = {
	name: 'Move proposal — pending (dashed, "Offene Verschiebungen")',
	args: { shownColleagues: ['kaya'], proposals: STORY_PROPOSALS },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await expect(
			await canvas.findByText('Offene Verschiebungen')
		).toBeTruthy();
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calEntry--proposal').length
			).toBe(1)
		);
	}
};

export const WithdrawProposal: Story = {
	name: 'Move proposal — withdraw',
	args: { shownColleagues: ['kaya'], proposals: STORY_PROPOSALS },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await waitFor(() => {
				const el = canvasElement.querySelector<HTMLElement>(
					'[data-cy="calendar-request-withdraw-p1"]'
				);
				expect(el).toBeTruthy();
				return el!;
			})
		);
		await waitFor(() =>
			expect(canvas.queryByText('Offene Verschiebungen')).toBeNull()
		);
		await expect(
			await body().findByText('Vorschlag zurückgezogen.')
		).toBeTruthy();
	}
};

export const ProposeMove: Story = {
	name: 'Move proposal — propose for a colleague',
	// The time grid folds colleagues into bands; side by side shows each
	// entry in its own column.
	args: { initialView: 'split', shownColleagues: ['kaya'] },
	play: async ({ canvasElement }) => {
		await userEvent.click(await entryEl(canvasElement, 'k1'));
		const menu = within(await findCy('calendar-menu-entry'));
		await userEvent.click(
			menu.getByRole('menuitem', { name: /^Verschiebung vorschlagen …/ })
		);
		await userEvent.click(await findCy('calendar-move-submit'));
		const canvas = canvasOf(canvasElement);
		await expect(
			await canvas.findByText('Offene Verschiebungen')
		).toBeTruthy();
	}
};

/** The count on "Meine Termine" in the navigation, if any. */
const navCount = (canvasElement: HTMLElement) =>
	canvasElement.querySelector(
		'a[href="/booking/events"] .navigation__item__count'
	)?.textContent ?? null;

/** A received proposal drawn in the grid at the proposed time. */
const proposalEl = async (canvasElement: HTMLElement, id: string) => {
	let el: HTMLElement | null = null;
	await waitFor(() => {
		el = canvasElement.querySelector<HTMLElement>(
			`[data-proposal-id="${id}"]`
		);
		expect(el).toBeTruthy();
	});
	return el as unknown as HTMLElement;
};

export const ReceivedRequests: Story = {
	name: 'Move proposal — received ("Annehmen" / "Ablehnen")',
	args: { requests: STORY_REQUESTS },
	play: async ({ canvasElement }) => {
		const section = within(await findCy('calendar-requests'));
		await expect(
			section.getByRole('heading', { name: 'Offene Verschiebungen' })
		).toBeTruthy();
		// The reason A. Kaya gave (UserService#1663).
		await expect(
			section.getByText('Grund: Raum 2 ist an dem Vormittag belegt.')
		).toBeTruthy();
		// Who proposes what: old and new time, also for screen readers.
		await expect(
			section.getByRole('button', {
				name: /^A\. Kaya schlägt vor, Ihren Termin .*10:00–11:00 auf .*15:00–16:00 zu verschieben$/
			})
		).toBeTruthy();
		await expect(
			section.getByRole('button', {
				name: /^Vorschlag von A\. Kaya annehmen: .*10:00–11:00 auf .*15:00–16:00$/
			})
		).toBeTruthy();
		await expect(
			section.getByRole('button', {
				name: /^Vorschlag von E\. Demir ablehnen: Der Termin bleibt .*09:00–10:00$/
			})
		).toBeTruthy();
		// Dashed in the grid and named, not told by the line alone.
		const dashed = await proposalEl(canvasElement, 'r1');
		await expect(dashed.className).toContain('calEntry--proposal');
		await expect(dashed.textContent).toContain('Vorschlag von A. Kaya');
		await expect(dashed.getAttribute('aria-label')).toMatch(
			/^Verschiebung · Vorschlag von A\. Kaya, .*15:00–16:00$/
		);
		// "Meine Termine" counts both.
		await waitFor(() => expect(navCount(canvasElement)).toBe('2'));
	}
};

export const AcceptRequest: Story = {
	name: 'Move proposal — received, accept',
	args: { requests: STORY_REQUESTS },
	play: async ({ canvasElement }) => {
		await userEvent.click(await findCy('calendar-received-accept-r1'));
		await expect(
			await body().findByText(
				/^Verschoben auf .*15:00–16:00\. Die ratsuchende Person wird benachrichtigt\.$/
			)
		).toBeTruthy();
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-received-r1"]')
			).toBeNull()
		);
		// The appointment stands at the new time, the other request waits.
		await waitFor(() =>
			expect(
				canvasElement
					.querySelector(
						'[data-entry-id="a1"]:not([data-proposal-id])'
					)
					?.getAttribute('aria-label')
			).toMatch(/15:00–16:00$/)
		);
		await expect(
			canvasElement.querySelector('[data-cy="calendar-received-r2"]')
		).toBeTruthy();
		await waitFor(() => expect(navCount(canvasElement)).toBe('1'));
	}
};

export const DeclineRequest: Story = {
	name: 'Move proposal — received, decline from the grid',
	args: { requests: STORY_REQUESTS },
	play: async ({ canvasElement }) => {
		await userEvent.click(await proposalEl(canvasElement, 'r2'));
		const menu = within(await findCy('calendar-menu-request'));
		await expect(menu.getByText('Verschiebung vorgeschlagen')).toBeTruthy();
		await userEvent.click(
			menu.getByRole('menuitem', { name: /^Ablehnen/ })
		);
		await expect(
			await body().findByText(
				/^Vorschlag abgelehnt\. Der Termin bleibt .*09:00–10:00\.$/
			)
		).toBeTruthy();
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-proposal-id="r2"]')
			).toBeNull()
		);
		await expect(
			canvasElement.querySelector('[data-cy="calendar-received-r1"]')
		).toBeTruthy();
		await waitFor(() => expect(navCount(canvasElement)).toBe('1'));
	}
};

/** FE#2287: an advice seeker's request in the grid. */
const appointmentRequestEl = async (canvasElement: HTMLElement) => {
	let el: HTMLElement | null = null;
	await waitFor(() => {
		el = canvasElement.querySelector<HTMLElement>('[data-entry-id="q1"]');
		expect(el).toBeTruthy();
	});
	return el as unknown as HTMLElement;
};

export const AppointmentRequest: Story = {
	name: 'Appointment request — advice seeker asked, dashed until answered (FE#2287)',
	args: { appointmentRequests: STORY_APPOINTMENT_REQUESTS },
	play: async ({ canvasElement }) => {
		const dashed = await appointmentRequestEl(canvasElement);
		await expect(dashed.className).toContain('calEntry--proposal');
		await expect(dashed.className).toContain('calEntry--requested');
		await expect(dashed.textContent).toContain(
			'Angefragt · wartet auf Sie'
		);
		await expect(dashed.getAttribute('aria-label')).toMatch(
			/leise_lerche · Angefragt · wartet auf Sie, .*11:00–12:00$/
		);
	}
};

export const AppointmentRequestMenu: Story = {
	name: 'Appointment request — "Bestätigen" / "Ablehnen" like a move proposal',
	args: { appointmentRequests: STORY_APPOINTMENT_REQUESTS },
	play: async ({ canvasElement }) => {
		await userEvent.click(await appointmentRequestEl(canvasElement));
		const menu = within(await findCy('calendar-menu-appointmentRequest'));
		await expect(menu.getByText('Termin angefragt')).toBeTruthy();
		await expect(menu.getByText('Anfrage von leise_lerche')).toBeTruthy();
		await expect(
			menu.getByRole('menuitem', { name: /^Bestätigen/ })
		).toBeTruthy();
		await expect(
			menu.getByRole('menuitem', { name: /^Ablehnen/ })
		).toBeTruthy();
	}
};

export const AppointmentRequestConfirm: Story = {
	name: 'Appointment request — confirmed, an ordinary appointment',
	args: { appointmentRequests: STORY_APPOINTMENT_REQUESTS },
	play: async ({ canvasElement }) => {
		await userEvent.click(await appointmentRequestEl(canvasElement));
		const menu = within(await findCy('calendar-menu-appointmentRequest'));
		await userEvent.click(
			menu.getByRole('menuitem', { name: /^Bestätigen/ })
		);
		await expect(
			await body().findByText(/^Termin bestätigt: .*11:00–12:00\.$/)
		).toBeTruthy();
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-entry-id="q1"]')?.className
			).not.toContain('calEntry--proposal')
		);
	}
};

export const AppointmentRequestDecline: Story = {
	name: 'Appointment request — declined, the time is free',
	args: { appointmentRequests: STORY_APPOINTMENT_REQUESTS },
	play: async ({ canvasElement }) => {
		await userEvent.click(await appointmentRequestEl(canvasElement));
		const menu = within(await findCy('calendar-menu-appointmentRequest'));
		await userEvent.click(
			menu.getByRole('menuitem', { name: /^Ablehnen/ })
		);
		await expect(
			await body().findByText(
				/^Terminanfrage abgelehnt: .*11:00–12:00\.$/
			)
		).toBeTruthy();
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-entry-id="q1"]')
			).toBeNull()
		);
	}
};

export const AppointmentRequestPhone: Story = {
	name: 'Appointment request — phone 390 px',
	globals: phone390Globals,
	args: {
		compact: true,
		phone: true,
		appointmentRequests: STORY_APPOINTMENT_REQUESTS
	},
	play: async ({ canvasElement }) => {
		await appointmentRequestEl(canvasElement);
	}
};

export const PhoneRequests: Story = {
	name: 'Move proposal — received, phone 390 px (the sheet holds it)',
	globals: phone390Globals,
	args: { compact: true, requests: STORY_REQUESTS },
	play: async () => {
		await findCy('calendar-sheet');
		const sheet = within(cyEl('calendar-sheet'));
		await expect(sheet.getByText('Offene Verschiebungen')).toBeTruthy();
		await expect(
			sheet.getByRole('button', {
				name: /^Vorschlag von A\. Kaya annehmen/
			})
		).toBeTruthy();
		await expect(
			sheet.getByRole('button', {
				name: /^Vorschlag von E\. Demir ablehnen/
			})
		).toBeTruthy();
	}
};

export const PhoneLastRequestAnswered: Story = {
	name: 'Move proposal — received, phone 390 px, the last answer closes the sheet',
	globals: phone390Globals,
	args: { compact: true, requests: STORY_REQUESTS.slice(0, 1) },
	play: async () => {
		await findCy('calendar-sheet');
		const sheet = within(cyEl('calendar-sheet'));
		await userEvent.click(
			sheet.getByRole('button', {
				name: /^Vorschlag von A\. Kaya annehmen/
			})
		);
		await expect(
			await body().findByText(/^Verschoben auf .*15:00–16:00/)
		).toBeTruthy();
		// Nothing left to answer: the sheet goes.
		await waitFor(() =>
			expect(
				document.body.querySelector('[data-cy="calendar-sheet"]')
			).toBeNull()
		);
	}
};

export const EntryActions: Story = {
	name: 'Entry actions — own video appointment',
	play: async ({ canvasElement }) => {
		await userEvent.click(await entryEl(canvasElement, 'a1'));
		const menu = within(await body().findByRole('menu'));
		// Each item is named by its title and the line under it (prototype
		// v17 menus): "Video starten mit ruhiges_yak".
		for (const name of [
			/^Video starten mit /,
			/^Zum Chat Gespräch mit /,
			/^Verschieben … Tag und Uhrzeit ändern$/,
			/^Absagen .+ bekommt eine Nachricht$/
		])
			await expect(menu.getByRole('menuitem', { name })).toBeTruthy();
	}
};

export const CancelAsksFirst: Story = {
	name: 'Entry actions — "Absagen" asks first',
	play: async ({ canvasElement }) => {
		await userEvent.click(await entryEl(canvasElement, 'a1'));
		await userEvent.click(await findCy('calendar-entry-cancel'));
		const dialog = await body().findByTestId('calendar-cancel-dialog');
		await expect(within(dialog).getByText('Termin absagen?')).toBeTruthy();
		await userEvent.click(
			within(dialog).getByRole('button', { name: 'Nicht absagen' })
		);
		await waitFor(() =>
			expect(body().queryByTestId('calendar-cancel-dialog')).toBeNull()
		);
		await expect(await entryEl(canvasElement, 'a1')).toBeTruthy();
	}
};

export const DoubleClickMoves: Story = {
	name: 'Entry actions — double click opens "Verschieben"',
	play: async ({ canvasElement }) => {
		const entry = await entryEl(canvasElement, 'a2');
		fireEvent.click(entry, { detail: 1 });
		fireEvent.click(entry, { detail: 2 });
		await expect(await findCy('calendar-move-form')).toBeTruthy();
	}
};

export const MonthDayMenu: Story = {
	name: 'Month — click a day: "Tag eintragen"',
	args: { initialView: 'month' },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		const cell = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				'[data-date="2026-11-24"]'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		const box = cell.getBoundingClientRect();
		const at = {
			clientX: box.left + box.width / 2,
			clientY: box.top + box.height - 6
		};
		fireEvent.pointerDown(cell, { ...at, button: 0, isPrimary: true });
		fireEvent.mouseDown(cell, { ...at, button: 0 });
		fireEvent.pointerUp(cell, { ...at, button: 0, isPrimary: true });
		fireEvent.mouseUp(cell, { ...at, button: 0 });
		const menu = within(await findCy('calendar-menu-month'));
		await expect(
			menu.getByRole('menuitem', { name: /Ganztägig/ })
		).toBeTruthy();
		await expect(
			menu.getByRole('menuitem', { name: /Termin eintragen/ })
		).toBeTruthy();
	}
};

export const SettingsMenu: Story = {
	name: 'Settings — ⋮ menu, view switch as buttons',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: 'Kalender-Einstellungen'
			})
		);
		const menu = within(await body().findByRole('menu'));
		await expect(menu.getByText('Mo–Fr 08:00–18:00')).toBeTruthy();
		await userEvent.click(
			menu.getByRole('menuitemradio', { name: /^als Schalter/ })
		);
		await userEvent.keyboard('{Escape}');
		await expect(
			await canvas.findByRole('radiogroup', { name: 'Ansicht' })
		).toBeTruthy();
		// The choice is stored per person: switch back so later stories open
		// with the menu again.
		await userEvent.click(
			canvas.getByRole('button', { name: 'Kalender-Einstellungen' })
		);
		await userEvent.click(
			within(await body().findByRole('menu')).getByRole('menuitemradio', {
				name: /^als Menü/
			})
		);
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				canvas.queryByRole('radiogroup', { name: 'Ansicht' })
			).toBeNull()
		);
	}
};

export const ViewDigits: Story = {
	name: 'View switch as buttons (1 3 5 7 …)',
	args: { switcherStyle: 'digits' }
};

/** The input inside a quick-entry field (Tag, Beginn). */
const quickField = async (cy: string) =>
	(await findCy(cy)).querySelector('input') as HTMLInputElement;
/** The "Dauer" select of quick entry. */
const quickDuration = async () =>
	within(await findCy('calendar-quick-duration')).getByRole('combobox');

export const QuickTyped: Story = {
	name: 'Quick entry — typing prefills the fields',
	play: async () => {
		await userEvent.type(
			await findCy('calendar-quick-input'),
			'Do 14 Uhr Video'
		);
		await expect((await quickField('calendar-quick-date')).value).toBe(
			'19.11.2026'
		);
		await expect((await quickField('calendar-quick-time')).value).toBe(
			'14:00'
		);
		// The fields are what is saved: a changed duration wins.
		await userEvent.click(await quickDuration());
		await userEvent.click(
			await body().findByRole('option', { name: '45 Min' })
		);
		await waitFor(async () =>
			expect((await quickDuration()).textContent).toBe('45 Min')
		);
	}
};

export const QuickEntry: Story = {
	name: 'Quick entry — next free half hour',
	parameters: {
		// The new half-hour entry is as tall as its duration (21 px at the
		// default zoom); it stays reachable by keyboard and in the list view.
		a11y: a11yExcept({ 'target-size': ['.calEntry'] })
	},
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		const quick = within(
			await waitFor(() => {
				const el = canvasElement.querySelector<HTMLElement>(
					'[data-cy="calendar-quick"]'
				);
				expect(el).toBeTruthy();
				return el!;
			})
		);
		const pills = quick.getAllByRole('button', { name: /\d/ });
		await expect(pills.length).toBeGreaterThan(0);
		// The kind chips in one row, right below "Mit wem?" (#2744).
		const kinds = canvasElement.querySelector<HTMLElement>(
			'.calendarQuick__form > .MuiFormControl-root + .calendarQuick__kinds'
		)!;
		await expect(kinds).toBeTruthy();
		const tops = Array.from(kinds.children).map(
			(chip) => (chip as HTMLElement).offsetTop
		);
		await expect(new Set(tops).size).toBe(1);
		// Half an hour: the free pill fills date, start and 30 minutes.
		await userEvent.click(await findCy('calendar-quick-slot-30'));
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-quick-free"]'
			)!
		);
		await expect((await quickField('calendar-quick-date')).value).toBe(
			'16.11.2026'
		);
		await expect((await quickDuration()).textContent).toBe('30 Min');
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-quick-kind-blocker"]'
			)!
		);
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-quick-save"]'
			)!
		);
		await expect(
			await body().findByText(/Sperrzeit eingetragen/)
		).toBeTruthy();
		await expect(canvas.getByTestId('calendar-view')).toBeTruthy();
	}
};

/** sRGB relative luminance of a computed `rgb(…)` colour. */
const luminanceOf = (rgb: string) => {
	const [r, g, b] = (rgb.match(/[\d.]+/g) ?? []).slice(0, 3).map((v) => {
		const c = Number(v) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrastOf = (a: string, b: string) => {
	const [hi, lo] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

/**
 * #2597, Step 1 (Frank, 2026-11-30): the people under "Mit wem?" keep
 * their avatar's own colours (the chip's icon rule painted every animal
 * in the dark text colour), and the person picked stays in the field
 * with their avatar and a cross to remove them.
 */
export const QuickEntryPickedPerson: Story = {
	name: 'Quick entry — "Mit wem?" avatars readable, picked person shown',
	play: async ({ canvasElement }) => {
		await userEvent.click(await findCy('calendar-quick-kind-video'));
		await findCy('calendar-quick-person-4402');
		const personSelector = '[data-cy="calendar-quick-person-4402"]';
		const plate = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				`${personSelector} [data-testid="user-avatar"] > div`
			);
			expect(el?.querySelector('svg path')).toBeTruthy();
			return el!;
		});
		const art = plate.querySelector('svg')!;
		// The animal fills its 28 px circle, not a 16 px icon box.
		await expect(art.getBoundingClientRect().width).toBeGreaterThan(16);
		const fill = getComputedStyle(plate.querySelector('svg path')!).fill;
		await expect(
			contrastOf(fill, getComputedStyle(plate).backgroundColor)
		).toBeGreaterThanOrEqual(3);
		await userEvent.click(canvasElement.querySelector(personSelector)!);
		await findCy('calendar-quick-chosen');
		const picked = canvasElement.querySelector<HTMLElement>(
			'[data-cy="calendar-quick-chosen"]'
		)!;
		await expect(picked.textContent).toContain('mutige_eule');
		await expect(
			picked.querySelector('[data-testid="user-avatar"]')
		).toBeTruthy();
		// The cross sits inside the field's outline (AGENTS.md contract).
		const outline = canvasElement.querySelector<HTMLElement>(
			'.calendarQuick__input .MuiOutlinedInput-notchedOutline'
		)!;
		await expectInsideOutline(
			outline,
			canvasElement.querySelector(
				'[data-cy="calendar-quick-chosen-remove"]'
			)!
		);
		await expectInsideOutline(outline, picked);
		await expect(canvasElement.querySelector(personSelector)).toBeNull();
	}
};

/**
 * #2597 (Frank, 2026-11-30): "Wenn hier nichts drin ist, sollte auch nicht
 * das Feld so riesig sein." A period without dates is a short line; the
 * links follow right under it instead of under a tall empty box.
 */
export const ListEmptyPeriodFitsContent: Story = {
	name: 'List — an empty period stays small (#2597)',
	args: { initialView: 'list', links: true },
	play: async ({ canvasElement }) => {
		const next = await findCy('calendar-next');
		// Two weeks per page: the sample dates are gone after two pages.
		await userEvent.click(next);
		await userEvent.click(next);
		await body().findByText('Keine Termine in diesem Zeitraum');
		const list = canvasElement.querySelector<HTMLElement>(
			'.calendarView--list'
		)!;
		const links = canvasElement.querySelector<HTMLElement>(
			'[data-cy="calendar-links"]'
		)!;
		await waitFor(() =>
			expect(list.getBoundingClientRect().height).toBeLessThan(160)
		);
		await expect(
			links.getBoundingClientRect().top -
				list.getBoundingClientRect().bottom
		).toBeLessThan(40);
	}
};

export const Phone: Story = {
	name: 'Counsellor — phone 390 px (list first)',
	globals: phone390Globals,
	args: { compact: true },
	play: async () => {
		// No left column on a phone: the title's menu offers the people
		// (FE#2744 *6: the phone header has three rows, no people bar).
		await userEvent.click(await findCy('calendar-who'));
		const menu = within(await findCy('calendar-menu-people'));
		await expect(
			menu.getByRole('menuitemcheckbox', { name: /A\. Kaya/ })
		).toBeTruthy();
		await userEvent.keyboard('{Escape}');
	}
};

/**
 * FE#2927 (Frank, 9 Dec 2026): on a tablet the list ran only to the top of
 * the floating bar and left empty strips beside it. It now runs under it.
 */
export const ListPhoneUnderBar: Story = {
	name: 'List — phone 390: scrolls under the floating bar (FE#2927)',
	args: { compact: true, initialView: 'list' },
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		await expectContentUnderFloatingNav(canvasElement);
	}
};

/** FE#2927 review: the asker's page scrolls with the booking panel below. */
export const AdviceSeekerPhoneUnderBar: Story = {
	name: 'Advice seeker — phone 390: booking panel clears the floating bar (FE#2927)',
	args: {
		role: 'asker',
		withProposals: false,
		compact: true,
		freeTimes: true
	},
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		await expectContentUnderFloatingNav(canvasElement);
	}
};

/** FE#2927 review: the appointment's info covers the card and scrolls on its own. */
export const InfoPhoneClearsBar: Story = {
	name: 'Termin-Info — phone 390: last action clears the floating bar (FE#2927)',
	args: { compact: true, initialView: 'list' },
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow.calEntry--k-video'
			);
			if (!found) throw new Error('no video row yet');
			return found;
		});
		await userEvent.click(
			row.querySelector<HTMLElement>('.calEntry__listOpen')!
		);
		const body = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calendarStage__info .calendarEntryInfo__body'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		const bar = canvasElement.ownerDocument
			.querySelector<HTMLElement>('.navigation__mobileBar')!
			.getBoundingClientRect();
		// Scrolled to its end, its last child sits above the bar.
		body.scrollTop = body.scrollHeight;
		const last = body.lastElementChild!.getBoundingClientRect();
		await expect(last.bottom).toBeLessThanOrEqual(bar.top + 1);
	}
};

export const ListTabletDarkUnderBar: Story = {
	name: 'List — tablet 820, dark: scrolls under the floating bar (FE#2927)',
	args: { compact: true, phone: false, initialView: 'list' },
	globals: {
		...tablet820Globals,
		scheme: 'dark',
		backgrounds: { value: 'dark' }
	},
	play: async ({ canvasElement }) => {
		await expectContentUnderFloatingNav(canvasElement);
	}
};

export const ListInsertAfterLongPress: Story = {
	name: 'List — long press opens “Eintragen als” (#2744)',
	args: { compact: true, initialView: 'list' },
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		const row = await waitFor(() => {
			const action = canvasElement.querySelector(
				'[data-cy="calendar-insert-after"]'
			);
			const row = action?.closest<HTMLElement>(
				'.calEntry__inner--listRow'
			);
			if (!row)
				throw new Error(
					'No appointment row with time to insert after it'
				);
			return row;
		});
		const touch = { pointerType: 'touch', isPrimary: true };
		fireEvent.pointerDown(row, touch);
		await new Promise((resolve) => window.setTimeout(resolve, 550));
		fireEvent.pointerUp(row, touch);
		const menu = await body().findByRole('menu', { name: 'Eintragen' });
		await expect(within(menu).getByText('Eintragen als')).toBeVisible();

		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(menu).not.toBeVisible());
		const insert = within(row).getByRole('button', {
			name: /Neuer Eintrag ab/
		});
		insert.focus();
		const focusRing = getComputedStyle(insert);
		await expect(focusRing.outlineWidth).toBe('2px');
		await expect(focusRing.outlineColor).toBe(
			resolveColour('var(--m3-primary)', insert)
		);
		await userEvent.keyboard('{Enter}');
		await expect(
			within(
				await body().findByRole('menu', { name: 'Eintragen' })
			).getByText('Eintragen als')
		).toBeVisible();
	}
};

export const PhoneTouchTargets: Story = {
	name: 'Counsellor — phone 390 px, controls at least 44 px (test finding C25)',
	globals: phone390Globals,
	args: { compact: true, initialView: 'threeDays' },
	play: async ({ canvasElement }) => {
		// The phone's three days page from the day heads (FE#2744 *6).
		await findCy('calendar-grid-previous');
		const tall = (el: Element | null) =>
			el ? Math.round(el.getBoundingClientRect().height) : 0;
		const wide = (el: Element | null) =>
			el ? Math.round(el.getBoundingClientRect().width) : 0;
		for (const id of [
			'calendar-grid-previous',
			'calendar-grid-next',
			'calendar-jump',
			'calendar-today'
		]) {
			const el = canvasElement.querySelector(`[data-cy="${id}"]`);
			await expect({ id, h: tall(el) >= 44, w: wide(el) >= 44 }).toEqual({
				id,
				h: true,
				w: true
			});
		}
		// FE#2744 *6: search, "+ Neu" and ⋮ in the top row.
		for (const id of [
			'calendar-search-open',
			'calendar-create',
			'calendar-settings'
		]) {
			const el = canvasElement.querySelector(`[data-cy="${id}"]`);
			await expect({ id, h: tall(el) >= 44 }).toEqual({ id, h: true });
		}
	}
};

export const Tablet: Story = {
	name: 'Counsellor — tablet 820 px (phone layout, work week)',
	globals: tablet820Globals,
	args: { compact: true, phone: false },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		// The tablet keeps the work week.
		await expect(
			(await findCy('calendar-view-menu')).textContent
		).toContain('Arbeitswoche');
		// FE#2744 *6: search in the top row, "Was anzeigen" at the end of
		// the kinds.
		const stage =
			canvasElement.querySelector<HTMLElement>('.calendarStage')!;
		await expect(
			stage.querySelector(
				'.calendarStage__bar [data-cy="calendar-search-open"]'
			)
		).toBeTruthy();
		await expect(
			stage.querySelector(
				'.calendarStage__kinds [data-cy="calendar-kinds-button"]'
			)
		).toBeTruthy();
		// No "Als Nächstes", no hours line, no sheet without open requests.
		await expect(
			canvasElement.querySelector('[data-cy="calendar-upcoming"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('[data-cy="calendar-working-hours"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('[data-cy="calendar-sheet"]')
		).toBeNull();
		// The hours live in ⋮.
		await userEvent.click(await findCy('calendar-settings'));
		await findCy('calendar-settings-working-hours');
		const item = cyEl('calendar-settings-working-hours');
		await expect(item.textContent).toContain('Arbeitszeit festlegen');
		await expect(item.textContent).toContain('08:00');
		await userEvent.keyboard('{Escape}');
	}
};

export const TabletRequests: Story = {
	name: 'Counsellor — tablet 820 px, the sheet with an open request',
	globals: tablet820Globals,
	args: {
		compact: true,
		phone: false,
		shownColleagues: ['kaya'],
		proposals: STORY_PROPOSALS
	},
	play: async () => {
		await findCy('calendar-sheet');
		const sheet = cyEl('calendar-sheet');
		await expect(
			within(sheet).getByText('Offene Verschiebungen')
		).toBeTruthy();
		await expect(
			sheet.querySelector('[data-cy="calendar-upcoming"]')
		).toBeNull();
	}
};

export const PhoneQuickEntry: Story = {
	name: 'Counsellor — phone 390 px, kind chips and quick entry',
	globals: phone390Globals,
	// The sheet is there while a request is open.
	args: {
		compact: true,
		shownColleagues: ['kaya'],
		proposals: STORY_PROPOSALS
	},
	play: async ({ canvasElement }) => {
		const stage =
			canvasElement.querySelector<HTMLElement>('.calendarStage')!;
		// The kind chips, the last row of the top block.
		const kinds = await waitFor(() => {
			const el = stage.querySelector<HTMLElement>(
				'.calendarStage__kinds'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		// FE#2744 *6: the kinds are the last of the three top rows, with
		// "Was anzeigen" at their end; search sits in the first row.
		await expect(kinds.parentElement!.lastElementChild).toBe(kinds);
		await expect(await findCy('calendar-filter-video')).toBeTruthy();
		await expect(
			kinds.querySelector('[data-cy="calendar-kinds-button"]')
		).toBeTruthy();
		await expect(
			stage.querySelector(
				'.calendarStage__bar [data-cy="calendar-search-open"]'
			)
		).toBeTruthy();
		await findCy('calendar-sheet');
		const sheet = cyEl('calendar-sheet');
		await expect(
			sheet.querySelector('[data-cy="calendar-kinds-button"]')
		).toBeNull();
		// Quick entry stays folded in the sheet until asked for; folded, it
		// stays mounted (hidden), so a draft survives.
		const quickPanel = () =>
			canvasElement.querySelector<HTMLElement>('#calendar-quick-panel');
		await expect(quickPanel()?.hidden).toBe(true);
		await findCy('calendar-quick-toggle');
		const quickToggle = cyEl('calendar-quick-toggle');
		await expect(quickToggle.getAttribute('aria-expanded')).toBe('false');
		await userEvent.click(quickToggle);
		await expect(quickToggle.getAttribute('aria-expanded')).toBe('true');
		await expect(quickToggle.getAttribute('aria-label')).toBe(
			'Schnell eintragen schließen'
		);
		// Room for the form: the sheet opens all the way.
		await waitFor(() => expect(sheet.dataset.stop).toBe('full'));
		const input = await findCy('calendar-quick-input');
		await waitFor(() => expect(document.activeElement).toBe(input));
		await userEvent.type(input, 'Do 14 Uhr');
		await expect((await quickField('calendar-quick-time')).value).toBe(
			'14:00'
		);
		await userEvent.click(await findCy('calendar-quick-kind-blocker'));
		// Thursday 14:00 is taken: quick entry asks first, with the creation
		// dialogs' words, and only "Trotzdem anlegen" saves (review
		// 4582758042). Saving folds it away again.
		await userEvent.click(await findCy('calendar-quick-save'));
		const ask = within(
			await body().findByTestId('calendar-create-conflict')
		);
		await expect(ask.getByText(/^Überschneidet sich mit: /)).toBeTruthy();
		await expect(quickPanel()?.hidden).toBe(false);
		await userEvent.click(
			ask.getByRole('button', { name: 'Trotzdem anlegen' })
		);
		await expect(
			await body().findByText(/Sperrzeit eingetragen/)
		).toBeTruthy();
		await waitFor(() => expect(quickPanel()?.hidden).toBe(true));
		await expect(quickToggle.getAttribute('aria-expanded')).toBe('false');
	}
};

const sheetStory = (stop: 'peek' | 'half' | 'full', label: string) => ({
	name: `Counsellor — phone 390 px, sheet ${stop}`,
	globals: phone390Globals,
	args: {
		compact: true,
		initialSheet: stop,
		shownColleagues: ['kaya'],
		proposals: STORY_PROPOSALS
	},
	play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
		await findCy('calendar-sheet');
		const sheet = cyEl('calendar-sheet');
		await expect(sheet.dataset.stop).toBe(stop);
		await findCy('calendar-sheet-grab');
		const grab = cyEl('calendar-sheet-grab');
		await expect(grab.getAttribute('aria-label')).toBe(label);
		const page = canvasElement.querySelector<HTMLElement>(
			'[data-testid="calendar-page"]'
		)!;
		const share = { peek: 0, half: 0.46, full: 0.88 }[stop];
		await waitFor(() =>
			expect(
				Math.abs(
					sheet.getBoundingClientRect().height -
						(stop === 'peek' ? 64 : page.clientHeight * share)
				)
			).toBeLessThan(2)
		);
	}
});

export const PhoneSheetPeek: Story = sheetStory('peek', 'Liste aufziehen');

export const PhoneSheetHalf: Story = {
	...sheetStory('half', 'Liste ganz aufziehen'),
	play: async (context) => {
		await sheetStory('half', 'Liste ganz aufziehen').play(context);
		// Enter cycles the stops, the arrows move them.
		await findCy('calendar-sheet-grab');
		const grab = cyEl('calendar-sheet-grab');
		grab.focus();
		await userEvent.keyboard('{ArrowDown}');
		await waitFor(() =>
			expect(cyEl('calendar-sheet').dataset.stop).toBe('peek')
		);
		await userEvent.keyboard('{Enter}');
		await waitFor(() =>
			expect(cyEl('calendar-sheet').dataset.stop).toBe('half')
		);
	}
};

export const PhoneSheetFull: Story = sheetStory('full', 'Liste einklappen');

export const PhoneSplit: Story = {
	name: 'Counsellor — phone 390 px, side by side',
	globals: phone390Globals,
	args: {
		compact: true,
		initialView: 'split',
		shownColleagues: ['kaya', 'demir']
	},
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-split-view');
		const own = canvasElement.querySelector<HTMLElement>(
			'.calendarSplit__column--own'
		)!;
		// One column per person, at least 210 px wide, own one stays put.
		await expect(own.getBoundingClientRect().width).toBeGreaterThanOrEqual(
			210
		);
		await expect(getComputedStyle(own).position).toBe('sticky');
	}
};

export const English: Story = {
	name: 'Counsellor — English',
	globals: { locale: 'en' },
	args: { shownColleagues: ['kaya'] },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		// The people row and quick entry speak English too.
		await expect(
			await canvas.findByRole('button', { name: 'More …' })
		).toBeTruthy();
		// v17 header: "New entry" as the + button; quick entry is a region
		// whose "Add" shows once the box is in use.
		await expect(
			canvas.getByRole('button', { name: 'New entry' })
		).toBeTruthy();
		const quick = within(
			canvas.getByRole('region', { name: 'Quick entry' })
		);
		await userEvent.click(
			quick.getByRole('textbox', { name: 'Quick entry' })
		);
		await expect(
			await quick.findByRole('button', { name: 'Add' })
		).toBeTruthy();
	}
};

export const CreateAppointment: Story = {
	name: 'Create with the + button (month in the dialog)',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', { name: 'Neuer Eintrag' })
		);
		const root = await body().findByTestId('calendar-appointment-dialog');
		const dialog = within(root);
		// An icon above the title, "Art" as four tiles (Frank *1, test C7).
		await expect(
			root.querySelector('.m3Dialog__heroIcon svg')
		).toBeTruthy();
		const phone = dialog.getByRole('button', { name: 'Telefon' });
		await userEvent.click(phone);
		await expect(phone.getAttribute('aria-pressed')).toBe('true');
		await userEvent.click(dialog.getByTestId('calendar-appointment-save'));
		await expect(await dialog.findByRole('alert')).toBeTruthy();
	}
};

export const FilterKinds: Story = {
	name: 'Show only some kinds',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		const video = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-filter-video"]'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calendarView .calEntry').length
			).toBeGreaterThan(0)
		);
		const all = canvasElement.querySelectorAll(
			'.calendarView .calEntry'
		).length;
		await userEvent.click(video);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calendarView .calEntry').length
			).toBeLessThan(all)
		);
		await userEvent.click(video);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calendarView .calEntry').length
			).toBe(all)
		);
		// The accessibility audit runs after this: let a reload the filter
		// started finish first, or axe sees the busy overlay over an empty
		// all-day row (FE#2298 CI, 18 Nov).
		await waitFor(
			() =>
				expect(
					canvasElement.querySelector(
						'[data-testid="calendar-loading"]'
					)
				).toBeNull(),
			{ timeout: 5000 }
		);
	}
};

/** Review 4594645452: a chip that leaves the row takes its filter along. */
export const ChipRemovedClearsFilter: Story = {
	name: 'Settings — removing a chosen kind button clears its filter',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		const count = () =>
			canvasElement.querySelectorAll('.calendarView .calEntry').length;
		await waitFor(() => expect(count()).toBeGreaterThan(0));
		const all = count();
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-filter-phone"]'
			)!
		);
		await waitFor(() => expect(count()).toBeLessThan(all));
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-kinds-button"]'
			)!
		);
		await userEvent.click(
			await body().findByRole('button', {
				name: 'Als Knopf wählen: Telefon'
			})
		);
		await userEvent.click(
			await body().findByRole('menuitemradio', { name: /^Aus/ })
		);
		await waitFor(() => expect(count()).toBe(all));
	}
};

/** Frank *14: the filter button opens "Ansicht · Kalender", as in Gespräche. */
/**
 * FE#2287: "Sprechstunden" sits under the working hours in ⋮. Advice
 * seekers book only inside these windows; outside the notice days a
 * booking is confirmed at once when "Automatisch bestätigen" is on.
 */
export const SettingsMenuWithConsultationHours: Story = {
	name: 'Settings — ⋮ menu with Sprechstunden',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: 'Kalender-Einstellungen'
			})
		);
		const menu = within(await body().findByRole('menu'));
		await expect(
			menu.getByRole('menuitem', { name: /Sprechstunden/ })
		).toBeTruthy();
	}
};

export const ConsultationHoursSettings: Story = {
	name: 'Settings — Sprechstunden dialog',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await canvas.findByRole('button', {
				name: 'Kalender-Einstellungen'
			})
		);
		await userEvent.click(
			within(await body().findByRole('menu')).getByRole('menuitem', {
				name: /Sprechstunden/
			})
		);
		const dialog = within(
			await body().findByTestId('calendar-consultation-hours-dialog')
		);
		// The design system's select, like "Bundesland" in the working hours.
		await expect(
			dialog.getByRole('combobox', { name: 'Dauer eines Termins' })
		).toHaveTextContent('60 Min.');
		await expect(
			dialog.getByRole('combobox', { name: 'Vorlaufzeit' })
		).toHaveTextContent('2 Tage');
		// Show the settings at the end of the dialog, as after scrolling down.
		dialog
			.getByRole('combobox', { name: 'Dauer eines Termins' })
			.scrollIntoView({ block: 'center' });
	}
};

export const ViewSettings: Story = {
	name: 'Settings — "Ansicht · Kalender" dialog',
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-kinds-button"]'
			)!
		);
		await body().findByText('Ansicht · Kalender');
		// "Als Knopf" off for phone: its button leaves the kind row.
		await expect(
			canvasElement.querySelector('[data-cy="calendar-filter-phone"]')
		).toBeTruthy();
		await userEvent.click(
			await body().findByRole('button', {
				name: 'Als Knopf wählen: Telefon'
			})
		);
		await userEvent.click(
			await body().findByRole('menuitemradio', { name: /^Aus/ })
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-filter-phone"]')
			).toBeNull()
		);
		// "Im Kalender" off for video: its entries leave the grid.
		const before = canvasElement.querySelectorAll(
			'.calendarView .calEntry'
		).length;
		await userEvent.click(
			await body().findByRole('checkbox', { name: 'Im Kalender: Video' })
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelectorAll('.calendarView .calEntry').length
			).toBeLessThan(before)
		);
	}
};

export const TeamCounsellingCentre: Story = {
	name: 'Team — Träger allows the counselling centre',
	args: { scope: 'AGENCY' },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await userEvent.click(
			await waitFor(() => {
				const el = canvasElement.querySelector<HTMLElement>(
					'[data-cy="calendar-person-kaya"]'
				);
				expect(el).toBeTruthy();
				return el!;
			})
		);
		// One colleague shown: the time grid names her on the band.
		await expect(
			(await canvas.findAllByText('A. Kaya belegt')).length
		).toBeGreaterThan(0);
		// Brandt works at another counselling centre: not offered.
		await userEvent.click(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-person-more"]'
			)!
		);
		const menu = within(await body().findByRole('menu'));
		await expect(menu.queryByText('J. Brandt')).toBeNull();
		// Without the Träger's switch colleagues' entries say only "Belegt".
		await expect(canvas.queryByText(/frohe_amsel/)).toBeNull();
	}
};

export const TeamTraeger: Story = {
	name: 'Team — Träger allows the whole Träger',
	args: { scope: 'TENANT' }
};

export const TeamPlatformWithUsernames: Story = {
	name: 'Team — platform, usernames switched on',
	args: { scope: 'PLATFORM', showUsernames: true, shownColleagues: ['kaya'] }
};

export const AdviceSeeker: Story = {
	name: 'Advice seeker — read only',
	args: { role: 'asker', withProposals: false },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await expect(await canvas.findByTestId('calendar-view')).toBeTruthy();
		await expect(
			canvas.queryByRole('button', { name: 'Neuer Eintrag' })
		).toBeNull();
		await expect(
			canvas.queryByRole('button', { name: 'Kalender-Einstellungen' })
		).toBeNull();
	}
};

export const NoWorkingHours: Story = {
	name: 'State — no working hours set',
	args: { workingHours: [] }
};

export const Empty: Story = {
	name: 'State — no appointments',
	args: { empty: true, initialView: 'list' }
};

export const Loading: Story = {
	name: 'State — loading',
	args: { state: 'loading' }
};

export const LoadFailed: Story = {
	name: 'State — load failed',
	args: { state: 'error' }
};

// --- Working hours on the grid: grips, holidays, day exceptions ---

const forgetEdgeChoice = () => {
	try {
		window.localStorage.removeItem(`oriso.calendar.edgeChoice.${ME}`);
	} catch {
		// Storage blocked: nothing remembered either.
	}
};

const gripOf = (cy: string) => findCy(`calendar-grip-${cy}`);

const showGripsAgain = () => {
	try {
		window.localStorage.removeItem(`oriso.calendar.grips.${ME}`);
	} catch {
		// Storage blocked: nothing remembered either.
	}
};

export const GripsSwitchedOff: Story = {
	name: 'Working hours — grips switched off in ⋮',
	beforeEach: () => {
		showGripsAgain();
		return showGripsAgain;
	},
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await gripOf('2026-11-17-start');
		await userEvent.click(
			canvas.getByRole('button', { name: 'Kalender-Einstellungen' })
		);
		const toggle = within(await body().findByRole('menu')).getByRole(
			'menuitemcheckbox',
			{ name: /Arbeitszeit und Pause ziehen/ }
		);
		await expect(toggle.getAttribute('aria-checked')).toBe('true');
		await userEvent.click(toggle);
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(canvasElement.querySelector('[data-grip]')).toBeNull()
		);
	}
};

export const Grips: Story = {
	name: 'Working hours — grips on the own calendar',
	beforeEach: forgetEdgeChoice,
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-view');
		// One grip at the start and one at the end of each working day.
		const start = await gripOf('2026-11-17-start');
		await expect(start.getAttribute('aria-label')).toMatch(
			/^Arbeitsbeginn am Di\., 17\.11\. verschieben, jetzt 08:00\./
		);
		await expect(await gripOf('2026-11-17-end')).toBeTruthy();
		// No grips on the free weekend.
		await expect(
			canvasElement.querySelector('[data-grip="2026-11-21-start"]')
		).toBeNull();
		// Dragging shows the new time in quarter hours.
		const end = await gripOf('2026-11-16-end');
		const box = end.getBoundingClientRect();
		const y = box.top + box.height / 2;
		fireEvent.pointerDown(end, {
			clientX: box.left + 4,
			clientY: y,
			button: 0,
			pointerId: 7,
			isPrimary: true
		});
		const column = end.closest<HTMLElement>('[role="cell"][data-date]')!;
		const hourPx = column.getBoundingClientRect().height / 14;
		fireEvent.pointerMove(end, {
			clientY: y + hourPx * 1.05,
			pointerId: 7
		});
		await findCy('calendar-grip-ghost');
		const ghost = cyEl('calendar-grip-ghost');
		await waitFor(() => expect(ghost.textContent).toBe('Ende 19:00'));
		fireEvent.pointerUp(end, {
			clientX: box.left + 4,
			clientY: y + hourPx * 1.05,
			pointerId: 7
		});
		const menu = within(await findCy('calendar-menu-edge'));
		await expect(menu.getByText('Arbeitsende 19:00')).toBeTruthy();
		await userEvent.keyboard('{Escape}');
	}
};

export const GripMenu: Story = {
	name: 'Working hours — grip moved, "Nur an diesem Tag" or "Immer"',
	beforeEach: forgetEdgeChoice,
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-view');
		const start = await gripOf('2026-11-17-start');
		start.focus();
		// The arrow keys move the grip by a quarter hour.
		await userEvent.keyboard('{ArrowUp}');
		const menu = within(await findCy('calendar-menu-edge'));
		await expect(menu.getByText('Arbeitsbeginn 07:45')).toBeTruthy();
		await expect(menu.getByText('statt 08:00 · Di., 17.11.')).toBeTruthy();
		await expect(
			menu.getByRole('menuitem', { name: /Nur an diesem Tag/ })
		).toBeTruthy();
		await expect(
			menu.getByRole('menuitem', { name: /Immer dienstags/ })
		).toBeTruthy();
		await expect(
			menu.getByRole('menuitemcheckbox', { name: /Auswahl merken/ })
		).not.toBeChecked();
	}
};

export const GripOnlyThisDay: Story = {
	name: 'Working hours — "Nur an diesem Tag" makes a day exception',
	beforeEach: forgetEdgeChoice,
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-view');
		(await gripOf('2026-11-17-start')).focus();
		await userEvent.keyboard('{ArrowDown}');
		const menu = within(await findCy('calendar-menu-edge'));
		await userEvent.click(
			menu.getByRole('menuitem', { name: /Nur an diesem Tag/ })
		);
		await expect(
			await body().findByText(
				'Arbeitsbeginn am Di., 17.11.: 08:15. Gilt nur für diesen Tag.'
			)
		).toBeTruthy();
		// The day keeps its own hours; its grips turn primary.
		await waitFor(async () =>
			expect(
				(await gripOf('2026-11-17-start')).classList.contains(
					'calendarGrip--exception'
				)
			).toBe(true)
		);
		await expect(
			(await gripOf('2026-11-18-start')).classList.contains(
				'calendarGrip--exception'
			)
		).toBe(false);
	}
};

export const GripRemembered: Story = {
	name: 'Working hours — "Immer" remembered, forgotten via ⋮',
	beforeEach: forgetEdgeChoice,
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		(await gripOf('2026-11-17-end')).focus();
		await userEvent.keyboard('{ArrowUp}');
		const menu = within(await findCy('calendar-menu-edge'));
		const remember = menu.getByRole('menuitemcheckbox', {
			name: /Auswahl merken/
		});
		await userEvent.click(remember);
		await expect(remember).toBeChecked();
		await userEvent.click(
			menu.getByRole('menuitem', { name: /Immer dienstags/ })
		);
		await expect(
			await body().findByText(
				'Arbeitsende dienstags: 17:45. Gilt ab jetzt jede Woche.'
			)
		).toBeTruthy();
		// Next time no question: the remembered choice applies at once.
		await waitFor(() =>
			expect(
				document.querySelector('[data-cy="calendar-menu-edge"]')
			).toBeNull()
		);
		(await gripOf('2026-11-18-end')).focus();
		await userEvent.keyboard('{ArrowUp}');
		await expect(
			await body().findByText(
				'Arbeitsende mittwochs: 17:45. Gilt ab jetzt jede Woche.'
			)
		).toBeTruthy();
		await expect(
			document.querySelector('[data-cy="calendar-menu-edge"]')
		).toBeNull();
		await userEvent.click(
			await canvas.findByRole('button', {
				name: 'Kalender-Einstellungen'
			})
		);
		const settings = within(await body().findByRole('menu'));
		await userEvent.click(
			settings.getByRole('menuitem', {
				name: /Gemerkte Auswahl vergessen/
			})
		);
		await expect(
			await body().findByText(
				'Beim Ziehen der Arbeitszeit wird wieder gefragt.'
			)
		).toBeTruthy();
	}
};

export const HolidayWorkWeek: Story = {
	name: 'Working hours — public holiday in the work week (Sachsen)',
	args: { holidayRegion: 'SN' },
	play: async ({ canvasElement }) => {
		const canvas = canvasOf(canvasElement);
		await canvas.findByTestId('calendar-view');
		// Buß- und Bettag: one label in the all-day row, the day is off.
		await expect(
			await canvas.findByText('Feiertag: Buß- und Bettag')
		).toBeTruthy();
		await expect(
			canvas.getAllByText('Feiertag: Buß- und Bettag')
		).toHaveLength(1);
		await expect(
			canvasElement.querySelector('[data-grip="2026-11-18-start"]')
		).toBeNull();
		await expect(await gripOf('2026-11-19-start')).toBeTruthy();
	}
};

export const DayException: Story = {
	name: 'Working hours — one day with its own hours',
	args: {
		dayExceptions: { '2026-11-19': [{ start: '10:00', end: '15:00' }] }
	},
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-view');
		const start = await gripOf('2026-11-19-start');
		await expect(start.classList).toContain('calendarGrip--exception');
		await expect(start.getAttribute('title')).toBe(
			'Arbeitsbeginn 10:00 (nur dieser Tag) · ziehen zum Ändern'
		);
		await expect(
			(await gripOf('2026-11-19-end')).getAttribute('aria-label')
		).toContain('jetzt 15:00');
	}
};

export const SplitGrips: Story = {
	name: 'Working hours — grips in the own column side by side',
	beforeEach: forgetEdgeChoice,
	args: { initialView: 'split', shownColleagues: ['kaya'] },
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-split-view');
		const own = canvasElement.querySelector<HTMLElement>(
			'.calendarSplit__column--own'
		)!;
		// Start and end, and both ends of the pause (12:00–13:00).
		await waitFor(() =>
			expect(own.querySelectorAll('.calendarGrip').length).toBe(4)
		);
		await expect(
			own.querySelectorAll(
				'.calendarGrip--pauseStart, .calendarGrip--pauseEnd'
			).length
		).toBe(2);
		// Colleagues' columns carry none.
		await expect(
			canvasElement.querySelectorAll('.calendarGrip').length
		).toBe(4);
	}
};

export const PauseLabel: Story = {
	name: 'Working hours — "Pause" centred between its grips',
	play: async ({ canvasElement }) => {
		await canvasOf(canvasElement).findByTestId('calendar-view');
		const pill = await waitFor(() => {
			const el = canvasElement.querySelector<HTMLElement>(
				'.calendarView__breakPill'
			);
			expect(el).toBeTruthy();
			return el!;
		});
		const band = pill.closest<HTMLElement>(
			'.calendarView__offHours--break'
		)!;
		const a = pill.getBoundingClientRect();
		const b = band.getBoundingClientRect();
		// The pill's middle is the band's middle (Frank *7.3).
		await expect(
			Math.abs(a.top + a.height / 2 - (b.top + b.height / 2))
		).toBeLessThan(2);
		await expect(
			Math.abs(a.left + a.width / 2 - (b.left + b.width / 2))
		).toBeLessThan(2);
	}
};

// --- Single pieces ---

export const WorkingHoursPiece: StoryObj = {
	name: 'Piece — working hours dialog',
	render: () => (
		<WorkingHoursDialog
			open
			hours={STORY_WORKING_HOURS}
			holidayRegion="NW"
			now={STORY_NOW}
			onSave={() => undefined}
			onClose={() => undefined}
		/>
	),
	play: async () => {
		const dialog = within(
			await body().findByTestId('calendar-working-hours-dialog')
		);
		// Seven days and the public holidays; each day has its own pause.
		await expect(dialog.getAllByRole('switch')).toHaveLength(8);
		const saturday = document.querySelector<HTMLElement>(
			'[data-cy="calendar-hours-6"] input[role="switch"]'
		)!;
		await expect((saturday as HTMLInputElement).checked).toBe(false);
		// Stored as two windows a day, read back as one day and its pause.
		await expect(
			document.querySelectorAll<HTMLInputElement>(
				'[data-cy="calendar-hours-1"] input[type="time"]'
			)[1].value
		).toBe('18:00');
		await expect(
			dialog.getByRole('checkbox', { name: 'Montag: Pause' })
		).toBeChecked();
		await expect(
			dialog.getByRole('checkbox', { name: 'Samstag: Pause' })
		).toBeDisabled();
		await expect(
			dialog.getByRole('switch', { name: 'Feiertage frei' })
		).toBeChecked();
		const region = dialog.getByRole('combobox', { name: 'Bundesland' });
		await expect(region).toHaveTextContent('Nordrhein-Westfalen');
		await expect(
			dialog.getByText(
				'Nächster Feiertag: 1. Weihnachtstag, Fr., 25.12.2026'
			)
		).toBeTruthy();
		await userEvent.click(region);
		await userEvent.click(
			await within(document.body).findByRole('option', {
				name: 'Sachsen'
			})
		);
		await expect(
			dialog.getByText(
				'Nächster Feiertag: Buß- und Bettag, Mi., 18.11.2026'
			)
		).toBeTruthy();
	}
};

export const RepeatingBlocker: StoryObj = {
	name: 'Piece — Sperrzeit every Monday',
	render: () => (
		<BlockerDialog
			open
			slot={{
				start: new Date(2026, 10, 16, 13, 0),
				end: new Date(2026, 10, 16, 17, 0)
			}}
			entries={OWN_ENTRIES}
			ownerId={ME}
			now={STORY_NOW}
			onSave={() => undefined}
			onClose={() => undefined}
		/>
	),
	play: async () => {
		const dialog = within(
			await body().findByTestId('calendar-blocker-dialog')
		);
		await expect(dialog.getByRole('status').textContent).toContain(
			'1 Sperrzeit'
		);
		await userEvent.click(
			document.querySelector<HTMLElement>(
				'[data-cy="calendar-weekday-1"]'
			)!
		);
		await waitFor(() =>
			expect(dialog.getByRole('status').textContent).toMatch(
				/[2-9] Sperrzeiten/
			)
		);
	}
};

/**
 * FE#2597 *34 (Frank, 30 Nov): a list row is a white card with a thin
 * accent bar instead of the pink block. It names the time and carries
 * "Zum Chat" as its own button; the row itself still opens the entry.
 */
export const ListRowsTimeAndChat: Story = {
	name: 'List — white rows with time and "Zum Chat" (#2597 *34)',
	args: { initialView: 'list' },
	play: async ({ canvasElement }) => {
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow.calEntry--appointment:not(.calEntry--k-group):not(.calEntry--soon)'
			);
			if (!found) throw new Error('no appointment row yet');
			return found;
		});
		await expect(getComputedStyle(row).backgroundColor).toBe(
			'rgb(255, 255, 255)'
		);
		const inRow = within(row);
		await expect(
			inRow.getByText(/^\d{2}:\d{2}–\d{2}:\d{2}$/)
		).toBeVisible();
		const chat = inRow.getByRole('button', { name: /^Zum Chat mit / });
		await userEvent.click(chat);
		/* The button opens the chat, not the entry menu. */
		await expect(within(document.body).queryByRole('menu')).toBeNull();
		/* The rest of the row opens the Termin-Info, by pointer or Enter. */
		const open = row.querySelector<HTMLElement>('.calEntry__listOpen')!;
		open.focus();
		await userEvent.keyboard('{Enter}');
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole('heading', {
					name: 'Termin-Info'
				})
			).toBeVisible()
		);
	}
};

/**
 * FE#2597 *34 (Frank, 30 Nov): a click on a list row opens the Termin-Info,
 * which looks like the chat settings: back arrow, who and when, the facts
 * as icon rows, "Link kopieren" for a Direkteinladung, then the actions.
 * "Zurück" returns to the row.
 */
export const ListRowOpensInfo: Story = {
	name: 'List — a row opens the Termin-Info (#2597 *34)',
	args: {
		initialView: 'list',
		invitationOf: (entry) =>
			entry.type === 'appointment' && entry.kind === 'video'
				? {
						url: 'https://app.oriso.org/einladung/3f9a2c',
						topic: 'Schulden und Finanzen'
					}
				: undefined
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow.calEntry--k-video'
			);
			if (!found) throw new Error('no video row yet');
			return found;
		});
		const open = row.querySelector<HTMLElement>('.calEntry__listOpen')!;
		await userEvent.click(open);
		const title = await canvas.findByRole('heading', {
			name: 'Termin-Info'
		});
		await waitFor(() => expect(title).toHaveFocus());
		const info = within(
			canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-entry-info"]'
			)!
		);
		await expect(info.getByText('Schulden und Finanzen')).toBeVisible();
		await expect(info.getByText('Dauer')).toBeVisible();
		await expect(
			info.getByRole('button', { name: 'Zum Chat' })
		).toBeVisible();
		await userEvent.click(
			info.getByRole('button', { name: 'Link kopieren' })
		);
		await expect(
			info.getByRole('button', { name: 'Link kopiert' })
		).toBeVisible();
		/* The list underneath is out of reach while the info is open. */
		await expect(
			canvasElement.querySelector('.calendarStage__under')
		).toHaveAttribute('inert');
		await userEvent.click(
			info.getByRole('button', { name: 'Zurück zur Liste' })
		);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-entry-info"]')
			).toBeNull()
		);
		await waitFor(() => expect(open).toHaveFocus());
	}
};

/** Review on #2624: in fullscreen, Escape closes the Termin-Info first. */
export const InfoEscapeKeepsFullscreen: Story = {
	name: 'List — Escape closes the Termin-Info, then fullscreen (#2597 *34)',
	args: { initialView: 'list', fullscreen: true },
	play: async ({ canvasElement }) => {
		const page = () =>
			canvasElement.querySelector('.calendarPage--fullscreen');
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow .calEntry__listOpen'
			);
			if (!found) throw new Error('no list row yet');
			return found;
		});
		await expect(page()).not.toBeNull();
		await userEvent.click(row);
		await findCy('calendar-entry-info');
		await userEvent.keyboard('{Escape}');
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-cy="calendar-entry-info"]')
			).toBeNull()
		);
		await expect(page()).not.toBeNull();
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(page()).toBeNull());
	}
};

/**
 * FE#2597 *34 part 3 (Frank, 30 Nov: "Eigene Spalte daneben"): with
 * colleagues shown, the list keeps one's own dates in its own column and
 * gives each colleague a column of their own beside it, the same days with
 * times. A colleague's row opens the Termin-Info as well.
 */
export const ListColleagueColumns: Story = {
	name: 'List — a column per colleague shown (#2597 *34)',
	args: { initialView: 'list', shownColleagues: ['kaya', 'demir'] },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const kaya = within(
			await canvas.findByRole('region', { name: 'Termine von A. Kaya' })
		);
		await canvas.findByRole('region', { name: 'Termine von Ich' });
		await canvas.findByRole('region', { name: /^Termine von E\. Demir/ });
		/* Kaya's dates are in her column only, not mixed into one's own. */
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'[data-cy="calendar-list-column-entry-k1"]'
			);
			if (!found) throw new Error('no colleague row yet');
			return found;
		});
		await expect(kaya.getByText('11:00–12:00')).toBeVisible();
		await expect(
			canvasElement.querySelector('.calEntry[data-entry-id="k1"]')
		).toBeNull();
		await userEvent.click(row);
		const info = await canvas.findByRole('heading', {
			name: 'Termin-Info'
		});
		await waitFor(() => expect(info).toHaveFocus());
		await userEvent.click(
			canvas.getByRole('button', { name: 'Zurück zur Liste' })
		);
		await waitFor(() => expect(row).toHaveFocus());
	}
};

/**
 * #2744 checkpoint 2: four minutes before 10:00 the next appointment is
 * filled (no ring around time and name) and its badge counts down,
 * "in 4 Min.". The badge opens the alarm menu: one soft tone a minute
 * before and one 15 seconds before the start. Tones only (Frank, 9–10 Dec
 * 2026): no spoken countdown, no ticking.
 */
export const ListSoonCountdown: Story = {
	name: 'List — next appointment counts down, alarm menu (#2744)',
	args: { initialView: 'list', now: new Date(2026, 10, 16, 9, 56) },
	play: async ({ canvasElement }) => {
		const badge = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow [data-cy="calendar-soon"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await expect(badge.textContent).toMatch(/in 4 Min\.|in 4 min/);
		await expect(badge.closest('.calEntry--soon')).not.toBeNull();
		await userEvent.click(badge);
		await findCy('calendar-soon-alarm-beep');
		await expect(cyEl('calendar-soon-alarm-voice')).toBeFalsy();
		// The badge does not open the appointment, even after the
		// double-click wait.
		await new Promise((resolve) => setTimeout(resolve, 600));
		await expect(
			document.querySelector('[data-cy="calendar-entry-info"]')
		).toBeNull();
	}
};

export const ListSoonCountdownPhone: Story = {
	name: 'List — countdown and alarm menu, phone 390 px (#2744)',
	args: {
		initialView: 'list',
		compact: true,
		now: new Date(2026, 10, 16, 9, 56)
	},
	globals: phone390Globals,
	play: async ({ canvasElement }) => {
		const badge = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow [data-cy="calendar-soon"]'
			);
			expect(found).not.toBeNull();
			return found!;
		});
		await userEvent.click(badge);
		await findCy('calendar-soon-alarm-beep');
	}
};

/**
 * #2733 (product owner, 2 Dec 2026): one's own appointment opens as the
 * "Neuer Eintrag" dialog, filled in — month, Beginn/Ende, Art — instead of
 * the Termin-Info page. Switching the Art to "Vor Ort" and saving changes the
 * appointment; "Zum Chat", "Link kopieren" and "Absagen" sit under the form.
 */
export const ListRowOpensEditDialog: Story = {
	name: 'List — own appointment opens the edit dialog (#2733)',
	args: {
		initialView: 'list',
		editInDialog: true,
		invitationOf: ListRowOpensInfo.args?.invitationOf
	},
	play: async ({ canvasElement }) => {
		const row = await waitFor(() => {
			const found = canvasElement.querySelector<HTMLElement>(
				'.calEntry--listRow.calEntry--k-video'
			);
			if (!found) throw new Error('no video row yet');
			return found;
		});
		await userEvent.click(
			row.querySelector<HTMLElement>('.calEntry__listOpen')!
		);
		const page = within(canvasElement.ownerDocument.body);
		const heading = await page.findByRole('heading', {
			name: 'Termin bearbeiten'
		});
		await waitFor(() => expect(heading).toBeVisible());
		await expect(
			canvasElement.querySelector('[data-cy="calendar-entry-info"]')
		).toBeNull();
		await userEvent.click(
			canvasElement.ownerDocument.querySelector<HTMLElement>(
				'[data-cy="calendar-dialog-kind-onsite"]'
			)!
		);
	}
};

/** The same on a phone: the dialog fills the screen. */
export const ListRowOpensEditDialogPhone: Story = {
	...ListRowOpensEditDialog,
	name: 'List — own appointment opens the edit dialog, phone (#2733)',
	globals: phone390Globals
};
