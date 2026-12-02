// @vitest-environment oriso-jsdom
/**
 * Search menu behaviour in the toolbar (#1195 JOB7).
 *
 * Selecting a person must not make the menu unusable. The menu itself already
 * closed only on Enter / the red confirm control / an outside click, but the
 * result list collapsed to the current selection as soon as one person was
 * picked (toggling clears the query, and the empty-query branch returned only
 * the selection), so a second person could never be selected.
 */

import React from 'react';
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';
import { SessionsListToolbar } from './SessionsListToolbar';

afterEach(cleanup);

vi.mock('./SessionToolbarFilterIcons', () => {
	const Icon = () => <span aria-hidden />;
	return {
		ArchiveFilterIcon: Icon,
		CreateChatFilterIcon: Icon,
		DraftFilterIcon: Icon,
		GroupFilterIcon: Icon,
		InternalGroupFilterIcon: Icon,
		LiveChatFilterIcon: Icon,
		MailFilterIcon: Icon,
		NearbyFilterIcon: Icon,
		SupervisionFilterIcon: Icon,
		UnreadFilterIcon: Icon
	};
});

const roster = [
	{
		id: '1:asker',
		name: 'iene_lou_7575',
		subtitle: 'Ratsuchende:r | Mainz',
		role: 'asker' as const,
		avatarSeed: 'a'
	},
	{
		id: '2:asker',
		name: 'ratsuchender_4',
		subtitle: 'Ratsuchende:r | Mainz',
		role: 'asker' as const,
		avatarSeed: 'b'
	},
	{
		id: '3:consultant',
		name: 'Ingrid Koschmider',
		subtitle: 'Berater:in | Mainz',
		role: 'consultant' as const,
		avatarSeed: 'c'
	}
];

const openSearch = (selectedPersonIds: string[] = []) => {
	const onSelectedPersonIdsChange = vi.fn();
	render(
		<MemoryRouter>
			<SessionsListToolbar
				translate={(key) => key}
				searchValue=""
				onSearchChange={vi.fn()}
				activeChip={null}
				onChipToggle={vi.fn()}
				showConsultantActions
				showCreateGroupChatAction={false}
				showSupervisionChip={false}
				showGroupChip
				showInternalGroupChip
				createGroupChatPath="/sessions/create"
				archiveTabPath="/sessions/archive"
				archiveTabActive={false}
				createGroupChatActive={false}
				searchPeopleResults={roster}
				selectedPersonIds={selectedPersonIds}
				onSelectedPersonIdsChange={onSelectedPersonIdsChange}
			/>
		</MemoryRouter>
	);
	fireEvent.focus(screen.getByRole('searchbox'));
	return { onSelectedPersonIdsChange };
};

const personRows = () =>
	screen
		.getAllByRole('checkbox')
		.filter((node) =>
			node.getAttribute('data-cy')?.startsWith('session-search-person-')
		);

describe('SessionsListToolbar search menu — selecting people (JOB7)', () => {
	it('lists every person when the menu opens', () => {
		openSearch();

		expect(personRows()).toHaveLength(3);
	});

	it('keeps the full list visible once a person is selected', () => {
		openSearch(['1:asker']);

		expect(personRows()).toHaveLength(3);
	});

	it('still lists everyone after three people are selected in a row', () => {
		openSearch(['1:asker', '2:asker', '3:consultant']);

		expect(personRows()).toHaveLength(3);
	});

	it('keeps the menu open when a person is toggled', () => {
		const { onSelectedPersonIdsChange } = openSearch();

		fireEvent.click(personRows()[1]);

		expect(onSelectedPersonIdsChange).toHaveBeenCalled();
		expect(
			screen.getByTestId('session-search-results-scroll')
		).toBeTruthy();
	});
});

describe('SessionsListToolbar search menu — centre names (FE#1725)', () => {
	it('keeps the chosen centre name when another person of it has no centre name', () => {
		render(
			<MemoryRouter>
				<SessionsListToolbar
					translate={(key) => key}
					searchValue="nobody matches this"
					onSearchChange={vi.fn()}
					activeChip={null}
					onChipToggle={vi.fn()}
					showConsultantActions
					showCreateGroupChatAction={false}
					showSupervisionChip={false}
					showGroupChip
					showInternalGroupChip
					createGroupChatPath="/sessions/create"
					archiveTabPath="/sessions/archive"
					archiveTabActive={false}
					createGroupChatActive={false}
					searchPeopleResults={[
						{
							id: 'consultant:ann:9',
							name: 'Ann',
							subtitle: 'Berater:in | Shelbyville',
							role: 'consultant' as const,
							avatarSeed: 'ann',
							agencyId: 9,
							agencyName: 'Shelbyville'
						},
						{
							id: 'consultant:bob:9',
							name: 'Bob',
							subtitle: 'Berater:in',
							role: 'consultant' as const,
							avatarSeed: 'bob',
							agencyId: 9
						}
					]}
					selectedPersonIds={[]}
					onSelectedPersonIdsChange={vi.fn()}
					selectedAgencyId="9"
					onSelectedAgencyIdChange={vi.fn()}
				/>
			</MemoryRouter>
		);
		fireEvent.focus(screen.getByRole('searchbox'));
		fireEvent.click(screen.getByRole('tab', { name: /tabs\.centre/ }));

		expect(screen.getByRole('radio', { name: 'Shelbyville' })).toBeTruthy();
	});
});

describe('SessionsListToolbar — Circle Select carries the handover selection (ADR-024 #7)', () => {
	const renderWithSelection = ({
		count,
		searchValue = 'patty'
	}: {
		count: number;
		searchValue?: string;
	}) => {
		const onCaseHandoverOpen = vi.fn();
		const onSearchConfirm = vi.fn();
		render(
			<MemoryRouter>
				<SessionsListToolbar
					translate={(key, options) =>
						typeof options?.count === 'number'
							? `${key}:${options.count}`
							: key
					}
					searchValue={searchValue}
					onSearchChange={vi.fn()}
					onSearchConfirm={onSearchConfirm}
					activeChip={null}
					onChipToggle={vi.fn()}
					showConsultantActions
					showCreateGroupChatAction={false}
					showSupervisionChip={false}
					createGroupChatPath="/sessions/create"
					archiveTabPath="/sessions/archive"
					archiveTabActive={false}
					createGroupChatActive={false}
					searchPeopleResults={roster}
					caseHandoverSelectionCount={count}
					onCaseHandoverOpen={onCaseHandoverOpen}
				/>
			</MemoryRouter>
		);
		return { onCaseHandoverOpen, onSearchConfirm };
	};
	const handoverCircle = () =>
		screen.queryByRole('button', {
			name: /^caseHandover\.batch\.openReason/
		});

	it('turns the check circle into the handover button with the count once a case is chosen', () => {
		renderWithSelection({ count: 3, searchValue: '' });
		fireEvent.focus(screen.getByRole('searchbox'));

		const circle = handoverCircle();
		expect(circle).toBeTruthy();
		expect(circle!.getAttribute('aria-label')).toBe(
			'caseHandover.batch.openReason:3'
		);
		expect(circle!.textContent).toContain('3');
	});

	it('keeps the confirm check beside the circle while the open menu has a search to confirm (Shazia on #2708)', () => {
		// Cases are chosen; the counsellor reopens the search and types a
		// new term: a click on the round button confirms that search, it
		// does not jump to the reason step.
		const { onCaseHandoverOpen, onSearchConfirm } = renderWithSelection({
			count: 2
		});
		fireEvent.focus(screen.getByRole('searchbox'));

		// The circle keeps the count beside the check (Frank, ADR-024 #7).
		expect(handoverCircle()).toBeTruthy();
		fireEvent.click(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.confirm'
			})
		);

		expect(onSearchConfirm).toHaveBeenCalledTimes(1);
		expect(onCaseHandoverOpen).not.toHaveBeenCalled();
	});

	it('opens the reason step and closes the search menu when pressed', async () => {
		const { onCaseHandoverOpen, onSearchConfirm } = renderWithSelection({
			count: 2,
			searchValue: ''
		});
		fireEvent.focus(screen.getByRole('searchbox'));
		expect(
			screen.getByTestId('session-search-results-scroll')
		).toBeTruthy();

		fireEvent.click(handoverCircle()!);

		expect(onCaseHandoverOpen).toHaveBeenCalledTimes(1);
		expect(onSearchConfirm).not.toHaveBeenCalled();
		// The panel keeps a short closing motion before it unmounts.
		await waitFor(() =>
			expect(
				screen.queryByTestId('session-search-results-scroll')
			).toBeNull()
		);
	});

	it('keeps Enter in the search field for confirming the search', () => {
		const { onCaseHandoverOpen, onSearchConfirm } = renderWithSelection({
			count: 2
		});
		fireEvent.focus(screen.getByRole('searchbox'));

		fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });

		expect(onSearchConfirm).toHaveBeenCalledTimes(1);
		expect(onCaseHandoverOpen).not.toHaveBeenCalled();
	});

	it('stays in the field while the search menu is closed, beside the clear X', () => {
		renderWithSelection({ count: 1 });

		expect(handoverCircle()).toBeTruthy();
		expect(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.clear'
			})
		).toBeTruthy();
	});

	it('keeps the plain check circle while no case is chosen', () => {
		renderWithSelection({ count: 0 });
		fireEvent.focus(screen.getByRole('searchbox'));

		expect(handoverCircle()).toBeNull();
		expect(
			screen.getByRole('button', {
				name: 'sessionList.toolbar.search.confirm'
			})
		).toBeTruthy();
	});
});
