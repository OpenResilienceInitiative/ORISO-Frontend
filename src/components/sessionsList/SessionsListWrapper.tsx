import * as React from 'react';
import {
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	useCallback
} from 'react';
import { ResizableHandle } from './ResizableHandle';
import { SESSION_TYPES } from '../session/sessionHelpers';
import {
	AUTHORITIES,
	hasUserAuthority,
	UserDataContext
} from '../../globalState';
import { SessionsList } from './SessionsList';
import { RunningLiveChatsBar } from './RunningLiveChatsBar';
import './sessionsList.styles';
import { LanguagesContext } from '../../globalState/provider/LanguagesProvider';
import { useResponsive } from '../../hooks/useResponsive';
import { SESSIONS_LIST_RESIZE } from './sessionsListResize.constants';
import {
	adjustListWidthUpward,
	scaledExpandedSnap,
	textScaledListBounds
} from './textScaledListBounds';
import { usePersonalTextScale } from '../../hooks/usePersonalTextScale';
import {
	readPanelWidth,
	maxListWidthBesidePanel,
	resolveStageLayout,
	STAGE_LAYOUT
} from '../chatStage/stageLayout';
import { useViewportWidth } from '../chatStage/useViewportWidth';
import { useChatStageOpenPanel } from '../chatStage/ChatStagePanelContext';
import { SessionListRailProvider } from './SessionListRailContext';
import { useLocation, useNavigationType } from 'react-router-dom';
import { isInPlacePush, nextRailSnapOffer } from './railSnapOffer';

interface SessionsListWrapperProps {
	sessionTypes: SESSION_TYPES;
}

export const SessionsListWrapper = ({
	sessionTypes
}: SessionsListWrapperProps) => {
	const {
		ICON_ONLY_THRESHOLD,
		SNAP_THRESHOLD,
		EXPANDED_MIN_WIDTH,
		EXPANDED_SNAP_THRESHOLD
	} = SESSIONS_LIST_RESIZE;
	const MIN_WIDTH = 80;
	const { fromL } = useResponsive();
	const { fixed: fixedLanguages } = useContext(LanguagesContext);
	const { userData } = useContext(UserDataContext);
	const listScrollRef = useRef<HTMLDivElement | null>(null);

	// Resizable sidebar width as the person saved it; `null` while they never
	// resized it (or widened back from the rail), so the default follows the
	// text size (#2933): 420 px at 100 %, inside the Figma node 115 band
	// (397-500), and growing with the text up to 45 % of the screen.
	const [savedWidth, setSavedWidth] = useState<number | null>(() => {
		const saved = localStorage.getItem('sessionsList_width');
		const width = saved ? Number.parseInt(saved, 10) : Number.NaN;
		if (!Number.isFinite(width) || width < MIN_WIDTH) return null;

		// Snap to proper size if in awkward range (prevent text truncation)
		if (width > MIN_WIDTH && width < ICON_ONLY_THRESHOLD) {
			// Snap to appropriate size
			return width < SNAP_THRESHOLD ? MIN_WIDTH : ICON_ONLY_THRESHOLD;
		}

		// Snap the icon-only → expanded gap so the list is either compact or at
		// least the expanded minimum, never stranded mid-range.
		if (width > ICON_ONLY_THRESHOLD && width < EXPANDED_MIN_WIDTH) {
			return width < EXPANDED_SNAP_THRESHOLD
				? ICON_ONLY_THRESHOLD
				: EXPANDED_MIN_WIDTH;
		}

		// Anything above the expanded maximum is clamped where it is shown
		// (`shownWidth`): the maximum grows with the text size, so a width
		// set at 200 % survives a reload instead of shrinking to 500 px.
		return width;
	});

	// D10 / B2 (review v11 checklist 7): while a side pane is open the
	// list column snaps to the icon rail when the chat card cannot host
	// two 520 px panes next to it — the same `resolveStageLayout` rule the
	// stage uses. "Open" is the pane the card actually shows
	// (`ChatStagePanelContext`, review D-4), not the `?channel=` request:
	// an asker's forwarded link or an unloaded thread root keeps the param
	// without a pane. The persisted width survives the automatic snap.
	const viewportWidth = useViewportWidth();
	// Profil → Anzeige → Textgröße: the expanded bounds grow with the text,
	// capped at a share of the screen; a self-set width is shown at least at
	// the new floor (Frank, 9 Dec 2026). At 100 % these are the px bounds.
	const textScale = usePersonalTextScale();
	const listBounds = useMemo(
		() => textScaledListBounds(textScale, viewportWidth),
		[textScale, viewportWidth]
	);
	const sidebarWidth = savedWidth ?? listBounds.defaultWidth;
	const shownWidth = Math.min(
		adjustListWidthUpward(sidebarWidth, listBounds),
		listBounds.expandedMax
	);
	const openPanel = useChatStageOpenPanel();
	const panelOpen = openPanel !== null;
	const stageLayout = resolveStageLayout({
		viewportWidth,
		listWidth: shownWidth,
		panelWidth: readPanelWidth(STAGE_LAYOUT.MIN_PANE_WIDTH),
		panelOpen: fromL && panelOpen
	});
	// T41b (Frank, 15.09., "must be able to widen view"): the snap above is
	// an OFFER, not a lock. Pulling the handle past the rail takes the offer
	// back for as long as the reader keeps the list open; pushing it back to
	// the rail hands it over again, so opening the next side room snaps as
	// before.
	const [widenedBesidePanel, setWidenedBesidePanel] = useState(false);
	// Review (CodeRabbit): the flag belongs to ONE open panel. Setting it
	// while nothing is open would kill the snap for the next side room the
	// reader opens, and it must not survive the panel it was taken against —
	// including a team → thread switch that never goes through `null`.
	useEffect(() => {
		setWidenedBesidePanel(false);
	}, [openPanel]);
	// P0 (Frank, 01.12.2026): the snap is offered only for a pane the reader
	// opens inside the current conversation. A pane that arrives with the
	// conversation (list click, deep link, auto-open) keeps the list as the
	// reader sized it — `railSnapOffer.ts`.
	const location = useLocation();
	const navigationType = useNavigationType();
	const [navigation, setNavigation] = useState({
		key: location.key,
		path: location.pathname,
		inPlace: false
	});
	const openedInPlace =
		navigation.key === location.key
			? navigation.inPlace
			: isInPlacePush({
					navigationType,
					previousPath: navigation.path,
					path: location.pathname
				});
	if (navigation.key !== location.key) {
		setNavigation({
			key: location.key,
			path: location.pathname,
			inPlace: openedInPlace
		});
	}
	const [snap, setSnap] = useState({
		panel: openPanel,
		path: location.pathname,
		offer: false
	});
	const snapOffer =
		snap.panel === openPanel && snap.path === location.pathname
			? snap.offer
			: nextRailSnapOffer({
					offer: snap.offer,
					previousPanel: snap.panel,
					panel: openPanel,
					conversationChanged: snap.path !== location.pathname,
					openedInPlace
				});
	if (snap.panel !== openPanel || snap.path !== location.pathname) {
		setSnap({
			panel: openPanel,
			path: location.pathname,
			offer: snapOffer
		});
	}
	const railSnapped =
		fromL &&
		panelOpen &&
		snapOffer &&
		!widenedBesidePanel &&
		stageLayout.mode === 'split' &&
		stageLayout.listMode === 'rail';
	// Beside an open pane the list may grow until the chat card can no
	// longer host two panes at their drag floor.
	const maxListWidth =
		fromL && panelOpen
			? Math.min(
					listBounds.expandedMax,
					maxListWidthBesidePanel(viewportWidth)
				)
			: listBounds.expandedMax;
	// Beside an open pane the scaled floor may not fit: then the drag and the
	// keys keep today's px band instead of a floor above their own maximum.
	const expandedSnap = useMemo(
		() => scaledExpandedSnap(listBounds, maxListWidth),
		[listBounds, maxListWidth]
	);

	const effectiveWidth = railSnapped
		? Math.min(sidebarWidth, STAGE_LAYOUT.RAIL_WIDTH)
		: Math.min(
				adjustListWidthUpward(sidebarWidth, expandedSnap),
				maxListWidth
			);

	// Switch a bit earlier so text layout never reaches the broken/truncated range.
	const isIconOnly = effectiveWidth < ICON_ONLY_THRESHOLD;

	const handleResize = useCallback(
		(width: number) => {
			const next = Math.min(width, maxListWidth);
			if (panelOpen) {
				setWidenedBesidePanel(next > STAGE_LAYOUT.RAIL_WIDTH);
			}
			setSavedWidth(next);
			localStorage.setItem('sessionsList_width', next.toString());
		},
		[maxListWidth, panelOpen]
	);

	// The rail's search button: back to the default column (Frank,
	// 2026-11-17, "like the search in Meine Termine").
	// Widening goes back to the default rather than saving today's number, so
	// the column keeps following the text size afterwards (#2933 review).
	const handleWiden = useCallback(() => {
		if (panelOpen) setWidenedBesidePanel(true);
		setSavedWidth(null);
		localStorage.removeItem('sessionsList_width');
	}, [panelOpen]);
	// Review (CodeRabbit): beside an open side pane a narrow screen (about
	// 900-980 px) leaves the list less room than its text layout needs, so
	// widening would stay a rail. The rail then offers no search button rather
	// than one that does nothing; the pane stays as the reader opened it.
	const railWiden =
		maxListWidth >= ICON_ONLY_THRESHOLD ? handleWiden : undefined;

	if (hasUserAuthority(AUTHORITIES.ASKER_DEFAULT, userData)) {
		return (
			<div
				className={`sessionsList__wrapper ${isIconOnly ? 'sessionsList__wrapper--iconOnly' : ''}`}
				style={{
					width: fromL ? `${effectiveWidth}px` : undefined,
					position: 'relative'
				}}
			>
				<SessionListRailProvider rail={isIconOnly} onWiden={railWiden}>
					<SessionsList
						defaultLanguage={fixedLanguages[0]}
						sessionTypes={sessionTypes}
						scrollContainerRef={listScrollRef}
					/>
				</SessionListRailProvider>
				<ResizableHandle
					currentWidth={effectiveWidth}
					onResize={handleResize}
					scrollTargetRef={listScrollRef}
					maxWidth={maxListWidth}
					expandedSnap={expandedSnap}
				/>
			</div>
		);
	}

	return (
		<div
			className={`sessionsList__wrapper ${isIconOnly ? 'sessionsList__wrapper--iconOnly' : ''}`}
			style={{
				width: fromL ? `${effectiveWidth}px` : undefined,
				position: 'relative'
			}}
		>
			<SessionListRailProvider rail={isIconOnly} onWiden={railWiden}>
				<RunningLiveChatsBar />
				<SessionsList
					defaultLanguage={fixedLanguages[0]}
					sessionTypes={sessionTypes}
					scrollContainerRef={listScrollRef}
				/>
			</SessionListRailProvider>
			<ResizableHandle
				currentWidth={effectiveWidth}
				onResize={handleResize}
				scrollTargetRef={listScrollRef}
				maxWidth={maxListWidth}
				expandedSnap={expandedSnap}
			/>
		</div>
	);
};
