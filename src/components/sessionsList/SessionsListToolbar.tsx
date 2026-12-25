import * as React from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { emitTourEvent } from '../productTour/tourEvents';
import {
	SESSIONS_SEARCH_CLOSED,
	SESSIONS_SEARCH_OPENED
} from '../productTour/tours/caseHandoverTour';
import { SESSION_LIST_TAB_ARCHIVE } from '../session/sessionHelpers';
import {
	ArchiveFilterIcon,
	CreateChatFilterIcon,
	DraftFilterIcon,
	GroupFilterIcon,
	InternalGroupFilterIcon,
	LiveChatFilterIcon,
	MailFilterIcon,
	SessionToolbarFilterIconProps,
	SupervisionFilterIcon,
	UnreadFilterIcon
} from './SessionToolbarFilterIcons';
import type { SessionToolbarChipFilter } from './sessionToolbarFilters';
import {
	SessionSearchAgencyOption,
	SessionSearchPanel,
	SessionSearchPersonOption,
	SessionSearchTab,
	SessionSearchTopicOption,
	SessionSearchTypeOption
} from './SessionSearchPanel';
import {
	agencyMatches,
	filterSearchPeople,
	searchTextMatches,
	SessionSearchPersonResult
} from './sessionSearchPeople';
import { DisplayFilterButton } from '../displayFilter/DisplayFilterButton';
import { ReactComponent as OtherKindIcon } from '../../resources/img/icons/display-filter-other.svg';
import { ReactComponent as CaseHandoverIcon } from '../../resources/img/icons/case-handover/case-handover.svg';
import { FilterChipRow } from '../displayFilter/FilterChipRow';
import { FilterChip as MenuChip } from '../displayFilter/FilterChip';
import { ChipView, orderChipKinds } from '../displayFilter/displayFilterTypes';
import '../displayFilter/displayFilter.styles.scss';

/** The pinned tune button at the right end of the chip row (#1377 §3). */
export interface SessionsToolbarDisplayFilterProps {
	/** Section icon shown in the search field's leading slot (Frank 2026-09-16). */
	icon?: React.ReactNode;
	label: string;
	customisedLabel: string;
	customised: boolean;
	open: boolean;
	controlsId: string;
	onOpen: () => void;
}

export type { SessionToolbarChipFilter } from './sessionToolbarFilters';

/**
 * Chips the display filter may hide (#1377 §5.2): the kind chips only —
 * "unread" and "drafts" are refinements, never kinds.
 */
/** Every chip a display-filter row can switch (Frank 2026-09-16: all of them). */
export type DisplayFilterKindChip = SessionToolbarChipFilter;
export type {
	SessionSearchAgencyOption,
	SessionSearchPersonOption,
	SessionSearchTab,
	SessionSearchTopicOption,
	SessionSearchTypeOption
} from './SessionSearchPanel';
export type { SessionSearchPersonResult } from './sessionSearchPeople';

interface SessionsListToolbarProps {
	translate: (key: string, options?: Record<string, unknown>) => string;
	searchValue: string;
	onSearchChange: (value: string) => void;
	searchPeopleResults?: SessionSearchPersonOption[];
	/**
	 * Case handover: loading state of the eligible colleagues behind
	 * `searchPeopleResults` and the hint why a colleague may be missing
	 * (FE#1152). Both are omitted where no colleagues are offered.
	 */
	searchPeopleStatus?: 'idle' | 'loading' | 'ready' | 'error';
	searchPeopleHint?: string;
	/** Says that the eligible colleagues were loaded only up to a limit. */
	searchPeopleCappedNote?: string;
	/**
	 * Case handover: a blank search lists only the eligible colleagues; own
	 * clients and the signed-in counsellor need a search text (FE#1152).
	 */
	searchPeopleEligibleOnlyWhenBlank?: boolean;
	/** Told whenever the search menu opens or closes. */
	onSearchOpenChange?: (open: boolean) => void;
	selectedPersonIds?: string[];
	/**
	 * The picked people as remembered when picked, so a pick that has no
	 * row in the current results (no cases in this scope, failed lookup)
	 * still shows as a removable pill.
	 */
	selectedPeopleDetails?: SessionSearchPersonOption[];
	onSelectedPersonIdsChange?: (ids: string[]) => void;
	/**
	 * Agencies the signed-in counsellor belongs to. The panel adds the agencies
	 * of the people found; one agency at a time (FE#1725 US11/US12).
	 */
	searchAgencyResults?: SessionSearchAgencyOption[];
	selectedAgencyId?: string | null;
	onSelectedAgencyIdChange?: (id: string | null) => void;
	/** The X and "clear": resets text, people, type, centre, topic and archive-only. */
	onSearchReset?: () => void;
	/** Topic options for the "Counselling centre" tab (radio single-select). */
	searchTopicResults?: SessionSearchTopicOption[];
	selectedTopicId?: string | null;
	onSelectedTopicIdChange?: (id: string | null) => void;
	/** Chat-type options for the "By type" tab (radio single-select). */
	searchTypeResults?: SessionSearchTypeOption[];
	selectedTypeId?: string | null;
	onSelectedTypeIdChange?: (id: string | null) => void;
	/** "Archive only" toggle in the search panel tab row. */
	searchArchiveOnly?: boolean;
	onSearchArchiveOnlyChange?: (archiveOnly: boolean) => void;
	/** Confirm the current search selection (checkmark button / Enter). */
	onSearchConfirm?: () => void;
	/**
	 * ADR-024 #7 Circle Select: how many cases are chosen for a handover.
	 * From one case on, the check circle becomes the handover button with
	 * this count and stays in the field while the menu is closed.
	 */
	caseHandoverSelectionCount?: number;
	/** Opens the reason step for the chosen cases (right pane or full screen). */
	onCaseHandoverOpen?: () => void;
	activeChip: SessionToolbarChipFilter | null;
	onChipToggle: (chip: SessionToolbarChipFilter) => void;
	showConsultantActions: boolean;
	showCreateGroupChatAction: boolean;
	showSupervisionChip: boolean;
	/** Show the "Live-Chat" filter chip (tied to the sidebar availability toggle). */
	showLiveChatChip?: boolean;
	/** Show group-session filters only when their tenant modules are enabled. */
	showGroupChip?: boolean;
	showInternalGroupChip?: boolean;
	/** Show create/archive route chips. This is intentionally limited to Gespräch. */
	createGroupChatPath: string;
	archiveTabPath: string;
	/** Consultant list is showing archived sessions (`?sessionListTab=archive`). */
	archiveTabActive: boolean;
	/** Create-group-chat route is open. */
	createGroupChatActive: boolean;
	chipCounts?: Partial<Record<SessionToolbarChipFilter, number>>;
	/** Renders the display-filter button when given (#1377 slice 4/5). */
	displayFilter?: SessionsToolbarDisplayFilterProps;
	/**
	 * Kind chips the display filter suppresses (#1377 §5.1 user-gated
	 * chips: pill off, or no unread rows and not active). `unread`/`drafts`
	 * are not kinds and are never listed here.
	 */
	hiddenKindChips?: Partial<Record<DisplayFilterKindChip, boolean>>;
	/**
	 * Kind chips whose format the Träger switched off while rows still exist
	 * (Frank 2026-09-16): rendered locked regardless of the module gate, a
	 * click goes to `onDeactivatedChipClick`.
	 */
	deactivatedKindChips?: Partial<Record<DisplayFilterKindChip, boolean>>;
	/** Accessible name of a locked chip, e.g. "Gesprächskreis (1) (vom Träger abgeschaltet)". */
	deactivatedChipLabel?: (chipName: string) => string;
	onDeactivatedChipClick?: (chip: DisplayFilterKindChip) => void;
	/** Chip menu view from the display filter: icon pills or compact text pills. */
	chipView?: ChipView;
	/** Chips with unread items float to the left of the row. */
	chipAutoSort?: boolean;
	/** Offer the Sonstiges chip (lists that classify their rows, #1377). */
	showOtherChip?: boolean;
	/** The Archiv link (Gespräche); the display filter's Archiv pill drives it. */
	showArchiveChip?: boolean;
	/** Pill of the Erstellen row (display filter); the Träger gate stays `showCreateGroupChatAction`. */
	showCreateChip?: boolean;
}

/**
 * FE#1725 US15/16: outside the search, only elements marked with this
 * attribute (case cards and their menu, the bulk bar) keep the panel open.
 */
export const SEARCH_KEEP_OPEN_ATTRIBUTE = 'data-search-keep-open';

export const IconMenuDots = () => (
	<svg
		width="24"
		height="24"
		viewBox="0 0 24 24"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden
		className="sessionsListToolbar__iconSvg"
	>
		<path
			d="M12 8C11.45 8 10.9792 7.80417 10.5875 7.4125C10.1958 7.02083 10 6.55 10 6C10 5.45 10.1958 4.97917 10.5875 4.5875C10.9792 4.19583 11.45 4 12 4C12.55 4 13.0208 4.19583 13.4125 4.5875C13.8042 4.97917 14 5.45 14 6C14 6.55 13.8042 7.02083 13.4125 7.4125C13.0208 7.80417 12.55 8 12 8ZM12 14C11.45 14 10.9792 13.8042 10.5875 13.4125C10.1958 13.0208 10 12.55 10 12C10 11.45 10.1958 10.9792 10.5875 10.5875C10.9792 10.1958 11.45 10 12 10C12.55 10 13.0208 10.1958 13.4125 10.5875C13.8042 10.9792 14 11.45 14 12C14 12.55 13.8042 13.0208 13.4125 13.4125C13.0208 13.8042 12.55 14 12 14ZM12 20C11.45 20 10.9792 19.8042 10.5875 19.4125C10.1958 19.0208 10 18.55 10 18C10 17.45 10.1958 16.9792 10.5875 16.5875C10.9792 16.1958 11.45 16 12 16C12.55 16 13.0208 16.1958 13.4125 16.5875C13.8042 16.9792 14 17.45 14 18C14 18.55 13.8042 19.0208 13.4125 19.4125C13.0208 19.8042 12.55 20 12 20Z"
			fill="#444748"
		/>
	</svg>
);

export const IconSearch = () => (
	<svg
		width="24"
		height="24"
		viewBox="0 0 24 24"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		aria-hidden
		className="sessionsListToolbar__iconSvg"
	>
		<path
			d="M19.6 21L13.3 14.7C12.8 15.1 12.225 15.4167 11.575 15.65C10.925 15.8833 10.2333 16 9.5 16C7.68333 16 6.14583 15.3708 4.8875 14.1125C3.62917 12.8542 3 11.3167 3 9.5C3 7.68333 3.62917 6.14583 4.8875 4.8875C6.14583 3.62917 7.68333 3 9.5 3C11.3167 3 12.8542 3.62917 14.1125 4.8875C15.3708 6.14583 16 7.68333 16 9.5C16 10.2333 15.8833 10.925 15.65 11.575C15.4167 12.225 15.1 12.8 14.7 13.3L21 19.6L19.6 21ZM9.5 14C10.75 14 11.8125 13.5625 12.6875 12.6875C13.5625 11.8125 14 10.75 14 9.5C14 8.25 13.5625 7.1875 12.6875 6.3125C11.8125 5.4375 10.75 5 9.5 5C8.25 5 7.1875 5.4375 6.3125 6.3125C5.4375 7.1875 5 8.25 5 9.5C5 10.75 5.4375 11.8125 6.3125 12.6875C7.1875 13.5625 8.25 14 9.5 14Z"
			fill="#444748"
		/>
	</svg>
);

export const IconClose = () => (
	<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M6.4 19L5 17.6L10.6 12L5 6.4L6.4 5L12 10.6L17.6 5L19 6.4L13.4 12L19 17.6L17.6 19L12 13.4L6.4 19Z"
			fill="#444748"
		/>
	</svg>
);

export const IconCheck = () => (
	<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden>
		<path
			d="M9.55 18L3.85 12.3L5.275 10.875L9.55 15.15L18.725 5.975L20.15 7.4L9.55 18Z"
			fill="#ffffff"
		/>
	</svg>
);

/** Sonstiges: the catch-all chip, bundles kinds without their own pill. */
const OtherFilterIcon = ({ className }: SessionToolbarFilterIconProps) => (
	<OtherKindIcon
		className={clsx(className, 'sessionsListToolbar__chipIconSvg--asset')}
		aria-hidden="true"
	/>
);

type FilterChipConfig = {
	id: SessionToolbarChipFilter;
	labelKey: string;
	Icon: React.ComponentType<SessionToolbarFilterIconProps>;
	dataCy: string;
	/** Product-tour anchor on this chip (inert `data-tour-target`). */
	tourTarget?: string;
};

const FILTER_CHIPS: FilterChipConfig[] = [
	{
		id: 'unread',
		labelKey: 'sessionList.toolbar.chips.unread',
		Icon: UnreadFilterIcon,
		dataCy: 'sessions-list-chip-unread'
	},
	{
		id: 'drafts',
		labelKey: 'sessionList.toolbar.chips.drafts',
		Icon: DraftFilterIcon,
		dataCy: 'sessions-list-chip-drafts',
		tourTarget: 'sessions-drafts-chip'
	},
	{
		id: 'nearby',
		labelKey: 'sessionList.toolbar.chips.nearby',
		Icon: MailFilterIcon,
		dataCy: 'sessions-list-chip-nearby'
	},
	{
		id: 'liveChat',
		labelKey: 'sessionList.toolbar.chips.liveChat',
		Icon: LiveChatFilterIcon,
		dataCy: 'sessions-list-chip-live-chat',
		tourTarget: 'livechat-queue'
	},
	{
		id: 'internalGroup',
		labelKey: 'sessionList.toolbar.chips.internalGroup',
		Icon: InternalGroupFilterIcon,
		dataCy: 'sessions-list-chip-internal-group'
	},
	{
		id: 'supervision',
		labelKey: 'sessionList.toolbar.chips.supervision',
		Icon: SupervisionFilterIcon,
		dataCy: 'sessions-list-chip-supervision',
		// FE#2545: the Supervision topic tour shows where supervised cases are.
		tourTarget: 'sessions-supervision-chip'
	},
	{
		id: 'groups',
		labelKey: 'sessionList.toolbar.chips.groups',
		Icon: GroupFilterIcon,
		dataCy: 'sessions-list-chip-groups'
	},
	{
		id: 'other',
		labelKey: 'sessionList.toolbar.chips.other',
		Icon: OtherFilterIcon,
		dataCy: 'sessions-list-chip-other'
	}
];

const FilterChip = ({
	chip,
	active,
	count,
	label,
	onClick,
	view,
	deactivated,
	deactivatedLabel,
	onDeactivatedClick
}: {
	chip: FilterChipConfig;
	active: boolean;
	count?: number;
	label: string;
	onClick: () => void;
	view: ChipView;
	deactivated: boolean;
	deactivatedLabel?: string;
	onDeactivatedClick?: () => void;
}) => {
	// The toolbar icons take `hasIndicator` (the unread dot); the shared
	// chip only knows an SVG component, so bind the indicator here.
	const indicator = chip.id === 'unread' && Boolean(count && count > 0);
	const Icon = React.useMemo(
		() =>
			({ className }: React.SVGProps<SVGSVGElement>) => (
				<chip.Icon className={className} hasIndicator={indicator} />
			),
		[chip, indicator]
	);
	return (
		<MenuChip
			label={label}
			icon={Icon}
			active={active}
			count={count}
			view={view}
			deactivated={deactivated}
			deactivatedLabel={deactivatedLabel}
			onClick={onClick}
			onDeactivatedClick={onDeactivatedClick}
			data-cy={chip.dataCy}
			tourTarget={chip.tourTarget}
		/>
	);
};

const SEARCH_PANEL_CLOSE_MS = 120;

export const SessionsListToolbar = ({
	translate,
	searchValue,
	onSearchChange,
	searchPeopleResults = [],
	searchPeopleStatus = 'idle',
	searchPeopleHint,
	searchPeopleCappedNote,
	searchPeopleEligibleOnlyWhenBlank = false,
	onSearchOpenChange,
	selectedPersonIds = [],
	selectedPeopleDetails = [],
	onSelectedPersonIdsChange,
	searchAgencyResults = [],
	selectedAgencyId = null,
	onSelectedAgencyIdChange,
	onSearchReset,
	searchTopicResults = [],
	selectedTopicId = null,
	onSelectedTopicIdChange,
	searchTypeResults = [],
	selectedTypeId = null,
	onSelectedTypeIdChange,
	searchArchiveOnly = false,
	onSearchArchiveOnlyChange,
	onSearchConfirm,
	caseHandoverSelectionCount = 0,
	onCaseHandoverOpen,
	activeChip,
	onChipToggle,
	showConsultantActions,
	showCreateGroupChatAction,
	showSupervisionChip,
	showLiveChatChip = false,
	showGroupChip = false,
	showInternalGroupChip = false,
	createGroupChatPath,
	archiveTabPath,
	archiveTabActive,
	createGroupChatActive,
	chipCounts = {},
	displayFilter,
	hiddenKindChips = {},
	deactivatedKindChips = {},
	deactivatedChipLabel,
	onDeactivatedChipClick,
	chipView = 'icons',
	chipAutoSort = false,
	showOtherChip = false,
	showArchiveChip = true,
	showCreateChip = true
}: SessionsListToolbarProps) => {
	const searchId = React.useId();
	const searchRootRef = React.useRef<HTMLDivElement | null>(null);
	const searchInputRef = React.useRef<HTMLInputElement | null>(null);
	const [isSearchViewOpen, setIsSearchViewOpen] = React.useState(false);
	const [searchTab, setSearchTab] =
		React.useState<SessionSearchTab>('people');
	const setSelectedPersonIds = React.useCallback(
		(updater: string[] | ((prev: string[]) => string[])) => {
			if (!onSelectedPersonIdsChange) {
				return;
			}
			if (typeof updater === 'function') {
				onSelectedPersonIdsChange(updater(selectedPersonIds));
				return;
			}
			onSelectedPersonIdsChange(updater);
		},
		[onSelectedPersonIdsChange, selectedPersonIds]
	);

	/**
	 * Selection never removes rows (JOB7); the text and, when chosen, the
	 * counselling centre narrow them. Paging lives in the panel.
	 */
	const askerRoleLabel = translate('sessionList.toolbar.search.role.asker');
	const consultantRoleLabel = translate(
		'sessionList.toolbar.search.role.consultant'
	);
	const foundPeople = React.useMemo(
		() =>
			filterSearchPeople(searchPeopleResults, searchValue, {
				eligibleOnlyWhenBlank: searchPeopleEligibleOnlyWhenBlank,
				// The role labels shown in the rows count as role words.
				roleLabels: {
					asker: askerRoleLabel,
					consultant: consultantRoleLabel
				}
			}),
		[
			askerRoleLabel,
			consultantRoleLabel,
			searchPeopleEligibleOnlyWhenBlank,
			searchPeopleResults,
			searchValue
		]
	);
	const filteredPeople = React.useMemo(
		() =>
			foundPeople.filter((person) =>
				agencyMatches(person.agencyId, selectedAgencyId)
			),
		[foundPeople, selectedAgencyId]
	);
	/** Last known label per agency, so the chosen one keeps its name. */
	const agencyLabelsRef = React.useRef(new Map<string, string>());
	/**
	 * My agencies plus the agencies of the people found (FE#1725 US11); the
	 * chosen agency stays an option while chosen.
	 */
	const agencyOptions = React.useMemo(() => {
		const labels = agencyLabelsRef.current;
		const byId = new Map<string, SessionSearchAgencyOption>();
		const add = (id: string, label?: string) => {
			if (label) labels.set(id, label);
			if (!byId.has(id)) {
				byId.set(id, {
					id,
					label:
						labels.get(id) ||
						translate('sessionList.toolbar.search.agencyFallback', {
							id
						})
				});
			}
		};
		searchAgencyResults.forEach((agency) => {
			labels.set(agency.id, agency.label);
			byId.set(agency.id, agency);
		});
		[...foundPeople, ...searchPeopleResults].forEach((person) => {
			if (
				person.agencyId !== undefined &&
				person.agencyId !== null &&
				person.agencyName
			) {
				labels.set(String(person.agencyId), person.agencyName);
			}
		});
		foundPeople.forEach((person) => {
			if (person.agencyId !== undefined && person.agencyId !== null) {
				add(String(person.agencyId), person.agencyName);
			}
		});
		if (selectedAgencyId) add(selectedAgencyId);
		return Array.from(byId.values());
	}, [
		foundPeople,
		searchAgencyResults,
		searchPeopleResults,
		selectedAgencyId,
		translate
	]);
	const selectedPeople = React.useMemo(
		() =>
			selectedPersonIds
				.map(
					(id) =>
						searchPeopleResults.find((entry) => entry.id === id) ??
						selectedPeopleDetails.find((entry) => entry.id === id)
				)
				.filter(
					(entry): entry is SessionSearchPersonResult =>
						entry !== undefined
				),
		[selectedPeopleDetails, selectedPersonIds, searchPeopleResults]
	);

	/**
	 * Typed text narrows the topics when it names one; a person or role
	 * lookup leaves the topic list whole.
	 */
	const filteredTopics = React.useMemo(() => {
		const matching = searchTopicResults.filter((topic) =>
			searchTextMatches(
				`${topic.label} ${topic.subtitle || ''}`,
				searchValue
			)
		);
		return matching.length > 0 ? matching : searchTopicResults;
	}, [searchTopicResults, searchValue]);

	const hasTypedQuery = searchValue.trim().length > 0;
	const hasSelectedPeople = selectedPersonIds.length > 0;
	const hasSearchSelection =
		hasSelectedPeople ||
		Boolean(selectedTopicId) ||
		Boolean(selectedTypeId) ||
		Boolean(selectedAgencyId) ||
		searchArchiveOnly;
	/** Figma Section 07: checkmark hidden while nothing was typed/selected. */
	const canConfirmSearch = hasTypedQuery || hasSearchSelection;
	const confirmSearch = React.useCallback(() => {
		if (!canConfirmSearch) {
			return;
		}
		onSearchConfirm?.();
		setIsSearchViewOpen(false);
	}, [canConfirmSearch, onSearchConfirm]);
	const showSearchDropdown = isSearchViewOpen;
	// ADR-024 #7: the circle carries the handover selection as soon as one
	// case is chosen. While the open menu has a search to confirm, the check
	// stays beside it, so a refined search is never swallowed by the reason
	// step (Shazia on #2708).
	const showCaseHandoverCircle =
		caseHandoverSelectionCount > 0 && Boolean(onCaseHandoverOpen);
	const showConfirmBesideCircle =
		showCaseHandoverCircle && showSearchDropdown && canConfirmSearch;
	const openCaseHandover = React.useCallback(() => {
		setIsSearchViewOpen(false);
		onCaseHandoverOpen?.();
	}, [onCaseHandoverOpen]);
	React.useEffect(() => {
		onSearchOpenChange?.(showSearchDropdown);
	}, [onSearchOpenChange, showSearchDropdown]);
	// FE#2545: a tour waiting for the found cases moves on once the menu no
	// longer covers the list. Read through a ref: only the close counts.
	const searchedRef = React.useRef(false);
	// Declared before the effect below, so it runs first in the same commit.
	React.useEffect(() => {
		searchedRef.current = hasTypedQuery || hasSelectedPeople;
	}, [hasTypedQuery, hasSelectedPeople]);
	const wasSearchOpenRef = React.useRef(false);
	React.useEffect(() => {
		if (!wasSearchOpenRef.current && isSearchViewOpen) {
			emitTourEvent(SESSIONS_SEARCH_OPENED);
		}
		if (
			wasSearchOpenRef.current &&
			!isSearchViewOpen &&
			searchedRef.current
		) {
			emitTourEvent(SESSIONS_SEARCH_CLOSED);
		}
		wasSearchOpenRef.current = isSearchViewOpen;
	}, [isSearchViewOpen]);
	// The panel stays mounted for its closing motion.
	const [searchPanelMounted, setSearchPanelMounted] = React.useState(false);
	React.useEffect(() => {
		if (isSearchViewOpen) {
			setSearchPanelMounted(true);
			return undefined;
		}
		const timer = window.setTimeout(
			() => setSearchPanelMounted(false),
			SEARCH_PANEL_CLOSE_MS
		);
		return () => window.clearTimeout(timer);
	}, [isSearchViewOpen]);
	const searchPanelClosing = !isSearchViewOpen && searchPanelMounted;
	const keepClosedOnFocusRef = React.useRef(false);
	const closeSearchOnEscape = (event: React.KeyboardEvent) => {
		if (event.key !== 'Escape' || !isSearchViewOpen) {
			return;
		}
		event.stopPropagation();
		setIsSearchViewOpen(false);
		// The field is where the search started; returning there must not reopen it.
		if (document.activeElement !== searchInputRef.current) {
			keepClosedOnFocusRef.current = true;
			searchInputRef.current?.focus();
		}
	};
	const reopenSearchIfActive = React.useCallback(() => {
		setIsSearchViewOpen(true);
	}, []);
	const resetSearch = React.useCallback(() => {
		onSearchReset?.();
		setIsSearchViewOpen(false);
	}, [onSearchReset]);

	/*
	 * FE#1725 US15/16: a pointer-down anywhere else (empty list area,
	 * navigation) closes the panel; cards and the bulk bar keep it open.
	 */
	React.useEffect(() => {
		const handleOutsidePointer = (event: MouseEvent | TouchEvent) => {
			if (!searchRootRef.current) {
				return;
			}
			const target = event.target as Node | null;
			if (!target || searchRootRef.current.contains(target)) {
				return;
			}
			if (
				target instanceof Element &&
				target.closest(`[${SEARCH_KEEP_OPEN_ATTRIBUTE}]`)
			) {
				return;
			}
			setIsSearchViewOpen(false);
		};

		document.addEventListener('mousedown', handleOutsidePointer);
		document.addEventListener('touchstart', handleOutsidePointer);

		return () => {
			document.removeEventListener('mousedown', handleOutsidePointer);
			document.removeEventListener('touchstart', handleOutsidePointer);
		};
	}, []);

	const visibleFilterChips = React.useMemo(() => {
		const listed = FILTER_CHIPS.filter((chip) => {
			if (hiddenKindChips[chip.id as DisplayFilterKindChip]) {
				return false;
			}
			// Träger switched the format off but rows still exist: the
			// chip stays (locked) although the module gate below is off.
			if (deactivatedKindChips[chip.id as DisplayFilterKindChip]) {
				return true;
			}
			if (chip.id === 'liveChat') {
				return showLiveChatChip;
			}
			if (chip.id === 'supervision') {
				return showSupervisionChip;
			}
			if (chip.id === 'groups') {
				return showGroupChip;
			}
			if (chip.id === 'internalGroup') {
				return showInternalGroupChip;
			}
			if (chip.id === 'other') {
				return showOtherChip;
			}
			return true;
		});
		// Drafts are a count, not unread: they never float.
		return orderChipKinds(
			listed.map((chip) => ({
				...chip,
				label: translate(chip.labelKey),
				unreadCount:
					chip.id === 'drafts' ? 0 : (chipCounts[chip.id] ?? 0)
			})),
			{ autoSort: chipAutoSort }
		);
	}, [
		chipAutoSort,
		chipCounts,
		deactivatedKindChips,
		hiddenKindChips,
		showGroupChip,
		showInternalGroupChip,
		showLiveChatChip,
		showOtherChip,
		showSupervisionChip,
		translate
	]);
	const archiveInsertIndex = Math.max(
		visibleFilterChips.findIndex((chip) => chip.id === 'internalGroup'),
		0
	);
	const filterChipsBeforeArchive = showConsultantActions
		? visibleFilterChips.slice(0, archiveInsertIndex)
		: visibleFilterChips;
	const filterChipsAfterArchive = showConsultantActions
		? visibleFilterChips.slice(archiveInsertIndex)
		: [];
	const renderFilterChip = (chip: FilterChipConfig) => {
		const deactivated = Boolean(
			deactivatedKindChips[chip.id as DisplayFilterKindChip]
		);
		const count = chipCounts[chip.id];
		const label = translate(chip.labelKey);
		const named =
			count && count > 0
				? `${label} (${count > 99 ? '99+' : count})`
				: label;
		return (
			<FilterChip
				key={chip.id}
				chip={chip}
				active={activeChip === chip.id}
				count={count}
				label={label}
				view={chipView}
				deactivated={deactivated}
				deactivatedLabel={
					deactivated ? deactivatedChipLabel?.(named) : undefined
				}
				onDeactivatedClick={() =>
					onDeactivatedChipClick?.(chip.id as DisplayFilterKindChip)
				}
				onClick={() => onChipToggle(chip.id)}
			/>
		);
	};

	return (
		<div className="sessionsListToolbar" data-cy="sessions-list-toolbar">
			{/* Escape bubbles here from the field and from the panel's controls. */}
			{/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
			<div
				className="sessionsListToolbar__search"
				ref={searchRootRef}
				data-tour-target="sessions-search"
				onKeyDown={closeSearchOnEscape}
			>
				<div
					className={clsx('sessionsListToolbar__searchInner', {
						'sessionsListToolbar__searchInner--attached':
							showSearchDropdown || searchPanelClosing
					})}
				>
					{/* Frank 2026-09-16: the display-filter button lives in the
					    search field's leading slot (the kebab had no function of
					    its own); while the search panel is open the slot closes it. */}
					{showSearchDropdown || !displayFilter ? (
						<button
							type="button"
							className="sessionsListToolbar__iconButton"
							aria-label={
								showSearchDropdown
									? translate(
											'sessionList.toolbar.search.close'
										)
									: translate(
											'sessionList.toolbar.search.toggle'
										)
							}
							onClick={() =>
								showSearchDropdown
									? resetSearch()
									: setIsSearchViewOpen(true)
							}
						>
							{showSearchDropdown ? (
								<IconClose />
							) : (
								<IconMenuDots />
							)}
						</button>
					) : (
						<span
							className="sessionsListToolbar__iconButton sessionsListToolbar__iconButton--filter"
							data-tour-target="sessions-display-filter"
						>
							<DisplayFilterButton
								icon={displayFilter.icon}
								label={displayFilter.label}
								customised={displayFilter.customised}
								customisedLabel={displayFilter.customisedLabel}
								open={displayFilter.open}
								controlsId={displayFilter.controlsId}
								onClick={displayFilter.onOpen}
								compact
								data-cy="sessions-list-display-filter"
							/>
						</span>
					)}
					<div className="sessionsListToolbar__searchFieldWrap">
						{selectedPeople.length > 0 && (
							<div className="sessionsListToolbar__searchInlinePills">
								{selectedPeople.map((person) => (
									<button
										type="button"
										key={`inline-pill-${person.id}`}
										className="sessionsListToolbar__searchInlinePill"
										onClick={() => {
											setSelectedPersonIds((prev) =>
												prev.filter(
													(id) => id !== person.id
												)
											);
											requestAnimationFrame(() =>
												searchInputRef.current?.focus()
											);
										}}
										aria-label={translate(
											'sessionList.toolbar.search.removeSelectedPerson',
											{ name: person.name }
										)}
									>
										<span className="sessionsListToolbar__searchInlinePillText">
											{person.name}
										</span>
										<span
											className="sessionsListToolbar__searchInlinePillRemove"
											aria-hidden
										>
											×
										</span>
									</button>
								))}
							</div>
						)}
						<label htmlFor={searchId} className="sr-only">
							{translate('sessionList.toolbar.search.label')}
						</label>
						<input
							id={searchId}
							type="search"
							className="sessionsListToolbar__searchInput"
							placeholder={translate(
								'sessionList.toolbar.search.placeholder'
							)}
							value={searchValue}
							onChange={(e) => onSearchChange(e.target.value)}
							onFocus={() => {
								if (keepClosedOnFocusRef.current) {
									keepClosedOnFocusRef.current = false;
									return;
								}
								setIsSearchViewOpen(true);
							}}
							onClick={reopenSearchIfActive}
							onKeyDown={(event) => {
								if (event.key === 'Enter') {
									event.preventDefault();
									confirmSearch();
								}
							}}
							autoComplete="off"
							data-cy="sessions-list-search"
							ref={searchInputRef}
						/>
					</div>
					{showCaseHandoverCircle && !showSearchDropdown && (
						<button
							type="button"
							className="sessionsListToolbar__searchActionButton sessionsListToolbar__searchActionButton--beforeHandover"
							onClick={resetSearch}
							aria-label={translate(
								'sessionList.toolbar.search.clear'
							)}
						>
							<IconClose />
						</button>
					)}
					{showConfirmBesideCircle && (
						<button
							type="button"
							className="sessionsListToolbar__searchConfirmButton sessionsListToolbar__searchConfirmButton--beforeHandover"
							onClick={confirmSearch}
							aria-label={translate(
								'sessionList.toolbar.search.confirm'
							)}
							data-cy="sessions-list-search-confirm"
						>
							<IconCheck />
						</button>
					)}
					{showCaseHandoverCircle ? (
						// ADR-024 #7: the circle carries the selection; Enter
						// in the field and the check beside it confirm the search.
						<button
							type="button"
							className="sessionsListToolbar__searchConfirmButton sessionsListToolbar__searchConfirmButton--handover"
							onClick={openCaseHandover}
							aria-label={translate(
								'caseHandover.batch.openReason',
								{ count: caseHandoverSelectionCount }
							)}
							data-cy="sessions-list-search-handover"
						>
							<CaseHandoverIcon
								className="sessionsListToolbar__searchHandoverIcon"
								aria-hidden
								focusable="false"
							/>
							<span
								className="sessionsListToolbar__searchHandoverCount"
								aria-hidden
							>
								{caseHandoverSelectionCount > 99
									? '99+'
									: caseHandoverSelectionCount}
							</span>
						</button>
					) : showSearchDropdown && canConfirmSearch ? (
						<button
							type="button"
							className="sessionsListToolbar__searchConfirmButton"
							onClick={confirmSearch}
							aria-label={translate(
								'sessionList.toolbar.search.confirm'
							)}
							data-cy="sessions-list-search-confirm"
						>
							<IconCheck />
						</button>
					) : hasTypedQuery || hasSearchSelection ? (
						<button
							type="button"
							className="sessionsListToolbar__searchActionButton"
							onClick={resetSearch}
							aria-label={translate(
								'sessionList.toolbar.search.clear'
							)}
						>
							<IconClose />
						</button>
					) : (
						<div
							className="sessionsListToolbar__searchIconWrap"
							aria-hidden
						>
							<IconSearch />
						</div>
					)}
				</div>
				{(showSearchDropdown || searchPanelClosing) && (
					<SessionSearchPanel
						closing={searchPanelClosing}
						labels={{
							refineHint: translate(
								'sessionList.toolbar.search.refineHint'
							),
							tabPeople: translate(
								'sessionList.toolbar.search.tabs.people'
							),
							tabType: translate(
								'sessionList.toolbar.search.tabs.type'
							),
							tabCentre: translate(
								'sessionList.toolbar.search.tabs.centre'
							),
							tabArchiveOnly: translate(
								'sessionList.toolbar.search.tabs.archiveOnly'
							),
							emptyPeople: translate(
								'sessionList.toolbar.search.emptyPeople'
							),
							peopleLoading: translate(
								'sessionList.toolbar.search.peopleLoading'
							),
							peopleLoadError: translate(
								'sessionList.toolbar.search.peopleLoadError'
							),
							emptyTypes: translate(
								'sessionList.toolbar.search.emptyTypes'
							),
							emptyTopics: translate(
								'sessionList.toolbar.search.emptyTopics'
							),
							agencyGroup: translate(
								'sessionList.toolbar.search.agencyGroup'
							),
							topicGroup: translate(
								'sessionList.toolbar.search.topicGroup'
							),
							internalName: translate(
								'sessionList.toolbar.search.internalName'
							),
							publicName: translate(
								'sessionList.toolbar.search.publicName'
							)
						}}
						activeTab={searchTab}
						onTabChange={setSearchTab}
						archiveOnly={searchArchiveOnly}
						onArchiveOnlyChange={(next) =>
							onSearchArchiveOnlyChange?.(next)
						}
						people={filteredPeople}
						peopleStatus={searchPeopleStatus}
						peopleHint={searchPeopleHint}
						peopleCappedNote={searchPeopleCappedNote}
						selectedPersonIds={selectedPersonIds}
						onPersonToggle={(personId) => {
							// The typed text stays (FE#1725 US3).
							setSelectedPersonIds((prev) =>
								prev.includes(personId)
									? prev.filter((id) => id !== personId)
									: [...prev, personId]
							);
							setIsSearchViewOpen(true);
							requestAnimationFrame(() =>
								searchInputRef.current?.focus()
							);
						}}
						types={searchTypeResults}
						selectedTypeId={selectedTypeId}
						onTypeSelect={(id) => onSelectedTypeIdChange?.(id)}
						topics={filteredTopics}
						selectedTopicId={selectedTopicId}
						onTopicSelect={(id) => onSelectedTopicIdChange?.(id)}
						agencies={agencyOptions}
						selectedAgencyId={selectedAgencyId}
						onAgencySelect={(agencyId) =>
							onSelectedAgencyIdChange?.(agencyId)
						}
					/>
				)}
			</div>

			<FilterChipRow
				label={translate('sessionList.toolbar.chips.group')}
				className={clsx(chipView === 'text' && 'filterChipRow--dense')}
				style={{ display: showSearchDropdown ? 'none' : undefined }}
				scrollDataCy="sessions-list-chips"
			>
				{showCreateGroupChatAction && showCreateChip && (
					<Link
						className={clsx('sessionsListToolbar__chip', {
							'sessionsListToolbar__chip--active':
								createGroupChatActive,
							'sessionsListToolbar__chip--text':
								chipView === 'text',
							'sessionsListToolbar__chip--labelled':
								chipView === 'labels'
						})}
						to={createGroupChatPath}
						aria-label={translate(
							'sessionList.createChat.buttonTitle'
						)}
						aria-current={
							createGroupChatActive ? 'page' : undefined
						}
						data-cy="sessions-list-chip-create"
						data-tour-target="groupchat-create-button"
					>
						{chipView !== 'text' && (
							<CreateChatFilterIcon className="sessionsListToolbar__chipIconSvg" />
						)}
						<span className="sessionsListToolbar__chipLabel">
							{translate('sessionList.toolbar.chips.create')}
						</span>
					</Link>
				)}
				{filterChipsBeforeArchive.map(renderFilterChip)}
				{showConsultantActions && showArchiveChip && (
					<Link
						className={clsx('sessionsListToolbar__chip', {
							'sessionsListToolbar__chip--iconOnly':
								!archiveTabActive && chipView === 'icons',
							'sessionsListToolbar__chip--active':
								archiveTabActive,
							'sessionsListToolbar__chip--text':
								chipView === 'text',
							'sessionsListToolbar__chip--labelled':
								chipView === 'labels'
						})}
						data-tour-target="sessions-archive-tab"
						to={archiveTabPath}
						aria-label={translate('sessionList.view.archive.tab')}
						aria-current={archiveTabActive ? 'page' : undefined}
						data-cy="sessions-list-chip-archive"
					>
						{chipView !== 'text' && (
							<ArchiveFilterIcon className="sessionsListToolbar__chipIconSvg" />
						)}
						<span
							className="sessionsListToolbar__chipLabel"
							aria-hidden={
								!archiveTabActive && chipView === 'icons'
							}
						>
							{translate('sessionList.toolbar.chips.archive')}
						</span>
					</Link>
				)}
				{filterChipsAfterArchive.map(renderFilterChip)}
			</FilterChipRow>
		</div>
	);
};

export const buildArchiveTabPath = () =>
	`/sessions/consultant/sessionView?sessionListTab=${SESSION_LIST_TAB_ARCHIVE}`;

export const buildCreateGroupChatPath = (sessionListTabQuery?: string) =>
	`/sessions/consultant/sessionView/createGroupChat${
		sessionListTabQuery
			? `?sessionListTab=${encodeURIComponent(sessionListTabQuery)}`
			: ''
	}`;
