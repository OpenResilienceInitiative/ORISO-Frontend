import * as React from 'react';
import {
	clampDock,
	DOCK_KEY_STEP,
	moveDockBy,
	readDockPosition,
	snapDock,
	writeDockPosition,
	type DockPosition,
	type DockSize
} from './dockPosition';

/** A press becomes a drag only past this many px, as the tour launcher's. */
export const DOCK_DRAG_THRESHOLD = 6;
/** The phone breakpoint of `callStates.scss`: the dock spans the screen. */
const PHONE_MAX_WIDTH = 599;
const DOCK_WIDTH = 392;
const DOCK_HEIGHT = 64;
const PHONE_SIDE = 12;

/**
 * The dock's size on a screen of this size, as `callStates.scss` sets it:
 * 392 × 64, and the full width less 12 px a side on a phone. Kept in step
 * with the stylesheet so a kept place is clamped before the first paint.
 */
export const dockSizeFor = (viewport: DockSize): DockSize => ({
	width:
		viewport.width <= PHONE_MAX_WIDTH
			? viewport.width - 2 * PHONE_SIDE
			: DOCK_WIDTH,
	height: DOCK_HEIGHT
});

const subscribeViewport = (onChange: () => void) => {
	window.addEventListener('resize', onChange);
	return () => window.removeEventListener('resize', onChange);
};
const viewportSnapshot = () => `${window.innerWidth}x${window.innerHeight}`;
const serverViewport = () => '1024x768';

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
 * Shift four times as far, Enter puts it down, Escape puts it back). The
 * place is kept per call in sessionStorage; without a key it is kept only
 * while the dock is shown.
 */
export const useDockMove = (
	dockRef: React.RefObject<HTMLElement | null>,
	positionKey: string | undefined
) => {
	const viewport = useViewport();
	const size = dockSizeFor(viewport);
	const [kept, setKept] = React.useState(() => ({
		key: positionKey,
		position: readDockPosition(positionKey)
	}));
	// Another call: its own place (React's "adjust state on a prop change").
	if (kept.key !== positionKey) {
		setKept({ key: positionKey, position: readDockPosition(positionKey) });
	}
	const [draft, setDraft] = React.useState<DockPosition | null>(null);
	const [dragging, setDragging] = React.useState(false);
	const [moveMode, setMoveMode] = React.useState(false);
	const [announcement, setAnnouncement] =
		React.useState<DockMoveAnnouncement>(null);
	const drag = React.useRef<PointerDrag | null>(null);
	const gripRef = React.useRef<HTMLButtonElement>(null);

	const shown = draft ?? kept.position;
	const position = shown ? clampDock(shown, size, viewport) : null;

	/** Where the dock is now, kept place or the stylesheet's corner. */
	const current = (): DockPosition => {
		if (position) return position;
		const rect = dockRef.current?.getBoundingClientRect();
		return rect ? { x: rect.left, y: rect.top } : { x: 0, y: 0 };
	};

	const keep = (next: DockPosition) => {
		setKept({ key: positionKey, position: next });
		writeDockPosition(positionKey, next);
	};

	const startMoveMode = () => {
		setDraft(current());
		setMoveMode(true);
		setAnnouncement('moving');
		gripRef.current?.focus();
	};

	const endMoveMode = (put: boolean) => {
		if (put && draft) {
			keep(draft);
			setAnnouncement('placed');
		} else {
			setAnnouncement(null);
		}
		setDraft(null);
		setMoveMode(false);
	};

	const onPointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0 || moveMode) return;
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
			try {
				event.currentTarget.setPointerCapture?.(event.pointerId);
			} catch {
				// A synthetic pointer has nothing to capture.
			}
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

	const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
		if (!moveMode) {
			if (event.key === 'Enter' || event.key === ' ') {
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
		} else if (event.key === 'Enter' || event.key === ' ') {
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
		if (moveMode) endMoveMode(true);
		else startMoveMode();
	};

	// Tabbing away puts it down where it is.
	const onBlur = () => {
		if (moveMode) endMoveMode(true);
	};

	return {
		position,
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
			onClick,
			onBlur,
			'aria-pressed': moveMode
		}
	};
};
