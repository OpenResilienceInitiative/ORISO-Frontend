import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import {
	CaseHandoverActionButton,
	CaseHandoverActionLabels,
	CaseHandoverActionState,
	CaseHandoverMenuItem
} from '../sessionsListItem/CaseHandoverActionButton';
import { CardAppointmentButton } from '../sessionsListItem/CardAppointmentButton';
import {
	CaseHandoverPersonKind,
	idsOfSamePerson
} from './caseHandoverSelectAll';
import { SessionCardBody } from '../sessionsListItem/SessionCardBody/SessionCardBody';
import { SESSION_CARD_GEOMETRY } from '../sessionsListItem/SessionCardBody/sessionCardGeometry';
import { UserAvatar } from '../message/UserAvatar';
import { CaseHandoverCurtainView } from '../session/CaseHandoverCurtain';
import { curtainReasons } from '../session/__storybook__/CurtainPlayground';
import {
	CASE_HANDOVER_BULK_FIGMA_URL,
	ORISO_M3_FIGMA_URL
} from '../storybookDesignLinks';
import type { FutureEntry } from './timeline/timelineModel';
import '../sessionsListItem/sessionsListItem.styles.scss';
import '../session/caseHandoverCurtain.styles.scss';
import './sessionsList.styles.scss';

/**
 * FE#2040: the handover search lists the cases unselected; selecting one
 * loads "Please select a reason" into the existing right pane (the same
 * `CaseHandoverCurtainView` the single case uses). Further selected cases
 * share the reason and text. No pop-up, no bottom bar.
 */

const labels: CaseHandoverActionLabels = {
	requestAccess: 'Zugriff anfragen',
	awaitingApproval: 'Wartet auf Freigabe',
	accessGranted: 'Zugriff erteilt',
	accessDenied: 'Zugriff abgelehnt',
	selectCase: 'Auswählen',
	menuLabel: 'Optionen für die Fallübergabe',
	selectMultipleTitle: 'Mehrere Unterhaltungen auswählen',
	selectMultipleDescription: ''
};

type DemoCase = {
	id: number;
	name: string;
	state: CaseHandoverActionState;
	counsellor: string;
	asker: string;
	appointment?: FutureEntry;
};

/** A booked appointment: in batch mode it shrinks to a round button. */
const appointment: FutureEntry = {
	key: 'booking-7002',
	kind: 'one-to-one',
	sessionId: 2,
	title: 'carlotta-mainz-11',
	topic: 'Schulden',
	start: new Date('2026-12-01T22:00:00'),
	end: new Date('2026-12-01T23:00:00'),
	modality: 'chat',
	canDuplicate: false,
	canModerate: true
};
const APPOINTMENT_LABEL = 'Nächster Termin: Di 1. Dez 22:00–23:00';

const cases: DemoCase[] = [
	{
		id: 1,
		name: 'carlotta-mainz-03',
		state: 'requestAccess',
		counsellor: 'Marge Simpson',
		asker: 'lisa-mainz'
	},
	{
		id: 2,
		name: 'carlotta-mainz-11',
		state: 'requestAccess',
		counsellor: 'Marge Simpson',
		asker: 'bart-mainz',
		appointment
	},
	{
		id: 3,
		name: 'carlotta-wiesbaden-07',
		state: 'requestAccess',
		counsellor: 'Homer Simpson',
		asker: 'lisa-mainz'
	},
	{
		id: 4,
		name: 'carlotta-mainz-19',
		state: 'awaitingApproval',
		counsellor: 'Marge Simpson',
		asker: 'maggie-mainz'
	},
	{
		id: 5,
		name: 'carlotta-mainz-22',
		state: 'requestAccess',
		counsellor: 'Marge Simpson',
		asker: 'maggie-mainz'
	}
];

/** The list's sessions as `idsOfSamePerson` reads them. */
const sessionsOf = (list: DemoCase[]) =>
	list.map((demoCase) => ({
		item: { id: demoCase.id },
		consultant: {
			id: demoCase.counsellor,
			username: demoCase.counsellor,
			displayName: demoCase.counsellor
		},
		user: { username: demoCase.asker }
	}));

/** Granted and pending cases cannot be selected; the menu leaves them out. */
const selectableIds = new Set(
	cases.filter((c) => c.state === 'requestAccess').map((c) => c.id)
);

/**
 * The card as `SessionListItemComponent` draws it in batch mode: one row below
 * the text with the select split button and, for a case with an appointment,
 * the round appointment button beside it.
 */
const Card = ({ name, row }: { name: string; row: React.ReactNode }) => (
	<div
		className="sessionsListItem"
		style={{ opacity: 1, animation: 'none' }}
		data-testid={`card-${name}`}
	>
		<div
			className="sessionsListItem__content"
			style={
				{
					'--card-trailing': '4px',
					'background': '#fff',
					'borderRadius': 24
				} as React.CSSProperties
			}
		>
			<SessionCardBody
				avatar={
					<UserAvatar
						username={name}
						displayName={name}
						userId={name}
						size={`${SESSION_CARD_GEOMETRY.avatar}px`}
						ring={false}
						outline={false}
					/>
				}
				name={<span>{name}</span>}
				preview={<div>Letzte Nachricht vom 24.11.</div>}
				trailing={
					<div className="sessionsListItem__consultingTypeIcon sessionsListItem__consultingTypeIcon--nearby">
						<span
							className="sessionsListItem__consultingTypeIcon--kindIcon"
							aria-hidden="true"
						/>
						<span className="sessionsListItem__consultingTypeIcon--nearbyLabel">
							Mail
						</span>
					</div>
				}
			/>
			{row}
		</div>
	</div>
);

const SelectionBoard = ({
	initialSelected = [] as number[],
	initialReasonCode = '',
	listWidth = 400,
	onOpenRoom = () => undefined
}: {
	initialSelected?: number[];
	initialReasonCode?: string;
	listWidth?: number;
	onOpenRoom?: (id: number) => void;
}) => {
	const [selected, setSelected] = useState<number[]>(initialSelected);
	const [reasonCode, setReasonCode] = useState(initialReasonCode);
	const [explanation, setExplanation] = useState('');
	const toggle = (id: number) =>
		setSelected((ids) =>
			ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
		);
	const selectAllOf = (id: number, kind: CaseHandoverPersonKind) => {
		const sessions = sessionsOf(cases);
		const reference = sessions.find((session) => session.item.id === id)!;
		const ids = idsOfSamePerson(sessions, reference, kind, selectableIds);
		setSelected((current) => [
			...current,
			...ids.filter((x) => !current.includes(x))
		]);
	};
	const menuOf = (demoCase: DemoCase): CaseHandoverMenuItem[] => [
		{
			key: 'selectAllOfCounsellor',
			title: `Alle Fälle von ${demoCase.counsellor} auswählen`,
			description: 'Berater:in',
			onSelect: () => selectAllOf(demoCase.id, 'counsellor')
		},
		{
			key: 'selectAllOfAsker',
			title: `Alle Fälle von ${demoCase.asker} auswählen`,
			description: 'Ratsuchende:r',
			onSelect: () => selectAllOf(demoCase.id, 'asker')
		},
		{
			key: 'clearSelection',
			title: 'Auswahl aufheben',
			onSelect: () => setSelected([])
		}
	];

	return (
		<div
			style={{
				display: 'flex',
				gap: 16,
				height: '100vh',
				padding: 16,
				boxSizing: 'border-box',
				background: '#eae7e8'
			}}
		>
			<div
				style={{
					width: listWidth,
					flexShrink: 0,
					display: 'grid',
					alignContent: 'start',
					gap: 8,
					overflowY: 'auto'
				}}
				aria-label="Suchergebnis „Carlotta“"
				role="list"
			>
				{cases.map((demoCase) => (
					<div role="listitem" key={demoCase.id}>
						<Card
							name={demoCase.name}
							row={
								<div
									className="sessionsListItem__appointment sessionsListItem__appointment--select"
									data-cy="session-card-handover-select-row"
								>
									<div className="sessionsListItem__appointmentButton">
										<CaseHandoverActionButton
											labels={labels}
											state={demoCase.state}
											size="xsmall"
											batchMode
											selected={selected.includes(
												demoCase.id
											)}
											onToggleSelect={() =>
												toggle(demoCase.id)
											}
											batchMenuItems={menuOf(demoCase)}
										/>
									</div>
									{demoCase.appointment && (
										<CardAppointmentButton
											label={APPOINTMENT_LABEL}
											modality={
												demoCase.appointment.modality
											}
											onOpen={() =>
												onOpenRoom(demoCase.id)
											}
										/>
									)}
								</div>
							}
						/>
					</div>
				))}
			</div>
			{listWidth >= 400 && (
				<div
					style={{
						flex: 1,
						display: 'flex',
						minWidth: 0,
						borderRadius: 24,
						background: '#f6f3f4'
					}}
					data-testid="right-pane"
				>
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
	);
};

const meta: Meta = {
	title: 'Organisms/CaseHandover/Selection in the right pane',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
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
					'FE#2040: search results show every case **unselected** with a wide select button. Selecting one loads **Please select a reason** into the right pane (the same curtain view as a single case); further selected cases share the reason and text. No pop-up, no bottom bar. Pending or granted cases keep their status pill.'
			}
		}
	}
};

export default meta;
type Story = StoryObj<typeof meta>;

/** Search "Carlotta": all cases unselected, the right pane stays empty. */
export const SearchResultUnselected: Story = {
	render: () => <SelectionBoard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.queryByRole('region', { name: 'Mehrfach-Zugriffsanfrage' })
		).toBeNull();
		for (const box of canvas.getAllByRole('checkbox')) {
			await expect((box as HTMLInputElement).checked).toBe(false);
		}
	}
};

/** One click on a case: the reason step appears at once on the right. */
export const SelectOneShowsReason: Story = {
	render: () => <SelectionBoard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = within(
			canvas.getByTestId('card-carlotta-mainz-03')
		).getByRole('checkbox');
		await userEvent.click(first);
		const pane = await canvas.findByRole('region', {
			name: 'Mehrfach-Zugriffsanfrage'
		});
		await waitFor(() =>
			expect(within(pane).getAllByRole('radio').length).toBe(
				curtainReasons.length
			)
		);
		// The select button spans the row below the text, so "Auswählen"
		// is never cut short beside Mail (FE#2494 follow-up).
		const card = canvas.getByTestId('card-carlotta-mainz-03');
		const row = card.querySelector<HTMLElement>(
			'[data-cy="session-card-handover-select-row"]'
		)!;
		const split = row.querySelector<HTMLElement>('.splitButton')!;
		await expect(card.querySelector('.sessionCard__action')).toBeNull();
		await expect(split.getBoundingClientRect().width).toBeGreaterThan(
			row.getBoundingClientRect().width * 0.8
		);
		const label = row.querySelector<HTMLElement>('.m3Checkbox__label')!;
		await expect(label.textContent).toBe('Auswählen');
		await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
	}
};

/** Three cases selected, required reason chosen: one text for all three. */
export const ThreeSelectedRequiredText: Story = {
	render: () => (
		<SelectionBoard
			initialSelected={[1, 2, 3]}
			initialReasonCode="PLANNED_ABSENCE"
		/>
	)
};

const isChecked = (card: HTMLElement) =>
	(within(card).getByRole('checkbox') as HTMLInputElement).checked;

const openMenuOf = async (canvasElement: HTMLElement, name: string) => {
	const canvas = within(canvasElement);
	const card = canvas.getByTestId(`card-${name}`);
	await userEvent.click(
		within(card).getByRole('button', { name: labels.menuLabel })
	);
	return within(canvasElement.ownerDocument.body);
};

/**
 * The select split button's options: "Alle Fälle von Marge Simpson" marks
 * every loaded case of that counsellor; the pending case stays out.
 */
export const MenuSelectsAllCasesOfCounsellor: Story = {
	render: () => <SelectionBoard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = await openMenuOf(canvasElement, 'carlotta-mainz-03');
		const item = await body.findByRole('menuitem', {
			name: /Alle Fälle von Marge Simpson auswählen/
		});
		// The role says who is who.
		await expect(item.textContent).toContain('Berater:in');
		await userEvent.click(item);
		for (const name of [
			'carlotta-mainz-03',
			'carlotta-mainz-11',
			'carlotta-mainz-22'
		]) {
			await waitFor(() =>
				expect(isChecked(canvas.getByTestId(`card-${name}`))).toBe(true)
			);
		}
		await expect(
			isChecked(canvas.getByTestId('card-carlotta-wiesbaden-07'))
		).toBe(false);
		// Selected = the grey tonal state of a chosen split button.
		await expect(
			canvas
				.getByTestId('card-carlotta-mainz-03')
				.querySelector('.splitButton')?.classList
		).toContain('splitButton--tonal');
	}
};

/** "Alle Fälle von lisa-mainz": both of the advice seeker's cases. */
export const MenuSelectsAllCasesOfAdviceSeeker: Story = {
	render: () => <SelectionBoard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const body = await openMenuOf(canvasElement, 'carlotta-mainz-03');
		const item = await body.findByRole('menuitem', {
			name: /Alle Fälle von lisa-mainz auswählen/
		});
		await expect(item.textContent).toContain('Ratsuchende:r');
		await userEvent.click(item);
		await waitFor(() =>
			expect(
				isChecked(canvas.getByTestId('card-carlotta-wiesbaden-07'))
			).toBe(true)
		);
		await expect(
			isChecked(canvas.getByTestId('card-carlotta-mainz-03'))
		).toBe(true);
		await expect(
			isChecked(canvas.getByTestId('card-carlotta-mainz-11'))
		).toBe(false);
	}
};

const openRoom = fn();

/**
 * A case with an appointment: the round button beside the select button
 * shows the date in a dark tooltip and opens the room; the checkbox only
 * selects.
 */
export const AppointmentAsRoundButton: Story = {
	render: () => <SelectionBoard onOpenRoom={openRoom} />,
	play: async ({ canvasElement }) => {
		openRoom.mockClear();
		const canvas = within(canvasElement);
		const card = canvas.getByTestId('card-carlotta-mainz-11');
		const mark = within(card).getByRole('button', {
			name: APPOINTMENT_LABEL
		});
		const tip = within(card).getByRole('tooltip', { hidden: true });
		await expect(tip.textContent).toBe(APPOINTMENT_LABEL);
		await userEvent.hover(mark);
		await waitFor(() => expect(tip).toBeVisible());

		await userEvent.click(within(card).getByRole('checkbox'));
		await waitFor(() => expect(isChecked(card)).toBe(true));
		await expect(openRoom).not.toHaveBeenCalled();

		await userEvent.click(mark);
		await expect(openRoom).toHaveBeenCalledTimes(1);
		await expect(isChecked(card)).toBe(true);
	}
};

/** Search by agency, several cases picked: the chosen ones turn grey. */
export const SeveralSelected: Story = {
	render: () => <SelectionBoard initialSelected={[1, 2, 3]} />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const checked = canvas
			.getAllByRole('checkbox')
			.filter((box) => (box as HTMLInputElement).checked);
		await expect(checked.length).toBe(3);
	}
};

/**
 * Narrow card (Codex / CodeRabbit on #2708): at 320px the case with an
 * appointment keeps its checkbox, and its appointment stays reachable.
 */
export const NarrowCardKeepsCheckbox: Story = {
	render: () => <SelectionBoard listWidth={320} />,
	play: async ({ canvasElement }) => {
		const card = within(canvasElement).getByTestId(
			'card-carlotta-mainz-11'
		);
		const row = card.querySelector<HTMLElement>(
			'[data-cy="session-card-handover-select-row"]'
		)!;
		await expect(row).toBeVisible();
		await expect(
			row.querySelector('.splitButton__main--selection')
		).toBeVisible();
		await expect(
			within(card).getByRole('button', { name: APPOINTMENT_LABEL })
		).toBeVisible();
	}
};
