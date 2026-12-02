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
	'.sessionsListItem__username, .sessionsListItem__whoIsWhoLine:not(.sessionsListItem__whoIsWhoLine--hint)';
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

const hasFinePointer = () =>
	Boolean(window.matchMedia?.('(pointer: fine)').matches);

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
	/** Where the keyboard was before it moved into the bar. */
	const returnFocusRef = useRef<HTMLElement | null>(null);
	const [markedState, setMarked] = useState<MarkedName | null>(null);
	// Switched off (batch mode left): whatever was marked has no bar.
	const marked = enabled ? markedState : null;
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
	// Escape, on a press elsewhere, and once the name scrolls out of view.
	useEffect(() => {
		if (!marked) return undefined;
		const onSelectionChange = () => {
			if (window.getSelection()?.isCollapsed) close();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				close(true);
			}
		};
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Node) || !barRef.current?.contains(target))
				close();
		};
		const follow = () => {
			const rect = rectOf(marked.range);
			if (rect.bottom < 0 || rect.top > window.innerHeight) {
				close();
				return;
			}
			setMarked((current) =>
				current === marked ? { ...current, rect } : current
			);
		};
		document.addEventListener('selectionchange', onSelectionChange);
		document.addEventListener('keydown', onKeyDown);
		document.addEventListener('pointerdown', onPointerDown, true);
		document.addEventListener('scroll', follow, true);
		window.addEventListener('resize', follow);
		return () => {
			document.removeEventListener('selectionchange', onSelectionChange);
			document.removeEventListener('keydown', onKeyDown);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('scroll', follow, true);
			window.removeEventListener('resize', follow);
		};
	}, [marked, close]);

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
		// A click that ends a marking must not open the case behind it.
		const onClick = (event: MouseEvent) => {
			if (read()) event.stopPropagation();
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
	}, [enabled, marked, onRelease, read]);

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
