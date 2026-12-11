import * as React from 'react';
import {
	clampDock,
	DOCK_KEY_STEP,
	DOCK_MARGIN,
	dockAt,
	moveDockBy,
	placeDock,
	readDockPlacement,
	snapDock,
	untransformed,
	writeDockPlacement,
	type DockPlacement,
	type DockPosition,
	type DockSize
} from './dockPosition';

/** A press becomes a drag only past this many px, as the tour launcher's. */
export const DOCK_DRAG_THRESHOLD = 6;
/** The phone breakpoint of `callStates.scss`: the dock is a bubble. */
export const PHONE_MAX_WIDTH = 599;
const DOCK_WIDTH = 392;
const DOCK_HEIGHT = 64;
/** The phone's round bubble (FE#2926, variant A): 64 × 64. */
export const DOCK_BUBBLE_SIZE = 64;
/**
 * How far above the bottom the resting dock ends, as `callStates.scss`
 * sets `--call-dock-rest-bottom`: 12 + 12 px, and 76 px above a phone's
 * navigation. A moved dock goes no lower; the stylesheet caps it there too,
 * so JS keeping a lower place would only leave a gap a drag or arrow key
 * has to use up before the dock moves (#2908 review).
 */
const DESKTOP_REST_BOTTOM = 24;
const PHONE_REST_BOTTOM = 76;

/**
 * The dock's size on a screen of this size, as `callStates.scss` sets it:
 * the 392 × 64 pill, and the 64 × 64 bubble on a phone. Kept in step with
 * the stylesheet so a kept place is clamped before the first paint.
 */
export const dockSizeFor = (viewport: DockSize): DockSize =>
	viewport.width <= PHONE_MAX_WIDTH
		? { width: DOCK_BUBBLE_SIZE, height: DOCK_BUBBLE_SIZE }
		: { width: DOCK_WIDTH, height: DOCK_HEIGHT };

const subscribeViewport = (onChange: () => void) => {
	window.addEventListener('resize', onChange);
	return () => window.removeEventListener('resize', onChange);
};
const viewportSnapshot = () => `${window.innerWidth}x${window.innerHeight}`;
const serverViewport = () => '1024x768';

/**
 * The area the dock may use: the screen less what lies below the resting
 * dock beyond the usual margin. The safe area (iOS home indicator) is left
 * to the stylesheet, which still caps the dock above it.
 */
export const dockAreaFor = (viewport: DockSize): DockSize => {
	const restBottom =
		viewport.width <= PHONE_MAX_WIDTH
			? PHONE_REST_BOTTOM
			: DESKTOP_REST_BOTTOM;
	return {
		width: viewport.width,
		height: viewport.height - (restBottom - DOCK_MARGIN)
	};
};

const useViewport = (): DockSize => {
	const snapshot = React.useSyncExternalStore(
		subscribeViewport,
		viewportSnapshot,
		serverViewport
	);
	return React.useMemo(() => {
		const [width, height] = snapshot.split('x').map(Number);
		return { width, height };
	}, [snapshot]);
};

interface PointerDrag {
	pointerId: number;
	startX: number;
	startY: number;
	origin: DockPosition;
	dragging: boolean;
}

/** One arrow key as a move, or null for any other key. */
const arrowOffset = (key: string, step: number): [number, number] | null => {
	switch (key) {
		case 'ArrowLeft':
			return [-step, 0];
		case 'ArrowRight':
			return [step, 0];
		case 'ArrowUp':
			return [0, -step];
		case 'ArrowDown':
			return [0, step];
		default:
			return null;
	}
};

export type DockMoveAnnouncement = 'moving' | 'placed' | null;

/**
 * Moving the minimised call (#2908): a pointer drag on the grip, or the
 * keyboard move mode (Enter on the grip, or "Move" in the menu; arrows move,
 * Shift four times as far, Enter or Space puts it down, Escape puts it
 * back). The place is kept for the call in sessionStorage, by its nearer
 * side edge; without a key it is kept only while the dock is shown. How far
 * down it may go (the phone's navigation, the safe areas) the stylesheet
 * decides, as it does for the resting dock.
 */
export const useDockMove = (
	dockRef: React.RefObject<HTMLElement | null>,
	positionKey: string | undefined
) => {
	const screenSize = useViewport();
	const size = dockSizeFor(screenSize);
	const viewport = React.useMemo(() => dockAreaFor(screenSize), [screenSize]);
	const [kept, setKept] = React.useState(() => ({
		key: positionKey,
		placement: readDockPlacement(positionKey)
	}));
	// Another call: its own place (React's "adjust state on a prop change").
	if (kept.key !== positionKey) {
		setKept({
			key: positionKey,
			placement: readDockPlacement(positionKey)
		});
	}
	const [draft, setDraft] = React.useState<DockPosition | null>(null);
	const [dragging, setDragging] = React.useState(false);
	const [moveMode, setMoveMode] = React.useState(false);
	const [announcement, setAnnouncement] =
		React.useState<DockMoveAnnouncement>(null);
	const drag = React.useRef<PointerDrag | null>(null);
	const moveStart = React.useRef<DockPosition | null>(null);
	const gripRef = React.useRef<HTMLButtonElement>(null);
	// The last press became a drag: the click its release makes is no tap.
	const dragged = React.useRef(false);

	const position: DockPosition | null = draft
		? clampDock(draft, size, viewport)
		: kept.placement
			? dockAt(kept.placement, size, viewport)
			: null;
	const placement: DockPlacement | null = position
		? placeDock(position, size, viewport)
		: null;

	/** Where the dock is now, kept place or the stylesheet's corner. */
	const current = (): DockPosition => {
		if (position) return position;
		const dock = dockRef.current;
		if (!dock) return { x: 0, y: 0 };
		return untransformed(
			dock.getBoundingClientRect(),
			getComputedStyle(dock).transform
		);
	};

	const keep = (next: DockPosition) => {
		const nextPlacement = placeDock(next, size, viewport);
		setKept({ key: positionKey, placement: nextPlacement });
		writeDockPlacement(positionKey, nextPlacement);
	};

	const startMoveMode = () => {
		const start = current();
		moveStart.current = start;
		setDraft(start);
		setMoveMode(true);
		setAnnouncement('moving');
		gripRef.current?.focus();
	};

	const endMoveMode = (put: boolean) => {
		const start = moveStart.current;
		const moved =
			!!draft && (!start || draft.x !== start.x || draft.y !== start.y);
		if (put && draft && moved) {
			keep(draft);
			setAnnouncement('placed');
		} else {
			setAnnouncement(null);
		}
		moveStart.current = null;
		setDraft(null);
		setMoveMode(false);
	};

	const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0 || moveMode) return;
		// Captured at once: a fast flick can leave the 44 px grip before its
		// first move event, which would then never reach it.
		try {
			event.currentTarget.setPointerCapture?.(event.pointerId);
		} catch {
			// A synthetic pointer has nothing to capture.
		}
		dragged.current = false;
		drag.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			origin: current(),
			dragging: false
		};
	};

	const onPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
		const held = drag.current;
		if (!held || held.pointerId !== event.pointerId) return;
		// Released somewhere the grip never heard of: the drag is over.
		if (event.buttons === 0) {
			drag.current = null;
			setDraft(null);
			setDragging(false);
			return;
		}
		const dx = event.clientX - held.startX;
		const dy = event.clientY - held.startY;
		if (!held.dragging && Math.hypot(dx, dy) < DOCK_DRAG_THRESHOLD) return;
		if (!held.dragging) {
			held.dragging = true;
			setDragging(true);
		}
		setDraft(
			clampDock(
				{ x: held.origin.x + dx, y: held.origin.y + dy },
				size,
				viewport
			)
		);
	};

	const onPointerEnd = (event: React.PointerEvent<HTMLButtonElement>) => {
		const held = drag.current;
		if (!held || held.pointerId !== event.pointerId) return;
		drag.current = null;
		if (!held.dragging) return;
		// A cancel makes no click: nothing would ask, so nothing is kept.
		dragged.current = event.type !== 'pointercancel';
		const released =
			event.type === 'pointercancel'
				? null
				: snapDock(
						{
							x: held.origin.x + event.clientX - held.startX,
							y: held.origin.y + event.clientY - held.startY
						},
						size,
						viewport
					);
		if (released) keep(released);
		setDraft(null);
		setDragging(false);
	};

	/*
	 * Space acts at key-up, as a button does, and cancels the click that
	 * would follow; acting at key-down left that click to undo it.
	 */
	const toggleMoveMode = () => {
		if (moveMode) endMoveMode(true);
		else startMoveMode();
	};

	const onKeyUp = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (event.key !== ' ') return;
		event.preventDefault();
		toggleMoveMode();
	};

	const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (event.key === ' ') {
			event.preventDefault();
			return;
		}
		if (!moveMode) {
			if (event.key === 'Enter') {
				event.preventDefault();
				startMoveMode();
			}
			return;
		}
		const step = event.shiftKey ? DOCK_KEY_STEP * 4 : DOCK_KEY_STEP;
		const by = arrowOffset(event.key, step);
		if (by) {
			event.preventDefault();
			setDraft(
				moveDockBy(draft ?? current(), by[0], by[1], size, viewport)
			);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			endMoveMode(true);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			endMoveMode(false);
		}
	};

	// A screen reader's activation is a click with no pointer behind it.
	const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
		if (event.detail !== 0) return;
		toggleMoveMode();
	};

	// Tabbing away puts it down where it is.
	const onBlur = () => {
		if (moveMode) endMoveMode(true);
	};

	const bubble = screenSize.width <= PHONE_MAX_WIDTH;
	// Bubble ↔ pill (a rotated phone, a resized window): the held element
	// is gone, so the move mode ends where it began and focus goes to the
	// new grip or bubble instead of falling to the page.
	const wasBubble = React.useRef(bubble);
	// Whether focus is in the dock. An element that is removed fires no
	// focusin elsewhere, so this still holds after the switch removed it.
	const focusInDock = React.useRef(false);
	React.useEffect(() => {
		const onFocusIn = (event: FocusEvent) => {
			focusInDock.current =
				event.target instanceof Node &&
				!!dockRef.current?.contains(event.target);
		};
		document.addEventListener('focusin', onFocusIn);
		return () => document.removeEventListener('focusin', onFocusIn);
	}, [dockRef]);
	React.useLayoutEffect(() => {
		if (wasBubble.current === bubble) return;
		wasBubble.current = bubble;
		if (moveMode) endMoveMode(false);
		const lost =
			document.activeElement === document.body ||
			document.activeElement === null;
		if (focusInDock.current && lost) gripRef.current?.focus();
		// Only on the switch itself.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [bubble]);

	/** Whether the click now arriving ends a drag; asks only once. */
	const consumeDrag = () => {
		const was = dragged.current;
		dragged.current = false;
		return was;
	};

	return {
		placement,
		/** A phone: the dock is the round bubble. */
		bubble,
		consumeDrag,
		/** Ends the move mode where the dock is now (a tap on a phone). */
		putDown: () => endMoveMode(true),
		held: dragging || moveMode,
		moveMode,
		announcement,
		startMoveMode,
		gripProps: {
			'ref': gripRef,
			onPointerDown,
			onPointerMove,
			'onPointerUp': onPointerEnd,
			'onPointerCancel': onPointerEnd,
			onKeyDown,
			onKeyUp,
			onClick,
			onBlur,
			'aria-pressed': moveMode
		}
	};
};
