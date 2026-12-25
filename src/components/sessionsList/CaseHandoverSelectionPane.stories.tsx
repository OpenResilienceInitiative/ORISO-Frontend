import * as React from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { buildExtendedSession } from '../../globalState';
import type { ListItemInterface } from '../../globalState/interfaces';
import type { CaseHandoverStatusValue } from '../../api/apiCaseHandover';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession,
	seedMatrixRoom
} from '../sessionsListItem/__storybook__/runtimeSessionCard';
import type { CandidateRowStatus } from './caseHandoverRowStatuses';
import {
	CaseHandoverPersonKind,
	idsOfSamePerson
} from './caseHandoverSelectAll';
import { AppointmentSplitButton } from './timeline/AppointmentSplitButton';
import { expectOrdinarySessionCards } from '../../../.storybook/sessionCardContract';
import type { FutureEntry } from './timeline/timelineModel';
import { CaseHandoverCurtainView } from '../session/CaseHandoverCurtain';
import { CaseHandoverSearchHelp } from './CaseHandoverSearchHelp';
import { curtainReasons } from '../session/__storybook__/CurtainPlayground';
import {
	CASE_HANDOVER_BULK_FIGMA_URL,
	ORISO_M3_FIGMA_URL
} from '../storybookDesignLinks';
import '../session/caseHandoverCurtain.styles.scss';
import './sessionsList.styles.scss';

/**
 * FE#2040 / ADR-024: the handover search lists the cases unselected; selecting
 * one loads "Please select a reason" into the existing right pane (the same
 * `CaseHandoverCurtainView` the single case uses). Every card is the real
 * `SessionListItemComponent` in batch mode, wired the way `SessionsList` wires
 * a search hit (Frank, 2026-09-21: no hand-drawn stand-in rows).
 */

const VIEWER_ID = 'consultant-storybook';
const MARGE = { id: 'consultant-marge', name: 'Marge Simpson' };
const HOMER = { id: 'consultant-homer', name: 'Homer Simpson' };

type DemoCase = {
	id: number;
	asker: string;
	counsellor: typeof MARGE;
	status: Extract<CaseHandoverStatusValue, 'NOT_REQUESTED' | 'PENDING'>;
	/** Granted: the card reads its current status from the server. */
	granted?: true;
	appointment?: FutureEntry;
};

/** A booked appointment: in the search it is an outlined button in the message line. */
const appointment: FutureEntry = {
	key: 'booking-7002',
	kind: 'one-to-one',
	sessionId: 7002,
	title: 'carlotta-bingen',
	topic: 'Schulden',
	start: new Date('2026-12-08T10:00:00'),
	end: new Date('2026-12-08T11:00:00'),
	modality: 'chat',
	canDuplicate: false,
	canModerate: true
};

/** Search "Carlotta": cases of two counsellors; one asker has two cases. */
const cases: DemoCase[] = [
	{
		id: 7001,
		asker: 'carlotta-mainz',
		counsellor: MARGE,
		status: 'NOT_REQUESTED'
	},
	{
		id: 7002,
		asker: 'carlotta-bingen',
		counsellor: MARGE,
		status: 'NOT_REQUESTED',
		appointment
	},
	{
		id: 7003,
		asker: 'carlotta-mainz',
		counsellor: HOMER,
		status: 'NOT_REQUESTED'
	},
	{
		id: 7004,
		asker: 'carlotta-worms',
		counsellor: MARGE,
		status: 'PENDING'
	},
	{
		id: 7005,
		asker: 'carlotta-alzey',
		counsellor: MARGE,
		status: 'NOT_REQUESTED'
	},
	{
		id: 7006,
		asker: 'carlotta-speyer',
		counsellor: MARGE,
		status: 'NOT_REQUESTED',
		granted: true
	}
];
const GRANTED_ID = 7006;
/** What `SessionsList` passes as the next appointment's label. */
const APPOINTMENT_LABEL = 'Nächster Termin: Di 8. Dez 10:00';

/** The list DTO of a found case: a colleague's session, no message content. */
const listItemOf = (demoCase: DemoCase): ListItemInterface => ({
	...runtimeSession,
	user: {
		...runtimeSession.user,
		username: demoCase.asker,
		displayName: demoCase.asker
	},
	consultant: {
		...runtimeSession.consultant,
		consultantId: demoCase.counsellor.id,
		id: demoCase.counsellor.id,
		username: demoCase.counsellor.id,
		displayName: demoCase.counsellor.name
	},
	session: {
		...runtimeSession.session,
		id: demoCase.id,
		matrixRoomId: `storybook-handover-room-${demoCase.id}`,
		askerMatrixUserId: `asker-${demoCase.id}`,
		lastMessage: demoCase.granted ? 'Danke, bis Dienstag.' : '',
		messagesRead: true
	}
});

/**
 * What the authorized search endpoint reports for a locked case
 * (`useCaseHandoverRowStatuses`). A granted case has none: the card reads
 * `GET …/sessions/{id}/case-handover`, answered in `beforeEach`.
 */
const rowStatusOf = (demoCase: DemoCase): CandidateRowStatus =>
	demoCase.granted
		? { invalidatedAt: 0 }
		: {
				invalidatedAt: 0,
				lockedStatus: {
					status: demoCase.status,
					canViewContent: false,
					hasRequest: demoCase.status === 'PENDING'
				}
			};

const listItems = cases.map(listItemOf);

/** Long names, to prove every line ends in an ellipsis next to the marks. */
const LONG_NAMES: ListItemInterface[] = listItems.map((item) => ({
	...item,
	user: {
		...item.user,
		username: `${item.user.username}-rheinland-pfalz-nord`,
		displayName: `${item.user.username}-rheinland-pfalz-nord`
	},
	consultant: {
		...item.consultant,
		displayName: `${item.consultant?.displayName} von der Beratungsstelle Mainz-Bingen`
	}
}));
// #3061: two different owners, neither with a name the viewer may see.
const withheldOwners = listItems.map((item, index): ListItemInterface => {
	const id =
		cases[index].counsellor === MARGE
			? '00000000-0000-4000-8000-000000000001'
			: '00000000-0000-4000-8000-000000000002';
	return {
		...item,
		consultant: {
			consultantId: id,
			id,
			username: '',
			absent: false,
			absenceMessage: ''
		}
	};
});

type BoardProps = {
	initialSelected?: number[];
	/** The role the search was about (default: the advice seeker). */
	matchedRole?: CaseHandoverPersonKind;
	longNames?: boolean;
	withheldNames?: boolean;
	initialReasonCode?: string;
	listWidth?: number;
	/** Further cases with a booked appointment (7002 always has one). */
	appointmentOn?: number[];
	/** The appointment button's main part: opens the room. */
	onOpenAppointment: (sessionId: number) => void;
	/** "Anfrage zurückziehen" on the pending card. */
	onWithdraw: (sessionId: number) => Promise<void>;
};

const SelectionBoard = ({
	initialSelected = [],
	initialReasonCode = '',
	listWidth = 400,
	appointmentOn = [],
	matchedRole,
	longNames = false,
	withheldNames = false,
	onOpenAppointment,
	onWithdraw
}: BoardProps) => {
	seedMatrixRoom(0);
	const rows = withheldNames
		? withheldOwners
		: longNames
			? LONG_NAMES
			: listItems;
	const [selected, setSelected] = useState<number[]>(initialSelected);
	const [reasonCode, setReasonCode] = useState(initialReasonCode);
	const [explanation, setExplanation] = useState('');
	// As in `SessionsList`: cards report whether they can be selected, so
	// "Alle Fälle von …" leaves granted and pending cases out.
	const selectableIds = useRef<Set<number>>(new Set());
	const handleSelectable = useCallback((id: number, selectable: boolean) => {
		if (selectable) selectableIds.current.add(id);
		else selectableIds.current.delete(id);
	}, []);
	const handleSelect = useCallback(
		(id: number) =>
			setSelected((ids) =>
				ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
			),
		[]
	);
	const selectAllOf = (index: number, kind: CaseHandoverPersonKind) => {
		const extendedSessions = rows.map((item) =>
			buildExtendedSession(item, '')
		);
		const ids = idsOfSamePerson(
			extendedSessions,
			extendedSessions[index],
			kind,
			selectableIds.current
		);
		setSelected((current) => [
			...current,
			...ids.filter((x) => !current.includes(x))
		]);
	};
	const appointmentOf = (demoCase: DemoCase): FutureEntry | undefined =>
		demoCase.appointment ??
		(appointmentOn.includes(demoCase.id)
			? {
					...appointment,
					key: `booking-${demoCase.id}`,
					sessionId: demoCase.id,
					title: demoCase.asker
				}
			: undefined);
	const appointmentActionOf = useMemo(
		() => (entry: FutureEntry | undefined, demoCase: DemoCase) =>
			entry
				? ({
						openRoom,
						active,
						quiet
					}: {
						openRoom: () => void;
						active: boolean;
						quiet?: boolean;
					}) => (
						<AppointmentSplitButton
							entry={entry}
							role="counsellor"
							active={active}
							fullWidth
							onOpen={() => {
								onOpenAppointment(demoCase.id);
								openRoom();
							}}
							quiet={quiet}
						/>
					)
				: undefined,
		[onOpenAppointment]
	);

	return (
		<RuntimeSessionProviders sessions={rows} viewerId={VIEWER_ID}>
			<div
				style={{
					display: 'flex',
					gap: 16,
					height: '100vh',
					padding: 16,
					boxSizing: 'border-box',
					background: 'var(--m3-surface-container, #eae7e8)'
				}}
			>
				<div
					className="sessionsList__scrollContainer"
					style={{
						// The list class grows in a flex row; the board fixes its width.
						flex: `0 0 ${listWidth}px`,
						width: listWidth,
						overflowY: 'auto'
					}}
					aria-label="Suchergebnis „Carlotta“"
					role="list"
				>
					{cases.map((demoCase, index) => (
						// The card itself is the list item.
						<div
							key={demoCase.id}
							data-testid={`case-${demoCase.id}`}
						>
							<RuntimeSessionCard
								session={rows[index]}
								caseHandoverMatchedRole={matchedRole}
								index={index}
								grouped
								isGroupStart={index === 0}
								isGroupEnd={index === cases.length - 1}
								caseHandoverRowStatus={rowStatusOf(demoCase)}
								caseHandoverBatchMode
								caseHandoverSelected={selected.includes(
									demoCase.id
								)}
								onCaseHandoverSelect={handleSelect}
								onCaseHandoverSelectable={handleSelectable}
								onCaseHandoverSelectAllOf={(kind) =>
									selectAllOf(index, kind)
								}
								onCaseHandoverClearSelection={() =>
									setSelected([])
								}
								onCaseHandoverWithdraw={onWithdraw}
								upcomingAppointment={
									appointmentOf(demoCase)
										? APPOINTMENT_LABEL
										: undefined
								}
								upcomingAppointmentModality={
									appointmentOf(demoCase)?.modality
								}
								appointmentAction={appointmentActionOf(
									appointmentOf(demoCase),
									demoCase
								)}
							/>
						</div>
					))}
				</div>
				{listWidth >= 400 && (
					<div
						// As `.contentWrapper__detail`: no fill of its own, the
						// page shows through (Frank, 2 Dec 2026: no white frame).
						style={{
							flex: 1,
							display: 'flex',
							minWidth: 0
						}}
						data-testid="right-pane"
					>
						{selected.length === 0 && (
							<CaseHandoverSearchHelp userId={VIEWER_ID} />
						)}
						{selected.length > 0 && (
							<section
								className="sessionsList__caseHandoverPane"
								aria-label="Mehrfach-Zugriffsanfrage"
							>
								<CaseHandoverCurtainView
									step="reason"
									reasons={curtainReasons}
									reasonCode={reasonCode}
									explanation={explanation}
									onStart={() => undefined}
									onBack={() => undefined}
									onNext={() => undefined}
									onSubmit={() => undefined}
									onReasonSelect={setReasonCode}
									onExplanationChange={setExplanation}
									selectionCount={selected.length}
									onClearSelection={() => setSelected([])}
								/>
							</section>
						)}
					</div>
				)}
			</div>
		</RuntimeSessionProviders>
	);
};

/** The granted case's current status, as UserService answers it. */
const answerGrantedStatus = () => {
	const previous = globalThis.fetch;
	globalThis.fetch = async (input, init) => {
		const url = new URL(
			typeof input === 'string'
				? input
				: input instanceof URL
					? input.href
					: input.url,
			window.location.origin
		);
		if (
			url.pathname ===
			`/service/users/sessions/${GRANTED_ID}/case-handover`
		) {
			return new Response(
				JSON.stringify({
					sessionId: GRANTED_ID,
					status: 'GRANTED',
					canViewContent: true,
					requestId: 901
				}),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' }
				}
			);
		}
		return previous(input, init);
	};
	return () => {
		globalThis.fetch = previous;
	};
};

const meta = {
	title: 'Organisms/CaseHandover/Selection in the right pane',
	component: SelectionBoard,
	tags: ['autodocs'],
	args: {
		onOpenAppointment: fn(),
		onWithdraw: fn(async () => undefined)
	},
	beforeEach: answerGrantedStatus,
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/sessions/consultant/sessionView' },
		design: [
			{
				type: 'figma',
				name: 'CARX Case Handover — Section 05 states board',
				url: CASE_HANDOVER_BULK_FIGMA_URL
			},
			{
				type: 'figma',
				name: 'Design System M3 ORISO',
				url: ORISO_M3_FIGMA_URL
			}
		],
		docs: {
			description: {
				component:
					'FE#2040 / ADR-024: every search hit is the real session card (`SessionListItemComponent`, batch mode). A case that can be handed over gets the select split button in a row below its text; the message line never shows content, only the hidden-preview text or the next appointment as an outlined split button. Selecting a case loads **Please select a reason** into the right pane. Pending and granted cases are the same split button with their own menu.'
			}
		}
	}
} satisfies Meta<typeof SelectionBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Frank (2 Dec 2026): a locked found case says who is who — "Ratsuchende:r",
 * then "Berater:in: ‹Name›", each on one line ending in an ellipsis inside the
 * card; the searched role stands out (darker and bolder); the hint follows
 * unless an appointment takes the Mail row.
 */
const expectWhoIsWho = async (
	card: HTMLElement,
	{
		counsellor,
		matched = 'asker',
		hint
	}: { counsellor: string; matched?: CaseHandoverPersonKind; hint: boolean }
) => {
	const block = card.querySelector<HTMLElement>(
		'[data-cy="case-handover-who-is-who"]'
	)!;
	await expect(block).toBeVisible();
	const asker = block.querySelector<HTMLElement>('[data-role="asker"]')!;
	const counsellorLine = block.querySelector<HTMLElement>(
		'[data-role="counsellor"]'
	)!;
	await expect(asker.textContent).toBe('Ratsuchende:r');
	await expect(counsellorLine.textContent).toBe(`Berater:in: ${counsellor}`);
	const [strong, quiet] =
		matched === 'asker' ? [asker, counsellorLine] : [counsellorLine, asker];
	await expect(strong.dataset.matched).toBe('true');
	await expect(quiet.dataset.matched).toBeUndefined();
	await expect(Number(getComputedStyle(strong).fontWeight)).toBeGreaterThan(
		Number(getComputedStyle(quiet).fontWeight)
	);
	await expect(getComputedStyle(strong).color).not.toBe(
		getComputedStyle(quiet).color
	);
	const cardBox = card
		.querySelector<HTMLElement>('.sessionCard')!
		.getBoundingClientRect();
	const lines = Array.from(
		block.querySelectorAll<HTMLElement>('.sessionsListItem__whoIsWhoLine')
	);
	for (const line of lines) {
		const box = line.getBoundingClientRect();
		await expect(box.height).toBeLessThan(24);
		await expect(box.right).toBeLessThanOrEqual(cardBox.right);
		await expect(getComputedStyle(line).textOverflow).toBe('ellipsis');
	}
	await expect(asker.getBoundingClientRect().bottom).toBeLessThanOrEqual(
		counsellorLine.getBoundingClientRect().top + 0.5
	);
	await expect(block.textContent?.includes(HIDDEN_HINT)).toBe(hint);
};

const HIDDEN_HINT =
	'Informationen bleiben verborgen, bis die Anfrage freigegeben ist';

/**
 * Pending and granted use the split button's own tonal variant: both
 * segments the same colour, nothing painted over the main segment.
 */
const expectTonalStatus = async (row: HTMLElement) => {
	const split = row.querySelector<HTMLElement>('.splitButton')!;
	await expect(split.classList).toContain('splitButton--tonal');
	const [main, chevron] = Array.from(
		split.querySelectorAll<HTMLElement>('.splitButton__segment')
	);
	await expect(getComputedStyle(main).backgroundColor).toBe(
		getComputedStyle(chevron).backgroundColor
	);
	await expect(getComputedStyle(main).opacity).toBe('1');
};
const MENU_LABEL = 'Optionen zur Fallübergabe';

const cardOf = (canvasElement: HTMLElement, id: number) =>
	within(canvasElement).getByTestId(`case-${id}`);

const checkboxOf = (canvasElement: HTMLElement, id: number) =>
	within(cardOf(canvasElement, id)).queryByRole(
		'checkbox'
	) as HTMLInputElement | null;

/**
 * The real cards mount, read their handover status and scale in; finish the
 * entrance so visibility and geometry are read on the settled cards.
 */
const waitForSelectRows = async (canvasElement: HTMLElement) => {
	await waitFor(() =>
		expect(
			canvasElement.querySelectorAll(
				'[data-cy="session-card-handover-select-row"]'
			).length
		).toBe(cases.length)
	);
	canvasElement
		.querySelectorAll<HTMLElement>('.sessionsListItem')
		.forEach((card) =>
			card.getAnimations().forEach((animation) => animation.finish())
		);
};

/**
 * Drawn, not only in the DOM: the element lies inside the card's clamped
 * text box (`overflow: hidden`), so `toBeVisible` alone would not catch it
 * being cut off.
 */
/**
 * Frank (2 Dec 2026): a found case's appointment sits in the Mail row, level
 * with Mail and left of it, below the name.
 */
const expectInMailRow = async (card: HTMLElement, split: HTMLElement) => {
	const box = split.getBoundingClientRect();
	const mail = card
		.querySelector<HTMLElement>('.sessionCard__trailing')!
		.getBoundingClientRect();
	const name = card
		.querySelector<HTMLElement>('.sessionCard__name')!
		.getBoundingClientRect();
	const middle = (rect: DOMRect) => rect.top + rect.height / 2;
	await expect(box.height).toBeGreaterThan(0);
	await expect(Math.abs(middle(box) - middle(mail))).toBeLessThan(4);
	await expect(box.right).toBeLessThanOrEqual(mail.left);
	await expect(box.top).toBeGreaterThanOrEqual(name.bottom);
};

/**
 * FE#2716 (Frank, 2 Dec 2026): the appointment in the Mail row starts at the
 * card's left content edge, level with "Fall auswählen" below, so the date
 * has room; stacked on the select row, the two rows sit at half the usual
 * gap. The usual gap is the one between Mail's row and the select row on a
 * case without an appointment (7001); rows are measured, as the CSS spaces
 * them (the 24 px mark row, the select button).
 */
const expectAppointmentRowAtCardEdge = async (
	canvasElement: HTMLElement,
	id = 7002
) => {
	const stacked = cardOf(canvasElement, id);
	const plain = cardOf(canvasElement, 7001);
	const appointment = stacked
		.querySelector<HTMLElement>(
			'[data-cy="session-card-preview-appointment"] .splitButton'
		)!
		.getBoundingClientRect();
	const selectOf = (card: HTMLElement) =>
		card
			.querySelector<HTMLElement>(
				'[data-cy="session-card-handover-select-row"] .splitButton'
			)!
			.getBoundingClientRect();
	const select = selectOf(stacked);
	// (a) Same left edge as the select button below (and the avatar).
	await expect(Math.abs(appointment.left - select.left)).toBeLessThanOrEqual(
		1
	);
	// (b) Half the usual gap between the Mail row and the select row.
	const actionRow = stacked
		.querySelector<HTMLElement>('.sessionCard__action')!
		.getBoundingClientRect();
	const mailRow = plain
		.querySelector<HTMLElement>('.sessionCard__trailing')!
		.getBoundingClientRect();
	const usualGap = selectOf(plain).top - mailRow.bottom;
	const stackedGap = select.top - actionRow.bottom;
	await expect(usualGap).toBeGreaterThan(0);
	await expect(Math.abs(stackedGap - usualGap / 2)).toBeLessThanOrEqual(1);
	// Still apart: the buttons themselves do not touch.
	await expect(select.top).toBeGreaterThan(appointment.bottom);
};

const openMenuOf = async (
	canvasElement: HTMLElement,
	id: number,
	userEvent: { click: (element: Element) => Promise<void> }
) => {
	await userEvent.click(
		within(cardOf(canvasElement, id)).getByRole('button', {
			name: MENU_LABEL
		})
	);
	return within(canvasElement.ownerDocument.body).findByRole('menu', {
		name: MENU_LABEL
	});
};

/**
 * Search "Carlotta": all cases unselected; the right pane explains the step
 * (#2716, see the "Help …" stories). Each card is the real one: Mail icon,
 * avatar, name, and a message line that says the content stays hidden.
 */
export const SearchResultUnselected: Story = {
	play: async ({ canvas, canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expect(
			canvas.queryByRole('region', { name: 'Mehrfach-Zugriffsanfrage' })
		).toBeNull();
		const boxes = canvas.getAllByRole('checkbox') as HTMLInputElement[];
		// Pending and granted cases have no checkbox.
		await expect(boxes.length).toBe(4);
		for (const box of boxes) {
			await expect(box.checked).toBe(false);
		}
		const first = cardOf(canvasElement, 7001);
		await expect(first.textContent).toContain('carlotta-mainz');
		// Who is who, instead of "information hidden" (Frank, 2 Dec 2026).
		await expectWhoIsWho(first, {
			counsellor: 'Marge Simpson',
			hint: true
		});
		// The Mail icon is drawn: its picture is a mask with a real image,
		// not an empty grey/black box.
		const icon = first.querySelector<HTMLElement>(
			'.sessionsListItem__consultingTypeIcon--kindIcon'
		)!;
		await expect(icon).toBeVisible();
		const mask = getComputedStyle(icon).getPropertyValue('mask-image');
		await expect(mask).toMatch(/^url\("?(data:image\/svg\+xml|.+\.svg)/);
		const src = mask.match(/^url\("([\s\S]*)"\)$/)![1];
		const image = new Image();
		image.src = src;
		await image.decode();
		await expect(image.naturalWidth).toBeGreaterThan(0);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** One click on a case: the reason step appears at once on the right. */
export const SelectOneShowsReason: Story = {
	play: async ({ canvas, canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		await userEvent.click(checkboxOf(canvasElement, 7001)!);
		const pane = await canvas.findByRole('region', {
			name: 'Mehrfach-Zugriffsanfrage'
		});
		await waitFor(() =>
			expect(within(pane).getAllByRole('radio').length).toBe(
				curtainReasons.length
			)
		);
		await expect(checkboxOf(canvasElement, 7001)!.checked).toBe(true);
		// The select button spans the row below the text, so "Auswählen"
		// is never cut short beside Mail (FE#2494 follow-up).
		const row = cardOf(canvasElement, 7001).querySelector<HTMLElement>(
			'[data-cy="session-card-handover-select-row"]'
		)!;
		const split = row.querySelector<HTMLElement>('.splitButton')!;
		await expect(split.getBoundingClientRect().width).toBeGreaterThan(
			row.getBoundingClientRect().width * 0.8
		);
		const label = row.querySelector<HTMLElement>('.m3Checkbox__label')!;
		await expect(label.textContent).toBe('Fall auswählen');
		await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Three cases selected, required reason chosen: one text for all three. */
export const ThreeSelectedRequiredText: Story = {
	args: {
		initialSelected: [7001, 7002, 7003],
		initialReasonCode: 'PLANNED_ABSENCE'
	},
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		for (const id of [7001, 7002, 7003]) {
			await expect(checkboxOf(canvasElement, id)!.checked).toBe(true);
		}
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * The select split button's options: "Alle Fälle von Marge Simpson" marks
 * every loaded case of that counsellor; the pending and granted cases and
 * Homer's case stay out. Chosen cards turn tonal grey.
 */
export const MenuSelectsAllCasesOfCounsellor: Story = {
	play: async ({ canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const menu = await openMenuOf(canvasElement, 7001, userEvent);
		const item = within(menu).getByRole('menuitem', {
			name: /Alle Fälle von Marge Simpson auswählen/
		});
		// The role says who is who.
		await expect(item.textContent).toContain('Berater:in');
		await expect(
			within(menu).getByRole('menuitem', {
				name: /Alle Fälle von carlotta-mainz auswählen/
			}).textContent
		).toContain('Ratsuchende:r');
		await userEvent.click(item);
		for (const id of [7001, 7002, 7005]) {
			await waitFor(() =>
				expect(checkboxOf(canvasElement, id)!.checked).toBe(true)
			);
			await expect(
				cardOf(canvasElement, id).querySelector(
					'[data-cy="session-card-handover-select-row"] .splitButton'
				)?.classList
			).toContain('splitButton--tonal');
		}
		await expect(checkboxOf(canvasElement, 7003)!.checked).toBe(false);
		await expect(
			cardOf(canvasElement, 7003).querySelector(
				'[data-cy="session-card-handover-select-row"] .splitButton'
			)?.classList
		).toContain('splitButton--outlined');
		// Pending and granted cases stay out of the selection.
		await expect(checkboxOf(canvasElement, 7004)).toBeNull();
		await expect(checkboxOf(canvasElement, GRANTED_ID)).toBeNull();
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** #3061: the key stays available for selection but is never a label. */
export const WithheldCounsellor: Story = {
	args: { withheldNames: true },
	play: async ({ canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, 7001);
		await expect(
			card.querySelector('[data-role="counsellor"]')?.textContent
		).toBe('Beratungsperson');
		await expect(card.textContent).not.toContain('00000000-');
		const menu = await openMenuOf(canvasElement, 7001, userEvent);
		await expect(menu.textContent).not.toContain('00000000-');
		const action = within(menu).getByRole('menuitem', {
			name: /Alle Fälle einer Person.*Beratungsperson/
		});
		await waitFor(() => expect(action).toBeVisible());
		await expectOrdinarySessionCards(canvasElement);
	}
};

export const WithheldCounsellorMobile: Story = {
	args: { withheldNames: true, listWidth: 358 },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: WithheldCounsellor.play
};

export const SelectOnlyThisWithheldCounsellor: Story = {
	args: { withheldNames: true },
	play: async ({ canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const menu = await openMenuOf(canvasElement, 7001, userEvent);
		const action = within(menu).getByRole('menuitem', {
			name: /Alle Fälle einer Person.*Beratungsperson/
		});
		await waitFor(() => expect(action).toHaveFocus());
		await userEvent.keyboard('{Enter}');
		for (const id of [7001, 7002, 7005]) {
			await waitFor(() =>
				expect(checkboxOf(canvasElement, id)!.checked).toBe(true)
			);
		}
		await expect(checkboxOf(canvasElement, 7003)!.checked).toBe(false);
		await expect(checkboxOf(canvasElement, 7004)).toBeNull();
		await expect(checkboxOf(canvasElement, GRANTED_ID)).toBeNull();
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** "Alle Fälle von carlotta-mainz": both of the advice seeker's cases. */
export const MenuSelectsAllCasesOfAdviceSeeker: Story = {
	play: async ({ canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const menu = await openMenuOf(canvasElement, 7001, userEvent);
		const item = within(menu).getByRole('menuitem', {
			name: /Alle Fälle von carlotta-mainz auswählen/
		});
		await expect(item.textContent).toContain('Ratsuchende:r');
		await userEvent.click(item);
		await waitFor(() =>
			expect(checkboxOf(canvasElement, 7003)!.checked).toBe(true)
		);
		await expect(checkboxOf(canvasElement, 7001)!.checked).toBe(true);
		await expect(checkboxOf(canvasElement, 7002)!.checked).toBe(false);
		await expect(checkboxOf(canvasElement, 7005)!.checked).toBe(false);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * A pending request: the same split button, without a checkbox, saying it
 * waits; its menu takes the request back.
 */
export const PendingWithdraw: Story = {
	play: async ({ args, canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, 7004);
		const row = card.querySelector<HTMLElement>(
			'[data-cy="session-card-handover-select-row"]'
		)!;
		await expect(within(row).queryByRole('checkbox')).toBeNull();
		await expect(row.textContent).toContain('Angefragt');
		await expect(row.querySelector('.splitButton')).toBeVisible();
		// Our tonal variant, no own colours (Frank, 2 Dec 2026).
		await expectTonalStatus(row);
		await expect(
			row.querySelector('.sessionsListItem__handoverAction--status')
		).not.toBeNull();
		const menu = await openMenuOf(canvasElement, 7004, userEvent);
		const withdraw = within(menu).getByRole('menuitem', {
			name: 'Anfrage zurückziehen'
		});
		await userEvent.click(withdraw);
		await expect(args.onWithdraw).toHaveBeenCalledTimes(1);
		await expect(args.onWithdraw).toHaveBeenCalledWith(7004);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** A granted case: the same split button; its menu opens the case. */
export const GrantedOpenCase: Story = {
	play: async ({ canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const row = cardOf(
			canvasElement,
			GRANTED_ID
		).querySelector<HTMLElement>(
			'[data-cy="session-card-handover-select-row"]'
		)!;
		await expect(within(row).queryByRole('checkbox')).toBeNull();
		await expect(row.textContent).toContain('Zugriff freigegeben');
		await expectTonalStatus(row);
		const menu = await openMenuOf(canvasElement, GRANTED_ID, userEvent);
		await waitFor(() =>
			expect(
				within(menu).getByRole('menuitem', { name: 'Fall öffnen' })
			).toBeVisible()
		);
		await expect(
			within(menu).queryByRole('menuitem', {
				name: 'Anfrage zurückziehen'
			})
		).toBeNull();
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * FE#2716: the opened granted case with an appointment keeps the same row as
 * any other card: the appointment at the card edge, half the gap to its
 * select row. The open card's own margins must not take the half gap away.
 */
export const GrantedOpenWithAppointment: Story = {
	name: 'Granted case opened, with an appointment',
	args: { appointmentOn: [GRANTED_ID] },
	parameters: {
		router: {
			initialPath: `/sessions/consultant/sessionView/session/${GRANTED_ID}`
		}
	},
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, GRANTED_ID);
		await waitFor(() =>
			expect(
				card.querySelector('.sessionsListItem--active')
			).not.toBeNull()
		);
		await waitFor(() =>
			expect(
				card.querySelector(
					'[data-cy="session-card-handover-select-row"]'
				)!.textContent
			).toContain('Zugriff freigegeben')
		);
		await expect(
			card.querySelector(
				'[data-cy="session-card-preview-appointment"] .splitButton'
			)
		).not.toBeNull();
		await expectAppointmentRowAtCardEdge(canvasElement, GRANTED_ID);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * A case with an appointment (Frank, 2 Dec 2026): the hidden-content note
 * keeps its first line, the appointment sits in the Mail row as an
 * outlined split button (information, not content); its date opens the room.
 * The checkbox below only selects.
 */
export const AppointmentBesideMail: Story = {
	play: async ({ args, canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, 7002);
		const line = card.querySelector<HTMLElement>(
			'[data-cy="session-card-preview-appointment"]'
		)!;
		await expect(line).toBeVisible();
		// In the Mail row (the card's action slot), level with Mail.
		await expect(line.closest('.sessionCard__action')).not.toBeNull();
		const split = line.querySelector<HTMLElement>('.splitButton')!;
		await expect(split.classList).toContain('splitButton--outlined');
		await expect(split.textContent).toContain('10:00');
		await expectInMailRow(card, split);
		await expectAppointmentRowAtCardEdge(canvasElement);
		const splitBox = split.getBoundingClientRect();
		// Who is who above it; the appointment takes the hint's row.
		await expectWhoIsWho(card, {
			counsellor: 'Marge Simpson',
			hint: false
		});
		const block = card.querySelector<HTMLElement>(
			'[data-cy="case-handover-who-is-who"]'
		)!;
		await expect(block.getBoundingClientRect().bottom).toBeLessThanOrEqual(
			splitBox.top + 0.5
		);
		// No round appointment mark beside the avatar in the search.
		await expect(
			card.querySelector('[data-cy="session-card-appointment"]')
		).toBeNull();

		await userEvent.click(checkboxOf(canvasElement, 7002)!);
		await waitFor(() =>
			expect(checkboxOf(canvasElement, 7002)!.checked).toBe(true)
		);
		await expect(args.onOpenAppointment).not.toHaveBeenCalled();

		const date = split.querySelector<HTMLElement>(
			'.splitButton__main'
		) as HTMLElement;
		await userEvent.click(date);
		await expect(args.onOpenAppointment).toHaveBeenCalledTimes(1);
		await expect(args.onOpenAppointment).toHaveBeenCalledWith(7002);
		await expect(checkboxOf(canvasElement, 7002)!.checked).toBe(true);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * A found case is an ordinary card (Frank, 2 Dec 2026): the person's own
 * avatar instead of the silent-member eye, and the list's own card colours
 * instead of a white handover override, so read/unread/active and the
 * contrast modes look as everywhere else.
 */
export const OrdinaryCardLook: Story = {
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, 7001);
		await expect(
			within(card).queryByRole('img', { name: 'Supervision' })
		).toBeNull();
		await expect(
			card.querySelector(
				'.sessionsListItem__icon [data-testid="user-avatar"]'
			)
		).not.toBeNull();
		await expect(
			card.querySelector('.sessionsListItem--caseHandoverLocked')
		).toBeNull();
		const content = card.querySelector<HTMLElement>(
			'.sessionsListItem__content'
		)!;
		const probe = document.createElement('div');
		probe.style.backgroundColor =
			'var(--m3-surface-container-high, #eae7e8)';
		document.body.append(probe);
		const readCardColour = getComputedStyle(probe).backgroundColor;
		probe.remove();
		await expect(getComputedStyle(content).backgroundColor).toBe(
			readCardColour
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * A counsellor was searched (Frank, 2 Dec 2026): the Berater:in line stands
 * out instead of the advice seeker's role.
 */
export const CounsellorSearched: Story = {
	args: { matchedRole: 'counsellor' },
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expectWhoIsWho(cardOf(canvasElement, 7001), {
			counsellor: 'Marge Simpson',
			matched: 'counsellor',
			hint: true
		});
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * Long names beside an appointment (Frank, 2 Dec 2026): every line ends in
 * an ellipsis inside the card; nothing runs into the date or into Mail.
 */
export const LongNamesBesideAppointment: Story = {
	args: { longNames: true },
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const card = cardOf(canvasElement, 7002);
		await expectWhoIsWho(card, {
			counsellor: 'Marge Simpson von der Beratungsstelle Mainz-Bingen',
			hint: false
		});
		const split = card.querySelector<HTMLElement>(
			'[data-cy="session-card-preview-appointment"] .splitButton'
		)!;
		await expectInMailRow(card, split);
		const counsellorLine = card.querySelector<HTMLElement>(
			'[data-role="counsellor"]'
		)!;
		// Cut, not wrapped: the full name is longer than the line.
		await expect(counsellorLine.scrollWidth).toBeGreaterThan(
			counsellorLine.clientWidth
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Search by agency, several cases picked: the chosen ones turn grey. */
export const SeveralSelected: Story = {
	args: { initialSelected: [7001, 7002, 7003] },
	play: async ({ canvas, canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const checked = (
			canvas.getAllByRole('checkbox') as HTMLInputElement[]
		).filter((box) => box.checked);
		await expect(checked.length).toBe(3);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * Narrow card (Codex / CodeRabbit on #2708): at 320px every case keeps its
 * select row and checkbox; the appointment stays reachable.
 */
export const NarrowCard320: Story = {
	args: { listWidth: 320 },
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		for (const id of [7001, 7002, 7003, 7005]) {
			const row = cardOf(canvasElement, id).querySelector<HTMLElement>(
				'[data-cy="session-card-handover-select-row"]'
			)!;
			await expect(row).toBeVisible();
			const box = checkboxOf(canvasElement, id)!;
			await expect(
				box.closest('.splitButton__main--selection')
			).toBeVisible();
			const rect = row.getBoundingClientRect();
			const card = cardOf(canvasElement, id).getBoundingClientRect();
			await expect(rect.right).toBeLessThanOrEqual(card.right + 0.5);
		}
		// ADR-024 decision 5: at 320 px the appointment stays the outlined
		// button in the message line, visible inside the card's text box.
		const withAppointment = cardOf(canvasElement, 7002);
		const appointment = withAppointment.querySelector<HTMLElement>(
			'[data-cy="session-card-preview-appointment"] .splitButton'
		)!;
		await expect(appointment).toBeVisible();
		// Below 340 px the card's text box is `display: contents` (nothing is
		// clamped), so the button must lie inside the card itself.
		const cardRect = withAppointment.getBoundingClientRect();
		const rect = appointment.getBoundingClientRect();
		await expect(rect.height).toBeGreaterThan(0);
		await expect(rect.left).toBeGreaterThanOrEqual(cardRect.left - 0.5);
		await expect(rect.right).toBeLessThanOrEqual(cardRect.right + 0.5);
		await expect(rect.bottom).toBeLessThanOrEqual(cardRect.bottom + 0.5);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/**
 * Phone, 390px wide (card 358px): no right pane; every case keeps its select
 * row, the appointment stays an outlined button in the message line.
 */
export const Phone390: Story = {
	args: { listWidth: 358 },
	globals: { viewport: { value: 'phone390', isRotated: false } },
	play: async ({ canvas, canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expect(canvas.queryByTestId('right-pane')).toBeNull();
		for (const id of [7001, 7002, 7003, 7005]) {
			await expect(
				checkboxOf(canvasElement, id)!.closest(
					'.splitButton__main--selection'
				)
			).toBeVisible();
		}
		const card = cardOf(canvasElement, 7002);
		await expectInMailRow(
			card,
			card.querySelector<HTMLElement>(
				'[data-cy="session-card-preview-appointment"] .splitButton'
			)!
		);
		await expectAppointmentRowAtCardEdge(canvasElement);
		await expectOrdinarySessionCards(canvasElement);
	}
};

const TIP_KEY = `oriso.caseHandover.searchHelpTip.${VIEWER_ID}`;
const helpOf = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLElement>(
		'[data-cy="case-handover-search-help"]'
	)!;

/**
 * Which view this visit shows: the main view on a first visit (nothing
 * stored), a tip once the view before it was shown.
 */
type SeededView = 'main' | 0 | 1 | 2 | 3;
const seedView = (view: SeededView) => () => {
	try {
		if (view === 'main') window.localStorage.removeItem(TIP_KEY);
		else
			window.localStorage.setItem(
				TIP_KEY,
				view === 0 ? 'main' : String(view - 1)
			);
	} catch {
		// Without storage the main view shows, which the main stories check.
	}
	return () => {
		try {
			window.localStorage.removeItem(TIP_KEY);
		} catch {
			// Nothing stored.
		}
	};
};

/**
 * Compact, like the pane with no conversation selected (Frank, 2 Dec 2026):
 * one circle, the headline, a short text; no tip row, no list, no frame of
 * its own, nothing to click.
 */
const expectView = async (
	help: HTMLElement,
	view: string,
	title: string,
	text: string
) => {
	await expect(help.dataset.view).toBe(view);
	await expect(help.classList).toContain('session--empty');
	await expect(help.getAttribute('aria-label')).toBe(title);
	const circles = help.querySelectorAll<HTMLElement>(
		'.emptyState__animation'
	);
	await expect(circles.length).toBe(1);
	await expect(circles[0]).toBeVisible();
	await expect(getComputedStyle(circles[0]).borderRadius).toBe('50%');
	await expect(circles[0].getAttribute('aria-hidden')).toBe('true');
	await waitFor(() => expect(circles[0].querySelector('svg')).toBeTruthy());
	await expect(help.querySelector('.emptyState__headline')!.textContent).toBe(
		title
	);
	const shown = help.querySelector<HTMLElement>(
		'.caseHandoverSearchHelp__text'
	)!;
	await expect(shown).toBeVisible();
	await expect(shown.innerText.replace(/\s+/g, ' ').trim()).toBe(text);
	await expect(help.querySelector('ol, ul')).toBeNull();
	await expect(getComputedStyle(help).backgroundColor).toBe(
		'rgba(0, 0, 0, 0)'
	);
	await expect(getComputedStyle(help).borderTopWidth).toBe('0px');
	await expect(
		help.querySelectorAll(
			'button, input, a[href], select, textarea, [tabindex], [role="button"], [role="checkbox"]'
		).length
	).toBe(0);
	for (const element of Array.from(help.querySelectorAll<HTMLElement>('*'))) {
		await expect(getComputedStyle(element).cursor).not.toBe('pointer');
	}
};

const MAIN_TITLE = 'Fälle übernehmen';
/** Two lines, no dash (Frank, 2 Dec 2026). */
const MAIN_TEXT =
	'Wähle links „Fall auswählen“ an. Danach wählst du hier den Grund.';
const expectMainView = async (help: HTMLElement) => {
	await expectView(help, 'main', MAIN_TITLE, MAIN_TEXT);
	// The two sentences stand on their own lines.
	await expect(
		help.querySelector('.caseHandoverSearchHelp__text br')
	).toBeTruthy();
};

/**
 * ADR-024 #6 (#2716): first visit, search by counselling centre. The circle
 * zooms onto "Fall auswählen", ticks it, moves on to the next case and
 * ticks that one; it plays once and rests on the last frame. Choosing a
 * case replaces the pane with the reason step.
 */
export const HelpAgencySearch: Story = {
	name: 'Help — first visit (centre search)',
	beforeEach: seedView('main'),
	play: async ({ canvas, canvasElement, userEvent }) => {
		await waitForSelectRows(canvasElement);
		const help = helpOf(canvasElement);
		await expectMainView(help);
		const main = help.querySelector<HTMLElement>(
			'[data-animated-illustration="case-handover"]'
		)!;
		// Plays once (about 15 s at the shared speed), then rests; the last
		// frame is the reduced-motion story's picture.
		await expect(main.dataset.loop).toBe('false');
		await expect(main.dataset.complete).toBe('false');

		await userEvent.click(checkboxOf(canvasElement, 7001)!);
		await expect(
			await canvas.findByRole('region', {
				name: 'Mehrfach-Zugriffsanfrage'
			})
		).toBeVisible();
		await expect(
			canvas.queryByRole('region', { name: MAIN_TITLE })
		).toBeNull();
	}
};

/** First visit after picking a counsellor: the same view, no name in it. */
export const HelpPersonSearch: Story = {
	name: 'Help — first visit (person search)',
	beforeEach: seedView('main'),
	args: { matchedRole: 'counsellor' },
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const help = helpOf(canvasElement);
		await expectMainView(help);
		await expect(help.textContent).not.toContain(MARGE.name);
	}
};

/** Second visit: tip 1 in the same circle. */
export const HelpTipSeveralCases: Story = {
	name: 'Help — tip 1: several cases at once',
	beforeEach: seedView(0),
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expectView(
			helpOf(canvasElement),
			'severalCases',
			'Mehrere Fälle auf einmal',
			'Wähle einfach alle an, die du übernehmen willst.'
		);
	}
};

/**
 * Tip 2: the arrow next to "Fall auswählen" opens the menu with
 * "Alle Fälle von … auswählen" (see MenuSelectsAllCasesOfCounsellor).
 */
export const HelpTipAllOfPerson: Story = {
	name: 'Help — tip 2: all cases of one person',
	beforeEach: seedView(1),
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expectView(
			helpOf(canvasElement),
			'allOfPerson',
			'Alle Fälle einer Person',
			'Öffne den Pfeil neben „Fall auswählen“ und wähle „Alle Fälle von … auswählen“.'
		);
	}
};

/**
 * Tip 3 (ADR-024 #7): the circle in the search field counts the chosen
 * cases.
 */
export const HelpTipCircleCount: Story = {
	name: 'Help — tip 3: your selection at a glance',
	beforeEach: seedView(2),
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expectView(
			helpOf(canvasElement),
			'circleCount',
			'Deine Auswahl im Blick',
			'Der Kreis im Suchfeld zeigt, wie viele Fälle du gewählt hast.'
		);
	}
};

/**
 * Tip 4 (#2718): marking a name on a found card refines the search
 * ("Suche verfeinern" in the bar over the marked text).
 */
export const HelpTipMarkName: Story = {
	name: 'Help — tip 4: refine the search',
	beforeEach: seedView(3),
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		await expectView(
			helpOf(canvasElement),
			'markName',
			'Suche verfeinern',
			'Markiere einen Namen auf einer Karte, um die Suche damit zu verfeinern.'
		);
	}
};

/** Reduced motion: the circle stands on its last frame from the start. */
export const HelpReducedMotion: Story = {
	name: 'Help — reduced motion',
	beforeEach: () => {
		const restoreTip = seedView('main')();
		const original = window.matchMedia;
		window.matchMedia = ((query: string) => {
			const list = original.call(window, query);
			if (!query.includes('prefers-reduced-motion')) return list;
			return {
				matches: query.includes('reduce'),
				media: query,
				onchange: null,
				addEventListener: () => undefined,
				removeEventListener: () => undefined,
				addListener: () => undefined,
				removeListener: () => undefined,
				dispatchEvent: () => false
			} as MediaQueryList;
		}) as typeof window.matchMedia;
		return () => {
			window.matchMedia = original;
			restoreTip();
		};
	},
	play: async ({ canvasElement }) => {
		await waitForSelectRows(canvasElement);
		const help = helpOf(canvasElement);
		await expectMainView(help);
		await new Promise((resolve) => setTimeout(resolve, 1500));
		// Never played to an end: they stood on the last frame from the start.
		for (const animation of Array.from(
			help.querySelectorAll<HTMLElement>('[data-animated-illustration]')
		)) {
			await expect(animation.dataset.complete).toBe('false');
		}
	}
};
