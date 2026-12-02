import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { ListItemInterface } from '../../globalState/interfaces';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession
} from '../sessionsListItem/__storybook__/runtimeSessionCard';
import type { CandidateRowStatus } from './caseHandoverRowStatuses';
import { expectOrdinarySessionCards } from '../../../.storybook/sessionCardContract';
import { CaseHandoverCurtainView } from '../session/CaseHandoverCurtain';
import { curtainReasons } from '../session/__storybook__/CurtainPlayground';
import {
	CASE_HANDOVER_BULK_FIGMA_URL,
	ORISO_M3_FIGMA_URL
} from '../storybookDesignLinks';
import '../sessionsListItem/sessionsListItem.styles.scss';
import '../session/caseHandoverCurtain.styles.scss';
import './sessionsList.styles.scss';

/**
 * FE#2040: the handover search lists the cases unselected; selecting one
 * loads "Please select a reason" into the existing right pane (the same
 * `CaseHandoverCurtainView` the single case uses). Further selected cases
 * share the reason and text. No pop-up, no bottom bar.
 */

type DemoCase = {
	id: number;
	name: string;
	status: CandidateRowStatus['lockedStatus'];
};

const notRequested = {
	status: 'NOT_REQUESTED',
	canViewContent: false,
	hasRequest: false
} as const;

const cases: DemoCase[] = [
	{ id: 1, name: 'carlotta-mainz-03', status: notRequested },
	{ id: 2, name: 'carlotta-mainz-11', status: notRequested },
	{ id: 3, name: 'carlotta-wiesbaden-07', status: notRequested },
	{
		id: 4,
		name: 'carlotta-mainz-19',
		status: { status: 'PENDING', canViewContent: false, hasRequest: true }
	}
];

/** A colleague's case, as the handover search lists it (not the viewer's own). */
const caseSession = ({ id, name }: DemoCase): ListItemInterface => ({
	...runtimeSession,
	user: { ...runtimeSession.user, username: name, displayName: name },
	consultant: {
		...runtimeSession.consultant,
		consultantId: 'consultant-colleague',
		id: 'consultant-colleague',
		displayName: 'Kollegin ORISO'
	},
	session: {
		...runtimeSession.session,
		id,
		matrixRoomId: `storybook-handover-room-${id}`,
		askerMatrixUserId: `asker-${name}`,
		messagesRead: true
	}
});

const sessions = cases.map(caseSession);

const SelectionBoard = ({
	initialSelected = [] as number[],
	initialReasonCode = ''
}) => {
	const [selected, setSelected] = useState<number[]>(initialSelected);
	const [reasonCode, setReasonCode] = useState(initialReasonCode);
	const [explanation, setExplanation] = useState('');
	const toggle = (id: number) =>
		setSelected((ids) =>
			ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
		);

	return (
		<div
			style={{
				display: 'flex',
				gap: 16,
				height: '100vh',
				padding: 16,
				boxSizing: 'border-box',
				background: 'var(--m3-surface-container-high, #eae7e8)'
			}}
		>
			<div
				style={{
					width: 400,
					flexShrink: 0,
					display: 'grid',
					alignContent: 'start'
				}}
				aria-label="Suchergebnis „Carlotta“"
				role="list"
			>
				<RuntimeSessionProviders sessions={sessions}>
					{cases.map((demoCase, index) => (
						<div
							key={demoCase.id}
							data-testid={`card-${demoCase.name}`}
						>
							<RuntimeSessionCard
								session={sessions[index]}
								index={index}
								grouped
								isGroupStart={index === 0}
								isGroupEnd={index === cases.length - 1}
								caseHandoverRowStatus={{
									lockedStatus: demoCase.status,
									invalidatedAt: 0
								}}
								caseHandoverBatchMode
								caseHandoverSelected={selected.includes(
									demoCase.id
								)}
								onCaseHandoverSelect={toggle}
							/>
						</div>
					))}
				</RuntimeSessionProviders>
			</div>
			<div
				style={{
					flex: 1,
					display: 'flex',
					minWidth: 0,
					borderRadius: 24,
					background: 'var(--m3-surface-container-low, #f6f3f4)'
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
		const boxes = await canvas.findAllByRole('checkbox');
		await expect(boxes).toHaveLength(3);
		for (const box of boxes) {
			await expect((box as HTMLInputElement).checked).toBe(false);
		}
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** One click on a case: the reason step appears at once on the right. */
export const SelectOneShowsReason: Story = {
	render: () => <SelectionBoard />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const first = await within(
			canvas.getByTestId('card-carlotta-mainz-03')
		).findByRole('checkbox');
		await userEvent.click(first);
		const pane = await canvas.findByRole('region', {
			name: 'Mehrfach-Zugriffsanfrage'
		});
		await waitFor(() =>
			expect(within(pane).getAllByRole('radio').length).toBe(
				curtainReasons.length
			)
		);
		// The select button spans the card row instead of hugging its label.
		const action = canvas
			.getByTestId('card-carlotta-mainz-03')
			.querySelector<HTMLElement>('.sessionCard__action')!;
		const split = action.querySelector<HTMLElement>('.splitButton')!;
		await expect(split.getBoundingClientRect().width).toBeGreaterThan(
			action.getBoundingClientRect().width * 0.9
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};

/** Three cases selected, required reason chosen: one text for all three. */
export const ThreeSelectedRequiredText: Story = {
	render: () => (
		<SelectionBoard
			initialSelected={[1, 2, 3]}
			initialReasonCode="PLANNED_ABSENCE"
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await waitFor(() =>
			expect(
				canvas
					.getAllByRole('checkbox')
					.filter((box) => (box as HTMLInputElement).checked)
			).toHaveLength(3)
		);
		await expectOrdinarySessionCards(canvasElement);
	}
};
