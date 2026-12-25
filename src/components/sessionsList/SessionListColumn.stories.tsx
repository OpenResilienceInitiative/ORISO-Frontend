import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useTranslation } from 'react-i18next';
import { expect, fireEvent, waitFor } from 'storybook/test';
import { SessionsListToolbar } from './SessionsListToolbar';
import { ResizableHandle } from './ResizableHandle';
import { SESSIONS_LIST_RESIZE } from './sessionsListResize.constants';
import {
	adjustListWidthUpward,
	scaledExpandedSnap,
	textScaledListBounds
} from './textScaledListBounds';
import { usePersonalTextScale } from '../../hooks/usePersonalTextScale';
import {
	maxListWidthBesidePanel,
	resolveStageLayout,
	STAGE_LAYOUT
} from '../chatStage/stageLayout';
import type { SessionToolbarChipFilter } from './sessionToolbarFilters';
import { EmptyState } from '../emptyState/EmptyState';
import { MenuVerticalIcon } from '../../resources/img/icons';
import { MessageAvatar } from '../message/MessageAvatar';
import { UserAvatar } from '../message/UserAvatar';
import { SessionRailPill } from './SessionRailPill';
import { getSessionRailMarks } from './sessionRailState';
import { formatMessagePersonName } from '../message/messageNameUtils';
import teamImage from '../../resources/img/illustrations/Team.svg';
import nearbyConversationIcon from '../../resources/img/icons/chatroom/nearby_conv_type_200.svg';
import './sessionsList.styles.scss';
import '../sessionsListItem/sessionsListItem.styles.scss';
import './sessionRailPill.styles.scss';

const APP_ORISO_CHAT_FIGMA_URL =
	'https://www.figma.com/design/L2mOFNSGdxPPx1XA4HFAog/App.Oriso?node-id=316-17725&t=XHH5HQNmA8DUWl2U-0';
const ORISO_M3_FIGMA_URL =
	'https://www.figma.com/design/RTUi1rcrEWECXz8rNFmj7Q/Design-System-M3_ORISO?node-id=60853-24182&p=f&t=ieIskw4Lz5hlc7iM-0';

/** Story shell only — no spacing/radius overrides; production classes own layout. */
const columnShell: React.CSSProperties = {
	maxWidth: 420,
	minHeight: 560,
	margin: '0 auto',
	position: 'relative'
};

function DemoCard({
	active = false,
	beforeActive = false,
	afterActive = false,
	topic,
	postcode,
	user,
	subject,
	team = false,
	groupStart = true,
	groupEnd = true
}: {
	active?: boolean;
	beforeActive?: boolean;
	afterActive?: boolean;
	topic: string;
	postcode?: string;
	user: string;
	subject: string;
	team?: boolean;
	/** Grouping flags `SessionsList` sets outside the rail: inactive rows
	 *  join into one block, the active row stands out as its own card. */
	groupStart?: boolean;
	groupEnd?: boolean;
}) {
	const displayName = formatMessagePersonName(undefined, user);

	return (
		<div
			className={[
				'sessionsListItem',
				active && 'sessionsListItem--active',
				beforeActive && 'sessionsListItem--beforeActive',
				afterActive && 'sessionsListItem--afterActive',
				'sessionsListItem--grouped',
				groupStart && 'sessionsListItem--groupStart',
				groupEnd && 'sessionsListItem--groupEnd'
			]
				.filter(Boolean)
				.join(' ')}
		>
			<div className="sessionsListItem__content">
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__rowLeft">
						{postcode !== undefined ? (
							<div className="sessionsListItem__topicPostcodeGroup">
								<div className="sessionsListItem__topic">
									{topic}
								</div>
								<div className="sessionsListItem__postcode">
									{postcode}
								</div>
							</div>
						) : (
							<>
								<div className="sessionsListItem__topic">
									{topic}
								</div>
								<div className="sessionsListItem__consultingType" />
							</>
						)}
					</div>
					<div className="sessionsListItem__rowRight">
						<div className="sessionsListItem__date">18.3.2026</div>
						<button
							type="button"
							className="sessionsListItem__menuIcon"
							aria-label="Chatraum Einstellungen"
						>
							<MenuVerticalIcon />
						</button>
					</div>
				</div>
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__icon">
						<MessageAvatar
							isGroup={team}
							isSystemNotification={false}
							userId={user}
							username={user}
							displayName={displayName}
							size={32}
						/>
					</div>
					<div className="sessionsListItem__username">
						{displayName}
					</div>
				</div>
				<div className="sessionsListItem__row">
					<div className="sessionsListItem__subject">{subject}</div>
					{team ? (
						<div className="sessionsListItem__consultingTypeIcon">
							<img
								src={teamImage}
								alt=""
								className="sessionsListItem__consultingTypeIcon--team"
							/>
						</div>
					) : (
						<div className="sessionsListItem__consultingTypeIcon sessionsListItem__consultingTypeIcon--nearby">
							<span
								className="sessionsListItem__consultingTypeIcon--kindIcon"
								aria-hidden="true"
								style={
									{
										'--kind-icon-url': `url("${nearbyConversationIcon}")`
									} as React.CSSProperties
								}
							/>
							<span className="sessionsListItem__consultingTypeIcon--nearbyLabel">
								Mail
							</span>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

function ColumnShell({ children }: { children: React.ReactNode }) {
	return (
		<div className="sessionsList__wrapper" style={columnShell}>
			<div className="sessionsList__innerWrapper">{children}</div>
		</div>
	);
}

function CardScroll({ children }: { children: React.ReactNode }) {
	return (
		<div className="sessionsList__scrollArea">
			<div className="sessionsList__scrollContainer sessionsList__scrollContainer--hasToolbar">
				{children}
			</div>
		</div>
	);
}

function FullColumnPlayground() {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	const [chip, setChip] = useState<SessionToolbarChipFilter | null>('groups');

	return (
		<ColumnShell>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={chip}
				onChipToggle={(c) => setChip((p) => (p === c ? null : c))}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
			/>
			<CardScroll>
				<DemoCard
					beforeActive
					topic="kein Thema gewählt"
					user="Group Test"
					subject="Sie haben den Chat erstellt."
					team
				/>
				<DemoCard
					active
					groupStart={false}
					groupEnd={false}
					topic="Familienberatung"
					postcode="12345"
					user="testuser@example.invalid"
					subject="So geht es weiter"
				/>
				<DemoCard
					afterActive
					topic="Suchtberatung"
					postcode="80331"
					user="max.mustermann"
					subject="Letzte Nachricht Vorschau"
				/>
			</CardScroll>
		</ColumnShell>
	);
}

const meta: Meta = {
	title: 'Components/Session/List/Session list column',
	tags: ['autodocs'],
	parameters: {
		layout: 'fullscreen',
		design: [
			{
				type: 'figma',
				name: 'App.Oriso consultant chat',
				url: APP_ORISO_CHAT_FIGMA_URL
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
					'**Composite:** toolbar + sample cards using production `sessionsList*` / `sessionsListItem*` classes ' +
					'(6px active gap, 24px stacked corners, MessageAvatar username row, #597 selected `2px --m3-primary`). ' +
					'Does not include `ResizableHandle` or real data providers.'
			}
		}
	}
};

export default meta;
type Story = StoryObj<typeof meta>;

const grayGalleryBackground = { backgrounds: { value: 'gray' } };

export const ToolbarAndCards: Story = {
	globals: grayGalleryBackground,
	render: () => <FullColumnPlayground />
};

function ToolbarCreateChatColumn() {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	return (
		<ColumnShell>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={null}
				onChipToggle={() => {}}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip={false}
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive
			/>
			<CardScroll>
				<DemoCard
					topic="Familienberatung"
					postcode="10115"
					user="other.user"
					subject="…"
				/>
			</CardScroll>
		</ColumnShell>
	);
}

export const ToolbarCreateChatAndCards: Story = {
	globals: grayGalleryBackground,
	render: () => <ToolbarCreateChatColumn />,
	play: async ({ canvasElement }) => {
		const createActions = canvasElement.querySelectorAll(
			'a[href="/sessions/consultant/sessionView/createGroupChat"]'
		);
		await expect(createActions).toHaveLength(1);
		await expect(createActions[0]).toBeVisible();
		await expect(
			canvasElement
				.querySelector('.sessionsList__scrollContainer')!
				.getBoundingClientRect().height
		).toBeGreaterThan(0);
		await expect(canvasElement.querySelector('.createChatItem')).toBeNull();
		const card = canvasElement.querySelector('.sessionsListItem')!;
		await waitFor(() => expect(getComputedStyle(card).opacity).toBe('1'));
		await expect(card).toBeVisible();
	}
};

export const ToolbarCreateChatOnPhone: Story = {
	...ToolbarCreateChatAndCards,
	globals: {
		...grayGalleryBackground,
		viewport: { value: 'phone390', isRotated: false }
	}
};

/**
 * Empty column (Figma node 7108-45494). Verifies that the 1px white side
 * hairlines the stacked cards normally draw down the column edges are kept
 * when there are no conversations (`sessionsList__emptyState`).
 */
function EmptyColumn() {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	return (
		<ColumnShell>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={null}
				onChipToggle={() => {}}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip={false}
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
			/>
			<EmptyState
				className="sessionsList__emptyState"
				headline="No conversations available"
				variant="no-conversations"
			/>
		</ColumnShell>
	);
}

export const EmptyWithSideHairlines: Story = {
	globals: grayGalleryBackground,
	render: () => <EmptyColumn />
};

/*
 * ---------------------------------------------------------------------------
 * D10 (Frank, 05.09.2026): while a side pane is open the list column snaps to
 * the 80 px icon rail, because a 1280 px screen cannot host a 420 px list plus
 * two 520 px chat panes. `SessionsListWrapper` wires it in three lines
 * (`resolveStageLayout` → width → the handle's `maxWidth`); until 07.09. the
 * behaviour was only visible in `Templates/ConsultantSessionStage` "(a)"/"(c)"
 * and in `SessionsListWrapper.railSnap.test.tsx`.
 *
 * These two stories drive the SAME pure rule and the SAME `ResizableHandle`
 * the wrapper uses. What they cannot show is the wrapper itself: `SessionsList`
 * pulls the session/consultant APIs, so a story of the wired column would sit
 * behind the "needs live data" panel. The wrapper's own guard therefore stays
 * covered by its unit test.
 * ---------------------------------------------------------------------------
 */

const RAIL_VIEWPORT = 1280;
const PERSISTED_LIST_WIDTH = 420;

/**
 * Rail rows for the snap stories. Labels are existing catalogue copy passed as
 * props — the pill never looks a key up (i18n guard, drift budget 0).
 */
const RAIL_DEMO_COPY = {
	thread: 'Thread',
	supervision: 'Supervision',
	mail: 'Mail',
	videoCall: 'Videoanruf',
	audioCall: 'Audioanruf',
	directLink: 'Direktlink',
	appointment: 'Nächster Termin: Fr 30. Okt 18:00',
	unread: 'Ungelesen'
};

const RAIL_DEMO_ROWS = [
	{
		user: 'sonnenblume_47',
		marks: getSessionRailMarks({ modality: 'AGENCY_COUNSELLING' })
	},
	{
		user: 'stiller_fuchs_ali',
		marks: getSessionRailMarks({
			modality: 'AGENCY_COUNSELLING',
			previewChannel: 'thread',
			unread: true
		})
	}
];

function SnapDemo({ panelOpen }: { panelOpen: boolean }) {
	const { t } = useTranslation();
	const [dragged, setDragged] = useState<number | null>(null);
	// Profil → Anzeige → Textgröße, read the way `SessionsListWrapper` reads
	// it; the story's `textSize` global sets it on the root.
	const textScale = usePersonalTextScale();
	// The lines of `SessionsListWrapper`: scale the bounds with the text, ask
	// the rule, take its width, cap the handle with it.
	const bounds = textScaledListBounds(textScale, RAIL_VIEWPORT);
	const layout = resolveStageLayout({
		viewportWidth: RAIL_VIEWPORT,
		listWidth: Math.min(
			adjustListWidthUpward(PERSISTED_LIST_WIDTH, bounds),
			bounds.expandedMax
		),
		panelWidth: STAGE_LAYOUT.MIN_PANE_WIDTH,
		panelOpen
	});
	// T41b (Frank, 15.09.): the snap is an offer, not a lock — the handle
	// reaches as far as two panes at their drag floor allow, and a drag past
	// the rail takes the column out of it.
	const maxWidth = panelOpen
		? Math.min(bounds.expandedMax, maxListWidthBesidePanel(RAIL_VIEWPORT))
		: bounds.expandedMax;
	const width = dragged ?? layout.listWidth;
	const rail = width <= STAGE_LAYOUT.RAIL_WIDTH && layout.listMode === 'rail';
	return (
		<div style={{ display: 'flex', height: 420 }}>
			<div
				className={`sessionsList__wrapper${
					width < SESSIONS_LIST_RESIZE.ICON_ONLY_THRESHOLD
						? ' sessionsList__wrapper--iconOnly'
						: ''
				}`}
				// `.sessionsList__wrapper` carries `flex: 1`; the app's shell is
				// not a flex row, so the story pins the basis instead.
				style={{
					flex: '0 0 auto',
					width,
					position: 'relative'
				}}
				data-cy="snap-column"
				data-list-mode={rail ? 'rail' : 'expanded'}
			>
				<SessionsListToolbar
					translate={t}
					searchValue=""
					onSearchChange={() => {}}
					activeChip={null}
					onChipToggle={() => {}}
					showConsultantActions
					showCreateGroupChatAction
					showSupervisionChip
					createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
					archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
					archiveTabActive={false}
					createGroupChatActive={false}
				/>
				<CardScroll>
					{/* The rail is not this column with its text hidden — it
					    renders its own row (Frank, 09.09.2026). Same switch
					    the wrapper uses, so the story shows what the app
					    shows on both sides of the threshold. */}
					{rail ? (
						<ul className="sessionRailList">
							{RAIL_DEMO_ROWS.map((row) => (
								<li key={row.user}>
									<SessionRailPill
										name={row.user}
										avatar={
											<UserAvatar
												userId={row.user}
												username={row.user}
												displayName={row.user}
												size="32px"
												ring={false}
											/>
										}
										marks={row.marks}
										markLabels={RAIL_DEMO_COPY}
									/>
								</li>
							))}
						</ul>
					) : (
						<>
							<DemoCard
								groupEnd={false}
								topic="Schuldnerberatung"
								postcode="55116"
								user="sonnenblume_47"
								subject="Mein Vertrag läuft im Oktober aus."
							/>
							<DemoCard
								groupStart={false}
								topic="Suchtberatung"
								postcode="80331"
								user="stiller_fuchs_ali"
								subject="Ich habe die Unterlagen jetzt zusammen."
							/>
						</>
					)}
				</CardScroll>
				<ResizableHandle
					currentWidth={width}
					onResize={setDragged}
					maxWidth={maxWidth}
					expandedSnap={scaledExpandedSnap(bounds, maxWidth)}
				/>
			</div>
			<div
				style={{
					flex: 1,
					margin: `0 ${STAGE_LAYOUT.CARD_MARGIN}px`,
					// Test instrument showing the measured width, outside the product column.
					background: 'var(--m3-surface)',
					color: 'var(--m3-on-surface)',
					borderRadius: 16,
					display: 'grid',
					placeItems: 'center',
					font: '13px system-ui'
				}}
			>
				<code data-testid="column-width">{width}px</code>
			</div>
		</div>
	);
}

/** Drag the handle 200 px to the right; return the width it settled at. */
const dragRight = async (canvasElement: HTMLElement, by: number) => {
	const handle = canvasElement.querySelector<HTMLElement>(
		'.sessionsList__resizeHandle'
	)!;
	const rect = handle.getBoundingClientRect();
	const at = {
		pointerId: 1,
		button: 0,
		clientX: rect.left + 12,
		clientY: rect.top + 40
	};
	await fireEvent.pointerDown(handle, at);
	await fireEvent.pointerMove(document, { ...at, clientX: at.clientX + by });
	await fireEvent.pointerUp(document, { ...at, clientX: at.clientX + by });
};

export const RailSnapWithPanelOpen: Story = {
	name: 'Side pane open — column opens at the rail, handle stays free (D10/T41b)',
	render: () => <SnapDemo panelOpen />,
	play: async ({ canvasElement }) => {
		// The rule itself: 1280 − 420 leaves no room for two 520 px panes.
		const layout = resolveStageLayout({
			viewportWidth: RAIL_VIEWPORT,
			listWidth: PERSISTED_LIST_WIDTH,
			panelWidth: STAGE_LAYOUT.MIN_PANE_WIDTH,
			panelOpen: true
		});
		await expect(layout.listMode).toBe('rail');
		await expect(layout.listWidth).toBe(STAGE_LAYOUT.RAIL_WIDTH);
		// What the column does with it.
		const column = canvasElement.querySelector<HTMLElement>(
			'[data-cy="snap-column"]'
		)!;
		await expect(Math.round(column.getBoundingClientRect().width)).toBe(
			STAGE_LAYOUT.RAIL_WIDTH
		);
		await expect(column.classList).toContain(
			'sessionsList__wrapper--iconOnly'
		);
		// T41b: and the reader can pull it back out — the snap opens the
		// column at the rail, it does not lock the handle there.
		await dragRight(canvasElement, 200);
		await waitFor(() =>
			expect(
				Math.round(column.getBoundingClientRect().width)
			).toBeGreaterThan(STAGE_LAYOUT.RAIL_WIDTH)
		);
		await expect(column.classList).not.toContain(
			'sessionsList__wrapper--iconOnly'
		);
		// Never so far that the two panes lose their drag floor.
		await expect(
			Math.round(column.getBoundingClientRect().width)
		).toBeLessThanOrEqual(
			Math.min(
				SESSIONS_LIST_RESIZE.EXPANDED_MAX_WIDTH,
				maxListWidthBesidePanel(RAIL_VIEWPORT)
			)
		);
	}
};

export const ExpandedWithPanelClosed: Story = {
	name: 'No side pane — column keeps its persisted width',
	render: () => <SnapDemo panelOpen={false} />,
	play: async ({ canvasElement }) => {
		const column = canvasElement.querySelector<HTMLElement>(
			'[data-cy="snap-column"]'
		)!;
		await expect(Math.round(column.getBoundingClientRect().width)).toBe(
			PERSISTED_LIST_WIDTH
		);
		await expect(column.classList).not.toContain(
			'sessionsList__wrapper--iconOnly'
		);
		// Here the handle may widen the column, up to the expanded maximum.
		await dragRight(canvasElement, 200);
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-testid="column-width"]')
					?.textContent
			).toBe(`${SESSIONS_LIST_RESIZE.EXPANDED_MAX_WIDTH}px`)
		);
	}
};

/*
 * Frank (9 Dec 2026, option A): at 150 % and 200 % text the list column was
 * still 420 px, so names and subjects were cut hard. Its bounds now grow with
 * the text size, capped at 45 % of the screen, and the person's own width is
 * raised to that floor; showing it wider does not save it.
 */
export const TextSize200: Story = {
	name: 'Text size 200 % — column grows with the text (capped)',
	globals: { textSize: '200' },
	render: () => <SnapDemo panelOpen={false} />,
	play: async ({ canvasElement }) => {
		const column = canvasElement.querySelector<HTMLElement>(
			'[data-cy="snap-column"]'
		)!;
		const bounds = textScaledListBounds(2, RAIL_VIEWPORT);
		// 420 px set by the person → raised to the scaled floor, 45 % of 1280.
		await expect(bounds.expandedMin).toBe(576);
		await waitFor(() =>
			expect(Math.round(column.getBoundingClientRect().width)).toBe(
				bounds.expandedMin
			)
		);
		await expect(column.classList).not.toContain(
			'sessionsList__wrapper--iconOnly'
		);
		// Dragging narrower than the scaled floor snaps back to it, not to 397.
		const handle = canvasElement.querySelector<HTMLElement>(
			'.sessionsList__resizeHandle'
		)!;
		const rect = handle.getBoundingClientRect();
		const at = {
			pointerId: 1,
			button: 0,
			clientX: rect.left + 12,
			clientY: rect.top + 40
		};
		await fireEvent.pointerDown(handle, at);
		await fireEvent.pointerMove(document, {
			...at,
			clientX: at.clientX - 120
		});
		await fireEvent.pointerUp(document, {
			...at,
			clientX: at.clientX - 120
		});
		await waitFor(() =>
			expect(
				canvasElement.querySelector('[data-testid="column-width"]')
					?.textContent
			).toBe(`${bounds.expandedMin}px`)
		);
	}
};
