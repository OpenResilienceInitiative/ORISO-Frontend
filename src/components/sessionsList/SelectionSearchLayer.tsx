import * as React from 'react';
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import SearchIcon from '@mui/icons-material/Search';

import {
	SelectionActionBar,
	ToolbarAction
} from '../selectionReply/SelectionReplyToolbar';
import { useSelectionBar } from '../selectionReply/useSelectionBar';
import { visibleBandOf } from '../selectionReply/useMessageSelection';
import { SEARCH_KEEP_OPEN_ATTRIBUTE } from './SessionsListToolbar';
import { markedSearchText } from './selectionSearchQuery';
import '../selectionReply/selectionReply.styles.scss';

/** A found card of the handover search: the who-is-who lines mark it. */
const CARD = '[data-cy="session-list-item"]';
const FOUND_CARD_MARK = '[data-cy="case-handover-who-is-who"]';
/**
 * Where a name may be marked: the card's name and the who-is-who lines.
 * Never the message line: a message must not become a server query.
 */
const SEARCHABLE =
	'.sessionsListItem__username, .sessionsListItem__whoIsWhoLine:not(.sessionsListItem__whoIsWhoLine--hint):not([data-role-only])';
const CONTROL = 'button, input, textarea, select, [contenteditable="true"]';

// Same distances as the chat's reply bar.
const BAR_GAP = 8;
const BAR_HEIGHT = 48;
const EDGE = 12;

interface MarkedName {
	text: string;
	range: Range;
	rect: { top: number; bottom: number; centerX: number };
}

const elementOf = (node: Node): Element | null =>
	node instanceof Element ? node : node.parentElement;

/** Marking a name works with a mouse or trackpad only (FE#2718). */
export const hasFinePointer = () =>
	Boolean(window.matchMedia?.('(pointer: fine)').matches);

/**
 * The searchable region of a found card that `target` is in, outside any
 * control on it, or null.
 */
const searchableRegionOf = (
	layer: HTMLElement,
	target: EventTarget | null
): Element | null => {
	if (!(target instanceof Node)) return null;
	const element = elementOf(target);
	if (!element || element.closest(CONTROL)) return null;
	const region = element.closest(SEARCHABLE);
	const card = region?.closest(CARD);
	return region &&
		card &&
		layer.contains(card) &&
		card.querySelector(FOUND_CARD_MARK)
		? region
		: null;
};

const rectOf = (range: Range) => {
	const rect = range.getBoundingClientRect();
	return {
		top: rect.top,
		bottom: rect.bottom,
		centerX: rect.left + rect.width / 2
	};
};

/** What is marked under `layer`, if it is a name on one found card. */
const readMarkedName = (
	layer: HTMLElement,
	roleLabels: readonly string[]
): MarkedName | null => {
	const native = window.getSelection();
	if (!native || native.rangeCount === 0 || native.isCollapsed) return null;
	const range = native.getRangeAt(0);
	const start = elementOf(range.startContainer);
	const end = elementOf(range.endContainer);
	const region = start?.closest(SEARCHABLE);
	const card = region?.closest(CARD);
	if (
		!region ||
		!card ||
		!layer.contains(card) ||
		!card.querySelector(FOUND_CARD_MARK) ||
		end?.closest(SEARCHABLE) !== region ||
		start?.closest(CONTROL) ||
		end?.closest(CONTROL)
	) {
		return null;
	}
	const text = markedSearchText(native.toString(), roleLabels);
	return text
		? { text, range: range.cloneRange(), rect: rectOf(range) }
		: null;
};

/** How long a click on a name waits for a second one (a double click). */
const DOUBLE_CLICK_MS = 250;

/** Clicks the layer replays to open a case: they pass the guard. */
const replayedClicks = new WeakSet<Event>();

/** Something is marked in `region` (a double click or a drag there). */
const isMarkedIn = (region: Element) => {
	const native = window.getSelection();
	if (!native || native.rangeCount === 0 || native.isCollapsed) return false;
	return (
		(native.anchorNode !== null && region.contains(native.anchorNode)) ||
		(native.focusNode !== null && region.contains(native.focusNode))
	);
};

export interface SelectionSearchLayerProps {
	/** Handover search results are listed (counsellor, batch mode). */
	enabled: boolean;
	/** Role labels as the cards show them; a marking leaves them out. */
	roleLabels: readonly string[];
	/** "Suche verfeinern": add the marked name to the current search. */
	onRefine: (text: string) => void;
	/** "Neue Suche mit diesem Begriff": search for the marked name only. */
	onNewSearch: (text: string) => void;
	children: React.ReactNode;
}

/**
 * FE#2718 (Frank, 2 Dec 2026): on desktop, marking a name on a found
 * handover card — the counsellor in "Berater:in: …" or the advice seeker's
 * name — opens the chat's bar over marked text (`SelectionActionBar`, the
 * one behind "Antworten") with two actions: refine the search, or start a
 * new one. Escape closes it; Tab moves into it and the arrow keys move
 * between its actions. Phones (no fine pointer) get nothing.
 *
 * The wrapper is `display: contents`, so the list lays out as before; the
 * bar sits in a portal, fixed over the marked name.
 */
export const SelectionSearchLayer = ({
	enabled,
	roleLabels,
	onRefine,
	onNewSearch,
	children
}: SelectionSearchLayerProps) => {
	const { t: translate } = useTranslation();
	const layerRef = useRef<HTMLDivElement>(null);
	const barRef = useRef<HTMLDivElement>(null);
	/** A click on a name waiting out the double-click interval. */
	const pendingOpenRef = useRef<number | null>(null);
	const cancelPendingOpen = useCallback(() => {
		if (pendingOpenRef.current !== null) {
			window.clearTimeout(pendingOpenRef.current);
			pendingOpenRef.current = null;
		}
	}, []);
	useEffect(() => cancelPendingOpen, [cancelPendingOpen]);
	/** Where the keyboard was before it moved into the bar. */
	const returnFocusRef = useRef<HTMLElement | null>(null);
	const [marked, setMarked] = useState<MarkedName | null>(null);
	// Switched off (batch mode left): whatever was marked is forgotten, so
	// switching on again brings no old bar back.
	const [wasEnabled, setWasEnabled] = useState(enabled);
	if (wasEnabled !== enabled) {
		setWasEnabled(enabled);
		if (!enabled) setMarked(null);
	}
	const [barHalf, setBarHalf] = useState(0);

	const read = useCallback(() => {
		const layer = layerRef.current;
		if (!enabled || !layer || !hasFinePointer()) return null;
		return readMarkedName(layer, roleLabels);
	}, [enabled, roleLabels]);

	const close = useCallback((restoreFocus = false) => {
		setMarked(null);
		if (restoreFocus && returnFocusRef.current?.isConnected) {
			returnFocusRef.current.focus({ preventScroll: true });
		}
		returnFocusRef.current = null;
	}, []);

	// Read once the browser has settled the selection for this event.
	const onRelease = useCallback(() => {
		window.setTimeout(() => setMarked(read()), 0);
	}, [read]);

	// The bar belongs to the marking: it goes when the marking goes, on
	// Escape, on a press elsewhere, and once the name scrolls out of view
	// (the shared behaviour of the chat's bar over marked text).
	useSelectionBar({
		inside: () => [barRef.current],
		onSelectionCollapse: marked ? () => close() : undefined,
		onEscape: marked
			? (event) => {
					event.preventDefault();
					close(true);
				}
			: undefined,
		onPressOutside: marked ? () => close() : undefined,
		onFollow: marked
			? () => {
					const rect = rectOf(marked.range);
					// Out of the list's own scroll area, as the chat's bar.
					const layer = layerRef.current;
					const band = layer
						? visibleBandOf(layer)
						: { top: 0, bottom: window.innerHeight };
					if (rect.bottom < band.top || rect.top > band.bottom) {
						close();
						return;
					}
					setMarked((current) =>
						current === marked ? { ...current, rect } : current
					);
				}
			: undefined
	});

	useLayoutEffect(() => {
		const width = barRef.current?.offsetWidth;
		if (marked && width) setBarHalf(Math.ceil(width / 2));
	}, [marked]);

	const act = (handler: (text: string) => void) => {
		if (!marked) return;
		const { text } = marked;
		window.getSelection()?.removeAllRanges();
		close(true);
		handler(text);
	};

	const buttonsOf = () =>
		Array.from(
			barRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []
		);

	// Native listeners: the wrapper is no control of its own, and the bar's
	// events (in a portal) never pass this way.
	useEffect(() => {
		const layer = layerRef.current;
		if (!enabled || !layer) return undefined;
		const onMouseUp = () => onRelease();
		const onKeyUp = (event: KeyboardEvent) => {
			// Marking with Shift + arrows (caret browsing).
			if (event.shiftKey || event.key === 'Shift') onRelease();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== 'Tab' || event.shiftKey || !marked) return;
			const first = barRef.current?.querySelector<HTMLElement>('button');
			if (!first) return;
			event.preventDefault();
			returnFocusRef.current =
				document.activeElement instanceof HTMLElement
					? document.activeElement
					: null;
			first.focus();
		};
		// A click on a name opens the case as before, once the double-click
		// interval has passed without a second click or a marking there: a
		// double click that marks the name stays on the list. Only there: a
		// button or the rest of any card works at once, also while a marking
		// stands.
		const onClick = (event: MouseEvent) => {
			if (replayedClicks.has(event) || !hasFinePointer()) return;
			const region = searchableRegionOf(layer, event.target);
			if (!region) return;
			event.stopPropagation();
			cancelPendingOpen();
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (event.detail > 1 || isMarkedIn(region)) return;
			const init: MouseEventInit = {
				bubbles: true,
				cancelable: true,
				composed: true,
				detail: 1,
				clientX: event.clientX,
				clientY: event.clientY,
				screenX: event.screenX,
				screenY: event.screenY,
				button: event.button,
				buttons: event.buttons,
				ctrlKey: event.ctrlKey,
				shiftKey: event.shiftKey,
				altKey: event.altKey,
				metaKey: event.metaKey
			};
			pendingOpenRef.current = window.setTimeout(() => {
				pendingOpenRef.current = null;
				if (!target.isConnected || isMarkedIn(region)) return;
				const replay = new MouseEvent('click', init);
				replayedClicks.add(replay);
				target.dispatchEvent(replay);
			}, DOUBLE_CLICK_MS);
		};
		layer.addEventListener('mouseup', onMouseUp);
		layer.addEventListener('keyup', onKeyUp);
		layer.addEventListener('keydown', onKeyDown);
		layer.addEventListener('click', onClick, true);
		return () => {
			layer.removeEventListener('mouseup', onMouseUp);
			layer.removeEventListener('keyup', onKeyUp);
			layer.removeEventListener('keydown', onKeyDown);
			layer.removeEventListener('click', onClick, true);
		};
	}, [cancelPendingOpen, enabled, marked, onRelease, read]);

	const onBarKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		const buttons = buttonsOf();
		const index = buttons.findIndex(
			(button) => button === document.activeElement
		);
		if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
			event.preventDefault();
			const step = event.key === 'ArrowRight' ? 1 : -1;
			buttons[(index + step + buttons.length) % buttons.length]?.focus();
		} else if (event.key === 'Tab') {
			// The bar is a stop of its own: Tab leaves it where it came from.
			event.preventDefault();
			close(true);
		}
	};

	const top = marked
		? marked.rect.top - BAR_HEIGHT - BAR_GAP < EDGE
			? marked.rect.bottom + BAR_GAP
			: marked.rect.top - BAR_HEIGHT - BAR_GAP
		: 0;
	const left = marked
		? Math.min(
				Math.max(marked.rect.centerX, EDGE + barHalf),
				Math.max(EDGE + barHalf, window.innerWidth - EDGE - barHalf)
			)
		: 0;

	return (
		<div
			ref={layerRef}
			className="selectionSearchLayer"
			style={{ display: 'contents' }}
			data-cy="selection-search-layer"
		>
			{children}
			{marked &&
				createPortal(
					<SelectionActionBar
						ref={barRef}
						label={translate(
							'sessionList.toolbar.search.selection.toolbar'
						)}
						dataCy="selection-search-bar"
						// Pressing it is no press outside the search panel.
						dataAttributes={{ [SEARCH_KEEP_OPEN_ATTRIBUTE]: '' }}
						style={{ position: 'fixed', top, left }}
						onKeyDown={onBarKeyDown}
					>
						<ToolbarAction
							label={translate(
								'sessionList.toolbar.search.selection.refine'
							)}
							icon={
								<FilterAltOutlinedIcon
									fontSize="inherit"
									aria-hidden
								/>
							}
							onClick={() => act(onRefine)}
							dataCy="selection-search-refine"
						/>
						<ToolbarAction
							label={translate(
								'sessionList.toolbar.search.selection.newSearch'
							)}
							icon={<SearchIcon fontSize="inherit" aria-hidden />}
							onClick={() => act(onNewSearch)}
							dataCy="selection-search-new"
						/>
					</SelectionActionBar>,
					document.body
				)}
		</div>
	);
};
