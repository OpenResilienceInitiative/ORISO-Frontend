/** Single source for the card body's numbers; the stylesheet reads them as custom properties. */
export interface SessionCardGeometry {
	avatar: number;
	/** A group's overlapping stack is wider than one avatar; the text wraps its last circle. */
	avatarWidth?: number;
	gap: number;
	nameLine: number;
	previewLine: number;
	previewLines: number;
	/** Where the glyph band starts inside a preview line box. */
	ink: number;
	inset: number;
	/** Height of the trailing marks (Mail …), centred on the last line. */
	mark: number;
	/** Text keeps this far clear of the marks from the second line on. */
	trailingClearance: number;
	/** The name ends this far from the inset: the ⋮ menu column (48 px pill + 12 px gap). */
	nameClearance: number;
}

export const SESSION_CARD_GEOMETRY: SessionCardGeometry = {
	avatar: 48,
	gap: 12,
	nameLine: 24,
	previewLine: 16,
	previewLines: 3,
	ink: 3,
	inset: 16,
	mark: 24,
	trailingClearance: 24,
	nameClearance: 60
};

/**
 * Left edge of each preview line from the avatar's: avatar plus gap, then where the circle
 * meets line two's glyph band, then the same step again, never back to the card's edge.
 */
export const sessionCardPreviewIndents = (g: SessionCardGeometry): number[] => {
	const r = g.avatar / 2;
	const stack = (g.avatarWidth ?? g.avatar) - g.avatar;
	// The avatar is level with the name, so its centre sits `nameLine - r`
	// above the first preview line.
	const centreY = r - g.nameLine;
	const dy = g.previewLine + g.ink - centreY;
	const first = g.avatar + g.gap;
	const second = Math.round(
		r + Math.sqrt(Math.max(0, r * r - dy * dy)) + g.gap
	);
	const step = first - second;
	return Array.from(
		{ length: g.previewLines },
		(_, line) => stack + (line === 0 ? first : second - step * (line - 1))
	);
};

/** In px at 100 %; see `sessionCardBodyHeightCss` for the scaled value. */
export const sessionCardBodyHeight = (g: SessionCardGeometry): number =>
	g.nameLine +
	g.previewLine * g.previewLines +
	(g.mark - g.previewLine) / 2 +
	g.inset;

/**
 * The numbers are design px at 100 % text size. Everything that holds a line
 * of text (name line, preview lines, marks) is written out in rem so it follows
 * Profil → Anzeige → Textgröße (root font-size) and no line runs into the next.
 */
export const cardRem = (px: number): string =>
	px === 0 ? '0' : `${Math.round((px / 16) * 10000) / 10000}rem`;

/** The body height as CSS: the text part in rem, the bottom inset in px. */
export const sessionCardBodyHeightCss = (g: SessionCardGeometry): string =>
	`calc(${cardRem(sessionCardBodyHeight(g) - g.inset)} + ${g.inset}px)`;

/** One polygon step per preview line, for the avatar's `shape-outside`. */
export const sessionCardShapeOutside = (g: SessionCardGeometry): string => {
	const points = sessionCardPreviewIndents(g).flatMap((x, line) => [
		`${x}px ${cardRem(line * g.previewLine)}`,
		`${x}px ${cardRem((line + 1) * g.previewLine)}`
	]);
	return `polygon(0 0, ${points.join(', ')}, 0 ${cardRem(g.previewLine * g.previewLines)})`;
};
