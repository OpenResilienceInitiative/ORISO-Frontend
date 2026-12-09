/**
 * Where the minimised call sits once someone has moved it (#2908): pure
 * arithmetic, plus the place it keeps for the call in sessionStorage.
 *
 * A position is the dock's top left corner in viewport pixels.
 */
export interface DockPosition {
	x: number;
	y: number;
}

export interface DockSize {
	width: number;
	height: number;
}

/** Free space the dock keeps to every screen edge, in px. */
export const DOCK_MARGIN = 12;
/** One arrow key press in the move mode; with Shift, four of them. */
export const DOCK_KEY_STEP = 16;

const STORAGE_PREFIX = 'oriso.callDock.position:';

const within = (value: number, min: number, max: number) =>
	Math.min(Math.max(value, min), Math.max(min, max));

/** Keeps the whole dock on the screen, `DOCK_MARGIN` clear of every edge. */
export const clampDock = (
	position: DockPosition,
	size: DockSize,
	viewport: DockSize
): DockPosition => ({
	x: within(
		position.x,
		DOCK_MARGIN,
		viewport.width - size.width - DOCK_MARGIN
	),
	y: within(
		position.y,
		DOCK_MARGIN,
		viewport.height - size.height - DOCK_MARGIN
	)
});

/**
 * On release: to the nearer side edge, so the dock never sits in the middle
 * of the text, at the height it was let go at. Where the dock spans the
 * screen (a phone) it only moves up and down.
 */
export const snapDock = (
	position: DockPosition,
	size: DockSize,
	viewport: DockSize
): DockPosition => {
	const clamped = clampDock(position, size, viewport);
	const right = viewport.width - size.width - DOCK_MARGIN;
	const centre = clamped.x + size.width / 2;
	return {
		x:
			centre > viewport.width / 2
				? Math.max(right, DOCK_MARGIN)
				: DOCK_MARGIN,
		y: clamped.y
	};
};

/** One step of the keyboard move mode, kept on the screen. */
export const moveDockBy = (
	position: DockPosition,
	dx: number,
	dy: number,
	size: DockSize,
	viewport: DockSize
): DockPosition =>
	clampDock({ x: position.x + dx, y: position.y + dy }, size, viewport);

/**
 * The stored text back into a place: two finite numbers, or nothing. The
 * storage is the boundary, so anything else (an old format, a hand edit)
 * reads as "no place kept".
 */
const parseDockPosition = (raw: string): DockPosition | null => {
	const parsed: { x?: unknown; y?: unknown } | null = JSON.parse(raw);
	const x = parsed?.x;
	const y = parsed?.y;
	return Number.isFinite(x) && Number.isFinite(y)
		? { x: Number(x), y: Number(y) }
		: null;
};

/** The place kept for this call, or null (none, or unreadable storage). */
export const readDockPosition = (
	key: string | undefined
): DockPosition | null => {
	if (!key) return null;
	try {
		const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
		if (!raw) return null;
		return parseDockPosition(raw);
	} catch {
		return null;
	}
};

/** Keeps the place for this call; storage that refuses is not an error. */
export const writeDockPosition = (
	key: string | undefined,
	position: DockPosition
): void => {
	if (!key) return;
	try {
		window.sessionStorage.setItem(
			STORAGE_PREFIX + key,
			JSON.stringify({ x: position.x, y: position.y })
		);
	} catch {
		// Private mode or a full store: the dock still moves, only for now.
	}
};
