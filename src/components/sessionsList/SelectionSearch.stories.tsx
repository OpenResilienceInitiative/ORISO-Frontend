import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, waitFor } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { buildExtendedSession } from '../../globalState';
import type { ListItemInterface } from '../../globalState/interfaces';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession,
	seedMatrixRoom
} from '../sessionsListItem/__storybook__/runtimeSessionCard';
import type { CandidateRowStatus } from './caseHandoverRowStatuses';
import { caseHandoverMatchedRole } from './caseHandoverSelectAll';
import { SessionsListToolbar } from './SessionsListToolbar';
import { SelectionSearchLayer } from './SelectionSearchLayer';
import { refineSearchQuery } from './selectionSearchQuery';
import { sessionMatchesSearchText } from './sessionSearchPeople';
import { desktop1440Globals } from '../message/messageStoryShell';
import './sessionsList.styles.scss';

/**
 * FE#2718 (Frank, 2 Dec 2026): in the handover search, mark a name on a
 * found card — the counsellor in "Berater:in: …" or the advice seeker's
 * name — and the chat's bar over marked text (the one behind "Antworten")
 * offers "Suche verfeinern" and "Neue Suche mit diesem Begriff". The search
 * field is the real `SessionsListToolbar`; the cards are the real
 * `SessionListItemComponent` in batch mode, listed the way `SessionsList`
 * filters them.
 */

const VIEWER_ID = 'consultant-storybook';
const MARGE = { id: 'consultant-marge', name: 'Marge Simpson' };
const HOMER = { id: 'consultant-homer', name: 'Homer Simpson' };

const cases = [
	{ id: 7001, asker: 'carlotta-mainz', counsellor: MARGE },
	{ id: 7002, asker: 'carlotta-bingen', counsellor: MARGE },
	{ id: 7003, asker: 'carlotta-mainz', counsellor: HOMER },
	{ id: 7004, asker: 'carlotta-worms', counsellor: HOMER },
	{ id: 7005, asker: 'carlotta-alzey', counsellor: MARGE }
];

const listItems: ListItemInterface[] = cases.map((demoCase) => ({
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
		matrixRoomId: `storybook-select-search-room-${demoCase.id}`,
		askerMatrixUserId: `asker-${demoCase.id}`,
		lastMessage: '',
		messagesRead: true
	}
}));

/** A locked case the viewer may ask for, as the search endpoint reports it. */
const lockedStatus: CandidateRowStatus = {
	invalidatedAt: 0,
	lockedStatus: {
		status: 'NOT_REQUESTED',
		canViewContent: false,
		hasRequest: false
	}
};

type BoardProps = {
	initialSearch?: string;
	/** What the search field reports, for the play functions. */
	onSearchChange: (value: string) => void;
};

const SelectToSearchBoard = ({
	initialSearch = 'Carlotta',
	onSearchChange
}: BoardProps) => {
	const { t } = useTranslation();
	seedMatrixRoom(0);
	const [search, setSearchState] = useState(initialSearch);
	const setSearch = (value: string) => {
		setSearchState(value);
		onSearchChange(value);
	};
	const roleLabels = [
		t('caseHandover.batch.menu.askerRole'),
		t('caseHandover.batch.menu.counsellorRole')
	];
	const shown = listItems.filter((item) =>
		sessionMatchesSearchText(item, undefined, search)
	);

	return (
		<RuntimeSessionProviders sessions={listItems} viewerId={VIEWER_ID}>
			{/* The real list shell (SessionsListWrapper → SessionsList):
			    one shell surface behind toolbar and cards, no own paint. */}
			<div
				className="sessionsList__wrapper"
				style={{ width: 400, height: '100vh' }}
			>
				<div className="sessionsList__innerWrapper">
					<SessionsListToolbar
						translate={t}
						searchValue={search}
						onSearchChange={setSearch}
						onSearchReset={() => setSearch('')}
						activeChip={null}
						onChipToggle={() => undefined}
						showConsultantActions
						showCreateGroupChatAction={false}
						showSupervisionChip={false}
						createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
						archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
						archiveTabActive={false}
						createGroupChatActive={false}
					/>
					<div className="sessionsList__scrollArea">
						<div
							className="sessionsList__scrollContainer sessionsList__scrollContainer--hasToolbar"
							role="list"
							aria-label={`Suchergebnis „${search}“`}
						>
							<SelectionSearchLayer
								enabled
								roleLabels={roleLabels}
								onRefine={(text) =>
									setSearch(refineSearchQuery(search, text))
								}
								onNewSearch={setSearch}
							>
								{shown.map((item, index) => (
									<div
										key={item.session.id}
										data-testid={`case-${item.session.id}`}
									>
										<RuntimeSessionCard
											session={item}
											index={index}
											grouped
											isGroupStart={index === 0}
											isGroupEnd={
												index === shown.length - 1
											}
											caseHandoverRowStatus={lockedStatus}
											caseHandoverBatchMode
											caseHandoverMatchedRole={caseHandoverMatchedRole(
												buildExtendedSession(item, ''),
												{ query: search }
											)}
											onCaseHandoverSelect={() =>
												undefined
											}
										/>
									</div>
								))}
							</SelectionSearchLayer>
						</div>
					</div>
				</div>
			</div>
		</RuntimeSessionProviders>
	);
};

const meta = {
	component: SelectToSearchBoard,
	args: { onSearchChange: fn() },
	globals: desktop1440Globals,
	parameters: {
		layout: 'fullscreen',
		router: { initialPath: '/sessions/consultant/sessionView' },
		docs: {
			description: {
				component:
					'FE#2718: mark a name on a found handover card (desktop) and the chat\'s bar over marked text offers **Suche verfeinern** (the name joins the search: "Carlotta + Marge Simpson", every term narrows) and **Neue Suche mit diesem Begriff**. Escape closes it; phones get nothing.'
			}
		}
	}
} satisfies Meta<typeof SelectToSearchBoard>;

export default meta;
type Story = StoryObj<typeof meta>;

const cardOf = (canvasElement: HTMLElement, id: number) =>
	canvasElement.querySelector<HTMLElement>(`[data-testid="case-${id}"]`)!;

const counsellorLineOf = (canvasElement: HTMLElement, id: number) =>
	cardOf(canvasElement, id).querySelector<HTMLElement>(
		'.sessionsListItem__whoIsWhoLine[data-role="counsellor"]'
	)!;

/** Marks `text` in `element` the way a mouse does: select, then release. */
const markText = (element: HTMLElement, text: string) => {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
	let node = walker.nextNode();
	while (node && !node.textContent?.includes(text)) node = walker.nextNode();
	if (!node) throw new Error(`"${text}" is not in the element`);
	const start = node.textContent!.indexOf(text);
	const range = document.createRange();
	range.setStart(node, start);
	range.setEnd(node, start + text.length);
	const selection = window.getSelection()!;
	selection.removeAllRanges();
	selection.addRange(range);
	element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
};

/**
 * Every listed card is an ordinary found card: none is open or active, and
 * each shows the list's own card colour (as `OrdinaryCardLook` in
 * CaseHandoverSelectionPane.stories asserts), not a white override.
 */
const expectOrdinaryCards = async (canvasElement: HTMLElement) => {
	const probe = document.createElement('div');
	probe.style.backgroundColor = 'var(--m3-surface-container-high, #eae7e8)';
	document.body.append(probe);
	const cardColour = getComputedStyle(probe).backgroundColor;
	probe.remove();
	const cards = Array.from(
		canvasElement.querySelectorAll<HTMLElement>(
			'[data-cy="session-list-item"]'
		)
	);
	await expect(cards.length).toBeGreaterThan(0);
	for (const card of cards) {
		await expect(card).not.toHaveClass('sessionsListItem--active');
		await expect(card).not.toHaveClass('sessionsListItem--beforeActive');
		await expect(card).not.toHaveClass('sessionsListItem--afterActive');
		await expect(
			card.querySelector('.sessionsListItem--caseHandoverLocked')
		).toBeNull();
		const content = card.querySelector<HTMLElement>(
			'.sessionsListItem__content'
		)!;
		await expect(getComputedStyle(content).backgroundColor).toBe(
			cardColour
		);
	}
};

const bar = () =>
	document.querySelector<HTMLElement>('[data-cy="selection-search-bar"]');

const openBarOnMarge = async (canvasElement: HTMLElement) => {
	await waitFor(() =>
		expect(counsellorLineOf(canvasElement, 7001)).toBeVisible()
	);
	markText(counsellorLineOf(canvasElement, 7001), 'Marge Simpson');
	await waitFor(() => expect(bar()).toBeVisible());
};

/** Before: the search lists Carlotta's cases; nothing is marked, no bar. */
export const FoundCards: Story = {
	play: async ({ canvas }) => {
		await expect(canvas.getByRole('searchbox')).toHaveValue('Carlotta');
		await expect(
			await canvas.findAllByText('Berater:in: Marge Simpson')
		).toHaveLength(3);
		await expect(bar()).toBeNull();
	}
};

/** "Marge Simpson" marked on the first card: the bar stands over it. */
export const NameMarked: Story = {
	play: async ({ canvasElement }) => {
		await openBarOnMarge(canvasElement);
		const toolbar = bar()!;
		await expect(toolbar).toHaveAttribute('role', 'toolbar');
		await expect(
			toolbar.querySelector('[aria-label="Suche verfeinern"]')
		).toBeVisible();
		await expect(
			toolbar.querySelector(
				'[aria-label="Neue Suche mit diesem Begriff"]'
			)
		).toBeVisible();
		// Over the marked name, not somewhere else on the page.
		const name = counsellorLineOf(
			canvasElement,
			7001
		).getBoundingClientRect();
		const box = toolbar.getBoundingClientRect();
		await expect(box.bottom).toBeLessThanOrEqual(name.top);
		// The click that ends the marking does not open the case.
		counsellorLineOf(canvasElement, 7001).dispatchEvent(
			new MouseEvent('click', { bubbles: true })
		);
		await expectOrdinaryCards(canvasElement);
		const center = box.left + box.width / 2;
		await expect(center).toBeGreaterThanOrEqual(name.left);
		await expect(center).toBeLessThanOrEqual(name.right);
	}
};

/** "Suche verfeinern": only Marge's Carlotta cases stay. */
export const RefineSearch: Story = {
	play: async ({ canvas, canvasElement, args, userEvent }) => {
		await openBarOnMarge(canvasElement);
		await userEvent.click(
			bar()!.querySelector<HTMLElement>(
				'[aria-label="Suche verfeinern"]'
			)!
		);
		await expect(args.onSearchChange).toHaveBeenCalledWith(
			'Carlotta + Marge Simpson'
		);
		await expect(canvas.getByRole('searchbox')).toHaveValue(
			'Carlotta + Marge Simpson'
		);
		await waitFor(() =>
			expect(canvas.queryByText('Berater:in: Homer Simpson')).toBeNull()
		);
		await expect(
			canvas.getAllByText('Berater:in: Marge Simpson')
		).toHaveLength(3);
		await expect(bar()).toBeNull();
		// Marking and refining opened no case.
		await expectOrdinaryCards(canvasElement);
	}
};

/** "Neue Suche mit diesem Begriff": the search is Homer only. */
export const NewSearch: Story = {
	args: { initialSearch: 'Carlotta' },
	play: async ({ canvas, canvasElement, args, userEvent }) => {
		await waitFor(() =>
			expect(counsellorLineOf(canvasElement, 7003)).toBeVisible()
		);
		// The whole line, label included: the label stays out of the search.
		markText(
			counsellorLineOf(canvasElement, 7003),
			'Berater:in: Homer Simpson'
		);
		await waitFor(() => expect(bar()).toBeVisible());
		await userEvent.click(
			bar()!.querySelector<HTMLElement>(
				'[aria-label="Neue Suche mit diesem Begriff"]'
			)!
		);
		await expect(args.onSearchChange).toHaveBeenCalledWith('Homer Simpson');
		await expect(canvas.getByRole('searchbox')).toHaveValue(
			'Homer Simpson'
		);
		await waitFor(() =>
			expect(canvas.queryByText('Berater:in: Marge Simpson')).toBeNull()
		);
	}
};

/** Keyboard: Tab into the bar, arrows between its actions, Escape closes. */
export const KeyboardAndEscape: Story = {
	play: async ({ canvasElement, args, userEvent }) => {
		await openBarOnMarge(canvasElement);
		cardOf(canvasElement, 7001)
			.querySelector<HTMLElement>('[data-cy="session-list-item"]')
			?.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })
			);
		const refine = bar()!.querySelector<HTMLElement>(
			'[aria-label="Suche verfeinern"]'
		)!;
		await waitFor(() => expect(refine).toHaveFocus());
		await userEvent.keyboard('{ArrowRight}');
		await expect(
			bar()!.querySelector('[aria-label="Neue Suche mit diesem Begriff"]')
		).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await waitFor(() => expect(bar()).toBeNull());
		await expect(args.onSearchChange).not.toHaveBeenCalled();
	}
};
