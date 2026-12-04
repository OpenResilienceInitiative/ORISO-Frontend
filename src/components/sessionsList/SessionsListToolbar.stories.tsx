import * as React from 'react';
import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { useTranslation } from 'react-i18next';
import { SessionsListToolbar } from './SessionsListToolbar';
import type { SessionSearchPersonResult } from './SessionsListToolbar';
import {
	sessionMatchesToolbar,
	type SessionToolbarChipFilter
} from './sessionToolbarFilters';
import { buildExtendedSession } from '../../globalState/helpers/stateHelpers';
import type { ListItemInterface } from '../../globalState/interfaces/SessionsDataInterface';
import {
	desktop1440Globals,
	phone390Globals,
	tablet820Globals
} from '../message/messageStoryShell';
import {
	APP_ORISO_CHAT_FIGMA_URL,
	ORISO_M3_FIGMA_URL
} from '../storybookDesignLinks';
import {
	RuntimeSessionCard,
	RuntimeSessionProviders,
	runtimeSession
} from '../sessionsListItem/__storybook__/runtimeSessionCard';
import './sessionsList.styles.scss';
import '../session/caseHandoverCurtain.styles.scss';
import { CaseHandoverCurtainView } from '../session/CaseHandoverCurtain';
import { curtainReasons } from '../session/__storybook__/CurtainPlayground';
import { CaseHandoverReasonFullScreen } from './CaseHandoverReasonFullScreen';
import {
	describeLowContrast,
	findLowContrastText,
	paintedContrast
} from '../designTokens/textContrastContract';

const shell: React.CSSProperties = {
	backgroundColor: '#eae7e8',
	padding: 16,
	maxWidth: 520,
	margin: '0 auto'
};

type ToolbarDemoProps = {
	showConsultantActions?: boolean;
	showSupervisionChip?: boolean;
	initialChip?: SessionToolbarChipFilter | null;
	archiveTabActive?: boolean;
	createGroupChatActive?: boolean;
	initialSearch?: string;
	initialSelectedPersonIds?: string[];
	/** Case handover: the hint why a colleague may be missing (FE#1152). */
	showHandoverHint?: boolean;
	/** ADR-024 #7: cases chosen for a handover; the circle shows the count. */
	handoverCount?: number;
	onCaseHandoverOpen?: () => void;
	onSearchConfirm?: () => void;
};

const searchPeopleResultsBase: SessionSearchPersonResult[] = [
	{
		id: 'sanftes-alpaka-kala',
		name: 'Sanftes Alpaka Kala',
		subtitle: 'Suchtprobleme',
		role: 'asker',
		avatarSeed: 'sanftes-alpaka-kala',
		sessionKeys: [],
		searchText: ''
	},
	{
		id: 'ratsuchender-r3',
		name: 'Ratsuchender R3',
		subtitle: '1-1 Beratung',
		role: 'asker',
		avatarSeed: 'ratsuchender-r3',
		sessionKeys: [],
		searchText: ''
	},
	{
		id: 'ruhiges-yak-kim',
		name: 'ruhiges Yak Kim',
		subtitle: 'Familienberatung',
		role: 'asker',
		avatarSeed: 'ruhiges-yak-kim',
		sessionKeys: [],
		searchText: ''
	},
	{
		id: 'traeger-admins-caritas',
		name: 'Träger Admins Caritas',
		subtitle: 'Team Intern',
		role: 'consultant',
		avatarSeed: 'traeger-admins-caritas',
		sessionKeys: [],
		searchText: ''
	}
];

// Same haystack shape the list builds: name + role/agency line.
const searchPeopleResults = searchPeopleResultsBase.map((person) => ({
	...person,
	agencyId: 77,
	agencyName: 'Beratungsstelle Mainz',
	searchText: `${person.name} ${person.subtitle}`.toLowerCase()
}));

function SessionsListToolbarPlayground({
	showConsultantActions = true,
	showSupervisionChip = true,
	initialChip = null,
	archiveTabActive = false,
	createGroupChatActive = false,
	initialSearch = '',
	initialSelectedPersonIds = [],
	showHandoverHint = false,
	handoverCount = 0,
	onCaseHandoverOpen,
	onSearchConfirm = () => {}
}: ToolbarDemoProps) {
	const { t } = useTranslation();
	const [search, setSearch] = useState(initialSearch);
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(initialChip);
	const [selectedPersonIds, setSelectedPersonIds] = useState<string[]>(
		initialSelectedPersonIds
	);
	const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
	const [selectedTypeId, setSelectedTypeId] = useState<string | null>(null);
	const [archiveOnly, setArchiveOnly] = useState(false);
	const [selectedAgencyId, setSelectedAgencyId] = useState<string | null>(
		null
	);

	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				searchAgencyResults={[
					{ id: '77', label: 'Beratungsstelle Mainz' },
					{ id: '42', label: 'Beratungsstelle Berlin' }
				]}
				selectedAgencyId={selectedAgencyId}
				onSelectedAgencyIdChange={setSelectedAgencyId}
				searchPeopleResults={
					showHandoverHint
						? searchPeopleResults.map((person) => ({
								...person,
								eligible: person.role === 'consultant'
							}))
						: searchPeopleResults
				}
				searchPeopleEligibleOnlyWhenBlank={showHandoverHint}
				searchPeopleStatus="ready"
				searchPeopleHint={
					showHandoverHint
						? t('sessionList.toolbar.search.handoverPeopleHint')
						: undefined
				}
				selectedPersonIds={selectedPersonIds}
				onSelectedPersonIdsChange={setSelectedPersonIds}
				onSearchReset={() => {
					setSearch('');
					setSelectedPersonIds([]);
					setSelectedTopicId(null);
					setSelectedTypeId(null);
					setSelectedAgencyId(null);
					setArchiveOnly(false);
				}}
				searchTopicResults={[
					{
						id: 'schulden',
						label: 'Schulden',
						subtitle: 'Mainz 30232'
					},
					{
						id: 'suchtberatung',
						label: 'Suchtberatung',
						subtitle: 'Mainz 30232'
					}
				]}
				selectedTopicId={selectedTopicId}
				onSelectedTopicIdChange={setSelectedTopicId}
				searchTypeResults={[
					{ id: 'oneToOne', label: '1-1 Beratung' },
					{ id: 'liveChat', label: 'Live Chat' },
					{ id: 'nearby', label: 'Mail' }
				]}
				selectedTypeId={selectedTypeId}
				onSelectedTypeIdChange={setSelectedTypeId}
				searchArchiveOnly={archiveOnly}
				onSearchArchiveOnlyChange={setArchiveOnly}
				onSearchConfirm={onSearchConfirm}
				caseHandoverSelectionCount={handoverCount}
				onCaseHandoverOpen={onCaseHandoverOpen}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((prev) => (prev === chip ? null : chip))
				}
				showConsultantActions={showConsultantActions}
				showCreateGroupChatAction={showConsultantActions}
				showSupervisionChip={showSupervisionChip}
				showLiveChatChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={archiveTabActive}
				createGroupChatActive={createGroupChatActive}
				chipCounts={{
					unread: 4,
					drafts: 2,
					liveChat: 1,
					supervision: 1,
					groups: 3
				}}
			/>
		</div>
	);
}

const meta: Meta = {
	title: 'Components/Session/List/SessionsListToolbar',
	tags: ['autodocs'],
	globals: { backgrounds: { value: 'gray' } },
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
					'Consultant **MY_SESSION** list toolbar: kebab + search field and horizontal filter chips (create, archive, unread, drafts, internal group chat, supervision, conversation circle). Styling lives in `sessionsList.styles.scss` (`.sessionsListToolbar`). Uses React Router `Link` for create/archive; chips are stateful toggle buttons.'
			}
		}
	}
};

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	render: () => <SessionsListToolbarPlayground />
};

function ToolbarWithSearchPreset() {
	const { t } = useTranslation();
	const [search, setSearch] = useState('Familie');
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(null);
	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((p) => (p === chip ? null : chip))
				}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
			/>
		</div>
	);
}

export const WithSearchText: Story = {
	render: () => <ToolbarWithSearchPreset />
};

export const SearchPanelOpen: Story = {
	render: () => <SessionsListToolbarPlayground initialSearch="Ratsuch" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole('searchbox'));
	}
};

/**
 * FE#1152 — opening the search lists only the eligible colleagues, no
 * clients, and says why a colleague may be missing. Typing brings the
 * other people back.
 */
const expectHandoverHintOnOpen = async (canvasElement: HTMLElement) => {
	const canvas = within(canvasElement);
	const searchbox = canvas.getByRole('searchbox');
	await userEvent.click(searchbox);
	await expect(searchbox).toHaveValue('');
	await expect(
		await canvas.findByTestId('session-search-people-hint')
	).toBeVisible();
	await expect(
		await canvas.findByRole('checkbox', { name: /Träger Admins Caritas/ })
	).toBeVisible();
	await expect(canvas.getAllByRole('checkbox')).toHaveLength(1);
	await userEvent.type(searchbox, 'Alpaka');
	await expect(
		await canvas.findByRole('checkbox', { name: /Sanftes Alpaka Kala/ })
	).toBeVisible();
};

export const SearchOpensWithHandoverHint: Story = {
	render: () => <SessionsListToolbarPlayground showHandoverHint />,
	play: ({ canvasElement }) => expectHandoverHintOnOpen(canvasElement)
};

export const SearchOpensWithHandoverHintMobile390: Story = {
	name: 'Search opens with handover hint, phone 390',
	globals: phone390Globals,
	render: () => <SessionsListToolbarPlayground showHandoverHint />,
	play: ({ canvasElement }) => expectHandoverHintOnOpen(canvasElement)
};

export const SearchOpensWithHandoverHintTablet820: Story = {
	name: 'Search opens with handover hint, tablet 820',
	globals: tablet820Globals,
	render: () => <SessionsListToolbarPlayground showHandoverHint />,
	play: ({ canvasElement }) => expectHandoverHintOnOpen(canvasElement)
};

export const SearchOpensWithHandoverHintDesktop1440: Story = {
	name: 'Search opens with handover hint, desktop 1440',
	globals: desktop1440Globals,
	render: () => <SessionsListToolbarPlayground showHandoverHint />,
	play: ({ canvasElement }) => expectHandoverHintOnOpen(canvasElement)
};

/** FE#1725 — picking a person keeps the typed text and the panel open. */
export const SearchKeepsTextWhenPickingPerson: Story = {
	render: () => <SessionsListToolbarPlayground initialSearch="Ratsuch" />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const searchbox = canvas.getByRole('searchbox');
		await userEvent.click(searchbox);
		await userEvent.click(
			await canvas.findByRole('checkbox', { name: /Ratsuchender R3/ })
		);
		await expect(searchbox).toHaveValue('Ratsuch');
		await expect(
			canvas.getByRole('checkbox', { name: /Ratsuchender R3/ })
		).toHaveAttribute('aria-checked', 'true');
	}
};

/** FE#1725 — the X clears text, people, centre and archive-only. */
export const SearchXResetsEverything: Story = {
	render: () => (
		<SessionsListToolbarPlayground
			initialSearch="Ratsuch"
			initialSelectedPersonIds={['ratsuchender-r3']}
		/>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const searchbox = canvas.getByRole('searchbox');
		await userEvent.click(searchbox);
		await userEvent.click(
			canvas.getByRole('tab', { name: /Beratungsstelle|Counsel/ })
		);
		const [centre] = canvas.getAllByRole('radio');
		await userEvent.click(centre);
		await expect(centre).toHaveAttribute('aria-checked', 'true');
		await userEvent.click(
			canvas.getByRole('button', { name: /Suche schließen|Close search/ })
		);
		await expect(searchbox).toHaveValue('');
		await userEvent.click(searchbox);
		await userEvent.click(
			canvas.getByRole('tab', { name: /Beratungsstelle|Counsel/ })
		);
		await expect(canvas.getAllByRole('radio')[0]).toHaveAttribute(
			'aria-checked',
			'false'
		);
	}
};

export const SearchWithSelectedPeople: Story = {
	render: () => (
		<SessionsListToolbarPlayground
			initialSelectedPersonIds={[
				'sanftes-alpaka-kala',
				'ruhiges-yak-kim'
			]}
		/>
	)
};

export const DraftsFilterActive: Story = {
	render: () => <SessionsListToolbarPlayground initialChip="drafts" />
};

export const UnreadFilterActive: Story = {
	render: () => <SessionsListToolbarPlayground initialChip="unread" />
};

export const OneToOneFilterActive: Story = {
	render: () => <SessionsListToolbarPlayground initialChip="nearby" />
};

export const GroupsFilterActive: Story = {
	render: () => <SessionsListToolbarPlayground initialChip="groups" />
};

export const InternalGroupFilterActive: Story = {
	parameters: {
		docs: {
			description: {
				story: 'Shows the toolbar with the internal group chat filter chip selected.'
			}
		}
	},
	render: () => <SessionsListToolbarPlayground initialChip="internalGroup" />
};

export const SupervisionFilterActive: Story = {
	parameters: {
		docs: {
			description: {
				story: 'Shows the toolbar with the supervision filter chip selected.'
			}
		}
	},
	render: () => <SessionsListToolbarPlayground initialChip="supervision" />
};

export const ArchiveRouteActive: Story = {
	render: () => (
		<SessionsListToolbarPlayground
			archiveTabActive
			showSupervisionChip={false}
		/>
	)
};

export const CreateGroupChatRouteActive: Story = {
	render: () => <SessionsListToolbarPlayground createGroupChatActive />
};

/** No + / archive links; calendar + filters only (asker-style strip). */
/**
 * #1377 slice 4: the pinned display-filter button at the right end of the
 * chip row (dot = the effective filter is customised) and user-gated kind
 * chips — here "Gesprächskreis" and "Supervision" are suppressed because
 * their pill is off, while unread/drafts stay because they are not kinds.
 */
function ToolbarWithDisplayFilter({
	customised = true
}: {
	customised?: boolean;
}) {
	const { t } = useTranslation();
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(null);
	const [open, setOpen] = useState(false);
	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue=""
				onSearchChange={() => {}}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((prev) => (prev === chip ? null : chip))
				}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				showGroupChip
				showInternalGroupChip
				showLiveChatChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
				chipCounts={{
					unread: 4,
					drafts: 2,
					liveChat: 1,
					internalGroup: 3
				}}
				hiddenKindChips={
					customised ? { groups: true, supervision: true } : {}
				}
				displayFilter={{
					label: t('notifications.displayFilter.button'),
					customisedLabel: t(
						'notifications.displayFilter.buttonCustomised'
					),
					customised,
					open,
					controlsId: 'sessions-display-filter-dialog',
					onOpen: () => setOpen(true)
				}}
			/>
		</div>
	);
}

export const WithDisplayFilter: Story = {
	name: 'With display filter (button + gated kind chips)',
	render: () => <ToolbarWithDisplayFilter />,
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const button = canvas.getByRole('button', {
			name: 'Ansicht einstellen'
		});
		await expect(
			button.querySelector('.displayFilterButton__dot')
		).not.toBeNull();
		await expect(
			canvasElement.querySelector('[data-cy="sessions-list-chip-groups"]')
		).toBeNull();
		await expect(
			canvasElement.querySelector('[data-cy="sessions-list-chip-unread"]')
		).not.toBeNull();
	}
};

export const NoConsultantActions: Story = {
	render: () => (
		<SessionsListToolbarPlayground
			showConsultantActions={false}
			showSupervisionChip={false}
		/>
	)
};

/* ---------------------------------------------------------------------------
 * The supervision chip as a **filter** (ADR-008 list marker).
 *
 * `SupervisionFilterActive` above shows the chip in its selected state and
 * nothing else. What the chip now does — keep the rows the backend marks as
 * `supervision.supervisedByMe` and drop everything else, including rows owned
 * by another counsellor that somebody *else* supervises — had only a unit test
 * (`sessionToolbarSupervisionChip.test.ts`) and no story at all.
 *
 * These stories run the toolbar against `sessionMatchesToolbar`, the same
 * selector `SessionsList.tsx` filters with, over fixtures built by the real
 * `buildExtendedSession`. The rows are the real session cards
 * (`SessionListItemComponent`), not stand-ins (Frank 2026-09-21).
 * ------------------------------------------------------------------------- */

const SUPERVISION_VIEWER_ID = 'consultant-me';
const OTHER_COUNSELLOR_ID = 'consultant-kim';
const OTHER_SUPERVISOR_ID = 'consultant-angela';

type SupervisionRowFixture = {
	name: string;
	note: string;
	raw: ListItemInterface;
};

const supervisionRow = (
	id: number,
	name: string,
	note: string,
	consultantId: string,
	supervision?: {
		supervisedByMe?: boolean;
		supervisorConsultantIds?: string[];
		supervisorDisplayNames?: string[];
	}
): SupervisionRowFixture => ({
	name,
	note,
	raw: {
		...runtimeSession,
		consultant: {
			...runtimeSession.consultant,
			consultantId,
			id: consultantId
		},
		user: {
			...runtimeSession.user,
			username: name,
			displayName: name
		},
		session: {
			...runtimeSession.session,
			id,
			matrixRoomId: `!supervision-demo-${id}:example.org`,
			lastMessage: note,
			messagesRead: true,
			conversationType: 'AGENCY_COUNSELLING',
			...(supervision ? { supervision } : {})
		} as unknown as ListItemInterface['session']
	}
});

/**
 * Four rows, and only two of them are mine to supervise. The third is the one
 * that matters: another counsellor owns it and somebody else supervises it —
 * the old pre-marker heuristic ("any row owned by another counsellor") counted
 * exactly this row in, which is the regression these stories pin.
 */
const supervisionRows: SupervisionRowFixture[] = [
	supervisionRow(
		101,
		'Sanftes Alpaka Kala',
		'Ich supervidiere diesen Fall',
		OTHER_COUNSELLOR_ID,
		{
			supervisedByMe: true,
			supervisorConsultantIds: [SUPERVISION_VIEWER_ID],
			supervisorDisplayNames: ['Karina P']
		}
	),
	supervisionRow(
		102,
		'Ruhiges Yak Kim',
		'Ich supervidiere diesen Fall',
		OTHER_COUNSELLOR_ID,
		{
			supervisedByMe: true,
			supervisorConsultantIds: [SUPERVISION_VIEWER_ID],
			supervisorDisplayNames: ['Karina P']
		}
	),
	supervisionRow(
		103,
		'Freundlicher Igel Toni',
		'Andere Person supervidiert',
		OTHER_COUNSELLOR_ID,
		{
			supervisedByMe: false,
			supervisorConsultantIds: [OTHER_SUPERVISOR_ID],
			supervisorDisplayNames: ['Angela K']
		}
	),
	supervisionRow(
		104,
		'Mutiges Reh Nala',
		'Mein eigener Fall',
		SUPERVISION_VIEWER_ID,
		{
			supervisedByMe: false,
			supervisorConsultantIds: [],
			supervisorDisplayNames: []
		}
	)
];

const matchesSupervisionChip = (
	row: SupervisionRowFixture,
	chip: SessionToolbarChipFilter | null
) =>
	sessionMatchesToolbar(
		row.raw,
		buildExtendedSession(row.raw),
		'',
		chip,
		[],
		[],
		SUPERVISION_VIEWER_ID
	);

const SUPERVISED_BY_ME_COUNT = supervisionRows.filter((row) =>
	matchesSupervisionChip(row, 'supervision')
).length;

function SupervisionChipFilterDemo({
	initialChip = null
}: {
	initialChip?: SessionToolbarChipFilter | null;
}) {
	const { t } = useTranslation();
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(initialChip);
	const visibleRows = supervisionRows.filter((row) =>
		matchesSupervisionChip(row, activeChip)
	);

	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue=""
				onSearchChange={() => {}}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((prev) => (prev === chip ? null : chip))
				}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
				chipCounts={{ supervision: SUPERVISED_BY_ME_COUNT }}
			/>
			<RuntimeSessionProviders
				sessions={visibleRows.map((row) => row.raw)}
				viewerId={SUPERVISION_VIEWER_ID}
			>
				<div
					data-cy="supervision-filter-demo-list"
					className="sessionsList__scrollContainer"
					role="list"
					aria-label="Conversations"
					style={{ margin: '12px 0 0' }}
				>
					{visibleRows.map((row, index) => (
						<div
							key={row.name}
							data-cy="supervision-filter-demo-row"
							data-name={row.name}
						>
							<RuntimeSessionCard
								session={row.raw}
								index={index}
								// No row is open here, so all rows form one
								// block, as `SessionsList` groups them.
								grouped
								isGroupStart={index === 0}
								isGroupEnd={index === visibleRows.length - 1}
							/>
						</div>
					))}
				</div>
			</RuntimeSessionProviders>
		</div>
	);
}

const demoRowNames = (canvasElement: HTMLElement) =>
	Array.from(
		canvasElement.querySelectorAll<HTMLElement>(
			'[data-cy="supervision-filter-demo-row"]'
		)
	).map((element) => element.dataset.name);

const supervisionChipButton = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLButtonElement>(
		'[data-cy="sessions-list-chip-supervision"]'
	)!;

export const SupervisionChipNoFilter: Story = {
	name: 'Supervision chip — no filter active (every row)',
	parameters: {
		docs: {
			description: {
				story: 'Nothing selected: all four rows stay. The chip already carries its count, so the number of supervised conversations is readable before anyone filters.'
			}
		}
	},
	render: () => <SupervisionChipFilterDemo />,
	play: async ({ canvasElement }) => {
		await expect(demoRowNames(canvasElement).length).toBe(
			supervisionRows.length
		);
		await expect(
			supervisionChipButton(canvasElement).getAttribute('aria-pressed')
		).toBe('false');
	}
};

export const SupervisionChipFiltersList: Story = {
	name: 'Supervision chip — active, keeps only supervisedByMe rows',
	parameters: {
		docs: {
			description: {
				story: 'Pressing the chip filters through `sessionMatchesToolbar`. Only the rows the backend marks `supervision.supervisedByMe` survive — "Freundlicher Igel Toni" is owned by another counsellor **and** supervised by someone else, so it drops out. That row is the whole difference between the marker and the old heuristic.'
			}
		}
	},
	render: () => <SupervisionChipFilterDemo />,
	play: async ({ canvasElement }) => {
		const chip = supervisionChipButton(canvasElement);
		await expect(demoRowNames(canvasElement).length).toBe(4);

		await userEvent.click(chip);

		await waitFor(() =>
			expect(chip.getAttribute('aria-pressed')).toBe('true')
		);
		await waitFor(() =>
			expect(demoRowNames(canvasElement)).toEqual([
				'Sanftes Alpaka Kala',
				'Ruhiges Yak Kim'
			])
		);

		// Pressing it again releases the filter — the chip is a toggle.
		await userEvent.click(chip);
		await waitFor(() => expect(demoRowNames(canvasElement).length).toBe(4));
	}
};

export const SupervisionChipWithCount: Story = {
	name: 'Supervision chip — active with hit count',
	parameters: {
		docs: {
			description: {
				story: 'The count badge and the filtered list are the same number, computed from the same selector — a badge that drifts from what the filter returns is worse than no badge.'
			}
		}
	},
	render: () => <SupervisionChipFilterDemo initialChip="supervision" />,
	play: async ({ canvasElement }) => {
		const badge = supervisionChipButton(canvasElement).querySelector(
			'.sessionsListToolbar__chipBadge'
		);
		await expect(badge?.textContent).toBe(String(SUPERVISED_BY_ME_COUNT));
		await expect(demoRowNames(canvasElement).length).toBe(
			SUPERVISED_BY_ME_COUNT
		);
	}
};

export const SupervisionChipMobile390: Story = {
	name: 'Supervision chip — active, phone 390',
	globals: phone390Globals,
	parameters: {
		docs: {
			description: {
				story: 'The chip strip scrolls horizontally on a phone. The selected supervision chip keeps its label and badge at 390px instead of collapsing to the icon-only form the unselected chips use.'
			}
		}
	},
	render: () => <SupervisionChipFilterDemo initialChip="supervision" />,
	play: async ({ canvasElement }) => {
		const chip = supervisionChipButton(canvasElement);
		await expect(chip.getAttribute('aria-pressed')).toBe('true');
		await expect(chip.className).not.toContain(
			'sessionsListToolbar__chip--iconOnly'
		);
		const label = chip.querySelector<HTMLElement>(
			'.sessionsListToolbar__chipLabel'
		)!;
		await waitFor(() =>
			expect(label.getBoundingClientRect().width).toBeGreaterThan(0)
		);
		// Frank 2026-09-21: the selected chip scrolls itself fully into view.
		const scroller = canvasElement.querySelector<HTMLElement>(
			'[data-cy="sessions-list-chips"]'
		)!;
		await waitFor(
			() => {
				const box = scroller.getBoundingClientRect();
				const rect = chip.getBoundingClientRect();
				// 1px slack for sub-pixel chip widths.
				expect(rect.left).toBeGreaterThanOrEqual(box.left - 1);
				expect(rect.right).toBeLessThanOrEqual(box.right + 1);
			},
			{ timeout: 2000 }
		);
		await expect(demoRowNames(canvasElement).length).toBe(
			SUPERVISED_BY_ME_COUNT
		);
	}
};

/**
 * Frank 2026-11-30: the filter icons scroll three ways — arrow buttons
 * (round buttons only, no hard-edged strip), dragging with the mouse and
 * two fingers on a trackpad — and sit close under the search field.
 */
const narrowRow = (canvasElement: HTMLElement) => {
	const scroller = canvasElement.querySelector<HTMLElement>(
		'[data-cy="sessions-list-chips"]'
	)!;
	return scroller;
};

const pointer = (
	target: Element,
	type: string,
	clientX: number,
	clientY: number,
	buttons: number
) =>
	target.dispatchEvent(
		new PointerEvent(type, {
			bubbles: true,
			cancelable: true,
			composed: true,
			pointerId: 7,
			pointerType: 'mouse',
			isPrimary: true,
			button: 0,
			buttons,
			clientX,
			clientY
		})
	);

export const FilterRowScrollsThreeWays: Story = {
	name: 'Filter row — narrow list: drag, two fingers, bare arrows (desktop)',
	render: () => (
		<div style={{ width: 360 }}>
			<SessionsListToolbarPlayground />
		</div>
	),
	play: async ({ canvasElement }) => {
		const scroller = narrowRow(canvasElement);
		await waitFor(() =>
			expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth)
		);

		// Close under the search field: at most half of the old 20 px.
		const field = canvasElement
			.querySelector<HTMLElement>('.sessionsListToolbar__search')!
			.getBoundingClientRect();
		const firstChip = scroller
			.querySelector<HTMLElement>('.sessionsListToolbar__chip')!
			.getBoundingClientRect();
		await expect(firstChip.top - field.bottom).toBeLessThanOrEqual(10);

		// Drag with the mouse: the row follows, the chip under it is not toggled.
		const chip = scroller.querySelectorAll<HTMLElement>(
			'.sessionsListToolbar__chip'
		)[2];
		const box = chip.getBoundingClientRect();
		const y = box.top + box.height / 2;
		const pressedBefore = chip.getAttribute('aria-pressed');
		pointer(chip, 'pointerdown', box.left + 10, y, 1);
		pointer(chip, 'pointermove', box.left - 20, y, 1);
		pointer(chip, 'pointermove', box.left - 60, y, 1);
		await expect(scroller.dataset.dragging).toBe('true');
		pointer(scroller, 'pointerup', box.left - 60, y, 0);
		chip.click();
		await expect(scroller.scrollLeft).toBeGreaterThanOrEqual(39);
		await expect(scroller.dataset.dragging).toBeUndefined();
		await expect(chip.getAttribute('aria-pressed')).toBe(pressedBefore);

		// Two fingers over an arrow button still move the row.
		const previous = await within(canvasElement).findByRole('button', {
			name: /zurück|previous|vorherig/i
		});
		const before = scroller.scrollLeft;
		previous.dispatchEvent(
			new WheelEvent('wheel', { bubbles: true, deltaX: -30, deltaY: 0 })
		);
		await waitFor(() =>
			expect(scroller.scrollLeft).toBeLessThan(before - 20)
		);

		// Round buttons only: no translucent strip behind them.
		const strip = previous.parentElement!;
		await expect(getComputedStyle(strip, '::before').content).toBe('none');
	}
};

export const FilterRowNarrowPhone: Story = {
	name: 'Filter row — close under the search field (phone 390)',
	globals: phone390Globals,
	render: () => <SessionsListToolbarPlayground />,
	play: async ({ canvasElement }) => {
		const field = canvasElement
			.querySelector<HTMLElement>('.sessionsListToolbar__search')!
			.getBoundingClientRect();
		const firstChip = narrowRow(canvasElement)
			.querySelector<HTMLElement>('.sessionsListToolbar__chip')!
			.getBoundingClientRect();
		await expect(firstChip.top - field.bottom).toBeLessThanOrEqual(10);
	}
};

/** Frank 2026-09-16: compact text pills, auto-sort puts Mail (2) first. */
export const TextViewAutoSorted: Story = {
	render: () => <ToolbarChipMenuPreset view="text" />
};

/**
 * The Träger switched Gesprächskreise off while one still exists: the
 * groups chip stays as a locked pill; its click reports to the list.
 */
export const TraegerDeactivatedCircle: Story = {
	render: () => <ToolbarChipMenuPreset deactivatedGroups />
};

function ToolbarChipMenuPreset({
	view = 'icons',
	deactivatedGroups = false
}: {
	view?: 'icons' | 'text';
	deactivatedGroups?: boolean;
}) {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((p) => (p === chip ? null : chip))
				}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				showGroupChip={!deactivatedGroups}
				showInternalGroupChip
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
				chipCounts={{ unread: 3, drafts: 1, nearby: 2, groups: 1 }}
				chipView={view}
				chipAutoSort
				deactivatedKindChips={deactivatedGroups ? { groups: true } : {}}
				deactivatedChipLabel={(name) =>
					`${name} (vom Träger abgeschaltet)`
				}
				onDeactivatedChipClick={() =>
					setNotice(
						'Gesprächskreis ist für Ihren Träger abgeschaltet. Bestehende Gespräche bleiben sichtbar, bis sie archiviert sind; neue können nicht angelegt werden.'
					)
				}
				displayFilter={{
					label: 'Ansicht einstellen',
					customisedLabel: 'Filter angepasst',
					customised: false,
					open: false,
					controlsId: 'sessions-display-filter-dialog',
					onOpen: () => undefined
				}}
			/>
			{notice && (
				<p role="status" style={{ margin: '12px 16px', fontSize: 14 }}>
					{notice}
				</p>
			)}
		</div>
	);
}

/**
 * FE#2546 (Frank, 2026-11-25): conversations that came in through a
 * Direkteinladung are Mail-Beratung. They count under "Mail"; the toolbar has
 * no chip of their own any more (FE#1952's "Direktlinks" chip is gone).
 */
function ToolbarWithDirectLinks() {
	const { t } = useTranslation();
	const [search, setSearch] = useState('');
	const [activeChip, setActiveChip] =
		useState<SessionToolbarChipFilter | null>(null);
	return (
		<div style={shell}>
			<SessionsListToolbar
				translate={t}
				searchValue={search}
				onSearchChange={setSearch}
				activeChip={activeChip}
				onChipToggle={(chip) =>
					setActiveChip((p) => (p === chip ? null : chip))
				}
				showConsultantActions
				showCreateGroupChatAction
				showSupervisionChip
				chipView="labels"
				// One mail case and two direct-invitation cases: all three are Mail.
				chipCounts={{ unread: 3, drafts: 0, nearby: 3 }}
				createGroupChatPath="/sessions/consultant/sessionView/createGroupChat"
				archiveTabPath="/sessions/consultant/sessionView?sessionListTab=archive"
				archiveTabActive={false}
				createGroupChatActive={false}
			/>
		</div>
	);
}

export const DirectInvitationsCountAsMail: Story = {
	name: 'Direct invitations count as Mail (FE#2546)',
	render: () => <ToolbarWithDirectLinks />,
	play: async ({ canvasElement }) => {
		await expect(
			canvasElement.querySelector(
				'[data-cy="sessions-list-chip-direct-links"]'
			)
		).toBeNull();
		const mail = canvasElement.querySelector(
			'[data-cy="sessions-list-chip-nearby"]'
		);
		await expect(mail).not.toBeNull();
		await expect(mail!.textContent).toContain('3');
	}
};

/**
 * P0 dark mode (2026-11-25): the search field and the filter circles were
 * light literals in every scheme, under icons that turn light in dark mode
 * (1.2:1). Icons reach 3:1, text 4.5:1.
 */
export const DefaultDark: Story = {
	name: 'Default — dark, search field and filters readable',
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } },
	render: () => <SessionsListToolbarPlayground />,
	play: async ({ canvasElement }) => {
		await waitFor(
			() => {
				const found = canvasElement.querySelectorAll(
					'.sessionsListToolbar__iconSvg, .sessionsListToolbar__chipIconSvg'
				);
				expect(found.length).toBeGreaterThan(0);
				const weak = Array.from(found)
					.map((icon) => paintedContrast(icon))
					.filter((value) => value < 3);
				expect(weak).toEqual([]);
			},
			{ timeout: 5000 }
		);
		await expect(
			describeLowContrast(findLowContrastText(canvasElement))
		).toEqual([]);
	}
};

/* ADR-024 #7 — Circle Select carries the handover selection. */

const openHandoverSpy = fn();
const confirmSearchSpy = fn();

const handoverCircleOf = (canvasElement: HTMLElement) =>
	canvasElement.querySelector<HTMLButtonElement>(
		'[data-cy="sessions-list-search-handover"]'
	);

/**
 * The circle sits inside the search field's line, shows the count as a
 * number (not colour alone) and is a 40 px target.
 */
const expectHandoverCircle = async (
	canvasElement: HTMLElement,
	count: number
) => {
	const circle = await waitFor(() => {
		const found = handoverCircleOf(canvasElement);
		expect(found).toBeTruthy();
		return found!;
	});
	await expect(circle.getAttribute('aria-label')).toContain(String(count));
	const badge = circle.querySelector<HTMLElement>(
		'.sessionsListToolbar__searchHandoverCount'
	)!;
	await expect(badge).toBeVisible();
	await expect(badge.textContent).toBe(String(count));
	const box = circle.getBoundingClientRect();
	await expect(box.width).toBe(40);
	await expect(box.height).toBe(40);
	const field = canvasElement
		.querySelector<HTMLElement>('.sessionsListToolbar__searchInner')!
		.getBoundingClientRect();
	await expect(box.right).toBeLessThanOrEqual(field.right + 0.5);
	await expect(box.top).toBeGreaterThanOrEqual(field.top - 0.5);
	await expect(box.bottom).toBeLessThanOrEqual(field.bottom + 0.5);
	return circle;
};

const circleSelectPlay = async ({
	canvasElement
}: {
	canvasElement: HTMLElement;
}) => {
	openHandoverSpy.mockClear();
	confirmSearchSpy.mockClear();
	const canvas = within(canvasElement);
	// Closed menu: the circle stays beside the clear X, and covers no part of it.
	const closedCircle = await expectHandoverCircle(canvasElement, 3);
	const clear = canvasElement.querySelector<HTMLElement>(
		'.sessionsListToolbar__searchActionButton'
	)!;
	await expect(clear).not.toBeNull();
	const clearBox = clear.getBoundingClientRect();
	await expect(clearBox.right).toBeLessThanOrEqual(
		closedCircle.getBoundingClientRect().left + 0.5
	);
	await expect(
		clear.contains(
			document.elementFromPoint(
				clearBox.left + clearBox.width / 2,
				clearBox.top + clearBox.height / 2
			)
		)
	).toBe(true);
	// Open menu with a search to confirm (Shazia on #2708): the check stands
	// beside the circle, neither covers the other, and it confirms the search.
	const searchbox = canvas.getByRole('searchbox');
	await userEvent.click(searchbox);
	const confirm = canvasElement.querySelector<HTMLElement>(
		'[data-cy="sessions-list-search-confirm"]'
	)!;
	const besideCircle = await expectHandoverCircle(canvasElement, 3);
	await expect(confirm.getBoundingClientRect().right).toBeLessThanOrEqual(
		besideCircle.getBoundingClientRect().left + 0.5
	);
	await userEvent.click(confirm);
	await expect(confirmSearchSpy).toHaveBeenCalledTimes(1);
	await expect(openHandoverSpy).not.toHaveBeenCalled();
	// Confirmed and closed: the circle carries the selection again.
	const circle = await expectHandoverCircle(canvasElement, 3);
	await userEvent.click(circle);
	await expect(openHandoverSpy).toHaveBeenCalledTimes(1);
};

/** Desktop: after choosing cases, the circle opens the reason step in the right pane. */
export const CircleSelectWithSelection: Story = {
	name: 'Circle Select — 3 cases chosen, desktop 1440',
	globals: desktop1440Globals,
	render: () => (
		<SessionsListToolbarPlayground
			initialSearch="Patty"
			handoverCount={3}
			onCaseHandoverOpen={openHandoverSpy}
			onSearchConfirm={confirmSearchSpy}
		/>
	),
	play: circleSelectPlay
};

export const CircleSelectWithSelectionPhone390: Story = {
	name: 'Circle Select — 3 cases chosen, phone 390',
	globals: phone390Globals,
	render: () => (
		<SessionsListToolbarPlayground
			initialSearch="Patty"
			handoverCount={3}
			onCaseHandoverOpen={openHandoverSpy}
			onSearchConfirm={confirmSearchSpy}
		/>
	),
	play: circleSelectPlay
};

/** Dark: icon and count stay readable on the circle. */
export const CircleSelectDark: Story = {
	name: 'Circle Select — dark',
	globals: { scheme: 'dark', backgrounds: { value: 'dark' } },
	render: () => (
		<SessionsListToolbarPlayground
			initialSearch="Patty"
			handoverCount={12}
			onCaseHandoverOpen={() => {}}
		/>
	),
	play: async ({ canvasElement }) => {
		const circle = await expectHandoverCircle(canvasElement, 12);
		const badge = circle.querySelector<HTMLElement>(
			'.sessionsListToolbar__searchHandoverCount'
		)!;
		await waitFor(() =>
			expect(paintedContrast(badge)).toBeGreaterThanOrEqual(4.5)
		);
	}
};

/**
 * Phone: no right pane beside the list, so the circle opens the reason step
 * full screen — the same `CaseHandoverCurtainView` the right pane shows,
 * wired as `SessionsList` wires it (covered there by
 * `SessionsList.handoverSearch.test.tsx`). Closing keeps the selection.
 */
function CircleSelectPhoneBoard() {
	const { t } = useTranslation();
	const [count, setCount] = useState(2);
	const [open, setOpen] = useState(false);
	const [reasonCode, setReasonCode] = useState('');
	const [explanation, setExplanation] = useState('');
	return (
		<>
			<SessionsListToolbarPlayground
				initialSearch="Patty"
				handoverCount={count}
				onCaseHandoverOpen={() => setOpen(true)}
			/>
			{count > 0 && (
				<CaseHandoverReasonFullScreen
					open={open}
					title={t('caseHandover.batch.title')}
					closeLabel={t('app.close')}
					onClose={() => setOpen(false)}
				>
					<section
						className="sessionsList__caseHandoverPane"
						aria-label={t('caseHandover.batch.title')}
					>
						<CaseHandoverCurtainView
							step="reason"
							reasons={curtainReasons}
							reasonCode={reasonCode}
							explanation={explanation}
							onStart={() => undefined}
							onBack={() => undefined}
							onNext={() => undefined}
							onReasonSelect={setReasonCode}
							onExplanationChange={setExplanation}
							onSubmit={() => undefined}
							selectionCount={count}
							onClearSelection={() => setCount(0)}
						/>
					</section>
				</CaseHandoverReasonFullScreen>
			)}
		</>
	);
}

export const CircleSelectOpensReasonFullScreenPhone390: Story = {
	name: 'Circle Select — phone 390, reason step full screen',
	globals: phone390Globals,
	render: () => <CircleSelectPhoneBoard />,
	play: async ({ canvasElement }) => {
		const circle = await expectHandoverCircle(canvasElement, 2);
		await userEvent.click(circle);
		const body = within(document.body);
		const dialog = await body.findByTestId(
			'case-handover-reason-full-screen'
		);
		await waitFor(() => expect(dialog).toBeVisible());
		// Full screen: the sheet covers the whole phone viewport.
		const sheet = dialog.getBoundingClientRect();
		await expect(sheet.left).toBeLessThanOrEqual(0.5);
		await expect(sheet.width).toBeGreaterThanOrEqual(
			window.innerWidth - 0.5
		);
		await expect(
			(await within(dialog).findAllByRole('radio')).length
		).toBeGreaterThan(0);
		// Closing returns to the list with the selection kept.
		await userEvent.click(within(dialog).getByTestId('m3-dialog-close'));
		await waitFor(() =>
			expect(
				body.queryByTestId('case-handover-reason-full-screen')
			).toBeNull()
		);
		await expectHandoverCircle(canvasElement, 2);
	}
};
