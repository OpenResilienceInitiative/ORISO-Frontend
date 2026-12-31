/**
 * Where the minimised call sits once someone has moved it (#2908): pure
 * arithmetic, plus the place it keeps for the call in sessionStorage.
 *
 * A position is the dock's top left corner in viewport pixels, what a drag
 * and the arrow keys work in. A placement is what is kept: the nearer side
 * edge and the distance to it, so a dock put at the right edge stays at the
 * right edge when the window gets wider.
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

/** One entry for the whole tab: a new call's place replaces the last. */
export const DOCK_STORAGE_KEY = 'oriso.callDock.position';

export type DockEdge = 'left' | 'right';

export interface DockPlacement {
	edge: DockEdge;
	/** Distance from that edge, in px. */
	inset: number;
	/** Distance from the top of the screen, in px. */
	y: number;
}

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

/** The placement of a position: counted from the nearer side edge. */
export const placeDock = (
	position: DockPosition,
	size: DockSize,
	viewport: DockSize
): DockPlacement => {
	const { x, y } = clampDock(position, size, viewport);
	return x + size.width / 2 > viewport.width / 2
		? { edge: 'right', inset: viewport.width - size.width - x, y }
		: { edge: 'left', inset: x, y };
};

/** Where a placement puts the dock on this screen, kept on it. */
export const dockAt = (
	placement: DockPlacement,
	size: DockSize,
	viewport: DockSize
): DockPosition =>
	clampDock(
		{
			x:
				placement.edge === 'left'
					? placement.inset
					: viewport.width - size.width - placement.inset,
			y: placement.y
		},
		size,
		viewport
	);

/**
 * The dock's place without a running transform (its 250 ms slide-in moves
 * it 12 px): what a drag must start from, or the dock jumps.
 */
export const untransformed = (
	rect: { left: number; top: number },
	transform: string
): DockPosition => {
	const matrix = /^matrix(3d)?\(([^)]*)\)$/.exec(transform.trim());
	const parts = matrix?.[2].split(',').map(Number) ?? [];
	// 2D: translate at 4 and 5; 3D (column-major 4×4): at 12 and 13.
	const at = matrix?.[1] ? 12 : 4;
	const dx = Number.isFinite(parts[at]) ? parts[at] : 0;
	const dy = Number.isFinite(parts[at + 1]) ? parts[at + 1] : 0;
	return { x: rect.left - dx, y: rect.top - dy };
};

/**
 * The stored text back into a placement for this call, or nothing. The
 * storage is the boundary, so anything else (another call's place, an old
 * format, a hand edit) reads as "no place kept".
 */
const parseDockPlacement = (raw: string, key: string): DockPlacement | null => {
	const parsed: {
		key?: unknown;
		edge?: unknown;
		inset?: unknown;
		y?: unknown;
	} | null = JSON.parse(raw);
	if (parsed?.key !== key) return null;
	const edge =
		parsed.edge === 'left' || parsed.edge === 'right' ? parsed.edge : null;
	const { inset, y } = parsed;
	return edge && Number.isFinite(inset) && Number.isFinite(y)
		? { edge, inset: Number(inset), y: Number(y) }
		: null;
};

/** The place kept for this call, or null (none, or unreadable storage). */
export const readDockPlacement = (
	key: string | undefined
): DockPlacement | null => {
	if (!key) return null;
	try {
		const raw = window.sessionStorage.getItem(DOCK_STORAGE_KEY);
		return raw ? parseDockPlacement(raw, key) : null;
	} catch {
		return null;
	}
};

/** Keeps the place for this call; storage that refuses is not an error. */
export const writeDockPlacement = (
	key: string | undefined,
	placement: DockPlacement
): void => {
	if (!key) return;
	try {
		window.sessionStorage.setItem(
			DOCK_STORAGE_KEY,
			JSON.stringify({ key, ...placement })
		);
	} catch {
		// Private mode or a full store: the dock still moves, only for now.
	}
};
